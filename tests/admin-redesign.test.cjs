const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'script.js'), 'utf8');
const forecastEngineSrc = fs.readFileSync(path.join(root, 'forecast-engine.js'), 'utf8');
const analysis = fs.readFileSync(path.join(root, 'analysis.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const FirebaseSync = require(path.join(root, 'firebase-sync.js'));

test('1. Todos los módulos JS nuevos y modificados parsean sin errores sintácticos', () => {
  assert.doesNotThrow(() => new vm.Script(forecastEngineSrc, { filename: 'forecast-engine.js' }));
  assert.doesNotThrow(() => new vm.Script(script, { filename: 'script.js' }));
  assert.doesNotThrow(() => new vm.Script(analysis, { filename: 'analysis.js' }));
});

test('2. Panel Admin está organizado exactamente en las 6 secciones requeridas', () => {
  const expectedSections = [
    ['overview', 'Resumen general', 'adminPanelOverview'],
    ['championships', 'Campeonatos', 'adminPanelChampionships'],
    ['sport', 'Gestión deportiva', 'adminPanelSport'],
    ['organizers', 'Organizadores', 'adminPanelOrganizers'],
    ['content', 'Contenido', 'adminPanelContent'],
    ['settings', 'Configuración', 'adminPanelSettings']
  ];

  for (const [key, label, panelId] of expectedSections) {
    assert.match(html, new RegExp(`data-admin-section="${key}"[\\s\\S]*?${label}`));
    assert.match(html, new RegExp(`id="${panelId}"[^>]*data-admin-panel="${key}"`));
  }

  // Verify subtabs inside Campeonatos, Gestión deportiva y Contenido
  for (const sub of ['list', 'calendar', 'scoring']) {
    assert.match(html, new RegExp(`data-champ-tab="${sub}"`));
  }
  assert.doesNotMatch(html, /id="adminChampTabActive"|data-champ-tab="active"|Configuración del campeonato activo/);
  for (const id of ['mSChampType', 'mSDiscipline', 'mSRaceFormat', 'mSDropWorst', 'mSTieBreaker']) {
    assert.match(script, new RegExp(id));
  }
  for (const sub of ['results', 'drivers', 'teams', 'categories', 'tracks']) {
    assert.match(html, new RegExp(`data-sport-tab="${sub}"`));
  }
  for (const sub of ['forecasts', 'news', 'stats']) {
    assert.match(html, new RegExp(`data-content-tab="${sub}"`));
  }
});

test('3. Formularios simplificados usan drawers compactos, acordeones avanzados, buscadores y autocompletado', () => {
  for (const drawerId of [
    'drawerNewSeason',
    'drawerNewDriver',
    'drawerNewTeam',
    'drawerNewCategory',
    'drawerNewTrack',
    'drawerNewOrg',
    'drawerNewNews'
  ]) {
    assert.match(html, new RegExp(`id="${drawerId}"[^>]*class="adminCreateDrawer hidden"`));
  }

  const advCount = (html.match(/class="adminAdvancedDetails"/g) || []).length;
  assert.ok(advCount >= 8, `Esperaba al menos 8 bloques desplegables avanzados, encontré ${advCount}`);

  for (const searchId of [
    'adminSeasonSearch',
    'adminDriverSearch',
    'adminDriverOrgFilter',
    'adminDriverCatFilter',
    'adminDriverTeamFilter',
    'adminTeamSearch',
    'adminCatSearch',
    'adminTrackSearch',
    'adminOrgSearch',
    'adminNewsSearch',
    'adminNewsSourceFilter'
  ]) {
    assert.match(html, new RegExp(`id="${searchId}"`));
  }

  assert.match(html, /autoSuggestCategoryAcronym\(\)/);
  assert.match(html, /autoSuggestOrgAcronym\(\)/);
  assert.match(html, /loadRaceGridFromScheduleOrSeason\(\)/);
  assert.match(script, /function autoSuggestCategoryAcronym\(/);
  assert.match(script, /function loadRaceGridFromScheduleOrSeason\(/);
  assert.match(script, /function jumpToRecordRaceFromSchedule\(/);
});

test('4. Admin no permite introducir pronósticos manuales; solo consulta, audita y solicita recálculo', () => {
  const forecastPanelHtml = html.slice(
    html.indexOf('id="adminContentTabForecasts"'),
    html.indexOf('id="adminContentTabNews"')
  );
  assert.match(forecastPanelHtml, /id="adminForecastsSection"/);
  assert.match(forecastPanelHtml, /recalculateAdminForecast\(\)/);
  assert.match(forecastPanelHtml, /sin edición manual/i);
  assert.doesNotMatch(forecastPanelHtml, /<textarea|type="number"|<input[^>]*placeholder="[^"]*ganador/i);

  assert.match(script, /function renderAdminForecasts\(/);
  assert.match(script, /function recalculateAdminForecast\(/);
  assert.match(script, /Auditoría y verificación de datos utilizados \(Solo lectura\)/);
  assert.match(script, /function openScheduleParticipantsModal\(/);
  assert.match(script, /function openScheduleQualifyingModal\(/);
});

test('5. style.css conserva todas las llaves balanceadas y define estilos del Admin Shell y Pronósticos', () => {
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    assert.ok(depth >= 0, 'Llave de cierre inesperada en style.css');
  }
  assert.equal(depth, 0, 'Llaves desbalanceadas en style.css');

  for (const cls of [
    '.adminShell',
    '.adminSidebar',
    '.adminNavBtn',
    '.adminSubtabs',
    '.adminCreateDrawer',
    '.adminAdvancedDetails',
    '.adminKpiGrid',
    '.adminDriversPanelBox',
    '.adminDriversGrid',
    '.adminDriverCard',
    '.adminDriverMenuBtn',
    '.adminDriverActionMenu',
    '.forecastConfBadge',
    '.forecastLowConfBanner',
    '.forecastTopGrid',
    '.forecastOrderTable',
    '.forecastAuditPanel'
  ]) {
    assert.ok(css.includes(cls), `Se esperaba la clase CSS ${cls}`);
  }
});

test('6. FirebaseSync genera parches incrementales seguros para participantes confirmados, clasificación y permisos', () => {
  const remote = {
    updatedAt: 1000,
    site: 'RACECORE',
    seasons: [
      {
        id: 's1',
        name: 'Copa GTS',
        schedule: [
          { round: 1, date: '2026-12-25', trackId: 'tr1', category: 'GT', name: 'Ronda 1' }
        ]
      }
    ],
    races: []
  };
  const snapshot = {
    updatedAt: 2000,
    site: 'RACECORE',
    globalAdmins: ['director@racecore.gg'],
    seasons: [
      {
        id: 's1',
        name: 'Copa GTS',
        schedule: [
          {
            round: 1,
            date: '2026-12-25',
            trackId: 'tr1',
            category: 'GT',
            name: 'Ronda 1',
            confirmedDriverIds: ['d1', 'd2'],
            qualifying: [
              { driverId: 'd2', position: 1, time: '5.980', classId: null },
              { driverId: 'd1', position: 2, time: '6.012', classId: null }
            ],
            qualifyingUpdatedAt: 2000
          }
        ]
      }
    ],
    races: []
  };

  assert.deepEqual(FirebaseSync.missingProtectedEntities(remote, snapshot), []);
  const patch = FirebaseSync.buildUpdatePatch(remote, snapshot);
  assert.deepEqual(patch['seasons/0/schedule/0/confirmedDriverIds'], ['d1', 'd2']);
  assert.equal(patch['seasons/0/schedule/0/qualifying'][0].driverId, 'd2');
  assert.deepEqual(patch.globalAdmins, ['director@racecore.gg']);
});
