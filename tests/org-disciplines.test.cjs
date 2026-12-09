const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const OrgLib = require('../organizations.js');
const FirebaseSync = require('../firebase-sync.js');

const ROOT = path.resolve(__dirname, '..');

test('Creating ADOCAR without checked disciplines auto-creates disc_adocar instead of falling back to Mini-Z', () => {
  const db = {
    organizations: [{ ...OrgLib.DEFAULT_MINIZRD_ORG }],
    disciplines: OrgLib.DEFAULT_DISCIPLINES.map(d => ({ ...d }))
  };

  const res = OrgLib.validateOrganizationInput(db, {
    name: 'ADOCAR',
    acronym: 'ADOCAR',
    country: 'República Dominicana',
    disciplines: []
  });

  assert.equal(res.ok, true);
  assert.ok(res.createdDiscipline, 'must create a dedicated discipline for ADOCAR');
  assert.equal(res.createdDiscipline.id, 'disc_adocar');
  assert.equal(res.createdDiscipline.name, 'ADOCAR');
  assert.equal(res.createdDiscipline.acronym, 'ADOCAR');
  assert.equal(res.createdDiscipline.custom, true);
  assert.deepEqual(res.data.disciplines, ['disc_adocar']);
  assert.equal(res.data.defaultDiscipline, 'disc_adocar');
  assert.equal(res.data.disciplines.includes('miniz'), false);
});

test('Creating an organization with custom newDisciplineName sets it as defaultDiscipline and avoids duplicates', () => {
  const db = {
    organizations: [{ ...OrgLib.DEFAULT_MINIZRD_ORG }],
    disciplines: OrgLib.DEFAULT_DISCIPLINES.map(d => ({ ...d }))
  };

  const first = OrgLib.validateOrganizationInput(db, {
    name: 'ADOCAR RC',
    acronym: 'ADOCAR',
    disciplines: [],
    newDisciplineName: 'Automovilismo RC',
    newDisciplineIcon: '🏎️',
    newDisciplineColor: '#164FDB'
  });

  assert.equal(first.ok, true);
  assert.ok(first.createdDiscipline);
  assert.equal(first.createdDiscipline.name, 'Automovilismo RC');
  assert.equal(first.createdDiscipline.icon, '🏎️');
  assert.equal(first.createdDiscipline.color, '#164FDB');
  assert.equal(first.data.defaultDiscipline, first.createdDiscipline.id);
  assert.deepEqual(first.data.disciplines, [first.createdDiscipline.id]);

  // Register that discipline and verify explicit selection of Mini-Z keeps Mini-Z cleanly without duplication
  db.disciplines.push(first.createdDiscipline);
  db.organizations.push(first.data);

  const second = OrgLib.validateOrganizationInput(db, {
    name: 'Club Sur Mini-Z',
    acronym: 'CSMZ',
    disciplines: ['miniz']
  });
  assert.equal(second.ok, true);
  assert.equal(second.createdDiscipline, null);
  assert.deepEqual(second.data.disciplines, ['miniz']);
  assert.equal(second.data.defaultDiscipline, 'miniz');
});

test('ensureOrganizationsMigration creates missing discipline for non-MiniZRD orgs without replacing MiniZRD default', () => {
  // MiniZRD-only legacy DB retains strictly ['miniz']
  const legacyOnlyMiniZ = {
    organizations: [],
    disciplines: [],
    seasons: [{ id: 's1', name: 'Copa MiniZ' }],
    tracks: [{ id: 'tr1', name: 'La Fefada' }],
    teams: [],
    drivers: []
  };
  OrgLib.ensureOrganizationsMigration(legacyOnlyMiniZ);
  assert.deepEqual(legacyOnlyMiniZ.disciplines.map(d => d.id), ['miniz']);

  // DB with a non-MiniZRD org missing a valid discipline creates its own custom discipline instead of phantom 'circuit'
  const mixedDb = {
    organizations: [
      { ...OrgLib.DEFAULT_MINIZRD_ORG },
      { id: 'org_adocar', name: 'ADOCAR', acronym: 'ADOCAR', disciplines: ['circuit'], defaultDiscipline: 'circuit' }
    ],
    disciplines: OrgLib.DEFAULT_DISCIPLINES.map(d => ({ ...d })),
    seasons: [{ id: 's_ad', name: 'Copa ADOCAR', organizationId: 'org_adocar' }],
    tracks: [{ id: 'tr_ad', name: 'Pista ADOCAR', organizationId: 'org_adocar' }],
    teams: [],
    drivers: []
  };
  OrgLib.ensureOrganizationsMigration(mixedDb);
  const adOrg = mixedDb.organizations.find(o => o.id === 'org_adocar');
  assert.ok(adOrg);
  assert.deepEqual(adOrg.disciplines, ['disc_adocar']);
  assert.equal(adOrg.defaultDiscipline, 'disc_adocar');
  assert.ok(mixedDb.disciplines.some(d => d.id === 'disc_adocar' && d.custom === true));
  assert.equal(mixedDb.seasons[0].disciplineId, 'disc_adocar');
  assert.equal(mixedDb.tracks[0].disciplineId, 'disc_adocar');
});

test('FirebaseSync safely writes new organization and auto-created discipline', () => {
  const prevDb = {
    organizations: [{ ...OrgLib.DEFAULT_MINIZRD_ORG }],
    disciplines: OrgLib.DEFAULT_DISCIPLINES.map(d => ({ ...d }))
  };
  const validation = OrgLib.validateOrganizationInput(prevDb, {
    name: 'ADOCAR',
    acronym: 'ADOCAR',
    disciplines: []
  });
  const nextDb = JSON.parse(JSON.stringify(prevDb));
  nextDb.disciplines.push(validation.createdDiscipline);
  nextDb.organizations.push(validation.data);

  assert.deepEqual(FirebaseSync.missingProtectedEntities(prevDb, nextDb), []);
  const patch = FirebaseSync.buildUpdatePatch(prevDb, nextDb);
  assert.ok(Object.keys(patch).length > 0);
  const serialized = JSON.stringify(patch);
  assert.ok(serialized.includes('disc_adocar'));
  assert.ok(serialized.includes('org_adocar'));
});

test('UI and script contracts keep discipline creation visible and never auto-check Mini-Z for new orgs', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const script = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

  // #newOrgDisciplineName sits inside #drawerNewOrg BEFORE the <details> advanced accordion
  const drawerStart = html.indexOf('id="drawerNewOrg"');
  const discInputPos = html.indexOf('id="newOrgDisciplineName"', drawerStart);
  const detailsPos = html.indexOf('<details class="adminAdvancedDetails"', drawerStart);
  assert.ok(drawerStart > 0 && discInputPos > drawerStart && detailsPos > discInputPos);

  // script.js must NOT auto-check idx===0 for #newOrgDisciplinesCheckboxes
  assert.doesNotMatch(script, /name="newOrgDisciplineCheck"[^>]*idx===0/);

  // Inline edit org controls and repair button exist
  assert.match(script, /function quickCreateDisciplineForEditOrg\(/);
  assert.match(script, /function createOwnDisciplineForOrg\(/);
  assert.match(script, /function deleteDiscipline\(/);
  assert.match(script, /id="editOrgNewDiscName"/);

  // style.css rules and balanced braces
  assert.match(css, /\.orgDiscWarnBanner\s*\{/);
  assert.match(css, /\.orgInlineDiscRow\s*\{/);
  assert.match(css, /\.discDeleteBtn\s*\{/);
  const openBraces = (css.match(/\{/g) || []).length;
  const closeBraces = (css.match(/\}/g) || []).length;
  assert.equal(openBraces, closeBraces);
});
