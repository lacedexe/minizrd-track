const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'script.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const FirebaseSync = require(path.join(root, 'firebase-sync.js'));
const CategoriesLib = require(path.join(root, 'categories.js'));
const MulticlassLib = require(path.join(root, 'multiclass.js'));

function extractFn(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, `Expected to find ${signature}`);
  const braceStart = source.indexOf('{', start);
  let depth = 0;
  for (let i = braceStart; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`Unbalanced braces for ${signature}`);
}

test('script.js parses cleanly without syntax errors', () => {
  assert.doesNotThrow(() => new vm.Script(script, { filename: 'script.js' }));
});

test('index.html exposes ARCHIVADOS search container in Temporadas and updated Admin historic section', () => {
  assert.match(html, /id="seasonsCategoryFilter"/);
  assert.match(html, /id="seasonsArchivedSearchWrap"/);
  assert.match(html, /id="seasonsArchivedSearch"[^>]*oninput="setSeasonsArchivedSearch\(this\.value\)"/);
  assert.match(html, /id="seasonsArchivedCatFilter"/);
  assert.match(html, /Buscar campeonatos finalizados y archivados/);
});

test('style.css defines styling for ARCHIVADOS tab, search wrap, cards and badges', () => {
  for (const selector of [
    '.seasonArchivedTabBtn',
    '.seasonArchivedTabCount',
    '.seasonsArchivedSearchWrap',
    '.seasonCardArchived',
    '.seasonCardActions',
    '.seasonArchiveBtn',
    '.seasonUnarchiveBtn',
    '.statusBadge.archivado',
    '.champSwitcherStatus.archived'
  ]) {
    assert.ok(css.includes(selector), `Expected CSS to include ${selector}`);
  }
});

test('toggleArchiveSeason archives, switches activeSeason to next visible season, unarchives, and rolls back on save failure', async () => {
  const code = [
    extractFn(script, 'function getOrgSeasons('),
    extractFn(script, 'function isSeasonArchived('),
    extractFn(script, 'function getVisibleSeasons('),
    extractFn(script, 'function getArchivedSeasons('),
    extractFn(script, 'function active('),
    extractFn(script, 'async function toggleArchiveSeason(')
  ].join('\n');

  let saveResult = true;
  let saveCalls = 0;
  let renderCalls = 0;
  let alerts = [];
  const ctx = {
    OrgLib: null,
    isAdmin: false,
    editingSeasonId: null,
    selectedPublicSeasonId: 's1',
    db: {
      activeSeason: 's1',
      seasons: [
        { id: 's1', name: 'Copa GTS 2026', year: '2026', category: 'GT', rounds: 12, archived: false },
        { id: 's2', name: 'Copa GTP 2026', year: '2026', category: 'GTP', rounds: 5, archived: false },
        { id: 's3', name: 'Copa PRO/AM 2026', year: '2026', category: 'PRO_AM', rounds: 5, archived: false }
      ]
    },
    document: { getElementById: () => null },
    alert: (msg) => alerts.push(msg),
    save: async () => { saveCalls++; return saveResult; },
    cacheCurrentDb: () => {},
    render: () => { renderCalls++; },
    renderEditSeasonModal: () => {}
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);

  // Non-admin blocked
  await ctx.toggleArchiveSeason('s1');
  assert.equal(ctx.db.seasons[0].archived, false);
  assert.equal(saveCalls, 0);
  assert.equal(alerts.length, 1);

  // Admin archives active season -> switches activeSeason to next unarchived (s2)
  ctx.isAdmin = true;
  const ok1 = await ctx.toggleArchiveSeason('s1');
  assert.equal(ok1, true);
  assert.equal(ctx.isSeasonArchived('s1'), true);
  assert.equal(ctx.db.activeSeason, 's2');
  assert.equal(ctx.selectedPublicSeasonId, 's2');
  assert.deepEqual(ctx.getVisibleSeasons().map(s => s.id), ['s2', 's3']);
  assert.deepEqual(ctx.getArchivedSeasons().map(s => s.id), ['s1']);
  assert.ok(renderCalls >= 1);

  // Rollback when Firebase save fails
  saveResult = false;
  const okFail = await ctx.toggleArchiveSeason('s2');
  assert.equal(okFail, false);
  assert.equal(ctx.isSeasonArchived('s2'), false);
  assert.equal(ctx.db.activeSeason, 's2');

  // Unarchive s1 succeeds
  saveResult = true;
  const okUnarchive = await ctx.toggleArchiveSeason('s1');
  assert.equal(okUnarchive, true);
  assert.equal(ctx.isSeasonArchived('s1'), false);
  assert.deepEqual(ctx.getVisibleSeasons().map(s => s.id), ['s1', 's2', 's3']);
  assert.deepEqual(ctx.getArchivedSeasons().map(s => s.id), []);
});

test('filterArchivedSeasonsList searches archived championships by name, year, category, and champion', () => {
  const code = [
    extractFn(script, 'function getOrgSeasons('),
    extractFn(script, 'function isMulticlassSeason('),
    extractFn(script, 'function getSeasonClasses('),
    extractFn(script, 'function seasonHasCategory('),
    extractFn(script, 'function getArchivedSeasons('),
    extractFn(script, 'function filterArchivedSeasonsList(')
  ].join('\n');

  const db = {
    categories: CategoriesLib.ensureCategoriesCatalog({ categories: [] }),
    seasons: [
      { id: 's1', name: 'Copa Jose Valentin GTS', year: '2025', category: 'GT', desc: 'Temporada inaugural', archived: true },
      { id: 's2', name: 'Copa La Fefada PRO/AM', year: '2026', category: 'PRO_AM', desc: 'Torneo nocturno', archived: true },
      { id: 's3', name: 'Copa Activa GTP', year: '2026', category: 'GTP', desc: 'En curso', archived: false }
    ]
  };
  const champions = {
    s1: { driver: { name: 'Carlos De Moya' }, team: { name: 'PERFECT SOUND RACING' } },
    s2: { driver: { name: 'Sanabia' }, team: null }
  };

  const ctx = {
    OrgLib: null,
    db,
    MulticlassLib,
    seasonsArchivedSearchQuery: '',
    seasonsArchivedCategoryFilter: 'ALL',
    normalizeCategory: (v) => CategoriesLib.normalizeCategoryId(db, v),
    categoryObject: (v) => CategoriesLib.getCategoryById(db, v),
    isSeasonComplete: (id) => Boolean(champions[id]),
    championOf: (id, type) => champions[id]?.[type] || null,
    allChampionsOf: (id) => ({ general: champions[id]?.driver || null, classes: [], team: champions[id]?.team || null })
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);

  // Only archived seasons appear
  assert.deepEqual(ctx.filterArchivedSeasonsList('', 'ALL').map(s => s.id), ['s1', 's2']);
  // Search by name
  assert.deepEqual(ctx.filterArchivedSeasonsList('fefada', 'ALL').map(s => s.id), ['s2']);
  // Search by year
  assert.deepEqual(ctx.filterArchivedSeasonsList('2025', 'ALL').map(s => s.id), ['s1']);
  // Search by category acronym
  assert.deepEqual(ctx.filterArchivedSeasonsList('PRO/AM', 'ALL').map(s => s.id), ['s2']);
  // Search by champion driver name
  assert.deepEqual(ctx.filterArchivedSeasonsList('Carlos De Moya', 'ALL').map(s => s.id), ['s1']);
  // Search by champion team name
  assert.deepEqual(ctx.filterArchivedSeasonsList('PERFECT SOUND', 'ALL').map(s => s.id), ['s1']);
  // Sub-filter by category
  assert.deepEqual(ctx.filterArchivedSeasonsList('', 'GT').map(s => s.id), ['s1']);
  // Non-archived season never returned
  assert.deepEqual(ctx.filterArchivedSeasonsList('Activa', 'ALL').map(s => s.id), []);
});

test('top season bar (#publicSeason), race creator (#raceSeason), schedule (#scheduleSeasonV04), and switcher omit archived seasons', () => {
  assert.match(script, /let pubSeasonEl=document\.getElementById\('publicSeason'\);[\s\S]*?const visibleSeasons=getVisibleSeasons\(\);/);
  assert.match(script, /let rSeasonEl=document\.getElementById\('raceSeason'\);[\s\S]*?const raceSeasonPool=getVisibleSeasons\(\);/);
  assert.match(script, /const schedSeasonsList=getVisibleSeasons\(\);/);
  assert.match(script, /data-season-filter="ARCHIVED"[^>]*>📦 ARCHIVADOS/);
  assert.match(script, /setSeasonsCategoryFilter\('ARCHIVED'\)/);
  assert.match(script, /toggleArchiveSeason\('/);
});

test('archiving a season produces a safe minimal Firebase PATCH without deleting protected entities', () => {
  const remote = {
    updatedAt: 1000,
    activeSeason: 's1',
    seasons: [
      { id: 's1', name: 'Copa GTS', archived: false, image: 'data:image/png;base64,AAA' },
      { id: 's2', name: 'Copa GTP', archived: false, image: 'data:image/png;base64,BBB' }
    ],
    races: [{ id: 'r1', seasonId: 's1' }]
  };
  const snapshot = {
    updatedAt: 2000,
    activeSeason: 's2',
    seasons: [
      { id: 's1', name: 'Copa GTS', archived: true, image: 'data:image/png;base64,AAA' },
      { id: 's2', name: 'Copa GTP', archived: false, image: 'data:image/png;base64,BBB' }
    ],
    races: [{ id: 'r1', seasonId: 's1' }]
  };

  assert.deepEqual(FirebaseSync.missingProtectedEntities(remote, snapshot), []);
  const patch = FirebaseSync.buildUpdatePatch(remote, snapshot);
  assert.deepEqual(patch, {
    updatedAt: 2000,
    activeSeason: 's2',
    'seasons/0/archived': true
  });
});
