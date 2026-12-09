const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const ForecastEngine = require(path.join(root, 'forecast-engine.js'));
const CategoriesLib = require(path.join(root, 'categories.js'));
const MulticlassLib = require(path.join(root, 'multiclass.js'));
const OrgLib = require(path.join(root, 'organizations.js'));
const scriptSrc = fs.readFileSync(path.join(root, 'script.js'), 'utf8');

function makeParticipant(overrides = {}) {
  const id = overrides.driverId || 'd1';
  const name = overrides.name || 'Piloto';
  return {
    driver: { id, name, team: overrides.team || '', number: overrides.number || '1' },
    driverId: id,
    name,
    classId: overrides.classId || null,
    qualifyingPosition: overrides.qualifyingPosition ?? null,
    overallQualifyingPosition: overrides.overallQualifyingPosition ?? overrides.qualifyingPosition ?? null,
    qualifyingTime: overrides.qualifyingTime || '',
    categoryRating: overrides.categoryRating ?? 70,
    generalRating: overrides.generalRating ?? 65,
    championshipRank: overrides.championshipRank ?? null,
    championshipPoints: overrides.championshipPoints ?? 0,
    historicalResults: overrides.historicalResults || [],
    recentResults: overrides.recentResults || [],
    trackResults: overrides.trackResults || [],
    careerSummary: overrides.careerSummary || { starts: 0, wins: 0, podiums: 0, poles: 0 }
  };
}

test('1. Motor evalúa los 10 factores, redistribuye pesos cuando faltan track/quali y suma 100% exacto', () => {
  const ctx = {
    organizationId: 'org_minizrd',
    organizationName: 'MiniZRD',
    categoryId: 'GT',
    categoryName: 'GTS',
    categoryDifficultyScore: 8.5,
    categoryCompetitiveWeight: 100,
    trackId: 'tr1',
    trackName: 'La Fefada',
    season: { id: 's1', name: 'Copa GTS 2026', completedRounds: 4, totalRounds: 8 },
    event: { round: 5, name: 'Ronda 5', date: '2026-12-20' },
    standingsCount: 5,
    leaderPoints: 95,
    hasQualifying: false,
    participantsSource: 'season_enrolled',
    totalOfficialRacesAnalyzed: 12,
    participants: [
      makeParticipant({
        driverId: 'd1', name: 'Carlos De Moya', categoryRating: 95, generalRating: 95,
        championshipRank: 1, championshipPoints: 95,
        historicalResults: [{ position: 1, fieldSize: 8 }, { position: 1, fieldSize: 8 }, { position: 2, fieldSize: 8 }, { position: 1, fieldSize: 8 }],
        recentResults: [{ position: 1, fieldSize: 8 }, { position: 2, fieldSize: 8 }, { position: 1, fieldSize: 8 }],
        trackResults: [{ position: 1, fieldSize: 8 }, { position: 1, fieldSize: 8 }],
        careerSummary: { starts: 8, wins: 6, podiums: 8, poles: 5 }
      }),
      makeParticipant({
        driverId: 'd2', name: 'Fernando', categoryRating: 84, generalRating: 84,
        championshipRank: 2, championshipPoints: 76,
        historicalResults: [{ position: 2, fieldSize: 8 }, { position: 3, fieldSize: 8 }, { position: 1, fieldSize: 8 }, { position: 2, fieldSize: 8 }],
        recentResults: [{ position: 2, fieldSize: 8 }, { position: 1, fieldSize: 8 }, { position: 3, fieldSize: 8 }],
        trackResults: [{ position: 2, fieldSize: 8 }],
        careerSummary: { starts: 8, wins: 2, podiums: 6, poles: 2 }
      }),
      makeParticipant({
        driverId: 'd3', name: 'Miguel', categoryRating: 72, generalRating: 72,
        championshipRank: 3, championshipPoints: 58,
        historicalResults: [{ position: 3, fieldSize: 8 }, { position: 4, fieldSize: 8 }, { position: 3, fieldSize: 8 }, { position: 5, fieldSize: 8 }],
        recentResults: [{ position: 3, fieldSize: 8 }, { position: 4, fieldSize: 8 }],
        careerSummary: { starts: 6, wins: 0, podiums: 2, poles: 0 }
      }),
      makeParticipant({
        driverId: 'd4', name: 'Luis', categoryRating: 58, generalRating: 55,
        championshipRank: 4, championshipPoints: 40,
        historicalResults: [{ position: 5, fieldSize: 8 }, { position: 6, fieldSize: 8 }, { position: 4, fieldSize: 8 }, { position: 5, fieldSize: 8 }],
        recentResults: [{ position: 5, fieldSize: 8 }, { position: 6, fieldSize: 8 }],
        careerSummary: { starts: 6, wins: 0, podiums: 0, poles: 0 }
      }),
      makeParticipant({
        driverId: 'd5', name: 'Alejandro', categoryRating: 48, generalRating: 48,
        championshipRank: 5, championshipPoints: 24,
        historicalResults: [{ position: 7, fieldSize: 8 }, { position: 6, fieldSize: 8 }, { position: 7, fieldSize: 8 }],
        recentResults: [{ position: 6, fieldSize: 8 }, { position: 7, fieldSize: 8 }],
        careerSummary: { starts: 5, wins: 0, podiums: 0, poles: 0 }
      })
    ]
  };

  const fc = ForecastEngine.generateRaceForecast(ctx);
  assert.equal(fc.insufficientData, false);
  assert.equal(fc.confidenceLevel, 'high');
  assert.equal(fc.winner.driverId, 'd1');
  assert.equal(fc.podium.length, 3);
  assert.equal(fc.estimatedOrder.length, 5);

  const sumWin = fc.estimatedOrder.reduce((s, x) => s + x.winProbability, 0);
  assert.equal(sumWin, 100, 'La suma de probabilidad de victoria debe ser exactamente 100%');
  fc.estimatedOrder.forEach(x => {
    assert.ok(x.podiumProbability >= x.winProbability, 'Probabilidad de podio >= probabilidad de victoria');
    assert.ok(x.podiumProbability <= 100);
  });
  assert.ok(fc.favorites.length >= 2);
  assert.ok(fc.previewAnalysis.headline.length > 10);
  assert.ok(fc.previewAnalysis.summary.length > 20);
  assert.equal(fc.audit.participantsCount, 5);
  assert.equal(fc.audit.hasQualifying, false);
  assert.equal(fc.audit.hasTrackHistory, true);

  const qualiFactor = fc.audit.factorsApplied.find(f => f.key === 'qualifyingScore');
  assert.equal(qualiFactor.active, false);
  const trackFactor = fc.audit.factorsApplied.find(f => f.key === 'trackScore');
  assert.equal(trackFactor.active, true);
});

test('2. Publicar clasificación y confirmar participantes modifica orden, probabilidades, Pole y auditoría', () => {
  const baseParticipants = [
    makeParticipant({
      driverId: 'd1', name: 'Líder', categoryRating: 82, generalRating: 82,
      championshipRank: 1, championshipPoints: 60,
      historicalResults: [{ position: 2, fieldSize: 6 }, { position: 1, fieldSize: 6 }],
      recentResults: [{ position: 2, fieldSize: 6 }, { position: 1, fieldSize: 6 }],
      careerSummary: { starts: 4, wins: 2, podiums: 4, poles: 2 }
    }),
    makeParticipant({
      driverId: 'd2', name: 'Retador', categoryRating: 80, generalRating: 80,
      championshipRank: 2, championshipPoints: 54,
      historicalResults: [{ position: 1, fieldSize: 6 }, { position: 2, fieldSize: 6 }],
      recentResults: [{ position: 1, fieldSize: 6 }, { position: 2, fieldSize: 6 }],
      careerSummary: { starts: 4, wins: 2, podiums: 3, poles: 1 }
    }),
    makeParticipant({
      driverId: 'd3', name: 'Ausente', categoryRating: 75, generalRating: 75,
      championshipRank: 3, championshipPoints: 40,
      historicalResults: [{ position: 3, fieldSize: 6 }, { position: 3, fieldSize: 6 }],
      recentResults: [{ position: 3, fieldSize: 6 }],
      careerSummary: { starts: 4, wins: 0, podiums: 2, poles: 0 }
    }),
    makeParticipant({
      driverId: 'd4', name: 'Tercero', categoryRating: 60, generalRating: 60,
      championshipRank: 4, championshipPoints: 24,
      historicalResults: [{ position: 4, fieldSize: 6 }, { position: 5, fieldSize: 6 }],
      recentResults: [{ position: 4, fieldSize: 6 }],
      careerSummary: { starts: 4, wins: 0, podiums: 0, poles: 0 }
    })
  ];

  // With qualifying where d2 takes P1 and d1 takes P4, and confirmed participants omit d3
  const confirmedOnly = baseParticipants
    .filter(p => p.driverId !== 'd3')
    .map(p => ({
      ...p,
      qualifyingPosition: p.driverId === 'd2' ? 1 : p.driverId === 'd4' ? 2 : 3,
      qualifyingTime: p.driverId === 'd2' ? '5.910' : ''
    }));

  const fcWithQuali = ForecastEngine.generateRaceForecast({
    organizationId: 'org_minizrd',
    organizationName: 'MiniZRD',
    categoryId: 'GT',
    categoryName: 'GTS',
    categoryDifficultyScore: 7.0,
    categoryCompetitiveWeight: 100,
    trackName: 'Pista A',
    season: { id: 's1', name: 'Copa', completedRounds: 2, totalRounds: 6 },
    event: { round: 3, name: 'Ronda 3', date: '2026-12-22' },
    standingsCount: 4,
    leaderPoints: 60,
    hasQualifying: true,
    participantsSource: 'confirmed',
    totalOfficialRacesAnalyzed: 4,
    participants: confirmedOnly
  });

  assert.equal(fcWithQuali.estimatedOrder.length, 3);
  assert.equal(fcWithQuali.estimatedOrder.some(x => x.driverId === 'd3'), false);
  assert.equal(fcWithQuali.winner.driverId, 'd2');
  assert.equal(fcWithQuali.poleConfirmed, true);
  assert.equal(fcWithQuali.poleCandidate.driverId, 'd2');
  assert.equal(fcWithQuali.audit.participantsSource, 'confirmed');
  assert.equal(fcWithQuali.audit.driversWithQualifying, 3);
  assert.equal(fcWithQuali.estimatedOrder.reduce((s, x) => s + x.winProbability, 0), 100);
});

test('3. Detección objetiva de posibles sorpresas y ausencia de falsas sorpresas', () => {
  const risingAndTrack = [
    makeParticipant({
      driverId: 'd1', name: 'Fav 1', categoryRating: 92, generalRating: 92,
      championshipRank: 1, championshipPoints: 80,
      historicalResults: [{ position: 1, fieldSize: 6 }, { position: 1, fieldSize: 6 }, { position: 2, fieldSize: 6 }],
      recentResults: [{ position: 1, fieldSize: 6 }, { position: 1, fieldSize: 6 }],
      careerSummary: { starts: 6, wins: 4, podiums: 6, poles: 3 }
    }),
    makeParticipant({
      driverId: 'd2', name: 'Fav 2', categoryRating: 85, generalRating: 85,
      championshipRank: 2, championshipPoints: 65,
      historicalResults: [{ position: 2, fieldSize: 6 }, { position: 2, fieldSize: 6 }, { position: 1, fieldSize: 6 }],
      recentResults: [{ position: 2, fieldSize: 6 }, { position: 2, fieldSize: 6 }],
      careerSummary: { starts: 6, wins: 2, podiums: 5, poles: 1 }
    }),
    makeParticipant({
      driverId: 'd3', name: 'Sorpresa Pista', categoryRating: 64, generalRating: 64,
      championshipRank: 4, championshipPoints: 34,
      historicalResults: [{ position: 5, fieldSize: 6 }, { position: 5, fieldSize: 6 }, { position: 2, fieldSize: 6 }, { position: 2, fieldSize: 6 }],
      recentResults: [{ position: 2, fieldSize: 6 }, { position: 2, fieldSize: 6 }],
      trackResults: [{ position: 1, fieldSize: 6 }, { position: 2, fieldSize: 6 }],
      careerSummary: { starts: 5, wins: 1, podiums: 2, poles: 0 }
    }),
    makeParticipant({
      driverId: 'd4', name: 'Media Tabla', categoryRating: 50, generalRating: 50,
      championshipRank: 3, championshipPoints: 40,
      historicalResults: [{ position: 4, fieldSize: 6 }, { position: 4, fieldSize: 6 }, { position: 4, fieldSize: 6 }],
      recentResults: [{ position: 4, fieldSize: 6 }, { position: 4, fieldSize: 6 }],
      careerSummary: { starts: 4, wins: 0, podiums: 0, poles: 0 }
    })
  ];

  const fc = ForecastEngine.generateRaceForecast({
    organizationId: 'org_minizrd',
    organizationName: 'MiniZRD',
    categoryId: 'GT',
    categoryName: 'GTS',
    categoryDifficultyScore: 6.5,
    categoryCompetitiveWeight: 100,
    trackName: 'Pista X',
    season: { id: 's1', name: 'Copa', completedRounds: 3, totalRounds: 6 },
    event: { round: 4, name: 'Ronda 4', date: '2026-12-24' },
    standingsCount: 4,
    leaderPoints: 80,
    hasQualifying: false,
    participants: risingAndTrack
  });

  assert.ok(fc.surprises.some(s => s.driverId === 'd3'), 'Debe detectar objetivamente al piloto con racha ascendente y dominio en pista');
});

test('4. Campeonato multiclase genera pronósticos 100% independientes por clase', () => {
  const multi = ForecastEngine.generateChampionshipRaceForecast({
    isMulticlass: true,
    generalContext: {
      organizationId: 'org_minizrd', organizationName: 'MiniZRD', categoryId: 'GT', categoryName: 'GTS',
      season: { id: 's_mc', name: 'Copa Multiclase', completedRounds: 2, totalRounds: 6 },
      event: { round: 3, name: 'Ronda 3', date: '2026-12-26' },
      participants: [
        makeParticipant({ driverId: 'g1', name: 'GTS 1', classId: 'GTS', categoryRating: 90, historicalResults: [{ position: 1, fieldSize: 6 }], careerSummary: { starts: 4, wins: 3, podiums: 4, poles: 2 } }),
        makeParticipant({ driverId: 'g2', name: 'GTS 2', classId: 'GTS', categoryRating: 82, historicalResults: [{ position: 2, fieldSize: 6 }], careerSummary: { starts: 4, wins: 1, podiums: 3, poles: 0 } }),
        makeParticipant({ driverId: 'm1', name: 'MASTER 1', classId: 'MASTER', categoryRating: 70, historicalResults: [{ position: 3, fieldSize: 6 }], careerSummary: { starts: 4, wins: 0, podiums: 1, poles: 0 } }),
        makeParticipant({ driverId: 'm2', name: 'MASTER 2', classId: 'MASTER', categoryRating: 62, historicalResults: [{ position: 4, fieldSize: 6 }], careerSummary: { starts: 4, wins: 0, podiums: 0, poles: 0 } }),
        makeParticipant({ driverId: 'p1', name: 'PRO/AM 1', classId: 'PRO_AM', categoryRating: 52, historicalResults: [{ position: 5, fieldSize: 6 }], careerSummary: { starts: 4, wins: 0, podiums: 0, poles: 0 } }),
        makeParticipant({ driverId: 'p2', name: 'PRO/AM 2', classId: 'PRO_AM', categoryRating: 45, historicalResults: [{ position: 6, fieldSize: 6 }], careerSummary: { starts: 4, wins: 0, podiums: 0, poles: 0 } })
      ]
    },
    classContexts: [
      {
        classId: 'GTS', className: 'GTS', classAcronym: 'GTS', classColor: '#f59e0b',
        organizationId: 'org_minizrd', organizationName: 'MiniZRD', categoryId: 'GT', categoryName: 'GTS',
        season: { id: 's_mc', name: 'Copa Multiclase', completedRounds: 2, totalRounds: 6 },
        event: { round: 3, name: 'Ronda 3', date: '2026-12-26' },
        participants: [
          makeParticipant({ driverId: 'g1', name: 'GTS 1', classId: 'GTS', categoryRating: 90, historicalResults: [{ position: 1, fieldSize: 2 }], careerSummary: { starts: 4, wins: 3, podiums: 4, poles: 2 } }),
          makeParticipant({ driverId: 'g2', name: 'GTS 2', classId: 'GTS', categoryRating: 82, historicalResults: [{ position: 2, fieldSize: 2 }], careerSummary: { starts: 4, wins: 1, podiums: 3, poles: 0 } })
        ]
      },
      {
        classId: 'MASTER', className: 'MASTER', classAcronym: 'MASTER', classColor: '#a855f7',
        organizationId: 'org_minizrd', organizationName: 'MiniZRD', categoryId: 'GT', categoryName: 'GTS',
        season: { id: 's_mc', name: 'Copa Multiclase', completedRounds: 2, totalRounds: 6 },
        event: { round: 3, name: 'Ronda 3', date: '2026-12-26' },
        participants: [
          makeParticipant({ driverId: 'm1', name: 'MASTER 1', classId: 'MASTER', categoryRating: 70, historicalResults: [{ position: 1, fieldSize: 2 }], careerSummary: { starts: 4, wins: 3, podiums: 4, poles: 1 } }),
          makeParticipant({ driverId: 'm2', name: 'MASTER 2', classId: 'MASTER', categoryRating: 62, historicalResults: [{ position: 2, fieldSize: 2 }], careerSummary: { starts: 4, wins: 1, podiums: 3, poles: 0 } })
        ]
      },
      {
        classId: 'PRO_AM', className: 'PRO/AM', classAcronym: 'PRO/AM', classColor: '#2563eb',
        organizationId: 'org_minizrd', organizationName: 'MiniZRD', categoryId: 'GT', categoryName: 'GTS',
        season: { id: 's_mc', name: 'Copa Multiclase', completedRounds: 2, totalRounds: 6 },
        event: { round: 3, name: 'Ronda 3', date: '2026-12-26' },
        participants: [
          makeParticipant({ driverId: 'p1', name: 'PRO/AM 1', classId: 'PRO_AM', categoryRating: 52, historicalResults: [{ position: 1, fieldSize: 2 }], careerSummary: { starts: 4, wins: 3, podiums: 4, poles: 1 } }),
          makeParticipant({ driverId: 'p2', name: 'PRO/AM 2', classId: 'PRO_AM', categoryRating: 45, historicalResults: [{ position: 2, fieldSize: 2 }], careerSummary: { starts: 4, wins: 1, podiums: 3, poles: 0 } })
        ]
      }
    ]
  });

  assert.equal(multi.isMulticlass, true);
  assert.deepEqual(multi.classes.map(c => c.id), ['GTS', 'MASTER', 'PRO_AM']);
  assert.equal(multi.byClass.GTS.winner.driverId, 'g1');
  assert.equal(multi.byClass.MASTER.winner.driverId, 'm1');
  assert.equal(multi.byClass.PRO_AM.winner.driverId, 'p1');
  assert.deepEqual(multi.byClass.MASTER.estimatedOrder.map(x => x.driverId), ['m1', 'm2']);
  assert.equal(multi.byClass.GTS.estimatedOrder.reduce((s, x) => s + x.winProbability, 0), 100);
  assert.equal(multi.byClass.MASTER.estimatedOrder.reduce((s, x) => s + x.winProbability, 0), 100);
  assert.equal(multi.byClass.PRO_AM.estimatedOrder.reduce((s, x) => s + x.winProbability, 0), 100);
});

test('5. Datos insuficientes y confianza baja: no inventa porcentajes cuando no hay historial ni clasificación', () => {
  const noHistoryFc = ForecastEngine.generateRaceForecast({
    organizationId: 'org_adorc',
    organizationName: 'ADOCAR RC',
    categoryId: 'cat_adorc_8gt',
    categoryName: '1/8 GT',
    trackName: 'Autódromo',
    season: { id: 's_new', name: 'Copa Inaugural', completedRounds: 0, totalRounds: 6 },
    event: { round: 1, name: 'Ronda 1', date: '2026-12-30' },
    hasQualifying: false,
    participants: [
      makeParticipant({ driverId: 'd1', name: 'Piloto Nuevo 1', categoryRating: 0, generalRating: 0 }),
      makeParticipant({ driverId: 'd2', name: 'Piloto Nuevo 2', categoryRating: 0, generalRating: 0 })
    ]
  });

  assert.equal(noHistoryFc.insufficientData, true);
  assert.equal(noHistoryFc.confidenceLevel, 'low');
  assert.equal(noHistoryFc.confidenceLabel, 'Baja');
  assert.equal(noHistoryFc.winner, null);
  assert.deepEqual(noHistoryFc.podium, []);
  assert.deepEqual(noHistoryFc.favorites, []);
  noHistoryFc.estimatedOrder.forEach(x => {
    assert.equal(x.winProbability, null);
    assert.equal(x.podiumProbability, null);
  });

  // Minimal 1-race sample -> low confidence warning, never marked 'Alta'
  const lowSampleFc = ForecastEngine.generateRaceForecast({
    organizationId: 'org_adorc',
    organizationName: 'ADOCAR RC',
    categoryId: 'cat_adorc_8gt',
    categoryName: '1/8 GT',
    trackName: 'Autódromo',
    season: { id: 's_new', name: 'Copa Inaugural', completedRounds: 1, totalRounds: 6 },
    event: { round: 2, name: 'Ronda 2', date: '2026-12-30' },
    hasQualifying: false,
    participants: [
      makeParticipant({ driverId: 'd1', name: 'Piloto 1', categoryRating: 60, historicalResults: [{ position: 1, fieldSize: 4 }], careerSummary: { starts: 1, wins: 1, podiums: 1, poles: 0 } }),
      makeParticipant({ driverId: 'd2', name: 'Piloto 2', categoryRating: 0, careerSummary: { starts: 0, wins: 0, podiums: 0, poles: 0 } }),
      makeParticipant({ driverId: 'd3', name: 'Piloto 3', categoryRating: 0, careerSummary: { starts: 0, wins: 0, podiums: 0, poles: 0 } }),
      makeParticipant({ driverId: 'd4', name: 'Piloto 4', categoryRating: 0, careerSummary: { starts: 0, wins: 0, podiums: 0, poles: 0 } })
    ]
  });

  assert.equal(lowSampleFc.insufficientData, false);
  assert.equal(lowSampleFc.confidenceLevel, 'low');
  assert.match(lowSampleFc.confidenceReason, /Confianza estadística baja/);
});

test('6. Separación estricta entre organizaciones (MiniZRD vs ADOCAR) y recálculo automático al cambiar datos', () => {
  const buildBlock = scriptSrc.slice(
    scriptSrc.indexOf('function buildForecastScopeContext('),
    scriptSrc.indexOf('function getNextScheduledRace(')
  );
  assert.match(buildBlock, /rOrg===seasonOrgId&&rCat===cat/);

  // Simulate multi-org DB in VM using actual buildForecastScopeContext + projectionForSchedule
  const db = {
    activeOrganization: 'ALL',
    activeSeason: 's_adorc',
    points: [25, 18, 15, 12, 10],
    pole: true,
    organizations: [
      { ...OrgLib.DEFAULT_MINIZRD_ORG },
      { id: 'org_adorc', name: 'ADOCAR RC', acronym: 'ADORC', disciplines: ['miniz'] }
    ],
    categories: [
      { id: 'GT', name: 'GTS', acronym: 'GTS', organizationId: 'org_minizrd', competitiveWeight: 100 },
      { id: 'cat_adorc_gts', name: 'GTS', acronym: 'GTS', organizationId: 'org_adorc', competitiveWeight: 85 }
    ],
    drivers: [
      { id: 'd1', name: 'Carlos MiniZ', organizationIds: ['org_minizrd', 'org_adorc'], categories: ['GT', 'cat_adorc_gts'] },
      { id: 'd2', name: 'Luis Adocar', organizationIds: ['org_adorc'], categories: ['cat_adorc_gts'] }
    ],
    tracks: [
      { id: 'tr_miniz', name: 'Pista MiniZ', organizationId: 'org_minizrd' },
      { id: 'tr_adorc', name: 'Pista ADOCAR', organizationId: 'org_adorc' }
    ],
    seasons: [
      { id: 's_miniz', name: 'Copa MiniZ', organizationId: 'org_minizrd', category: 'GT', rounds: 4, driverIds: ['d1'], schedule: [] },
      {
        id: 's_adorc', name: 'Copa ADOCAR', organizationId: 'org_adorc', category: 'cat_adorc_gts', rounds: 4, driverIds: ['d1', 'd2'],
        schedule: [{ round: 2, date: '2026-12-29', trackId: 'tr_adorc', category: 'cat_adorc_gts', name: 'Ronda 2' }]
      }
    ],
    races: [
      // d1 has 3 MiniZRD wins, 0 ADOCAR wins; d2 won ADOCAR Round 1!
      { id: 'r_m1', seasonId: 's_miniz', category: 'GT', trackId: 'tr_miniz', date: '2026-11-01', results: [{ driverId: 'd1', position: 1, pole: true }] },
      { id: 'r_m2', seasonId: 's_miniz', category: 'GT', trackId: 'tr_miniz', date: '2026-11-08', results: [{ driverId: 'd1', position: 1, pole: true }] },
      { id: 'r_a1', seasonId: 's_adorc', category: 'cat_adorc_gts', trackId: 'tr_adorc', date: '2026-12-01', results: [{ driverId: 'd2', position: 1, pole: true }, { driverId: 'd1', position: 2 }] }
    ]
  };
  CategoriesLib.ensureCategoriesCatalog(db);

  const cache = { raceForecast: new Map() };
  const ctx = {
    db,
    OrgLib,
    CategoriesLib,
    MulticlassLib,
    ForecastEngine,
    _derivedCache: cache,
    driver: id => db.drivers.find(d => d.id === id),
    normalizeCategory: (v, orgId) => CategoriesLib.normalizeCategoryId(db, v, orgId),
    categoryObject: v => CategoriesLib.getCategoryById(db, v),
    categoryLabel: v => CategoriesLib.getCategoryById(db, v).acronym,
    getSeasonCategory: s => (typeof s === 'object' ? s?.category : db.seasons.find(x => x.id === s)?.category) || 'GT',
    isMulticlassSeason: s => Boolean(s?.multiclass),
    getSeasonClassObjects: () => [],
    getDriverClassInSeason: () => null,
    getSeasonDrivers: sid => {
      const s = db.seasons.find(x => x.id === sid);
      return (s?.driverIds || []).map(id => db.drivers.find(d => d.id === id)).filter(Boolean);
    },
    sortOfficialRaces: list => list.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))),
    normalizeRaceResults: r => r.results || [],
    standings: sid => {
      const counts = { d1: 0, d2: 0 };
      db.races.filter(r => r.seasonId === sid).forEach(r => r.results.forEach(x => {
        counts[x.driverId] = (counts[x.driverId] || 0) + (x.position === 1 ? 25 : 18);
      }));
      return db.drivers.filter(d => db.seasons.find(s => s.id === sid).driverIds.includes(d.id))
        .map(d => ({ ...d, _s: { points: counts[d.id] || 0 } }))
        .sort((a, b) => b._s.points - a._s.points);
    },
    classStandings: () => [],
    calculateCategoryCompetitiveDifficulty: () => ({ score: 7.0 }),
    ratingFor: (d, cat) => (d.id === 'd2' && cat === 'cat_adorc_gts') ? 88 : (d.id === 'd1' && cat === 'GT' ? 95 : (cat === 'general' ? 85 : 70)),
    categoryStatsFor: () => ({ starts: 1, wins: 0, podiums: 1, poles: 0 }),
    getDriverRecentForm: () => []
  };
  vm.createContext(ctx);
  vm.runInContext(buildBlock, ctx);

  const adorcSeason = db.seasons[1];
  const ev = adorcSeason.schedule[0];
  const fcAdorc1 = ctx.projectionForSchedule(adorcSeason, ev);

  // In ADOCAR, MiniZRD's r_m1 and r_m2 must NOT be included (only 1 ADOCAR race analyzed!)
  assert.equal(fcAdorc1.audit.organizationId, 'org_adorc');
  assert.equal(fcAdorc1.audit.totalOfficialRacesAnalyzed, 1);
  assert.equal(fcAdorc1.winner.driverId, 'd2', 'En ADOCAR el favorito es d2, sin contaminarse con victorias de MiniZRD de d1');

  // Adding a new ADOCAR race and invalidating cache automatically updates the forecast
  db.races.push({ id: 'r_a2', seasonId: 's_adorc', category: 'cat_adorc_gts', trackId: 'tr_adorc', date: '2026-12-08', results: [{ driverId: 'd1', position: 1, pole: true }, { driverId: 'd2', position: 2 }] });
  cache.raceForecast.clear();
  const fcAdorc2 = ctx.projectionForSchedule(adorcSeason, ev);
  assert.equal(fcAdorc2.audit.totalOfficialRacesAnalyzed, 2);
  assert.notEqual(fcAdorc2.general.winner.winProbability, fcAdorc1.general.winner.winProbability);
});
