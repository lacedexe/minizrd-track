(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MiniZRDMulticlass = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  const DEFAULT_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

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

  function normCat(value, normalizeCategory) {
    if (typeof normalizeCategory === 'function') return normalizeCategory(value);
    const v = String(value || 'GT').trim().toUpperCase().replace(/[\s/-]+/g, '_');
    return v || 'GT';
  }

  function getSeasonClasses(season, normalizeCategory) {
    if (!season) return ['GT'];
    if (season.multiclass && Array.isArray(season.categories)) {
      const unique = [];
      season.categories.forEach(c => {
        const id = normCat(c, normalizeCategory);
        if (id && !unique.includes(id)) unique.push(id);
      });
      if (unique.length >= 2) return unique;
    }
    return [normCat(season.category || 'GT', normalizeCategory)];
  }

  function isMulticlassSeason(season, normalizeCategory) {
    return Boolean(season && season.multiclass && getSeasonClasses(season, normalizeCategory).length >= 2);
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
    const fallbackPoints = parsePointsInput(db?.points, DEFAULT_POINTS);
    const fallbackPole = Boolean(db?.pole);
    const fallbackFast = Boolean(db?.fast);
    const cid = normCat(classId, normalizeCategory);
    const map = season?.classScoring;
    let cfg = map && typeof map === 'object' ? map[cid] : null;
    if (!cfg && map && typeof map === 'object') {
      const matchedKey = Object.keys(map).find(k => normCat(k, normalizeCategory) === cid);
      if (matchedKey) cfg = map[matchedKey];
    }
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

  function pointsForScoring(position, scoring, pole = false, fast = false) {
    const pos = Math.max(1, Number(position) || 0);
    if (!Number(position) || Number(position) < 1) return 0;
    const ptsArr = parsePointsInput(scoring?.points, DEFAULT_POINTS);
    let total = Number(ptsArr[pos - 1] || 0);
    if (scoring?.pole && pole) total += 1;
    if (scoring?.fast && fast) total += 1;
    return total;
  }

  function maxPointsPerRoundForScoring(scoring) {
    const ptsArr = parsePointsInput(scoring?.points, DEFAULT_POINTS);
    const topPos = ptsArr.length ? Math.max(0, ...ptsArr.map(Number)) : 0;
    return topPos + (scoring?.pole ? 1 : 0) + (scoring?.fast ? 1 : 0);
  }

  function resolveDriverClassInSeason(season, driverId, driverObj, explicitClass, normalizeCategory) {
    const classes = getSeasonClasses(season, normalizeCategory);
    if (!isMulticlassSeason(season, normalizeCategory)) {
      return classes[0] || normCat(season?.category || 'GT', normalizeCategory);
    }
    if (explicitClass) {
      const exp = normCat(explicitClass, normalizeCategory);
      if (classes.includes(exp)) return exp;
    }
    if (season?.driverClasses && driverId && season.driverClasses[driverId]) {
      const assigned = normCat(season.driverClasses[driverId], normalizeCategory);
      if (classes.includes(assigned)) return assigned;
    }
    if (driverObj?.category) {
      const dCat = normCat(driverObj.category, normalizeCategory);
      if (classes.includes(dCat)) return dCat;
    }
    if (Array.isArray(driverObj?.categories)) {
      for (const raw of driverObj.categories) {
        const c = normCat(raw, normalizeCategory);
        if (classes.includes(c)) return c;
      }
    }
    return classes[0];
  }

  function computeRaceClassPositionsAndPoints(entries, season, db, normalizeCategory, getDriver) {
    const list = Array.isArray(entries) ? entries.slice() : [];
    const multiclass = isMulticlassSeason(season, normalizeCategory);
    const generalScoring = getGeneralScoringConfig(season, db);
    const defaultCat = normCat(season?.category || 'GT', normalizeCategory);

    // Sort a copy by overall position ascending to derive exact class positions
    const sorted = list
      .map((entry, idx) => ({
        ...entry,
        _origIdx: idx,
        position: Number(entry.position) || (idx + 1)
      }))
      .sort((a, b) => a.position - b.position || a._origIdx - b._origIdx);

    if (!multiclass) {
      return sorted
        .map(entry => {
          const pts = pointsForScoring(entry.position, generalScoring, Boolean(entry.pole), Boolean(entry.fast));
          const cat = normCat(season?.category || entry.category || defaultCat, normalizeCategory);
          return {
            ...entry,
            points: pts,
            category: cat,
            classId: cat,
            classPosition: entry.position,
            classPoints: pts,
            classPole: Boolean(entry.pole)
          };
        })
        .sort((a, b) => a._origIdx - b._origIdx)
        .map(({ _origIdx, ...rest }) => rest);
    }

    const classCounters = new Map();
    const enriched = sorted.map(entry => {
      const dObj = typeof getDriver === 'function' ? getDriver(entry.driverId) : null;
      const explicitClass = entry.classId || (entry.category && getSeasonClasses(season, normalizeCategory).includes(normCat(entry.category, normalizeCategory)) ? entry.category : null);
      const classId = resolveDriverClassInSeason(season, entry.driverId, dObj, explicitClass, normalizeCategory);
      const classPos = (classCounters.get(classId) || 0) + 1;
      classCounters.set(classId, classPos);

      const overallPole = Boolean(entry.pole);
      const classPole = entry.classPole !== undefined ? Boolean(entry.classPole) : overallPole;
      const fast = Boolean(entry.fast);

      const overallPoints = pointsForScoring(entry.position, generalScoring, overallPole, fast);
      const classScoring = getClassScoringConfig(season, classId, db, normalizeCategory);
      const classPoints = pointsForScoring(classPos, classScoring, classPole, fast);

      return {
        ...entry,
        category: classId,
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
    return { points: 0, starts: 0, wins: 0, podiums: 0, poles: 0, fast: 0 };
  }

  function computeClassSeasonStats(season, classId, races, drivers, normalizeRaceResults, normalizeCategory) {
    const cid = normCat(classId, normalizeCategory);
    const out = {};
    (drivers || []).forEach(d => {
      if (d?.id) out[d.id] = emptyStats();
    });
    (races || []).forEach(r => {
      const results = typeof normalizeRaceResults === 'function' ? normalizeRaceResults(r) : (r?.results || []);
      results.forEach(x => {
        const entryClass = normCat(x.classId || x.category || season?.category || 'GT', normalizeCategory);
        if (entryClass !== cid) return;
        if (!out[x.driverId]) out[x.driverId] = emptyStats();
        const st = out[x.driverId];
        const cPos = Number(x.classPosition || x.position) || 0;
        const cPts = x.classPoints !== undefined ? Number(x.classPoints) : Number(x.points || 0);
        const cPole = x.classPole !== undefined ? Boolean(x.classPole) : Boolean(x.pole);
        st.starts += 1;
        st.points += cPts;
        if (cPos === 1) st.wins += 1;
        if (cPos > 0 && cPos <= 3) st.podiums += 1;
        if (cPole) st.poles += 1;
        if (x.fast) st.fast += 1;
      });
    });
    return out;
  }

  function getClassDriversInSeason(season, classId, seasonDrivers, races, normalizeRaceResults, normalizeCategory) {
    const cid = normCat(classId, normalizeCategory);
    const map = new Map();
    const byId = new Map((seasonDrivers || []).map(d => [d.id, d]));

    (seasonDrivers || []).forEach(d => {
      const assigned = resolveDriverClassInSeason(season, d.id, d, null, normalizeCategory);
      if (assigned === cid) map.set(d.id, d);
    });

    (races || []).forEach(r => {
      const results = typeof normalizeRaceResults === 'function' ? normalizeRaceResults(r) : (r?.results || []);
      results.forEach(x => {
        const entryClass = normCat(x.classId || x.category || season?.category || 'GT', normalizeCategory);
        if (entryClass === cid && byId.has(x.driverId)) {
          map.set(x.driverId, byId.get(x.driverId));
        }
      });
    });

    return Array.from(map.values());
  }

  function computeClassStandings(season, classId, seasonDrivers, races, normalizeRaceResults, normalizeCategory) {
    const cid = normCat(classId, normalizeCategory);
    const classDrivers = getClassDriversInSeason(season, cid, seasonDrivers, races, normalizeRaceResults, normalizeCategory);
    const statsMap = computeClassSeasonStats(season, cid, races, classDrivers, normalizeRaceResults, normalizeCategory);
    return classDrivers
      .map(d => ({
        ...d,
        _classId: cid,
        _s: statsMap[d.id] || emptyStats()
      }))
      .sort((a, b) =>
        b._s.points - a._s.points ||
        b._s.wins - a._s.wins ||
        b._s.podiums - a._s.podiums ||
        b._s.starts - a._s.starts ||
        String(a.name || '').localeCompare(String(b.name || ''))
      );
  }

  function computeMulticlassChampions(season, isComplete, overallStandings, classStandingsFn, teamStandingsFn, normalizeCategory) {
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
      if (isMulticlassSeason(season, normalizeCategory)) {
        const classes = getSeasonClasses(season, normalizeCategory);
        result.classes = classes.map(cid => {
          const list = typeof classStandingsFn === 'function' ? classStandingsFn(cid) : [];
          const champ = (list || []).filter(x => (x._s?.starts || 0) > 0)[0] || null;
          return { categoryId: cid, champion: champ };
        });
      }
    }
    if (cType !== 'individual' && typeof teamStandingsFn === 'function') {
      const tList = teamStandingsFn() || [];
      result.team = tList.filter(x => (x._s?.starts || 0) > 0)[0] || null;
    }
    return result;
  }

  return {
    DEFAULT_POINTS,
    parsePointsInput,
    formatPointsInput,
    getSeasonClasses,
    isMulticlassSeason,
    getGeneralScoringConfig,
    getClassScoringConfig,
    pointsForScoring,
    maxPointsPerRoundForScoring,
    resolveDriverClassInSeason,
    computeRaceClassPositionsAndPoints,
    computeClassSeasonStats,
    getClassDriversInSeason,
    computeClassStandings,
    computeMulticlassChampions
  };
});
