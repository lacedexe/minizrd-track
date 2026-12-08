(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MiniZRDMulticlass = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  const DEFAULT_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  const DEFAULT_MULTICLASS_CLASSES = [
    { id: 'GTS', name: 'GTS', acronym: 'GTS', color: '#f59e0b', order: 0 },
    { id: 'MASTER', name: 'MASTER', acronym: 'MASTER', color: '#a855f7', order: 1 },
    { id: 'PRO_AM', name: 'PRO/AM', acronym: 'PRO/AM', color: '#2563eb', order: 2 }
  ];
  const DEFAULT_LEVEL_PRESETS = DEFAULT_MULTICLASS_CLASSES;

  function parsePointsInput(input, fallback = DEFAULT_POINTS) {
    const fb = Array.isArray(fallback) && fallback.length
      ? fallback.map(n => Number(n)).filter(n => Number.isFinite(n) && n >= 0)
      : [...DEFAULT_POINTS];
    if (Array.isArray(input)) {
      const parsed = input.map(n => Number(n)).filter(n => Number.isFinite(n) && n >= 0);
      return parsed.length ? parsed : fb;
    }
    const raw = String(input ?? '').trim();
    if (!raw) return fb;
    const parsed = raw
      .split(/[\s,;]+/)
      .map(part => Number(part.trim()))
      .filter(n => Number.isFinite(n) && n >= 0);
    return parsed.length ? parsed : fb;
  }

  function formatPointsInput(points) {
    return parsePointsInput(points).join(',');
  }

  function normalizeClassId(value) {
    return String(value || '')
      .trim()
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'CLASE';
  }

  function normalizeHexColor(color, fallback = '#3b82f6') {
    const raw = String(color || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
      return ('#' + raw[1] + raw[1] + raw[2] + raw[2] + raw[3] + raw[3]).toLowerCase();
    }
    return fallback;
  }

  function normCat(value, normalizeCategory) {
    if (typeof normalizeCategory === 'function') return normalizeCategory(value);
    const v = String(value || 'GT').trim().toUpperCase().replace(/[\s/-]+/g, '_');
    return v || 'GT';
  }

  function findDbCategory(db, rawId, normalizeCategory) {
    const cats = Array.isArray(db?.categories) ? db.categories : [];
    const target = normCat(rawId, normalizeCategory);
    return cats.find(c => normCat(c.id, normalizeCategory) === target) || null;
  }

  /**
   * Returns ordered array of driver-level class objects [{ id, name, acronym, color, order }]
   * for a multiclass season. Completely independent of vehicle category (season.category).
   * Backwards-compatible with legacy seasons that only defined season.categories.
   */
  function normalizeSeasonClasses(season, db, normalizeCategory) {
    if (!season || !season.multiclass) return [];
    const palette = ['#f59e0b', '#a855f7', '#2563eb', '#ef4444', '#22c55e', '#06b6d4', '#ec4899'];
    const rawList = Array.isArray(season.classes) && season.classes.length >= 2
      ? season.classes
      : (Array.isArray(season.categories) && season.categories.length >= 2
          ? season.categories
          : DEFAULT_MULTICLASS_CLASSES);

    const seen = new Set();
    const out = [];
    rawList.forEach((item, idx) => {
      if (!item) return;
      let obj;
      if (typeof item === 'string') {
        const dbCat = findDbCategory(db, item, normalizeCategory);
        const id = dbCat ? dbCat.id : normalizeClassId(item);
        obj = {
          id,
          name: dbCat?.name || item.trim(),
          acronym: (dbCat?.acronym || item.trim()).toUpperCase().slice(0, 16),
          color: normalizeHexColor(dbCat?.color, palette[idx % palette.length]),
          order: idx
        };
      } else {
        const rawName = String(item.name || item.acronym || item.id || `Clase ${idx + 1}`).trim();
        const rawAcro = String(item.acronym || rawName).trim().toUpperCase().slice(0, 16);
        const id = String(item.id || '').trim() ? String(item.id).trim() : normalizeClassId(rawAcro || rawName);
        obj = {
          id,
          name: rawName,
          acronym: rawAcro || id,
          color: normalizeHexColor(item.color, palette[idx % palette.length]),
          order: Number.isFinite(Number(item.order)) ? Number(item.order) : idx
        };
      }
      const key = obj.id.toUpperCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(obj);
    });

    out.sort((a, b) => a.order - b.order);
    return out.map((c, idx) => ({ ...c, order: idx }));
  }

  function getSeasonClasses(season, dbOrNorm, maybeNorm) {
    const db = (dbOrNorm && typeof dbOrNorm === 'object') ? dbOrNorm : null;
    const normalizeCategory = typeof dbOrNorm === 'function' ? dbOrNorm : maybeNorm;
    if (!season) return [];
    const classes = normalizeSeasonClasses(season, db, normalizeCategory);
    if (classes.length >= 2) return classes.map(c => c.id);
    return [];
  }

  function getSeasonClassObject(season, classId, db, normalizeCategory) {
    const classes = normalizeSeasonClasses(season, db, normalizeCategory);
    const target = String(classId || '').trim();
    const targetUpper = target.toUpperCase();
    const found = classes.find(c => c.id === target || c.id.toUpperCase() === targetUpper || normalizeClassId(c.id) === normalizeClassId(target));
    if (found) return found;
    // Historical class fallback if a class was removed later
    const dbCat = findDbCategory(db, target, normalizeCategory);
    if (dbCat) {
      return {
        id: dbCat.id,
        name: dbCat.name,
        acronym: dbCat.acronym,
        color: normalizeHexColor(dbCat.color, '#94a3b8'),
        order: 99
      };
    }
    return {
      id: target || 'CLASE',
      name: target || 'Clase',
      acronym: (target || 'CLASE').toUpperCase().slice(0, 16),
      color: '#94a3b8',
      order: 99
    };
  }

  function isMulticlassSeason(season, dbOrNorm, maybeNorm) {
    const db = (dbOrNorm && typeof dbOrNorm === 'object') ? dbOrNorm : null;
    const normalizeCategory = typeof dbOrNorm === 'function' ? dbOrNorm : maybeNorm;
    return Boolean(season && season.multiclass && normalizeSeasonClasses(season, db, normalizeCategory).length >= 2);
  }

  function getGeneralScoringConfig(season, db) {
    const fallbackPoints = parsePointsInput(db?.points, DEFAULT_POINTS);
    const fallbackPole = Boolean(db?.pole);
    const fallbackFast = Boolean(db?.fast);
    const cfg = season?.generalScoring;
    if (cfg && typeof cfg === 'object') {
      return {
        points: parsePointsInput(cfg.points, fallbackPoints),
        pole: cfg.pole !== undefined ? Boolean(cfg.pole) : fallbackPole,
        fast: cfg.fast !== undefined ? Boolean(cfg.fast) : fallbackFast
      };
    }
    return {
      points: fallbackPoints,
      pole: fallbackPole,
      fast: fallbackFast
    };
  }

  function getClassScoringConfig(season, classId, db, normalizeCategory) {
    const generalFallback = getGeneralScoringConfig(season, db);
    const target = String(classId || '').trim();
    const targetUpper = target.toUpperCase();
    const map = season?.classScoring;
    let cfg = map && typeof map === 'object' ? map[target] : null;
    if (!cfg && map && typeof map === 'object') {
      const matchedKey = Object.keys(map).find(k =>
        k === target || k.toUpperCase() === targetUpper || normalizeClassId(k) === normalizeClassId(target)
      );
      if (matchedKey) cfg = map[matchedKey];
    }
    if (cfg && typeof cfg === 'object') {
      return {
        points: parsePointsInput(cfg.points, generalFallback.points),
        pole: cfg.pole !== undefined ? Boolean(cfg.pole) : generalFallback.pole,
        fast: cfg.fast !== undefined ? Boolean(cfg.fast) : generalFallback.fast
      };
    }
    return {
      points: generalFallback.points,
      pole: generalFallback.pole,
      fast: generalFallback.fast
    };
  }

  function pointsForScoring(position, scoring, pole = false, fast = false, options = {}) {
    const dnf = Boolean(options?.dnf);
    const penalty = Math.max(0, Number(options?.penaltyPoints || 0) || 0);
    let total = 0;
    if (!dnf) {
      const pos = Number(position) || 0;
      if (pos >= 1) {
        const ptsArr = parsePointsInput(scoring?.points, DEFAULT_POINTS);
        total += Number(ptsArr[pos - 1] || 0);
      }
    }
    if (scoring?.pole && pole) total += 1;
    if (scoring?.fast && fast && !dnf) total += 1;
    return Math.max(0, total - penalty);
  }

  function maxPointsPerRoundForScoring(scoring) {
    const ptsArr = parsePointsInput(scoring?.points, DEFAULT_POINTS);
    const topPos = ptsArr.length ? Math.max(0, ...ptsArr.map(Number)) : 0;
    return topPos + (scoring?.pole ? 1 : 0) + (scoring?.fast ? 1 : 0);
  }

  function matchClassId(classes, candidate) {
    if (!candidate) return null;
    const raw = String(candidate).trim();
    if (!raw) return null;
    const upper = raw.toUpperCase();
    const norm = normalizeClassId(raw);
    const found = classes.find(c => c.id === raw || c.id.toUpperCase() === upper || normalizeClassId(c.id) === norm);
    return found ? found.id : null;
  }

  /**
   * Resolves a driver's class in a multiclass season.
   * When preserveHistorical=true and explicitClass is provided (e.g. from a past race result),
   * preserves the recorded historical class even if the driver was later reclassified!
   */
  function resolveDriverClassInSeason(season, driverId, driverObj, explicitClass, normalizeCategory, db, preserveHistorical = true) {
    const classes = normalizeSeasonClasses(season, db, normalizeCategory);
    if (!classes.length) return null;

    if (explicitClass) {
      const matched = matchClassId(classes, explicitClass);
      if (matched) return matched;
      if (preserveHistorical) return String(explicitClass).trim();
    }
    if (season?.driverClasses && driverId && season.driverClasses[driverId]) {
      const assigned = matchClassId(classes, season.driverClasses[driverId]);
      if (assigned) return assigned;
    }
    // Legacy compatibility if season classes happen to match driver vehicle category IDs
    if (driverObj?.category) {
      const dMatched = matchClassId(classes, driverObj.category);
      if (dMatched) return dMatched;
    }
    return classes[0].id;
  }

  /**
   * Computes dual independent race results (overall + per-class) from a single official finishing order.
   * - Respects DNF (finishers rank ahead of DNFs; DNFs score 0 position points and earn no wins/podiums).
   * - Respects penaltyPoints (generalPenalty / classPenalty / penaltyPoints).
   * - Never sums overall points and class points together.
   * - Keeps vehicle category (`category`) independent of driver level class (`classId`).
   */
  function computeRaceClassPositionsAndPoints(entries, season, db, normalizeCategory, getDriver) {
    const list = Array.isArray(entries) ? entries.slice() : [];
    const multiclass = isMulticlassSeason(season, db, normalizeCategory);
    const generalScoring = getGeneralScoringConfig(season, db);
    const seasonVehicleCat = normCat(season?.category || 'GT', normalizeCategory);

    const sorted = list
      .map((entry, idx) => ({
        ...entry,
        _origIdx: idx,
        dnf: Boolean(entry.dnf),
        position: Number(entry.position) || (idx + 1),
        penaltyPoints: Math.max(0, Number(entry.penaltyPoints || 0) || 0)
      }))
      .sort((a, b) => Number(a.dnf) - Number(b.dnf) || a.position - b.position || a._origIdx - b._origIdx);

    if (!multiclass) {
      return sorted
        .map(entry => {
          const pts = pointsForScoring(entry.position, generalScoring, Boolean(entry.pole), Boolean(entry.fast), {
            dnf: entry.dnf,
            penaltyPoints: entry.penaltyPoints
          });
          const cat = normCat(season?.category || entry.category || seasonVehicleCat, normalizeCategory);
          return {
            ...entry,
            points: pts,
            category: cat,
            classId: null,
            classPosition: entry.position,
            classPoints: pts,
            classPole: Boolean(entry.pole)
          };
        })
        .sort((a, b) => a._origIdx - b._origIdx)
        .map(({ _origIdx, ...rest }) => rest);
    }

    const classes = normalizeSeasonClasses(season, db, normalizeCategory);
    const classCounters = new Map();
    const enriched = sorted.map(entry => {
      const dObj = typeof getDriver === 'function' ? getDriver(entry.driverId) : null;
      // Only treat entry.category as explicitClass if entry.classId is missing AND it matches a season class (legacy migration)
      const legacyExplicit = (!entry.classId && entry.category && matchClassId(classes, entry.category)) ? entry.category : null;
      const explicitClass = entry.classId || legacyExplicit || null;
      const classId = resolveDriverClassInSeason(season, entry.driverId, dObj, explicitClass, normalizeCategory, db, true);

      const classPos = (classCounters.get(classId) || 0) + 1;
      classCounters.set(classId, classPos);

      const overallPole = Boolean(entry.pole);
      const classPole = entry.classPole !== undefined ? Boolean(entry.classPole) : overallPole;
      const fast = Boolean(entry.fast);
      const genPenalty = entry.generalPenalty !== undefined ? Math.max(0, Number(entry.generalPenalty) || 0) : entry.penaltyPoints;
      const clsPenalty = entry.classPenalty !== undefined ? Math.max(0, Number(entry.classPenalty) || 0) : entry.penaltyPoints;

      const overallPoints = pointsForScoring(entry.position, generalScoring, overallPole, fast, {
        dnf: entry.dnf,
        penaltyPoints: genPenalty
      });
      const classScoring = getClassScoringConfig(season, classId, db, normalizeCategory);
      const classPoints = pointsForScoring(classPos, classScoring, classPole, fast, {
        dnf: entry.dnf,
        penaltyPoints: clsPenalty
      });

      const vehicleCategory = entry.vehicleCategory
        ? normCat(entry.vehicleCategory, normalizeCategory)
        : seasonVehicleCat;

      return {
        ...entry,
        category: vehicleCategory,
        vehicleCategory,
        classId,
        points: overallPoints,
        pole: overallPole,
        classPosition: classPos,
        classPoints,
        classPole
      };
    });

    return enriched
      .sort((a, b) => a._origIdx - b._origIdx)
      .map(({ _origIdx, ...rest }) => rest);
  }

  function emptyStats() {
    return { points: 0, starts: 0, wins: 0, podiums: 0, poles: 0, fast: 0, dnfs: 0, bestFinish: Infinity };
  }

  function compareStandingsEntries(a, b) {
    const sa = a._s || emptyStats();
    const sb = b._s || emptyStats();
    return (
      (Number(sb.points) || 0) - (Number(sa.points) || 0) ||
      (Number(sb.wins) || 0) - (Number(sa.wins) || 0) ||
      (Number(sb.podiums) || 0) - (Number(sa.podiums) || 0) ||
      (Number(sa.bestFinish) || Infinity) - (Number(sb.bestFinish) || Infinity) ||
      (Number(sb.starts) || 0) - (Number(sa.starts) || 0) ||
      String(a.name || '').localeCompare(String(b.name || ''))
    );
  }

  function computeClassSeasonStats(season, classId, races, drivers, normalizeRaceResults, normalizeCategory, db) {
    const classes = normalizeSeasonClasses(season, db, normalizeCategory);
    const cid = matchClassId(classes, classId) || String(classId || '').trim();
    const out = {};
    (drivers || []).forEach(d => {
      if (d?.id) out[d.id] = emptyStats();
    });
    (races || []).forEach(r => {
      const results = typeof normalizeRaceResults === 'function' ? normalizeRaceResults(r) : (r?.results || []);
      results.forEach(x => {
        const entryClass = x.classId ? (matchClassId(classes, x.classId) || String(x.classId).trim()) : null;
        if (entryClass !== cid) return;
        if (!out[x.driverId]) out[x.driverId] = emptyStats();
        const st = out[x.driverId];
        const isDnf = Boolean(x.dnf);
        const cPos = Number(x.classPosition || x.position) || 0;
        const cPts = x.classPoints !== undefined ? Number(x.classPoints) : Number(x.points || 0);
        const cPole = x.classPole !== undefined ? Boolean(x.classPole) : Boolean(x.pole);
        st.starts += 1;
        st.points += cPts;
        if (isDnf) {
          st.dnfs += 1;
        } else {
          if (cPos === 1) st.wins += 1;
          if (cPos > 0 && cPos <= 3) st.podiums += 1;
          if (cPos > 0 && cPos < st.bestFinish) st.bestFinish = cPos;
        }
        if (cPole) st.poles += 1;
        if (x.fast && !isDnf) st.fast += 1;
      });
    });
    return out;
  }

  function assignDriverToClass(driverClasses, driverId, classId) {
    const next = { ...(driverClasses && typeof driverClasses === 'object' ? driverClasses : {}) };
    if (!driverId) return next;
    if (!classId) {
      delete next[driverId];
    } else {
      next[driverId] = String(classId).trim();
    }
    return next;
  }

  function removeDriverFromClasses(driverClasses, driverId) {
    const next = { ...(driverClasses && typeof driverClasses === 'object' ? driverClasses : {}) };
    if (driverId) delete next[driverId];
    return next;
  }

  function getClassRosters(classes, driverClasses, allDrivers) {
    const ordered = (Array.isArray(classes) && classes.length ? classes : DEFAULT_MULTICLASS_CLASSES)
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const rosters = {};
    ordered.forEach(c => { rosters[c.id] = []; });
    const assignedIds = new Set();
    const map = driverClasses && typeof driverClasses === 'object' ? driverClasses : {};
    const driversList = Array.isArray(allDrivers) ? allDrivers : [];

    driversList.forEach(d => {
      if (!d || !d.id || assignedIds.has(d.id)) return;
      const rawCid = map[d.id];
      const matched = rawCid ? matchClassId(ordered, rawCid) : null;
      if (matched && rosters[matched]) {
        rosters[matched].push(d);
        assignedIds.add(d.id);
      }
    });

    const unassigned = driversList.filter(d => d && d.id && !assignedIds.has(d.id));
    return { classes: ordered, rosters, unassigned, assignedIds: Array.from(assignedIds) };
  }

  function validateExclusiveDriverClasses(season, db, normalizeCategory) {
    const classes = normalizeSeasonClasses(season, db, normalizeCategory);
    const seen = new Map();
    const duplicates = [];
    const map = season?.driverClasses && typeof season.driverClasses === 'object' ? season.driverClasses : {};
    Object.entries(map).forEach(([driverId, cid]) => {
      if (!cid) return;
      const matched = matchClassId(classes, cid) || String(cid);
      if (seen.has(driverId) && seen.get(driverId) !== matched) {
        duplicates.push(driverId);
      }
      seen.set(driverId, matched);
    });
    return { ok: duplicates.length === 0, duplicates };
  }

  function getClassDriversInSeason(season, classId, seasonDrivers, races, normalizeRaceResults, normalizeCategory, db) {
    const classes = normalizeSeasonClasses(season, db, normalizeCategory);
    const cid = matchClassId(classes, classId) || String(classId || '').trim();
    const map = new Map();
    const byId = new Map((seasonDrivers || []).map(d => [d.id, d]));
    const explicitMap = season?.driverClasses && typeof season.driverClasses === 'object' ? season.driverClasses : {};

    // 1. Enrolled drivers whose assigned class in this season is strictly cid
    (seasonDrivers || []).forEach(d => {
      if (!d || !d.id) return;
      const assigned = resolveDriverClassInSeason(season, d.id, d, null, normalizeCategory, db, false);
      if (assigned === cid) map.set(d.id, d);
    });

    // 2. Include drivers from races in cid ONLY if they are not currently assigned to a different class
    (races || []).forEach(r => {
      const results = typeof normalizeRaceResults === 'function' ? normalizeRaceResults(r) : (r?.results || []);
      results.forEach(x => {
        const entryClass = x.classId ? (matchClassId(classes, x.classId) || String(x.classId).trim()) : null;
        if (entryClass !== cid) return;
        const currentAssigned = explicitMap[x.driverId] ? matchClassId(classes, explicitMap[x.driverId]) : null;
        if (currentAssigned && currentAssigned !== cid) return;
        if (byId.has(x.driverId)) {
          map.set(x.driverId, byId.get(x.driverId));
        }
      });
    });

    return Array.from(map.values());
  }

  function computeClassStandings(season, classId, seasonDrivers, races, normalizeRaceResults, normalizeCategory, db) {
    const classes = normalizeSeasonClasses(season, db, normalizeCategory);
    const cid = matchClassId(classes, classId) || String(classId || '').trim();
    const classDrivers = getClassDriversInSeason(season, cid, seasonDrivers, races, normalizeRaceResults, normalizeCategory, db);
    const statsMap = computeClassSeasonStats(season, cid, races, classDrivers, normalizeRaceResults, normalizeCategory, db);
    return classDrivers
      .map(d => ({
        ...d,
        _classId: cid,
        _s: statsMap[d.id] || emptyStats()
      }))
      .sort(compareStandingsEntries);
  }

  function computeMulticlassChampions(season, isComplete, overallStandings, classStandingsFn, teamStandingsFn, normalizeCategory, db) {
    const result = {
      general: null,
      classes: [],
      team: null
    };
    if (!season || !isComplete) return result;
    const cType = season.champType || 'both';
    if (cType !== 'teams') {
      const genList = Array.isArray(overallStandings) ? overallStandings : [];
      result.general = genList.filter(x => (x._s?.starts || 0) > 0)[0] || null;
      if (isMulticlassSeason(season, db, normalizeCategory)) {
        const classes = normalizeSeasonClasses(season, db, normalizeCategory);
        result.classes = classes.map(cls => {
          const list = typeof classStandingsFn === 'function' ? classStandingsFn(cls.id) : [];
          const champ = (list || []).filter(x => (x._s?.starts || 0) > 0)[0] || null;
          return { classId: cls.id, categoryId: cls.id, classObj: cls, champion: champ };
        });
      }
    }
    if (cType !== 'individual' && typeof teamStandingsFn === 'function') {
      const tList = teamStandingsFn() || [];
      result.team = tList.filter(x => (x._s?.starts || 0) > 0)[0] || null;
    }
    return result;
  }

  /**
   * Optional helper to suggest driver classes based on rating, experience, or historical results.
   * Never imposes hardcoded rating thresholds:
   * - mode='proportional' (default): distributes drivers evenly across configured classes in presentation order.
   * - mode='thresholds': applies explicit minScore thresholds configured by the administrator per class.
   */
  function suggestDriverClasses(driversWithMetrics, classes, options = {}) {
    const orderedClasses = (Array.isArray(classes) ? classes.slice() : []).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const result = {};
    if (!orderedClasses.length || !Array.isArray(driversWithMetrics) || !driversWithMetrics.length) {
      return result;
    }
    const mode = options.mode === 'thresholds' ? 'thresholds' : 'proportional';
    const thresholds = options.thresholds && typeof options.thresholds === 'object' ? options.thresholds : {};

    const ranked = driversWithMetrics
      .map(item => ({
        driverId: item.driverId || item.id,
        score: Number(item.score) || 0,
        tieBreaker: Number(item.tieBreaker) || 0,
        name: String(item.name || '')
      }))
      .sort((a, b) => b.score - a.score || b.tieBreaker - a.tieBreaker || a.name.localeCompare(b.name));

    if (mode === 'thresholds') {
      const lastClassId = orderedClasses[orderedClasses.length - 1].id;
      ranked.forEach(item => {
        let chosen = lastClassId;
        for (let i = 0; i < orderedClasses.length; i++) {
          const cls = orderedClasses[i];
          const minVal = thresholds[cls.id];
          if (minVal !== undefined && minVal !== '' && Number.isFinite(Number(minVal))) {
            if (item.score >= Number(minVal)) {
              chosen = cls.id;
              break;
            }
          } else if (i === orderedClasses.length - 1) {
            chosen = cls.id;
          }
        }
        result[item.driverId] = chosen;
      });
      return result;
    }

    // Proportional grouping across configured classes (no arbitrary rating thresholds)
    const n = ranked.length;
    const k = orderedClasses.length;
    ranked.forEach((item, idx) => {
      const bucket = Math.min(k - 1, Math.floor((idx * k) / n));
      result[item.driverId] = orderedClasses[bucket].id;
    });
    return result;
  }

  return {
    DEFAULT_POINTS,
    DEFAULT_MULTICLASS_CLASSES,
    DEFAULT_LEVEL_PRESETS,
    parsePointsInput,
    formatPointsInput,
    normalizeClassId,
    normalizeHexColor,
    normalizeSeasonClasses,
    getSeasonClasses,
    getSeasonClassObject,
    isMulticlassSeason,
    getGeneralScoringConfig,
    getClassScoringConfig,
    pointsForScoring,
    maxPointsPerRoundForScoring,
    resolveDriverClassInSeason,
    assignDriverToClass,
    removeDriverFromClasses,
    getClassRosters,
    validateExclusiveDriverClasses,
    computeRaceClassPositionsAndPoints,
    compareStandingsEntries,
    computeClassSeasonStats,
    getClassDriversInSeason,
    computeClassStandings,
    computeMulticlassChampions,
    suggestDriverClasses
  };
});
