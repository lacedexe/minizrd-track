(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RaceCoreForecastEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FACTOR_DEFS = Object.freeze([
    { key: 'qualifyingScore', label: 'Resultados de clasificación', baseWeight: 0.22 },
    { key: 'categoryRatingScore', label: 'Rating por categoría', baseWeight: 0.17 },
    { key: 'recentFormScore', label: 'Rendimiento en últimas carreras', baseWeight: 0.15 },
    { key: 'historicalScore', label: 'Resultados históricos', baseWeight: 0.10 },
    { key: 'championshipScore', label: 'Posición en el campeonato', baseWeight: 0.10 },
    { key: 'winsPodiumsScore', label: 'Historial de victorias y podios', baseWeight: 0.08 },
    { key: 'generalRatingScore', label: 'Rating general', baseWeight: 0.07 },
    { key: 'consistencyScore', label: 'Regularidad de resultados', baseWeight: 0.06 },
    { key: 'trackScore', label: 'Rendimiento en el circuito', baseWeight: 0.05 }
  ]);

  const RECENT_DECAY = Object.freeze([1.0, 0.82, 0.66, 0.52, 0.40]);

  function clamp(value, min = 0, max = 1) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  function average(values) {
    if (!Array.isArray(values) || !values.length) return 0;
    return values.reduce((sum, v) => sum + (Number(v) || 0), 0) / values.length;
  }

  function round1(value) {
    return Math.round((Number(value) || 0) * 10) / 10;
  }

  function normalizePosScore(position, fieldSize, dnf = false) {
    const f = Math.max(2, Number(fieldSize) || 2);
    const pos = Math.max(1, Number(position) || f);
    if (dnf) {
      return clamp(0.12 * (1 - Math.min(pos - 1, f - 1) / Math.max(1, f - 1)), 0.02, 0.14);
    }
    if (f <= 1) return 1;
    return clamp(1 - (pos - 1) / (f - 1), 0.05, 1);
  }

  /**
   * Plackett-Luce exact top-1 / top-3 probability model with largest-remainder integer rounding.
   */
  function computePlackettLuceProbabilities(items, temperature = 0.18) {
    const list = Array.isArray(items) ? items : [];
    const n = list.length;
    if (!n) return [];

    const tau = Math.max(0.05, Number(temperature) || 0.18);
    const maxScore = Math.max(...list.map(x => Number(x.score) || 0));
    const weights = list.map(x => Math.exp(((Number(x.score) || 0) - maxScore) / tau));
    const totalW = weights.reduce((s, w) => s + w, 0) || 1;

    const exactTop = Math.min(n, 24);
    const orderedIdx = list
      .map((_, idx) => idx)
      .sort((a, b) => weights[b] - weights[a] || a - b);
    const activeIdxSet = new Set(orderedIdx.slice(0, exactTop));
    const exactIndices = orderedIdx.slice(0, exactTop);
    const subsetW = exactIndices.reduce((s, idx) => s + weights[idx], 0) || totalW;

    const raw = list.map((item, i) => {
      const wi = weights[i];
      const pWin = wi / totalW;

      if (n <= 3) {
        return {
          id: item.id,
          winExact: pWin * 100,
          podiumExact: 100,
          score: Number(item.score) || 0
        };
      }

      if (n > 24 && !activeIdxSet.has(i)) {
        const tailScale = Math.min(1, pWin * 2.75);
        return {
          id: item.id,
          winExact: pWin * 100,
          podiumExact: clamp(tailScale, pWin, 0.99) * 100,
          score: Number(item.score) || 0
        };
      }

      const poolIndices = n <= 24 ? list.map((_, k) => k) : exactIndices;
      const denomPool = n <= 24 ? totalW : subsetW;
      const poolShare = n <= 24 ? 1 : (subsetW / totalW);

      let p2 = 0;
      let p3 = 0;
      for (let ai = 0; ai < poolIndices.length; ai++) {
        const a = poolIndices[ai];
        if (a === i) continue;
        const wa = weights[a];
        const remAfterA = denomPool - wa;
        if (remAfterA <= 0) continue;
        const pAFirst = wa / denomPool;
        p2 += pAFirst * (wi / remAfterA);

        for (let bi = 0; bi < poolIndices.length; bi++) {
          const b = poolIndices[bi];
          if (b === i || b === a) continue;
          const wb = weights[b];
          const remAfterAB = remAfterA - wb;
          if (remAfterAB <= 0) continue;
          p3 += pAFirst * (wb / remAfterA) * (wi / remAfterAB);
        }
      }

      const pPodium = clamp(pWin + (p2 + p3) * poolShare, pWin, 1);
      return {
        id: item.id,
        winExact: pWin * 100,
        podiumExact: pPodium * 100,
        score: Number(item.score) || 0
      };
    });

    // Largest-remainder rounding so integer winProbability sums strictly to 100%
    const floors = raw.map(r => Math.floor(r.winExact));
    let remainder = Math.max(0, 100 - floors.reduce((s, v) => s + v, 0));
    const order = raw
      .map((r, idx) => ({ idx, frac: r.winExact - floors[idx], score: r.score }))
      .sort((a, b) => b.frac - a.frac || b.score - a.score || a.idx - b.idx);
    for (let k = 0; k < remainder; k++) {
      floors[order[k % order.length].idx] += 1;
    }

    return raw.map((r, idx) => {
      const winProb = Math.max(0, Math.min(100, floors[idx]));
      const rawPod = n <= 3 ? 100 : Math.round(r.podiumExact);
      const podProb = Math.max(winProb, Math.min(100, rawPod));
      return {
        id: r.id,
        winProbability: winProb,
        winProbabilityExact: round1(r.winExact),
        podiumProbability: podProb,
        podiumProbabilityExact: round1(r.podiumExact)
      };
    });
  }

  function evaluateDriverFactors(entry, context) {
    const fieldCount = Math.max(2, Number(context.participantsCount) || 2);
    const completedRounds = Math.max(0, Number(context.season?.completedRounds) || 0);
    const hasQualifyingPublished = Boolean(context.hasQualifying);

    const hist = Array.isArray(entry.historicalResults) ? entry.historicalResults : [];
    const recent = Array.isArray(entry.recentResults) ? entry.recentResults : [];
    const trackRes = Array.isArray(entry.trackResults) ? entry.trackResults : [];
    const summary = entry.careerSummary || {};

    const starts = Math.max(hist.length, Number(summary.starts) || 0);
    const wins = Number(summary.wins) || 0;
    const podiums = Number(summary.podiums) || 0;
    const poles = Number(summary.poles) || 0;
    const dnfs = hist.filter(x => x && x.dnf).length;
    const finishPositions = hist.filter(x => x && !x.dnf && Number(x.position) > 0).map(x => Number(x.position));
    const avgFinish = finishPositions.length ? average(finishPositions) : null;

    const available = {};
    const weights = {};

    // 1. Qualifying
    const qPos = Number(entry.qualifyingPosition) || 0;
    if (hasQualifyingPublished && qPos > 0) {
      const qScore = fieldCount > 1 ? clamp(1 - (qPos - 1) / (fieldCount - 1), 0.04, 1) : 1;
      available.qualifyingScore = qScore;
      weights.qualifyingScore = 0.22;
    }

    // 2. Category Rating
    const catRating = Math.max(0, Number(entry.categoryRating) || 0);
    if (catRating > 0) {
      available.categoryRatingScore = clamp(catRating / 99, 0.05, 1);
      weights.categoryRatingScore = 0.17;
    }

    // 3. Recent Form (last up to 5 races with exponential recency decay + trend + DNF penalty)
    if (recent.length > 0) {
      let wSum = 0;
      let valSum = 0;
      const recentScores = recent.slice(0, 5).map((r, idx) => {
        const w = RECENT_DECAY[idx] || 0.35;
        const sc = normalizePosScore(r.position, r.fieldSize || fieldCount, Boolean(r.dnf));
        wSum += w;
        valSum += sc * w;
        return sc;
      });
      const baseRecent = wSum > 0 ? valSum / wSum : 0.5;
      let trendBoost = 0;
      if (recentScores.length >= 2) {
        const newest = recentScores[0];
        const olderAvg = average(recentScores.slice(1));
        trendBoost = clamp((newest - olderAvg) * 0.22, -0.06, 0.07);
      }
      available.recentFormScore = clamp(baseRecent + trendBoost, 0.04, 1);
      weights.recentFormScore = 0.15;
    }

    // 4. Historical Results in Category/Org (Bayesian stabilized for < 3 starts)
    if (hist.length > 0 || starts > 0) {
      const rawHist = hist.length
        ? average(hist.map(r => normalizePosScore(r.position, r.fieldSize || fieldCount, Boolean(r.dnf))))
        : clamp(0.45 + 0.35 * ((wins * 2 + podiums) / Math.max(1, starts * 2)), 0.1, 0.9);
      const sampleTrust = Math.min(1, starts / 3);
      available.historicalScore = clamp(sampleTrust * rawHist + (1 - sampleTrust) * 0.52, 0.05, 1);
      weights.historicalScore = 0.10;
    }

    // 5. Current Championship Position & Points Ratio
    if (completedRounds > 0 && Number(entry.championshipRank) > 0) {
      const rankN = Math.max(2, Number(context.standingsCount) || fieldCount);
      const rankScore = clamp(1 - (Number(entry.championshipRank) - 1) / (rankN - 1), 0.04, 1);
      const leaderPts = Math.max(0, Number(context.leaderPoints) || 0);
      const ptsRatio = leaderPts > 0 ? clamp((Number(entry.championshipPoints) || 0) / leaderPts, 0, 1) : 0.5;
      available.championshipScore = clamp(0.55 * rankScore + 0.45 * ptsRatio, 0.04, 1);
      weights.championshipScore = 0.10;
    }

    // 6. Wins & Podiums History (Bayesian smoothed)
    if (starts > 0) {
      const winRate = wins / (starts + 2);
      const podRate = podiums / (starts + 2);
      const poleRate = poles / (starts + 2);
      available.winsPodiumsScore = clamp(0.46 * winRate + 0.38 * podRate + 0.16 * poleRate, 0.02, 1);
      weights.winsPodiumsScore = 0.08;
    }

    // 7. General Rating (cross-category context, slightly reduced weight when category history is absent to avoid overconfidence)
    const genRating = Math.max(0, Number(entry.generalRating) || 0);
    if (genRating > 0) {
      available.generalRatingScore = clamp(genRating / 99, 0.05, 1);
      weights.generalRatingScore = starts > 0 ? 0.07 : 0.09;
    }

    // 8. Regularity / Consistency (requires >= 2 starts)
    if (hist.length >= 2) {
      const nonDnfPositions = hist.map(r => (r.dnf ? (Number(r.fieldSize) || fieldCount) : (Number(r.position) || fieldCount)));
      const meanPos = average(nonDnfPositions);
      const variance = average(nonDnfPositions.map(p => Math.pow(p - meanPos, 2)));
      const stdDev = Math.sqrt(variance);
      const avgField = Math.max(3, average(hist.map(r => Number(r.fieldSize) || fieldCount)));
      const stability = clamp(1 - stdDev / Math.max(1.5, avgField / 2.4));
      const topHalfRate = hist.filter(r => !r.dnf && Number(r.position) <= Math.ceil((Number(r.fieldSize) || fieldCount) / 2)).length / hist.length;
      const finishRate = 1 - dnfs / hist.length;
      available.consistencyScore = clamp(0.42 * stability + 0.38 * topHalfRate + 0.20 * finishRate, 0.04, 1);
      weights.consistencyScore = 0.06;
    }

    // 9. Historical Performance on This Track (only when pilot has raced this circuit)
    if (trackRes.length > 0) {
      const rawTrack = average(trackRes.map(r => normalizePosScore(r.position, r.fieldSize || fieldCount, Boolean(r.dnf))));
      const trackTrust = Math.min(1, trackRes.length / 2);
      available.trackScore = clamp(trackTrust * rawTrack + (1 - trackTrust) * (available.historicalScore ?? 0.55), 0.05, 1);
      weights.trackScore = trackRes.length >= 2 ? 0.10 : 0.05;
    }

    const activeKeys = Object.keys(weights);
    const activeWeightSum = activeKeys.reduce((s, k) => s + weights[k], 0);
    const hasStatisticalBasis = starts > 0 || (hasQualifyingPublished && qPos > 0) || genRating > 0;

    let compositeScore = 0;
    if (activeWeightSum > 0) {
      compositeScore = activeKeys.reduce((s, k) => s + available[k] * weights[k], 0) / activeWeightSum;
      // Mild shrinkage toward neutral prior (0.45) when driver has very few starts and no qualifying
      if (starts === 0 && !(hasQualifyingPublished && qPos > 0)) {
        compositeScore = 0.42 * compositeScore + 0.58 * 0.42;
      } else if (starts > 0 && starts < 3 && !(hasQualifyingPublished && qPos > 0)) {
        const trust = 0.60 + 0.15 * starts;
        compositeScore = trust * compositeScore + (1 - trust) * 0.48;
      }
    }

    // Pole score calculation
    const rawPoleRate = starts > 0 ? poles / (starts + 1.5) : 0;
    const poleScore = (hasQualifyingPublished && qPos > 0)
      ? clamp(1 - (qPos - 1) / Math.max(1, fieldCount - 1), 0, 1)
      : clamp(
          0.38 * rawPoleRate +
          0.27 * (available.categoryRatingScore ?? available.generalRatingScore ?? 0.35) +
          0.20 * (available.recentFormScore ?? 0.35) +
          0.15 * (available.trackScore ?? available.historicalScore ?? 0.35),
          0,
          1
        );

    return {
      driver: entry.driver,
      driverId: entry.driverId || entry.driver?.id,
      name: entry.driver?.name || entry.name || 'Piloto',
      classId: entry.classId || null,
      qualifyingPosition: qPos > 0 ? qPos : null,
      overallQualifyingPosition: Number(entry.overallQualifyingPosition) || (qPos > 0 ? qPos : null),
      qualifyingTime: entry.qualifyingTime || '',
      categoryRating: catRating,
      generalRating: genRating,
      championshipRank: Number(entry.championshipRank) || null,
      championshipPoints: Number(entry.championshipPoints) || 0,
      starts,
      wins,
      podiums,
      poles,
      dnfs,
      avgFinish: avgFinish !== null ? round1(avgFinish) : null,
      recentStarts: recent.length,
      recentPositions: recent.slice(0, 5).map(r => (r.dnf ? 'DNF' : Number(r.position))),
      trackStarts: trackRes.length,
      trackAvgFinish: trackRes.length ? round1(average(trackRes.map(r => Number(r.position) || fieldCount))) : null,
      factors: available,
      activeFactorWeights: weights,
      hasStatisticalBasis,
      hasCategoryHistory: starts > 0,
      compositeScore: clamp(compositeScore, 0.01, 1),
      poleScore
    };
  }

  function computeConfidenceMetrics(evaluated, context) {
    const n = evaluated.length;
    if (!n) {
      return {
        insufficientData: true,
        confidenceScore: 0,
        confidenceLevel: 'low',
        confidenceLabel: 'Baja',
        confidenceReason: 'No hay pilotos confirmados ni inscritos para evaluar esta ronda.'
      };
    }

    const withCatHistory = evaluated.filter(e => e.hasCategoryHistory).length;
    const withRecent = evaluated.filter(e => e.recentStarts > 0).length;
    const withTrack = evaluated.filter(e => e.trackStarts > 0).length;
    const withQuali = evaluated.filter(e => e.qualifyingPosition > 0).length;
    const totalStarts = evaluated.reduce((s, e) => s + e.starts, 0);
    const avgStarts = totalStarts / n;
    const completedRounds = Math.max(0, Number(context.season?.completedRounds) || 0);

    const anyRealSignal = withCatHistory > 0 || withQuali > 0;
    if (!anyRealSignal) {
      return {
        insufficientData: true,
        confidenceScore: 8,
        confidenceLevel: 'low',
        confidenceLabel: 'Baja',
        confidenceReason: 'Ningún participante tiene historial oficial en esta categoría ni clasificación publicada. No se inventarán probabilidades.'
      };
    }

    const catCoverage = withCatHistory / n;
    const recentCoverage = withRecent / n;
    const trackCoverage = withTrack / n;
    const qualiCoverage = context.hasQualifying ? withQuali / n : 0;
    const depthScore = Math.min(1, avgStarts / 5);
    const champScore = Math.min(1, completedRounds / 3);

    const rawConf = (
      0.34 * catCoverage +
      0.24 * depthScore +
      0.16 * recentCoverage +
      0.10 * champScore +
      0.08 * trackCoverage +
      0.08 * qualiCoverage
    ) * 100;

    const confidenceScore = Math.max(5, Math.min(98, Math.round(rawConf)));
    let confidenceLevel = 'medium';
    let confidenceLabel = 'Media';
    let confidenceReason = '';

    if (confidenceScore < 40 || totalStarts < 3 && !context.hasQualifying) {
      confidenceLevel = 'low';
      confidenceLabel = 'Baja';
      const missingParts = [];
      if (catCoverage < 0.5) missingParts.push('poco historial previo en la categoría');
      if (avgStarts < 2.5) missingParts.push('muestra pequeña de carreras');
      if (!withTrack) missingParts.push('sin referencias previas en este circuito');
      if (!context.hasQualifying) missingParts.push('sin clasificación publicada');
      confidenceReason = `Confianza estadística baja (${confidenceScore}/100): ${missingParts.join(', ') || 'datos limitados'}.`;
    } else if (confidenceScore >= 70 && catCoverage >= 0.6) {
      confidenceLevel = 'high';
      confidenceLabel = 'Alta';
      confidenceReason = `Confianza alta (${confidenceScore}/100): sólida base de historial oficial (${Math.round(catCoverage * 100)}% con carreras en categoría${context.hasQualifying ? ' y parrilla de clasificación' : ''}).`;
    } else {
      confidenceLevel = 'medium';
      confidenceLabel = 'Media';
      confidenceReason = `Confianza media (${confidenceScore}/100): ${withCatHistory} de ${n} participantes con historial en la categoría${withTrack ? ` y ${withTrack} con antecedentes en esta pista` : ''}.`;
    }

    return {
      insufficientData: false,
      confidenceScore,
      confidenceLevel,
      confidenceLabel,
      confidenceReason
    };
  }

  function buildFavoriteReasons(item, context) {
    const reasons = [];
    if (item.qualifyingPosition === 1) {
      reasons.push('Parte desde la Pole Position en clasificación');
    } else if (item.qualifyingPosition && item.qualifyingPosition <= 3) {
      reasons.push(`Clasificó P${item.qualifyingPosition} en parrilla`);
    }
    if (item.championshipRank === 1 && Number(context.season?.completedRounds) > 0) {
      reasons.push(`Líder del campeonato (${item.championshipPoints} pts)`);
    } else if (item.championshipRank && item.championshipRank <= 3 && Number(context.season?.completedRounds) > 0) {
      reasons.push(`Top ${item.championshipRank} del campeonato`);
    }
    if (item.categoryRating >= 75) {
      reasons.push(`Rating ${context.categoryName || 'categoría'} ${item.categoryRating}/99`);
    } else if (item.generalRating >= 70 && item.starts === 0) {
      reasons.push(`Rating general ${item.generalRating}/99`);
    }
    if (item.recentStarts >= 2 && (item.factors.recentFormScore || 0) >= 0.72) {
      const recentPods = item.recentPositions.filter(p => typeof p === 'number' && p <= 3).length;
      if (recentPods > 0) reasons.push(`${recentPods} podio${recentPods === 1 ? '' : 's'} en sus últimas ${item.recentStarts} carreras`);
    }
    if (item.trackStarts >= 1 && (item.factors.trackScore || 0) >= 0.72) {
      reasons.push(`Fuerte en este circuito (prom. P${item.trackAvgFinish})`);
    }
    if (item.wins > 0 && reasons.length < 3) {
      reasons.push(`${item.wins} victoria${item.wins === 1 ? '' : 's'} oficial${item.wins === 1 ? '' : 'es'}`);
    }
    return reasons.slice(0, 3);
  }

  function detectSurprises(ranked, context) {
    if (ranked.length < 4) return [];
    const favCutoff = ranked.length >= 7 ? 3 : 2;
    const candidates = ranked.slice(favCutoff);
    const out = [];

    for (const item of candidates) {
      const signals = [];
      const f = item.factors || {};

      // Signal 1: Recent form clearly beats historical baseline
      if (item.recentStarts >= 2 && f.recentFormScore != null && f.historicalScore != null && (f.recentFormScore - f.historicalScore) >= 0.10) {
        signals.push(`En clara racha ascendente (forma reciente supera su media histórica)`);
      }

      // Signal 2: Track specialist
      if (item.trackStarts >= 2 && f.trackScore != null && f.historicalScore != null && (f.trackScore - f.historicalScore) >= 0.12) {
        signals.push(`Especialista de esta pista (promedio ${item.trackAvgFinish}.º en ${item.trackStarts} salidas)`);
      }

      // Signal 3: Qualifying breakout ahead of championship standing
      if (item.qualifyingPosition && item.qualifyingPosition <= Math.max(3, Math.ceil(ranked.length * 0.35))) {
        if (!item.championshipRank || item.championshipRank > item.qualifyingPosition + 1) {
          signals.push(`Sorprendió en clasificación saliendo P${item.qualifyingPosition}`);
        }
      }

      // Signal 4: High General Rating entering category with low sample
      if (item.generalRating >= 55 && item.starts <= 2 && f.generalRatingScore != null && f.generalRatingScore >= 0.56) {
        signals.push(`Alto Rating General (${item.generalRating}/99) con poco rodaje aún en esta división`);
      }

      // Signal 5: High consistency near podium without wins yet
      if (item.starts >= 3 && item.wins === 0 && (f.consistencyScore || 0) >= 0.72 && item.avgFinish && item.avgFinish <= 4.8) {
        signals.push(`Muy regular (media P${item.avgFinish}) rondando su primer gran golpe`);
      }

      if (signals.length > 0) {
        out.push({
          ...item,
          surpriseReason: signals[0],
          surpriseSignals: signals
        });
      }
    }

    return out
      .sort((a, b) => b.surpriseSignals.length - a.surpriseSignals.length || (b.winProbability || 0) - (a.winProbability || 0))
      .slice(0, 2);
  }

  function buildPreviewAnalysis(ranked, favorites, surprises, poleCandidate, confidence, context) {
    const scopeLabel = context.className
      ? `${context.categoryName || 'Categoría'} · Clase ${context.className}`
      : (context.categoryName || 'Categoría oficial');
    const trackName = context.trackName || 'el circuito programado';
    const diffScore = Number(context.categoryDifficultyScore) || 5.0;
    const partNote = context.participantsSource === 'confirmed'
      ? `${ranked.length} piloto${ranked.length === 1 ? '' : 's'} confirmado${ranked.length === 1 ? '' : 's'} para esta cita`
      : `${ranked.length} piloto${ranked.length === 1 ? '' : 's'} inscrito${ranked.length === 1 ? '' : 's'} en el campeonato`;

    if (confidence.insufficientData) {
      return {
        headline: `Previa ${scopeLabel} en ${trackName} · Sin datos estadísticos suficientes`,
        summary: `Se evalúan ${partNote}, pero todavía no existen resultados oficiales previos en esta categoría ni clasificación publicada. RACECORE mantiene una evaluación neutral sin inventar favoritos ni porcentajes.`,
        bullets: [
          `Organización: ${context.organizationName || 'RACECORE'} · ${context.season?.name || 'Campeonato'}.`,
          `Participación: ${partNote}.`,
          'Registra resultados oficiales o publica la clasificación de la ronda para activar la proyección probabilística completa.'
        ],
        confidenceNote: confidence.confidenceReason
      };
    }

    const w = ranked[0];
    const p2 = ranked[1];
    const p3 = ranked[2];
    const compDesc = diffScore >= 7.5
      ? `una división de altísima exigencia (${diffScore.toFixed(1)}/10)`
      : diffScore >= 5.5
        ? `una categoría competitiva (${diffScore.toFixed(1)}/10)`
        : `una parrilla en desarrollo (${diffScore.toFixed(1)}/10)`;

    const headline = favorites.length >= 2 && (w.winProbability - p2.winProbability) <= 6
      ? `Duelo abierto entre ${w.name} (${w.winProbability}%) y ${p2.name} (${p2.winProbability}%) en ${trackName}`
      : `${w.name} parte como principal favorito (${w.winProbability}%) en ${scopeLabel}`;

    const podiumNames = [w, p2, p3].filter(Boolean).map((x, idx) => `${idx + 1}.º ${x.name}`).join(', ');
    const summaryParts = [
      `Para ${context.event?.name || 'la próxima ronda'} en ${trackName} (${scopeLabel}), con ${partNote} y ${compDesc},`,
      `el modelo proyecta a ${w.name} con ${w.winProbability}% de probabilidad de victoria (${w.podiumProbability}% de podio).`,
      podiumNames ? `El podio estimado lo completan ${podiumNames}.` : ''
    ];
    if (context.hasQualifying) {
      summaryParts.push(`Los tiempos y posiciones de clasificación ya están integrados en el orden proyectado.`);
    }

    const bullets = [];
    if (favorites.length) {
      bullets.push(`Favoritos: ${favorites.map(f => `${f.name} (${f.winProbability}% victoria)`).join(' · ')}.`);
    }
    if (poleCandidate) {
      bullets.push(context.hasQualifying && poleCandidate.qualifyingPosition === 1
        ? `Pole confirmada en clasificación: ${poleCandidate.name}.`
        : `Candidato estadístico a la Pole: ${poleCandidate.name}.`);
    }
    if (surprises.length) {
      bullets.push(`Posibles sorpresas: ${surprises.map(s => `${s.name} — ${s.surpriseReason}`).join(' | ')}.`);
    }
    const trackKnown = ranked.filter(x => x.trackStarts > 0).length;
    bullets.push(trackKnown > 0
      ? `Antecedentes en ${trackName}: ${trackKnown} de ${ranked.length} pilotos ya registran salidas oficiales en este trazado.`
      : `Sin salidas previas registradas en ${trackName} para esta categoría; el modelo redistribuyó pesos sin penalizar.`);

    return {
      headline,
      summary: summaryParts.filter(Boolean).join(' '),
      bullets,
      confidenceNote: confidence.confidenceReason
    };
  }

  function generateRaceForecast(context = {}) {
    const entries = Array.isArray(context.participants) ? context.participants : [];
    const normalizedCtx = {
      ...context,
      participantsCount: entries.length,
      hasQualifying: Boolean(context.hasQualifying || entries.some(e => Number(e.qualifyingPosition) > 0))
    };

    const evaluated = entries.map(e => evaluateDriverFactors(e, normalizedCtx));
    const confidence = computeConfidenceMetrics(evaluated, normalizedCtx);

    const diffScore = Math.max(1, Math.min(10, Number(normalizedCtx.categoryDifficultyScore) || 5.0));
    const compWeight = Math.max(10, Math.min(100, Number(normalizedCtx.categoryCompetitiveWeight) || 60));

    // Higher difficulty/parity & lower confidence smoothly raise temperature so probabilities stay realistic
    let tau = 0.14 + 0.08 * (diffScore / 10) + 0.02 * (compWeight / 100);
    if (confidence.confidenceLevel === 'low') tau += 0.08;
    else if (confidence.confidenceLevel === 'medium') tau += 0.03;
    if (normalizedCtx.hasQualifying) tau = Math.max(0.12, tau - 0.02);

    let ordered;
    if (confidence.insufficientData) {
      ordered = evaluated
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((e, idx) => ({
          ...e,
          estimatedPosition: idx + 1,
          winProbability: null,
          winProbabilityExact: null,
          podiumProbability: null,
          podiumProbabilityExact: null,
          role: 'insufficient',
          roleLabel: 'Sin historial',
          reasons: []
        }));
    } else {
      const sorted = evaluated.slice().sort((a, b) =>
        b.compositeScore - a.compositeScore ||
        (a.qualifyingPosition || 999) - (b.qualifyingPosition || 999) ||
        b.categoryRating - a.categoryRating ||
        b.wins - a.wins ||
        a.name.localeCompare(b.name)
      );
      const probs = computePlackettLuceProbabilities(
        sorted.map(x => ({ id: x.driverId, score: x.compositeScore })),
        tau
      );
      const probMap = new Map(probs.map(p => [p.id, p]));
      ordered = sorted.map((e, idx) => {
        const pr = probMap.get(e.driverId) || { winProbability: 0, winProbabilityExact: 0, podiumProbability: 0, podiumProbabilityExact: 0 };
        return {
          ...e,
          estimatedPosition: idx + 1,
          winProbability: pr.winProbability,
          winProbabilityExact: pr.winProbabilityExact,
          podiumProbability: pr.podiumProbability,
          podiumProbabilityExact: pr.podiumProbabilityExact,
          role: idx < 2 ? 'favorite' : 'contender',
          roleLabel: idx < 2 ? 'Favorito' : 'Contendiente',
          reasons: buildFavoriteReasons(e, normalizedCtx)
        };
      });
    }

    const favorites = confidence.insufficientData
      ? []
      : ordered.slice(0, ordered.length >= 6 ? 3 : Math.min(2, ordered.length)).filter((f, idx) => idx === 0 || (f.winProbability || 0) >= 12);

    const favIds = new Set(favorites.map(f => f.driverId));
    const surprises = confidence.insufficientData ? [] : detectSurprises(ordered, normalizedCtx);
    const surpriseMap = new Map(surprises.map(s => [s.driverId, s]));

    ordered = ordered.map(item => {
      if (confidence.insufficientData) return item;
      if (favIds.has(item.driverId)) return { ...item, role: 'favorite', roleLabel: 'Favorito' };
      const surp = surpriseMap.get(item.driverId);
      if (surp) return { ...item, role: 'surprise', roleLabel: 'Posible sorpresa', surpriseReason: surp.surpriseReason };
      if (!item.hasCategoryHistory) return { ...item, role: 'debut', roleLabel: 'Sin historial en cat.' };
      return { ...item, role: 'contender', roleLabel: 'Contendiente' };
    });

    const poleCandidate = confidence.insufficientData
      ? null
      : (normalizedCtx.hasQualifying
          ? ordered.slice().sort((a, b) => (a.qualifyingPosition || 999) - (b.qualifyingPosition || 999))[0]
          : ordered.slice().sort((a, b) => b.poleScore - a.poleScore || b.compositeScore - a.compositeScore)[0]) || null;

    const winner = confidence.insufficientData ? null : (ordered[0] || null);
    const podium = confidence.insufficientData ? [] : ordered.slice(0, 3);
    const previewAnalysis = buildPreviewAnalysis(ordered, favorites, surprises, poleCandidate, confidence, normalizedCtx);

    // Aggregate effective factor weights across evaluated drivers for transparency/audit
    const factorUsageCounts = {};
    const factorWeightSums = {};
    FACTOR_DEFS.forEach(f => { factorUsageCounts[f.key] = 0; factorWeightSums[f.key] = 0; });
    evaluated.forEach(e => {
      const sumW = Object.values(e.activeFactorWeights).reduce((s, v) => s + v, 0) || 1;
      Object.entries(e.activeFactorWeights).forEach(([k, w]) => {
        factorUsageCounts[k] = (factorUsageCounts[k] || 0) + 1;
        factorWeightSums[k] = (factorWeightSums[k] || 0) + (w / sumW);
      });
    });

    const factorsApplied = FACTOR_DEFS.map(f => {
      const usedBy = factorUsageCounts[f.key] || 0;
      const avgEff = evaluated.length ? (factorWeightSums[f.key] || 0) / evaluated.length : 0;
      return {
        key: f.key,
        label: f.label,
        baseWeightPct: Math.round(f.baseWeight * 100),
        effectiveWeightPct: round1(avgEff * 100),
        active: usedBy > 0,
        driversCovered: usedBy
      };
    });
    factorsApplied.push({
      key: 'categoryDifficulty',
      label: 'Nivel competitivo de la categoría',
      baseWeightPct: null,
      effectiveWeightPct: null,
      active: true,
      driversCovered: evaluated.length,
      detail: `${diffScore.toFixed(1)}/10 (Peso global ${compWeight}/100 · Dispersión τ=${round1(tau * 100) / 100})`
    });

    const audit = {
      organizationId: normalizedCtx.organizationId || '',
      organizationName: normalizedCtx.organizationName || 'RACECORE',
      seasonId: normalizedCtx.season?.id || '',
      seasonName: normalizedCtx.season?.name || '',
      categoryId: normalizedCtx.categoryId || '',
      categoryName: normalizedCtx.categoryName || '',
      classId: normalizedCtx.classId || null,
      className: normalizedCtx.className || null,
      categoryDifficultyScore: round1(diffScore),
      categoryCompetitiveWeight: compWeight,
      participantsSource: normalizedCtx.participantsSource || 'season_enrolled',
      participantsCount: evaluated.length,
      driversWithCategoryHistory: evaluated.filter(e => e.hasCategoryHistory).length,
      driversWithRecentForm: evaluated.filter(e => e.recentStarts > 0).length,
      driversWithTrackHistory: evaluated.filter(e => e.trackStarts > 0).length,
      driversWithQualifying: evaluated.filter(e => e.qualifyingPosition > 0).length,
      totalOfficialRacesAnalyzed: Number(normalizedCtx.totalOfficialRacesAnalyzed) || 0,
      seasonCompletedRounds: Number(normalizedCtx.season?.completedRounds) || 0,
      seasonTotalRounds: Number(normalizedCtx.season?.totalRounds) || 0,
      hasQualifying: normalizedCtx.hasQualifying,
      poleConfirmed: Boolean(normalizedCtx.hasQualifying && poleCandidate?.qualifyingPosition === 1),
      hasTrackHistory: evaluated.some(e => e.trackStarts > 0),
      factorsApplied,
      confidenceScore: confidence.confidenceScore,
      confidenceLevel: confidence.confidenceLevel,
      confidenceLabel: confidence.confidenceLabel,
      confidenceReason: confidence.confidenceReason,
      calculatedAt: normalizedCtx.calculatedAt || Date.now()
    };

    return {
      insufficientData: confidence.insufficientData,
      confidenceScore: confidence.confidenceScore,
      confidenceLevel: confidence.confidenceLevel,
      confidenceLabel: confidence.confidenceLabel,
      confidenceReason: confidence.confidenceReason,
      winner,
      podium,
      estimatedOrder: ordered,
      favorites,
      surprises,
      poleCandidate,
      poleConfirmed: audit.poleConfirmed,
      previewAnalysis,
      audit,
      temperature: round1(tau * 100) / 100
    };
  }

  function generateChampionshipRaceForecast(input = {}) {
    const isMulticlass = Boolean(input.isMulticlass && Array.isArray(input.classContexts) && input.classContexts.length >= 2);
    const general = generateRaceForecast(input.generalContext || input);
    const byClass = {};
    const classes = [];

    if (isMulticlass) {
      input.classContexts.forEach(clsCtx => {
        if (!clsCtx || !clsCtx.classId) return;
        const fc = generateRaceForecast(clsCtx);
        byClass[clsCtx.classId] = fc;
        classes.push({
          id: clsCtx.classId,
          name: clsCtx.className || clsCtx.classId,
          acronym: clsCtx.classAcronym || clsCtx.className || clsCtx.classId,
          color: clsCtx.classColor || '#164FDB'
        });
      });
    }

    return {
      isMulticlass,
      classes,
      general,
      byClass,
      calculatedAt: general.audit?.calculatedAt || Date.now()
    };
  }

  return {
    FACTOR_DEFS,
    computePlackettLuceProbabilities,
    generateRaceForecast,
    generateChampionshipRaceForecast
  };
});
