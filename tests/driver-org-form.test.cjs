const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const OrgLib = require('../organizations.js');
const CategoriesLib = require('../categories.js');
const FirebaseSync = require('../firebase-sync.js');

const ROOT = path.resolve(__dirname, '..');

function makeMultiOrgDb() {
  const db = {
    organizations: [
      {
        id: 'org_minizrd',
        name: 'Mini-Z RD',
        acronym: 'MiniZRD',
        disciplines: ['miniz'],
        defaultDiscipline: 'miniz',
        defaultClasses: [
          { id: 'GT', name: 'GTS', acronym: 'GTS', color: '#E60012', order: 1 },
          { id: 'GTP', name: 'GTP', acronym: 'GTP', color: '#FF9500', order: 2 }
        ]
      },
      {
        id: 'org_adocar',
        name: 'ADOCAR',
        acronym: 'ADOCAR',
        disciplines: ['miniz'],
        defaultDiscipline: 'miniz',
        defaultClasses: [
          { id: 'PRO', name: 'PRO', acronym: 'PRO', color: '#E60012', order: 1 },
          { id: 'STOCK', name: 'STOCK', acronym: 'STOCK', color: '#059669', order: 2 },
          { id: 'AM', name: 'AM', acronym: 'AM', color: '#164FDB', order: 3 }
        ]
      },
      {
        id: 'org_karting',
        name: 'Liga Karting RD',
        acronym: 'LKRD',
        disciplines: ['karting'],
        defaultDiscipline: 'karting',
        defaultClasses: [
          { id: 'KZ1', name: 'KZ1 Pro', acronym: 'KZ1', color: '#7C3AED', order: 1 }
        ]
      }
    ],
    categories: [
      { id: 'GT', name: 'Categoría GTS', acronym: 'GTS', organizationId: 'org_minizrd', disciplineId: 'miniz', order: 1 },
      { id: 'GTP', name: 'Categoría GTP', acronym: 'GTP', organizationId: 'org_minizrd', disciplineId: 'miniz', order: 2 },
      { id: 'PRO', name: 'Categoría PRO', acronym: 'PRO', organizationId: 'org_adocar', disciplineId: 'miniz', order: 3 },
      { id: 'STOCK', name: 'Categoría STOCK', acronym: 'STOCK', organizationId: 'org_adocar', disciplineId: 'miniz', order: 4 },
      { id: 'AM', name: 'Categoría AM', acronym: 'AM', organizationId: 'org_adocar', disciplineId: 'miniz', order: 5 },
      { id: 'KZ1', name: 'Categoría KZ1', acronym: 'KZ1', organizationId: 'org_karting', disciplineId: 'karting', order: 6 }
    ],
    teams: [
      { id: 't_mz_1', name: 'Apex MiniZ', organizationId: 'org_minizrd', driverIds: [] },
      { id: 't_ad_1', name: 'ADOCAR Racing', organizationId: 'org_adocar', driverIds: [] },
      { id: 't_ad_2', name: 'Santo Domingo Pro', organizationId: 'org_adocar', driverIds: [] },
      { id: 't_kr_1', name: 'Kart Factory', organizationId: 'org_karting', driverIds: [] }
    ],
    drivers: [],
    seasons: [],
    races: [],
    tracks: []
  };
  CategoriesLib.ensureCategoriesCatalog(db);
  return db;
}

test('Organizations dynamically filter their categories and teams without hardcoding', () => {
  const db = makeMultiOrgDb();

  const mzCats = CategoriesLib.getCategoriesForOrganization(db, 'org_minizrd', false).map(c => c.id);
  const adCats = CategoriesLib.getCategoriesForOrganization(db, 'org_adocar', false).map(c => c.id);
  const krCats = CategoriesLib.getCategoriesForOrganization(db, 'org_karting', false).map(c => c.id);

  assert.deepEqual(mzCats, ['GT', 'GTP', 'PRO_AM']);
  assert.deepEqual(adCats, ['PRO', 'STOCK', 'AM']);
  assert.deepEqual(krCats, ['KZ1']);

  const mzTeams = OrgLib.getOrganizationTeams(db, 'org_minizrd').map(t => t.id);
  const adTeams = OrgLib.getOrganizationTeams(db, 'org_adocar').map(t => t.id);
  const krTeams = OrgLib.getOrganizationTeams(db, 'org_karting').map(t => t.id);

  assert.deepEqual(mzTeams, ['t_mz_1']);
  assert.deepEqual(adTeams, ['t_ad_1', 't_ad_2']);
  assert.deepEqual(krTeams, ['t_kr_1']);
});

test('Single driver profile supports independent categories and teams across multiple organizers', () => {
  const db = makeMultiOrgDb();
  const driver = {
    id: 'd_multi_1',
    name: 'Carlos Méndez',
    nickname: 'CM77',
    number: '77',
    country: 'República Dominicana',
    category: 'GT',
    categories: ['GT'],
    organizationIds: ['org_minizrd'],
    teamId: 't_mz_1',
    team: 'Apex MiniZ',
    seasonStats: {}
  };
  db.drivers.push(driver);

  OrgLib.normalizeDriverOrgProfiles(db, driver);
  const mzProfBefore = OrgLib.getDriverOrgProfile(db, driver, 'org_minizrd');
  assert.equal(mzProfBefore.category, 'GT');
  assert.equal(mzProfBefore.teamId, 't_mz_1');
  assert.equal(OrgLib.getDriverOrgProfile(db, driver, 'org_adocar'), null);

  // Add ADOCAR membership with different category & team on the SAME driver profile
  OrgLib.setDriverOrgProfile(db, driver, 'org_adocar', {
    category: 'PRO',
    categories: ['PRO', 'AM'],
    teamId: 't_ad_1',
    team: 'ADOCAR Racing'
  });

  // Also add dynamic 3rd organizer (Karting)
  OrgLib.setDriverOrgProfile(db, driver, 'org_karting', {
    category: 'KZ1',
    categories: ['KZ1'],
    teamId: 't_kr_1',
    team: 'Kart Factory'
  });

  assert.equal(db.drivers.length, 1, 'driver must not be duplicated');
  assert.deepEqual(
    OrgLib.getDriverOrganizations(db, 'd_multi_1').map(o => o.id).sort(),
    ['org_adocar', 'org_karting', 'org_minizrd']
  );

  // Editing ADOCAR profile later does NOT clobber Mini-Z RD or Karting
  OrgLib.setDriverOrgProfile(db, driver, 'org_adocar', {
    category: 'STOCK',
    categories: ['STOCK'],
    teamId: 't_ad_2',
    team: 'Santo Domingo Pro'
  });

  assert.equal(OrgLib.getDriverOrgProfile(db, driver, 'org_minizrd').category, 'GT');
  assert.equal(OrgLib.getDriverOrgProfile(db, driver, 'org_minizrd').teamId, 't_mz_1');
  assert.equal(OrgLib.getDriverOrgProfile(db, driver, 'org_adocar').category, 'STOCK');
  assert.equal(OrgLib.getDriverOrgProfile(db, driver, 'org_adocar').teamId, 't_ad_2');
  assert.equal(OrgLib.getDriverOrgProfile(db, driver, 'org_karting').category, 'KZ1');

  // Removing ADOCAR leaves Mini-Z RD and Karting untouched and cleans ADOCAR categories from union
  OrgLib.setDriverOrgProfile(db, driver, 'org_adocar', null);
  assert.equal(OrgLib.getDriverOrgProfile(db, driver, 'org_adocar'), null);
  assert.equal(driver.categories.includes('STOCK'), false);
  assert.equal(driver.categories.includes('GT'), true);
  assert.equal(driver.categories.includes('KZ1'), true);
  assert.equal(driver.name, 'Carlos Méndez');
  assert.equal(driver.number, '77');
});

test('CategoriesLib catalog preservation and usage counts inspect driver orgProfiles', () => {
  const db = makeMultiOrgDb();
  db.drivers.push({
    id: 'd_profile_cat',
    name: 'Luis Soto',
    number: '14',
    category: 'GT',
    categories: ['GT'],
    organizationIds: ['org_minizrd', 'org_karting'],
    orgProfiles: {
      org_minizrd: { category: 'GT', categories: ['GT'], teamId: '', team: '' },
      org_karting: { category: 'KZ1', categories: ['KZ1'], teamId: 't_kr_1', team: 'Kart Factory' }
    }
  });

  const usage = CategoriesLib.getCategoryUsage(db, 'KZ1');
  assert.equal(usage.drivers, 1);

  // ensureCategoriesCatalog discovers custom categories referenced only in driver.orgProfiles
  const orphanDb = makeMultiOrgDb();
  orphanDb.drivers.push({
    id: 'd_orphan_cat',
    name: 'Mario Ruiz',
    number: '88',
    category: 'GT',
    categories: ['GT'],
    organizationIds: ['org_minizrd', 'org_karting'],
    orgProfiles: {
      org_minizrd: { category: 'GT', categories: ['GT'], teamId: '', team: '' },
      org_karting: { category: 'KZ_CUSTOM', categories: ['KZ_CUSTOM'], teamId: '', team: '' }
    }
  });
  CategoriesLib.ensureCategoriesCatalog(orphanDb);
  const discovered = CategoriesLib.getCategoriesForOrganization(orphanDb, 'org_karting', true).find(c => c.id === 'KZ_CUSTOM');
  assert.ok(discovered, 'custom category from orgProfiles should be discovered in catalog');
  assert.equal(discovered.organizationId, 'org_karting');

  // FirebaseSync patch build produces valid incremental paths when orgProfiles updates
  const prevDb = JSON.parse(JSON.stringify(db));
  const nextDb = JSON.parse(JSON.stringify(db));
  nextDb.drivers[0].orgProfiles.org_adocar = {
    category: 'PRO',
    categories: ['PRO'],
    teamId: 't_ad_1',
    team: 'ADOCAR Racing'
  };
  const missing = FirebaseSync.missingProtectedEntities(prevDb, nextDb);
  assert.deepEqual(missing, []);
  const patch = FirebaseSync.buildUpdatePatch(prevDb, nextDb);
  assert.ok(Object.keys(patch).length > 0, 'patch must record updated orgProfiles fields');
  assert.equal(
    JSON.stringify(patch).includes('org_adocar'),
    true,
    'patch payload includes new organizer profile entry'
  );
});

test('index.html, script.js, and style.css implement organizer-first 2-column driver forms', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const script = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

  // Create Driver HTML: Organizer selector comes before category selector & uses 2-col grid
  const orgGroupIdx = html.indexOf('id="driverOrgGroup"');
  const catGroupIdx = html.indexOf('id="driverCategoryGroup"');
  const gridIdx = html.indexOf('class="driverFormGrid2"');
  const extraOrgsIdx = html.indexOf('id="newDriverExtraOrgsContainer"');
  assert.ok(orgGroupIdx > 0, 'driverOrgGroup must exist');
  assert.ok(catGroupIdx > orgGroupIdx, 'driverOrgGroup must precede driverCategoryGroup');
  assert.ok(gridIdx > catGroupIdx, '2-column grid follows organizer & category scope');
  assert.ok(extraOrgsIdx > gridIdx, 'optional extra organizer container follows main fields');

  // Dynamic organizer & team filtering controllers in script.js
  assert.match(script, /function renderNewDriverOrgSelector\(/);
  assert.match(script, /function onNewDriverOrgChange\(/);
  assert.match(script, /function renderNewDriverTeamsForOrg\(/);
  assert.match(script, /OrgLib\.getOrganizationTeams\(db,\s*targetOrg\)/);
  assert.match(script, /function initEditDriverOrgDrafts\(/);
  assert.match(script, /function switchEditDriverOrg\(/);
  assert.match(script, /function buildEditDriverOrgPanelHtml\(/);
  assert.match(script, /addDriver\(\)[\s\S]*OrgLib\.setDriverOrgProfile\(/);
  assert.match(script, /editDriver\(id\)[\s\S]*id="editDriverOrgTabs"[\s\S]*class="driverFormGrid2"/);

  // CSS compact grid & balanced braces
  assert.match(css, /\.driverFormGrid2\s*\{[\s\S]*grid-template-columns:\s*repeat\(2,/);
  assert.match(css, /\.driverOrgScopeBox\s*\{/);
  assert.match(css, /@media\(max-width:640px\)\s*\{[\s\S]*\.driverFormGrid2\s*\{\s*grid-template-columns:\s*1fr;/);
  const openBraces = (css.match(/\{/g) || []).length;
  const closeBraces = (css.match(/\}/g) || []).length;
  assert.equal(openBraces, closeBraces, 'style.css braces must stay balanced');
});

test('ADN del piloto radar chart and metric cards maintain APEX Light contrast', () => {
  const vm = require('node:vm');
  const script = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

  assert.match(script, /function getCategoryOrgId\(/);
  const fnOrgStart = script.indexOf('function getCategoryOrgId(');
  const fnOrgEnd = script.indexOf('function getCategoryOrgObj(', fnOrgStart);
  assert.ok(fnOrgStart > 0 && fnOrgEnd > fnOrgStart);
  const db = makeMultiOrgDb();
  const orgCtx = {
    db,
    CategoriesLib,
    OrgLib
  };
  vm.createContext(orgCtx);
  vm.runInContext(script.slice(fnOrgStart, fnOrgEnd), orgCtx);
  assert.equal(orgCtx.getCategoryOrgId('PRO'), 'org_adocar');
  assert.equal(orgCtx.getCategoryOrgId('GT'), 'org_minizrd');
  const probeDriver = { id: 'd_probe', name: 'Probe', category: 'PRO', categories: ['PRO'] };
  assert.doesNotThrow(() => {
    OrgLib.normalizeDriverOrgProfiles(db, probeDriver, (_, cid) => orgCtx.getCategoryOrgId(cid));
  });
  assert.equal(probeDriver.orgProfiles?.org_adocar?.category, 'PRO');

  const fnStart = script.indexOf('function openDriverDNA(driverId)');
  const fnEnd = script.indexOf('function getTeamPerformanceExplanation(', fnStart);
  assert.ok(fnStart > 0 && fnEnd > fnStart);
  const dnaFn = script.slice(fnStart, fnEnd);

  assert.doesNotMatch(dnaFn, /rgba\(255,255,255,\.12\)/);
  assert.doesNotMatch(dnaFn, /#cbd5e1/);
  assert.match(dnaFn, /#0C1831/);
  assert.match(dnaFn, /rgba\(12, 24, 49, 0\.12\)/);

  assert.match(css, /\.driverDnaMetrics\s*>\s*div\s*\{[\s\S]*background:\s*#FFFFFF\s*!important/);
  assert.match(css, /\.driverDnaMetrics\s+span\s*\{[\s\S]*color:\s*var\(--navy\)\s*!important/);
  assert.match(css, /\.personalRecordCard\s+b\s*\{[\s\S]*color:\s*var\(--navy\)\s*!important/);
  assert.match(css, /\.driverInsightNote\s*\{[\s\S]*color:\s*#1E3A8A\s*!important/);
  assert.match(css, /\.recordCard\s*>\s*strong[\s\S]*color:\s*var\(--gold\)\s*!important/);
  assert.doesNotMatch(css, /\.driverDnaMetrics>div\{[^}]*#0d1219/i);
  assert.doesNotMatch(css, /\.driverDnaChart\{[^}]*#0a0f17/i);
  assert.doesNotMatch(css, /\.personalRecordCard\{[^}]*#151d28/i);
  assert.doesNotMatch(css, /\.personalRecordCard b\{[^}]*#f8fafc/i);
});
