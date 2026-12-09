(function(root, factory){
  const api = factory();
  if(typeof module === 'object' && module.exports) module.exports = api;
  if(root) root.MiniZRDCategories = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(){
  'use strict';

  const DEFAULT_ORG_ID = 'org_minizrd';
  const ALL_ORGS_ID = 'ALL';
  const DEFAULT_CUSTOM_COMPETITIVE_WEIGHT = 60;
  const MIN_COMPETITIVE_WEIGHT = 10;
  const MAX_COMPETITIVE_WEIGHT = 100;

  const DEFAULT_COMPETITIVE_WEIGHTS = Object.freeze({
    GT: 100,
    GTP: 78,
    LM_GYRO: 58,
    PRO_AM: 43
  });

  const COMPETITIVE_WEIGHT_PRESETS = Object.freeze([
    Object.freeze({ label: 'Élite (Máxima)', weight: 100 }),
    Object.freeze({ label: 'Alto', weight: 78 }),
    Object.freeze({ label: 'Intermedio', weight: 58 }),
    Object.freeze({ label: 'Formativo', weight: 43 })
  ]);

  const DEFAULT_CATEGORIES = Object.freeze([
    Object.freeze({
      id: 'GT',
      name: 'GTS',
      acronym: 'GTS',
      color: '#f59e0b',
      organizationId: DEFAULT_ORG_ID,
      description: 'Categoría oficial GTS de MiniZRD.',
      icon: '🏎️',
      className: 'gt',
      competitiveWeight: 100,
      archived: false,
      order: 0
    }),
    Object.freeze({
      id: 'GTP',
      name: 'GTP',
      acronym: 'GTP',
      color: '#ef4444',
      organizationId: DEFAULT_ORG_ID,
      description: 'Categoría oficial GTP de MiniZRD.',
      icon: '⚡',
      className: 'gtp',
      competitiveWeight: 78,
      archived: false,
      order: 1
    }),
    Object.freeze({
      id: 'PRO_AM',
      name: 'PRO/AM',
      acronym: 'PRO/AM',
      color: '#2563eb',
      organizationId: DEFAULT_ORG_ID,
      description: 'Categoría oficial PRO/AM de MiniZRD.',
      icon: '🔵',
      className: 'proam',
      competitiveWeight: 43,
      archived: false,
      order: 2
    })
  ]);

  const LEGACY_REMOVED_CATEGORY_IDS = Object.freeze(['LM_GYRO']);

  function normalizeCompetitiveWeight(value, fallback = DEFAULT_CUSTOM_COMPETITIVE_WEIGHT){
    const raw = value === '' || value === null || value === undefined ? Number(fallback) : Number(value);
    const num = Number.isFinite(raw) ? raw : Number(fallback);
    const safe = Number.isFinite(num) ? num : DEFAULT_CUSTOM_COMPETITIVE_WEIGHT;
    return Math.max(MIN_COMPETITIVE_WEIGHT, Math.min(MAX_COMPETITIVE_WEIGHT, Math.round(safe)));
  }

  const LEGACY_RECORD_FIELDS = Object.freeze({
    GT: 'recordGT',
    GTP: 'recordGTP',
    LM_GYRO: 'recordLMGYRO',
    PRO_AM: 'recordPROAM'
  });

  const LEGACY_TITLE_FIELDS = Object.freeze({
    GT: 'gtTitles',
    GTP: 'gtpTitles',
    PRO_AM: 'proAmTitles'
  });

  const QUICK_COLOR_SWATCHES = Object.freeze([
    '#f59e0b', '#ef4444', '#22c55e', '#2563eb',
    '#a855f7', '#06b6d4', '#ec4899', '#f97316',
    '#84cc16', '#14b8a6', '#eab308', '#6366f1'
  ]);

  function normalizeOrganizationId(value){
    const raw = String(value || '').trim();
    return (raw && raw !== ALL_ORGS_ID) ? raw : DEFAULT_ORG_ID;
  }

  function cloneCategory(cat, fallbackOrder = 0){
    const id = String(cat?.id || '').trim();
    const color = normalizeHexColor(cat?.color, '#3b82f6');
    const name = String(cat?.name || cat?.acronym || id || 'Categoría').trim();
    const acronym = String(cat?.acronym || name).trim();
    const fallbackWeight = DEFAULT_COMPETITIVE_WEIGHTS[id] ?? DEFAULT_CUSTOM_COMPETITIVE_WEIGHT;
    return {
      id,
      organizationId: normalizeOrganizationId(cat?.organizationId),
      name,
      acronym,
      color,
      description: String(cat?.description || '').trim(),
      icon: String(cat?.icon || '🏁'),
      className: String(cat?.className || '').trim(),
      competitiveWeight: normalizeCompetitiveWeight(cat?.competitiveWeight, fallbackWeight),
      archived: Boolean(cat?.archived),
      order: Number.isFinite(Number(cat?.order)) ? Number(cat.order) : fallbackOrder,
      createdAt: cat?.createdAt || null,
      updatedAt: cat?.updatedAt || null
    };
  }

  function isValidHexColor(value){
    return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(String(value || '').trim());
  }

  function normalizeHexColor(value, fallback = '#3b82f6'){
    const raw = String(value || '').trim();
    if(/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
    if(/^#[0-9a-fA-F]{3}$/.test(raw)){
      const r = raw[1], g = raw[2], b = raw[3];
      return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
    }
    return isValidHexColor(fallback) ? normalizeHexColor(fallback, '#3b82f6') : '#3b82f6';
  }

  function hexToRgb(hex){
    const norm = normalizeHexColor(hex);
    return {
      r: parseInt(norm.slice(1, 3), 16),
      g: parseInt(norm.slice(3, 5), 16),
      b: parseInt(norm.slice(5, 7), 16)
    };
  }

  function rgbaFromHex(hex, alpha = 1){
    const { r, g, b } = hexToRgb(hex);
    const a = Math.max(0, Math.min(1, Number(alpha) || 0));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  function relativeLuminance(hex){
    const { r, g, b } = hexToRgb(hex);
    const linear = [r, g, b].map(channel => {
      const c = channel / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  }

  function getContrastText(hex){
    return relativeLuminance(hex) > 0.45 ? '#0b0e13' : '#ffffff';
  }

  function getReadableBadgeText(hex){
    const lum = relativeLuminance(hex);
    const { r, g, b } = hexToRgb(hex);
    if(lum < 0.28){
      const mix = (v) => Math.round(v + (255 - v) * 0.48);
      return `#${[mix(r), mix(g), mix(b)].map(v => v.toString(16).padStart(2, '0')).join('')}`;
    }
    if(lum < 0.42){
      const mix = (v) => Math.round(v + (255 - v) * 0.28);
      return `#${[mix(r), mix(g), mix(b)].map(v => v.toString(16).padStart(2, '0')).join('')}`;
    }
    return normalizeHexColor(hex);
  }

  function buildCategoryStyleVars(cat){
    const c = normalizeHexColor(cat?.color, '#3b82f6');
    const readable = getReadableBadgeText(c);
    const contrast = getContrastText(c);
    return `--cat-color:${c};--cat-bg:${rgbaFromHex(c, 0.16)};--cat-border:${rgbaFromHex(c, 0.58)};--cat-text:${readable};--cat-contrast:${contrast};`;
  }

  function resolveLegacyAlias(value){
    const raw = String(value || '').trim();
    if(!raw) return '';
    const v = raw.toUpperCase().replace(/[\s\/-]+/g, '_');
    if(v === 'GT' || v === 'GTS') return 'GT';
    if(v === 'GTP') return 'GTP';
    if(v === 'LMGYRO' || v === 'LM_GYRO') return 'LM_GYRO';
    if(v === 'PROAM' || v === 'PRO_AM') return 'PRO_AM';
    return '';
  }

  function defaultCategoryMap(){
    const map = new Map();
    DEFAULT_CATEGORIES.forEach(cat => map.set(cat.id, cloneCategory(cat, cat.order)));
    return map;
  }

  function createCategoryId(){
    return `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function listFromDb(db){
    return Array.isArray(db?.categories) ? db.categories : [];
  }

  function normalizeCategoryId(db, value, organizationId = null){
    const raw = String(value ?? '').trim();
    const list = listFromDb(db);
    const hasScopedOrg = Boolean(organizationId && organizationId !== ALL_ORGS_ID);
    const scopedList = hasScopedOrg
      ? list.filter(c => c && normalizeOrganizationId(c.organizationId) === organizationId)
      : list;

    if(!raw){
      const firstScopedActive = scopedList.find(c => c && !c.archived);
      if(firstScopedActive) return firstScopedActive.id;
      if(scopedList[0]) return scopedList[0].id;
      const firstActive = list.find(c => c && !c.archived);
      return firstActive?.id || list[0]?.id || 'GT';
    }

    // 1. Coincidencia exacta por id en catálogo (garantiza separación entre organizaciones con mismo nombre)
    const exactId = list.find(c => c && c.id === raw);
    if(exactId) return exactId.id;

    // 2. Si se indicó una organización específica, buscar primero por nombre/siglas dentro de esa organización
    const lower = raw.toLowerCase();
    if(hasScopedOrg){
      const byScopedAttr = scopedList.find(c => c && (
        String(c.id || '').trim().toLowerCase() === lower ||
        String(c.acronym || '').trim().toLowerCase() === lower ||
        String(c.name || '').trim().toLowerCase() === lower
      ));
      if(byScopedAttr) return byScopedAttr.id;
    }

    // 3. Alias heredados oficiales de MiniZRD (GTS -> GT, LM GYRO -> LM_GYRO, PRO/AM -> PRO_AM)
    const legacy = resolveLegacyAlias(raw);
    if(legacy) return legacy;

    // 4. Coincidencia insensible a mayúsculas por id, acronym o name
    const byAttr = list.find(c => c && (
      String(c.id || '').trim().toLowerCase() === lower ||
      String(c.acronym || '').trim().toLowerCase() === lower ||
      String(c.name || '').trim().toLowerCase() === lower
    ));
    if(byAttr) return byAttr.id;

    // 5. Conservar cualquier ID personalizado sin colapsarlo a GT
    return raw;
  }

  function ensureCategoriesCatalog(db){
    if(!db || typeof db !== 'object') return [];
    const defaults = defaultCategoryMap();
    const existing = Array.isArray(db.categories) ? db.categories : [];
    const byId = new Map();

    existing.forEach((rawCat, idx) => {
      if(!rawCat || typeof rawCat !== 'object') return;
      const rawId = String(rawCat.id || '').trim();
      const alias = resolveLegacyAlias(rawId);
      const id = alias || rawId;
      if(!id) return;
      const base = defaults.get(id);
      const merged = base ? {
        ...base,
        ...rawCat,
        id,
        organizationId: normalizeOrganizationId(rawCat.organizationId || base.organizationId),
        name: String(rawCat.name || base.name).trim(),
        acronym: String(rawCat.acronym || rawCat.name || base.acronym).trim(),
        color: normalizeHexColor(rawCat.color, base.color),
        description: rawCat.description != null ? String(rawCat.description).trim() : base.description,
        icon: rawCat.icon != null ? String(rawCat.icon) : base.icon,
        className: rawCat.className || base.className,
        competitiveWeight: normalizeCompetitiveWeight(rawCat.competitiveWeight, base.competitiveWeight),
        archived: Boolean(rawCat.archived),
        order: Number.isFinite(Number(rawCat.order)) ? Number(rawCat.order) : base.order
      } : cloneCategory({ ...rawCat, id }, idx + DEFAULT_CATEGORIES.length);
      if(!byId.has(id)) byId.set(id, merged);
    });

    // Garantizar que las 3 categorías predeterminadas de MiniZRD existan sin sobrescribir cambios ya guardados
    DEFAULT_CATEGORIES.forEach(defCat => {
      if(!byId.has(defCat.id)){
        byId.set(defCat.id, cloneCategory(defCat, defCat.order));
      }
    });

    // Detectar IDs históricos en temporadas, carreras, pilotos, pistas y noticias para no dejar huérfanos
    const referencedIds = new Set();
    const referencedOrgByCatId = new Map();
    const collectId = (val, orgId = null) => {
      if(!val) return;
      const resolved = resolveLegacyAlias(val) || String(val).trim();
      if(resolved){
        referencedIds.add(resolved);
        if(orgId && orgId !== ALL_ORGS_ID && !referencedOrgByCatId.has(resolved)){
          referencedOrgByCatId.set(resolved, String(orgId).trim());
        }
      }
    };
    (db.seasons || []).forEach(s => collectId(s?.category, s?.organizationId));
    (db.races || []).forEach(r => {
      const s = (db.seasons || []).find(ss => ss.id === r?.seasonId);
      collectId(r?.category, s?.organizationId);
    });
    (db.drivers || []).forEach(d => {
      const fallbackOrg = Array.isArray(d?.organizationIds) && d.organizationIds.length === 1 ? d.organizationIds[0] : null;
      collectId(d?.category, fallbackOrg);
      if(Array.isArray(d?.categories)) d.categories.forEach(c => collectId(c, fallbackOrg));
      if(d?.orgProfiles && typeof d.orgProfiles === 'object'){
        Object.entries(d.orgProfiles).forEach(([oid, prof]) => {
          if(!prof || typeof prof !== 'object' || oid === 'ALL') return;
          collectId(prof.category, oid);
          if(Array.isArray(prof.categories)) prof.categories.forEach(c => collectId(c, oid));
        });
      }
      if(d?.career?.categoryTitles && typeof d.career.categoryTitles === 'object'){
        Object.keys(d.career.categoryTitles).forEach(c => collectId(c, fallbackOrg));
      }
    });
    (db.tracks || []).forEach(t => {
      if(t?.records && typeof t.records === 'object'){
        Object.entries(t.records).forEach(([c, rec]) => {
          const hasData = typeof rec === 'string' ? Boolean(rec.trim()) : Boolean(rec && (rec.time || rec.driverId));
          if(hasData) collectId(c, t?.organizationId);
        });
      }
      if(t?.recordLMGYRO && (t.recordLMGYRO.time || t.recordLMGYRO.driverId)){
        collectId('LM_GYRO', t?.organizationId);
      }
    });
    (db.newsHistory || []).forEach(n => {
      collectId(n?.cat, n?.organizationId);
      if(Array.isArray(n?.categoryIds)) n.categoryIds.forEach(c => collectId(c, n?.organizationId));
    });

    LEGACY_REMOVED_CATEGORY_IDS.forEach(removedId => {
      if(byId.has(removedId) && !referencedIds.has(removedId)){
        byId.delete(removedId);
      }
    });

    let nextOrder = byId.size;
    referencedIds.forEach(id => {
      if(!byId.has(id)){
        byId.set(id, cloneCategory({
          id,
          organizationId: referencedOrgByCatId.get(id) || DEFAULT_ORG_ID,
          name: id.replace(/_/g, ' '),
          acronym: id.replace(/_/g, ' ').slice(0, 12),
          color: '#38bdf8',
          description: 'Categoría recuperada desde registros históricos.',
          icon: '🏁',
          archived: false,
          order: nextOrder++
        }));
      }
    });

    const sorted = Array.from(byId.values())
      .sort((a, b) => (a.order - b.order) || String(a.name).localeCompare(String(b.name)))
      .map((cat, idx) => ({ ...cat, organizationId: normalizeOrganizationId(cat.organizationId), order: idx }));

    db.categories = sorted;
    return db.categories;
  }

  function getAllCategories(db, includeArchived = true){
    const list = Array.isArray(db?.categories) && db.categories.length
      ? db.categories
      : DEFAULT_CATEGORIES.map(c => cloneCategory(c, c.order));
    return (includeArchived ? list : list.filter(c => !c.archived))
      .slice()
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  }

  function getActiveCategories(db){
    return getAllCategories(db, false);
  }

  function getArchivedCategories(db){
    return getAllCategories(db, true).filter(c => c.archived);
  }

  function getActiveCategoryIds(db){
    return getActiveCategories(db).map(c => c.id);
  }

  function getAllCategoryIds(db){
    return getAllCategories(db, true).map(c => c.id);
  }

  function getCategoriesForOrganization(db, orgId, includeArchived = false){
    const list = getAllCategories(db, includeArchived);
    if(!orgId || orgId === ALL_ORGS_ID) return list;
    return list.filter(c => normalizeOrganizationId(c.organizationId) === orgId);
  }

  function getCategoryOrganizationId(db, value){
    const raw = String(value ?? '').trim();
    const list = getAllCategories(db, true);
    const exact = list.find(c => c.id === raw);
    if(exact) return normalizeOrganizationId(exact.organizationId);
    const id = normalizeCategoryId(db, value);
    const found = list.find(c => c.id === id);
    return normalizeOrganizationId(found?.organizationId);
  }

  function getCategoryById(db, value){
    const id = normalizeCategoryId(db, value);
    const list = getAllCategories(db, true);
    const found = list.find(c => c.id === id);
    if(found) return found;
    const def = DEFAULT_CATEGORIES.find(c => c.id === id);
    if(def) return cloneCategory(def, def.order);
    return cloneCategory({
      id,
      name: String(value || id),
      acronym: String(value || id),
      color: '#38bdf8',
      icon: '🏁'
    });
  }

  function getCategoryCompetitiveWeight(db, catId){
    const cat = getCategoryById(db, catId);
    const fallback = DEFAULT_COMPETITIVE_WEIGHTS[cat?.id] ?? DEFAULT_CUSTOM_COMPETITIVE_WEIGHT;
    return normalizeCompetitiveWeight(cat?.competitiveWeight, fallback);
  }

  function getMaxCategoryCompetitiveWeight(db){
    const active = getActiveCategories(db);
    const list = active.length ? active : getAllCategories(db, true);
    const weights = list.map(c => getCategoryCompetitiveWeight(db, c.id));
    return Math.max(100, ...(weights.length ? weights : [100]));
  }

  function validateCategoryInput(db, input = {}, editingId = null){
    const name = String(input.name || '').trim();
    const acronym = String(input.acronym || '').trim();
    const description = String(input.description || '').trim();
    const rawColor = String(input.color || '').trim();
    const current = editingId ? getAllCategories(db, true).find(c => c.id === editingId) : null;

    const rawOrgId = String(input.organizationId ?? '').trim();
    if(input.requireOrganization && (!rawOrgId || rawOrgId === ALL_ORGS_ID)){
      return { ok: false, error: 'Debes seleccionar obligatoriamente la organización a la que pertenece esta categoría.' };
    }
    if(rawOrgId && rawOrgId !== ALL_ORGS_ID && Array.isArray(db?.organizations) && db.organizations.length){
      const orgExists = db.organizations.some(o => o && o.id === rawOrgId);
      if(!orgExists){
        return { ok: false, error: 'La organización seleccionada no existe en RACECORE.' };
      }
    }
    const organizationId = (rawOrgId && rawOrgId !== ALL_ORGS_ID)
      ? rawOrgId
      : normalizeOrganizationId(current?.organizationId);

    if(name.length < 2 || name.length > 60){
      return { ok: false, error: 'El nombre completo de la categoría debe tener entre 2 y 60 caracteres.' };
    }
    if(acronym.length < 1 || acronym.length > 16){
      return { ok: false, error: 'Las siglas deben tener entre 1 y 16 caracteres.' };
    }
    if(!isValidHexColor(rawColor)){
      return { ok: false, error: 'Selecciona un color oficial válido en formato hexadecimal (#RRGGBB).' };
    }
    const color = normalizeHexColor(rawColor);

    let competitiveWeight = DEFAULT_CUSTOM_COMPETITIVE_WEIGHT;
    if(current){
      competitiveWeight = normalizeCompetitiveWeight(current.competitiveWeight, DEFAULT_COMPETITIVE_WEIGHTS[current.id] ?? DEFAULT_CUSTOM_COMPETITIVE_WEIGHT);
    }
    if(input.competitiveWeight !== undefined && input.competitiveWeight !== null && String(input.competitiveWeight).trim() !== ''){
      const rawW = Number(input.competitiveWeight);
      if(!Number.isFinite(rawW) || rawW < MIN_COMPETITIVE_WEIGHT || rawW > MAX_COMPETITIVE_WEIGHT){
        return { ok: false, error: `El nivel competitivo global debe ser un número entre ${MIN_COMPETITIVE_WEIGHT} y ${MAX_COMPETITIVE_WEIGHT}.` };
      }
      competitiveWeight = Math.round(rawW);
    }

    // Validación de duplicados EXCLUSIVAMENTE dentro de la misma organización:
    // dos organizaciones distintas pueden tener categorías con el mismo nombre o siglas sin mezclarse.
    const othersInSameOrg = getAllCategories(db, true).filter(c =>
      c.id !== editingId && normalizeOrganizationId(c.organizationId) === organizationId
    );
    const nameLower = name.toLowerCase();
    const acronymLower = acronym.toLowerCase();

    if(othersInSameOrg.some(c => String(c.name || '').trim().toLowerCase() === nameLower)){
      return { ok: false, error: `Ya existe otra categoría con el nombre "${name}" en esta organización.` };
    }
    if(othersInSameOrg.some(c => String(c.acronym || '').trim().toLowerCase() === acronymLower)){
      return { ok: false, error: `Ya existe otra categoría con las siglas "${acronym}" en esta organización.` };
    }

    return {
      ok: true,
      data: { name, acronym, color, description, competitiveWeight, organizationId }
    };
  }

  function getTrackRecord(track, catId){
    if(!track) return null;
    const id = String(catId || '').trim();
    const rec = track.records?.[id] || (LEGACY_RECORD_FIELDS[id] ? track[LEGACY_RECORD_FIELDS[id]] : null);
    if(!rec || (!rec.time && !rec.driverId)) return null;
    return rec;
  }

  function setTrackRecord(track, catId, record){
    if(!track) return;
    const id = String(catId || '').trim();
    if(!id) return;
    if(!track.records || typeof track.records !== 'object') track.records = {};
    const clean = record && (String(record.time || '').trim() || String(record.driverId || '').trim())
      ? {
          driverId: String(record.driverId || '').trim(),
          time: String(record.time || '').trim(),
          championship: String(record.championship || '').trim(),
          round: String(record.round || '').trim()
        }
      : null;

    if(clean){
      track.records[id] = clean;
    }else{
      delete track.records[id];
    }

    const legacyField = LEGACY_RECORD_FIELDS[id];
    if(legacyField){
      track[legacyField] = clean;
    }
  }

  function getDriverLegacyTitlesForCategory(driver, catId){
    if(!driver?.career) return 0;
    const id = String(catId || '').trim();
    const fromMap = driver.career.categoryTitles && driver.career.categoryTitles[id] !== undefined
      ? Number(driver.career.categoryTitles[id])
      : null;
    const legacyField = LEGACY_TITLE_FIELDS[id];
    const fromLegacy = legacyField && driver.career[legacyField] !== undefined
      ? Number(driver.career[legacyField])
      : 0;
    if(fromMap !== null && !Number.isNaN(fromMap)) return Math.max(0, fromMap);
    return Math.max(0, fromLegacy || 0);
  }

  function setDriverLegacyTitlesForCategory(driver, catId, value){
    if(!driver) return;
    if(!driver.career || typeof driver.career !== 'object') driver.career = {};
    if(!driver.career.categoryTitles || typeof driver.career.categoryTitles !== 'object'){
      driver.career.categoryTitles = {};
    }
    const id = String(catId || '').trim();
    const num = Math.max(0, Math.round(Number(value) || 0));
    if(num > 0){
      driver.career.categoryTitles[id] = num;
    }else{
      delete driver.career.categoryTitles[id];
    }
    const legacyField = LEGACY_TITLE_FIELDS[id];
    if(legacyField){
      driver.career[legacyField] = num;
    }
  }

  function getDriverTotalLegacyTitles(db, driver){
    if(!driver?.career) return 0;
    const allIds = getAllCategoryIds(db);
    let perCategorySum = 0;
    const counted = new Set();
    allIds.forEach(id => {
      counted.add(id);
      perCategorySum += getDriverLegacyTitlesForCategory(driver, id);
    });
    if(driver.career.categoryTitles && typeof driver.career.categoryTitles === 'object'){
      Object.keys(driver.career.categoryTitles).forEach(rawId => {
        const id = normalizeCategoryId(db, rawId);
        if(!counted.has(id)){
          counted.add(id);
          perCategorySum += Math.max(0, Number(driver.career.categoryTitles[rawId]) || 0);
        }
      });
    }
    return Math.max(Math.max(0, Number(driver.career.titles) || 0), perCategorySum);
  }

  function getCategoryUsage(db, categoryId){
    const targetId = normalizeCategoryId(db, categoryId);
    const seasonsMap = new Map((db?.seasons || []).map(s => [s.id, s]));

    const seasons = (db?.seasons || []).filter(s => normalizeCategoryId(db, s.category) === targetId).length;
    const races = (db?.races || []).filter(r => {
      const s = seasonsMap.get(r.seasonId);
      return normalizeCategoryId(db, s?.category || r.category) === targetId;
    }).length;

    const driverSet = new Set();
    (db?.races || []).forEach(r => {
      const s = seasonsMap.get(r.seasonId);
      if(normalizeCategoryId(db, s?.category || r.category) === targetId){
        (r.results || r.grid || []).forEach(row => {
          const did = typeof row === 'string' ? row : row?.driverId;
          if(did) driverSet.add(did);
        });
      }
    });
    (db?.drivers || []).forEach(d => {
      if(d.category && normalizeCategoryId(db, d.category) === targetId) driverSet.add(d.id);
      if(Array.isArray(d.categories) && d.categories.some(c => normalizeCategoryId(db, c) === targetId)) driverSet.add(d.id);
      if(d.orgProfiles && typeof d.orgProfiles === 'object'){
        Object.values(d.orgProfiles).forEach(prof => {
          if(!prof || typeof prof !== 'object') return;
          if(prof.category && normalizeCategoryId(db, prof.category) === targetId) driverSet.add(d.id);
          if(Array.isArray(prof.categories) && prof.categories.some(c => normalizeCategoryId(db, c) === targetId)) driverSet.add(d.id);
        });
      }
      if(getDriverLegacyTitlesForCategory(d, targetId) > 0) driverSet.add(d.id);
    });

    const trackRecords = (db?.tracks || []).filter(t => {
      const rec = getTrackRecord(t, targetId);
      return Boolean(rec && (rec.time || rec.driverId));
    }).length;

    const news = (db?.newsHistory || []).filter(n => {
      const ids = Array.isArray(n.categoryIds) && n.categoryIds.length
        ? n.categoryIds.map(c => normalizeCategoryId(db, c))
        : (n.cat ? [normalizeCategoryId(db, n.cat)] : []);
      return ids.includes(targetId);
    }).length;

    return {
      seasons,
      races,
      drivers: driverSet.size,
      trackRecords,
      news,
      total: seasons + races + driverSet.size + trackRecords + news
    };
  }

  /**
   * Resolves a driver's primary category and category list during profile edits,
   * honoring explicitly unchecked categories while preserving locked org categories.
   */
  function resolveDriverCategorySelection(db, driverObj, opts = {}){
    const access = opts.access || { isGlobalAdmin: true, orgIds: [] };
    const isGlobalAdmin = Boolean(access.isGlobalAdmin);
    const orgSet = new Set((Array.isArray(access.orgIds) ? access.orgIds : []).map(normalizeOrganizationId));
    const canEditCat = cid => !cid || isGlobalAdmin || orgSet.has(getCategoryOrganizationId(db, cid));
    const normList = arr => [...new Set(
      (Array.isArray(arr) ? arr : [])
        .map(c => String(c ?? '').trim())
        .filter(Boolean)
        .map(c => normalizeCategoryId(db, c))
        .filter(Boolean)
    )];

    const existingPrimary = String(driverObj?.category ?? '').trim()
      ? normalizeCategoryId(db, driverObj.category)
      : '';
    const existingCats = normList(driverObj?.categories);
    const preservedLocked = isGlobalAdmin
      ? []
      : [...new Set([...existingCats, ...(existingPrimary ? [existingPrimary] : [])].filter(cid => cid && !canEditCat(cid)))];

    const checkedEditable = normList(opts.checkedCategories).filter(canEditCat);
    const uncheckedSet = new Set(normList(opts.uncheckedCategories).filter(canEditCat));

    let selectedCategories = opts.hasCategoryCheckboxes
      ? [...new Set([...checkedEditable, ...preservedLocked])]
      : [...new Set([...existingCats.filter(c => !uncheckedSet.has(c)), ...preservedLocked])];

    const rawPrimary = String(opts.primaryCategory ?? '').trim();
    const normPrimary = rawPrimary ? normalizeCategoryId(db, rawPrimary) : '';
    const primaryWasExplicitlyUnchecked = Boolean(normPrimary && uncheckedSet.has(normPrimary));
    const canEditExistingPrimary = !existingPrimary || canEditCat(existingPrimary);

    let nextCategory = '';
    if(normPrimary && canEditCat(normPrimary) && !primaryWasExplicitlyUnchecked){
      nextCategory = normPrimary;
      selectedCategories = [normPrimary, ...selectedCategories.filter(c => c !== normPrimary)];
    }else if(primaryWasExplicitlyUnchecked || !normPrimary){
      nextCategory = canEditExistingPrimary ? (selectedCategories[0] || '') : existingPrimary;
    }else{
      nextCategory = canEditExistingPrimary ? (selectedCategories[0] || existingPrimary || '') : existingPrimary;
    }

    return { category: nextCategory, categories: selectedCategories };
  }

  return {
    DEFAULT_ORG_ID,
    ALL_ORGS_ID,
    DEFAULT_CUSTOM_COMPETITIVE_WEIGHT,
    MIN_COMPETITIVE_WEIGHT,
    MAX_COMPETITIVE_WEIGHT,
    DEFAULT_COMPETITIVE_WEIGHTS,
    COMPETITIVE_WEIGHT_PRESETS,
    DEFAULT_CATEGORIES,
    LEGACY_REMOVED_CATEGORY_IDS,
    LEGACY_RECORD_FIELDS,
    LEGACY_TITLE_FIELDS,
    QUICK_COLOR_SWATCHES,
    normalizeOrganizationId,
    normalizeCompetitiveWeight,
    getCategoryCompetitiveWeight,
    getMaxCategoryCompetitiveWeight,
    isValidHexColor,
    normalizeHexColor,
    hexToRgb,
    rgbaFromHex,
    getContrastText,
    getReadableBadgeText,
    buildCategoryStyleVars,
    resolveLegacyAlias,
    createCategoryId,
    ensureCategoriesCatalog,
    normalizeCategoryId,
    getAllCategories,
    getActiveCategories,
    getArchivedCategories,
    getActiveCategoryIds,
    getAllCategoryIds,
    getCategoriesForOrganization,
    getCategoryOrganizationId,
    getCategoryById,
    validateCategoryInput,
    getTrackRecord,
    setTrackRecord,
    getDriverLegacyTitlesForCategory,
    setDriverLegacyTitlesForCategory,
    getDriverTotalLegacyTitles,
    getCategoryUsage,
    resolveDriverCategorySelection
  };
});
