(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RaceCoreOrganizations = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  const DEFAULT_ORG_ID = 'org_minizrd';
  const ALL_ORGS_ID = 'ALL';

  // Only real existing discipline by default (Mini-Z for MiniZRD).
  // Any additional discipline (Karting, Simracing, Circuito, Rally, etc.) is ONLY added when created by Admin.
  const DEFAULT_DISCIPLINES = [
    { id: 'miniz', name: 'Mini-Z', acronym: 'MINI-Z', icon: '⚡', color: '#0EA5E9', difficultyWeight: 85, builtin: true }
  ];

  const LEGACY_AUTOSEEDED_DISCIPLINE_IDS = new Set([
    'circuit', 'karting', 'simracing', 'rc', 'rally', 'drift', 'drag', 'endurance'
  ]);

  const DEFAULT_MINIZRD_ORG = {
    id: DEFAULT_ORG_ID,
    name: 'MiniZRD',
    acronym: 'MINIZRD',
    logo: 'logo.png',
    country: 'República Dominicana',
    description: 'Liga oficial de automovilismo Mini-Z de República Dominicana. Primera organización oficial integrada en RACECORE.',
    disciplines: ['miniz'],
    defaultDiscipline: 'miniz',
    admins: [],
    defaultClasses: [
      { id: 'GTS', name: 'GTS', acronym: 'GTS', color: '#f59e0b', order: 0 },
      { id: 'MASTER', name: 'MASTER', acronym: 'MASTER', color: '#a855f7', order: 1 },
      { id: 'PRO_AM', name: 'PRO/AM', acronym: 'PRO/AM', color: '#2563eb', order: 2 }
    ],
    difficultyMultiplier: 1.0,
    builtin: true,
    archived: false
  };

  function slugId(prefix, text) {
    const clean = String(text || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    return `${prefix}_${clean || Date.now()}`;
  }

  function ensureDisciplinesCatalog(db) {
    if (!db || typeof db !== 'object') return DEFAULT_DISCIPLINES.map(d => ({ ...d }));
    const existing = Array.isArray(db.disciplines) ? db.disciplines : [];
    const usedIds = new Set();
    (db.seasons || []).forEach(s => { if (s?.disciplineId) usedIds.add(String(s.disciplineId)); });
    (db.tracks || []).forEach(t => { if (t?.disciplineId) usedIds.add(String(t.disciplineId)); });
    (db.organizations || []).forEach(o => {
      if (o?.defaultDiscipline) usedIds.add(String(o.defaultDiscipline));
      if (Array.isArray(o?.disciplines)) o.disciplines.forEach(id => { if (id) usedIds.add(String(id)); });
    });

    const byId = new Map();
    DEFAULT_DISCIPLINES.forEach(def => byId.set(def.id, { ...def }));
    existing.forEach(item => {
      if (!item || typeof item !== 'object' || !item.id) return;
      const id = String(item.id).trim();
      // Drop previously auto-seeded placeholder disciplines unless admin created them (custom:true) or they are actively used
      if (LEGACY_AUTOSEEDED_DISCIPLINE_IDS.has(id) && item.builtin && !item.custom && !usedIds.has(id)) {
        return;
      }
      const base = byId.get(id) || {};
      byId.set(id, {
        ...base,
        ...item,
        id,
        name: String(item.name || base.name || id).trim(),
        acronym: String(item.acronym || base.acronym || item.name || id).trim().toUpperCase().slice(0, 16),
        icon: String(item.icon || base.icon || '🏁'),
        color: String(item.color || base.color || '#164FDB'),
        difficultyWeight: Math.max(10, Math.min(100, Number(item.difficultyWeight ?? base.difficultyWeight ?? 80) || 80)),
        builtin: Boolean(base.builtin)
      });
    });
    db.disciplines = Array.from(byId.values());
    return db.disciplines;
  }

  function ensureOrganizationsMigration(db) {
    if (!db || typeof db !== 'object') return { organizations: [DEFAULT_MINIZRD_ORG], disciplines: DEFAULT_DISCIPLINES };
    ensureDisciplinesCatalog(db);

    const existingOrgs = Array.isArray(db.organizations) ? db.organizations : [];
    const orgMap = new Map();

    // Always guarantee MiniZRD is preserved as official base organization (with logo.png)
    const savedBase = existingOrgs.find(o => o && o.id === DEFAULT_ORG_ID);
    const restoredName = (!savedBase?.name || savedBase.name === 'RACE GLOBAL') ? DEFAULT_MINIZRD_ORG.name : savedBase.name;
    const restoredAcronym = (!savedBase?.acronym || savedBase.acronym === 'RACE GLOBAL') ? DEFAULT_MINIZRD_ORG.acronym : savedBase.acronym;
    const restoredLogo = (!savedBase?.logo || savedBase.logo === 'racecore-logo.png') ? DEFAULT_MINIZRD_ORG.logo : savedBase.logo;
    orgMap.set(DEFAULT_ORG_ID, {
      ...DEFAULT_MINIZRD_ORG,
      ...(savedBase || {}),
      id: DEFAULT_ORG_ID,
      name: restoredName,
      acronym: restoredAcronym,
      logo: restoredLogo,
      disciplines: Array.isArray(savedBase?.disciplines) && savedBase.disciplines.length
        ? [...new Set(savedBase.disciplines)]
        : ['miniz'],
      defaultClasses: Array.isArray(savedBase?.defaultClasses) && savedBase.defaultClasses.length >= 2
        ? savedBase.defaultClasses
        : DEFAULT_MINIZRD_ORG.defaultClasses.map(c => ({ ...c })),
      builtin: true
    });

    existingOrgs.forEach(o => {
      if (!o || typeof o !== 'object' || !o.id || o.id === DEFAULT_ORG_ID) return;
      orgMap.set(o.id, {
        id: String(o.id).trim(),
        name: String(o.name || o.id).trim(),
        acronym: String(o.acronym || o.name || o.id).trim().toUpperCase().slice(0, 16),
        logo: String(o.logo || ''),
        country: String(o.country || '').trim(),
        description: String(o.description || '').trim(),
        disciplines: Array.isArray(o.disciplines) && o.disciplines.length ? [...new Set(o.disciplines)] : ['circuit'],
        defaultDiscipline: String(o.defaultDiscipline || (Array.isArray(o.disciplines) && o.disciplines[0]) || 'circuit'),
        admins: Array.isArray(o.admins) ? o.admins.filter(Boolean) : [],
        defaultClasses: Array.isArray(o.defaultClasses) && o.defaultClasses.length >= 2
          ? o.defaultClasses
          : [
              { id: 'PRO', name: 'PRO', acronym: 'PRO', color: '#E60012', order: 0 },
              { id: 'AM', name: 'AM', acronym: 'AM', color: '#164FDB', order: 1 }
            ],
        difficultyMultiplier: Number(o.difficultyMultiplier) > 0 ? Number(o.difficultyMultiplier) : 1.0,
        builtin: false,
        archived: Boolean(o.archived)
      });
    });

    db.organizations = Array.from(orgMap.values());
    if (!db.activeOrganization || (db.activeOrganization !== ALL_ORGS_ID && !orgMap.has(db.activeOrganization))) {
      db.activeOrganization = DEFAULT_ORG_ID;
    }

    // Non-destructive tagging of existing MiniZRD entities (preserves every field and historical record)
    (db.seasons || []).forEach(s => {
      if (!s || typeof s !== 'object') return;
      if (!s.organizationId) s.organizationId = DEFAULT_ORG_ID;
      if (!s.disciplineId) s.disciplineId = s.organizationId === DEFAULT_ORG_ID ? 'miniz' : (orgMap.get(s.organizationId)?.defaultDiscipline || 'circuit');
      if (!s.raceFormat) s.raceFormat = 'sprint';
      if (s.dropWorstRounds === undefined) s.dropWorstRounds = 0;
      if (!s.tieBreaker) s.tieBreaker = 'wins_podiums_best';
    });

    (db.tracks || []).forEach(t => {
      if (!t || typeof t !== 'object') return;
      if (!t.organizationId) t.organizationId = DEFAULT_ORG_ID;
      if (!t.disciplineId) t.disciplineId = t.organizationId === DEFAULT_ORG_ID ? 'miniz' : 'circuit';
    });

    (db.teams || []).forEach(t => {
      if (!t || typeof t !== 'object') return;
      if (!t.organizationId) t.organizationId = DEFAULT_ORG_ID;
    });

    (db.categories || []).forEach(c => {
      if (!c || typeof c !== 'object') return;
      if (!c.organizationId) c.organizationId = DEFAULT_ORG_ID;
    });

    (db.newsHistory || []).forEach(n => {
      if (!n || typeof n !== 'object') return;
      if (!n.organizationId) n.organizationId = DEFAULT_ORG_ID;
    });

    // Global drivers: preserve shared driver identity across organizations while ensuring MiniZRD affiliation
    (db.drivers || []).forEach(d => {
      if (!d || typeof d !== 'object') return;
      if (!Array.isArray(d.organizationIds) || !d.organizationIds.length) {
        d.organizationIds = [DEFAULT_ORG_ID];
      }
    });

    return { organizations: db.organizations, disciplines: db.disciplines };
  }

  function getOrganization(db, orgId) {
    const list = Array.isArray(db?.organizations) ? db.organizations : [DEFAULT_MINIZRD_ORG];
    if (!orgId || orgId === ALL_ORGS_ID) return null;
    return list.find(o => o.id === orgId) || list.find(o => o.id === DEFAULT_ORG_ID) || list[0] || null;
  }

  function getDiscipline(db, disciplineId) {
    const list = Array.isArray(db?.disciplines) ? db.disciplines : DEFAULT_DISCIPLINES;
    return list.find(d => d.id === disciplineId) || list.find(d => d.id === 'miniz') || list[0];
  }

  function getOrganizationCategories(db, orgId, includeArchived = false) {
    const all = Array.isArray(db?.categories) ? db.categories : [];
    const filtered = (!orgId || orgId === ALL_ORGS_ID)
      ? all
      : all.filter(c => (String(c?.organizationId || DEFAULT_ORG_ID).trim() || DEFAULT_ORG_ID) === orgId);
    return (includeArchived ? filtered : filtered.filter(c => !c?.archived))
      .slice()
      .sort((a, b) => (Number(a?.order) || 0) - (Number(b?.order) || 0));
  }

  function getOrganizationSeasons(db, orgId, includeArchived = true) {
    const all = Array.isArray(db?.seasons) ? db.seasons : [];
    const filtered = (!orgId || orgId === ALL_ORGS_ID)
      ? all
      : all.filter(s => (s.organizationId || DEFAULT_ORG_ID) === orgId);
    return includeArchived ? filtered : filtered.filter(s => !s.archived);
  }

  function getOrganizationRaces(db, orgId) {
    const allRaces = Array.isArray(db?.races) ? db.races : [];
    if (!orgId || orgId === ALL_ORGS_ID) return allRaces;
    const seasonIds = new Set(getOrganizationSeasons(db, orgId, true).map(s => s.id));
    return allRaces.filter(r => seasonIds.has(r.seasonId));
  }

  function getOrganizationTracks(db, orgId) {
    const all = Array.isArray(db?.tracks) ? db.tracks : [];
    if (!orgId || orgId === ALL_ORGS_ID) return all;
    return all.filter(t => (t.organizationId || DEFAULT_ORG_ID) === orgId);
  }

  function getOrganizationTeams(db, orgId) {
    const all = Array.isArray(db?.teams) ? db.teams : [];
    if (!orgId || orgId === ALL_ORGS_ID) return all;
    const orgSeasons = getOrganizationSeasons(db, orgId, true);
    const activeTeamIds = new Set();
    orgSeasons.forEach(s => {
      if (s.driverTeams && typeof s.driverTeams === 'object') {
        Object.values(s.driverTeams).forEach(tid => { if (tid) activeTeamIds.add(tid); });
      }
    });
    return all.filter(t => (t.organizationId || DEFAULT_ORG_ID) === orgId || activeTeamIds.has(t.id));
  }

  function getOrganizationDrivers(db, orgId) {
    const all = Array.isArray(db?.drivers) ? db.drivers : [];
    if (!orgId || orgId === ALL_ORGS_ID) return all;
    const orgSeasons = getOrganizationSeasons(db, orgId, true);
    const participantIds = new Set();
    orgSeasons.forEach(s => {
      (s.driverIds || []).forEach(did => participantIds.add(did));
    });
    getOrganizationRaces(db, orgId).forEach(r => {
      (r.results || r.grid || []).forEach(x => {
        const did = typeof x === 'string' ? x : x?.driverId;
        if (did) participantIds.add(did);
      });
    });
    return all.filter(d => {
      const orgIds = Array.isArray(d.organizationIds) && d.organizationIds.length ? d.organizationIds : [DEFAULT_ORG_ID];
      return orgIds.includes(orgId) || participantIds.has(d.id);
    });
  }

  function getDriverOrganizations(db, driverId) {
    const driverObj = (db?.drivers || []).find(d => d.id === driverId);
    const orgIds = new Set();
    if (driverObj && Array.isArray(driverObj.organizationIds)) {
      driverObj.organizationIds.forEach(id => { if (id) orgIds.add(id); });
    }
    (db?.seasons || []).forEach(s => {
      if (Array.isArray(s.driverIds) && s.driverIds.includes(driverId)) {
        orgIds.add(s.organizationId || DEFAULT_ORG_ID);
      }
    });
    (db?.races || []).forEach(r => {
      const has = (r.results || r.grid || []).some(x => (typeof x === 'string' ? x : x?.driverId) === driverId);
      if (has) {
        const s = (db?.seasons || []).find(ss => ss.id === r.seasonId);
        if (s) orgIds.add(s.organizationId || DEFAULT_ORG_ID);
      }
    });
    if (!orgIds.size) orgIds.add(DEFAULT_ORG_ID);
    return Array.from(orgIds).map(id => getOrganization(db, id)).filter(Boolean);
  }

  function getDriverDisciplines(db, driverId) {
    const discIds = new Set();
    (db?.seasons || []).forEach(s => {
      const inSeason = Array.isArray(s.driverIds) && s.driverIds.includes(driverId);
      if (inSeason) discIds.add(s.disciplineId || 'miniz');
    });
    (db?.races || []).forEach(r => {
      const has = (r.results || r.grid || []).some(x => (typeof x === 'string' ? x : x?.driverId) === driverId);
      if (has) {
        const s = (db?.seasons || []).find(ss => ss.id === r.seasonId);
        if (s) discIds.add(s.disciplineId || 'miniz');
      }
    });
    if (!discIds.size) discIds.add('miniz');
    return Array.from(discIds).map(id => getDiscipline(db, id)).filter(Boolean);
  }

  function applyDropWorstScores(racePointsList, dropCount) {
    const drop = Math.max(0, Number(dropCount || 0) || 0);
    const list = Array.isArray(racePointsList) ? racePointsList.map(n => Number(n) || 0) : [];
    if (!drop || list.length <= drop) {
      return {
        total: list.reduce((a, b) => a + b, 0),
        dropped: 0,
        droppedValues: []
      };
    }
    const sorted = [...list].sort((a, b) => a - b);
    const droppedValues = sorted.slice(0, drop);
    const kept = sorted.slice(drop);
    return {
      total: kept.reduce((a, b) => a + b, 0),
      dropped: droppedValues.reduce((a, b) => a + b, 0),
      droppedValues
    };
  }

  function validateOrganizationInput(db, input, editingId = null) {
    const name = String(input?.name || '').trim();
    const acronym = String(input?.acronym || name.slice(0, 10)).trim().toUpperCase().slice(0, 16);
    const country = String(input?.country || '').trim();
    const description = String(input?.description || '').trim();
    const logo = String(input?.logo || '').trim();
    const disciplines = Array.isArray(input?.disciplines) && input.disciplines.length
      ? [...new Set(input.disciplines.map(String).filter(Boolean))]
      : ['miniz'];
    const admins = Array.isArray(input?.admins)
      ? input.admins.map(a => String(a).trim()).filter(Boolean)
      : String(input?.admins || '').split(',').map(a => a.trim()).filter(Boolean);

    if (!name || name.length < 2) {
      return { ok: false, error: 'Escribe el nombre oficial de la organización (mínimo 2 caracteres).' };
    }
    if (!acronym) {
      return { ok: false, error: 'Escribe las siglas identificativas de la organización.' };
    }
    const existing = (db?.organizations || []).find(o =>
      o.id !== editingId && (o.name.toLowerCase() === name.toLowerCase() || o.acronym.toUpperCase() === acronym)
    );
    if (existing) {
      return { ok: false, error: `Ya existe una organización registrada con ese nombre o siglas (${existing.name}).` };
    }

    const id = editingId || slugId('org', acronym || name);
    const defaultClasses = Array.isArray(input?.defaultClasses) && input.defaultClasses.length >= 2
      ? input.defaultClasses
      : [
          { id: 'PRO', name: 'PRO', acronym: 'PRO', color: '#E60012', order: 0 },
          { id: 'MASTER', name: 'MASTER', acronym: 'MASTER', color: '#a855f7', order: 1 },
          { id: 'AM', name: 'AM', acronym: 'AM', color: '#164FDB', order: 2 }
        ];

    return {
      ok: true,
      data: {
        id,
        name,
        acronym,
        logo,
        country,
        description,
        disciplines,
        defaultDiscipline: disciplines[0],
        admins,
        defaultClasses,
        difficultyMultiplier: Math.max(0.5, Math.min(1.5, Number(input?.difficultyMultiplier || 1.0) || 1.0)),
        builtin: editingId === DEFAULT_ORG_ID,
        archived: Boolean(input?.archived)
      }
    };
  }

  function validateDisciplineInput(db, input) {
    const name = String(input?.name || '').trim();
    const acronym = String(input?.acronym || name.slice(0, 12)).trim().toUpperCase().slice(0, 16);
    const icon = String(input?.icon || '🏁').trim() || '🏁';
    const color = /^#[0-9a-fA-F]{6}$/.test(String(input?.color || '').trim()) ? String(input.color).trim() : '#E60012';
    const difficultyWeight = Math.max(10, Math.min(100, Number(input?.difficultyWeight || 80) || 80));
    if (!name || name.length < 2) {
      return { ok: false, error: 'Escribe el nombre de la disciplina deportiva.' };
    }
    const dup = (db?.disciplines || []).find(d => d.name.toLowerCase() === name.toLowerCase());
    if (dup) return { ok: false, error: `La disciplina "${name}" ya existe.` };
    return {
      ok: true,
      data: {
        id: slugId('disc', acronym || name),
        name,
        acronym,
        icon,
        color,
        difficultyWeight,
        builtin: false,
        custom: true
      }
    };
  }

  return {
    DEFAULT_ORG_ID,
    ALL_ORGS_ID,
    DEFAULT_DISCIPLINES,
    DEFAULT_MINIZRD_ORG,
    ensureDisciplinesCatalog,
    ensureOrganizationsMigration,
    getOrganization,
    getDiscipline,
    getOrganizationCategories,
    getOrganizationSeasons,
    getOrganizationRaces,
    getOrganizationTracks,
    getOrganizationTeams,
    getOrganizationDrivers,
    getDriverOrganizations,
    getDriverDisciplines,
    applyDropWorstScores,
    validateOrganizationInput,
    validateDisciplineInput
  };
});
