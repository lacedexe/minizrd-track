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

function makeGtsMasterProAmDb() {
  return {
    points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
    pole: true,
    fast: false,
    categories: CategoriesLib.ensureCategoriesCatalog({ categories: [] }),
    drivers: [
      { id: 'd1', name: 'Carlos', category: 'GT', categories: ['GT'] },
      { id: 'd2', name: 'Miguel', category: 'GT', categories: ['GT'] },
      { id: 'd3', name: 'Fernando', category: 'GT', categories: ['GT'] },
      { id: 'd4', name: 'Alejandro', category: 'GT', categories: ['GT'] },
      { id: 'd5', name: 'Jose', category: 'GT', categories: ['GT'] },
      { id: 'd6', name: 'David', category: 'GT', categories: ['GT'] },
      { id: 'd7', name: 'Luis', category: 'GT', categories: ['GT'] },
      { id: 'd8', name: 'Manuel', category: 'GT', categories: ['GT'] }
    ],
    seasons: [
      {
        id: 's_mc_2026',
        name: 'Copa GTS Multiclase 2026',
        year: '2026',
        rounds: 2,
        category: 'GT', // Una sola categoría de vehículos; NO requiere 2+ categorías
        multiclass: true,
        classes: Multiclass.DEFAULT_MULTICLASS_CLASSES.map(c => ({ ...c })),
        generalScoring: { points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], pole: true, fast: false },
        classScoring: {
          GTS: { points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], pole: true, fast: false },
          MASTER: { points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], pole: true, fast: false },
          PRO_AM: { points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], pole: true, fast: false }
        },
        driverIds: ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8'],
        driverClasses: {
          d1: 'GTS',
          d2: 'GTS',
          d3: 'GTS',
          d4: 'GTS',
          d5: 'MASTER',
          d6: 'MASTER',
          d7: 'PRO_AM',
          d8: 'PRO_AM'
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

test('1. Configuración: activar multiclase crea GTS / MASTER / PRO/AM sin exigir 2 categorías de vehículos', () => {
  const db = makeGtsMasterProAmDb();
  const norm = v => CategoriesLib.normalizeCategoryId(db, v);

  // Even a freshly flagged multiclass season with empty classes[] defaults automatically to GTS, MASTER, PRO/AM
  const freshSeason = { id: 's_fresh', name: 'Nuevo', category: 'GT', multiclass: true, classes: [] };
  assert.equal(Multiclass.isMulticlassSeason(freshSeason, db, norm), true);
  assert.deepEqual(
    Multiclass.normalizeSeasonClasses(freshSeason, db, norm).map(c => ({ id: c.id, acronym: c.acronym })),
    [
      { id: 'GTS', acronym: 'GTS' },
      { id: 'MASTER', acronym: 'MASTER' },
      { id: 'PRO_AM', acronym: 'PRO/AM' }
    ]
  );

  // Single-class traditional championship remains 100% intact
  const single = { id: 's_single', multiclass: false, category: 'GT', classes: [] };
  assert.equal(Multiclass.isMulticlassSeason(single, db, norm), false);
});

test('1 & 4. Selector por clase: agregar, cambiar y eliminar pilotos evitando duplicados entre clases', () => {
  const db = makeGtsMasterProAmDb();
  const classes = Multiclass.DEFAULT_MULTICLASS_CLASSES;
  let roster = {};

  // Add pilots manually to each class
  roster = Multiclass.assignDriverToClass(roster, 'd1', 'GTS');
  roster = Multiclass.assignDriverToClass(roster, 'd5', 'MASTER');
  roster = Multiclass.assignDriverToClass(roster, 'd7', 'PRO_AM');

  let state = Multiclass.getClassRosters(classes, roster, db.drivers);
  assert.deepEqual(state.rosters.GTS.map(d => d.id), ['d1']);
  assert.deepEqual(state.rosters.MASTER.map(d => d.id), ['d5']);
  assert.deepEqual(state.rosters.PRO_AM.map(d => d.id), ['d7']);
  assert.equal(state.unassigned.length, 5);

  // Moving d1 to MASTER removes d1 from GTS automatically — never in two classes at once!
  roster = Multiclass.assignDriverToClass(roster, 'd1', 'MASTER');
  state = Multiclass.getClassRosters(classes, roster, db.drivers);
  assert.deepEqual(state.rosters.GTS.map(d => d.id), []);
  assert.deepEqual(state.rosters.MASTER.map(d => d.id), ['d1', 'd5']);
  assert.deepEqual(state.rosters.PRO_AM.map(d => d.id), ['d7']);

  // Removing d5 makes d5 unassigned again
  roster = Multiclass.removeDriverFromClasses(roster, 'd5');
  state = Multiclass.getClassRosters(classes, roster, db.drivers);
  assert.deepEqual(state.rosters.MASTER.map(d => d.id), ['d1']);
  assert.ok(state.unassigned.some(d => d.id === 'd5'));

  const validation = Multiclass.validateExclusiveDriverClasses({ multiclass: true, classes, driverClasses: roster }, db);
  assert.equal(validation.ok, true);
  assert.deepEqual(validation.duplicates, []);
});

test('2 & 3. Escenario exacto: piloto MASTER queda 5.º general y 1.º de MASTER con 4 tablas independientes (GENERAL, GTS, MASTER, PRO/AM)', () => {
  const db = makeGtsMasterProAmDb();
  const s = db.seasons[0];
  const norm = v => CategoriesLib.normalizeCategoryId(db, v);
  const getDriver = id => db.drivers.find(d => d.id === id);

  // Race 1: d1..d4 (GTS) finish P1..P4, d5 (MASTER) finishes 5th overall & 1st MASTER, d7 (PRO/AM) finishes 6th overall & 1st PRO/AM
  const race1 = {
    id: 'r1',
    seasonId: s.id,
    category: 'GT',
    results: [
      { driverId: 'd1', position: 1, pole: true, classId: 'GTS' },
      { driverId: 'd2', position: 2, classId: 'GTS' },
      { driverId: 'd3', position: 3, classId: 'GTS' },
      { driverId: 'd4', position: 4, classId: 'GTS' },
      { driverId: 'd5', position: 5, classId: 'MASTER' },
      { driverId: 'd7', position: 6, classId: 'PRO_AM' },
      { driverId: 'd6', position: 7, classId: 'MASTER' },
      { driverId: 'd8', position: 8, classId: 'PRO_AM' }
    ]
  };
  db.races = [race1];

  const normRace = r => Multiclass.computeRaceClassPositionsAndPoints(r.results, s, db, norm, getDriver);
  const computed = normRace(race1);
  const byId = Object.fromEntries(computed.map(x => [x.driverId, x]));

  // All entries preserve single vehicle category GT
  computed.forEach(x => assert.equal(x.category, 'GT'));

  // Exact user example: d5 (MASTER) is 5th overall (10 pts) and 1st in MASTER (25 pts) — NEVER summed (never 35)!
  assert.equal(byId.d5.position, 5);
  assert.equal(byId.d5.points, 10);
  assert.equal(byId.d5.classId, 'MASTER');
  assert.equal(byId.d5.classPosition, 1);
  assert.equal(byId.d5.classPoints, 25);

  // d7 (PRO/AM) is 6th overall (8 pts) and 1st in PRO/AM (25 pts)
  assert.equal(byId.d7.position, 6);
  assert.equal(byId.d7.points, 8);
  assert.equal(byId.d7.classId, 'PRO_AM');
  assert.equal(byId.d7.classPosition, 1);
  assert.equal(byId.d7.classPoints, 25);

  // Four independent standings tables: GENERAL, GTS, MASTER, PRO/AM
  const genStats = {};
  db.drivers.forEach(d => { genStats[d.id] = { points: 0, starts: 0, wins: 0, podiums: 0, poles: 0, fast: 0, bestFinish: Infinity }; });
  computed.forEach(x => {
    const st = genStats[x.driverId];
    st.starts++;
    st.points += x.points;
    if (x.position === 1) st.wins++;
    if (x.position <= 3) st.podiums++;
    if (x.pole) st.poles++;
    if (x.position < st.bestFinish) st.bestFinish = x.position;
  });
  const generalSt = db.drivers.map(d => ({ ...d, _s: genStats[d.id] })).sort(Multiclass.compareStandingsEntries);
  const gtsSt = Multiclass.computeClassStandings(s, 'GTS', db.drivers, db.races, normRace, norm, db);
  const masterSt = Multiclass.computeClassStandings(s, 'MASTER', db.drivers, db.races, normRace, norm, db);
  const proAmSt = Multiclass.computeClassStandings(s, 'PRO_AM', db.drivers, db.races, normRace, norm, db);

  // GENERAL has all 8 drivers; d5 has 10 pts, 0 general wins, 0 general podiums
  assert.equal(generalSt.length, 8);
  assert.equal(generalSt.find(x => x.id === 'd5')._s.points, 10);
  assert.equal(generalSt.find(x => x.id === 'd5')._s.wins, 0);
  assert.equal(generalSt.find(x => x.id === 'd5')._s.podiums, 0);

  // GTS table has ONLY the 4 GTS drivers
  assert.deepEqual(gtsSt.map(x => [x.id, x._s.points, x._s.wins]), [
    ['d1', 26, 1],
    ['d2', 18, 0],
    ['d3', 15, 0],
    ['d4', 12, 0]
  ]);

  // MASTER table has ONLY the 2 MASTER drivers; d5 has 25 pts, 1 MASTER win, 1 MASTER podium!
  assert.deepEqual(masterSt.map(x => [x.id, x._s.points, x._s.wins, x._s.podiums]), [
    ['d5', 25, 1, 1],
    ['d6', 18, 0, 1]
  ]);

  // PRO/AM table has ONLY the 2 PRO/AM drivers
  assert.deepEqual(proAmSt.map(x => [x.id, x._s.points, x._s.wins, x._s.podiums]), [
    ['d7', 25, 1, 1],
    ['d8', 18, 0, 1]
  ]);

  // Strict mutual exclusion across class tables
  const allClassIds = [...gtsSt, ...masterSt, ...proAmSt].map(x => x.id);
  assert.equal(allClassIds.length, 8);
  assert.equal(new Set(allClassIds).size, 8);
});

test('3 & 4. DNF, penalizaciones y redistribución de piloto mantienen exclusividad y recalculan sin duplicar', () => {
  const db = makeGtsMasterProAmDb();
  const s = db.seasons[0];
  const norm = v => CategoriesLib.normalizeCategoryId(db, v);
  const getDriver = id => db.drivers.find(d => d.id === id);

  const race1 = {
    id: 'r1',
    seasonId: s.id,
    results: [
      { driverId: 'd1', position: 1, classId: 'GTS', penaltyPoints: 5 }, // 25 - 5 = 20
      { driverId: 'd2', position: 2, classId: 'GTS', dnf: true },         // DNF -> 0 pts, 0 podiums
      { driverId: 'd5', position: 3, classId: 'MASTER' },                 // 15 gral, 25 MASTER
      { driverId: 'd6', position: 4, classId: 'MASTER' }                  // 12 gral, 18 MASTER
    ]
  };
  db.races = [race1];
  const normRace = r => Multiclass.computeRaceClassPositionsAndPoints(r.results, s, db, norm, getDriver);
  const res1 = Object.fromEntries(normRace(race1).map(x => [x.driverId, x]));

  assert.equal(res1.d1.points, 20);
  assert.equal(res1.d1.classPoints, 20);
  assert.equal(res1.d2.dnf, true);
  assert.equal(res1.d2.points, 0);
  assert.equal(res1.d2.classPoints, 0);

  // Reassigning d5 from MASTER to PRO_AM enforces exclusivity across class standings tables
  s.driverClasses = Multiclass.assignDriverToClass(s.driverClasses, 'd5', 'PRO_AM');
  race1.results.find(x => x.driverId === 'd5').classId = 'PRO_AM';
  const masterSt = Multiclass.computeClassStandings(s, 'MASTER', db.drivers, db.races, normRace, norm, db);
  const proAmSt = Multiclass.computeClassStandings(s, 'PRO_AM', db.drivers, db.races, normRace, norm, db);
  assert.equal(masterSt.some(x => x.id === 'd5'), false);
  assert.equal(proAmSt.some(x => x.id === 'd5'), true);
  assert.equal(masterSt.find(x => x.id === 'd6')._s.points, 25); // d6 moves up to P1 MASTER cleanly
});

test('4. Premiación final reconoce Campeón General y campeones independientes de GTS, MASTER y PRO/AM', () => {
  const db = makeGtsMasterProAmDb();
  const s = db.seasons[0];
  const norm = v => CategoriesLib.normalizeCategoryId(db, v);
  const getDriver = id => db.drivers.find(d => d.id === id);

  db.races = [
    {
      id: 'r1',
      seasonId: s.id,
      results: [
        { driverId: 'd1', position: 1, classId: 'GTS' },
        { driverId: 'd2', position: 2, classId: 'GTS' },
        { driverId: 'd5', position: 3, classId: 'MASTER' },
        { driverId: 'd6', position: 4, classId: 'MASTER' },
        { driverId: 'd7', position: 5, classId: 'PRO_AM' },
        { driverId: 'd8', position: 6, classId: 'PRO_AM' }
      ]
    },
    {
      id: 'r2',
      seasonId: s.id,
      results: [
        { driverId: 'd1', position: 1, classId: 'GTS' },
        { driverId: 'd5', position: 2, classId: 'MASTER' },
        { driverId: 'd2', position: 3, classId: 'GTS' },
        { driverId: 'd8', position: 4, classId: 'PRO_AM' },
        { driverId: 'd6', position: 5, classId: 'MASTER' },
        { driverId: 'd7', position: 6, classId: 'PRO_AM' }
      ]
    }
  ];
  const normRace = r => Multiclass.computeRaceClassPositionsAndPoints(r.results, s, db, norm, getDriver);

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
  assert.equal(awards.general.id, 'd1');
  assert.equal(awards.classes.length, 3);
  assert.equal(awards.classes.find(c => c.classId === 'GTS').champion.id, 'd1');
  assert.equal(awards.classes.find(c => c.classId === 'MASTER').champion.id, 'd5');
  assert.equal(awards.classes.find(c => c.classId === 'PRO_AM').champion.id, 'd7');
});

test('4. Sugerencias proporcionales y por umbrales configurables funcionan con GTS / MASTER / PRO/AM', () => {
  const classes = Multiclass.DEFAULT_MULTICLASS_CLASSES;
  const drivers = [
    { id: 'd1', name: 'A', score: 92 },
    { id: 'd2', name: 'B', score: 85 },
    { id: 'd3', name: 'C', score: 68 },
    { id: 'd4', name: 'D', score: 62 },
    { id: 'd5', name: 'E', score: 45 },
    { id: 'd6', name: 'F', score: 30 }
  ];

  const prop = Multiclass.suggestDriverClasses(drivers, classes, { mode: 'proportional' });
  assert.deepEqual(prop, { d1: 'GTS', d2: 'GTS', d3: 'MASTER', d4: 'MASTER', d5: 'PRO_AM', d6: 'PRO_AM' });

  const custom = Multiclass.suggestDriverClasses(drivers, classes, {
    mode: 'thresholds',
    thresholds: { GTS: 80, MASTER: 50 }
  });
  assert.deepEqual(custom, { d1: 'GTS', d2: 'GTS', d3: 'MASTER', d4: 'MASTER', d5: 'PRO_AM', d6: 'PRO_AM' });
});

test('4. Interfaz expone selectores por clase (GTS/MASTER/PRO/AM), pestañas GENERAL + clases y estilos del tablero', () => {
  assert.match(html, /<script src="multiclass\.js\?v=[^"]+"><\/script>/);
  assert.match(html, /id="champClassTabs"/);
  assert.match(html, /id="homeClassTabs"/);
  assert.match(html, /id="seasonMulticlassToggle"/);
  assert.match(html, /id="newSeasonClassRoster"/);
  assert.match(html, /id="newSeasonRosterSummary"/);
  assert.match(html, /id="newSeasonSuggestBar"/);
  assert.match(html, /id="cfgMulticlassToggle"/);
  assert.match(html, /id="cfgClassRoster"/);
  assert.match(html, /id="cfgRosterSummary"/);
  assert.match(script, /id="editClassRoster"/);
  assert.match(script, /id="editRosterSummary"/);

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
    'renderMulticlassRosterBoard',
    'addPilotToClassRoster',
    'movePilotInClassRoster',
    'removePilotFromClassRoster',
    'setRaceCardViewTab',
    'renderMulticlassRaceTable',
    'loadDefaultLevelPresets',
    'applyMulticlassSuggestions',
    'recomputeRaceBuilderPoints'
  ]) {
    assert.match(script, new RegExp(`(?:async\\s+)?function ${fnName}\\(`), `Expected script.js to define ${fnName}`);
  }

  for (const selector of [
    '.multiclassBadge',
    '.multiclassTabsBar',
    '.mcTabBtn',
    '.mcRosterBoard',
    '.mcRosterColumn',
    '.mcRosterPilotCard',
    '.mcMoveBtn',
    '.mcRosterRemoveBtn',
    '.mcScoringDetails',
    '.mcSuggestBar',
    '.badgeDnf',
    '.badgePenalty',
    '.multiclassAwardsWrap',
    '.raceBuilder.is-multiclass'
  ]) {
    assert.ok(css.includes(selector), `Expected style.css to include ${selector}`);
  }
});

test('5. Firebase sync genera parche incremental seguro para temporadas GTS/MASTER/PRO/AM y resultados duales', () => {
  const remote = {
    updatedAt: 1000,
    activeSeason: 's1',
    seasons: [{ id: 's1', name: 'Copa GTS', category: 'GT', multiclass: false }],
    races: []
  };
  const snapshot = {
    updatedAt: 2000,
    activeSeason: 's_mc_2026',
    seasons: [
      { id: 's1', name: 'Copa GTS', category: 'GT', multiclass: false },
      {
        id: 's_mc_2026',
        name: 'Copa GTS Multiclase',
        category: 'GT',
        multiclass: true,
        classes: Multiclass.DEFAULT_MULTICLASS_CLASSES,
        generalScoring: { points: [25, 18, 15, 12, 10, 8], pole: false, fast: false },
        classScoring: {
          GTS: { points: [25, 18, 15], pole: false, fast: false },
          MASTER: { points: [25, 18, 15], pole: false, fast: false },
          PRO_AM: { points: [25, 18, 15], pole: false, fast: false }
        },
        driverIds: ['d1', 'd5', 'd7'],
        driverClasses: { d1: 'GTS', d5: 'MASTER', d7: 'PRO_AM' }
      }
    ],
    races: [
      {
        id: 'r_mc_1',
        seasonId: 's_mc_2026',
        category: 'GT',
        multiclass: true,
        results: [
          { driverId: 'd1', position: 1, points: 25, category: 'GT', classId: 'GTS', classPosition: 1, classPoints: 25 },
          { driverId: 'd5', position: 5, points: 10, category: 'GT', classId: 'MASTER', classPosition: 1, classPoints: 25 }
        ]
      }
    ]
  };
  assert.deepEqual(FirebaseSync.missingProtectedEntities(remote, snapshot), []);
  const patch = FirebaseSync.buildUpdatePatch(remote, snapshot);
  assert.equal(patch['seasons/1'].category, 'GT');
  assert.equal(patch['seasons/1'].multiclass, true);
  assert.equal(patch['seasons/1'].classes.length, 3);
  assert.equal(patch['seasons/1'].driverClasses.d5, 'MASTER');
  assert.equal(patch['races/0'].results[1].position, 5);
  assert.equal(patch['races/0'].results[1].classId, 'MASTER');
  assert.equal(patch['races/0'].results[1].classPosition, 1);
  assert.equal(patch['races/0'].results[1].classPoints, 25);
});
