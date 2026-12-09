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
    const restoredName = (!savedBase?.name || savedBase.name === 'RACE GLOBAL' || savedBase.name === 'RACECORE GLOBAL') ? DEFAULT_MINIZRD_ORG.name : savedBase.name;
    const restoredAcronym = (!savedBase?.acronym || savedBase.acronym === 'RACE GLOBAL' || savedBase.acronym === 'RACECORE GLOBAL') ? DEFAULT_MINIZRD_ORG.acronym : savedBase.acronym;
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

    const discIds = new Set((db.disciplines || []).map(d => d && d.id).filter(Boolean));
    existingOrgs.forEach(o => {
      if (!o || typeof o !== 'object' || !o.id || o.id === DEFAULT_ORG_ID) return;
      const oid = String(o.id).trim();
      const rawDiscs = Array.isArray(o.disciplines) ? [...new Set(o.disciplines.map(String).filter(Boolean))] : [];
      const validRawDiscs = rawDiscs.filter(id => !(id === 'circuit' && !discIds.has('circuit')));
      let orgDiscs = validRawDiscs;
      let orgDefDisc = String(o.defaultDiscipline || '').trim();
      if (!orgDiscs.length) {
        const resolved = resolveOrganizationDisciplines(db, {
          orgName: String(o.name || oid).trim(),
          orgAcronym: String(o.acronym || o.name || oid).trim().toUpperCase().slice(0, 16),
          selectedDisciplines: [],
          editingId: oid
        });
        orgDiscs = resolved.disciplines;
        orgDefDisc = resolved.defaultDiscipline;
        if (resolved.createdDiscipline) {
          if (!Array.isArray(db.disciplines)) db.disciplines = [];
          db.disciplines.push(resolved.createdDiscipline);
          discIds.add(resolved.createdDiscipline.id);
        }
      } else if (!orgDefDisc || (orgDefDisc === 'circuit' && !discIds.has('circuit'))) {
        orgDefDisc = orgDiscs[0];
      }
      orgMap.set(oid, {
        id: oid,
        name: String(o.name || oid).trim(),
        acronym: String(o.acronym || o.name || oid).trim().toUpperCase().slice(0, 16),
        logo: String(o.logo || ''),
        country: String(o.country || '').trim(),
        description: String(o.description || '').trim(),
        disciplines: orgDiscs,
        defaultDiscipline: orgDefDisc || orgDiscs[0],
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
      db.activeOrganization = ALL_ORGS_ID;
    }

    // Non-destructive tagging of existing MiniZRD entities (preserves every field and historical record)
    (db.seasons || []).forEach(s => {
      if (!s || typeof s !== 'object') return;
      if (!s.organizationId) s.organizationId = DEFAULT_ORG_ID;
      if (!s.disciplineId) s.disciplineId = s.organizationId === DEFAULT_ORG_ID ? 'miniz' : (orgMap.get(s.organizationId)?.defaultDiscipline || 'miniz');
      if (!s.raceFormat) s.raceFormat = 'sprint';
      if (s.dropWorstRounds === undefined) s.dropWorstRounds = 0;
      if (!s.tieBreaker) s.tieBreaker = 'wins_podiums_best';
    });

    (db.tracks || []).forEach(t => {
      if (!t || typeof t !== 'object') return;
      if (!t.organizationId) t.organizationId = DEFAULT_ORG_ID;
      if (!t.disciplineId) t.disciplineId = t.organizationId === DEFAULT_ORG_ID ? 'miniz' : (orgMap.get(t.organizationId)?.defaultDiscipline || 'miniz');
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
      const hasOrgProfile = Boolean(d.orgProfiles && typeof d.orgProfiles === 'object' && d.orgProfiles[orgId]);
      return orgIds.includes(orgId) || hasOrgProfile || participantIds.has(d.id);
    });
  }

  function getDriverOrganizations(db, driverId) {
    const driverObj = (db?.drivers || []).find(d => d.id === driverId);
    const orgIds = new Set();
    if (driverObj && Array.isArray(driverObj.organizationIds)) {
      driverObj.organizationIds.forEach(id => { if (id && id !== ALL_ORGS_ID) orgIds.add(id); });
    }
    if (driverObj && driverObj.orgProfiles && typeof driverObj.orgProfiles === 'object') {
      Object.keys(driverObj.orgProfiles).forEach(id => {
        if (id && id !== ALL_ORGS_ID && driverObj.orgProfiles[id]) orgIds.add(id);
      });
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

  function resolveCatOrgIdForDriver(db, catId, getCatOrgId) {
    const raw = String(catId || '').trim();
    if (!raw) return null;
    if (typeof getCatOrgId === 'function') {
      const resolved = getCatOrgId(db, raw);
      if (resolved && resolved !== ALL_ORGS_ID) return resolved;
    }
    const upper = raw.toUpperCase();
    const catMatch = (Array.isArray(db?.categories) ? db.categories : []).find(c => {
      if (!c) return false;
      const cid = String(c.id || '').trim().toUpperCase();
      const calias = String(c.legacyCode || '').trim().toUpperCase();
      return cid === upper || (calias && calias === upper);
    });
    if (catMatch && catMatch.organizationId && catMatch.organizationId !== ALL_ORGS_ID) {
      return catMatch.organizationId;
    }
    const orgByClass = (Array.isArray(db?.organizations) ? db.organizations : []).find(o =>
      o && Array.isArray(o.defaultClasses) && o.defaultClasses.some(dc => String(dc?.id || dc || '').trim().toUpperCase() === upper)
    );
    if (orgByClass && orgByClass.id) return orgByClass.id;
    return null;
  }

  function cleanUniqueCatList(list) {
    const out = [];
    const seen = new Set();
    (Array.isArray(list) ? list : []).forEach(c => {
      const val = String(c || '').trim();
      if (!val || seen.has(val)) return;
      seen.add(val);
      out.push(val);
    });
    return out;
  }

  function normalizeDriverOrgProfiles(db, driverObj, getCatOrgId) {
    if (!driverObj || typeof driverObj !== 'object') return {};
    const existingRaw = driverObj.orgProfiles && typeof driverObj.orgProfiles === 'object' ? driverObj.orgProfiles : {};
    const profiles = {};
    const teams = Array.isArray(db?.teams) ? db.teams : [];

    Object.entries(existingRaw).forEach(([orgId, entry]) => {
      if (!orgId || orgId === ALL_ORGS_ID || !entry || typeof entry !== 'object') return;
      let cats = cleanUniqueCatList(entry.categories);
      const primary = String(entry.category || '').trim();
      if (primary && !cats.includes(primary)) cats.unshift(primary);
      const finalPrimary = primary || cats[0] || '';
      let tid = String(entry.teamId || '').trim();
      let tname = String(entry.team || '').trim();
      if (tid) {
        const tObj = teams.find(t => t && t.id === tid);
        if (tObj) {
          const tOrg = tObj.organizationId || DEFAULT_ORG_ID;
          if (tOrg === orgId) {
            tname = tObj.name || tname;
          } else {
            tid = '';
            tname = '';
          }
        }
      }
      profiles[orgId] = {
        category: finalPrimary,
        categories: cats,
        teamId: tid,
        team: tid ? tname : ''
      };
    });

    const explicitOrgIds = cleanUniqueCatList(driverObj.organizationIds).filter(id => id !== ALL_ORGS_ID);
    const inferredOrgIds = new Set(explicitOrgIds);
    Object.keys(profiles).forEach(oid => inferredOrgIds.add(oid));
    if (!inferredOrgIds.size) {
      const legacyCats = cleanUniqueCatList([driverObj.category, ...(Array.isArray(driverObj.categories) ? driverObj.categories : [])]);
      legacyCats.forEach(c => {
        const oid = resolveCatOrgIdForDriver(db, c, getCatOrgId);
        if (oid) inferredOrgIds.add(oid);
      });
    }
    if (!inferredOrgIds.size) inferredOrgIds.add(DEFAULT_ORG_ID);

    const legacyCatsAll = cleanUniqueCatList([driverObj.category, ...(Array.isArray(driverObj.categories) ? driverObj.categories : [])]);
    const orgList = Array.from(inferredOrgIds);

    orgList.forEach(oid => {
      if (Object.prototype.hasOwnProperty.call(existingRaw, oid)) return;
      const catsForOrg = legacyCatsAll.filter(c => {
        const resolved = resolveCatOrgIdForDriver(db, c, getCatOrgId);
        if (resolved) return resolved === oid;
        return orgList.length === 1;
      });
      let primary = '';
      if (driverObj.category && catsForOrg.includes(driverObj.category)) {
        primary = driverObj.category;
      } else {
        primary = catsForOrg[0] || '';
      }
      let tid = '';
      let tname = '';
      if (driverObj.teamId) {
        const tObj = teams.find(t => t && t.id === driverObj.teamId);
        const teamOrg = tObj ? (tObj.organizationId || DEFAULT_ORG_ID) : (orgList.length === 1 ? oid : null);
        if (teamOrg === oid) {
          tid = driverObj.teamId;
          tname = tObj?.name || String(driverObj.team || '').trim();
        }
      }
      profiles[oid] = {
        category: primary,
        categories: catsForOrg,
        teamId: tid,
        team: tid ? tname : ''
      };
    });

    driverObj.orgProfiles = profiles;
    const mergedOrgIds = cleanUniqueCatList([...explicitOrgIds, ...Object.keys(profiles)]);
    if (mergedOrgIds.length) driverObj.organizationIds = mergedOrgIds;
    return profiles;
  }

  function getDriverOrgProfile(db, driverOrId, orgId, getCatOrgId) {
    const drivers = Array.isArray(db?.drivers) ? db.drivers : [];
    const driverObj = typeof driverOrId === 'string'
      ? drivers.find(d => d && d.id === driverOrId)
      : driverOrId;
    if (!driverObj || typeof driverObj !== 'object') return null;

    let targetOrgId = String(orgId || '').trim();
    if (!targetOrgId || targetOrgId === ALL_ORGS_ID) {
      targetOrgId = (Array.isArray(driverObj.organizationIds) && driverObj.organizationIds.find(id => id && id !== ALL_ORGS_ID))
        || (driverObj.orgProfiles && Object.keys(driverObj.orgProfiles).find(id => id && id !== ALL_ORGS_ID))
        || DEFAULT_ORG_ID;
    }

    const existing = driverObj.orgProfiles && typeof driverObj.orgProfiles === 'object'
      ? driverObj.orgProfiles[targetOrgId]
      : null;
    const teams = Array.isArray(db?.teams) ? db.teams : [];

    if (existing && typeof existing === 'object') {
      let cats = cleanUniqueCatList(existing.categories);
      const primary = String(existing.category || '').trim();
      if (primary && !cats.includes(primary)) cats.unshift(primary);
      const finalPrimary = primary || cats[0] || '';
      const tid = String(existing.teamId || '').trim();
      const tObj = tid ? teams.find(t => t && t.id === tid) : null;
      return {
        organizationId: targetOrgId,
        category: finalPrimary,
        categories: cats,
        teamId: tid,
        team: tid ? (tObj?.name || String(existing.team || '').trim()) : ''
      };
    }

    const explicitOrgIds = cleanUniqueCatList(driverObj.organizationIds).filter(id => id !== ALL_ORGS_ID);
    const hasNoOrgProfilesYet = !driverObj.orgProfiles || !Object.keys(driverObj.orgProfiles).length;
    const belongsImplicitly = explicitOrgIds.length
      ? explicitOrgIds.includes(targetOrgId)
      : (hasNoOrgProfilesYet && targetOrgId === DEFAULT_ORG_ID);
    if (!belongsImplicitly) return null;

    const orgList = explicitOrgIds.length ? explicitOrgIds : [DEFAULT_ORG_ID];
    const legacyCatsAll = cleanUniqueCatList([driverObj.category, ...(Array.isArray(driverObj.categories) ? driverObj.categories : [])]);
    const catsForOrg = legacyCatsAll.filter(c => {
      const resolved = resolveCatOrgIdForDriver(db, c, getCatOrgId);
      if (resolved) return resolved === targetOrgId;
      return orgList.length === 1;
    });
    const finalPrimary = (driverObj.category && catsForOrg.includes(driverObj.category)) ? driverObj.category : (catsForOrg[0] || '');
    let tid = '';
    let tname = '';
    if (driverObj.teamId) {
      const tObj = teams.find(t => t && t.id === driverObj.teamId);
      const teamOrg = tObj ? (tObj.organizationId || DEFAULT_ORG_ID) : (orgList.length === 1 ? targetOrgId : null);
      if (teamOrg === targetOrgId) {
        tid = driverObj.teamId;
        tname = tObj?.name || String(driverObj.team || '').trim();
      }
    }
    return {
      organizationId: targetOrgId,
      category: finalPrimary,
      categories: catsForOrg,
      teamId: tid,
      team: tid ? tname : ''
    };
  }

  function syncTopLevelDriverFieldsFromOrgProfiles(driverObj) {
    const profiles = driverObj.orgProfiles || {};
    const orgOrder = cleanUniqueCatList([...(Array.isArray(driverObj.organizationIds) ? driverObj.organizationIds : []), ...Object.keys(profiles)])
      .filter(id => id && id !== ALL_ORGS_ID && Object.prototype.hasOwnProperty.call(profiles, id));
    const allCats = cleanUniqueCatList(
      orgOrder.flatMap(oid => profiles[oid]?.categories || [])
    );
    const primaryOrgId = orgOrder[0] || Object.keys(profiles)[0] || DEFAULT_ORG_ID;
    const primaryProfile = profiles[primaryOrgId];
    driverObj.organizationIds = orgOrder;
    driverObj.categories = allCats;
    driverObj.category = (primaryProfile && primaryProfile.category) || allCats[0] || '';

    const teamProfile = (primaryProfile && primaryProfile.teamId)
      ? primaryProfile
      : orgOrder.map(oid => profiles[oid]).find(p => p && p.teamId);
    driverObj.teamId = teamProfile ? String(teamProfile.teamId || '') : '';
    driverObj.team = teamProfile ? String(teamProfile.team || '') : '';
    return driverObj;
  }

  function setDriverOrgProfile(db, driverObj, orgId, data, getCatOrgId) {
    if (!driverObj || typeof driverObj !== 'object' || !orgId || orgId === ALL_ORGS_ID) return null;
    const targetOrgId = String(orgId).trim();
    normalizeDriverOrgProfiles(db, driverObj, getCatOrgId);

    if (data === null || data?.remove === true) {
      delete driverObj.orgProfiles[targetOrgId];
      driverObj.organizationIds = cleanUniqueCatList(driverObj.organizationIds).filter(id => id !== targetOrgId);
      syncTopLevelDriverFieldsFromOrgProfiles(driverObj);
      return null;
    }

    let cats = cleanUniqueCatList(data?.categories);
    const reqPrimary = String(data?.category || '').trim();
    if (reqPrimary && !cats.includes(reqPrimary)) cats.unshift(reqPrimary);
    const finalPrimary = reqPrimary || cats[0] || '';
    const tid = String(data?.teamId || '').trim();
    const teams = Array.isArray(db?.teams) ? db.teams : [];
    const tObj = tid ? teams.find(t => t && t.id === tid) : null;
    const tname = tid ? (tObj?.name || String(data?.team || '').trim()) : '';

    driverObj.orgProfiles[targetOrgId] = {
      category: finalPrimary,
      categories: cats,
      teamId: tid,
      team: tname
    };
    const nextOrgIds = cleanUniqueCatList([...(driverObj.organizationIds || []), targetOrgId]);
    driverObj.organizationIds = nextOrgIds;
    syncTopLevelDriverFieldsFromOrgProfiles(driverObj);
    return driverObj.orgProfiles[targetOrgId];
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

  function makeUniqueDisciplineId(db, acronym, name) {
    const base = slugId('disc', acronym || name);
    const existing = new Set((Array.isArray(db?.disciplines) ? db.disciplines : []).map(d => d && d.id).filter(Boolean));
    if (!existing.has(base)) return base;
    let i = 2;
    while (existing.has(`${base}_${i}`)) i++;
    return `${base}_${i}`;
  }

  function resolveOrganizationDisciplines(db, opts = {}) {
    const selected = Array.isArray(opts.selectedDisciplines)
      ? [...new Set(opts.selectedDisciplines.map(String).map(s => s.trim()).filter(Boolean))]
      : [];
    const newName = String(opts.newDisciplineName || '').trim();
    const icon = String(opts.newDisciplineIcon || '🏁').trim() || '🏁';
    const color = /^#[0-9a-fA-F]{6}$/.test(String(opts.newDisciplineColor || '').trim())
      ? String(opts.newDisciplineColor).trim()
      : '#E60012';
    const difficultyWeight = Math.max(10, Math.min(100, Number(opts.newDisciplineWeight || 80) || 80));
    const existingDiscs = Array.isArray(db?.disciplines) ? db.disciplines : [];

    if (newName) {
      if (newName.length < 2) {
        return { ok: false, error: 'Escribe el nombre de la disciplina deportiva (mínimo 2 caracteres).' };
      }
      const acronym = String(opts.newDisciplineAcronym || newName.slice(0, 12)).trim().toUpperCase().slice(0, 16);
      const match = existingDiscs.find(d =>
        d && (String(d.name || '').trim().toLowerCase() === newName.toLowerCase()
          || (acronym && String(d.acronym || '').trim().toUpperCase() === acronym))
      );
      if (match) {
        const list = [match.id, ...selected.filter(id => id !== match.id)];
        return { ok: true, disciplines: list, defaultDiscipline: match.id, createdDiscipline: null };
      }
      const created = {
        id: makeUniqueDisciplineId(db, acronym, newName),
        name: newName,
        acronym,
        icon,
        color,
        difficultyWeight,
        builtin: false,
        custom: true
      };
      const list = [created.id, ...selected.filter(id => id !== created.id)];
      return { ok: true, disciplines: list, defaultDiscipline: created.id, createdDiscipline: created };
    }

    if (selected.length) {
      return { ok: true, disciplines: selected, defaultDiscipline: selected[0], createdDiscipline: null };
    }

    if (opts.editingId === DEFAULT_ORG_ID) {
      return { ok: true, disciplines: ['miniz'], defaultDiscipline: 'miniz', createdDiscipline: null };
    }

    const fallbackName = String(opts.orgName || opts.orgAcronym || '').trim();
    if (!fallbackName) {
      return { ok: true, disciplines: ['miniz'], defaultDiscipline: 'miniz', createdDiscipline: null };
    }
    const fallbackAcronym = String(opts.orgAcronym || fallbackName.slice(0, 12)).trim().toUpperCase().slice(0, 16);
    const match = existingDiscs.find(d =>
      d && (String(d.name || '').trim().toLowerCase() === fallbackName.toLowerCase()
        || (fallbackAcronym && String(d.acronym || '').trim().toUpperCase() === fallbackAcronym))
    );
    if (match) {
      return { ok: true, disciplines: [match.id], defaultDiscipline: match.id, createdDiscipline: null };
    }
    const created = {
      id: makeUniqueDisciplineId(db, fallbackAcronym, fallbackName),
      name: fallbackName,
      acronym: fallbackAcronym,
      icon,
      color,
      difficultyWeight,
      builtin: false,
      custom: true
    };
    return { ok: true, disciplines: [created.id], defaultDiscipline: created.id, createdDiscipline: created };
  }

  function validateOrganizationInput(db, input, editingId = null) {
    const name = String(input?.name || '').trim();
    const acronym = String(input?.acronym || name.slice(0, 10)).trim().toUpperCase().slice(0, 16);
    const country = String(input?.country || '').trim();
    const description = String(input?.description || '').trim();
    const logo = String(input?.logo || '').trim();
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

    const discRes = resolveOrganizationDisciplines(db, {
      orgName: name,
      orgAcronym: acronym,
      selectedDisciplines: input?.disciplines,
      newDisciplineName: input?.newDisciplineName,
      newDisciplineAcronym: input?.newDisciplineAcronym,
      newDisciplineIcon: input?.newDisciplineIcon,
      newDisciplineColor: input?.newDisciplineColor,
      newDisciplineWeight: input?.newDisciplineWeight,
      editingId
    });
    if (!discRes.ok) return { ok: false, error: discRes.error };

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
      createdDiscipline: discRes.createdDiscipline || null,
      data: {
        id,
        name,
        acronym,
        logo,
        country,
        description,
        disciplines: discRes.disciplines,
        defaultDiscipline: discRes.defaultDiscipline,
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

  function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
  }

  function getAdminAccess(db, userEmail) {
    const norm = normalizeEmail(userEmail);
    if (!norm) {
      return { isAuthenticated: false, isGlobalAdmin: false, orgIds: [] };
    }
    const orgs = Array.isArray(db?.organizations) ? db.organizations : [];
    const allOrgIds = orgs.map(o => o && o.id).filter(Boolean);
    const globalList = Array.isArray(db?.globalAdmins) ? db.globalAdmins.map(normalizeEmail).filter(Boolean) : [];
    const assignedOrgIds = orgs
      .filter(o => o && Array.isArray(o.admins) && o.admins.map(normalizeEmail).includes(norm))
      .map(o => o.id);
    const isGlobalAdmin =
      globalList.includes(norm) ||
      Boolean(db?.superAdminEmail && normalizeEmail(db.superAdminEmail) === norm) ||
      assignedOrgIds.length === 0;
    return {
      isAuthenticated: true,
      isGlobalAdmin,
      orgIds: isGlobalAdmin ? allOrgIds : assignedOrgIds
    };
  }

  function canAdminEditOrganization(db, userEmail, orgId) {
    const access = getAdminAccess(db, userEmail);
    if (!access.isAuthenticated) return false;
    if (access.isGlobalAdmin) return true;
    return Boolean(orgId && access.orgIds.includes(orgId));
  }

  function canAdminEditDriver(db, userEmail, driverOrId) {
    const access = getAdminAccess(db, userEmail);
    if (!access.isAuthenticated) return false;
    const drivers = Array.isArray(db?.drivers) ? db.drivers : [];
    const driverObj = typeof driverOrId === 'string'
      ? drivers.find(d => d && d.id === driverOrId)
      : driverOrId;
    if (!driverObj) return false;
    if (access.isGlobalAdmin) return true;
    const driverOrgIds = getDriverOrganizations(db, driverObj.id).map(o => o.id);
    return driverOrgIds.some(oid => access.orgIds.includes(oid));
  }

  function driverNumberNumericKey(value) {
    const raw = String(value ?? '').trim().replace(/^#+/, '').trim();
    if (!/^\d+$/.test(raw)) return null;
    const num = Number(raw);
    if (!Number.isInteger(num) || num < 1 || num > 999) return null;
    return num;
  }

  function normalizeDriverNumber(value) {
    const raw = String(value ?? '').trim().replace(/^#+/, '').trim();
    if (!raw) return '';
    const num = driverNumberNumericKey(raw);
    if (num === null) return '';
    if (/^0\d{1,2}$/.test(raw)) return raw;
    return String(num);
  }

  function pickRandomAvailableDriverNumber(drivers, excludeDriverId = null, rng = Math.random) {
    const used = new Set();
    (Array.isArray(drivers) ? drivers : []).forEach(d => {
      if (!d || (excludeDriverId && d.id === excludeDriverId)) return;
      const key = driverNumberNumericKey(d.number);
      if (key !== null) used.add(key);
    });
    const available = [];
    for (let i = 1; i <= 999; i++) {
      if (!used.has(i)) available.push(i);
    }
    if (!available.length) return '';
    const randomFn = typeof rng === 'function' ? rng : Math.random;
    const idx = Math.max(0, Math.min(available.length - 1, Math.floor(randomFn() * available.length)));
    return String(available[idx]);
  }

  function ensureDriverNumbers(db, rng = Math.random) {
    const drivers = Array.isArray(db?.drivers) ? db.drivers : [];
    const used = new Set();
    drivers.forEach(d => {
      if (!d || typeof d !== 'object') return;
      const key = driverNumberNumericKey(d.number);
      if (key !== null) used.add(key);
    });
    const available = [];
    for (let i = 1; i <= 999; i++) {
      if (!used.has(i)) available.push(i);
    }
    const randomFn = typeof rng === 'function' ? rng : Math.random;
    const assigned = [];
    drivers.forEach(d => {
      if (!d || typeof d !== 'object') return;
      if (driverNumberNumericKey(d.number) !== null) return;
      if (!available.length) return;
      const idx = Math.max(0, Math.min(available.length - 1, Math.floor(randomFn() * available.length)));
      const chosen = available.splice(idx, 1)[0];
      used.add(chosen);
      d.number = String(chosen);
      assigned.push({ id: d.id, name: d.name, number: d.number });
    });
    return { changed: assigned.length > 0, assigned };
  }

  function validateDriverNumber(db, rawValue, editingDriverId = null) {
    const raw = String(rawValue ?? '').trim().replace(/^#+/, '').trim();
    if (!raw) {
      return { ok: false, empty: true, error: 'El número de piloto es obligatorio (1–999).' };
    }
    const numKey = driverNumberNumericKey(raw);
    if (numKey === null) {
      return { ok: false, error: 'El número de piloto debe ser un entero entre 1 y 999.' };
    }
    const conflict = (Array.isArray(db?.drivers) ? db.drivers : []).find(d =>
      d && d.id !== editingDriverId && driverNumberNumericKey(d.number) === numKey
    );
    if (conflict) {
      return { ok: false, error: `El número #${numKey} ya está asignado a "${conflict.name}". Elige otro número entre 1 y 999.` };
    }
    return { ok: true, number: normalizeDriverNumber(raw), numericKey: numKey };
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
    normalizeDriverOrgProfiles,
    getDriverOrgProfile,
    setDriverOrgProfile,
    applyDropWorstScores,
    resolveOrganizationDisciplines,
    validateOrganizationInput,
    validateDisciplineInput,
    normalizeEmail,
    getAdminAccess,
    canAdminEditOrganization,
    canAdminEditDriver,
    driverNumberNumericKey,
    normalizeDriverNumber,
    pickRandomAvailableDriverNumber,
    ensureDriverNumbers,
    validateDriverNumber
  };
});
