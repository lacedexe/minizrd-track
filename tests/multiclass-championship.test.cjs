const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'script.js'), 'utf8');
const analysis = fs.readFileSync(path.join(root, 'analysis.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const Multiclass = require(path.join(root, 'multiclass.js'));
const CategoriesLib = require(path.join(root, 'categories.js'));
const FirebaseSync = require(path.join(root, 'firebase-sync.js'));

function makeSpecGtsMulticlassDb() {
  return {
    points: [25, 18, 15, 12, 10, 8],
    pole: false,
    fast: false,
    categories: CategoriesLib.ensureCategoriesCatalog({ categories: [] }),
    drivers: [
      { id: 'dA', name: 'Piloto A', category: 'GT', categories: ['GT'] },
      { id: 'dB', name: 'Piloto B', category: 'GT', categories: ['GT'] },
      { id: 'dC', name: 'Piloto C', category: 'GT', categories: ['GT'] },
      { id: 'dD', name: 'Piloto D', category: 'GT', categories: ['GT'] },
      { id: 'dE', name: 'Piloto E', category: 'GT', categories: ['GT'] },
      { id: 'dF', name: 'Piloto F', category: 'GT', categories: ['GT'] }
    ],
    seasons: [
      {
        id: 's_gts_mc',
        name: 'Copa GTS Multiclase 2026',
        year: '2026',
        rounds: 2,
        category: 'GT', // Misma categoría de vehículos (GTS) para todos los pilotos
        multiclass: true,
        classes: [
          { id: 'PRO', name: 'PRO', acronym: 'PRO', color: '#ef4444', order: 0 },
          { id: 'AM', name: 'AM', acronym: 'AM', color: '#3b82f6', order: 1 },
          { id: 'NOVATO', name: 'NOVATO', acronym: 'NOVATO', color: '#22c55e', order: 2 }
        ],
        generalScoring: { points: [25, 18, 15, 12, 10, 8], pole: false, fast: false },
        classScoring: {
          PRO: { points: [25, 18, 15, 12, 10, 8], pole: false, fast: false },
          AM: { points: [25, 18, 15, 12, 10, 8], pole: false, fast: false },
          NOVATO: { points: [25, 18, 15, 12, 10, 8], pole: false, fast: false }
        },
        driverIds: ['dA', 'dB', 'dC', 'dD', 'dE', 'dF'],
        driverClasses: {
          dA: 'PRO',
          dB: 'AM',
          dC: 'PRO',
          dD: 'NOVATO',
          dE: 'AM',
          dF: 'NOVATO'
        },
        champType: 'both'
      }
    ],
    races: []
  };
}

test('multiclass.js, script.js, and analysis.js parse cleanly with no syntax errors', () => {
  assert.doesNotThrow(() => new vm.Script(script, { filename: 'script.js' }));
  assert.doesNotThrow(() => new vm.Script(analysis, { filename: 'analysis.js' }));
});

test('01 & 02: driver level classes (PRO/AM/NOVATO) are configurable and independent of vehicle category (GTS)', () => {
  const db = makeSpecGtsMulticlassDb();
  const s = db.seasons[0];
  const norm = v => CategoriesLib.normalizeCategoryId(db, v);

  assert.equal(s.category, 'GT'); // Vehicle category stays GTS
  assert.equal(Multiclass.isMulticlassSeason(s, db, norm), true);
  assert.deepEqual(
    Multiclass.normalizeSeasonClasses(s, db, norm).map(c => ({ id: c.id, acronym: c.acronym, color: c.color, order: c.order })),
    [
      { id: 'PRO', acronym: 'PRO', color: '#ef4444', order: 0 },
      { id: 'AM', acronym: 'AM', color: '#3b82f6', order: 1 },
      { id: 'NOVATO', acronym: 'NOVATO', color: '#22c55e', order: 2 }
    ]
  );

  // Respects custom presentation order
  s.classes[0].order = 2;
  s.classes[2].order = 0;
  assert.deepEqual(Multiclass.getSeasonClasses(s, db, norm), ['NOVATO', 'AM', 'PRO']);

  // Single-class season remains unaffected
  const single = { id: 's_single', multiclass: false, category: 'GT', classes: [] };
  assert.equal(Multiclass.isMulticlassSeason(single, db, norm), false);
});

test('04: exact 6-driver GTS example separates General vs PRO / AM / NOVATO without summing accumulators', () => {
  const db = makeSpecGtsMulticlassDb();
  const s = db.seasons[0];
  const norm = v => CategoriesLib.normalizeCategoryId(db, v);
  const getDriver = id => db.drivers.find(d => d.id === id);

  const race1 = {
    id: 'r1',
    seasonId: s.id,
    category: 'GT',
    results: [
      { driverId: 'dA', position: 1, classId: 'PRO' },
      { driverId: 'dB', position: 2, classId: 'AM' },
      { driverId: 'dC', position: 3, classId: 'PRO' },
      { driverId: 'dD', position: 4, classId: 'NOVATO' },
      { driverId: 'dE', position: 5, classId: 'AM' },
      { driverId: 'dF', position: 6, classId: 'NOVATO' }
    ]
  };
  db.races = [race1];

  const normRace = r => Multiclass.computeRaceClassPositionsAndPoints(r.results, s, db, norm, getDriver);
  const computed = normRace(race1);
  const byId = Object.fromEntries(computed.map(x => [x.driverId, x]));

  // All entries preserve vehicle category GTS while carrying independent driver level class
  computed.forEach(x => assert.equal(x.category, 'GT'));

  // Exact table from Section 04
  assert.deepEqual([byId.dA.position, byId.dA.classId, byId.dA.classPosition, byId.dA.points, byId.dA.classPoints], [1, 'PRO', 1, 25, 25]);
  assert.deepEqual([byId.dB.position, byId.dB.classId, byId.dB.classPosition, byId.dB.points, byId.dB.classPoints], [2, 'AM', 1, 18, 25]);
  assert.deepEqual([byId.dC.position, byId.dC.classId, byId.dC.classPosition, byId.dC.points, byId.dC.classPoints], [3, 'PRO', 2, 15, 18]);
  assert.deepEqual([byId.dD.position, byId.dD.classId, byId.dD.classPosition, byId.dD.points, byId.dD.classPoints], [4, 'NOVATO', 1, 12, 25]);
  assert.deepEqual([byId.dE.position, byId.dE.classId, byId.dE.classPosition, byId.dE.points, byId.dE.classPoints], [5, 'AM', 2, 10, 18]);
  assert.deepEqual([byId.dF.position, byId.dF.classId, byId.dF.classPosition, byId.dF.points, byId.dF.classPoints], [6, 'NOVATO', 2, 8, 18]);

  // Independent class standings: Piloto B gets 18 general and 25 AM — NEVER 43!
  const proSt = Multiclass.computeClassStandings(s, 'PRO', db.drivers, db.races, normRace, norm, db);
  const amSt = Multiclass.computeClassStandings(s, 'AM', db.drivers, db.races, normRace, norm, db);
  const novSt = Multiclass.computeClassStandings(s, 'NOVATO', db.drivers, db.races, normRace, norm, db);

  assert.deepEqual(proSt.map(x => [x.id, x._s.points]), [['dA', 25], ['dC', 18]]);
  assert.deepEqual(amSt.map(x => [x.id, x._s.points]), [['dB', 25], ['dE', 18]]);
  assert.deepEqual(novSt.map(x => [x.id, x._s.points]), [['dD', 25], ['dF', 18]]);

  // Every driver appears exactly once across class tables
  const allClassIds = [...proSt, ...amSt, ...novSt].map(x => x.id);
  assert.equal(allClassIds.length, 6);
  assert.equal(new Set(allClassIds).size, 6);
});

test('02: mid-season reclassification applies to future races while preserving historical race class', () => {
  const db = makeSpecGtsMulticlassDb();
  const s = db.seasons[0];
  const norm = v => CategoriesLib.normalizeCategoryId(db, v);
  const getDriver = id => db.drivers.find(d => d.id === id);

  // Round 1: Piloto D races in NOVATO and wins NOVATO
  const race1 = {
    id: 'r1',
    seasonId: s.id,
    results: [
      { driverId: 'dA', position: 1, classId: 'PRO' },
      { driverId: 'dD', position: 2, classId: 'NOVATO' },
      { driverId: 'dF', position: 3, classId: 'NOVATO' }
    ]
  };

  // Reclassify Piloto D to AM for future races ONLY (without mutating race1)
  s.driverClasses.dD = 'AM';

  // Round 2: Piloto D races as AM (resolved from driverClasses when classId not explicitly overridden)
  const race2 = {
    id: 'r2',
    seasonId: s.id,
    results: [
      { driverId: 'dA', position: 1, classId: 'PRO' },
      { driverId: 'dD', position: 2 }, // Future race uses new AM class!
      { driverId: 'dB', position: 3, classId: 'AM' }
    ]
  };
  db.races = [race1, race2];
  const normRace = r => Multiclass.computeRaceClassPositionsAndPoints(r.results, s, db, norm, getDriver);

  const r1Computed = normRace(race1);
  const r2Computed = normRace(race2);
  // Historical result in R1 preserved as NOVATO!
  assert.equal(r1Computed.find(x => x.driverId === 'dD').classId, 'NOVATO');
  assert.equal(r1Computed.find(x => x.driverId === 'dD').classPosition, 1);
  assert.equal(r1Computed.find(x => x.driverId === 'dD').classPoints, 25);
  // Future result in R2 uses new AM class!
  assert.equal(r2Computed.find(x => x.driverId === 'dD').classId, 'AM');
  assert.equal(r2Computed.find(x => x.driverId === 'dD').classPosition, 1);
  assert.equal(r2Computed.find(x => x.driverId === 'dD').classPoints, 25);

  // Class standings preserve R1 NOVATO points AND credit R2 AM points independently
  const novSt = Multiclass.computeClassStandings(s, 'NOVATO', db.drivers, db.races, normRace, norm, db);
  const amSt = Multiclass.computeClassStandings(s, 'AM', db.drivers, db.races, normRace, norm, db);
  assert.equal(novSt.find(x => x.id === 'dD')._s.points, 25);
  assert.equal(amSt.find(x => x.id === 'dD')._s.points, 25);
});

test('03 & 06: DNF, penalties, tie-breakers, and correcting a result recalculate cleanly without corrupting other classes', () => {
  const db = makeSpecGtsMulticlassDb();
  const s = db.seasons[0];
  const norm = v => CategoriesLib.normalizeCategoryId(db, v);
  const getDriver = id => db.drivers.find(d => d.id === id);

  const race1 = {
    id: 'r1',
    seasonId: s.id,
    results: [
      { driverId: 'dA', position: 1, classId: 'PRO', penaltyPoints: 5 }, // 25 - 5 = 20 gral & 20 PRO
      { driverId: 'dC', position: 2, classId: 'PRO', dnf: true },         // DNF -> 0 pts, 0 wins/podiums, 1 start
      { driverId: 'dB', position: 3, classId: 'AM' },                     // P1 AM (25 pts AM), P3 gral (15 pts gral)
      { driverId: 'dE', position: 4, classId: 'AM' }                      // P2 AM (18 pts AM), P4 gral (12 pts gral)
    ]
  };
  db.races = [race1];
  const normRace = r => Multiclass.computeRaceClassPositionsAndPoints(r.results, s, db, norm, getDriver);
  const res1 = Object.fromEntries(normRace(race1).map(x => [x.driverId, x]));

  assert.equal(res1.dA.points, 20);
  assert.equal(res1.dA.classPoints, 20);
  assert.equal(res1.dC.dnf, true);
  assert.equal(res1.dC.points, 0);
  assert.equal(res1.dC.classPoints, 0);
  assert.equal(res1.dB.classPosition, 1);
  assert.equal(res1.dB.classPoints, 25);

  const proSt = Multiclass.computeClassStandings(s, 'PRO', db.drivers, db.races, normRace, norm, db);
  assert.equal(proSt.find(x => x.id === 'dC')._s.starts, 1);
  assert.equal(proSt.find(x => x.id === 'dC')._s.podiums, 0);
  assert.equal(proSt.find(x => x.id === 'dC')._s.points, 0);

  // Correcting Piloto A's penalty to 0 recalculates PRO & General without altering AM class standings!
  race1.results[0].penaltyPoints = 0;
  const amAfter = Multiclass.computeClassStandings(s, 'AM', db.drivers, db.races, normRace, norm, db);
  const proAfter = Multiclass.computeClassStandings(s, 'PRO', db.drivers, db.races, normRace, norm, db);
  assert.equal(proAfter.find(x => x.id === 'dA')._s.points, 25);
  assert.deepEqual(amAfter.map(x => [x.id, x._s.points]), [['dB', 25], ['dE', 18]]);
});

test('02: optional class suggestions work without imposing hardcoded rating thresholds', () => {
  const classes = Multiclass.DEFAULT_LEVEL_PRESETS;
  const drivers = [
    { id: 'd1', name: 'A', score: 92 },
    { id: 'd2', name: 'B', score: 85 },
    { id: 'd3', name: 'C', score: 68 },
    { id: 'd4', name: 'D', score: 62 },
    { id: 'd5', name: 'E', score: 45 },
    { id: 'd6', name: 'F', score: 30 }
  ];

  // Proportional mode distributes across classes with zero hardcoded thresholds
  const prop = Multiclass.suggestDriverClasses(drivers, classes, { mode: 'proportional' });
  assert.deepEqual(prop, { d1: 'PRO', d2: 'PRO', d3: 'AM', d4: 'AM', d5: 'NOVATO', d6: 'NOVATO' });

  // Admin-configured thresholds mode respects exact custom thresholds
  const custom = Multiclass.suggestDriverClasses(drivers, classes, {
    mode: 'thresholds',
    thresholds: { PRO: 80, AM: 50 }
  });
  assert.deepEqual(custom, { d1: 'PRO', d2: 'PRO', d3: 'AM', d4: 'AM', d5: 'NOVATO', d6: 'NOVATO' });
});

test('05: final awards recognize General Champion and individual Champion for each configured class', () => {
  const db = makeSpecGtsMulticlassDb();
  const s = db.seasons[0];
  const norm = v => CategoriesLib.normalizeCategoryId(db, v);
  const getDriver = id => db.drivers.find(d => d.id === id);

  db.races = [
    {
      id: 'r1',
      seasonId: s.id,
      results: [
        { driverId: 'dA', position: 1, classId: 'PRO' },
        { driverId: 'dB', position: 2, classId: 'AM' },
        { driverId: 'dC', position: 3, classId: 'PRO' },
        { driverId: 'dD', position: 4, classId: 'NOVATO' },
        { driverId: 'dE', position: 5, classId: 'AM' },
        { driverId: 'dF', position: 6, classId: 'NOVATO' }
      ]
    },
    {
      id: 'r2',
      seasonId: s.id,
      results: [
        { driverId: 'dA', position: 1, classId: 'PRO' },
        { driverId: 'dE', position: 2, classId: 'AM' },
        { driverId: 'dB', position: 3, classId: 'AM' },
        { driverId: 'dC', position: 4, classId: 'PRO' },
        { driverId: 'dD', position: 5, classId: 'NOVATO' },
        { driverId: 'dF', position: 6, classId: 'NOVATO' }
      ]
    }
  ];
  const normRace = r => Multiclass.computeRaceClassPositionsAndPoints(r.results, s, db, norm, getDriver);

  // Build General standings
  const genStats = {};
  db.drivers.forEach(d => { genStats[d.id] = { points: 0, starts: 0, wins: 0, podiums: 0, poles: 0, fast: 0, bestFinish: Infinity }; });
  db.races.forEach(r => normRace(r).forEach(x => {
    const st = genStats[x.driverId];
    st.starts++;
    st.points += x.points;
    if (x.position === 1) st.wins++;
    if (x.position <= 3) st.podiums++;
    if (x.position < st.bestFinish) st.bestFinish = x.position;
  }));
  const genSt = db.drivers.map(d => ({ ...d, _s: genStats[d.id] })).sort(Multiclass.compareStandingsEntries);

  const awards = Multiclass.computeMulticlassChampions(
    s,
    true,
    genSt,
    cid => Multiclass.computeClassStandings(s, cid, db.drivers, db.races, normRace, norm, db),
    null,
    norm,
    db
  );
  assert.equal(awards.general.id, 'dA'); // Piloto A
  assert.equal(awards.classes.length, 3);
  assert.equal(awards.classes.find(c => c.classId === 'PRO').champion.id, 'dA');
  assert.equal(awards.classes.find(c => c.classId === 'AM').champion.id, 'dB'); // Tied 43-43, dB & dE both 1 win, tiebreaker -> dB (Piloto B < Piloto E)
  assert.equal(awards.classes.find(c => c.classId === 'NOVATO').champion.id, 'dD');
});

test('05: UI exposes driver-level builder, suggestions, tabs, profile level badges, DNF/penalty inputs, and styles', () => {
  assert.match(html, /<script src="multiclass\.js\?v=[^"]+"><\/script>/);
  assert.match(html, /id="champClassTabs"/);
  assert.match(html, /id="homeClassTabs"/);
  assert.match(html, /id="seasonMulticlassToggle"/);
  assert.match(html, /id="newSeasonClassList"/);
  assert.match(html, /id="newSeasonSuggestBar"/);
  assert.match(html, /id="cfgMulticlassToggle"/);
  assert.match(html, /id="cfgClassList"/);
  assert.match(html, /loadDefaultLevelPresets\('new'\)/);
  assert.match(html, /addMulticlassLevel\('new'\)/);

  for (const fnName of [
    'isMulticlassSeason',
    'getSeasonClassObjects',
    'getSeasonClassObject',
    'getSeasonClassBadge',
    'getDriverClassInSeason',
    'classStandings',
    'classChampionOf',
    'allChampionsOf',
    'getDriverClassChampionships',
    'setChampClassTab',
    'setHomeClassTab',
    'renderMulticlassTabsBar',
    'setRaceCardViewTab',
    'renderMulticlassRaceTable',
    'loadDefaultLevelPresets',
    'addMulticlassLevel',
    'moveMulticlassLevel',
    'applyMulticlassSuggestions',
    'setSeasonDriverClass',
    'applyDriverClassToHistory',
    'recomputeRaceBuilderPoints'
  ]) {
    assert.match(script, new RegExp(`(?:async\\s+)?function ${fnName}\\(`), `Expected script.js to define ${fnName}`);
  }

  for (const selector of [
    '.multiclassBadge',
    '.multiclassTabsBar',
    '.mcTabBtn',
    '.mcLevelRow',
    '.mcSuggestBar',
    '.mcFixHistoryBtn',
    '.badgeDnf',
    '.badgePenalty',
    '.multiclassAwardsWrap',
    '.raceBuilder.is-multiclass'
  ]) {
    assert.ok(css.includes(selector), `Expected style.css to include ${selector}`);
  }
});

test('Firebase sync produces a safe incremental patch for driver-level multiclass seasons and dual-result races', () => {
  const remote = {
    updatedAt: 1000,
    activeSeason: 's1',
    seasons: [{ id: 's1', name: 'Copa GTS', category: 'GT', multiclass: false }],
    races: []
  };
  const snapshot = {
    updatedAt: 2000,
    activeSeason: 's_gts_mc',
    seasons: [
      { id: 's1', name: 'Copa GTS', category: 'GT', multiclass: false },
      {
        id: 's_gts_mc',
        name: 'Copa GTS Multiclase',
        category: 'GT',
        multiclass: true,
        classes: Multiclass.DEFAULT_LEVEL_PRESETS,
        generalScoring: { points: [25, 18, 15, 12, 10, 8], pole: false, fast: false },
        classScoring: {
          PRO: { points: [25, 18, 15], pole: false, fast: false },
          AM: { points: [25, 18, 15], pole: false, fast: false },
          NOVATO: { points: [25, 18, 15], pole: false, fast: false }
        },
        driverClasses: { dA: 'PRO', dB: 'AM', dD: 'NOVATO' }
      }
    ],
    races: [
      {
        id: 'r_mc_1',
        seasonId: 's_gts_mc',
        category: 'GT',
        multiclass: true,
        results: [
          { driverId: 'dA', position: 1, points: 25, category: 'GT', classId: 'PRO', classPosition: 1, classPoints: 25 },
          { driverId: 'dB', position: 2, points: 18, category: 'GT', classId: 'AM', classPosition: 1, classPoints: 25 }
        ]
      }
    ]
  };
  assert.deepEqual(FirebaseSync.missingProtectedEntities(remote, snapshot), []);
  const patch = FirebaseSync.buildUpdatePatch(remote, snapshot);
  assert.equal(patch['seasons/1'].category, 'GT');
  assert.equal(patch['seasons/1'].multiclass, true);
  assert.equal(patch['seasons/1'].classes.length, 3);
  assert.equal(patch['races/0'].results[1].classId, 'AM');
  assert.equal(patch['races/0'].results[1].classPoints, 25);
});
