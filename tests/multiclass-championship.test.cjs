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

function makeSampleMulticlassDb() {
  const db = {
    points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
    pole: true,
    fast: false,
    categories: [
      { id: 'GT', name: 'GTS', acronym: 'GTS', color: '#ef4444', archived: false, order: 0 },
      { id: 'PRO', name: 'PRO', acronym: 'PRO', color: '#3b82f6', archived: false, order: 1 },
      { id: 'AM', name: 'AM', acronym: 'AM', color: '#22c55e', archived: false, order: 2 }
    ],
    drivers: [
      { id: 'd1', name: 'Carlos', category: 'GT', categories: ['GT'] },
      { id: 'd2', name: 'Miguel', category: 'GT', categories: ['GT'] },
      { id: 'd3', name: 'Fernando', category: 'PRO', categories: ['PRO'] },
      { id: 'd4', name: 'Alejandro', category: 'GT', categories: ['GT'] },
      { id: 'd5', name: 'José', category: 'PRO', categories: ['PRO'] },
      { id: 'd6', name: 'David', category: 'AM', categories: ['AM'] },
      { id: 'd7', name: 'Luis', category: 'PRO', categories: ['PRO'] },
      { id: 'd8', name: 'Manuel', category: 'AM', categories: ['AM'] }
    ],
    seasons: [
      {
        id: 's_mc',
        name: 'Copa Multiclase 2026',
        year: '2026',
        rounds: 2,
        multiclass: true,
        category: 'GT',
        categories: ['GT', 'PRO', 'AM'],
        generalScoring: { points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], pole: true, fast: false },
        classScoring: {
          GT: { points: [25, 18, 15, 12], pole: true, fast: false },
          PRO: { points: [20, 15, 12, 10], pole: true, fast: false },
          AM: { points: [15, 10, 8, 6], pole: false, fast: false }
        },
        driverIds: ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8'],
        driverClasses: {
          d1: 'GT',
          d2: 'GT',
          d3: 'PRO',
          d4: 'GT',
          d5: 'PRO',
          d6: 'AM',
          d7: 'PRO',
          d8: 'AM'
        },
        champType: 'both'
      }
    ],
    races: []
  };
  return db;
}

test('multiclass.js, script.js, and analysis.js parse cleanly with no syntax errors', () => {
  assert.doesNotThrow(() => new vm.Script(script, { filename: 'script.js' }));
  assert.doesNotThrow(() => new vm.Script(analysis, { filename: 'analysis.js' }));
});

test('Requirement 1: multiclass config toggles cleanly and supports independent scoring per category', () => {
  const db = makeSampleMulticlassDb();
  const s = db.seasons[0];
  const norm = v => CategoriesLib.normalizeCategoryId(db, v);

  assert.equal(Multiclass.isMulticlassSeason(s, norm), true);
  assert.deepEqual(Multiclass.getSeasonClasses(s, norm), ['GT', 'PRO', 'AM']);

  // Single-class season returns false and keeps single category
  const single = { id: 's_single', multiclass: false, category: 'GT', categories: ['GT'] };
  assert.equal(Multiclass.isMulticlassSeason(single, norm), false);
  assert.deepEqual(Multiclass.getSeasonClasses(single, norm), ['GT']);

  // Multiclass with <2 categories falls back safely to non-multiclass
  const invalidMulti = { id: 's_bad', multiclass: true, category: 'GT', categories: ['GT'] };
  assert.equal(Multiclass.isMulticlassSeason(invalidMulti, norm), false);

  // Independent scoring configs per class
  assert.deepEqual(Multiclass.getGeneralScoringConfig(s, db).points, [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]);
  assert.deepEqual(Multiclass.getClassScoringConfig(s, 'GT', db, norm).points, [25, 18, 15, 12]);
  assert.deepEqual(Multiclass.getClassScoringConfig(s, 'PRO', db, norm).points, [20, 15, 12, 10]);
  assert.deepEqual(Multiclass.getClassScoringConfig(s, 'AM', db, norm).points, [15, 10, 8, 6]);
  assert.equal(Multiclass.getClassScoringConfig(s, 'PRO', db, norm).pole, true);
  assert.equal(Multiclass.getClassScoringConfig(s, 'AM', db, norm).pole, false);
});

test('Requirement 4: each driver receives independent overall and class positions & points without cross-interference', () => {
  const db = makeSampleMulticlassDb();
  const s = db.seasons[0];
  const norm = v => CategoriesLib.normalizeCategoryId(db, v);
  const getDriver = id => db.drivers.find(d => d.id === id);

  const rawRace = [
    { driverId: 'd1', position: 1, pole: true, classPole: true, classId: 'GT' },    // Carlos (GTS): P1 Gen (25+1=26), P1 GTS (25+1=26)
    { driverId: 'd2', position: 2, pole: false, classPole: false, classId: 'GT' },  // Miguel (GTS): P2 Gen (18), P2 GTS (18)
    { driverId: 'd3', position: 3, pole: false, classPole: true, classId: 'PRO' },  // Fernando (PRO): P3 Gen (15), P1 PRO (20+1=21)
    { driverId: 'd4', position: 4, pole: false, classPole: false, classId: 'GT' },  // Alejandro (GTS): P4 Gen (12), P3 GTS (15)
    { driverId: 'd5', position: 5, pole: false, classPole: false, classId: 'PRO' }, // José (PRO): P5 Gen (10), P2 PRO (15)
    { driverId: 'd6', position: 6, pole: false, classPole: true, classId: 'AM' },   // David (AM): P6 Gen (8), P1 AM (15, pole disabled in AM -> 15)
    { driverId: 'd7', position: 7, pole: false, classPole: false, classId: 'PRO' }, // Luis (PRO): P7 Gen (6), P3 PRO (12)
    { driverId: 'd8', position: 8, pole: false, classPole: false, classId: 'AM' }   // Manuel (AM): P8 Gen (4), P2 AM (10)
  ];

  const computed = Multiclass.computeRaceClassPositionsAndPoints(rawRace, s, db, norm, getDriver);
  const byId = Object.fromEntries(computed.map(r => [r.driverId, r]));

  // Carlos (GTS)
  assert.equal(byId.d1.position, 1);
  assert.equal(byId.d1.points, 26);
  assert.equal(byId.d1.classPosition, 1);
  assert.equal(byId.d1.classPoints, 26);

  // Fernando (PRO) — P3 overall (15 pts), P1 PRO (20 + 1 pole = 21 pts)
  assert.equal(byId.d3.position, 3);
  assert.equal(byId.d3.points, 15);
  assert.equal(byId.d3.classPosition, 1);
  assert.equal(byId.d3.classPoints, 21);
  assert.equal(byId.d3.pole, false);
  assert.equal(byId.d3.classPole, true);

  // Alejandro (GTS) — P4 overall (12 pts), P3 GTS (15 pts)
  assert.equal(byId.d4.position, 4);
  assert.equal(byId.d4.points, 12);
  assert.equal(byId.d4.classPosition, 3);
  assert.equal(byId.d4.classPoints, 15);

  // David (AM) — P6 overall (8 pts), P1 AM (15 pts; AM pole bonus disabled)
  assert.equal(byId.d6.position, 6);
  assert.equal(byId.d6.points, 8);
  assert.equal(byId.d6.classPosition, 1);
  assert.equal(byId.d6.classPoints, 15);

  // Manuel (AM) — P8 overall (4 pts), P2 AM (10 pts)
  assert.equal(byId.d8.position, 8);
  assert.equal(byId.d8.points, 4);
  assert.equal(byId.d8.classPosition, 2);
  assert.equal(byId.d8.classPoints, 10);

  // Changing PRO scoring NEVER interferes with General points or GTS/AM class points
  s.classScoring.PRO = { points: [50, 30, 10], pole: false, fast: false };
  const recomputed = Multiclass.computeRaceClassPositionsAndPoints(rawRace, s, db, norm, getDriver);
  const byId2 = Object.fromEntries(recomputed.map(r => [r.driverId, r]));
  assert.equal(byId2.d3.points, 15);       // General unchanged!
  assert.equal(byId2.d3.classPoints, 50);  // PRO class updated!
  assert.equal(byId2.d1.classPoints, 26);  // GTS unchanged!
  assert.equal(byId2.d6.classPoints, 15);  // AM unchanged!
});

test('Requirements 2, 3, and 6: general standings, independent per-class standings, and final awards', () => {
  const db = makeSampleMulticlassDb();
  const s = db.seasons[0];
  const norm = v => CategoriesLib.normalizeCategoryId(db, v);
  const getDriver = id => db.drivers.find(d => d.id === id);

  const race1 = {
    id: 'r1',
    seasonId: 's_mc',
    results: [
      { driverId: 'd1', position: 1, pole: true, classPole: true, classId: 'GT' },
      { driverId: 'd2', position: 2, pole: false, classPole: false, classId: 'GT' },
      { driverId: 'd3', position: 3, pole: false, classPole: true, classId: 'PRO' },
      { driverId: 'd4', position: 4, pole: false, classPole: false, classId: 'GT' },
      { driverId: 'd5', position: 5, pole: false, classPole: false, classId: 'PRO' },
      { driverId: 'd6', position: 6, pole: false, classPole: false, classId: 'AM' },
      { driverId: 'd7', position: 7, pole: false, classPole: false, classId: 'PRO' },
      { driverId: 'd8', position: 8, pole: false, classPole: false, classId: 'AM' }
    ]
  };
  const race2 = {
    id: 'r2',
    seasonId: 's_mc',
    results: [
      { driverId: 'd2', position: 1, pole: false, classPole: false, classId: 'GT' },  // Miguel wins overall & GTS
      { driverId: 'd1', position: 2, pole: true, classPole: true, classId: 'GT' },    // Carlos P2 overall & GTS + pole
      { driverId: 'd5', position: 3, pole: false, classPole: false, classId: 'PRO' }, // José P3 overall, P1 PRO (20)
      { driverId: 'd3', position: 4, pole: false, classPole: true, classId: 'PRO' },  // Fernando P4 overall, P2 PRO (15+1=16)
      { driverId: 'd4', position: 5, pole: false, classPole: false, classId: 'GT' },  // Alejandro P5 overall, P3 GTS (15)
      { driverId: 'd8', position: 6, pole: false, classPole: false, classId: 'AM' },  // Manuel P6 overall, P1 AM (15)
      { driverId: 'd6', position: 7, pole: false, classPole: false, classId: 'AM' },  // David P7 overall, P2 AM (10)
      { driverId: 'd7', position: 8, pole: false, classPole: false, classId: 'PRO' }  // Luis P8 overall, P3 PRO (12)
    ]
  };
  db.races = [race1, race2];

  const normRace = r => Multiclass.computeRaceClassPositionsAndPoints(r.results, s, db, norm, getDriver);

  // Build General standings
  const generalStats = {};
  db.drivers.forEach(d => { generalStats[d.id] = { points: 0, starts: 0, wins: 0, podiums: 0, poles: 0, fast: 0 }; });
  db.races.forEach(r => {
    normRace(r).forEach(x => {
      const st = generalStats[x.driverId];
      st.starts++;
      st.points += x.points;
      if (x.position === 1) st.wins++;
      if (x.position <= 3) st.podiums++;
      if (x.pole) st.poles++;
    });
  });
  const generalStandings = db.drivers
    .map(d => ({ ...d, _s: generalStats[d.id] }))
    .sort((a, b) => b._s.points - a._s.points || b._s.wins - a._s.wins || b._s.podiums - a._s.podiums);

  // General checks: Carlos = 26 + 19 = 45, Miguel = 18 + 25 = 43, Fernando = 15 + 12 = 27, José = 10 + 15 = 25
  assert.equal(generalStandings.length, 8);
  assert.equal(generalStandings[0].id, 'd1'); // Carlos 45 pts
  assert.equal(generalStandings[0]._s.points, 45);
  assert.equal(generalStandings[1].id, 'd2'); // Miguel 43 pts
  assert.equal(generalStandings[1]._s.points, 43);

  // Independent Class Standings:
  const gtStandings = Multiclass.computeClassStandings(s, 'GT', db.drivers, db.races, normRace, norm);
  const proStandings = Multiclass.computeClassStandings(s, 'PRO', db.drivers, db.races, normRace, norm);
  const amStandings = Multiclass.computeClassStandings(s, 'AM', db.drivers, db.races, normRace, norm);

  assert.deepEqual(gtStandings.map(d => d.id), ['d1', 'd2', 'd4']);
  assert.equal(gtStandings[0]._s.points, 45); // 26 + 19
  assert.equal(gtStandings[2]._s.podiums, 2); // Alejandro P3 in GTS both races! (0 overall podiums, 2 class podiums!)
  assert.equal(generalStats.d4.podiums, 0);

  // PRO: Fernando = (20+1) + (15+1) = 37 pts, 1 win, 2 podiums, 2 poles; José = 15 + 20 = 35 pts, 1 win
  assert.deepEqual(proStandings.map(d => d.id), ['d3', 'd5', 'd7']);
  assert.equal(proStandings[0]._s.points, 37);
  assert.equal(proStandings[0]._s.wins, 1);
  assert.equal(proStandings[0]._s.podiums, 2);
  assert.equal(proStandings[0]._s.poles, 2);
  assert.equal(proStandings[1]._s.points, 35);
  assert.equal(proStandings[1]._s.wins, 1);

  // AM: David = 15 + 10 = 25 (1 win), Manuel = 10 + 15 = 25 (1 win) -> tie-breaker alphabetical David vs Manuel
  assert.deepEqual(amStandings.map(d => d.id), ['d6', 'd8']);
  assert.equal(amStandings[0]._s.points, 25);
  assert.equal(amStandings[0]._s.wins, 1);
  assert.equal(amStandings[1]._s.points, 25);
  assert.equal(amStandings[1]._s.wins, 1);

  // Requirement 6: Awards before completion -> empty
  const premature = Multiclass.computeMulticlassChampions(
    s,
    false,
    generalStandings,
    cid => Multiclass.computeClassStandings(s, cid, db.drivers, db.races, normRace, norm),
    null,
    norm
  );
  assert.equal(premature.general, null);
  assert.deepEqual(premature.classes, []);

  // Requirement 6: Awards on completion -> General Champion + Individual Champion for EVERY class!
  const awards = Multiclass.computeMulticlassChampions(
    s,
    true,
    generalStandings,
    cid => Multiclass.computeClassStandings(s, cid, db.drivers, db.races, normRace, norm),
    null,
    norm
  );
  assert.equal(awards.general.id, 'd1'); // Carlos
  assert.equal(awards.classes.length, 3);
  assert.equal(awards.classes.find(c => c.categoryId === 'GT').champion.id, 'd1');  // Carlos (GTS)
  assert.equal(awards.classes.find(c => c.categoryId === 'PRO').champion.id, 'd3'); // Fernando (PRO)
  assert.equal(awards.classes.find(c => c.categoryId === 'AM').champion.id, 'd6');  // David (AM)
});

test('Requirement 5: UI exposes multiclass tabs, config controls, dual race results, awards, and styles', () => {
  assert.match(html, /<script src="multiclass\.js\?v=[^"]+"><\/script>/);
  assert.match(html, /id="champClassTabs"/);
  assert.match(html, /id="homeClassTabs"/);
  assert.match(html, /id="seasonMulticlassToggle"/);
  assert.match(html, /id="newSeasonMulticlassCats"/);
  assert.match(html, /id="newSeasonClassScoringList"/);
  assert.match(html, /id="cfgMulticlassToggle"/);
  assert.match(html, /id="cfgClassScoringList"/);
  assert.match(html, /id="raceBuilderHead"/);

  for (const fnName of [
    'isMulticlassSeason',
    'getSeasonClasses',
    'getDriverClassInSeason',
    'classStandings',
    'classChampionOf',
    'allChampionsOf',
    'setChampClassTab',
    'setHomeClassTab',
    'renderMulticlassTabsBar',
    'setRaceCardViewTab',
    'renderMulticlassRaceTable',
    'toggleNewSeasonMulticlass',
    'toggleCfgMulticlass',
    'setSeasonDriverClass',
    'recomputeRaceBuilderPoints'
  ]) {
    assert.match(script, new RegExp(`(?:async\\s+)?function ${fnName}\\(`), `Expected script.js to define ${fnName}`);
  }

  for (const selector of [
    '.multiclassBadge',
    '.multiclassTabsBar',
    '.mcTabBtn',
    '.multiclassAwardsWrap',
    '.mcAwardCard',
    '.mcClassScoringCard',
    '.raceBuilder.is-multiclass'
  ]) {
    assert.ok(css.includes(selector), `Expected style.css to include ${selector}`);
  }
});

test('Firebase sync produces a safe incremental patch for multiclass seasons and dual-result races', () => {
  const remote = {
    updatedAt: 1000,
    activeSeason: 's1',
    seasons: [{ id: 's1', name: 'Copa GTS', category: 'GT', multiclass: false }],
    races: []
  };
  const snapshot = {
    updatedAt: 2000,
    activeSeason: 's_mc',
    seasons: [
      { id: 's1', name: 'Copa GTS', category: 'GT', multiclass: false },
      {
        id: 's_mc',
        name: 'Copa Multiclase',
        multiclass: true,
        category: 'GT',
        categories: ['GT', 'PRO', 'AM'],
        generalScoring: { points: [25, 18, 15], pole: true, fast: false },
        classScoring: {
          GT: { points: [25, 18, 15], pole: true, fast: false },
          PRO: { points: [20, 15, 12], pole: true, fast: false },
          AM: { points: [15, 10, 8], pole: false, fast: false }
        },
        driverClasses: { d1: 'GT', d3: 'PRO', d6: 'AM' }
      }
    ],
    races: [
      {
        id: 'r_mc_1',
        seasonId: 's_mc',
        multiclass: true,
        results: [
          { driverId: 'd1', position: 1, points: 26, classId: 'GT', classPosition: 1, classPoints: 26 },
          { driverId: 'd3', position: 2, points: 18, classId: 'PRO', classPosition: 1, classPoints: 20 }
        ]
      }
    ]
  };
  assert.deepEqual(FirebaseSync.missingProtectedEntities(remote, snapshot), []);
  const patch = FirebaseSync.buildUpdatePatch(remote, snapshot);
  assert.equal(patch['seasons/1'].multiclass, true);
  assert.deepEqual(patch['seasons/1'].categories, ['GT', 'PRO', 'AM']);
  assert.equal(patch['races/0'].results[1].classPosition, 1);
  assert.equal(patch['races/0'].results[1].classPoints, 20);
});
