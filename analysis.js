// analysis.js

// 1. Navigation for Championship Analysis
function showChampView(view) {
    document.getElementById('champClasificacionView').classList.add('hidden');
    document.getElementById('champRondasView').classList.add('hidden');
    document.getElementById('champAnalisisView').classList.add('hidden');
    
    document.getElementById('btnClasificacion').classList.remove('active');
    document.getElementById('btnRondas').classList.remove('active');
    document.getElementById('btnAnalisis').classList.remove('active');
    
    if (view === 'clasificacion') {
        document.getElementById('champClasificacionView').classList.remove('hidden');
        document.getElementById('btnClasificacion').classList.add('active');
    } else if (view === 'rondas') {
        document.getElementById('champRondasView').classList.remove('hidden');
        document.getElementById('btnRondas').classList.add('active');
    } else if (view === 'analisis') {
        document.getElementById('champAnalisisView').classList.remove('hidden');
        document.getElementById('btnAnalisis').classList.add('active');
        renderChampCharts();
    }
}

// Ensure charts are updated if the analysis view is visible
window.triggerAnalysisUpdate = function() {
    if (document.getElementById('champAnalisisView') && !document.getElementById('champAnalisisView').classList.contains('hidden')) {
        renderChampCharts();
    }
    
    if (document.getElementById('head2head') && !document.getElementById('head2head').classList.contains('hidden')) {
        updateH2HDropdowns();
        renderHeadToHead();
    }
};

window.addEventListener('resize', () => {
    let v = document.getElementById('champAnalisisView');
    if (v && !v.classList.contains('hidden')) {
        clearTimeout(window._chartResizeTimer);
        window._chartResizeTimer = setTimeout(() => {
            renderChampCharts();
        }, 150);
    }
});

window.addEventListener('load', () => {
    if (typeof window.triggerAnalysisUpdate === 'function') {
        window.triggerAnalysisUpdate();
    }
});

let champCharts = {};
let posChartMode = 'standings'; // 'standings' | 'races'

window.setPosChartMode = function(mode) {
    posChartMode = mode;
    let b1 = document.getElementById('btnPosCampStandings');
    let b2 = document.getElementById('btnPosCampRaces');
    if (b1 && b2) {
        b1.classList.toggle('active', mode === 'standings');
        b2.classList.toggle('active', mode === 'races');
    }
    renderChampCharts();
};

const CHAMP_PALETTE = [
    '#f59e0b', // 1. Gold / Amber
    '#38bdf8', // 2. Sky Blue / Cyan
    '#ef4444', // 3. Crimson Red
    '#10b981', // 4. Emerald Green
    '#a855f7', // 5. Purple / Violet
    '#d97706', // 6. Bronze / Warm Ochre
    '#3b82f6', // 7. Cobalt Blue
    '#be123c', // 8. Dark Maroon / Rose
    '#f97316', // 9. Bright Orange
    '#14b8a6', // 10. Teal
    '#ec4899', // 11. Pink
    '#8b5cf6', // 12. Indigo
    '#06b6d4', // 13. Bright Cyan
    '#84cc16'  // 14. Lime Green
];

function getDriverChampColor(idx) {
    return CHAMP_PALETTE[idx % CHAMP_PALETTE.length];
}

function renderChampCharts() {
    let a = active();
    if (!a) return;

    let isMulti = typeof isMulticlassSeason === 'function' && isMulticlassSeason(a);
    let activeClass = (isMulti && typeof getValidatedClassTab === 'function' && typeof currentChampClassTab !== 'undefined')
        ? getValidatedClassTab(a, currentChampClassTab)
        : 'GENERAL';
    let isClassView = isMulti && activeClass !== 'GENERAL';
    let classLabel = isClassView && typeof getSeasonClassObject === 'function' ? getSeasonClassObject(a, activeClass).acronym : '';
    
    let races = db.races.filter(r => r.seasonId === a.id).slice().sort((x, y) => x.date.localeCompare(y.date) || String(x.id).localeCompare(String(y.id)));
    let st = isClassView && typeof classStandings === 'function' ? classStandings(a.id, activeClass) : standings(a.id);
    let top10 = st.slice(0, 10);
    
    // 1. Summary Cards
    let summaryHtml = '';
    let leader = st[0];
    if (leader) {
        let runnerUp = st[1];
        let gap = runnerUp ? leader._s.points - runnerUp._s.points : leader._s.points;
        summaryHtml += `<div class="card"><div class="statLabel">${isClassView ? `Líder ${esc(classLabel)}` : 'Líder del Campeonato'}</div><div class="statValue">${esc(leader.name)}</div><span class="pill">+${gap} pts s/ 2.º</span></div>`;
    }
    let mostWins = [...st].sort((x,y) => y._s.wins - x._s.wins)[0];
    if (mostWins && mostWins._s.wins > 0) {
        summaryHtml += `<div class="card"><div class="statLabel">${isClassView ? `Más Victorias (${esc(classLabel)})` : 'Más Victorias'}</div><div class="statValue">${esc(mostWins.name)}</div><span class="pill">${mostWins._s.wins} victorias</span></div>`;
    }
    let totalRaces = races.length;
    summaryHtml += `<div class="card"><div class="statLabel">Rondas Disputadas</div><div class="statValue">${totalRaces} <span style="font-size:16px;color:var(--muted);font-weight:400">/ ${a.rounds||'?'}</span></div><span class="pill">${st.length} pilotos${isClassView ? ` en ${esc(classLabel)}` : ' inscritos'}</span></div>`;
    
    document.getElementById('champAnalysisSummary').innerHTML = summaryHtml;
    
    if (races.length === 0) {
        // Clear all charts if no races
        Object.keys(champCharts).forEach(k => {
            if (champCharts[k]) { champCharts[k].destroy(); delete champCharts[k]; }
        });
        document.querySelectorAll('#champAnalisisView canvas').forEach(c => {
            if (c && c.getContext) {
                c.getContext('2d').clearRect(0, 0, c.width || 0, c.height || 0);
            }
        });
        return;
    }
    if (typeof Chart === 'undefined') {
        return;
    }
    
    // Common labels for rounds
    let labels = races.map((r, i) => `R${i+1}`);
    
    const getRaceEntryForDriver = (r, driverId) => {
        let res = normalizeRaceResults(r).find(x => x.driverId === driverId);
        if (!res) return null;
        if (isClassView && res.classId !== activeClass) return null;
        return res;
    };

    // Helpers
    const getDriverPointsEvolution = (driverId) => {
        let cumulative = 0;
        return races.map(r => {
            let res = getRaceEntryForDriver(r, driverId);
            let pts = res ? (isClassView ? Number(res.classPoints ?? res.points ?? 0) : Number(res.points ?? 0)) : 0;
            cumulative += pts;
            return cumulative;
        });
    };
    
    const getDriverPointsPerRound = (driverId) => {
        return races.map(r => {
            let res = getRaceEntryForDriver(r, driverId);
            return res ? (isClassView ? Number(res.classPoints ?? res.points ?? 0) : Number(res.points ?? 0)) : 0;
        });
    };
    
    // Calculate standings per round (championship table rank evolution)
    let standingsPerRound = [];
    let currentStats = {};
    let seasonPilots = isClassView ? st : (typeof getSeasonDrivers === 'function' ? getSeasonDrivers(a.id) : db.drivers);
    seasonPilots.forEach(d => currentStats[d.id] = { points: 0, wins: 0, podiums: 0, starts: 0 });
    
    races.forEach((r) => {
        let res = normalizeRaceResults(r);
        if (isClassView) {
            res = res.filter(x => x.classId === activeClass);
        }
        res.forEach(x => {
            if (currentStats[x.driverId]) {
                const posVal = isClassView ? Number(x.classPosition || x.position) : Number(x.position);
                const ptsVal = isClassView ? Number(x.classPoints ?? x.points ?? 0) : Number(x.points ?? 0);
                currentStats[x.driverId].starts++;
                currentStats[x.driverId].points += ptsVal;
                if (posVal === 1) currentStats[x.driverId].wins++;
                if (posVal > 0 && posVal <= 3) currentStats[x.driverId].podiums++;
            }
        });
        
        let sorted = seasonPilots.map(d => ({ id: d.id, stats: {...currentStats[d.id]} }))
            .sort((x, y) => y.stats.points - x.stats.points || y.stats.wins - x.stats.wins || y.stats.podiums - x.stats.podiums || y.stats.starts - x.stats.starts);
        
        let rankMap = {};
        sorted.forEach((d, i) => {
            if (d.stats.starts > 0) rankMap[d.id] = i + 1;
        });
        standingsPerRound.push(rankMap);
    });
    
    // Race finish position helper
    const getDriverFinishPositions = (driverId) => {
        return races.map(r => {
            let res = getRaceEntryForDriver(r, driverId);
            return res ? Number(isClassView ? (res.classPosition || res.position) : res.position) : null;
        });
    };
    
    let isLight = true;
    let maxDrivers = Math.max(8, top10.length);
    
    // =========================================================================
    // 1. chartPosicionCamp: FEATURED POSITION EVOLUTION (Matches Reference Image)
    // =========================================================================
    let positionDatasets = top10.map((d, i) => {
        let color = getDriverChampColor(i);
        let dataSeries = posChartMode === 'standings'
            ? standingsPerRound.map(s => s[d.id] || null)
            : getDriverFinishPositions(d.id);
        
        return {
            label: d.name.toUpperCase(),
            data: dataSeries,
            borderColor: color,
            backgroundColor: 'transparent',
            borderWidth: 2.5,
            tension: 0.15,
            spanGaps: false,
            pointRadius: 4.5,
            pointHoverRadius: 7,
            pointBackgroundColor: '#ffffff',
            pointBorderColor: color,
            pointBorderWidth: 2
        };
    });
    
    createOrUpdateChart('chartPosicionCamp', 'line', {
        labels: labels,
        datasets: positionDatasets
    }, {
        scales: {
            y: {
                reverse: true,
                min: 1,
                max: maxDrivers,
                ticks: {
                    stepSize: 1,
                    precision: 0,
                    color: isLight ? '#475569' : '#9da8b7',
                    font: { weight: 'bold', size: 11 }
                },
                grid: {
                    color: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'
                }
            },
            x: {
                ticks: {
                    color: isLight ? '#475569' : '#9da8b7',
                    font: { weight: 'bold', size: 11 }
                },
                grid: {
                    color: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'
                }
            }
        },
        plugins: {
            legend: {
                display: true,
                position: (window.innerWidth < 640 ? 'bottom' : 'right'),
                align: 'start',
                labels: {
                    boxWidth: 12,
                    boxHeight: 12,
                    padding: 10,
                    color: isLight ? '#334155' : '#c6ced8',
                    font: {
                        family: 'Inter, system-ui, sans-serif',
                        size: 11,
                        weight: '700'
                    }
                }
            },
            tooltip: {
                callbacks: {
                    label: function(context) {
                        let label = context.dataset.label || '';
                        let val = context.parsed.y;
                        return ` ${label}: Posición ${val}`;
                    }
                }
            }
        }
    });
    
    // =========================================================================
    // 2. chartEvolucionPuntos: ACCUMULATED POINTS EVOLUTION (Top 10)
    // =========================================================================
    createOrUpdateChart('chartEvolucionPuntos', 'line', {
        labels: labels,
        datasets: top10.map((d, i) => {
            let color = getDriverChampColor(i);
            return {
                label: d.name.toUpperCase(),
                data: getDriverPointsEvolution(d.id),
                borderColor: color,
                backgroundColor: 'transparent',
                borderWidth: 2.5,
                tension: 0.2,
                pointRadius: 4,
                pointHoverRadius: 6.5,
                pointBackgroundColor: '#ffffff',
                pointBorderColor: color,
                pointBorderWidth: 2
            };
        })
    }, {
        scales: {
            y: {
                beginAtZero: true,
                ticks: {
                    color: isLight ? '#475569' : '#9da8b7',
                    font: { weight: '600', size: 11 }
                },
                grid: {
                    color: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'
                }
            },
            x: {
                ticks: {
                    color: isLight ? '#475569' : '#9da8b7',
                    font: { weight: 'bold', size: 11 }
                },
                grid: {
                    color: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'
                }
            }
        },
        plugins: {
            legend: {
                display: true,
                position: (window.innerWidth < 640 ? 'bottom' : 'right'),
                align: 'start',
                labels: {
                    boxWidth: 12,
                    boxHeight: 12,
                    padding: 10,
                    color: isLight ? '#334155' : '#c6ced8',
                    font: {
                        family: 'Inter, system-ui, sans-serif',
                        size: 11,
                        weight: '700'
                    }
                }
            },
            tooltip: {
                callbacks: {
                    label: function(context) {
                        return ` ${context.dataset.label}: ${context.parsed.y} pts acumulados`;
                    }
                }
            }
        }
    });
    
    // =========================================================================
    // 3. chartBattle: TOP 5 CHAMPIONSHIP BATTLE
    // =========================================================================
    let top5 = st.slice(0, 5);
    createOrUpdateChart('chartBattle', 'line', {
        labels: labels,
        datasets: top5.map((d, i) => {
            let color = getDriverChampColor(i);
            return {
                label: d.name.toUpperCase(),
                data: standingsPerRound.map(s => s[d.id] || null),
                borderColor: color,
                backgroundColor: 'transparent',
                borderWidth: 2.5,
                tension: 0.15,
                pointRadius: 4.5,
                pointHoverRadius: 7,
                pointBackgroundColor: '#ffffff',
                pointBorderColor: color,
                pointBorderWidth: 2
            };
        })
    }, {
        scales: {
            y: {
                reverse: true,
                min: 1,
                max: 5,
                ticks: {
                    stepSize: 1,
                    precision: 0,
                    color: isLight ? '#475569' : '#9da8b7',
                    font: { weight: 'bold', size: 11 }
                },
                grid: {
                    color: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'
                }
            },
            x: {
                ticks: {
                    color: isLight ? '#475569' : '#9da8b7',
                    font: { weight: 'bold', size: 11 }
                },
                grid: {
                    color: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'
                }
            }
        },
        plugins: {
            legend: {
                display: true,
                position: (window.innerWidth < 640 ? 'bottom' : 'right'),
                align: 'start',
                labels: {
                    boxWidth: 12,
                    boxHeight: 12,
                    padding: 8,
                    color: isLight ? '#334155' : '#c6ced8',
                    font: {
                        family: 'Inter, system-ui, sans-serif',
                        size: 10,
                        weight: '700'
                    }
                }
            }
        }
    });
    
    // =========================================================================
    // 4. chartGap: GAP TO LEADER (Bar)
    // =========================================================================
    if (leader) {
        createOrUpdateChart('chartGap', 'bar', {
            labels: top10.map(d => d.name.toUpperCase()),
            datasets: [{
                label: 'Diferencia de Puntos',
                data: top10.map(d => Math.max(0, leader._s.points - d._s.points)),
                backgroundColor: top10.map((d, i) => i === 0 ? '#10b981' : '#ef4444cc'),
                borderColor: top10.map((d, i) => i === 0 ? '#10b981' : '#ef4444'),
                borderWidth: 1,
                borderRadius: 6
            }]
        }, {
            indexAxis: 'y',
            scales: {
                x: {
                    beginAtZero: true,
                    ticks: {
                        color: isLight ? '#475569' : '#9da8b7',
                        font: { weight: '600', size: 10 }
                    },
                    grid: {
                        color: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'
                    }
                },
                y: {
                    ticks: {
                        color: isLight ? '#334155' : '#c6ced8',
                        font: { weight: 'bold', size: 10 }
                    },
                    grid: { display: false }
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            return context.parsed.x === 0 ? ' Líder del campeonato (0 pts gap)' : ` -${context.parsed.x} pts respecto al líder`;
                        }
                    }
                }
            }
        });
    }
    
    // =========================================================================
    // 5. chartPuntosRonda: POINTS SCORED PER ROUND (Top 5)
    // =========================================================================
    createOrUpdateChart('chartPuntosRonda', 'bar', {
        labels: labels,
        datasets: top5.map((d, i) => ({
            label: d.name.toUpperCase(),
            data: getDriverPointsPerRound(d.id),
            backgroundColor: getDriverChampColor(i),
            borderRadius: 4
        }))
    }, {
        scales: {
            y: {
                beginAtZero: true,
                ticks: {
                    color: isLight ? '#475569' : '#9da8b7',
                    font: { weight: '600', size: 10 }
                },
                grid: {
                    color: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'
                }
            },
            x: {
                ticks: {
                    color: isLight ? '#475569' : '#9da8b7',
                    font: { weight: 'bold', size: 11 }
                },
                grid: { display: false }
            }
        },
        plugins: {
            legend: {
                display: true,
                position: (window.innerWidth < 640 ? 'bottom' : 'right'),
                align: 'start',
                labels: {
                    boxWidth: 12,
                    boxHeight: 12,
                    padding: 8,
                    color: isLight ? '#334155' : '#c6ced8',
                    font: {
                        family: 'Inter, system-ui, sans-serif',
                        size: 10,
                        weight: '700'
                    }
                }
            }
        }
    });
    
    // =========================================================================
    // 6. chartTeamPerf: CONSTRUCTOR / TEAM PERFORMANCE (Bar)
    // =========================================================================
    let tst = typeof teamStandings === 'function' ? teamStandings(a.id) : [];
    let topTeams = tst.slice(0, 8);
    
    createOrUpdateChart('chartTeamPerf', 'bar', {
        labels: topTeams.map(t => t.name.toUpperCase()),
        datasets: [{
            label: 'Puntos de Escudería',
            data: topTeams.map(t => t._s.points),
            backgroundColor: topTeams.map((t, i) => getDriverChampColor(i)),
            borderRadius: 6
        }]
    }, {
        indexAxis: 'y',
        scales: {
            x: {
                beginAtZero: true,
                ticks: {
                    color: isLight ? '#475569' : '#9da8b7',
                    font: { weight: '600', size: 10 }
                },
                grid: {
                    color: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'
                }
            },
            y: {
                ticks: {
                    color: isLight ? '#334155' : '#c6ced8',
                    font: { weight: 'bold', size: 10 }
                },
                grid: { display: false }
            }
        },
        plugins: {
            legend: { display: false },
            tooltip: {
                callbacks: {
                    label: function(context) {
                        return ` ${context.parsed.x} pts acumulados`;
                    }
                }
            }
        }
    });
}

// Chart.js helper with clean instance destruction and responsive defaults
function createOrUpdateChart(canvasId, type, data, options = {}) {
    if (typeof Chart === 'undefined') return;
    let el = document.getElementById(canvasId);
    if (!el) return;
    let ctx = el.getContext('2d');
    
    let isLight = true;
    
    let defaultOptions = {
        responsive: true,
        maintainAspectRatio: false,
        animation: {
            duration: 350
        },
        plugins: {
            legend: {
                labels: {
                    color: isLight ? '#334155' : '#c6ced8',
                    font: { family: 'Inter, system-ui, sans-serif' }
                }
            }
        },
        scales: {
            x: {
                ticks: { color: isLight ? '#475569' : '#9da8b7' },
                grid: { color: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)' }
            },
            y: {
                ticks: { color: isLight ? '#475569' : '#9da8b7' },
                grid: { color: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)' }
            }
        }
    };
    
    // Deep merge options
    let finalOptions = { ...defaultOptions, ...options };
    if (options.scales) {
        finalOptions.scales = { ...defaultOptions.scales, ...options.scales };
    }
    if (options.plugins) {
        finalOptions.plugins = { ...defaultOptions.plugins, ...options.plugins };
    }

    // Always destroy previous chart to prevent canvas resize feedback loops and scale state corruption
    if (champCharts[canvasId]) {
        champCharts[canvasId].destroy();
        champCharts[canvasId] = null;
    }
    
    Chart.defaults.color = isLight ? '#475569' : '#9da8b7';
    Chart.defaults.font.family = 'Inter, system-ui, -apple-system, sans-serif';
    champCharts[canvasId] = new Chart(ctx, {
        type: type,
        data: data,
        options: finalOptions
    });
}

// ==========================================
// HEAD TO HEAD
// ==========================================

let headToHeadMode = 'drivers';
let headToHeadReturnSection = 'ranking';

function openHeadToHead(mode='drivers',returnSection='ranking'){
    headToHeadReturnSection=returnSection;
    setHeadToHeadMode(mode,false);
    show('head2head');
}

function returnFromHeadToHead(){show(headToHeadReturnSection||'ranking')}

function setHeadToHeadMode(mode,refresh=true){
    headToHeadMode=mode==='teams'?'teams':'drivers';
    document.getElementById('btnH2HDrivers')?.classList.toggle('active',headToHeadMode==='drivers');
    document.getElementById('btnH2HTeams')?.classList.toggle('active',headToHeadMode==='teams');
    let subtitle=document.getElementById('h2hSubtitle');
    if(subtitle)subtitle.textContent=headToHeadMode==='teams'?'Compara dos escuderías usando sus resultados oficiales compartidos.':'Compara el rendimiento de dos pilotos lado a lado.';
    let a=document.getElementById('h2hPilotA'),b=document.getElementById('h2hPilotB');if(a)a.value='';if(b)b.value='';
    updateH2HDropdowns();
    if(refresh)renderHeadToHead();
}

function updateH2HDropdowns() {
    let hA = document.getElementById('h2hPilotA');
    let hB = document.getElementById('h2hPilotB');
    if (!hA || !hB) return;
    
    let valA = hA.value;
    let valB = hB.value;
    
    let entities=headToHeadMode==='teams'?(db.teams||[]).filter(t=>!isNoTeamName(t.name)):db.drivers;
    let noun=headToHeadMode==='teams'?'Equipo':'Piloto';
    let opts = `<option value="">Seleccionar ${noun}</option>` + entities.slice().sort((a,b) => a.name.localeCompare(b.name)).map(entity => `<option value="${entity.id}">${esc(entity.name)}</option>`).join('');
    
    hA.innerHTML = opts;
    hB.innerHTML = opts;
    
    if (entities.some(entity => entity.id === valA)) hA.value = valA;
    if (entities.some(entity => entity.id === valB)) hB.value = valB;
}

function renderHeadToHead(){return headToHeadMode==='teams'?renderTeamHeadToHead():renderDriverHeadToHead()}

function renderDriverHeadToHead() {
    let idA = document.getElementById('h2hPilotA').value;
    let idB = document.getElementById('h2hPilotB').value;
    let container = document.getElementById('h2hContent');
    
    if (!idA || !idB) {
        container.innerHTML = '<div class="empty">Selecciona dos pilotos para comparar.</div>';
        return;
    }
    if (idA === idB) {
        container.innerHTML = '<div class="empty">Por favor, selecciona dos pilotos distintos.</div>';
        return;
    }
    
    let dA = driver(idA);
    let dB = driver(idB);
    
    let tA = totalsFor(dA);
    let tB = totalsFor(dB);
    let ratingA = ratingFor(dA, 'general');
    let ratingB = ratingFor(dB, 'general');
    let rankA = historicalRanking('general').findIndex(x => x.id === idA) + 1;
    let rankB = historicalRanking('general').findIndex(x => x.id === idB) + 1;
    
    // Calculate global stats (Efectividad, Win Rate, Podium Rate)
    let winRateA = tA.starts ? Math.round((tA.wins/tA.starts)*100) : 0;
    let winRateB = tB.starts ? Math.round((tB.wins/tB.starts)*100) : 0;
    let podRateA = tA.starts ? Math.round((tA.podiums/tA.starts)*100) : 0;
    let podRateB = tB.starts ? Math.round((tB.podiums/tB.starts)*100) : 0;
    
    let activeSeason = active();
    let seasonTitle = activeSeason ? activeSeason.name : '';
    let ssA = activeSeason ? seasonStatsFor(dA, activeSeason.id) : emptyStats();
    let ssB = activeSeason ? seasonStatsFor(dB, activeSeason.id) : emptyStats();
    let rkA = activeSeason && ssA.starts > 0 ? standings(activeSeason.id).findIndex(x => x.id === idA) + 1 : 0;
    let rkB = activeSeason && ssB.starts > 0 ? standings(activeSeason.id).findIndex(x => x.id === idB) + 1 : 0;
    let versusRaces = db.races.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(r=>{
        let results=normalizeRaceResults(r),a=results.find(x=>x.driverId===idA),b=results.find(x=>x.driverId===idB);
        return a&&b?{race:r,a,b,winner:a.position<b.position?idA:(b.position<a.position?idB:null),category:normalizeCategory(r.category||getSeasonCategory(r.seasonId))}:null;
    }).filter(Boolean);
    let versusWinsA=versusRaces.filter(x=>x.winner===idA).length,versusWinsB=versusRaces.filter(x=>x.winner===idB).length;
    
    // Helper to generate a comparison row
    const cmp = (valA, valB, label, inverse = false) => {
        let winA = inverse ? valA < valB : valA > valB;
        let winB = inverse ? valB < valA : valB > valA;
        if(valA === valB) { winA = false; winB = false; }
        // Special case for missing rank
        if(inverse && valA === 0) { winA = false; winB = true; }
        if(inverse && valB === 0) { winA = true; winB = false; }
        if(inverse && valA === 0 && valB === 0) { winA = false; winB = false; }
        
        return `
        <tr>
            <td class="h2hVal ${winA ? 'h2hWinner' : ''}">${valA || (inverse ? '—' : '0')}</td>
            <td class="h2hLabel">${label}</td>
            <td class="h2hVal ${winB ? 'h2hWinner' : ''}">${valB || (inverse ? '—' : '0')}</td>
        </tr>`;
    };
    
    // Bar chart comparison helper
    const bar = (valA, valB, label, isPercent = false) => {
        let max = Math.max(valA, valB) || 1;
        let pctA = (valA / max) * 100;
        let pctB = (valB / max) * 100;
        if(isPercent) { pctA = valA; pctB = valB; }
        
        return `
        <div class="barChartWrapper">
            <div class="barRow">
                <div class="barValue ${valA > valB ? 'h2hWinner' : ''}">${valA}${isPercent?'%':''}</div>
                <div class="barTrack"><div class="barFill" style="width: ${pctA}%; float: right;"></div></div>
                <div class="barLabel" style="text-align: center;">${label}</div>
                <div class="barTrack"><div class="barFill" style="width: ${pctB}%;"></div></div>
                <div class="barValue ${valB > valA ? 'h2hWinner' : ''}" style="text-align: left;">${valB}${isPercent?'%':''}</div>
            </div>
        </div>`;
    };

    let html = `
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px;">
        <div class="card" style="text-align: center;">
            <div style="display: flex; justify-content: center;">
                ${avatar(dA, 'profileHeroPhoto')}
            </div>
            <h2 style="margin: 10px 0 4px;">${esc(dA.name)} ${typeof driverNumberBadge==='function'?driverNumberBadge(dA):''}</h2>
            <div class="muted small">${esc(dA.team)}</div>
        </div>
        <div class="card" style="text-align: center;">
            <div style="display: flex; justify-content: center;">
                ${avatar(dB, 'profileHeroPhoto')}
            </div>
            <h2 style="margin: 10px 0 4px;">${esc(dB.name)} ${typeof driverNumberBadge==='function'?driverNumberBadge(dB):''}</h2>
            <div class="muted small">${esc(dB.team)}</div>
        </div>
    </div>
    
    <div class="card section" style="background: var(--bg);">
        <h3 style="margin-top: 0; text-align: center;">Comparación Global (Histórica)</h3>
        
        ${bar(ratingA, ratingB, 'OVR Rating', true)}
        ${bar(winRateA, winRateB, 'Win Rate', true)}
        ${bar(podRateA, podRateB, 'Podium Rate', true)}
        
        <table class="h2hTable">
            <tr>
                <th>${esc(dA.name)}</th>
                <th>Estadística</th>
                <th>${esc(dB.name)}</th>
            </tr>
            ${cmp(rankA, rankB, 'Rank Global', true)}
            ${cmp(ratingA, ratingB, 'OVR Rating')}
            ${cmp(tA.titles, tB.titles, 'Campeonatos')}
            ${cmp(tA.points, tB.points, 'Puntos Totales')}
            ${cmp(tA.wins, tB.wins, 'Victorias')}
            ${cmp(tA.podiums, tB.podiums, 'Podios')}
            ${cmp(tA.poles, tB.poles, 'Poles')}
            ${cmp(tA.starts, tB.starts, 'Carreras Disputadas')}
        </table>
    </div>
    
    ${activeSeason ? `
    <div class="card section" style="background: var(--bg);">
        <h3 style="margin-top: 0; text-align: center;">${esc(seasonTitle)}</h3>
        <table class="h2hTable">
            <tr>
                <th>${esc(dA.name)}</th>
                <th>En esta temporada</th>
                <th>${esc(dB.name)}</th>
            </tr>
            ${cmp(rkA, rkB, 'Posición Campeonato', true)}
            ${cmp(ssA.points, ssB.points, 'Puntos')}
            ${cmp(ssA.wins, ssB.wins, 'Victorias')}
            ${cmp(ssA.podiums, ssB.podiums, 'Podios')}
            ${cmp(ssA.poles, ssB.poles, 'Poles')}
            ${cmp(ssA.starts, ssB.starts, 'Carreras Disputadas')}
        </table>
    </div>
    ` : ''}
    <div class="card section versusOfficial">
      <div class="eyebrow">Resultados oficiales compartidos</div>
      <h3>VERSUS</h3>
      ${versusRaces.length?`<div class="versusSummary">${esc(dA.name)} ganó ${versusWinsA} de ${versusRaces.length} enfrentamientos · ${esc(dB.name)} ganó ${versusWinsB}</div><div class="versusList">${versusRaces.map(v=>`<div><span>${getCategoryBadge(v.category)} ${esc(v.race.name)} · ${fmt(v.race.date)}</span><b>${v.a.position}.º ${esc(dA.name)} ${v.winner===idA?'✅':''} — ${v.b.position}.º ${esc(dB.name)} ${v.winner===idB?'✅':''}</b></div>`).join('')}</div>`:'<div class="empty">No existen carreras oficiales en las que ambos pilotos hayan participado.</div>'}
    </div>
    `;
    
    container.innerHTML = html;
}

function teamRaceAggregate(race,teamId){
    return window.MiniZRDTeamHeadToHead.aggregateTeamRace(normalizeRaceResults(race),teamId);
}

function teamH2HLogo(t){
    return t.logo?`<img class="h2hTeamLogo" src="${esc(t.logo)}" alt="${esc(t.name)}" onerror="this.outerHTML='<div class=&quot;h2hTeamLogo fallback&quot;>${esc(initials(t.name))}</div>'">`:`<div class="h2hTeamLogo fallback">${esc(initials(t.name))}</div>`;
}

function renderTeamHeadToHead(){
    let idA=document.getElementById('h2hPilotA')?.value,idB=document.getElementById('h2hPilotB')?.value,container=document.getElementById('h2hContent');
    if(!container)return;
    if(!idA||!idB){container.innerHTML='<div class="empty">Selecciona dos equipos para comparar.</div>';return}
    if(idA===idB){container.innerHTML='<div class="empty">Selecciona dos equipos distintos.</div>';return}
    let teamA=team(idA),teamB=team(idB);if(!teamA||!teamB){container.innerHTML='<div class="empty">No se encontraron las escuderías seleccionadas.</div>';return}
    let totalsA=teamHistoricalTotals(idA),totalsB=teamHistoricalTotals(idB),hall=teamHallRanking(),ratingA=hall.find(x=>x.id===idA)?._rating||0,ratingB=hall.find(x=>x.id===idB)?._rating||0,rankA=hall.findIndex(x=>x.id===idA)+1,rankB=hall.findIndex(x=>x.id===idB)+1;
    let teamRacesA=db.races.filter(r=>teamRaceAggregate(r,idA)),teamRacesB=db.races.filter(r=>teamRaceAggregate(r,idB)),winRateA=totalsA.races?Math.round(totalsA.wins/totalsA.races*100):0,winRateB=totalsB.races?Math.round(totalsB.wins/totalsB.races*100):0,podiumRaceA=teamRacesA.length?Math.round(teamRacesA.filter(r=>teamRaceAggregate(r,idA).podiums>0).length/teamRacesA.length*100):0,podiumRaceB=teamRacesB.length?Math.round(teamRacesB.filter(r=>teamRaceAggregate(r,idB).podiums>0).length/teamRacesB.length*100):0;
    let versusRaces=db.races.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(r=>{let a=teamRaceAggregate(r,idA),b=teamRaceAggregate(r,idB);if(!a||!b)return null;let winner=window.MiniZRDTeamHeadToHead.compareTeamRace(a,b,idA,idB);return {race:r,a,b,winner,category:normalizeCategory(r.category||getSeasonCategory(r.seasonId))}}).filter(Boolean);
    let directWinsA=versusRaces.filter(x=>x.winner===idA).length,directWinsB=versusRaces.filter(x=>x.winner===idB).length,sharedPointsA=versusRaces.reduce((n,x)=>n+x.a.points,0),sharedPointsB=versusRaces.reduce((n,x)=>n+x.b.points,0);
    let season=active(),seasonA=season?teamStatsFor(idA,season.id):emptyStats(),seasonB=season?teamStatsFor(idB,season.id):emptyStats(),seasonTable=season?teamStandings(season.id):[],seasonRankA=seasonA.starts?seasonTable.findIndex(x=>x.id===idA)+1:0,seasonRankB=seasonB.starts?seasonTable.findIndex(x=>x.id===idB)+1:0;
    const cmp=(a,b,label,inverse=false)=>{let winA=inverse?a>0&&(b===0||a<b):a>b,winB=inverse?b>0&&(a===0||b<a):b>a,displayA=inverse&&!a?'—':a,displayB=inverse&&!b?'—':b;return `<tr><td class="h2hVal ${winA?'h2hWinner':''}">${displayA}</td><td class="h2hLabel">${label}</td><td class="h2hVal ${winB?'h2hWinner':''}">${displayB}</td></tr>`};
    const bar=(a,b,label,isPercent=false)=>{let max=isPercent?100:(Math.max(a,b)||1);return `<div class="barChartWrapper"><div class="barRow"><div class="barValue ${a>b?'h2hWinner':''}">${a}${isPercent?'%':''}</div><div class="barTrack"><div class="barFill" style="width:${Math.min(100,a/max*100)}%;float:right"></div></div><div class="barLabel">${label}</div><div class="barTrack"><div class="barFill" style="width:${Math.min(100,b/max*100)}%"></div></div><div class="barValue ${b>a?'h2hWinner':''}" style="text-align:left">${b}${isPercent?'%':''}</div></div></div>`};
    container.innerHTML=`
      <div class="h2hEntityGrid"><div class="card h2hTeamHero" onclick="showTeamProfile('${idA}')">${teamH2HLogo(teamA)}<h2>${esc(teamA.name)}</h2><span>${esc(teamA.country||'Escudería oficial')}</span></div><div class="card h2hTeamHero" onclick="showTeamProfile('${idB}')">${teamH2HLogo(teamB)}<h2>${esc(teamB.name)}</h2><span>${esc(teamB.country||'Escudería oficial')}</span></div></div>
      <div class="card section" style="background:var(--bg)"><div class="eyebrow">Historial completo</div><h3 class="h2hSectionTitle">Comparación global de equipos</h3>${bar(ratingA,ratingB,'Rating',true)}${bar(winRateA,winRateB,'Win Rate',true)}${bar(podiumRaceA,podiumRaceB,'Carreras con podio',true)}<table class="h2hTable"><tr><th>${esc(teamA.name)}</th><th>Estadística</th><th>${esc(teamB.name)}</th></tr>${cmp(rankA,rankB,'Rank de equipos',true)}${cmp(ratingA,ratingB,'Rating histórico')}${cmp(totalsA.titles,totalsB.titles,'Campeonatos')}${cmp(totalsA.points,totalsB.points,'Puntos totales')}${cmp(totalsA.wins,totalsB.wins,'Victorias')}${cmp(totalsA.podiums,totalsB.podiums,'Podios')}${cmp(totalsA.poles,totalsB.poles,'Poles')}${cmp(totalsA.races,totalsB.races,'Carreras disputadas')}</table></div>
      ${season?`<div class="card section" style="background:var(--bg)"><div class="eyebrow">Campeonato activo</div><h3 class="h2hSectionTitle">${esc(season.name)} · ${categoryLabel(season.category)}</h3><table class="h2hTable"><tr><th>${esc(teamA.name)}</th><th>Temporada actual</th><th>${esc(teamB.name)}</th></tr>${cmp(seasonRankA,seasonRankB,'Posición campeonato',true)}${cmp(seasonA.points,seasonB.points,'Puntos')}${cmp(seasonA.wins,seasonB.wins,'Victorias')}${cmp(seasonA.podiums,seasonB.podiums,'Podios')}${cmp(seasonA.poles,seasonB.poles,'Poles')}${cmp(seasonA.starts,seasonB.starts,'Carreras')}</table></div>`:''}
      <div class="card section versusOfficial"><div class="eyebrow">Resultados oficiales compartidos</div><h3>VERSUS DE EQUIPOS</h3>${versusRaces.length?`<div class="versusSummary">${esc(teamA.name)} ganó ${directWinsA} de ${versusRaces.length} duelos · ${esc(teamB.name)} ganó ${directWinsB} · Puntos directos ${sharedPointsA}-${sharedPointsB}</div><div class="versusList">${versusRaces.map(v=>`<div><span>${getCategoryBadge(v.category)} ${esc(v.race.name)} · ${fmt(v.race.date)}</span><b>${esc(teamA.name)} ${v.a.points} pts ${v.winner===idA?'✅':''} — ${v.b.points} pts ${esc(teamB.name)} ${v.winner===idB?'✅':''}</b><small>Mejor posición: ${v.a.bestPosition}.º vs ${v.b.bestPosition}.º · Podios: ${v.a.podiums}-${v.b.podiums} · Poles: ${v.a.poles}-${v.b.poles}</small></div>`).join('')}</div>`:'<div class="empty">No existen carreras oficiales en las que ambos equipos hayan participado.</div>'}</div>`;
}
