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
const OrgLib = require(path.join(root, 'organizations.js'));
const CategoriesLib = require(path.join(root, 'categories.js'));
const FirebaseSync = require(path.join(root, 'firebase-sync.js'));

test('1 & 2. RACECORE brand assets, favicon, and preserved MiniZRD org logo all exist', () => {
  for (const file of ['racecore-logo.png', 'racecore-logo-dark.png', 'racecore-favicon.png', 'logo.png', 'organizations.js']) {
    const full = path.join(root, file);
    assert.ok(fs.existsSync(full), `Expected ${file} to exist`);
    assert.ok(fs.statSync(full).size > 1000, `Expected ${file} to be non-empty`);
  }

  assert.match(html, /<title>RACECORE — The Core of Competition<\/title>/);
  assert.match(html, /href="racecore-favicon\.png"/);
  assert.match(html, /src="racecore-logo-dark\.png"/);
  assert.match(html, /src="racecore-logo\.png"/);
  assert.match(html, /RACECORE — THE CORE OF COMPETITION/);
  assert.match(html, /<script src="organizations\.js\?v=[^"]+"><\/script>/);
  assert.doesNotThrow(() => new vm.Script(script, { filename: 'script.js' }));
  assert.doesNotThrow(() => new vm.Script(analysis, { filename: 'analysis.js' }));
});

test('3. APEX EDITION + RACECORE palette tokens and mandatory top navigation are defined', () => {
  for (const token of [
    '--navy:#0C1831',
    '--red:#E60012',
    '--electric:#164FDB',
    '--orange:#FF7136',
    '--gold:#B66A13',
    '--bg:#EDF0F5',
    '--panel:#FFFFFF',
    '--text:#101C32',
    '--muted:#54647C',
    '--border:#D5DCE7'
  ]) {
    assert.ok(css.includes(token), `Expected style.css to include ${token}`);
  }
  assert.match(html, /<header>[\s\S]*<nav id="nav"/);
  assert.match(html, /id="publicOrg"/);
  assert.match(html, /id="publicSeason"/);
  assert.match(html, /id="rankScopeBar"/);
  assert.match(html, /id="adminOrganizationsSection"/);
  assert.match(html, /class="rcFooter"/);
});

test('4, 5 & 10. Non-destructive migration preserves 100% of MiniZRD data as first official organization in RACECORE', () => {
  const legacyDb = {
    site: 'MiniZRD',
    activeSeason: 's_gts_2026',
    points: [25, 18, 15, 12, 10, 8],
    drivers: [
      { id: 'd1', name: 'Carlos', category: 'GT', career: { points: 100, wins: 4, starts: 8 } },
      { id: 'd2', name: 'Fernando', category: 'GTP', career: { points: 90, wins: 3, starts: 8 } }
    ],
    teams: [{ id: 't1', name: 'Perfect Sound Racing' }],
    tracks: [{ id: 'tr1', name: 'La Fefada' }],
    seasons: [{ id: 's_gts_2026', name: 'Copa Jose Valentin GTS', year: '2026', rounds: 12, category: 'GT', driverIds: ['d1', 'd2'] }],
    races: [{ id: 'r1', seasonId: 's_gts_2026', date: '2026-03-01', results: [{ driverId: 'd1', position: 1 }] }],
    newsHistory: [{ id: 'n1', title: 'Victoria de Carlos' }]
  };

  OrgLib.ensureOrganizationsMigration(legacyDb);

  // MiniZRD is preserved as first official built-in organization with original logo.png
  assert.equal(legacyDb.organizations.length, 1);
  assert.equal(legacyDb.organizations[0].id, 'org_minizrd');
  assert.equal(legacyDb.organizations[0].name, 'MiniZRD');
  assert.equal(legacyDb.organizations[0].logo, 'logo.png');
  assert.equal(legacyDb.organizations[0].builtin, true);
  assert.equal(legacyDb.activeOrganization, 'org_minizrd');

  // Only real registered discipline (Mini-Z) exists by default — NO uncreated disciplines like Karting/Rally/Drift until Admin creates them!
  assert.deepEqual(legacyDb.disciplines.map(d => d.id), ['miniz']);

  // Any previously auto-seeded unused placeholder disciplines are cleaned automatically
  legacyDb.disciplines.push({ id: 'karting', name: 'Karting', builtin: true });
  OrgLib.ensureOrganizationsMigration(legacyDb);
  assert.deepEqual(legacyDb.disciplines.map(d => d.id), ['miniz']);

  // Admin-created disciplines ARE preserved
  const added = OrgLib.validateDisciplineInput(legacyDb, { name: 'Karting', acronym: 'KART', icon: '🏁', color: '#F59E0B', difficultyWeight: 82 });
  assert.equal(added.ok, true);
  legacyDb.disciplines.push(added.data);
  OrgLib.ensureOrganizationsMigration(legacyDb);
  assert.ok(legacyDb.disciplines.some(d => d.name === 'Karting' && d.custom === true));

  // Zero data lost; all existing MiniZRD entities are non-destructively linked to org_minizrd
  assert.equal(legacyDb.seasons[0].organizationId, 'org_minizrd');
  assert.equal(legacyDb.seasons[0].disciplineId, 'miniz');
  assert.equal(legacyDb.tracks[0].organizationId, 'org_minizrd');
  assert.equal(legacyDb.teams[0].organizationId, 'org_minizrd');
  assert.equal(legacyDb.newsHistory[0].organizationId, 'org_minizrd');
  assert.equal(legacyDb.drivers[0].career.points, 100);
  assert.equal(legacyDb.races.length, 1);
});

test('5 & 6. Multiple organizations keep championships isolated while a single driver shares one profile across leagues & disciplines', () => {
  const db = {
    drivers: [
      { id: 'd1', name: 'Carlos', organizationIds: ['org_minizrd', 'org_karting'] },
      { id: 'd2', name: 'Luis', organizationIds: ['org_minizrd'] }
    ],
    seasons: [
      { id: 's1', name: 'Copa GTS Mini-Z', organizationId: 'org_minizrd', disciplineId: 'miniz', driverIds: ['d1', 'd2'] },
      { id: 's2', name: 'Campeonato Karting RD', organizationId: 'org_karting', disciplineId: 'karting', driverIds: ['d1'] }
    ],
    races: [
      { id: 'r1', seasonId: 's1', results: [{ driverId: 'd1', position: 1 }, { driverId: 'd2', position: 2 }] },
      { id: 'r2', seasonId: 's2', results: [{ driverId: 'd1', position: 1 }] }
    ],
    tracks: [
      { id: 'tr1', name: 'Pista Mini-Z', organizationId: 'org_minizrd' },
      { id: 'tr2', name: 'Kartódromo', organizationId: 'org_karting' }
    ],
    teams: [],
    disciplines: [
      { id: 'miniz', name: 'Mini-Z', acronym: 'MINI-Z', icon: '⚡', color: '#0EA5E9', difficultyWeight: 85, builtin: true },
      { id: 'karting', name: 'Karting', acronym: 'KARTING', icon: '🏁', color: '#F59E0B', difficultyWeight: 82, custom: true }
    ],
    organizations: [
      { ...OrgLib.DEFAULT_MINIZRD_ORG },
      { id: 'org_karting', name: 'Karting RD', acronym: 'KRD', disciplines: ['karting'], defaultDiscipline: 'karting', country: 'RD' }
    ]
  };
  OrgLib.ensureOrganizationsMigration(db);

  // Strict organization separation
  assert.deepEqual(OrgLib.getOrganizationSeasons(db, 'org_minizrd').map(s => s.id), ['s1']);
  assert.deepEqual(OrgLib.getOrganizationSeasons(db, 'org_karting').map(s => s.id), ['s2']);
  assert.deepEqual(OrgLib.getOrganizationRaces(db, 'org_minizrd').map(r => r.id), ['r1']);
  assert.deepEqual(OrgLib.getOrganizationRaces(db, 'org_karting').map(r => r.id), ['r2']);
  assert.deepEqual(OrgLib.getOrganizationTracks(db, 'org_karting').map(t => t.id), ['tr2']);

  // Single driver participates in both organizations & both disciplines without duplicate driver profiles
  assert.deepEqual(OrgLib.getDriverOrganizations(db, 'd1').map(o => o.id), ['org_minizrd', 'org_karting']);
  assert.deepEqual(OrgLib.getDriverDisciplines(db, 'd1').map(d => d.id), ['miniz', 'karting']);
  assert.deepEqual(OrgLib.getDriverOrganizations(db, 'd2').map(o => o.id), ['org_minizrd']);
});

test('7 & 10. Configurable drop-worst rounds, custom org/discipline validation, and Firebase sync protection work cleanly', () => {
  // Drop worst rounds (resultados descartables)
  const drop1 = OrgLib.applyDropWorstScores([25, 18, 4, 15], 1);
  assert.equal(drop1.total, 58);
  assert.equal(drop1.dropped, 4);
  const drop0 = OrgLib.applyDropWorstScores([25, 18, 4, 15], 0);
  assert.equal(drop0.total, 62);
  assert.equal(drop0.dropped, 0);

  // Organization & discipline validation
  const db = { organizations: [{ ...OrgLib.DEFAULT_MINIZRD_ORG }], disciplines: OrgLib.DEFAULT_DISCIPLINES.map(d => ({ ...d })) };
  const validOrg = OrgLib.validateOrganizationInput(db, {
    name: 'SimRacing Latam',
    acronym: 'SRL',
    country: 'Latam',
    disciplines: ['simracing', 'endurance']
  });
  assert.equal(validOrg.ok, true);
  assert.equal(validOrg.data.defaultDiscipline, 'simracing');

  const dupOrg = OrgLib.validateOrganizationInput(db, { name: 'MiniZRD', acronym: 'MINIZRD' });
  assert.equal(dupOrg.ok, false);

  const validDisc = OrgLib.validateDisciplineInput(db, { name: 'Time Attack', acronym: 'TA', icon: '⏱️', color: '#E60012', difficultyWeight: 86 });
  assert.equal(validDisc.ok, true);

  // Firebase sync protects organizations and disciplines against accidental deletion
  // while allowing automatic cleanup of legacy auto-seeded unused placeholder disciplines
  assert.ok(FirebaseSync.PROTECTED_ENTITY_COLLECTIONS.includes('organizations'));
  assert.ok(FirebaseSync.PROTECTED_ENTITY_COLLECTIONS.includes('disciplines'));
  const missing = FirebaseSync.missingProtectedEntities(
    {
      organizations: [{ id: 'org_minizrd' }],
      disciplines: [
        { id: 'miniz', name: 'Mini-Z', builtin: true },
        { id: 'karting', name: 'Karting', builtin: true },
        { id: 'disc_custom', name: '1/5 Escala', custom: true }
      ]
    },
    {
      organizations: [{ id: 'org_minizrd' }, { id: 'org_adorc', name: 'ADOCAR RC' }],
      disciplines: [
        { id: 'miniz', name: 'Mini-Z', builtin: true },
        { id: 'disc_custom', name: '1/5 Escala', custom: true }
      ]
    }
  );
  assert.deepEqual(missing, []);

  // Admin-created custom disciplines remain strictly protected
  const missingCustom = FirebaseSync.missingProtectedEntities(
    { disciplines: [{ id: 'disc_custom', name: '1/5 Escala', custom: true }] },
    { disciplines: [] }
  );
  assert.deepEqual(missingCustom, ['disciplines/disc_custom']);

  // UI exposes pilot checklist for adding Mini-Z pilots into any organization (Create & Edit)
  assert.match(html, /id="newOrgDriversList"/);
  assert.match(script, /function renderOrgDriversChecklist\(/);
  assert.match(script, /id="editOrgDriversList"/);
});

test('11. Organization-scoped categories enforce mandatory org, isolate standings/filters, and allow same name across orgs', () => {
  const db = {
    organizations: [
      { ...OrgLib.DEFAULT_MINIZRD_ORG },
      { id: 'org_adorc', name: 'ADOCAR RC', acronym: 'ADORC', country: 'República Dominicana', disciplines: ['miniz'], defaultDiscipline: 'miniz' }
    ],
    categories: [],
    seasons: [
      { id: 's_miniz', name: 'Copa MiniZ GTS', organizationId: 'org_minizrd', category: 'GT', driverIds: ['d1'] },
      { id: 's_adorc_orphan', name: 'Copa ADOCAR 1/8', organizationId: 'org_adorc', category: 'cat_adorc_18', driverIds: ['d1'] }
    ],
    races: [],
    drivers: [{ id: 'd1', name: 'Carlos', organizationIds: ['org_minizrd', 'org_adorc'] }],
    tracks: [],
    newsHistory: []
  };

  OrgLib.ensureOrganizationsMigration(db);
  CategoriesLib.ensureCategoriesCatalog(db);

  // Existing MiniZRD categories are preserved and strictly linked to org_minizrd
  for (const legacyId of ['GT', 'GTP', 'LM_GYRO', 'PRO_AM']) {
    const cat = db.categories.find(c => c.id === legacyId);
    assert.ok(cat, `Expected MiniZRD category ${legacyId} to exist`);
    assert.equal(cat.organizationId, 'org_minizrd');
  }
  // Orphan category from ADOCAR RC season recovers linked to org_adorc
  const recovered = db.categories.find(c => c.id === 'cat_adorc_18');
  assert.ok(recovered);
  assert.equal(recovered.organizationId, 'org_adorc');

  // Mandatory organization check when creating category from Admin
  const missingOrg = CategoriesLib.validateCategoryInput(db, {
    name: '1/8 GT Nitro',
    acronym: '1/8 GT',
    color: '#ef4444',
    organizationId: '',
    requireOrganization: true
  });
  assert.equal(missingOrg.ok, false);

  const allOrgInvalid = CategoriesLib.validateCategoryInput(db, {
    name: '1/8 GT Nitro',
    acronym: '1/8 GT',
    color: '#ef4444',
    organizationId: 'ALL',
    requireOrganization: true
  });
  assert.equal(allOrgInvalid.ok, false);

  // Two different organizations CAN have categories with the EXACT SAME name & acronym (e.g. GTS / PRO/AM)
  const sameNameDifferentOrg = CategoriesLib.validateCategoryInput(db, {
    name: 'GTS',
    acronym: 'GTS',
    color: '#164FDB',
    organizationId: 'org_adorc',
    requireOrganization: true
  });
  assert.equal(sameNameDifferentOrg.ok, true);
  assert.equal(sameNameDifferentOrg.data.organizationId, 'org_adorc');

  const adorcGtsId = 'cat_adorc_gts_unique';
  db.categories.push({
    id: adorcGtsId,
    ...sameNameDifferentOrg.data,
    archived: false,
    order: db.categories.length
  });
  CategoriesLib.ensureCategoriesCatalog(db);

  // Same name inside the SAME organization is still rejected
  const dupWithinAdorc = CategoriesLib.validateCategoryInput(db, {
    name: 'GTS',
    acronym: 'GTS2',
    color: '#22c55e',
    organizationId: 'org_adorc',
    requireOrganization: true
  });
  assert.equal(dupWithinAdorc.ok, false);

  const dupWithinMiniz = CategoriesLib.validateCategoryInput(db, {
    name: 'GTS',
    acronym: 'GTS2',
    color: '#22c55e',
    organizationId: 'org_minizrd',
    requireOrganization: true
  });
  assert.equal(dupWithinMiniz.ok, false);

  // Strict organization separation: creating a championship for ADOCAR RC only sees ADOCAR RC categories
  const minizCats = CategoriesLib.getCategoriesForOrganization(db, 'org_minizrd', false);
  const adorcCats = CategoriesLib.getCategoriesForOrganization(db, 'org_adorc', false);
  const adorcViaOrgLib = OrgLib.getOrganizationCategories(db, 'org_adorc', false);
  assert.deepEqual(minizCats.map(c => c.id), ['GT', 'GTP', 'LM_GYRO', 'PRO_AM']);
  assert.deepEqual(adorcCats.map(c => c.id), ['cat_adorc_18', adorcGtsId]);
  assert.deepEqual(adorcViaOrgLib.map(c => c.id), ['cat_adorc_18', adorcGtsId]);

  // Scoped normalization resolves 'GTS' to ADOCAR RC's own category ID within org_adorc and to 'GT' within org_minizrd
  assert.equal(CategoriesLib.normalizeCategoryId(db, 'GTS', 'org_adorc'), adorcGtsId);
  assert.equal(CategoriesLib.normalizeCategoryId(db, 'GTS', 'org_minizrd'), 'GT');
  assert.equal(CategoriesLib.normalizeCategoryId(db, adorcGtsId), adorcGtsId);
  assert.equal(CategoriesLib.getCategoryOrganizationId(db, adorcGtsId), 'org_adorc');
  assert.equal(CategoriesLib.getCategoryOrganizationId(db, 'GT'), 'org_minizrd');

  // Frontend UI & logic hooks for Organización -> Categorías -> Campeonatos
  assert.match(html, /id="newCatOrg"/);
  assert.match(html, /id="adminCatOrgFilter"/);
  assert.match(html, /id="seasonOrgSelect"/);
  assert.match(script, /function getOrgCategoryObjects\(/);
  assert.match(script, /function renderSeasonCategoryRadiosForOrg\(/);
  assert.match(script, /function onSeasonOrgChange\(/);
  assert.match(script, /requireOrganization:true/);
});
