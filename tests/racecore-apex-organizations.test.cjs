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
  assert.equal(legacyDb.activeOrganization, 'ALL');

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
  for (const legacyId of ['GT', 'GTP', 'PRO_AM']) {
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
  assert.deepEqual(minizCats.map(c => c.id), ['GT', 'GTP', 'PRO_AM']);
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

test('12. RACECORE GLOBAL defaults to ALL view, aggregates active championships without creating a separate org, and displays org logos', () => {
  const db = {
    organizations: [
      { ...OrgLib.DEFAULT_MINIZRD_ORG },
      { id: 'org_adorc', name: 'ADOCAR RC', acronym: 'ADORC', logo: 'adorc.png', admins: ['admin@adocarc.org'], disciplines: ['miniz'] },
      { id: 'org_kart', name: 'Karting RD', acronym: 'KRD', logo: 'krd.png', disciplines: ['miniz'] }
    ],
    seasons: [
      { id: 's_miniz_arch', name: 'MiniZ Archivado', organizationId: 'org_minizrd', archived: true },
      { id: 's_miniz_act', name: 'MiniZ Activo 2026', organizationId: 'org_minizrd', archived: false },
      { id: 's_adorc_act', name: 'Copa ADOCAR 2026', organizationId: 'org_adorc', archived: false },
      { id: 's_kart_act', name: 'Copa Karting 2026', organizationId: 'org_kart', archived: false }
    ]
  };

  OrgLib.ensureOrganizationsMigration(db);
  assert.equal(db.activeOrganization, 'ALL');
  assert.equal(db.organizations.some(o => o.name === 'RACECORE GLOBAL' || o.id === 'ALL'), false);

  // RACECORE GLOBAL sees all active championships across every organization
  assert.deepEqual(
    OrgLib.getOrganizationSeasons(db, 'ALL', false).map(s => s.id),
    ['s_miniz_act', 's_adorc_act', 's_kart_act']
  );
  // Each specific organization sees ONLY its own championships
  assert.deepEqual(OrgLib.getOrganizationSeasons(db, 'org_minizrd', false).map(s => s.id), ['s_miniz_act']);
  assert.deepEqual(OrgLib.getOrganizationSeasons(db, 'org_adorc', false).map(s => s.id), ['s_adorc_act']);
  assert.deepEqual(OrgLib.getOrganizationSeasons(db, 'org_kart', false).map(s => s.id), ['s_kart_act']);

  assert.match(script, /let selectedPublicOrgId='ALL'/);
  assert.match(script, /RACECORE GLOBAL/);
  assert.match(script, /function getSeasonOrgBadgeHtml\(/);
  assert.match(script, /function renderHomeActiveChamps\(/);
  assert.match(html, /id="homeActiveChampsSection"/);
  assert.match(html, /id="homeActiveChampsGrid"/);
});

test('13. Admin permissions and driver profile editing protect history and respect org boundaries', () => {
  const db = {
    organizations: [
      { ...OrgLib.DEFAULT_MINIZRD_ORG, admins: ['miniz@minizrd.com'] },
      { id: 'org_adorc', name: 'ADOCAR RC', acronym: 'ADORC', admins: ['admin@adocarc.org'] }
    ],
    globalAdmins: ['super@racecore.gg'],
    drivers: [
      { id: 'd_miniz', name: 'Carlos', organizationIds: ['org_minizrd'] },
      { id: 'd_shared', name: 'Fernando', organizationIds: ['org_minizrd', 'org_adorc'] },
      { id: 'd_adorc', name: 'Luis', organizationIds: ['org_adorc'] }
    ],
    seasons: [],
    races: []
  };

  // Unauthenticated cannot edit
  assert.equal(OrgLib.getAdminAccess(db, '').isAuthenticated, false);
  assert.equal(OrgLib.canAdminEditDriver(db, '', 'd_miniz'), false);

  // Explicit global admin or primary RACECORE admin (not restricted to a single sub-org) edits everything
  assert.equal(OrgLib.getAdminAccess(db, 'super@racecore.gg').isGlobalAdmin, true);
  assert.equal(OrgLib.getAdminAccess(db, 'owner@racecore.gg').isGlobalAdmin, true);
  assert.equal(OrgLib.canAdminEditDriver(db, 'owner@racecore.gg', 'd_miniz'), true);
  assert.equal(OrgLib.canAdminEditDriver(db, 'owner@racecore.gg', 'd_adorc'), true);
  assert.equal(OrgLib.canAdminEditOrganization(db, 'owner@racecore.gg', 'org_minizrd'), true);

  // Organization-scoped admin edits ONLY pilots and settings of their own organization
  const adorcAccess = OrgLib.getAdminAccess(db, 'ADMIN@ADOCARC.ORG');
  assert.equal(adorcAccess.isAuthenticated, true);
  assert.equal(adorcAccess.isGlobalAdmin, false);
  assert.deepEqual(adorcAccess.orgIds, ['org_adorc']);
  assert.equal(OrgLib.canAdminEditOrganization(db, 'admin@adocarc.org', 'org_adorc'), true);
  assert.equal(OrgLib.canAdminEditOrganization(db, 'admin@adocarc.org', 'org_minizrd'), false);
  assert.equal(OrgLib.canAdminEditDriver(db, 'admin@adocarc.org', 'd_adorc'), true);
  assert.equal(OrgLib.canAdminEditDriver(db, 'admin@adocarc.org', 'd_shared'), true);
  assert.equal(OrgLib.canAdminEditDriver(db, 'admin@adocarc.org', 'd_miniz'), false);

  // Driver edit modal & update flow in script.js
  assert.match(script, /function editDriver\(id\)/);
  assert.match(script, /async function updateDriverFromForm\(id\)/);
  assert.match(script, /updateDriverFromForm\(id\)[\s\S]*document\.getElementById\('mName'\)/);
  assert.match(script, /updateDriverFromForm\(id\)[\s\S]*const saved=await save\(\)/);
  assert.match(script, /cacheCurrentDb\('rollback-driver'\)/);
  assert.match(script, /Editar perfil/);
  assert.match(script, /if\(s\.archived \|\| isSeasonComplete\(s\.id\)\) return;/);
});

test('14. Permanent unique pilot numbers (1-999) preserve existing numbers and prevent duplicates', () => {
  const existingNumbers = ['61', '55', '21', '16', '26', '27', '02', '45'];
  const db = {
    drivers: [
      ...existingNumbers.map((num, idx) => ({ id: `d_keep_${idx}`, name: `Existing ${idx}`, number: num })),
      ...Array.from({ length: 26 }, (_, idx) => ({ id: `d_new_${idx}`, name: `Missing ${idx}`, number: '' }))
    ]
  };

  const firstRun = OrgLib.ensureDriverNumbers(db);
  assert.equal(firstRun.changed, true);
  assert.equal(firstRun.assigned.length, 26);

  // Existing 8 pilot numbers stay completely unchanged (including '02')
  existingNumbers.forEach((num, idx) => {
    assert.equal(db.drivers[idx].number, num);
  });

  // All 34 numbers must be valid 1..999 and 100% unique (no numeric duplicates)
  const keys = db.drivers.map(d => OrgLib.driverNumberNumericKey(d.number));
  assert.ok(keys.every(k => Number.isInteger(k) && k >= 1 && k <= 999));
  assert.equal(new Set(keys).size, 34);

  // Subsequent runs do NOT regenerate or alter already assigned permanent numbers
  const snapshotBefore = db.drivers.map(d => d.number);
  const secondRun = OrgLib.ensureDriverNumbers(db);
  assert.equal(secondRun.changed, false);
  assert.equal(secondRun.assigned.length, 0);
  assert.deepEqual(db.drivers.map(d => d.number), snapshotBefore);

  // Admin manual number validation prevents duplicates (including '2' vs '02') and out-of-range values
  assert.equal(OrgLib.validateDriverNumber(db, '2', 'd_new_0').ok, false);
  assert.equal(OrgLib.validateDriverNumber(db, '02', 'd_keep_6').ok, true);
  assert.equal(OrgLib.validateDriverNumber(db, '0', 'd_new_0').ok, false);
  assert.equal(OrgLib.validateDriverNumber(db, '1000', 'd_new_0').ok, false);

  const unusedNum = OrgLib.pickRandomAvailableDriverNumber(db.drivers, 'd_new_0');
  assert.equal(OrgLib.validateDriverNumber(db, unusedNum, 'd_new_0').ok, true);

  // UI renders driver numbers across profiles, standings, results, and driver cards
  assert.match(script, /function driverNumberBadge\(/);
  assert.match(html, /id="btnAutoAssignNumbers"/);
  assert.match(analysis, /driverNumberBadge/);
});

test('100%-zoom desktop framing and mobile viewport calibration in index.html and style.css', () => {
  assert.match(html, /<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">/);
  assert.doesNotMatch(html, /maximum-scale=1|user-scalable=no/);
  assert.match(html, /style\.css\?v=20261208[a-z]/);

  assert.match(css, /max-width:1280px/);
  assert.match(css, /clamp\(310px,45vh,400px\)/);
  assert.match(css, /overflow-x:clip/);
  assert.match(css, /100dvh/);
  assert.match(css, /@media\(min-width:861px\)\{\s*html\{zoom:0\.9;\}\s*\}/);
  assert.match(css, /@media\(max-width:860px\)/);
  assert.match(css, /@media\(max-width:640px\)/);
  assert.match(css, /@media\(max-width:380px\)/);

  // Verify balanced braces across style.css (ignores string/comment edge noise safely)
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    assert.ok(depth >= 0, 'Unexpected closing brace in style.css');
  }
  assert.equal(depth, 0, 'Balanced curly braces in style.css');
});

test('Resultados exposes category abbreviation filter bar and filters round results accurately', () => {
  assert.match(
    html,
    /<div id="resultsOfficialView"><div id="resultsCategoryFilter" class="categoryFilter"><\/div><div id="results"><\/div><\/div>/
  );
  assert.match(script, /let resultsCategoryFilter='ALL';/);
  assert.match(script, /function setResultsCategoryFilter\(/);
  assert.match(script, /function getFilteredResultRaces\(/);
  assert.match(script, /function renderResultsOfficial\(/);
  assert.match(script, /setOrganization\(orgId\)[\s\S]*resultsCategoryFilter!=='ALL'/);
  assert.match(script, /getElementById\('resultsCategoryFilter'\)[\s\S]*formatCategoryFilterLabel\(c,curOrg==='ALL'\)/);
  assert.match(script, /isSectionVisible\('resultados'\)[\s\S]*renderResultsOfficial\(/);
  assert.match(script, /function setResultsView\(view\)[\s\S]*renderResultsOfficial\(active\(\)\)/);
  assert.match(script, /function setRaceCardViewTab\([\s\S]*renderResultsOfficial\(active\(\)\)/);
  assert.match(css, /\.seasonbar\s+\.barLabel\{[\s\S]*?width:auto\s*!important;[\s\S]*?min-width:max-content;[\s\S]*?flex-shrink:0;[\s\S]*?white-space:nowrap;[\s\S]*?\}/);
  assert.match(css, /\.resultsFilterSummary\{/);
});

test('driver card renders pilot number and category badges without overlapping', () => {
  assert.match(script, /<div class="card driverCard"[^>]*onclick="profile\('\$\{d\.id\}'\)"/);
  assert.match(script, /<div class="driverCardHeadRow">[\s\S]*?<h3 class="driverCardName">[\s\S]*?<span class="number">#\$\{esc\(d\.number \|\| '—'\)\}<\/span>/);
  assert.match(script, /<div class="driverCardCats">\$\{catBadges\}<\/div>/);
  assert.match(script, /onclick="event\.stopPropagation\(\);profile\('\$\{d\.id\}'\)"/);
  assert.match(script, /onclick="event\.stopPropagation\(\);editDriver\('\$\{d\.id\}'\)"/);
  assert.match(css, /\.driverCard\{[\s\S]*?cursor:pointer;/);
  assert.match(css, /\.driverCardHeadRow\{[\s\S]*?justify-content:space-between;/);
  assert.match(css, /\.driverCardCats\{[\s\S]*?flex-wrap:wrap;/);
  assert.match(css, /\.driverCard \.number\{[\s\S]*?position:static;/);
});
