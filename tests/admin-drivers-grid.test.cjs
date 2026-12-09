const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const OrgLib = require('../organizations.js');
const CategoriesLib = require('../categories.js');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

function makeElement(id, initial = {}) {
  const classes = new Set(initial.classes || []);
  let htmlVal = '';
  const el = {
    id,
    value: initial.value ?? '',
    dataset: { ...(initial.dataset || {}) },
    style: {},
    attributes: { ...(initial.attributes || {}) },
    children: [],
    classList: {
      add: (...list) => list.forEach(c => classes.add(c)),
      remove: (...list) => list.forEach(c => classes.delete(c)),
      toggle: (c, force) => {
        if (force === true) classes.add(c);
        else if (force === false) classes.delete(c);
        else if (classes.has(c)) classes.delete(c);
        else classes.add(c);
      },
      contains: c => classes.has(c)
    },
    setAttribute: (k, v) => { el.attributes[k] = String(v); },
    getAttribute: k => el.attributes[k],
    appendChild: child => { el.children.push(child); return child; },
    getBoundingClientRect: () => initial.rect || { left: 260, right: 284, top: 180, bottom: 204, width: 24, height: 24 },
    closest: () => null,
    querySelector: () => null,
    get innerHTML() { return htmlVal; },
    set innerHTML(v) { htmlVal = String(v || ''); }
  };
  Object.defineProperty(el, 'textContent', {
    get: () => el._text ?? '',
    set: v => { el._text = String(v ?? ''); }
  });
  return el;
}

function createAdminDriversVm(db, opts = {}) {
  CategoriesLib.ensureCategoriesCatalog(db);
  const gridBlock = script.slice(
    script.indexOf('function getAdminDriverAvailableOrgs('),
    script.indexOf('function renderAdmin(a){')
  );
  assert.ok(gridBlock.length > 200, 'Expected admin drivers grid block in script.js');

  const elements = {
    adminDriverSearch: makeElement('adminDriverSearch', { value: '' }),
    adminDriverOrgFilter: makeElement('adminDriverOrgFilter', { value: 'ALL' }),
    adminDriverCatFilter: makeElement('adminDriverCatFilter', { value: 'ALL' }),
    adminDriverTeamFilter: makeElement('adminDriverTeamFilter', { value: 'ALL' }),
    btnResetAdminDriverFilters: makeElement('btnResetAdminDriverFilters', { classes: ['hidden'] }),
    adminDriversSummary: makeElement('adminDriversSummary'),
    btnAutoAssignNumbers: makeElement('btnAutoAssignNumbers'),
    adminDrivers: makeElement('adminDrivers')
  };
  const bodyChildren = [];
  const doc = {
    body: {
      appendChild: child => {
        bodyChildren.push(child);
        if (child.id) elements[child.id] = child;
        return child;
      }
    },
    createElement: tag => makeElement('', { tag }),
    getElementById: id => elements[id] || null,
    querySelectorAll: selector => {
      if (selector === '.adminDriverCard.is-selected' || selector === '.adminDriverMenuBtn[aria-expanded="true"]') {
        return [];
      }
      if (selector === '.adminDriverCard') {
        const htmlStr = elements.adminDrivers.innerHTML;
        const matches = [...htmlStr.matchAll(/data-driver-id="([^"]+)"/g)];
        return matches.map(m => {
          const card = makeElement('', { rect: { left: 200, right: 380, top: 180, bottom: 260, width: 180, height: 80 } });
          card.dataset.driverId = m[1];
          const btn = makeElement('', { classes: ['adminDriverMenuBtn'], rect: { left: 350, right: 374, top: 187, bottom: 211, width: 24, height: 24 } });
          card.querySelector = sel => (sel === '.adminDriverMenuBtn' ? btn : null);
          card.closest = sel => (sel === '.adminDriverCard' ? card : null);
          return card;
        });
      }
      return [];
    }
  };

  const calls = { edit: [], profile: [], delete: [] };
  const escFn = str => String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const ctx = {
    db,
    OrgLib,
    CategoriesLib,
    isAdmin: true,
    openAdminDriverMenuId: null,
    document: doc,
    window: { innerWidth: 1280, innerHeight: 800 },
    currentOrgId: () => opts.curOrg ?? 'ALL',
    active: () => db.seasons?.[0] || null,
    driver: id => db.drivers.find(d => d.id === id),
    team: id => {
      if (!id) return null;
      const s = String(id).trim().toLowerCase();
      return (db.teams || []).find(t => t.id === id || String(t.name || '').trim().toLowerCase() === s) || null;
    },
    isNoTeamName: str => {
      if (!str) return true;
      const s = String(str).trim().toLowerCase();
      return s === 'sin equipo' || s === 'no team' || s === 'none' || s === '—';
    },
    getCategoryOrgId: cid => CategoriesLib.getCategoryOrganizationId(db, cid),
    getOrgCategoryObjects: (oid, incArch) => CategoriesLib.getCategoriesForOrganization(db, oid, incArch),
    getAllCategoryObjects: incArch => CategoriesLib.getAllCategories(db, incArch),
    normalizeCategory: (val, oid) => CategoriesLib.normalizeCategoryId(db, val, oid),
    categoryObject: val => CategoriesLib.getCategoryById(db, val),
    hasDuplicateCategoryAcronymAcrossOrgs: acronym => {
      const lower = String(acronym || '').trim().toLowerCase();
      const orgs = new Set(CategoriesLib.getAllCategories(db, true)
        .filter(c => String(c.acronym || '').trim().toLowerCase() === lower)
        .map(c => CategoriesLib.normalizeOrganizationId(c.organizationId)));
      return orgs.size > 1;
    },
    formatCategoryFilterLabel: (c, showOrg) => showOrg ? `${c.acronym} (${c.organizationId})` : c.acronym,
    getCategoryBadge: (cid, bOpts = {}) => `<span class="catBadge" data-cat-id="${escFn(cid)}"${bOpts.showOrg ? ' data-show-org="1"' : ''}>${escFn(CategoriesLib.getCategoryById(db, cid).acronym)}</span>`,
    avatar: d => `<div class="avatar adminDriverCardAvatar">${escFn(d.name.slice(0, 2).toUpperCase())}</div>`,
    esc: escFn,
    getCurrentAdminAccess: () => opts.access || { isAuthenticated: true, isGlobalAdmin: true, orgIds: ['org_minizrd', 'org_adocar'] },
    canCurrentAdminEditDriver: d => OrgLib.canAdminEditDriver(db, opts.adminEmail || 'global@racecore.gg', d),
    getDriverTeamForOrg: (driverId, orgId) => {
      const d = db.drivers.find(x => x.id === driverId);
      if (!d) return null;
      const prof = OrgLib.getDriverOrgProfile(db, d, orgId, (_, cid) => CategoriesLib.getCategoryOrganizationId(db, cid));
      if (prof && prof.teamId) return (db.teams || []).find(t => t.id === prof.teamId) || null;
      if (prof && !prof.teamId) return null;
      const t = (db.teams || []).find(x => x.id === d.teamId);
      return t && (t.organizationId || 'org_minizrd') === orgId ? t : null;
    },
    isDriverParticipatingInCategory: () => false,
    editDriver: id => calls.edit.push(id),
    profile: id => calls.profile.push(id),
    deleteDriver: id => calls.delete.push(id),
    Set,
    Map,
    Array,
    Object,
    String,
    Boolean,
    Math
  };

  vm.createContext(ctx);
  vm.runInContext(gridBlock, ctx);
  return { ctx, elements, calls, doc };
}

function makeSampleDb() {
  return {
    globalAdmins: ['global@racecore.gg'],
    organizations: [
      {
        id: 'org_minizrd',
        name: 'Mini-Z RD',
        acronym: 'MINIZRD',
        disciplines: ['miniz'],
        defaultClasses: [
          { id: 'GT', name: 'Categoría GTS', acronym: 'GTS', color: '#f59e0b' },
          { id: 'GTP', name: 'Categoría GTP', acronym: 'GTP', color: '#ef4444' }
        ]
      },
      {
        id: 'org_adocar',
        name: 'ADOCAR',
        acronym: 'ADORC',
        admins: ['adocar@racecore.gg'],
        disciplines: ['gt3'],
        defaultClasses: [
          { id: 'GT3', name: 'Categoría GT3', acronym: 'GT3', color: '#2563eb' }
        ]
      }
    ],
    categories: [
      { id: 'GT', name: 'Categoría GTS', acronym: 'GTS', organizationId: 'org_minizrd', order: 1 },
      { id: 'GTP', name: 'Categoría GTP', acronym: 'GTP', organizationId: 'org_minizrd', order: 2 },
      { id: 'GT3', name: 'Categoría GT3', acronym: 'GT3', organizationId: 'org_adocar', order: 3 }
    ],
    teams: [
      { id: 't_cdem', name: 'CDEM SCUDERIA', organizationId: 'org_minizrd' },
      { id: 't_jm', name: 'JUANMAFIED', organizationId: 'org_adocar' }
    ],
    drivers: [
      {
        id: 'd1',
        name: 'Adam Valerio',
        nickname: 'Valerio',
        number: '707',
        organizationIds: ['org_minizrd', 'org_adocar'],
        orgProfiles: {
          org_minizrd: { category: 'GT', categories: ['GT'], teamId: '', team: '' },
          org_adocar: { category: 'GT3', categories: ['GT3'], teamId: 't_jm', team: 'JUANMAFIED' }
        }
      },
      {
        id: 'd2',
        name: 'Carlos De Moya',
        number: '61',
        organizationIds: ['org_minizrd'],
        category: 'GTP',
        categories: ['GTP'],
        teamId: 't_cdem',
        team: 'CDEM SCUDERIA'
      },
      {
        id: 'd3',
        name: 'Cesar Rivera',
        number: '920',
        organizationIds: ['org_minizrd'],
        category: 'GT',
        categories: ['GT'],
        teamId: '',
        team: ''
      }
    ],
    seasons: [{ id: 's1', name: 'Copa 2026', organizationId: 'org_minizrd', category: 'GT', driverIds: ['d1', 'd2', 'd3'] }],
    races: [],
    tracks: []
  };
}

test('Admin Drivers Grid markup and CSS define compact multi-column grid with filters and 3-dot menu', () => {
  const sectionHtml = html.slice(
    html.indexOf('id="adminSportTabDrivers"'),
    html.indexOf('id="adminSportTabTeams"')
  );

  assert.match(sectionHtml, /class="adminDriversPanelBox"/);
  assert.match(sectionHtml, /id="adminDriverSearch"/);
  assert.match(sectionHtml, /id="adminDriverOrgFilter"/);
  assert.match(sectionHtml, /id="adminDriverCatFilter"/);
  assert.match(sectionHtml, /id="adminDriverTeamFilter"/);
  assert.match(sectionHtml, /id="btnResetAdminDriverFilters"/);
  assert.match(sectionHtml, /<div id="adminDrivers" class="adminDriversGrid"[^>]*onscroll="closeAdminDriverCardMenu\(\)"/);
  assert.match(html, /style\.css\?v=\d{8}[a-z]+/);
  assert.match(html, /script\.js\?v=\d{8}[a-z]+/);

  // Responsive multi-column (4-5 desktop columns around minmax 170px) and internal scroll
  assert.match(css, /\.adminDriversGrid\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(170px,\s*1fr\)\)[^}]*overflow-y:\s*auto/s);
  // Floating action menu avoids overflow clipping
  assert.match(css, /\.adminDriverActionMenu\{[^}]*position:\s*fixed/s);
  // #adminTeams preserves its own adminDriverList class untouched
  assert.match(html, /<div id="adminTeams" class="adminDriverList"/);
});

test('renderAdminDriversGrid renders compact cards without inline Edit/Delete buttons and supports Org/Category/Team/Search filters', () => {
  const db = makeSampleDb();
  const { ctx, elements } = createAdminDriversVm(db, { curOrg: 'ALL' });

  ctx.renderAdminDriversGrid();

  const initialHtml = elements.adminDrivers.innerHTML;
  // All 3 drivers rendered as compact cards
  assert.match(initialHtml, /data-driver-id="d1"[\s\S]*Adam Valerio[\s\S]*#707[\s\S]*JUANMAFIED/);
  assert.match(initialHtml, /data-driver-id="d2"[\s\S]*Carlos De Moya[\s\S]*#61[\s\S]*CDEM SCUDERIA/);
  assert.match(initialHtml, /data-driver-id="d3"[\s\S]*Cesar Rivera[\s\S]*#920[\s\S]*Sin equipo/);
  // Organizer & category badges present on card
  assert.match(initialHtml, /class="adminDriverOrgPill"[^>]*>MINIZRD</);
  assert.match(initialHtml, /class="adminDriverOrgPill"[^>]*>ADORC</);
  assert.match(initialHtml, /data-cat-id="GT3"/);
  // No permanently visible Edit / Delete buttons inside cards; 3-dot button present instead
  assert.match(initialHtml, /class="adminDriverMenuBtn"[^>]*>⋮</);
  assert.doesNotMatch(initialHtml, /Editar perfil|btn danger/);
  assert.match(elements.adminDriversSummary.textContent, /3 pilotos · Todos con # único/);
  assert.ok(elements.btnResetAdminDriverFilters.classList.contains('hidden'));

  // Filter by Organizer = org_adocar -> dynamically updates categories & teams and filters to d1 only
  elements.adminDriverOrgFilter.value = 'org_adocar';
  ctx.onAdminDriverOrgFilterChange();
  assert.match(elements.adminDriverCatFilter.innerHTML, /value="GT3"/);
  assert.doesNotMatch(elements.adminDriverCatFilter.innerHTML, /value="GTP"/);
  assert.match(elements.adminDriverTeamFilter.innerHTML, /value="t_jm"/);
  assert.doesNotMatch(elements.adminDriverTeamFilter.innerHTML, /value="t_cdem"/);
  assert.match(elements.adminDrivers.innerHTML, /data-driver-id="d1"/);
  assert.doesNotMatch(elements.adminDrivers.innerHTML, /data-driver-id="d2"/);
  assert.ok(!elements.btnResetAdminDriverFilters.classList.contains('hidden'));

  // Reset filters restores all drivers
  ctx.resetAdminDriverFilters();
  assert.equal(elements.adminDriverOrgFilter.value, 'ALL');
  assert.match(elements.adminDrivers.innerHTML, /data-driver-id="d2"/);
  assert.match(elements.adminDrivers.innerHTML, /data-driver-id="d3"/);

  // Filter by NO_TEAM matches only d3 in global scope
  elements.adminDriverTeamFilter.value = 'NO_TEAM';
  ctx.renderAdminDriversGrid();
  assert.doesNotMatch(elements.adminDrivers.innerHTML, /data-driver-id="d1"/);
  assert.doesNotMatch(elements.adminDrivers.innerHTML, /data-driver-id="d2"/);
  assert.match(elements.adminDrivers.innerHTML, /data-driver-id="d3"/);

  // Clear team filter & filter by category GTP + search #61
  elements.adminDriverTeamFilter.value = 'ALL';
  elements.adminDriverCatFilter.value = 'GTP';
  elements.adminDriverSearch.value = '#61';
  ctx.renderAdminDriversGrid();
  assert.match(elements.adminDrivers.innerHTML, /data-driver-id="d2"/);
  assert.doesNotMatch(elements.adminDrivers.innerHTML, /data-driver-id="d3"/);
  assert.equal(elements.adminDriversSummary.textContent.startsWith('1 de 3 pilotos'), true);
});

test('Floating 3-dot/card menu toggles open/close, dispatches Edit/Profile/Delete, and hides Delete for non-global admin', () => {
  const db = makeSampleDb();

  // Global admin sees Edit, Ver perfil, and Eliminar piloto
  const globalVm = createAdminDriversVm(db, { curOrg: 'ALL', adminEmail: 'global@racecore.gg' });
  globalVm.ctx.renderAdminDriversGrid();
  globalVm.ctx.openAdminDriverCardMenu({ stopPropagation() {} }, 'd2');

  const menuEl = globalVm.elements.adminDriverActionMenu;
  assert.ok(menuEl, 'Expected #adminDriverActionMenu created on body');
  assert.ok(!menuEl.classList.contains('hidden'));
  assert.match(menuEl.innerHTML, /Carlos De Moya/);
  assert.match(menuEl.innerHTML, /✏️ Editar perfil/);
  assert.match(menuEl.innerHTML, /👤 Ver perfil/);
  assert.match(menuEl.innerHTML, /🗑️ Eliminar piloto/);

  // Dispatch actions
  globalVm.ctx.handleAdminDriverMenuAction('edit', 'd2');
  assert.deepEqual(globalVm.calls.edit, ['d2']);
  assert.ok(menuEl.classList.contains('hidden'));

  globalVm.ctx.openAdminDriverCardMenu({ stopPropagation() {} }, 'd2');
  globalVm.ctx.handleAdminDriverMenuAction('delete', 'd2');
  assert.deepEqual(globalVm.calls.delete, ['d2']);

  // Single-org admin does not get Delete option
  const orgVm = createAdminDriversVm(db, {
    curOrg: 'ALL',
    adminEmail: 'adocar@racecore.gg',
    access: { isAuthenticated: true, isGlobalAdmin: false, orgIds: ['org_adocar'] }
  });
  orgVm.ctx.renderAdminDriversGrid();
  assert.equal(orgVm.elements.adminDriverOrgFilter.value, 'org_adocar');
  orgVm.ctx.openAdminDriverCardMenu({ stopPropagation() {} }, 'd1');
  const orgMenu = orgVm.elements.adminDriverActionMenu;
  assert.match(orgMenu.innerHTML, /✏️ Editar perfil/);
  assert.doesNotMatch(orgMenu.innerHTML, /Eliminar piloto/);
});
