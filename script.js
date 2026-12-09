const navItems=[['inicio','Inicio'],['temporadas','Temporadas'],['campeonato','Campeonato'],['ranking','Hall of Fame'],['pilotos','Pilotos'],['equipos','Equipos'],['resultados','Resultados'],['pistas','Pistas'],['admin','Admin']];
let isAdmin = false;
let currentAdminEmail = '';
let _driverNumbersSyncAttempted = false;
const firebaseConfig = { apiKey: "AIzaSyATJkyeA_gX5KLCkoUXCJbFQ7FUIagxU6I", authDomain: "minizrdlopeztrack.firebaseapp.com", databaseURL: "https://minizrdlopeztrack-default-rtdb.firebaseio.com", projectId: "minizrdlopeztrack", storageBucket: "minizrdlopeztrack.firebasestorage.app", messagingSenderId: "843618773228", appId: "1:843618773228:web:0dcd1680fc209ac105ddc9" };
firebase.initializeApp(firebaseConfig);
const database = firebase.database();
const dbRef = database.ref('minizrd_data');

const CategoriesLib=window.MiniZRDCategories;
const MulticlassLib=window.MiniZRDMulticlass;
const OrgLib=window.RaceCoreOrganizations;
const ForecastEngine=window.RaceCoreForecastEngine;
let CATEGORIES={
  GT:{key:'GT',id:'GT',name:'GTS',acronym:'GTS',label:'GTS',color:'#f59e0b',description:'Categoría oficial GTS de MiniZRD.',icon:'🏎️',className:'gt',archived:false,order:0},
  GTP:{key:'GTP',id:'GTP',name:'GTP',acronym:'GTP',label:'GTP',color:'#ef4444',description:'Categoría oficial GTP de MiniZRD.',icon:'⚡',className:'gtp',archived:false,order:1},
  PRO_AM:{key:'PRO_AM',id:'PRO_AM',name:'PRO/AM',acronym:'PRO/AM',label:'PRO/AM',color:'#2563eb',description:'Categoría oficial PRO/AM de MiniZRD.',icon:'🔵',className:'proam',archived:false,order:2}
};
let CATEGORY_KEYS=Object.keys(CATEGORIES);
CATEGORIES.GTS=CATEGORIES.GT;

function createEmptyDerivedCache(){
  return{
    raceResults:new Map(),
    seasonStats:new Map(),
    classSeasonStats:new Map(),
    driverStandings:new Map(),
    classStandings:new Map(),
    teamStandings:new Map(),
    seasonChampions:new Map(),
    participatingCats:new Map(),
    categoryStats:new Map(),
    driverTotals:new Map(),
    categoryRating:new Map(),
    generalRating:new Map(),
    catHasPoles:new Map(),
    catFieldMetrics:new Map(),
    prelimGlobal:new Map(),
    catAvgPrelim:new Map(),
    historicalRanking:new Map(),
    raceForecast:new Map()
  };
}
let _derivedCache=createEmptyDerivedCache();
function invalidateDerivedCache(){
  _derivedCache=createEmptyDerivedCache();
}

function getAllCategoryObjects(includeArchived=false){
  return CategoriesLib.getAllCategories(db,includeArchived);
}
function getOrgCategoryObjects(orgId=currentOrgId(),includeArchived=false){
  return CategoriesLib.getCategoriesForOrganization(db,orgId,includeArchived);
}
function getCategoryOrgId(catOrId){
  if(catOrId&&typeof catOrId==='object'&&catOrId.organizationId)return catOrId.organizationId;
  const cid=typeof catOrId==='object'?catOrId?.id:catOrId;
  if(typeof CategoriesLib!=='undefined'&&CategoriesLib&&typeof CategoriesLib.getCategoryOrganizationId==='function'){
    return CategoriesLib.getCategoryOrganizationId(db,cid);
  }
  return OrgLib?OrgLib.DEFAULT_ORG_ID:'org_minizrd';
}
function getCategoryOrgObj(catOrId){
  if(!OrgLib)return null;
  const cid=typeof catOrId==='object'?catOrId?.id:catOrId;
  const oid=(typeof catOrId==='object'&&catOrId?.organizationId)
    ? catOrId.organizationId
    : CategoriesLib.getCategoryOrganizationId(db,cid);
  return OrgLib.getOrganization(db,oid);
}
function hasDuplicateCategoryAcronymAcrossOrgs(acronym){
  const lower=String(acronym||'').trim().toLowerCase();
  if(!lower)return false;
  const orgs=new Set(
    getAllCategoryObjects(true)
      .filter(c=>String(c.acronym||'').trim().toLowerCase()===lower)
      .map(c=>CategoriesLib.normalizeOrganizationId(c.organizationId))
  );
  return orgs.size>1;
}
function getAllCategoryIds(includeArchived=false){
  return includeArchived?CategoriesLib.getAllCategoryIds(db):CategoriesLib.getActiveCategoryIds(db);
}
function refreshCategoryLookups(){
  CategoriesLib.ensureCategoriesCatalog(db);
  const next={};
  CategoriesLib.getAllCategories(db,true).forEach(cat=>{
    next[cat.id]={...cat,key:cat.id,label:cat.acronym};
  });
  if(next.GT)next.GTS=next.GT;
  CATEGORIES=next;
  CATEGORY_KEYS=CategoriesLib.getActiveCategoryIds(db);
  invalidateDerivedCache();
}
function normalizeCategory(value,orgId=null){return CategoriesLib.normalizeCategoryId(db,value,orgId)}
function categoryObject(value){return CategoriesLib.getCategoryById(db,value)}
function categoryLabel(value){return categoryObject(value).acronym}
function categoryFullName(value){return categoryObject(value).name}
const CATEGORY_DIFFICULTY=window.MiniZRDCategoryDifficulty.CATEGORY_DIFFICULTY;
function getCategoryDifficulty(category){return window.MiniZRDCategoryDifficulty.getCategoryDifficulty(category)}

const demo={site:'RACECORE',activeOrganization:'ALL',activeSeason:null,points:[25,18,15,12,10,8,6,4,2,1],pole:false,fast:false,organizations:[],disciplines:[],categories:[],seasons:[],drivers:[],tracks:[],races:[],teams:[],newsHistory:[]};
let savedLocal=null;try{savedLocal=JSON.parse(localStorage.getItem('minizrd_data'));}catch(e){}
let db=savedLocal&&savedLocal.seasons?savedLocal:JSON.parse(JSON.stringify(demo));
let selectedPublicOrgId='ALL';
const _initialLocalSeason=savedLocal?.seasons?.find(s=>s.id===savedLocal?.activeSeason);
let selectedPublicSeasonId=(_initialLocalSeason&&!_initialLocalSeason.archived)?_initialLocalSeason.id:null;
function normStats(x){return {points:+(x?.points||0),starts:+(x?.starts||0),wins:+(x?.wins||0),podiums:+(x?.podiums||0),poles:+(x?.poles||0),fast:+(x?.fast||0),titles:+(x?.titles||0),teamTitles:+(x?.teamTitles||0)} }

function isNoTeamName(str){
  if(!str) return true;
  let s = String(str).trim().toLowerCase();
  return s === 'sin equipo' || s === 'sin_equipo' || s === 'no team' || s === 'unassigned' || s === 'independent' || s === 'ninguno' || s === 'none' || s === 'null' || s === 'undefined' || s === '—';
}

function initDbStructure(){
  invalidateDerivedCache();
  if(!db.site || db.site==='MiniZRD Lopez Track' || db.site==='MiniZRD')db.site='RACECORE';
  if(OrgLib)OrgLib.ensureOrganizationsMigration(db);
  if(!selectedPublicOrgId || (selectedPublicOrgId!=='ALL' && !(db.organizations||[]).some(o=>o.id===selectedPublicOrgId))){
    selectedPublicOrgId=OrgLib?OrgLib.ALL_ORGS_ID:'ALL';
  }
  if(!Array.isArray(db.newsHistory))db.newsHistory=[];
  if(!Array.isArray(db.teams))db.teams=[];
  // Purga de seguridad: JAMÁS permitir una entidad llamada "Sin Equipo" o similar
  db.teams = db.teams.filter(t => !isNoTeamName(t.name));
  refreshCategoryLookups();
  const validCatSet=new Set(getAllCategoryIds(true));

  if(!Array.isArray(db.drivers))db.drivers=[];
  // Migración y saneamiento de pilotos
  db.drivers.forEach(d=>{
    if(d.nickname==null)d.nickname='';
    d.career={...{points:0,starts:0,wins:0,podiums:0,poles:0,fast:0,titles:0,teamTitles:0},...(d.career||{})};
    if(!d.career.categoryTitles||typeof d.career.categoryTitles!=='object')d.career.categoryTitles={};
    Object.entries(CategoriesLib.LEGACY_TITLE_FIELDS).forEach(([cid,field])=>{
      const val=Number(d.career[field]||0);
      if(val>0&&d.career.categoryTitles[cid]===undefined)d.career.categoryTitles[cid]=val;
    });
    if(!d.seasonStats)d.seasonStats={};
    if(Array.isArray(d.categories))d.categories=[...new Set(d.categories.map(normalizeCategory).filter(c=>validCatSet.has(c)))];
    if(d.category){d.category=normalizeCategory(d.category);}else if(Array.isArray(d.categories)&&d.categories.length){d.category=normalizeCategory(d.categories[0]);}
    if(d.team && isNoTeamName(d.team)){
      d.team = '';
      d.teamId = null;
    } else if(d.teamId){
      let existing = db.teams.find(t => t.id === d.teamId || t.name.trim().toLowerCase() === String(d.team||'').trim().toLowerCase());
      if(existing){
        d.teamId = existing.id;
        d.team = existing.name;
      } else if(d.team && d.team.trim()){
        let matchByName = db.teams.find(t => t.name.trim().toLowerCase() === d.team.trim().toLowerCase());
        if(matchByName){
          d.teamId = matchByName.id;
          d.team = matchByName.name;
        }
      }
    } else if(d.team && d.team.trim()){
      let existing = db.teams.find(t => t.name.trim().toLowerCase() === d.team.trim().toLowerCase());
      if(!existing){
        existing = {
          id: 'team_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
          name: d.team.trim(),
          country: d.country || '',
          bio: '',
          logo: ''
        };
        db.teams.push(existing);
      }
      d.teamId = existing.id;
      d.team = existing.name;
    }
    if(OrgLib && typeof OrgLib.normalizeDriverOrgProfiles === 'function'){
      OrgLib.normalizeDriverOrgProfiles(db, d, (_, cid) => getCategoryOrgId(cid));
    }
  });

  db.teams.forEach(t => {
    if(!Array.isArray(t.driverIds)) t.driverIds = [];
    t.driverIds = t.driverIds.filter(did => {
      let d = db.drivers.find(x => x.id === did);
      return d && d.teamId === t.id;
    });
    db.drivers.forEach(d => {
      if(d.teamId === t.id && !t.driverIds.includes(d.id)){
        t.driverIds.push(d.id);
      }
    });
    // El cargo se conserva como un dato manual del equipo. Nunca se infiere
    // a partir del orden por rendimiento y sólo puede apuntar a un piloto oficial.
    if(!t.bossDriverId || !t.driverIds.includes(t.bossDriverId)){
      t.bossDriverId = null;
    }
  });

  if(!Array.isArray(db.seasons))db.seasons=[];
  db.seasons.forEach(s=>{
    s.rounds=Number(s.rounds||0);
    if(!s.rounds)s.rounds=8;
    s.archived=Boolean(s.archived);
    s.category=normalizeCategory(s.category||(s.name&&s.name.toUpperCase().includes('GTP')?'GTP':'GT'));
    s.multiclass=Boolean(s.multiclass);
    if(s.multiclass&&MulticlassLib){
      const normClasses=MulticlassLib.normalizeSeasonClasses(s,db,normalizeCategory);
      if(normClasses.length>=2){
        s.classes=normClasses;
      }else{
        s.multiclass=false;
        s.classes=[];
      }
    }else if(!Array.isArray(s.classes)){
      s.classes=[];
    }
    if(!s.driverClasses||typeof s.driverClasses!=='object')s.driverClasses={};
    if(!s.classScoring||typeof s.classScoring!=='object')s.classScoring={};
    if(s.image===undefined)s.image='';
    if(s.rules===undefined)s.rules=s.desc||'';
    if(!Array.isArray(s.schedule))s.schedule=[];
    s.champType = s.champType || 'both'; // 'both' | 'individual' | 'teams'
    if(!s.driverTeams) s.driverTeams = {};
    if(!Array.isArray(s.driverIds)){
      let set=new Set();
      (db.races||[]).filter(r=>r.seasonId===s.id).forEach(r=>{
        (r.results||r.grid||[]).forEach(x=>{
          let id=typeof x==='string'?x:x.driverId;
          if(id)set.add(id);
        });
      });
      s.driverIds=set.size>0?Array.from(set):(db.drivers||[]).map(d=>d.id);
    }
    s.driverIds.forEach(did => {
      if(s.driverTeams[did] === undefined || (s.driverTeams[did] === null && driver(did)?.teamId)){
        let d = driver(did);
        s.driverTeams[did] = (d?.teamId && db.teams.some(t=>t.id===d.teamId)) ? d.teamId : null;
      }
    });
  });

  if(!db.seasons.some(s=>s.id===db.activeSeason))db.activeSeason=(db.seasons.find(s=>!s.archived)||db.seasons[0])?.id||null;
  if(!Array.isArray(db.tracks))db.tracks=[];
  db.tracks.forEach(t=>{
    if(!t.records||typeof t.records!=='object')t.records={};
    if(t.recordGT===undefined)t.recordGT=null;
    if(t.recordGTP===undefined)t.recordGTP=null;
    if(t.recordLMGYRO===undefined)t.recordLMGYRO=null;
    if(t.recordPROAM===undefined)t.recordPROAM=null;
    if(t.record&&!t.recordGT){
      t.recordGT={driverId:'',time:t.record,seasonName:'',round:''};
    }
    Object.entries(CategoriesLib.LEGACY_RECORD_FIELDS).forEach(([cid,field])=>{
      const rec=t[field];
      if(rec&&(rec.time||rec.driverId)&&!t.records[cid]){
        t.records[cid]={
          driverId:String(rec.driverId||'').trim(),
          time:String(rec.time||'').trim(),
          championship:String(rec.championship||rec.seasonName||'').trim(),
          round:String(rec.round||'').trim()
        };
      }
    });
  });
  if(!Array.isArray(db.races))db.races=[];
  db.races.forEach(r => {
    let s = db.seasons.find(s=>s.id===r.seasonId);
    r.category=normalizeCategory(s?.category||r.category||'GT');
    (r.results || r.grid || []).forEach(x => {
      if(x && typeof x === 'object'){
        if(x.teamId === undefined || x.teamId === null){
          x.teamId = s?.driverTeams?.[x.driverId] || driver(x.driverId)?.teamId || null;
        }
        if(x.teamId && !db.teams.some(t => t.id === x.teamId)){
          x.teamId = null;
        }
        x.category=r.category;
        x.seasonId=r.seasonId;
        x.raceId=r.id;
        x.trackId=r.trackId||'';
        let raceDriver=driver(x.driverId);if(raceDriver){if(!Array.isArray(raceDriver.categories))raceDriver.categories=[];if(!raceDriver.categories.includes(r.category))raceDriver.categories.push(r.category)}
      }
    });
  });
  db.newsHistory.forEach(n=>{
    if(!n||typeof n!=='object')return;
    const ids=Array.isArray(n.categoryIds)&&n.categoryIds.length
      ? [...new Set(n.categoryIds.map(normalizeCategory))]
      : [normalizeCategory(n.cat||'GT')];
    n.categoryIds=ids;
    n.cat=ids[0];
  });
  if(!db.points?.length)db.points=[25,18,15,12,10,8,6,4,2,1];
  invalidateDerivedCache();
}
let remoteReady=false;
let lastRemoteUpdatedAt=0;
let pendingFirebaseWrites=0;
let firebaseSaveQueue=Promise.resolve();
let localCacheAvailable=true;
const LOCAL_CACHE_MEDIA_LIMIT=3500000;
let bootDone=false;
let bootFinishPending=false;
let bootTimeoutId=null;
let bootProgressHintId=null;
let bootAuthFallbackId=null;
let bootWindowFallbackId=null;
let pageWindowLoaded=(typeof document!=='undefined'&&document.readyState==='complete');
let authStateReady=false;
let localLoadingTimer=null;
let idbHasSnapshot=false;
const IDB_NAME='minizrd_cache_v1';
const IDB_STORE='snapshots';

if(typeof window!=='undefined'&&!pageWindowLoaded){
  window.addEventListener('load',()=>{
    pageWindowLoaded=true;
    maybeFinishInitialLoad();
  },{once:true});
}

function openSnapshotIdb(){
  return new Promise((resolve)=>{
    if(typeof indexedDB==='undefined'){resolve(null);return}
    try{
      const req=indexedDB.open(IDB_NAME,1);
      req.onupgradeneeded=()=>{
        try{if(!req.result.objectStoreNames.contains(IDB_STORE))req.result.createObjectStore(IDB_STORE);}catch(_){}
      };
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>resolve(null);
    }catch(_){resolve(null)}
  });
}
async function idbGetSnapshot(){
  const conn=await openSnapshotIdb();
  if(!conn)return null;
  return new Promise(resolve=>{
    try{
      const tx=conn.transaction(IDB_STORE,'readonly');
      const req=tx.objectStore(IDB_STORE).get('latest');
      req.onsuccess=()=>resolve(req.result||null);
      req.onerror=()=>resolve(null);
    }catch(_){resolve(null)}
  });
}
async function idbSetSnapshot(snapshot){
  const conn=await openSnapshotIdb();
  if(!conn||!snapshot)return false;
  return new Promise(resolve=>{
    try{
      const tx=conn.transaction(IDB_STORE,'readwrite');
      tx.objectStore(IDB_STORE).put({updatedAt:Number(snapshot.updatedAt||0),savedAt:Date.now(),data:snapshot},'latest');
      tx.oncomplete=()=>{idbHasSnapshot=true;resolve(true)};
      tx.onerror=()=>resolve(false);
    }catch(_){resolve(false)}
  });
}

function setBootLoaderState(state,title='Cargando RACECORE...',sub='THE CORE OF COMPETITION · Sincronizando organizaciones, campeonatos y estadísticas oficiales'){
  const el=document.getElementById('appBootLoader');
  if(!el)return;
  const titleEl=document.getElementById('bootLoaderTitle');
  const subEl=document.getElementById('bootLoaderSub');
  const actionsEl=document.getElementById('bootLoaderActions');
  const cacheBtn=document.getElementById('btnBootUseCache');
  el.classList.remove('is-ready','is-error');
  if(state==='ready'){
    el.classList.add('is-ready');
    el.setAttribute('aria-hidden','true');
    if(typeof document!=='undefined'&&document.body)document.body.classList.remove('is-boot-loading');
    if(actionsEl)actionsEl.classList.add('hidden');
    return;
  }
  if(typeof document!=='undefined'&&document.body)document.body.classList.add('is-boot-loading');
  el.removeAttribute('aria-hidden');
  if(state==='error'){
    el.classList.add('is-error');
    if(actionsEl)actionsEl.classList.remove('hidden');
    if(cacheBtn){
      const canUseCache=Boolean((savedLocal&&savedLocal.seasons?.length)||idbHasSnapshot);
      cacheBtn.classList.toggle('hidden',!canUseCache);
    }
  }else if(actionsEl){
    actionsEl.classList.add('hidden');
  }
  if(titleEl)titleEl.textContent=title;
  if(subEl)subEl.textContent=sub;
}
function clearBootTimer(){
  if(bootTimeoutId){clearTimeout(bootTimeoutId);bootTimeoutId=null}
  if(bootProgressHintId){clearTimeout(bootProgressHintId);bootProgressHintId=null}
  if(bootAuthFallbackId){clearTimeout(bootAuthFallbackId);bootAuthFallbackId=null}
  if(bootWindowFallbackId){clearTimeout(bootWindowFallbackId);bootWindowFallbackId=null}
}
function startBootWatchdog(){
  clearBootTimer();
  if(bootDone)return;
  bootProgressHintId=setTimeout(()=>{
    if(!bootDone&&!remoteReady){
      const subEl=document.getElementById('bootLoaderSub');
      if(subEl)subEl.textContent='Descargando campeonatos, noticias y estadísticas oficiales...';
    }
  },4500);
  bootTimeoutId=setTimeout(()=>{
    if(!bootDone&&!remoteReady){
      setBootLoaderState('error','No se pudo completar la carga inicial','El servidor está tardando en responder. Verifica tu conexión e inténtalo nuevamente.');
    }
  },28000);
}
function waitForInitialViewReady(done){
  if(typeof document==='undefined'||typeof window==='undefined'){done();return}
  let finished=false;
  const complete=()=>{
    if(finished)return;
    finished=true;
    const raf=typeof requestAnimationFrame==='function'?requestAnimationFrame:(cb=>setTimeout(cb,16));
    raf(()=>raf(done));
  };
  const visibleSection=document.querySelector('main > section:not(.hidden)');
  const candidates=[];
  const brandLogo=document.querySelector('.brandLogo');
  if(brandLogo)candidates.push(brandLogo);
  if(visibleSection)candidates.push(...visibleSection.querySelectorAll('img'));
  const vh=window.innerHeight||900;
  const pendingImgs=candidates.filter(img=>{
    if(!img||!img.getAttribute('src')||img.complete)return false;
    if(img.getAttribute('loading')==='lazy'){
      const rect=img.getBoundingClientRect();
      return rect.top<vh+120&&rect.bottom>-120;
    }
    return true;
  });
  if(!pendingImgs.length){
    complete();
    return;
  }
  const safetyTimer=setTimeout(complete,2000);
  let remaining=pendingImgs.length;
  const onSettled=()=>{
    remaining--;
    if(remaining<=0){
      clearTimeout(safetyTimer);
      complete();
    }
  };
  pendingImgs.forEach(img=>{
    img.addEventListener('load',onSettled,{once:true});
    img.addEventListener('error',onSettled,{once:true});
  });
}
function maybeFinishInitialLoad(){
  if(bootDone||bootFinishPending)return;
  if(!remoteReady)return;
  if(!pageWindowLoaded){
    if(typeof document!=='undefined'&&document.readyState==='complete'){
      pageWindowLoaded=true;
    }else{
      if(!bootWindowFallbackId){
        bootWindowFallbackId=setTimeout(()=>{
          bootWindowFallbackId=null;
          pageWindowLoaded=true;
          maybeFinishInitialLoad();
        },4000);
      }
      return;
    }
  }
  if(!authStateReady){
    if(!bootAuthFallbackId){
      bootAuthFallbackId=setTimeout(()=>{
        bootAuthFallbackId=null;
        authStateReady=true;
        maybeFinishInitialLoad();
      },2500);
    }
    return;
  }
  bootFinishPending=true;
  clearBootTimer();
  waitForInitialViewReady(()=>finishInitialLoad());
}
function finishInitialLoad(){
  clearBootTimer();
  bootFinishPending=false;
  bootDone=true;
  setBootLoaderState('ready');
}
function triggerLocalLoading(durationMs=240){
  if(!bootDone)return;
  const bar=document.getElementById('localLoadingBar');
  if(!bar)return;
  bar.classList.add('is-active');
  if(localLoadingTimer)clearTimeout(localLoadingTimer);
  localLoadingTimer=setTimeout(()=>bar.classList.remove('is-active'),durationMs);
}
async function retryInitialLoad(){
  bootFinishPending=false;
  setBootLoaderState('loading','Cargando RACECORE...','Reintentando conexión con la base oficial...');
  startBootWatchdog();
  try{
    const controller=typeof AbortController!=='undefined'?new AbortController():null;
    const timer=controller?setTimeout(()=>controller.abort(),20000):null;
    const url=`${String(firebaseConfig.databaseURL||'').replace(/\/+$/,'')}/minizrd_data.json`;
    const res=await fetch(url,{cache:'no-store',signal:controller?.signal});
    if(timer)clearTimeout(timer);
    if(!res.ok)throw new Error(`HTTP ${res.status}`);
    const data=await res.json();
    remoteReady=true;
    if(data&&typeof data==='object'){
      lastRemoteUpdatedAt=Number(data.updatedAt||0);
      if(!isAdmin&&selectedPublicSeasonId&&Array.isArray(data.seasons)){
        const selSeason=data.seasons.find(s=>s.id===selectedPublicSeasonId);
        if(selSeason&&(bootDone||!selSeason.archived)){
          data.activeSeason=selectedPublicSeasonId;
        }
      }
      if(!isAdmin&&!bootDone&&Array.isArray(data.seasons)){
        const curActive=data.seasons.find(s=>s.id===data.activeSeason);
        if(curActive?.archived){
          const firstVisible=data.seasons.find(s=>!s.archived);
          if(firstVisible)data.activeSeason=firstVisible.id;
        }
      }
      db=data;
      cacheCurrentDb('retry sync');
      idbSetSnapshot(db);
    }
    initDbStructure();
    render();
    pageWindowLoaded=pageWindowLoaded||(typeof document!=='undefined'&&document.readyState==='complete');
    if(!bootDone)maybeFinishInitialLoad();
    setFirebaseSyncState('synced','Guardado en Firebase');
  }catch(err){
    clearBootTimer();
    setBootLoaderState('error','Error de conexión al cargar RACECORE',`No se pudieron obtener los datos oficiales (${err?.message||'sin conexión'}). Puedes reintentar ahora.`);
  }
}
async function continueWithCachedData(){
  const cached=await idbGetSnapshot();
  const idbData=cached?.data?.seasons?.length?cached.data:null;
  const localData=savedLocal&&savedLocal.seasons?.length?savedLocal:null;
  const bestCache=idbData&&(!localData||Number(idbData.updatedAt||0)>=Number(localData.updatedAt||0))?idbData:localData;
  if(bestCache){
    db=bestCache;
    initDbStructure();
    render();
    finishInitialLoad();
    setFirebaseSyncState('error',bestCache===idbData?'Modo caché local':'Modo local sin conexión');
  }
}

function embeddedMediaChars(data){
  let total=0;
  const add=value=>{if(typeof value==='string'&&/^data:image\//i.test(value))total+=value.length};
  (data?.drivers||[]).forEach(item=>add(item.photo));
  (data?.teams||[]).forEach(item=>add(item.logo));
  (data?.tracks||[]).forEach(item=>add(item.image));
  (data?.seasons||[]).forEach(item=>add(item.image));
  (data?.newsHistory||[]).forEach(item=>add(item.image));
  return total;
}

function cacheCurrentDb(context='save'){
  if(!localCacheAvailable)return false;
  if(embeddedMediaChars(db)>LOCAL_CACHE_MEDIA_LIMIT){
    localCacheAvailable=false;
    try{localStorage.removeItem('minizrd_data');}catch(_){}
    console.info(`Local ${context}: caché omitida por tamaño; Firebase conserva la fuente completa.`);
    return false;
  }
  try{localStorage.setItem('minizrd_data',JSON.stringify(db));return true}catch(e){
    localCacheAvailable=false;
    try{localStorage.removeItem('minizrd_data');}catch(_){}
    console.warn(`Local ${context}:`,e.name);
    return false;
  }
}

function setFirebaseSyncState(state,message){
  let el=document.getElementById('firebaseSyncStatus');
  if(!el)return;
  el.className=`firebaseSyncStatus ${state}`;
  el.textContent=message;
}

function nextDatabaseRevision(){
  return Math.max(Date.now(),Number(db?.updatedAt||0)+1,lastRemoteUpdatedAt+1);
}

initDbStructure();
startBootWatchdog();
idbGetSnapshot().then(cached=>{
  if(cached?.data?.seasons?.length){
    idbHasSnapshot=true;
    const el=document.getElementById('appBootLoader');
    const cacheBtn=document.getElementById('btnBootUseCache');
    if(el&&el.classList.contains('is-error')&&cacheBtn){
      cacheBtn.classList.remove('hidden');
    }
  }
});
dbRef.on('value',snapshot=>{
  const data=snapshot.val();
  remoteReady=true;
  if(!data){
    lastRemoteUpdatedAt=0;
    initDbStructure();
    render();
    maybeFinishInitialLoad();
    setFirebaseSyncState('ready','Firebase listo');
    return;
  }
  if(pendingFirebaseWrites>0)return;
  lastRemoteUpdatedAt=Number(data.updatedAt||0);
  if(!isAdmin&&selectedPublicSeasonId&&Array.isArray(data.seasons)){
    const selSeason=data.seasons.find(s=>s.id===selectedPublicSeasonId);
    if(selSeason&&(bootDone||!selSeason.archived)){
      data.activeSeason=selectedPublicSeasonId;
    }
  }
  if(!isAdmin&&!bootDone&&Array.isArray(data.seasons)){
    const curActive=data.seasons.find(s=>s.id===data.activeSeason);
    if(curActive?.archived){
      const firstVisible=data.seasons.find(s=>!s.archived);
      if(firstVisible)data.activeSeason=firstVisible.id;
    }
  }
  db=data;
  cacheCurrentDb('cache sync');
  idbSetSnapshot(db);
  initDbStructure();
  if(bootDone)triggerLocalLoading(220);
  render();
  maybeFinishInitialLoad();
  setFirebaseSyncState('synced','Guardado en Firebase');
  if(isAdmin&&!_driverNumbersSyncAttempted){
    setTimeout(()=>ensureAndPersistDriverNumbers(false),300);
  }
},error=>{
  console.warn('Firebase read:',error.code||'permission-denied');
  setFirebaseSyncState('error','Error al leer Firebase');
  clearBootTimer();
  if(!bootDone){
    setBootLoaderState('error','Error al cargar RACECORE',`No se pudo leer la base de datos (${error?.code||'error de servidor'}).`);
  }
});

firebase.auth().onAuthStateChanged(user => {
  isAdmin = !!user;
  currentAdminEmail = user?.email || '';
  if(!user)_driverNumbersSyncAttempted=false;
  authStateReady = true;
  if(remoteReady||bootDone)render();
  else renderNav();
  if(user&&remoteReady){
    setFirebaseSyncState('ready','Firebase conectado');
    setTimeout(()=>ensureAndPersistDriverNumbers(false),300);
  }
  maybeFinishInitialLoad();
});

function syncCurrentDbToFirebase(silent=false,{allowedDeletions=[]}={}){
  const user=firebase.auth().currentUser;
  if(!remoteReady){if(!silent)alert('Firebase todavía está cargando. No se realizó ninguna escritura.');return Promise.resolve(false)}
  if(!isAdmin||!user){if(!silent)alert('La sesión de administrador expiró. Inicia sesión nuevamente antes de guardar.');return Promise.resolve(false)}
  if(!window.MiniZRDFirebaseSync){if(!silent)alert('No se cargó el módulo de sincronización. Recarga la página antes de guardar.');return Promise.resolve(false)}

  const snapshot=JSON.parse(JSON.stringify(db));
  pendingFirebaseWrites++;
  setFirebaseSyncState('saving','Guardando en Firebase…');
  let succeeded=false;
  const task=firebaseSaveQueue.then(async()=>{
    const result=await window.MiniZRDFirebaseSync.conditionalPatch({
      databaseURL:firebaseConfig.databaseURL,
      path:'minizrd_data',
      snapshot,
      expectedUpdatedAt:lastRemoteUpdatedAt,
      getIdToken:()=>user.getIdToken(),
      allowedDeletions
    });
    if(!result.ok&&result.conflict){
      const message='Firebase recibió otro cambio antes que este. No se sobrescribió ningún dato. Recarga la página, revisa el cambio y vuelve a guardar.';
      if(silent)console.warn(message);else alert(message);
      return false;
    }
    lastRemoteUpdatedAt=result.updatedAt;
    succeeded=true;
    return true;
  }).catch(e=>{
    const code=e?.code||'sync-failed',status=Number(e?.status||0);
    console.warn('Firebase save:',code,e?.message||'');
    const serverDetail=String(e?.serverDetail||'').replace(/[\r\n]+/g,' ').slice(0,180);
    const missingDetail=Array.isArray(e?.missing)&&e.missing.length?` [${e.missing.slice(0,5).join(', ')}]`:'';
    let message=code==='destructive-write-blocked'
      ?`Protección de datos activada: Firebase no recibió la escritura porque faltaban registros existentes${missingDetail}. Ningún dato remoto fue eliminado. Recarga la página con Ctrl+F5 e inténtalo nuevamente.`
      :code==='firebase-string-too-large'
      ?'La imagen seleccionada supera el límite individual de Firebase. Usa una imagen JPG, PNG o WebP más pequeña; ningún dato remoto fue modificado.'
      :status===401||status===403
      ?'Firebase no autorizó esta sesión para guardar. Cierra sesión, entra nuevamente como administrador y vuelve a intentarlo.'
      :status===400||status===413
        ?`Firebase rechazó el envío. No se modificó ningún dato remoto.${serverDetail?` Detalle: ${serverDetail}`:' Recarga la página e inténtalo nuevamente.'}`
        :'No se pudo confirmar el guardado en Firebase. Revisa la conexión e inténtalo nuevamente; no cierres esta pestaña hasta que aparezca “Guardado en Firebase”.';
    if(silent)console.warn(message);else alert(message);
    return false;
  }).finally(()=>{
    pendingFirebaseWrites=Math.max(0,pendingFirebaseWrites-1);
    if(pendingFirebaseWrites===0)setFirebaseSyncState(succeeded?'synced':'error',succeeded?'Guardado en Firebase':'Pendiente de sincronizar');
  });
  firebaseSaveQueue=task.then(()=>undefined,()=>undefined);
  window.lastFirebaseSavePromise=task;
  return task;
}

function save(options={}){
  if(!remoteReady){
    alert('La base todavía se está cargando. No se guardó ni se sobrescribió ningún dato; inténtalo nuevamente en unos segundos.');
    return Promise.resolve(false);
  }
  invalidateDerivedCache();
  db.updatedAt=nextDatabaseRevision();
  cacheCurrentDb('save');
  idbSetSnapshot(db);
  const syncTask=syncCurrentDbToFirebase(false,options);
  render();
  return syncTask;
}
function currentOrgId(){
  if(!OrgLib)return 'ALL';
  const id=selectedPublicOrgId||OrgLib.ALL_ORGS_ID;
  if(id===OrgLib.ALL_ORGS_ID)return OrgLib.ALL_ORGS_ID;
  if((db.organizations||[]).some(o=>o.id===id))return id;
  return OrgLib.ALL_ORGS_ID;
}
function getCurrentAdminAccess(){
  if(!isAdmin||!OrgLib)return {isAuthenticated:false,isGlobalAdmin:false,orgIds:[]};
  return OrgLib.getAdminAccess(db,currentAdminEmail);
}
function canCurrentAdminEditOrg(orgId){
  if(!isAdmin||!OrgLib)return false;
  return OrgLib.canAdminEditOrganization(db,currentAdminEmail,orgId);
}
function canCurrentAdminEditDriver(driverOrId){
  if(!isAdmin||!OrgLib)return false;
  return OrgLib.canAdminEditDriver(db,currentAdminEmail,driverOrId);
}
async function ensureAndPersistDriverNumbers(manual=false){
  if(!remoteReady||!isAdmin||!OrgLib)return {changed:false,assigned:[]};
  if(!manual&&_driverNumbersSyncAttempted)return {changed:false,assigned:[]};
  if(!manual&&pendingFirebaseWrites>0)return {changed:false,assigned:[]};
  if(!manual&&!getCurrentAdminAccess().isGlobalAdmin){
    _driverNumbersSyncAttempted=true;
    return {changed:false,assigned:[]};
  }
  const access=getCurrentAdminAccess();
  let assigned=[];
  if(access.isGlobalAdmin){
    const res=OrgLib.ensureDriverNumbers(db);
    assigned=res.assigned||[];
  }else{
    const usedKeys=new Set((db.drivers||[]).map(x=>OrgLib.driverNumberNumericKey(x?.number)).filter(k=>k!==null));
    (db.drivers||[]).forEach(d=>{
      if(!d||!canCurrentAdminEditDriver(d))return;
      if(OrgLib.driverNumberNumericKey(d.number)!==null)return;
      const chosen=OrgLib.pickRandomAvailableDriverNumber(db.drivers,d.id);
      if(chosen){
        usedKeys.add(Number(chosen));
        d.number=chosen;
        assigned.push({id:d.id,name:d.name,number:chosen});
      }
    });
  }
  _driverNumbersSyncAttempted=true;
  if(!assigned.length){
    if(manual)alert('Todos los pilotos autorizados ya tienen un número único asignado (1–999).');
    return {changed:false,assigned:[]};
  }
  const saved=await save();
  if(saved&&manual){
    alert(`Se asignaron permanentemente ${assigned.length} número${assigned.length===1?'':'s'} único${assigned.length===1?'':'s'} (1–999) y se guardaron en Firebase.`);
  }
  return {changed:true,assigned};
}
async function runAdminAssignDriverNumbers(){
  if(!isAdmin)return alert('Debes iniciar sesión como administrador.');
  await ensureAndPersistDriverNumbers(true);
}
function activeOrganization(){
  if(!OrgLib)return {id:'org_minizrd',name:'MiniZRD',acronym:'MINIZRD',logo:'logo.png',country:'República Dominicana',disciplines:['miniz'],defaultDiscipline:'miniz'};
  return OrgLib.getOrganization(db,currentOrgId());
}
function getDisciplineInfo(disciplineId){
  if(!OrgLib)return {id:disciplineId||'miniz',name:'Mini-Z',acronym:'MINI-Z',icon:'⚡',color:'#0EA5E9'};
  return OrgLib.getDiscipline(db,disciplineId||'miniz');
}
function getDisciplineBadge(disciplineId){
  const d=getDisciplineInfo(disciplineId);
  return `<span class="disciplineBadge" style="--disc-color:${esc(d.color||'#164FDB')}">${esc(d.icon||'🏁')} ${esc(d.acronym||d.name)}</span>`;
}
function getOrgSeasons(includeArchived=true){
  if(!OrgLib||!Array.isArray(db.organizations)||!db.organizations.length){
    const list=db.seasons||[];
    return includeArchived?list:list.filter(s=>!s.archived);
  }
  return OrgLib.getOrganizationSeasons(db,currentOrgId(),includeArchived);
}
function setOrganization(orgId){
  if(!orgId||!OrgLib)return;
  selectedPublicOrgId=orgId;
  db.activeOrganization=orgId;
  // Restablecer filtros de categoría que pertenezcan a otra organización para respetar el aislamiento
  if(orgId!==OrgLib.ALL_ORGS_ID){
    const validOrgCatIds=new Set(getOrgCategoryObjects(orgId,true).map(c=>c.id));
    if(newsCategoryFilter!=='ALL'&&!validOrgCatIds.has(newsCategoryFilter))newsCategoryFilter='ALL';
    if(seasonsCategoryFilter!=='ALL'&&seasonsCategoryFilter!=='ARCHIVED'&&!validOrgCatIds.has(seasonsCategoryFilter))seasonsCategoryFilter='ALL';
    if(seasonsArchivedCategoryFilter!=='ALL'&&!validOrgCatIds.has(seasonsArchivedCategoryFilter))seasonsArchivedCategoryFilter='ALL';
    if(driverCategoryFilter!=='ALL'&&!validOrgCatIds.has(driverCategoryFilter))driverCategoryFilter='ALL';
    if(teamsCategoryFilter!=='ALL'&&!validOrgCatIds.has(teamsCategoryFilter))teamsCategoryFilter='ALL';
    if(resultsCategoryFilter!=='ALL'&&!validOrgCatIds.has(resultsCategoryFilter))resultsCategoryFilter='ALL';
    if(champSwitcherCategoryFilter!=='ALL'&&!validOrgCatIds.has(champSwitcherCategoryFilter))champSwitcherCategoryFilter='ALL';
    if(currentRankTab!=='general'&&currentRankTab!=='teams'&&!validOrgCatIds.has(currentRankTab))currentRankTab='general';
    const newCatOrgEl=document.getElementById('newCatOrg');
    if(newCatOrgEl)newCatOrgEl.value=orgId;
    const seasonOrgEl=document.getElementById('seasonOrgSelect');
    if(seasonOrgEl)seasonOrgEl.value=orgId;
  }
  const orgSeasons=getOrgSeasons(false);
  const allOrgSeasons=getOrgSeasons(true);
  const currentActiveInOrg=allOrgSeasons.find(s=>s.id===db.activeSeason);
  if(!currentActiveInOrg){
    const nextS=orgSeasons[0]||allOrgSeasons[0]||null;
    db.activeSeason=nextS?nextS.id:null;
    selectedPublicSeasonId=nextS&&!nextS.archived?nextS.id:null;
  }
  invalidateDerivedCache();
  triggerLocalLoading(180);
  cacheCurrentDb('org');
  idbSetSnapshot(db);
  render();
}
function isSeasonArchived(seasonOrId){
  const s=typeof seasonOrId==='object'?seasonOrId:(db.seasons||[]).find(x=>x.id===seasonOrId);
  return Boolean(s&&s.archived);
}
function getVisibleSeasons(){
  return getOrgSeasons(false);
}
function getArchivedSeasons(){
  return getOrgSeasons(true).filter(s=>!!s.archived);
}
function active(){
  const visible=getVisibleSeasons();
  if(visible.length){
    return visible.find(s=>s.id===db.activeSeason)||visible[0];
  }
  if(selectedPublicSeasonId){
    const explicit=getOrgSeasons(true).find(s=>s.id===selectedPublicSeasonId);
    if(explicit)return explicit;
  }
  return null;
}
function setSeason(id){
  if(!id)return;
  const target=(db.seasons||[]).find(s=>s.id===id);
  if(!target)return;
  if(OrgLib&&target.organizationId&&currentOrgId()!==OrgLib.ALL_ORGS_ID&&target.organizationId!==currentOrgId()){
    selectedPublicOrgId=target.organizationId;
    db.activeOrganization=target.organizationId;
  }
  selectedPublicSeasonId=id;
  db.activeSeason=id;
  invalidateDerivedCache();
  triggerLocalLoading();
  if(isAdmin&&!target.archived)save();
  else{cacheCurrentDb('season');idbSetSnapshot(db);render()}
}
async function toggleArchiveSeason(id){
  if(!isAdmin)return alert('Debes iniciar sesión como administrador.');
  const s=(db.seasons||[]).find(x=>x.id===id);
  if(!s)return false;
  const prevArchived=Boolean(s.archived);
  const prevActiveSeason=db.activeSeason;
  const prevSelectedPublic=selectedPublicSeasonId;
  s.archived=!prevArchived;
  if(s.archived&&db.activeSeason===s.id){
    const fallback=(db.seasons||[]).find(x=>!x.archived&&x.id!==s.id);
    if(fallback){
      db.activeSeason=fallback.id;
      selectedPublicSeasonId=fallback.id;
    }else{
      db.activeSeason=null;
      selectedPublicSeasonId=null;
    }
  }
  const saved=await save();
  if(!saved){
    s.archived=prevArchived;
    db.activeSeason=prevActiveSeason;
    selectedPublicSeasonId=prevSelectedPublic;
    cacheCurrentDb('rollback-season-archive');
    render();
    return false;
  }
  if(editingSeasonId===id&&document.getElementById('modal')?.innerHTML){
    renderEditSeasonModal();
  }
  render();
  return true;
}
function show(id){if(id==='admin'&&!isAdmin){loginForm();return;}document.getElementById('nav').classList.remove('open');document.querySelectorAll('main>section').forEach(x=>x.classList.add('hidden'));document.getElementById(id).classList.remove('hidden');document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.id===id||(id==='head2head'&&b.dataset.id==='ranking')||(id==='competitiveCategories'&&b.dataset.id==='ranking')));triggerLocalLoading(180);render()}
function driver(id){return db.drivers.find(d=>d.id===id)}
function team(id){
  if(!id)return null;
  let str = String(id).trim().toLowerCase();
  return db.teams?.find(t=>t.id===id || t.name.trim().toLowerCase()===str)||null;
}
function getDriverTeamForOrg(driverId, orgId=null){
  const d = driver(driverId);
  if(!d) return null;
  const targetOrg = (!orgId || orgId === 'ALL') ? null : orgId;
  if(targetOrg && OrgLib && typeof OrgLib.getDriverOrgProfile === 'function'){
    const prof = OrgLib.getDriverOrgProfile(db, d, targetOrg, (_, cid) => getCategoryOrgId(cid));
    if(prof && prof.teamId && team(prof.teamId)) return team(prof.teamId);
    if(prof && !prof.teamId) return null;
  }
  if(d.teamId && team(d.teamId)){
    const tObj = team(d.teamId);
    if(!targetOrg || (tObj.organizationId || (OrgLib?OrgLib.DEFAULT_ORG_ID:'org_minizrd')) === targetOrg) return tObj;
  }
  return null;
}
function syncDriverTeam(driverId, targetTeamId, orgId=null){
  let d = driver(driverId);
  if(!d) return;
  let tObj = targetTeamId && !isNoTeamName(targetTeamId) ? team(targetTeamId) : null;
  const defOrg = OrgLib ? OrgLib.DEFAULT_ORG_ID : 'org_minizrd';
  const explicitOrg = (orgId && orgId !== 'ALL') ? orgId : null;
  const singleOrg = Array.isArray(d.organizationIds) && d.organizationIds.length === 1 ? d.organizationIds[0] : null;
  const targetOrgId = explicitOrg
    || (tObj ? (tObj.organizationId || defOrg) : null)
    || singleOrg
    || (d.teamId && team(d.teamId) ? (team(d.teamId).organizationId || defOrg) : null);

  let oldTeamId = (targetOrgId && d.orgProfiles && d.orgProfiles[targetOrgId])
    ? (d.orgProfiles[targetOrgId].teamId || null)
    : d.teamId;

  if(targetOrgId && OrgLib && typeof OrgLib.setDriverOrgProfile === 'function'){
    const prevProf = OrgLib.getDriverOrgProfile(db, d, targetOrgId, (_, cid) => getCategoryOrgId(cid));
    if(prevProf || tObj){
      OrgLib.setDriverOrgProfile(db, d, targetOrgId, {
        category: prevProf?.category || '',
        categories: prevProf?.categories || [],
        teamId: tObj ? tObj.id : '',
        team: tObj ? tObj.name : ''
      }, (_, cid) => getCategoryOrgId(cid));
    }
  } else {
    d.teamId = tObj ? tObj.id : null;
    d.team = tObj ? tObj.name : '';
  }

  const activeDriverTeamIds = new Set();
  if(d.teamId) activeDriverTeamIds.add(d.teamId);
  if(d.orgProfiles && typeof d.orgProfiles === 'object'){
    Object.values(d.orgProfiles).forEach(p => { if(p && p.teamId) activeDriverTeamIds.add(p.teamId); });
  }

  (db.teams || []).forEach(t => {
    if(!Array.isArray(t.driverIds)) t.driverIds = [];
    if(activeDriverTeamIds.has(t.id)){
      if(!t.driverIds.includes(d.id)) t.driverIds.push(d.id);
    } else {
      t.driverIds = t.driverIds.filter(id => id !== d.id);
      if(t.bossDriverId === d.id) t.bossDriverId = null;
    }
  });

  (db.seasons || []).forEach(s => {
    if(s.archived || isSeasonComplete(s.id)) return;
    const sOrg = s.organizationId || defOrg;
    if(targetOrgId && sOrg !== targetOrgId) return;
    if(!s.driverTeams) s.driverTeams = {};
    if(s.driverTeams[d.id] === undefined || s.driverTeams[d.id] === oldTeamId || !s.driverTeams[d.id]){
      s.driverTeams[d.id] = tObj ? tObj.id : null;
    }
  });
}
function teamName(id){let t=team(id);return t?t.name:''}
function getTeamForDriverInSeason(driverId, seasonId){
  let s=db.seasons?.find(x=>x.id===seasonId);
  let tid=s?.driverTeams?.[driverId];
  if(tid&&team(tid))return team(tid);
  const seasonOrg = s ? (s.organizationId || (OrgLib?OrgLib.DEFAULT_ORG_ID:'org_minizrd')) : null;
  if(seasonOrg) return getDriverTeamForOrg(driverId, seasonOrg);
  let d=driver(driverId);
  if(d?.teamId&&team(d.teamId))return team(d.teamId);
  return null;
}
function initials(name){return String(name||'').split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'?'}
function fmt(x){if(!x)return'';let p=x.split('-');return p.length===3?p[2]+'/'+p[1]+'/'+p[0]:x}
const mediaObjectUrlCache=new Map();
function cachedMediaUrl(value){
  const source=String(value??'');
  if(!/^data:image\//i.test(source)||typeof URL==='undefined'||typeof URL.createObjectURL!=='function'||typeof Blob==='undefined')return source;
  if(mediaObjectUrlCache.has(source))return mediaObjectUrlCache.get(source);
  try{
    const comma=source.indexOf(',');
    if(comma<0)return source;
    const header=source.slice(5,comma),payload=source.slice(comma+1),mime=(header.split(';')[0]||'image/*');
    let bytes;
    if(/;base64/i.test(header)){
      const binary=atob(payload.replace(/\s/g,''));
      bytes=new Uint8Array(binary.length);
      for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    }else{
      bytes=new TextEncoder().encode(decodeURIComponent(payload));
    }
    const objectUrl=URL.createObjectURL(new Blob([bytes],{type:mime}));
    mediaObjectUrlCache.set(source,objectUrl);
    return objectUrl;
  }catch(error){
    console.warn('No se pudo reutilizar una imagen en memoria.',error);
    return source;
  }
}
function esc(x){return cachedMediaUrl(x).replace(/[&<>'"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[m]))}
function isSectionVisible(id){let el=document.getElementById(id);return !!el&&!el.classList.contains('hidden')}
if(typeof window!=='undefined')window.addEventListener('beforeunload',()=>{mediaObjectUrlCache.forEach(url=>URL.revokeObjectURL(url));mediaObjectUrlCache.clear()});
function emptyStats(){return {points:0,starts:0,wins:0,podiums:0,poles:0,fast:0,dnfs:0,bestFinish:Infinity}}
function isMulticlassSeason(seasonOrId){
  const s=typeof seasonOrId==='object'?seasonOrId:db.seasons?.find(x=>x.id===seasonOrId);
  return MulticlassLib?MulticlassLib.isMulticlassSeason(s,db,normalizeCategory):false;
}
function getSeasonClassObjects(seasonOrId){
  const s=typeof seasonOrId==='object'?seasonOrId:db.seasons?.find(x=>x.id===seasonOrId);
  return MulticlassLib?MulticlassLib.normalizeSeasonClasses(s,db,normalizeCategory):[];
}
function getSeasonClasses(seasonOrId){
  return getSeasonClassObjects(seasonOrId).map(c=>c.id);
}
function getSeasonClassObject(seasonOrId,classId){
  const s=typeof seasonOrId==='object'?seasonOrId:db.seasons?.find(x=>x.id===seasonOrId);
  return MulticlassLib
    ? MulticlassLib.getSeasonClassObject(s,classId,db,normalizeCategory)
    : categoryObject(classId);
}
function getSeasonClassBadge(seasonOrId,classId,opts={}){
  const co=getSeasonClassObject(seasonOrId,classId);
  const styleVars=CategoriesLib.buildCategoryStyleVars(co);
  return `<span class="catBadge dynamicCatBadge mcLevelBadge${opts.large?' lg':''}" data-class-id="${esc(co.id)}" style="${styleVars}" title="Clase ${esc(co.name)}">${esc(opts.showFull?co.name:co.acronym)}</span>`;
}
function seasonHasCategory(seasonOrId,catId){
  const s=typeof seasonOrId==='object'?seasonOrId:db.seasons?.find(x=>x.id===seasonOrId);
  if(!s)return false;
  const target=normalizeCategory(catId);
  if(normalizeCategory(s.category||'GT')===target)return true;
  if(Array.isArray(s.vehicleCategories)&&s.vehicleCategories.some(c=>normalizeCategory(c)===target))return true;
  return false;
}
function getDriverClassInSeason(driverId,seasonId,explicitClass=null){
  const s=typeof seasonId==='object'?seasonId:db.seasons?.find(x=>x.id===seasonId);
  if(!isMulticlassSeason(s))return null;
  return MulticlassLib
    ? MulticlassLib.resolveDriverClassInSeason(s,driverId,driver(driverId),explicitClass,normalizeCategory,db,true)
    : null;
}
function getSeasonCategoryLabelText(seasonOrId){
  const s=typeof seasonOrId==='object'?seasonOrId:db.seasons?.find(x=>x.id===seasonOrId);
  if(!s)return categoryLabel('GT');
  const veh=categoryLabel(s.category||'GT');
  if(isMulticlassSeason(s)){
    const cls=getSeasonClassObjects(s);
    return `${veh} · MULTICLASE (${cls.map(c=>c.acronym).join(' / ')})`;
  }
  return veh;
}
function getSeasonCategoryBadgesHtml(seasonOrId,opts={}){
  const s=typeof seasonOrId==='object'?seasonOrId:db.seasons?.find(x=>x.id===seasonOrId);
  if(!s)return getCategoryBadge('GT',opts);
  const vehBadge=getCategoryBadge(s.category||'GT',opts);
  if(isMulticlassSeason(s)){
    const classes=getSeasonClassObjects(s);
    const mcTag=opts.hideMulticlassTag?'':'<span class="multiclassBadge">MULTICLASE</span>';
    const levelBadges=opts.hideLevelBadges?'':classes.map(c=>getSeasonClassBadge(s,c.id,opts)).join(' ');
    return `${vehBadge} ${mcTag} ${levelBadges}`.trim();
  }
  return vehBadge;
}
function pointsForPosition(position,pole=false,fast=false){let p=Number(db.points[Math.max(0,Number(position)-1)]||0);if(db.pole&&pole)p+=1;if(db.fast&&fast)p+=1;return p}
function pointsForSeasonPosition(seasonId,position,pole=false,fast=false,classId=null,options={}){
  const s=typeof seasonId==='object'?seasonId:db.seasons?.find(x=>x.id===seasonId);
  if(!MulticlassLib)return pointsForPosition(position,pole,fast);
  const scoring=classId
    ? MulticlassLib.getClassScoringConfig(s,classId,db,normalizeCategory)
    : MulticlassLib.getGeneralScoringConfig(s,db);
  return MulticlassLib.pointsForScoring(position,scoring,pole,fast,options);
}

function normalizeRaceResults(r){
  if(!r)return[];
  if(r.id&&_derivedCache.raceResults.has(r.id))return _derivedCache.raceResults.get(r.id);
  let s=db.seasons.find(x=>x.id===r?.seasonId);
  let isMulti=isMulticlassSeason(s);
  let seenDrivers=new Set();
  const seasonVehCat=normalizeCategory(s?.category||r?.category||'GT');
  const raw=(r?.results||r?.grid||[]).map((x,i)=>{
    let obj=typeof x==='string'?{driverId:x,position:i+1,pole:false,fast:false}:x;
    if(!obj?.driverId||seenDrivers.has(obj.driverId))return null;
    seenDrivers.add(obj.driverId);
    let position=Number(obj.position)||i+1;
    let teamId=obj.teamId;
    if(teamId===undefined){
      teamId=s?.driverTeams?.[obj.driverId]||driver(obj.driverId)?.teamId||null;
    }
    if(teamId&&!team(teamId))teamId=null;
    return {
      driverId:obj.driverId,
      position,
      pole:!!obj.pole,
      classPole:obj.classPole!==undefined?!!obj.classPole:undefined,
      fast:!!obj.fast,
      dnf:!!obj.dnf,
      penaltyPoints:Math.max(0,Number(obj.penaltyPoints||0)||0),
      generalPenalty:obj.generalPenalty!==undefined?Math.max(0,Number(obj.generalPenalty)||0):undefined,
      classPenalty:obj.classPenalty!==undefined?Math.max(0,Number(obj.classPenalty)||0):undefined,
      teamId:teamId||null,
      points:pointsForPosition(position,!!obj.pole,!!obj.fast),
      laps:obj.laps??r?.laps??'',
      time:obj.time??'',
      category:isMulti?(obj.vehicleCategory?normalizeCategory(obj.vehicleCategory):seasonVehCat):seasonVehCat,
      vehicleCategory:obj.vehicleCategory?normalizeCategory(obj.vehicleCategory):seasonVehCat,
      classId:isMulti?(obj.classId||null):null,
      seasonId:r?.seasonId||obj.seasonId||'',
      raceId:r?.id||obj.raceId||'',
      trackId:r?.trackId||obj.trackId||'',
      qualifyingPosition:Number(obj.qualifyingPosition||obj.gridPosition||obj.startPosition)||null
    };
  }).filter(Boolean);
  const out=MulticlassLib
    ? MulticlassLib.computeRaceClassPositionsAndPoints(raw,s,db,normalizeCategory,driver)
    : raw;
  if(r.id)_derivedCache.raceResults.set(r.id,out);
  return out;
}

function autoSeasonStats(seasonId){
  if(_derivedCache.seasonStats.has(seasonId))return _derivedCache.seasonStats.get(seasonId);
  let out={};
  const s=db.seasons.find(x=>x.id===seasonId);
  const dropCount=Math.max(0,Number(s?.dropWorstRounds||0)||0);
  const racePtsMap={};
  db.drivers.forEach(d=>{out[d.id]=emptyStats();racePtsMap[d.id]=[];});
  db.races.filter(r=>r.seasonId===seasonId).forEach(r=>{
    normalizeRaceResults(r).forEach(x=>{
      if(!out[x.driverId])return;
      const st=out[x.driverId];
      const pts=Number(x.points)||0;
      st.starts++;
      st.points+=pts;
      racePtsMap[x.driverId].push(pts);
      if(x.dnf){
        st.dnfs=(st.dnfs||0)+1;
      }else{
        const pos=Number(x.position)||0;
        if(pos===1)st.wins++;
        if(pos>0&&pos<=3)st.podiums++;
        if(pos>0&&pos<st.bestFinish)st.bestFinish=pos;
      }
      if(x.pole)st.poles++;
      if(x.fast&&!x.dnf)st.fast++;
    });
  });
  if(dropCount>0&&OrgLib){
    Object.keys(out).forEach(did=>{
      const res=OrgLib.applyDropWorstScores(racePtsMap[did],dropCount);
      out[did].rawPoints=out[did].points;
      out[did].droppedPoints=res.dropped;
      out[did].points=res.total;
    });
  }
  _derivedCache.seasonStats.set(seasonId,out);
  return out;
}

function autoClassSeasonStats(seasonId,classId){
  const key=`${seasonId}|${String(classId||'')}`;
  if(_derivedCache.classSeasonStats.has(key))return _derivedCache.classSeasonStats.get(key);
  const s=db.seasons.find(x=>x.id===seasonId);
  const sRaces=db.races.filter(r=>r.seasonId===seasonId);
  const out=MulticlassLib
    ? MulticlassLib.computeClassSeasonStats(s,classId,sRaces,db.drivers,normalizeRaceResults,normalizeCategory,db)
    : {};
  _derivedCache.classSeasonStats.set(key,out);
  return out;
}
function classSeasonStatsFor(d,seasonId,classId){
  return (d&&autoClassSeasonStats(seasonId,classId)[d.id])||emptyStats();
}
function classStandings(seasonId=db.activeSeason,classId='PRO'){
  const key=`${seasonId}|${String(classId||'')}`;
  if(seasonId&&_derivedCache.classStandings.has(key))return _derivedCache.classStandings.get(key);
  const s=db.seasons.find(x=>x.id===seasonId);
  if(!s)return [];
  const sDrivers=getSeasonDrivers(seasonId);
  const sRaces=db.races.filter(r=>r.seasonId===seasonId);
  const out=MulticlassLib
    ? MulticlassLib.computeClassStandings(s,classId,sDrivers,sRaces,normalizeRaceResults,normalizeCategory,db)
    : standings(seasonId);
  if(seasonId)_derivedCache.classStandings.set(key,out);
  return out;
}
function classTeamStandings(seasonId=db.activeSeason,classId='PRO'){
  const s=db.seasons.find(x=>x.id===seasonId);
  if(!s)return [];
  const clsObj=getSeasonClassObject(s,classId);
  const cid=clsObj.id;
  const sRaces=db.races.filter(r=>r.seasonId===seasonId);
  const cDrivers=classStandings(seasonId,cid);
  const tIds=new Set();
  cDrivers.forEach(d=>{
    const t=getTeamForDriverInSeason(d.id,seasonId);
    if(t&&!isNoTeamName(t.name))tIds.add(t.id);
  });
  sRaces.forEach(r=>{
    normalizeRaceResults(r).forEach(x=>{
      if(x.classId===cid&&x.teamId&&team(x.teamId)&&!isNoTeamName(team(x.teamId).name)){
        tIds.add(x.teamId);
      }
    });
  });
  return Array.from(tIds).map(tid=>{
    const tObj=team(tid);
    const stats=emptyStats();
    sRaces.forEach(r=>{
      const res=normalizeRaceResults(r).filter(x=>x.classId===cid&&x.teamId===tid);
      if(res.length){
        stats.starts++;
        let won=false,pole=false,fast=false;
        res.forEach(x=>{
          stats.points+=Number(x.classPoints!==undefined?x.classPoints:x.points)||0;
          const cPos=Number(x.classPosition||x.position)||0;
          if(!x.dnf){
            if(cPos===1)won=true;
            if(cPos>0&&cPos<=3)stats.podiums++;
            if(cPos>0&&cPos<stats.bestFinish)stats.bestFinish=cPos;
          }
          if(x.classPole!==undefined?x.classPole:x.pole)pole=true;
          if(x.fast&&!x.dnf)fast=true;
        });
        if(won)stats.wins++;
        if(pole)stats.poles++;
        if(fast)stats.fast++;
      }
    });
    return {
      ...tObj,
      _s:stats,
      _drivers:cDrivers.filter(d=>getTeamForDriverInSeason(d.id,seasonId)?.id===tid)
    };
  }).filter(Boolean).sort(MulticlassLib?MulticlassLib.compareStandingsEntries:((a,b)=>b._s.points-a._s.points));
}
function seasonStatsFor(d,seasonId){return (d&&autoSeasonStats(seasonId)[d.id])||emptyStats()}
function allSeasonStats(d){let map={};db.seasons.forEach(s=>map[s.id]=seasonStatsFor(d,s.id));return map}

/* Lógica de Equipos por Temporada */
function getSeasonTeams(seasonId){
  let s=db.seasons.find(x=>x.id===seasonId);
  if(!s)return [];
  let tIds=new Set();
  if(Array.isArray(s.driverIds)){
    s.driverIds.forEach(did=>{
      let t=getTeamForDriverInSeason(did,seasonId);
      if(t&&!isNoTeamName(t.name))tIds.add(t.id);
    });
  }
  db.races.filter(r=>r.seasonId===seasonId).forEach(r=>{
    normalizeRaceResults(r).forEach(x=>{
      if(x.teamId&&team(x.teamId)&&!isNoTeamName(team(x.teamId).name)){
        tIds.add(x.teamId);
      }
    });
  });
  return Array.from(tIds).map(id=>team(id)).filter(Boolean);
}

function teamStatsFor(teamId,seasonId){
  let t=team(teamId);
  if(!t)return emptyStats();
  let sRaces=db.races.filter(r=>r.seasonId===seasonId);
  let stats={points:0,starts:0,wins:0,podiums:0,poles:0,fast:0};
  sRaces.forEach(r=>{
    let res=normalizeRaceResults(r);
    let teamResults=res.filter(x=>x.teamId===teamId);
    if(teamResults.length>0){
      stats.starts++;
      let won=false,pole=false,fast=false;
      teamResults.forEach(x=>{
        stats.points+=x.points;
        if(Number(x.position)===1)won=true;
        if(Number(x.position)<=3)stats.podiums++;
        if(x.pole)pole=true;
        if(x.fast)fast=true;
      });
      if(won)stats.wins++;
      if(pole)stats.poles++;
      if(fast)stats.fast++;
    }
  });
  return stats;
}

function teamStandings(seasonId=db.activeSeason){
  if(seasonId&&_derivedCache.teamStandings.has(seasonId))return _derivedCache.teamStandings.get(seasonId);
  let s=db.seasons.find(x=>x.id===seasonId);
  let tList=getSeasonTeams(seasonId);
  const out=tList.map(t=>({
    ...t,
    _s:teamStatsFor(t.id,seasonId),
    _drivers:(s?.driverIds||[]).map(did=>driver(did)).filter(d=>d&&(getTeamForDriverInSeason(d.id,seasonId)?.id===t.id))
  })).sort((a,b)=>
    b._s.points-a._s.points||
    b._s.wins-a._s.wins||
    b._s.podiums-a._s.podiums||
    b._s.starts-a._s.starts||
    a.name.localeCompare(b.name)
  );
  if(seasonId)_derivedCache.teamStandings.set(seasonId,out);
  return out;
}

function teamHistoricalTotals(teamId){
  let t=team(teamId);
  if(!t)return {titles:0,wins:0,podiums:0,poles:0,fast:0,points:0,races:0,seasons:0};
  let stats={titles:0,wins:0,podiums:0,poles:0,fast:0,points:0,races:0,seasons:0};
  stats.titles=countTeamTitles(teamId);
  db.seasons.forEach(s=>{
    let st=teamStatsFor(teamId,s.id);
    if(st.starts>0){
      stats.seasons++;
      stats.races+=st.starts;
      stats.points+=st.points;
      stats.wins+=st.wins;
      stats.podiums+=st.podiums;
      stats.poles+=st.poles;
      stats.fast+=st.fast;
    }
  });
  return stats;
}

function isSeasonComplete(seasonId){let s=db.seasons.find(x=>x.id===seasonId);if(!s||!s.rounds)return false;return db.races.filter(r=>r.seasonId===seasonId).length>=Number(s.rounds)}

function championOf(seasonId, type='driver'){
  const cacheKey=`${seasonId}|${type}`;
  if(_derivedCache.seasonChampions.has(cacheKey))return _derivedCache.seasonChampions.get(cacheKey);
  let s=db.seasons.find(x=>x.id===seasonId);
  let out=null;
  if(s&&isSeasonComplete(seasonId)){
    let cType=s.champType||'both';
    if(type==='driver'&&cType!=='teams'){
      out=standings(seasonId).filter(x=>x._s.starts>0)[0]||null;
    }else if(type==='team'&&cType!=='individual'){
      out=teamStandings(seasonId).filter(x=>x._s.starts>0)[0]||null;
    }
  }
  _derivedCache.seasonChampions.set(cacheKey,out);
  return out;
}

function classChampionOf(seasonId,classId){
  const s=db.seasons.find(x=>x.id===seasonId);
  const co=getSeasonClassObject(s,classId);
  const cid=co.id;
  const cacheKey=`${seasonId}|class|${cid}`;
  if(_derivedCache.seasonChampions.has(cacheKey))return _derivedCache.seasonChampions.get(cacheKey);
  let out=null;
  if(s&&isSeasonComplete(seasonId)&&(s.champType||'both')!=='teams'){
    out=classStandings(seasonId,cid).filter(x=>x._s.starts>0)[0]||null;
  }
  _derivedCache.seasonChampions.set(cacheKey,out);
  return out;
}

function allChampionsOf(seasonId){
  const s=db.seasons.find(x=>x.id===seasonId);
  if(!s||!isSeasonComplete(seasonId))return {general:null,classes:[],team:null};
  if(MulticlassLib){
    return MulticlassLib.computeMulticlassChampions(
      s,
      true,
      standings(seasonId),
      cid=>classStandings(seasonId,cid),
      ()=>teamStandings(seasonId),
      normalizeCategory,
      db
    );
  }
  return {general:championOf(seasonId,'driver'),classes:[],team:championOf(seasonId,'team')};
}

function getDriverClassChampionships(driverId){
  const list=[];
  db.seasons.forEach(s=>{
    if(!isMulticlassSeason(s)||!isSeasonComplete(s.id))return;
    const awards=allChampionsOf(s.id);
    awards.classes.forEach(item=>{
      if(item.champion?.id===driverId){
        list.push({season:s,classId:item.classId||item.categoryId,classObj:item.classObj||getSeasonClassObject(s,item.classId||item.categoryId),stats:item.champion._s});
      }
    });
  });
  return list;
}

function countTitles(driverId,category=null){
  let n=0;
  db.seasons.forEach(s=>{
    if(category&&!seasonHasCategory(s,category))return;
    let champ=championOf(s.id,'driver');
    if(champ?.id===driverId)n++;
  });
  return n;
}

function countTeamTitles(teamId,category=null){
  let n=0;
  db.seasons.forEach(s=>{
    if(category&&normalizeCategory(s.category)!==normalizeCategory(category))return;
    let champ=championOf(s.id,'team');
    if(champ?.id===teamId)n++;
  });
  return n;
}

function getDriverTeamChampionships(driverId){
  let d=driver(driverId);
  if(!d)return [];
  let list=[];
  db.seasons.forEach(s=>{
    if(s.champType==='individual')return;
    if(!isSeasonComplete(s.id))return;
    let teamChamp=championOf(s.id,'team');
    if(!teamChamp)return;

    // Verificar si el piloto pertenecía a este equipo campeón en esa temporada
    let teamInSeason=getTeamForDriverInSeason(driverId,s.id);
    let belongsToTeam=(teamInSeason&&teamInSeason.id===teamChamp.id);

    if(!belongsToTeam&&Array.isArray(teamChamp.driverIds)&&teamChamp.driverIds.includes(driverId)){
      belongsToTeam=true;
    }
    if(!belongsToTeam){
      let tObj=team(teamChamp.id);
      if(tObj&&Array.isArray(tObj.driverIds)&&tObj.driverIds.includes(driverId)){
        belongsToTeam=true;
      }
    }
    if(!belongsToTeam)return;

    // Verificar si estaba registrado como participante del campeonato o disputó carreras
    let isParticipant=Array.isArray(s.driverIds)?s.driverIds.includes(driverId):true;
    let st=seasonStatsFor(d,s.id);
    let participated=isParticipant||(st&&st.starts>0);

    if(participated){
      list.push({
        season:s,
        team:teamChamp,
        driverStats:st,
        category:s.category||'GT'
      });
    }
  });
  list.sort((a,b)=>(b.season.year||'').localeCompare(a.season.year||'')||String(b.season.id).localeCompare(String(a.season.id)));
  return list;
}

function countDriverTeamTitles(driverId,category=null){
  let list=getDriverTeamChampionships(driverId);
  if(category){
    list=list.filter(item=>normalizeCategory(item.season.category||'GT')===normalizeCategory(category));
  }
  return list.length;
}

function totalsFor(d,category=null){
  if(!d)return normStats({});
  if(category){return categoryStatsFor(d,category);}
  if(_derivedCache.driverTotals.has(d.id))return _derivedCache.driverTotals.get(d.id);
  let c=normStats(d.career);
  db.seasons.forEach(s=>{let st=seasonStatsFor(d,s.id);c.points+=st.points;c.starts+=st.starts;c.wins+=st.wins;c.podiums+=st.podiums;c.poles+=st.poles;c.fast+=st.fast});
  c.titles=CategoriesLib.getDriverTotalLegacyTitles(db,d)+countTitles(d.id);
  c.teamTitles=Number(d.career?.teamTitles||0)+countDriverTeamTitles(d.id);
  _derivedCache.driverTotals.set(d.id,c);
  return c;
}
function getSeasonDrivers(seasonId){let s=db.seasons.find(x=>x.id===seasonId);if(!s)return[];if(!Array.isArray(s.driverIds))return db.drivers;return s.driverIds.map(id=>driver(id)).filter(Boolean)}
function getSeasonStatus(s){let done=db.races.filter(r=>r.seasonId===s.id).length,rounds=Number(s.rounds)||0;if(rounds>0&&done>=rounds)return{text:'Finalizado',cls:'finalizado',icon:'🏁'};if(done>0)return{text:'En curso',cls:'enCurso',icon:'🟢'};return{text:'Próximamente',cls:'proximamente',icon:'⏳'}}
function standings(seasonId=db.activeSeason){
  if(seasonId&&_derivedCache.driverStandings.has(seasonId))return _derivedCache.driverStandings.get(seasonId);
  let s=db.seasons.find(x=>x.id===seasonId);
  let list=getSeasonDrivers(seasonId);
  let seen=new Set();
  const uniqueList=list.filter(d=>{if(!d||seen.has(d.id))return false;seen.add(d.id);return true;});
  const tb=s?.tieBreaker||'wins_podiums_best';
  const comparator=(a,b)=>{
    if(b._s.points!==a._s.points)return b._s.points-a._s.points;
    if(tb==='best_finish'){
      const ab=Number.isFinite(a._s.bestFinish)?a._s.bestFinish:9999;
      const bb=Number.isFinite(b._s.bestFinish)?b._s.bestFinish:9999;
      if(ab!==bb)return ab-bb;
    }
    if(b._s.wins!==a._s.wins)return b._s.wins-a._s.wins;
    if(tb!=='wins_best'&&b._s.podiums!==a._s.podiums)return b._s.podiums-a._s.podiums;
    const ab=Number.isFinite(a._s.bestFinish)?a._s.bestFinish:9999;
    const bb=Number.isFinite(b._s.bestFinish)?b._s.bestFinish:9999;
    if(ab!==bb)return ab-bb;
    if(b._s.poles!==a._s.poles)return b._s.poles-a._s.poles;
    if(b._s.starts!==a._s.starts)return b._s.starts-a._s.starts;
    return String(a.name||'').localeCompare(String(b.name||''));
  };
  const out=uniqueList.map(d=>({...d,_s:seasonStatsFor(d,seasonId)})).sort(comparator);
  if(seasonId)_derivedCache.driverStandings.set(seasonId,out);
  return out;
}

/* Fuente única de categorías oficiales */
function getSeasonCategory(sId){let s=typeof sId==='object'?sId:db.seasons.find(x=>x.id===sId);return normalizeCategory(s?.category||'GT')}
function syncSeasonCategoryToResults(seasonId){
  let season=db.seasons.find(item=>item.id===seasonId);
  if(!season)return;
  season.category=normalizeCategory(season.category||'GT');
  if(isMulticlassSeason(season)){
    season.classes=getSeasonClassObjects(season);
    db.races.filter(race=>race.seasonId===seasonId).forEach(race=>{
      race.category=season.category;
      race.multiclass=true;
      (race.results||race.grid||[]).forEach(result=>{
        if(result&&typeof result==='object'){
          result.category=result.vehicleCategory?normalizeCategory(result.vehicleCategory):season.category;
          // Preservar la clase histórica ya registrada; solo completar si estaba vacía
          if(!result.classId){
            result.classId=getDriverClassInSeason(result.driverId,season);
          }
        }
      });
    });
    invalidateDerivedCache();
    return;
  }
  db.races.filter(race=>race.seasonId===seasonId).forEach(race=>{
    race.category=season.category;
    (race.results||race.grid||[]).forEach(result=>{
      if(result&&typeof result==='object')result.category=season.category;
    });
  });
  invalidateDerivedCache();
}
function getCategoryBadge(cat,opts={}){
  let c=categoryObject(cat);
  let styleVars=CategoriesLib.buildCategoryStyleVars(c);
  const orgObj=getCategoryOrgObj(c);
  const showOrgTag=Boolean(orgObj&&(opts.showOrg||(currentOrgId()==='ALL'&&hasDuplicateCategoryAcronymAcrossOrgs(c.acronym))));
  const titleText=orgObj?`${c.name} (${orgObj.name})`:c.name;
  return `<span class="catBadge ${esc(c.className||'')} dynamicCatBadge${opts.large?' lg':''}" data-cat-id="${esc(c.id)}" data-org-id="${esc(c.organizationId||CategoriesLib.DEFAULT_ORG_ID)}" style="${styleVars}" title="${esc(titleText)}">${opts.icon!==false&&c.icon?c.icon+' ':''}${esc(opts.showFull?c.name:c.acronym)}${showOrgTag?`<span class="catOrgTag">${esc(orgObj.acronym||orgObj.name)}</span>`:''}</span>`;
}
function getCategoryBadges(ids){
  const list=(Array.isArray(ids)?ids:[ids]).filter(Boolean);
  const unique=[];
  list.forEach(id=>{const norm=normalizeCategory(id);if(norm&&!unique.includes(norm))unique.push(norm);});
  return unique.map(id=>getCategoryBadge(id)).join(' ');
}
function getSeasonOrgBadgeHtml(seasonOrId,opts={}){
  if(!OrgLib)return '';
  const s=typeof seasonOrId==='object'?seasonOrId:(db.seasons||[]).find(x=>x.id===seasonOrId);
  const orgId=s?.organizationId||OrgLib.DEFAULT_ORG_ID;
  const org=OrgLib.getOrganization(db,orgId);
  if(!org)return '';
  const logoHtml=org.logo
    ? `<img src="${esc(org.logo)}" class="seasonOrgLogo" alt="${esc(org.name)}" onerror="this.style.display='none'">`
    : `<span class="seasonOrgFallback">${esc(initials(org.acronym||org.name))}</span>`;
  const label=opts.short?(org.acronym||org.name):org.name;
  return `<span class="seasonOrgBadge${opts.compact?' compact':''}" data-org-id="${esc(org.id)}" title="Administrado por ${esc(org.name)}">${logoHtml}<span>${esc(label)}</span></span>`;
}
function driverNumberBadge(d,extraClass=''){
  const num=String(d?.number??'').trim();
  if(!num)return '';
  return `<span class="driverNumBadge${extraClass?' '+extraClass:''}" title="Número oficial #${esc(num)}">#${esc(num)}</span>`;
}
function updateCatRadioStyle(){
  document.querySelectorAll('input[name="seasonCategoryRadio"]').forEach(radio=>{
    const lbl=radio.closest('.catRadioLabel');
    if(!lbl)return;
    const cat=categoryObject(radio.value);
    lbl.classList.toggle('is-checked',radio.checked);
    if(cat.className)lbl.classList.toggle(`active-${cat.className}`,radio.checked);
  });
}
function updateDriverCatRadioStyle(){
  document.querySelectorAll('input[name="driverCategoryRadio"]').forEach(radio=>{
    const lbl=radio.closest('.catRadioLabel');
    if(!lbl)return;
    const cat=categoryObject(radio.value);
    lbl.classList.toggle('is-checked',radio.checked);
    if(cat.className)lbl.classList.toggle(`active-${cat.className}`,radio.checked);
  });
}

/* Estadísticas Históricas y Versatilidad por Categoría */
function categoryStatsFor(d,category){
  category=normalizeCategory(category);
  const cacheKey=`${d?.id}|${category}`;
  if(d&&_derivedCache.categoryStats.has(cacheKey))return _derivedCache.categoryStats.get(cacheKey);
  let c={points:0,starts:0,wins:0,podiums:0,poles:0,fast:0,titles:0,teamTitles:0};
  if(!d)return c;
  if(category==='GT'&&d.career&&isDriverParticipatingInCategory(d.id,'GT')){
    let car=normStats(d.career);
    c.points+=car.points;c.starts+=car.starts;c.wins+=car.wins;c.podiums+=car.podiums;c.poles+=car.poles;c.fast+=car.fast;
    c.teamTitles+=Number(d.career?.teamTitles||0);
  }
  let legacyCatTitles=CategoriesLib.getDriverLegacyTitlesForCategory(d,category);
  if(category==='GT'&&legacyCatTitles===0&&Number(d.career?.titles||0)>0&&isDriverParticipatingInCategory(d.id,'GT')&&CategoriesLib.getDriverTotalLegacyTitles(db,d)===Number(d.career?.titles||0)){
    legacyCatTitles=Number(d.career.titles);
  }
  c.titles+=legacyCatTitles;
  // Estadísticas por categoría de vehículo conservan independencia respecto al nivel de clase del piloto
  db.seasons.filter(s=>seasonHasCategory(s,category)).forEach(s=>{
    let st=seasonStatsFor(d,s.id);
    c.points+=st.points;c.starts+=st.starts;c.wins+=st.wins;c.podiums+=st.podiums;c.poles+=st.poles;c.fast+=st.fast;
  });
  c.titles+=countTitles(d.id,category);
  c.teamTitles+=countDriverTeamTitles(d.id,category);
  _derivedCache.categoryStats.set(cacheKey,c);
  return c;
}

function isDriverParticipatingInCategory(driverId, category){
  let d=driver(driverId);
  if(!d)return false;
  category=normalizeCategory(category);
  // 1. Participación real en carreras de la categoría de vehículo
  let hasRace=db.races.some(r=>{
    let cat=normalizeCategory(r.category||getSeasonCategory(r.seasonId));
    return cat===category&&(r.results||r.grid||[]).some(x=>(typeof x==='string'?x:x.driverId)===driverId);
  });
  if(hasRace)return true;

  // 2. Con estadísticas reales registradas en campeonatos de la categoría de vehículo
  let hasSeasonStats=db.seasons.some(s=>{
    if(!seasonHasCategory(s,category))return false;
    let st=seasonStatsFor(d,s.id);
    return (st.starts>0||st.points>0||st.wins>0||st.podiums>0||st.poles>0);
  });
  if(hasSeasonStats)return true;

  // La inscripción por sí sola no cuenta como participación ni crea ratings ficticios.
  return category==='GT'&&Number(d.career?.starts||0)>0;
}

function getDriverParticipatingCategories(driverId){
  if(_derivedCache.participatingCats.has(driverId))return _derivedCache.participatingCats.get(driverId);
  const out=getAllCategoryIds(true).filter(c=>isDriverParticipatingInCategory(driverId,c));
  _derivedCache.participatingCats.set(driverId,out);
  return out;
}

function getDriverCategories(driverId){
  return getDriverParticipatingCategories(driverId);
}
function getDriverProfileCategory(driverRef, orgId=null){
  let d=typeof driverRef==='string'?driver(driverRef):driverRef;
  const reqOrg=orgId!==null?orgId:currentOrgId();
  if(!d){
    const fallbackPool=(reqOrg&&reqOrg!=='ALL')?getOrgCategoryObjects(reqOrg,false):getAllCategoryObjects(false);
    return fallbackPool[0]?.id||getAllCategoryIds(false)[0]||'GT';
  }
  if(reqOrg&&reqOrg!=='ALL'){
    if(OrgLib&&typeof OrgLib.getDriverOrgProfile==='function'){
      const prof=OrgLib.getDriverOrgProfile(db,d,reqOrg,(_,cid)=>getCategoryOrgId(cid));
      if(prof){
        if(prof.category)return normalizeCategory(prof.category,reqOrg);
        if(Array.isArray(prof.categories)&&prof.categories.length)return normalizeCategory(prof.categories[0],reqOrg);
      }
    }
    const orgCatSet=new Set(getOrgCategoryObjects(reqOrg,true).map(c=>c.id));
    if(d.category){
      const nc=normalizeCategory(d.category,reqOrg);
      if(orgCatSet.has(nc))return nc;
    }
    if(Array.isArray(d.categories)){
      const found=d.categories.map(c=>normalizeCategory(c,reqOrg)).find(c=>orgCatSet.has(c));
      if(found)return found;
    }
    const partInOrg=getDriverParticipatingCategories(d.id).find(c=>orgCatSet.has(c));
    if(partInOrg)return partInOrg;
    const firstOrgCat=getOrgCategoryObjects(reqOrg,false)[0]?.id;
    if(firstOrgCat)return firstOrgCat;
  }
  if(d.category)return normalizeCategory(d.category);
  if(Array.isArray(d.categories)&&d.categories.length)return normalizeCategory(d.categories[0]);
  let partCats=getDriverParticipatingCategories(d.id);
  if(partCats.length)return partCats[0];
  return getAllCategoryIds(false)[0]||'GT';
}

function getTeamOfficialDrivers(teamId){
  let t=team(teamId);
  if(!t)return [];
  let dIds=[];
  if(Array.isArray(t.driverIds)){
    dIds=[...t.driverIds];
  }
  db.drivers.forEach(d=>{
    if(d.teamId===teamId&&!dIds.includes(d.id)){
      dIds.push(d.id);
    }
  });
  return dIds.map(id=>driver(id)).filter(Boolean);
}

function isDriverVersatile(d){return getDriverParticipatingCategories(d.id).length>1}

function categoryHasRecordedPoles(catId){
  catId=normalizeCategory(catId);
  if(_derivedCache.catHasPoles.has(catId))return _derivedCache.catHasPoles.get(catId);
  let hasPoles=db.races.some(r=>normalizeCategory(r.category||getSeasonCategory(r.seasonId))===catId&&normalizeRaceResults(r).some(x=>x.pole));
  if(!hasPoles&&catId==='GT'){
    hasPoles=db.drivers.some(x=>Number(x.career?.poles||0)>0);
  }
  _derivedCache.catHasPoles.set(catId,hasPoles);
  return hasPoles;
}

function buildDriverCategoryRatingInput(d,catId){
  catId=normalizeCategory(catId);
  const st=categoryStatsFor(d,catId);
  const maxFinishPts=Math.max(0,...(db.points||[25]).map(Number));
  const perRaceMaxPts=maxFinishPts+(db.pole?1:0)+(db.fast?1:0);
  const racePositions=[];
  let maxPossiblePoints=0;
  db.races.forEach(r=>{
    if(normalizeCategory(r.category||getSeasonCategory(r.seasonId))!==catId)return;
    const res=normalizeRaceResults(r);
    const row=res.find(x=>x.driverId===d.id);
    if(!row)return;
    racePositions.push({position:Number(row.position)||1,fieldSize:Math.max(1,res.length)});
    maxPossiblePoints+=perRaceMaxPts;
  });
  const catHasPoles=categoryHasRecordedPoles(catId)||Number(st.poles||0)>0;
  const defaultMaxPointsPerRace=maxFinishPts+((db.pole&&catHasPoles)?1:0)+(db.fast?1:0);
  if(catId==='GT'&&Number(d.career?.starts||0)>0){
    maxPossiblePoints+=Number(d.career.starts)*defaultMaxPointsPerRace;
  }
  const seasonRanks=[];
  db.seasons.filter(s=>getSeasonCategory(s)===catId).forEach(s=>{
    const ss=seasonStatsFor(d,s.id);
    if(ss.starts<=0)return;
    const table=standings(s.id).filter(x=>x._s.starts>0);
    const rank=table.findIndex(x=>x.id===d.id)+1;
    if(rank>0)seasonRanks.push({rank,entrants:table.length});
  });
  return {
    starts:st.starts,
    wins:st.wins,
    podiums:st.podiums,
    poles:st.poles,
    points:st.points,
    titles:st.titles,
    maxPossiblePoints,
    defaultMaxPointsPerRace,
    racePositions,
    seasonRanks,
    categoryHasPoles:catHasPoles
  };
}

function categoryFieldMetrics(catId){
  catId=normalizeCategory(catId);
  if(_derivedCache.catFieldMetrics.has(catId))return _derivedCache.catFieldMetrics.get(catId);
  let raceCount=0,fieldTotal=0;
  db.races.forEach(r=>{
    if(normalizeCategory(r.category||getSeasonCategory(r.seasonId))!==catId)return;
    const res=normalizeRaceResults(r);
    if(res.length>0){raceCount++;fieldTotal+=res.length;}
  });
  const avgFieldSize=raceCount>0?(fieldTotal/raceCount):8;
  const categoryEntrants=db.drivers.filter(drv=>isDriverParticipatingInCategory(drv.id,catId)).length;
  const out={avgFieldSize,categoryEntrants};
  _derivedCache.catFieldMetrics.set(catId,out);
  return out;
}

function computeGlobalPrelims(){
  const engine=window.MiniZRDRatingEngine||window.MiniZRDCategoryDifficulty;
  const allCats=getAllCategoryIds(true);
  const maxCatWeight=CategoriesLib.getMaxCategoryCompetitiveWeight(db);
  const catDriverSums=new Map();

  db.drivers.forEach(drv=>{
    const partCats=allCats.filter(c=>isDriverParticipatingInCategory(drv.id,c)||categoryStatsFor(drv,c).titles>0);
    const categoryBreakdowns=partCats.map(c=>{
      const bd=ratingBreakdownFor(drv,c);
      const m=categoryFieldMetrics(c);
      return {
        category:c,
        ...bd,
        categoryWeight:CategoriesLib.getCategoryCompetitiveWeight(db,c),
        avgFieldSize:m.avgFieldSize,
        categoryEntrants:m.categoryEntrants,
        opponentFactor:1
      };
    });
    const out=engine
      ?engine.calculateGeneralRating({categoryBreakdowns,totalTitles:totalsFor(drv).titles,maxCategoryWeight:maxCatWeight})
      :{rating:0};
    const score=Number(out.rating||0);
    _derivedCache.prelimGlobal.set(drv.id,score);
    partCats.forEach(c=>{
      const bd=ratingBreakdownFor(drv,c);
      if(bd.starts>0&&score>0){
        const cur=catDriverSums.get(c)||{sum:0,count:0};
        cur.sum+=score;cur.count++;
        catDriverSums.set(c,cur);
      }
    });
  });

  allCats.forEach(c=>{
    const item=catDriverSums.get(c);
    _derivedCache.catAvgPrelim.set(c,item&&item.count>0?(item.sum/item.count):50);
  });
}

function categoryOpponentFactorFor(driverId,catId){
  catId=normalizeCategory(catId);
  if(!_derivedCache.prelimGlobal.size&&db.drivers.length)computeGlobalPrelims();
  let oppSum=0,oppCount=0;
  db.races.forEach(r=>{
    if(normalizeCategory(r.category||getSeasonCategory(r.seasonId))!==catId)return;
    const res=normalizeRaceResults(r);
    if(!res.some(x=>x.driverId===driverId))return;
    res.forEach(x=>{
      if(x.driverId===driverId)return;
      const g=_derivedCache.prelimGlobal.get(x.driverId);
      if(Number.isFinite(g)&&g>0){oppSum+=g;oppCount++;}
    });
  });
  if(!oppCount)return 1;
  const avgOpp=oppSum/oppCount;
  const baseline=_derivedCache.catAvgPrelim.get(catId)||avgOpp;
  return Math.max(0.94,Math.min(1.06,1+((avgOpp-baseline)/100)*0.45));
}

function ratingBreakdownFor(d,category='general'){
  const engine=window.MiniZRDRatingEngine||window.MiniZRDCategoryDifficulty;
  if(!d||!engine)return {rating:0,baseScore:0,championBonus:0,starts:0,titles:0,indicators:{}};
  if(category!=='general'){
    const catId=normalizeCategory(category);
    const key=`${d.id}|${catId}`;
    if(_derivedCache.categoryRating.has(key))return _derivedCache.categoryRating.get(key);
    const st=categoryStatsFor(d,catId);
    let result;
    if(!isDriverParticipatingInCategory(d.id,catId)&&st.titles===0){
      result=engine.calculateCategoryRating({starts:0,titles:0});
    }else{
      result=engine.calculateCategoryRating(buildDriverCategoryRatingInput(d,catId));
    }
    _derivedCache.categoryRating.set(key,result);
    return result;
  }
  if(_derivedCache.generalRating.has(d.id))return _derivedCache.generalRating.get(d.id);
  const allCats=getAllCategoryIds(true);
  const maxCatWeight=CategoriesLib.getMaxCategoryCompetitiveWeight(db);
  const partCats=allCats.filter(c=>isDriverParticipatingInCategory(d.id,c)||categoryStatsFor(d,c).titles>0);
  const categoryBreakdowns=partCats.map(c=>{
    const bd=ratingBreakdownFor(d,c);
    const m=categoryFieldMetrics(c);
    return {
      category:c,
      ...bd,
      categoryWeight:CategoriesLib.getCategoryCompetitiveWeight(db,c),
      avgFieldSize:m.avgFieldSize,
      categoryEntrants:m.categoryEntrants,
      opponentFactor:categoryOpponentFactorFor(d.id,c)
    };
  });
  const totalTitles=totalsFor(d).titles;
  const out=engine.calculateGeneralRating({categoryBreakdowns,totalTitles,maxCategoryWeight:maxCatWeight});
  _derivedCache.generalRating.set(d.id,out);
  return out;
}

function ratingFor(d,category='general'){
  return ratingBreakdownFor(d,category).rating;
}

function rawRankStats(d){let t=totalsFor(d),starts=t.starts||0;return {...t,avg:starts?t.points/starts:0,winRate:starts?t.wins/starts:0,podiumRate:starts?t.podiums/starts:0,seasons:Object.values(allSeasonStats(d)).filter(x=>x.starts>0).length}}

/* Desempeño de Piloto en Escudería (define 1.er/2.º piloto, no el Jefe de Equipo) */
function getDriverStatsInTeam(driverId, teamId){
  let stats = { points: 0, wins: 0, podiums: 0, poles: 0, fast: 0, starts: 0 };
  db.races.forEach(r => {
    let res = normalizeRaceResults(r);
    res.forEach(x => {
      if(x.driverId === driverId && x.teamId === teamId){
        stats.starts++;
        stats.points += (x.points || 0);
        if(Number(x.position) === 1) stats.wins++;
        if(Number(x.position) <= 3) stats.podiums++;
        if(x.pole) stats.poles++;
        if(x.fast) stats.fast++;
      }
    });
  });
  return stats;
}

function sortTeamDriversByPerformance(drivers, teamId){
  if(!Array.isArray(drivers)) return [];
  return [...drivers].sort((a, b) => {
    let stA = getDriverStatsInTeam(a.id, teamId);
    let stB = getDriverStatsInTeam(b.id, teamId);

    // 1. Puntos acumulados en la escudería
    if(stB.points !== stA.points) return stB.points - stA.points;
    // 2. Victorias con la escudería
    if(stB.wins !== stA.wins) return stB.wins - stA.wins;
    // 3. Podios con la escudería
    if(stB.podiums !== stA.podiums) return stB.podiums - stA.podiums;
    // 4. Poles con la escudería
    if(stB.poles !== stA.poles) return stB.poles - stA.poles;
    // 5. Salidas / carreras disputadas con la escudería
    if(stB.starts !== stA.starts) return stB.starts - stA.starts;

    // Desempates oficiales del sistema si las estadísticas en el equipo están igualadas:
    // 6. Rating histórico general
    let rA = ratingFor(a, 'general');
    let rB = ratingFor(b, 'general');
    if(rB !== rA) return rB - rA;

    // 7. Puntos históricos totales globales
    let tA = totalsFor(a);
    let tB = totalsFor(b);
    if(tB.points !== tA.points) return tB.points - tA.points;

    // 8. Orden alfabético
    return a.name.localeCompare(b.name);
  });
}

let currentRankTab='general';
let currentRankScope='org'; // 'global' | 'org' | 'discipline' | 'class'
let currentRankDiscipline='miniz';
let currentRankClass='GTS';

function setRankScope(scope){
  currentRankScope=['global','org','discipline','class'].includes(scope)?scope:'org';
  renderRankTabs();
  renderRankScopeBar();
  renderRanking();
}
function setRankDiscipline(discId){
  currentRankDiscipline=discId||'miniz';
  currentRankScope='discipline';
  renderRankScopeBar();
  renderRanking();
}
function setRankClass(classId){
  currentRankClass=classId||'GTS';
  currentRankScope='class';
  renderRankScopeBar();
  renderRanking();
}
function getAvailableMulticlassIds(){
  const map=new Map();
  (db.seasons||[]).forEach(s=>{
    if(isMulticlassSeason(s)){
      getSeasonClassObjects(s).forEach(co=>{
        if(!map.has(co.id))map.set(co.id,co);
      });
    }
  });
  if(!map.size&&MulticlassLib){
    MulticlassLib.DEFAULT_MULTICLASS_CLASSES.forEach(co=>map.set(co.id,co));
  }
  return Array.from(map.values());
}
function renderRankScopeBar(){
  const bar=document.getElementById('rankScopeBar');
  if(!bar)return;
  const org=activeOrganization();
  const orgs=Array.isArray(db.organizations)?db.organizations:[];
  const discs=(Array.isArray(db.disciplines)&&db.disciplines.length)?db.disciplines:(OrgLib?OrgLib.DEFAULT_DISCIPLINES:[]);
  const classes=getAvailableMulticlassIds();
  const hasMultipleOrgs=orgs.length>1;
  const hasMultipleDiscs=discs.length>1;
  if(currentRankScope==='discipline'&&!hasMultipleDiscs)currentRankScope='org';
  if(currentRankScope==='global'&&!hasMultipleOrgs)currentRankScope='org';
  if(!discs.some(d=>d.id===currentRankDiscipline)&&discs.length)currentRankDiscipline=discs[0].id;
  if(!classes.some(c=>c.id===currentRankClass)&&classes.length)currentRankClass=classes[0].id;
  bar.innerHTML=`
    <div class="rankScopePills">
      <button type="button" class="rankScopeBtn ${currentRankScope==='org'?'active':''}" onclick="setRankScope('org')">🏢 ${esc(org?org.name:'RACECORE GLOBAL')}</button>
      ${hasMultipleOrgs?`<button type="button" class="rankScopeBtn ${currentRankScope==='global'?'active':''}" onclick="setRankScope('global')">🌐 RACECORE GLOBAL</button>`:''}
      ${hasMultipleDiscs?`<button type="button" class="rankScopeBtn ${currentRankScope==='discipline'?'active':''}" onclick="setRankScope('discipline')">🏁 Por Disciplina</button>`:''}
      <button type="button" class="rankScopeBtn ${currentRankScope==='class'?'active':''}" onclick="setRankScope('class')">🎯 Por Clase Competitiva</button>
    </div>
    ${currentRankScope==='discipline'&&hasMultipleDiscs?`<div class="rankSubSelectWrap"><span class="small muted">Disciplina:</span><select class="rankSubSelect" onchange="setRankDiscipline(this.value)">${discs.map(d=>`<option value="${esc(d.id)}" ${d.id===currentRankDiscipline?'selected':''}>${esc(d.icon||'🏁')} ${esc(d.name)}</option>`).join('')}</select></div>`:''}
    ${currentRankScope==='class'?`<div class="rankSubSelectWrap"><span class="small muted">Clase competitiva:</span><select class="rankSubSelect" onchange="setRankClass(this.value)">${classes.map(c=>`<option value="${esc(c.id)}" ${c.id===currentRankClass?'selected':''}>${esc(c.acronym)} (${esc(c.name)})</option>`).join('')}</select></div>`:''}
  `;
}

function setRankCategory(cat){
  currentRankTab=cat==='general'||cat==='teams'?cat:normalizeCategory(cat);
  triggerLocalLoading(160);
  renderRankTabs();
  renderRankScopeBar();
  const sub=document.getElementById('rankSubtitle');
  const hint=document.getElementById('rankHint');
  const orgName=activeOrganization()?.name||'RACECORE';
  if(currentRankTab==='general'){
    if(sub)sub.textContent=`Ranking jerárquico oficial (${currentRankScope==='global'||currentOrgId()==='ALL'?'RACECORE GLOBAL':orgName}): pondera cada resultado según el nivel competitivo de su categoría, profundidad de parrilla y calidad de rivales.`;
    if(hint)hint.innerHTML='<b>Rating General Global 0–99:</b> mide la jerarquía competitiva ponderando el nivel de cada categoría, disciplina, rivales enfrentados y títulos oficiales. Conserva íntegras las fórmulas históricas de MiniZRD.';
  }else if(currentRankTab==='teams'){
    if(sub)sub.textContent='Rendimiento histórico de escuderías basado en resultados deportivos y eficiencia, no en cantidad de participaciones.';
    if(hint)hint.innerHTML='<b>Rating de escuderías:</b> prioriza títulos, victorias, podios, poles y puntos oficiales.';
  }else{
    const catObj=categoryObject(currentRankTab);
    const catW=CategoriesLib.getCategoryCompetitiveWeight(db,catObj.id);
    if(sub)sub.textContent=`Ranking oficial de ${catObj.name}: evalúa y ordena exclusivamente por rendimiento dentro de ${catObj.acronym}, sin penalización jerárquica ni mezcla con el rating global.`;
    if(hint)hint.innerHTML=`<b>Rating Oficial ${esc(catObj.acronym)} (0–99):</b> victorias, podios, posición media, consistencia, eficiencia de puntos y poles, más +5 por campeonato oficial en la categoría. (Peso jerárquico global: ${catW}/100)`;
  }
  renderRanking();
  renderV04(active());
}

function historicalRanking(category=currentRankTab){
  const key=category==='teams'?'general':(category==='general'?'general':normalizeCategory(category));
  if(_derivedCache.historicalRanking.has(key))return _derivedCache.historicalRanking.get(key);
  let out;
  if(key!=='general'){
    out=db.drivers
      .filter(d=>isDriverParticipatingInCategory(d.id,key))
      .map(d=>({
        ...d,
        _t:categoryStatsFor(d,key),
        _rating:ratingFor(d,key),
        _isVersatile:isDriverVersatile(d)
      })).sort((a,b)=>b._rating-a._rating||b._t.titles-a._t.titles||b._t.wins-a._t.wins||b._t.podiums-a._t.podiums||b._t.points-a._t.points);
  }else{
    out=db.drivers.map(d=>({
      ...d,
      _t:rawRankStats(d),
      _rating:ratingFor(d,'general'),
      _isVersatile:isDriverVersatile(d)
    })).sort((a,b)=>b._rating-a._rating||b._t.titles-a._t.titles||b._t.wins-a._t.wins||b._t.podiums-a._t.podiums||b._t.points-a._t.points);
  }
  _derivedCache.historicalRanking.set(key,out);
  return out;
}

let champSwitcherOpen=false;
let champSwitcherStatusFilter='ALL';
let champSwitcherCategoryFilter='ALL';
let seasonsCategoryFilter='ALL';
let seasonsArchivedSearchQuery='';
let seasonsArchivedCategoryFilter='ALL';
let teamsCategoryFilter='ALL';
let resultsCategoryFilter='ALL';

function toggleChampionshipSwitcher(force){
  const panel=document.getElementById('champSwitcherPanel');
  const btn=document.getElementById('btnSwitchChampionship');
  if(!panel)return;
  champSwitcherOpen=typeof force==='boolean'?force:!champSwitcherOpen;
  panel.classList.toggle('hidden',!champSwitcherOpen);
  if(btn)btn.setAttribute('aria-expanded',champSwitcherOpen?'true':'false');
  if(champSwitcherOpen)renderChampionshipSwitcher(active());
}
function setChampSwitcherFilter(kind,value){
  if(kind==='status')champSwitcherStatusFilter=value;
  if(kind==='category')champSwitcherCategoryFilter=value==='ALL'?'ALL':normalizeCategory(value);
  renderChampionshipSwitcher(active());
}
function selectChampionshipFromMenu(seasonId){
  champSwitcherOpen=false;
  const panel=document.getElementById('champSwitcherPanel');
  const btn=document.getElementById('btnSwitchChampionship');
  if(panel)panel.classList.add('hidden');
  if(btn)btn.setAttribute('aria-expanded','false');
  setSeason(seasonId);
}
function renderChampionshipSwitcher(activeSeason){
  const panel=document.getElementById('champSwitcherPanel');
  if(!panel||panel.classList.contains('hidden'))return;
  const visibleSeasons=getVisibleSeasons();
  const pool=visibleSeasons;
  const usedCatIds=[...new Set(pool.map(s=>normalizeCategory(s.category||'GT')))];
  const cats=getOrgCategoryObjects(currentOrgId(),true).filter(c=>!c.archived||usedCatIds.includes(c.id));
  const filtered=pool.filter(s=>{
    const complete=isSeasonComplete(s.id);
    if(champSwitcherStatusFilter==='ACTIVE'&&complete)return false;
    if(champSwitcherStatusFilter==='FINISHED'&&!complete)return false;
    if(champSwitcherCategoryFilter!=='ALL'&&!seasonHasCategory(s,champSwitcherCategoryFilter))return false;
    return true;
  });
  panel.innerHTML=`
    <div class="champSwitcherHead">
      <div>
        <div class="eyebrow">Navegación directa</div>
        <h3>Cambiar de campeonato (${visibleSeasons.length})</h3>
      </div>
      <div class="champSwitcherFilters">
        <button type="button" class="${champSwitcherStatusFilter==='ALL'?'active':''}" onclick="setChampSwitcherFilter('status','ALL')">Todos</button>
        <button type="button" class="${champSwitcherStatusFilter==='ACTIVE'?'active':''}" onclick="setChampSwitcherFilter('status','ACTIVE')">Activos</button>
        <button type="button" class="${champSwitcherStatusFilter==='FINISHED'?'active':''}" onclick="setChampSwitcherFilter('status','FINISHED')">Finalizados</button>
      </div>
    </div>
    <div class="champSwitcherFilters" style="margin-bottom:14px">
      <button type="button" class="${champSwitcherCategoryFilter==='ALL'?'active':''}" onclick="setChampSwitcherFilter('category','ALL')">Todas las categorías</button>
      ${cats.map(c=>`<button type="button" class="dynamicCatFilter ${champSwitcherCategoryFilter===c.id?'active':''}" style="${CategoriesLib.buildCategoryStyleVars(c)}" onclick="setChampSwitcherFilter('category','${esc(c.id)}')">${esc(c.acronym)}</button>`).join('')}
    </div>
    ${filtered.length?`<div class="champSwitcherGrid">
      ${filtered.map(s=>{
        const complete=isSeasonComplete(s.id);
        const done=db.races.filter(r=>r.seasonId===s.id).length;
        const awards=complete?allChampionsOf(s.id):{general:null,classes:[],team:null};
        const dc=awards.general;
        const tc=awards.team;
        const isCurrent=activeSeason?.id===s.id;
        return `<button type="button" class="champSwitcherCard ${isCurrent?'is-selected':''}${s.archived?' is-archived':''}" onclick="selectChampionshipFromMenu('${esc(s.id)}')">
          <div class="champSwitcherTop">
            <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center">${getSeasonOrgBadgeHtml(s,{compact:true})}${getSeasonCategoryBadgesHtml(s)}</div>
            <span class="champSwitcherStatus ${s.archived?'archived':(complete?'finished':'active')}">${s.archived?'📦 Archivado':(complete?'🏁 Finalizado':'🟢 Activo')}</span>
          </div>
          <div class="champSwitcherTitle">${esc(s.name)}</div>
          <div class="champSwitcherMeta">
            <span>📅 ${esc(s.year||'Sin año')}</span>
            <span>· ${done}/${s.rounds||'?'} rondas</span>
            <span>· ${(s.driverIds||[]).length} pilotos</span>
          </div>
          ${(dc||tc)?`<div class="small" style="color:#ffd778;font-weight:800">🏆 ${isMulticlassSeason(s)&&dc?`General: ${esc(dc.name)}`:(dc?esc(dc.name):'')}${dc&&tc?' · ':''}${tc?esc(tc.name):''}</div>`:''}
          ${isMulticlassSeason(s)&&awards.classes.some(c=>c.champion)?`<div class="multiclassMiniAwards">${awards.classes.filter(c=>c.champion).map(c=>{const co=c.classObj||getSeasonClassObject(s,c.classId||c.categoryId);return `<span class="multiclassMiniAwardChip" style="${CategoriesLib.buildCategoryStyleVars(co)}">${esc(co.acronym)}: ${esc(c.champion.name)}</span>`;}).join('')}</div>`:''}
        </button>`;
      }).join('')}
    </div>`:`<div class="empty">${champSwitcherStatusFilter==='ARCHIVED'?'No hay campeonatos archivados que coincidan con este filtro.':'No hay campeonatos que coincidan con este filtro.'}</div>`}
  `;
}
function renderChampionBannerInChamp(a){
  const el=document.getElementById('champChampionBanner');
  if(!el)return;
  if(!a||!isSeasonComplete(a.id)){el.innerHTML='';return;}
  if(isMulticlassSeason(a)){
    const awards=allChampionsOf(a.id);
    const hasAny=Boolean(awards.general||awards.team||awards.classes.some(c=>c.champion));
    if(!hasAny){el.innerHTML='';return;}
    const generalClass=awards.general?getDriverClassInSeason(awards.general.id,a.id):null;
    const generalCard=awards.general?`<div class="mcAwardCard mcAwardGeneral" onclick="profile('${awards.general.id}')" style="cursor:pointer">
      <div class="mcAwardTag">🏆 CAMPEÓN GENERAL</div>
      <div class="mcAwardName">${esc(awards.general.name)}</div>
      <div class="mcAwardMeta">${generalClass?getSeasonClassBadge(a,generalClass):''}<span>${awards.general._s.points} pts · ${awards.general._s.wins} vict.</span></div>
    </div>`:'';
    const classCards=awards.classes.map(item=>{
      const co=item.classObj||getSeasonClassObject(a,item.classId||item.categoryId);
      const ch=item.champion;
      return `<div class="mcAwardCard mcAwardClass" style="${CategoriesLib.buildCategoryStyleVars(co)}${ch?';cursor:pointer':''}" ${ch?`onclick="profile('${ch.id}')"`:''}>
        <div class="mcAwardTag">🥇 CAMPEÓN ${esc(co.acronym)}</div>
        <div class="mcAwardName">${ch?esc(ch.name):'Sin clasificados'}</div>
        <div class="mcAwardMeta"><span>Clase ${esc(co.name)}</span>${ch?`<span>· ${ch._s.points} pts clase · ${ch._s.wins} vict.</span>`:''}</div>
      </div>`;
    }).join('');
    const teamCard=awards.team?`<div class="mcAwardCard mcAwardTeam" onclick="showTeamProfile('${awards.team.id}')" style="cursor:pointer">
      <div class="mcAwardTag">🏎️ CAMPEÓN DE EQUIPOS</div>
      <div class="mcAwardName">${esc(awards.team.name)}</div>
      <div class="mcAwardMeta"><span>${awards.team._s.points} pts · ${awards.team._s.wins} vict.</span></div>
    </div>`:'';
    el.innerHTML=`<div class="champChampionBannerWrap multiclassAwardsWrap">
      <div class="mcAwardsHeader"><span class="multiclassBadge">PREMIACIÓN OFICIAL MULTICLASE</span><h3>Cuadro de Campeones · ${esc(a.name)}</h3></div>
      <div class="mcAwardsGrid">${generalCard}${classCards}${teamCard}</div>
    </div>`;
    return;
  }
  const dc=championOf(a.id,'driver');
  const tc=championOf(a.id,'team');
  if(!dc&&!tc){el.innerHTML='';return;}
  const cat=categoryObject(a.category);
  el.innerHTML=`<div class="champChampionBannerWrap"><div class="champTitleBanner dynamicChampBanner" style="${CategoriesLib.buildCategoryStyleVars(cat)}">🏆 CAMPEÓN OFICIAL ${esc(cat.acronym)}: ${dc?`<b>👤 ${esc(dc.name)}</b>`:''}${dc&&tc?' &nbsp;|&nbsp; ':''}${tc?`<b>🏎️ ${esc(tc.name)}</b>`:''}</div></div>`;
}
function setSeasonsCategoryFilter(category){
  if(category==='ARCHIVED'){
    seasonsCategoryFilter='ARCHIVED';
  }else if(category==='ALL'){
    seasonsCategoryFilter='ALL';
  }else{
    seasonsCategoryFilter=normalizeCategory(category);
  }
  render();
}
function setSeasonsArchivedSearch(value){
  seasonsArchivedSearchQuery=String(value||'');
  renderSeasonsPublicSection();
  decorateSeasonsV04Cards();
}
function setSeasonsArchivedCategoryFilter(category){
  seasonsArchivedCategoryFilter=category==='ALL'?'ALL':normalizeCategory(category);
  renderSeasonsPublicSection();
  decorateSeasonsV04Cards();
}
function filterArchivedSeasonsList(query=seasonsArchivedSearchQuery,category=seasonsArchivedCategoryFilter){
  const q=String(query||'').trim().toLowerCase();
  return getArchivedSeasons().filter(x=>{
    if(category&&category!=='ALL'&&!seasonHasCategory(x,category))return false;
    if(!q)return true;
    const vehCat=categoryObject(x.category||'GT');
    const levelObjs=isMulticlassSeason(x)?getSeasonClassObjects(x):[];
    const complete=isSeasonComplete(x.id);
    const awards=complete?allChampionsOf(x.id):{general:null,classes:[],team:null};
    const haystack=[
      x.name,
      x.year,
      x.desc,
      x.category,
      vehCat?.acronym,
      vehCat?.name,
      isMulticlassSeason(x)?'multiclase':'',
      ...levelObjs.flatMap(co=>[co?.acronym,co?.name]),
      awards.general?.name,
      awards.team?.name,
      ...awards.classes.map(c=>c.champion?.name)
    ].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(q);
  });
}
function renderSeasonsPublicSection(){
  const container=document.getElementById('seasonsPublic');
  const searchWrap=document.getElementById('seasonsArchivedSearchWrap');
  const searchInput=document.getElementById('seasonsArchivedSearch');
  const subFilterEl=document.getElementById('seasonsArchivedCatFilter');
  const isArchivedTab=seasonsCategoryFilter==='ARCHIVED';
  if(searchWrap)searchWrap.classList.toggle('hidden',!isArchivedTab);
  if(isArchivedTab&&searchInput&&searchInput.value!==seasonsArchivedSearchQuery){
    searchInput.value=seasonsArchivedSearchQuery;
  }
  if(subFilterEl){
    if(isArchivedTab){
      const archivedAll=getArchivedSeasons();
      const archivedCatsUsed=new Set(archivedAll.map(s=>normalizeCategory(s.category||'GT')));
      const subCats=getOrgCategoryObjects(currentOrgId(),true).filter(c=>archivedCatsUsed.has(c.id)||seasonsArchivedCategoryFilter===c.id);
      if(subCats.length>1){
        subFilterEl.innerHTML=`<button type="button" class="${seasonsArchivedCategoryFilter==='ALL'?'active':''}" onclick="setSeasonsArchivedCategoryFilter('ALL')">Todas</button>`+
          subCats.map(c=>`<button type="button" class="dynamicCatFilter ${seasonsArchivedCategoryFilter===c.id?'active':''}" style="${CategoriesLib.buildCategoryStyleVars(c)}" onclick="setSeasonsArchivedCategoryFilter('${esc(c.id)}')">${esc(c.acronym)}</button>`).join('');
      }else{
        if(seasonsArchivedCategoryFilter!=='ALL')seasonsArchivedCategoryFilter='ALL';
        subFilterEl.innerHTML='';
      }
    }else{
      subFilterEl.innerHTML='';
    }
  }
  if(!container)return;
  if(!db.seasons.length){
    container.innerHTML='<div class="empty">No hay temporadas registradas.</div>';
    return;
  }
  const archivedCount=getArchivedSeasons().length;
  const filteredSeasons=isArchivedTab
    ? filterArchivedSeasonsList(seasonsArchivedSearchQuery,seasonsArchivedCategoryFilter)
    : getVisibleSeasons().filter(x=>seasonsCategoryFilter==='ALL'||seasonHasCategory(x,seasonsCategoryFilter));
  const emptyMsg=isArchivedTab
    ? (archivedCount
        ? `No se encontró ningún campeonato archivado${seasonsArchivedSearchQuery.trim()?` que coincida con "${esc(seasonsArchivedSearchQuery.trim())}"`:' en esta categoría'}.`
        : 'No hay campeonatos archivados todavía.')
    : (archivedCount
        ? 'No hay temporadas activas en esta categoría. Puedes consultar los campeonatos archivados en la casilla <b>ARCHIVADOS</b>.'
        : 'No hay temporadas en esta categoría.');
  container.innerHTML=filteredSeasons.map(x=>{
    let champBannerHtml='';
    if(isSeasonComplete(x.id)){
      if(isMulticlassSeason(x)){
        const awards=allChampionsOf(x.id);
        let parts=[];
        if(awards.general)parts.push(`🏆 General: <b>${esc(awards.general.name)}</b>`);
        if(awards.team)parts.push(`🏎️ Equipo: <b>${esc(awards.team.name)}</b>`);
        const classChips=awards.classes.filter(c=>c.champion).map(c=>{
          const co=c.classObj||getSeasonClassObject(x,c.classId||c.categoryId);
          return `<span class="multiclassMiniAwardChip" style="${CategoriesLib.buildCategoryStyleVars(co)}">🥇 ${esc(co.acronym)}: <b>${esc(c.champion.name)}</b></span>`;
        }).join('');
        if(parts.length||classChips){
          champBannerHtml=`<div class="championBanner">${parts.join(' &nbsp;|&nbsp; ')}${classChips?`<div class="multiclassMiniAwards" style="margin-top:6px">${classChips}</div>`:''}</div>`;
        }
      }else{
        let dc=championOf(x.id,'driver'),tc=championOf(x.id,'team');
        let parts=[];
        if(dc)parts.push(`👤 Piloto: <b>${esc(dc.name)}</b>`);
        if(tc)parts.push(`🏎️ Equipo: <b>${esc(tc.name)}</b>`);
        champBannerHtml=parts.length?`<div class="championBanner">🏆 ${parts.join(' &nbsp;|&nbsp; ')}</div>`:'';
      }
    }
    const eyebrowText=x.archived?'📦 ARCHIVADO':(x.id===db.activeSeason?'ACTIVA':'ARCHIVO');
    const borderColor=x.archived?'#64748b55':(x.id===db.activeSeason?'#ff3b30':'#ffffff0b');
    return `<div class="card${x.archived?' seasonCardArchived':''}" data-season-id="${esc(x.id)}" style="cursor:pointer;border-color:${borderColor}" onclick="setSeason('${x.id}');show('campeonato')"><div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px"><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${getSeasonOrgBadgeHtml(x,{compact:true})}<span class="eyebrow${x.archived?' eyebrowArchived':''}">${eyebrowText}</span></div><div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center">${getSeasonCategoryBadgesHtml(x)}</div></div><h2 style="margin:5px 0">${esc(x.name)}</h2><p class="muted">${esc(x.year||'')}</p><p>${esc(x.desc||'')}</p><span class="pill">${db.races.filter(r=>r.seasonId===x.id).length}/${x.rounds||'?'} rondas</span>${champBannerHtml}</div>`;
  }).join('')||`<div class="empty">${emptyMsg}</div>`;
}
function setTeamsCategoryFilter(category){
  teamsCategoryFilter=category==='ALL'?'ALL':normalizeCategory(category);
  renderTeams();
  renderDynamicCategoryControls(active());
}
function setResultsCategoryFilter(category){
  resultsCategoryFilter=category==='ALL'?'ALL':normalizeCategory(category);
  renderResultsOfficial(active());
  renderDynamicCategoryControls(active());
}
function getFilteredResultRaces(categoryFilter=resultsCategoryFilter,activeSeasonObj=active()){
  const orgVisibleSeasons=getOrgSeasons(false);
  const orgAllSeasons=getOrgSeasons(true);
  const seasonById=new Map((db.seasons||[]).map(s=>[s.id,s]));
  const sortRacesDesc=list=>list.slice().sort((x,y)=>String(y.date||'').localeCompare(String(x.date||''))||String(y.id||'').localeCompare(String(x.id||'')));
  const raceMatchesCat=(r,catId)=>{
    const season=seasonById.get(r.seasonId);
    return normalizeCategory(r.category||season?.category||'GT')===catId||(season?seasonHasCategory(season,catId):false);
  };
  if(categoryFilter==='ALL'){
    if(orgVisibleSeasons.length){
      const visibleIds=new Set(orgVisibleSeasons.map(s=>s.id));
      return{races:sortRacesDesc((db.races||[]).filter(r=>visibleIds.has(r.seasonId))),usedArchivedFallback:false};
    }
    if(activeSeasonObj){
      return{races:sortRacesDesc((db.races||[]).filter(r=>r.seasonId===activeSeasonObj.id)),usedArchivedFallback:Boolean(activeSeasonObj.archived)};
    }
    const allOrgIds=new Set(orgAllSeasons.map(s=>s.id));
    return{races:sortRacesDesc((db.races||[]).filter(r=>allOrgIds.has(r.seasonId))),usedArchivedFallback:allOrgIds.size>0};
  }
  const catId=normalizeCategory(categoryFilter);
  const activeCatSeasons=orgVisibleSeasons.filter(s=>seasonHasCategory(s,catId));
  if(activeCatSeasons.length){
    const activeCatIds=new Set(activeCatSeasons.map(s=>s.id));
    return{races:sortRacesDesc((db.races||[]).filter(r=>activeCatIds.has(r.seasonId)&&raceMatchesCat(r,catId))),usedArchivedFallback:false};
  }
  const archivedCatIds=new Set(orgAllSeasons.filter(s=>seasonHasCategory(s,catId)).map(s=>s.id));
  return{races:sortRacesDesc((db.races||[]).filter(r=>archivedCatIds.has(r.seasonId)&&raceMatchesCat(r,catId))),usedArchivedFallback:archivedCatIds.size>0};
}
function renderResultsOfficial(activeSeasonObj=active()){
  if(!isSectionVisible('resultados'))return;
  const el=document.getElementById('results');
  if(!el)return;
  const {races,usedArchivedFallback}=getFilteredResultRaces(resultsCategoryFilter,activeSeasonObj);
  if(!races.length){
    el.innerHTML=resultsCategoryFilter!=='ALL'
      ? `<div class="empty">No hay resultados de rondas registrados en la categoría ${esc(categoryLabel(resultsCategoryFilter))}.</div>`
      : '<div class="empty">No hay resultados en esta temporada.</div>';
    return;
  }
  const summaryHtml=resultsCategoryFilter!=='ALL'
    ? `<div class="resultsFilterSummary">${getCategoryBadge(resultsCategoryFilter)}<span>${races.length} ronda${races.length===1?'':'s'} ${usedArchivedFallback?'(archivo histórico)':'en campeonatos activos'}</span></div>`
    : '';
  el.innerHTML=summaryHtml+races.map(r=>raceCard(r)).join('');
}
function formatCategoryFilterLabel(c,showOrgWhenGlobal=true){
  const orgObj=getCategoryOrgObj(c);
  const needsTag=Boolean(showOrgWhenGlobal&&orgObj&&(currentOrgId()==='ALL'||currentRankScope==='global')&&hasDuplicateCategoryAcronymAcrossOrgs(c.acronym));
  return `${esc(c.acronym)}${needsTag?` <span class="catOrgTag">${esc(orgObj.acronym||orgObj.name)}</span>`:''}`;
}
function renderRankTabs(){
  const wrap=document.getElementById('rankTabsWrap');
  if(!wrap)return;
  const legacyIds={GT:'btnRankGT',GTP:'btnRankGTP',LM_GYRO:'btnRankLMGYRO',PRO_AM:'btnRankPROAM'};
  const scopeOrgId=(currentRankScope==='global'||currentOrgId()==='ALL')?'ALL':currentOrgId();
  const orgDriversPool=OrgLib?OrgLib.getOrganizationDrivers(db,scopeOrgId):db.drivers;
  const cats=getOrgCategoryObjects(scopeOrgId,true).filter(c=>!c.archived||currentRankTab===c.id||orgDriversPool.some(d=>isDriverParticipatingInCategory(d.id,c.id)));
  if(currentRankTab!=='general'&&currentRankTab!=='teams'&&!cats.some(c=>c.id===currentRankTab)){
    currentRankTab='general';
  }
  wrap.innerHTML=`<button id="btnRankGeneral" class="rankTabBtn ${currentRankTab==='general'?'active':''}" data-rank-cat="general" onclick="setRankCategory('general')">🏆 GENERAL</button>`+
    cats.map(c=>`<button ${legacyIds[c.id]?`id="${legacyIds[c.id]}"`:''} class="rankTabBtn dynamicRankTab ${c.className?'btn-'+c.className:''} ${currentRankTab===c.id?'active':''}" data-rank-cat="${esc(c.id)}" style="${CategoriesLib.buildCategoryStyleVars(c)}" onclick="setRankCategory('${esc(c.id)}')">${c.icon?c.icon+' ':''}${formatCategoryFilterLabel(c,scopeOrgId==='ALL')}</button>`).join('')+
    `<button id="btnRankTeams" class="rankTabBtn btn-teams ${currentRankTab==='teams'?'active':''}" data-rank-cat="teams" onclick="setRankCategory('teams')">🏁 EQUIPOS</button>`;
}
function renderSeasonCategoryRadiosForOrg(orgId){
  const seasonCatGroup=document.getElementById('seasonCategoryGroup');
  if(!seasonCatGroup)return;
  const targetOrgId=(orgId&&orgId!=='ALL')?orgId:(currentOrgId()==='ALL'?'org_minizrd':currentOrgId());
  const orgObj=OrgLib?OrgLib.getOrganization(db,targetOrgId):null;
  const orgActiveCats=getOrgCategoryObjects(targetOrgId,false);
  const currentChecked=document.querySelector('input[name="seasonCategoryRadio"]:checked')?.value||orgActiveCats[0]?.id||'';
  const legacyLbl={GT:'lblCatGT',GTP:'lblCatGTP',LM_GYRO:'lblCatLMGYRO',PRO_AM:'lblCatPROAM'};
  if(!orgActiveCats.length){
    seasonCatGroup.innerHTML=`<span style="font-size:13px;font-weight:800;color:var(--text)">Categoría de vehículos del campeonato (Obligatoria):</span><div class="catEmptyOrgNotice">⚠️ La organización <b>${esc(orgObj?.name||targetOrgId)}</b> aún no tiene categorías activas. Crea primero al menos una categoría para esta organización en <b>Gestión de Categorías por Organización</b>.</div>`;
    return;
  }
  seasonCatGroup.innerHTML=`<span style="font-size:13px;font-weight:800;color:var(--text)">Categoría de vehículos de ${esc(orgObj?.name||'la organización')} (Obligatoria):</span>`+
    orgActiveCats.map((c,idx)=>{
      const checked=c.id===currentChecked||(idx===0&&!orgActiveCats.some(x=>x.id===currentChecked));
      return `<label class="catRadioLabel dynamicCatRadio ${c.className?'active-'+c.className:''}" ${legacyLbl[c.id]?`id="${legacyLbl[c.id]}"`:''} style="${CategoriesLib.buildCategoryStyleVars(c)}"><input type="radio" name="seasonCategoryRadio" value="${esc(c.id)}" ${checked?'checked':''} onchange="updateCatRadioStyle()"> ${c.icon?c.icon+' ':''}${esc(c.acronym)}</label>`;
    }).join('');
  updateCatRadioStyle();
}
function onSeasonOrgChange(){
  const targetOrgId=document.getElementById('seasonOrgSelect')?.value||(currentOrgId()==='ALL'?'org_minizrd':currentOrgId());
  renderSeasonCategoryRadiosForOrg(targetOrgId);
  const seasonDisc=document.getElementById('seasonDiscipline');
  if(seasonDisc&&OrgLib){
    const orgObj=OrgLib.getOrganization(db,targetOrgId);
    const allDiscs=db.disciplines||OrgLib.DEFAULT_DISCIPLINES;
    const allowedIds=Array.isArray(orgObj?.disciplines)&&orgObj.disciplines.length?new Set(orgObj.disciplines):null;
    const orgDiscs=allowedIds?allDiscs.filter(d=>allowedIds.has(d.id)):allDiscs;
    const list=orgDiscs.length?orgDiscs:allDiscs;
    const defDisc=orgObj?.defaultDiscipline||list[0]?.id||'miniz';
    seasonDisc.innerHTML=list.map(d=>`<option value="${esc(d.id)}" ${d.id===defDisc?'selected':''}>${esc(d.icon||'🏁')} ${esc(d.name)}</option>`).join('');
  }
  if(typeof renderNewSeasonDriversList==='function')renderNewSeasonDriversList(targetOrgId,true);
}
function renderDynamicCategoryControls(a){
  const curOrg=currentOrgId();
  const orgActiveCats=getOrgCategoryObjects(curOrg,false);
  const orgAllCats=getOrgCategoryObjects(curOrg,true);
  const orgDriversPool=OrgLib?OrgLib.getOrganizationDrivers(db,curOrg):db.drivers;
  // 1. Filtro de noticias en Inicio (separado por organización)
  const nf=document.getElementById('newsCategoryFilter');
  if(nf){
    const cats=orgAllCats.filter(c=>!c.archived||newsCategoryFilter===c.id);
    if(newsCategoryFilter!=='ALL'&&!cats.some(c=>c.id===newsCategoryFilter))newsCategoryFilter='ALL';
    nf.innerHTML=`<button class="${newsCategoryFilter==='ALL'?'active':''}" data-news-category="ALL" onclick="setNewsCategoryFilter('ALL')">Todas</button>`+
      cats.map(c=>`<button class="dynamicCatFilter ${newsCategoryFilter===c.id?'active':''}" data-news-category="${esc(c.id)}" style="${CategoriesLib.buildCategoryStyleVars(c)}" onclick="setNewsCategoryFilter('${esc(c.id)}')">${formatCategoryFilterLabel(c,curOrg==='ALL')}</button>`).join('');
  }
  // 2. Filtro en Temporadas (separado por organización)
  const sf=document.getElementById('seasonsCategoryFilter');
  if(sf){
    const visibleSeasons=getVisibleSeasons();
    const archivedCount=getArchivedSeasons().length;
    const usedSeasonCats=new Set(visibleSeasons.map(s=>normalizeCategory(s.category||'GT')));
    const cats=orgAllCats.filter(c=>!c.archived||usedSeasonCats.has(c.id)||seasonsCategoryFilter===c.id);
    if(seasonsCategoryFilter!=='ALL'&&seasonsCategoryFilter!=='ARCHIVED'&&!cats.some(c=>c.id===seasonsCategoryFilter))seasonsCategoryFilter='ALL';
    sf.innerHTML=`<button class="${seasonsCategoryFilter==='ALL'?'active':''}" data-season-filter="ALL" onclick="setSeasonsCategoryFilter('ALL')">Todas</button>`+
      cats.map(c=>`<button class="dynamicCatFilter ${seasonsCategoryFilter===c.id?'active':''}" data-season-filter="${esc(c.id)}" style="${CategoriesLib.buildCategoryStyleVars(c)}" onclick="setSeasonsCategoryFilter('${esc(c.id)}')">${formatCategoryFilterLabel(c,curOrg==='ALL')}</button>`).join('')+
      `<button class="seasonArchivedTabBtn ${seasonsCategoryFilter==='ARCHIVED'?'active':''}" data-season-filter="ARCHIVED" onclick="setSeasonsCategoryFilter('ARCHIVED')">📦 ARCHIVADOS${archivedCount?` <span class="seasonArchivedTabCount">${archivedCount}</span>`:''}</button>`;
  }
  // 3. Filtro en Pilotos (separado por organización)
  const df=document.getElementById('driverCategoryFilter');
  if(df){
    const cats=orgAllCats.filter(c=>!c.archived||driverCategoryFilter===c.id||orgDriversPool.some(d=>isDriverParticipatingInCategory(d.id,c.id)));
    if(driverCategoryFilter!=='ALL'&&!cats.some(c=>c.id===driverCategoryFilter))driverCategoryFilter='ALL';
    df.innerHTML=`<button class="${driverCategoryFilter==='ALL'?'active':''}" data-driver-category="ALL" onclick="setDriverCategoryFilter('ALL')">ALL</button>`+
      cats.map(c=>`<button class="dynamicCatFilter ${driverCategoryFilter===c.id?'active':''}" data-driver-category="${esc(c.id)}" style="${CategoriesLib.buildCategoryStyleVars(c)}" onclick="setDriverCategoryFilter('${esc(c.id)}')">${formatCategoryFilterLabel(c,curOrg==='ALL')}</button>`).join('');
  }
  // 4. Filtro en Equipos (separado por organización)
  const tf=document.getElementById('teamsCategoryFilter');
  if(tf){
    const cats=orgAllCats.filter(c=>!c.archived||teamsCategoryFilter===c.id);
    if(teamsCategoryFilter!=='ALL'&&!cats.some(c=>c.id===teamsCategoryFilter))teamsCategoryFilter='ALL';
    tf.innerHTML=`<button class="${teamsCategoryFilter==='ALL'?'active':''}" onclick="setTeamsCategoryFilter('ALL')">Todos</button>`+
      cats.map(c=>`<button class="dynamicCatFilter ${teamsCategoryFilter===c.id?'active':''}" style="${CategoriesLib.buildCategoryStyleVars(c)}" onclick="setTeamsCategoryFilter('${esc(c.id)}')">${formatCategoryFilterLabel(c,curOrg==='ALL')}</button>`).join('');
  }
  // 5. Filtro en Resultados por abreviación de categoría (separado por organización)
  const rf=document.getElementById('resultsCategoryFilter');
  if(rf){
    const cats=orgAllCats.filter(c=>!c.archived||resultsCategoryFilter===c.id);
    if(resultsCategoryFilter!=='ALL'&&!cats.some(c=>c.id===resultsCategoryFilter))resultsCategoryFilter='ALL';
    rf.innerHTML=`<button class="${resultsCategoryFilter==='ALL'?'active':''}" data-results-category="ALL" onclick="setResultsCategoryFilter('ALL')">Todas</button>`+
      cats.map(c=>`<button class="dynamicCatFilter ${resultsCategoryFilter===c.id?'active':''}" data-results-category="${esc(c.id)}" style="${CategoriesLib.buildCategoryStyleVars(c)}" onclick="setResultsCategoryFilter('${esc(c.id)}')">${formatCategoryFilterLabel(c,curOrg==='ALL')}</button>`).join('');
  }
  // 5. Tabs de Hall of Fame + teaser descripción
  renderRankTabs();
  const teaserDesc=document.getElementById('compTeaserDesc');
  if(teaserDesc){
    if(orgActiveCats.length){
      teaserDesc.textContent=`Descubre el ranking automático de dificultad competitiva entre ${orgActiveCats.map(c=>c.acronym).join(', ')} según calidad, cantidad y profundidad de pilotos.`;
    }else{
      teaserDesc.textContent='Crea categorías para esta organización y descubre el ranking automático de dificultad competitiva entre ellas.';
    }
  }
  const tracksIntro=document.getElementById('tracksIntro');
  if(tracksIntro){
    if(orgActiveCats.length){
      tracksIntro.textContent=`Perfiles, historial de ganadores y récords de pista ${orgActiveCats.map(c=>c.acronym).join(', ')}.`;
    }else{
      tracksIntro.textContent='Perfiles, historial de ganadores y récords de pista oficiales por categoría de esta organización.';
    }
  }
  // 6. Controles en Admin: Organización del campeonato → solo categorías de esa organización
  const seasonOrgSel=document.getElementById('seasonOrgSelect');
  const orgsList=(Array.isArray(db.organizations)&&db.organizations.length?db.organizations:[OrgLib?.DEFAULT_MINIZRD_ORG].filter(Boolean)).filter(o=>!o.archived);
  let targetSeasonOrgId=curOrg==='ALL'?(orgsList[0]?.id||'org_minizrd'):curOrg;
  if(seasonOrgSel){
    const prevOrgVal=seasonOrgSel.value;
    if(prevOrgVal&&orgsList.some(o=>o.id===prevOrgVal)&&curOrg==='ALL'){
      targetSeasonOrgId=prevOrgVal;
    }else if(prevOrgVal&&orgsList.some(o=>o.id===prevOrgVal)&&seasonOrgSel.dataset.lastGlobalOrg===curOrg){
      targetSeasonOrgId=prevOrgVal;
    }
    seasonOrgSel.innerHTML=orgsList.map(o=>`<option value="${esc(o.id)}" ${o.id===targetSeasonOrgId?'selected':''}>🏢 ${esc(o.name)} (${esc(o.acronym)})</option>`).join('');
    seasonOrgSel.value=targetSeasonOrgId;
    seasonOrgSel.dataset.lastGlobalOrg=curOrg;
  }
  renderSeasonCategoryRadiosForOrg(targetSeasonOrgId);

  renderNewDriverOrgSelector(curOrg);
  const newsChecks=document.getElementById('newNewsCategoriesCheckboxes');
  if(newsChecks){
    const prevChecked=new Set([...newsChecks.querySelectorAll('input:checked')].map(i=>i.value));
    newsChecks.innerHTML=orgActiveCats.length
      ? orgActiveCats.map((c,idx)=>`<label class="newsCatCheckItem" style="${CategoriesLib.buildCategoryStyleVars(c)}"><input type="checkbox" name="newNewsCategoryCheck" value="${esc(c.id)}" ${(prevChecked.size?prevChecked.has(c.id):idx===0)?'checked':''}> ${getCategoryBadge(c.id,{showOrg:curOrg==='ALL'})}</label>`).join('')
      : '<span class="muted small">Crea primero una categoría para esta organización.</span>';
  }
  syncAdminDriverFilterOptions(curOrg);
}
function getActiveCategoryObjects(){return getAllCategoryObjects(false)}

let openAdminDriverMenuId=null;
if(typeof document!=='undefined'){
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape')return;
    if(champSwitcherOpen)toggleChampionshipSwitcher(false);
    if(openAdminDriverMenuId)closeAdminDriverCardMenu();
  });
  document.addEventListener('click',e=>{
    if(champSwitcherOpen){
      const panel=document.getElementById('champSwitcherPanel');
      const btn=document.getElementById('btnSwitchChampionship');
      if(panel&&!panel.contains(e.target)&&btn&&!btn.contains(e.target))toggleChampionshipSwitcher(false);
    }
    if(openAdminDriverMenuId){
      const menuEl=document.getElementById('adminDriverActionMenu');
      const inMenu=menuEl&&menuEl.contains(e.target);
      const inCard=typeof e.target?.closest==='function'&&e.target.closest('.adminDriverCard');
      if(!inMenu&&!inCard)closeAdminDriverCardMenu();
    }
  });
}
if(typeof window!=='undefined'){
  window.addEventListener('resize',()=>{if(openAdminDriverMenuId)closeAdminDriverCardMenu()});
}

function avatar(d,cls='avatar'){return d?.photo?`<img class="${cls}" src="${esc(d.photo)}" decoding="async" loading="lazy" onerror="this.outerHTML='<div class=&quot;${cls} avatarFallback&quot;>${esc(initials(d.name))}</div>'">`:`<div class="${cls} avatarFallback">${esc(initials(d?.name))}</div>`}
function renderNav(){document.getElementById('nav').innerHTML=navItems.filter(x=>isAdmin||x[0]!=='admin').map(x=>`<button data-id="${x[0]}" onclick="show('${x[0]}')">${x[1]}</button>`).join('') + (isAdmin ? `<button onclick="doLogout()">Cerrar sesión</button>` : `<button onclick="loginForm()">🔒</button>`);}
function renderTopOrgBar(){
  const sel=document.getElementById('publicOrg');
  const orgs=Array.isArray(db.organizations)&&db.organizations.length?db.organizations:[OrgLib?.DEFAULT_MINIZRD_ORG].filter(Boolean);
  const curId=currentOrgId();
  if(sel){
    const visibleOrgs=orgs.filter(o=>!o.archived||o.id===curId);
    sel.innerHTML=
      `<option value="ALL" ${curId==='ALL'?'selected':''}>🌐 RACECORE GLOBAL</option>`+
      visibleOrgs.map(o=>`<option value="${esc(o.id)}" ${o.id===curId?'selected':''}>${esc(o.name)}${o.country?' · '+esc(o.country):''}</option>`).join('');
    sel.value=curId;
  }
  const badge=document.getElementById('orgActiveBadge');
  if(badge){
    const org=activeOrganization();
    if(curId==='ALL'||!org){
      badge.innerHTML=`<span class="orgBadgeChip all"><img src="racecore-logo.png" class="orgBadgeLogo" alt="RACECORE GLOBAL"><b>RACECORE GLOBAL</b><span class="orgBadgeMeta">${orgs.length} org.</span></span>`;
    }else{
      const logoImg=org.logo?`<img src="${esc(org.logo)}" class="orgBadgeLogo" alt="${esc(org.name)}" onerror="this.style.display='none'">`:'';
      const discText=(org.disciplines||['miniz']).map(did=>getDisciplineInfo(did).acronym).join(' · ');
      badge.innerHTML=`<span class="orgBadgeChip">${logoImg}<b>${esc(org.name)}</b><span class="orgBadgeMeta">${esc(discText)}</span></span>`;
    }
  }
  const footerOrg=document.getElementById('footerActiveOrg');
  if(footerOrg){
    const org=activeOrganization();
    footerOrg.innerHTML=org
      ? `${org.logo?`<img src="${esc(org.logo)}" class="footerOrgLogo" alt="${esc(org.name)}" onerror="this.style.display='none'">`:''}<span>Organización activa: <b>${esc(org.name)}</b>${org.country?' · '+esc(org.country):''}</span>`
      : `<span>Vista general <b>RACECORE GLOBAL</b> · <b>${orgs.length} organizaciones</b></span>`;
  }
}

function renderHomeActiveChamps(){
  const sec=document.getElementById('homeActiveChampsSection');
  const grid=document.getElementById('homeActiveChampsGrid');
  if(!sec||!grid)return;
  const curOrg=currentOrgId();
  const isGlobal=curOrg===(OrgLib?OrgLib.ALL_ORGS_ID:'ALL');
  const visibleSeasons=getVisibleSeasons();
  const eyebrowEl=document.getElementById('homeActiveChampsEyebrow');
  const titleEl=document.getElementById('homeActiveChampsTitle');
  const subEl=document.getElementById('homeActiveChampsSubtitle');
  const curOrgObj=(!isGlobal&&OrgLib)?OrgLib.getOrganization(db,curOrg):null;
  if(eyebrowEl)eyebrowEl.textContent=isGlobal?'RACECORE GLOBAL · Todas las organizaciones':`${curOrgObj?.name||'Organización'} · Campeonatos`;
  if(titleEl)titleEl.textContent=isGlobal?'Campeonatos activos en RACECORE GLOBAL':`Campeonatos activos · ${curOrgObj?.name||''}`;
  if(subEl)subEl.textContent=isGlobal
    ? `Mostrando ${visibleSeasons.length} campeonato${visibleSeasons.length===1?'':'s'} activo${visibleSeasons.length===1?'':'s'} de todas las organizaciones sin mezclar clasificaciones ni resultados.`
    : `${visibleSeasons.length} campeonato${visibleSeasons.length===1?'':'s'} activo${visibleSeasons.length===1?'':'s'} administrado${visibleSeasons.length===1?'':'s'} por ${curOrgObj?.name||'esta organización'}.`;
  sec.classList.remove('hidden');
  if(!visibleSeasons.length){
    const archivedCount=getArchivedSeasons().length;
    grid.innerHTML=`<div class="empty" style="grid-column:1/-1">${archivedCount?`No hay campeonatos activos en ${isGlobal?'RACECORE GLOBAL':esc(curOrgObj?.name||'esta organización')}. Hay ${archivedCount} campeonato${archivedCount===1?'':'s'} archivado${archivedCount===1?'':'s'} en la pestaña <a href="#" onclick="event.preventDefault();seasonsCategoryFilter='ARCHIVED';show('temporadas')">Temporadas › Archivados</a>.`:'Todavía no hay campeonatos activos registrados en esta vista.'}</div>`;
    return;
  }
  grid.innerHTML=visibleSeasons.map(s=>{
    const done=db.races.filter(r=>r.seasonId===s.id).length;
    const complete=isSeasonComplete(s.id);
    const leader=standings(s.id)[0];
    const isSel=s.id===db.activeSeason;
    return `<article class="homeActiveChampCard ${isSel?'is-selected':''}" data-season-id="${esc(s.id)}" onclick="setSeason('${esc(s.id)}');show('campeonato')">
      <div>
        <div class="homeActiveChampTop">
          ${getSeasonOrgBadgeHtml(s,{compact:true})}
          <span class="champSwitcherStatus ${complete?'finished':'active'}">${complete?'🏁 Finalizado':'🟢 Activo'}</span>
        </div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:8px">${getSeasonCategoryBadgesHtml(s)}</div>
        <h3 class="homeActiveChampTitle" style="margin-top:6px">${esc(s.name)}</h3>
      </div>
      <div>
        <div class="homeActiveChampMeta">
          <span>📅 ${esc(s.year||'Sin año')}</span>
          <span>· 🏁 ${done}/${s.rounds||'?'} rondas</span>
          <span>· 👥 ${(s.driverIds||[]).length} pilotos</span>
        </div>
        ${leader?`<div class="small" style="margin-top:6px;font-weight:800;color:var(--gold)">🏆 ${complete?'Campeón':'Líder'}: ${esc(leader.name)} (${leader._s.points} pts)</div>`:''}
      </div>
    </article>`;
  }).join('');
}

function render(){
  renderNav();
  renderTopOrgBar();
  let a=active();
  renderDynamicCategoryControls(a);
  const curOrg=currentOrgId();
  let rSeasonEl=document.getElementById('raceSeason');
  if(rSeasonEl){
    const raceSeasonPool=getVisibleSeasons();
    if(raceSeasonPool.length){
      rSeasonEl.innerHTML=raceSeasonPool.map(x=>`<option value="${x.id}" ${x.id===db.activeSeason?'selected':''}>${curOrg==='ALL'&&OrgLib?`[${esc(OrgLib.getOrganization(db,x.organizationId||'org_minizrd')?.acronym||'ORG')}] `:''}${esc(x.name)}${x.year?' · '+esc(x.year):''} [${esc(getSeasonCategoryLabelText(x))}]</option>`).join('');
    }else{
      rSeasonEl.innerHTML='<option value="" selected disabled>Sin campeonatos activos</option>';
    }
    rSeasonEl.onchange=syncRaceSeasonDrivers;
  }
  let rTrackEl=document.getElementById('raceTrack');
  const orgTracks=OrgLib?OrgLib.getOrganizationTracks(db,curOrg):(db.tracks||[]);
  if(rTrackEl)rTrackEl.innerHTML='<option value="">Seleccionar pista obligatoria</option>'+orgTracks.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('');
  let pubSeasonEl=document.getElementById('publicSeason');
  if(pubSeasonEl){
    const visibleSeasons=getVisibleSeasons();
    if(visibleSeasons.length){
      const activeIsArchived=Boolean(a&&a.archived);
      pubSeasonEl.innerHTML=(activeIsArchived?`<option value="" selected disabled hidden>📦 Viendo archivado: ${esc(a.name)}</option>`:'')+
        visibleSeasons.map(x=>`<option value="${x.id}" ${!activeIsArchived&&x.id===db.activeSeason?'selected':''}>${curOrg==='ALL'&&OrgLib?`[${esc(OrgLib.getOrganization(db,x.organizationId||'org_minizrd')?.acronym||'ORG')}] `:''}${esc(x.name)}${x.year?' · '+esc(x.year):''} [${esc(getSeasonCategoryLabelText(x))}]</option>`).join('');
    }else{
      pubSeasonEl.innerHTML='<option value="" selected disabled>Sin temporadas activas</option>';
    }
  }

  if(a){
    const seasonRacesCount=db.races.filter(r=>r.seasonId===a.id).length;
    const discBadge=a.disciplineId?` · ${getDisciplineBadge(a.disciplineId)}`:'';
    const formatBadge=a.raceFormat==='endurance'?' · <span class="pill" style="font-size:10px">⏱️ RESISTENCIA</span>':'';
    const dropBadge=Number(a.dropWorstRounds)>0?` · <span class="pill" style="font-size:10px">📉 Descarta ${Number(a.dropWorstRounds)}</span>`:'';
    document.getElementById('seasonHint').innerHTML=`${getSeasonOrgBadgeHtml(a,{compact:true})} · ${esc(a.year||'')} · ${seasonRacesCount}/${a.rounds||'?'} rondas · ${getSeasonCategoryBadgesHtml(a)}${discBadge}${formatBadge}${dropBadge}${isSeasonComplete(a.id)?' · CAMPEONATO TERMINADO':''}${a.archived?' · <span class="seasonArchivedInlineBadge">📦 ARCHIVADO</span>':''}`;
    if(isSectionVisible('inicio')){
      renderHomeActiveChamps();
      document.getElementById('homeSeason').innerHTML=`${getSeasonOrgBadgeHtml(a,{compact:true})} ${esc(a.name)} ${getSeasonCategoryBadgesHtml(a)}`;
      document.getElementById('homeDesc').textContent=a.desc||'Campeonato oficial RACECORE.';
      let st=standings(a.id),leader=st[0],hr=historicalRanking('general')[0];
      let tst=teamStandings(a.id),tLeader=tst[0];
      let statsCards=[];
      if(a.champType!=='teams'){statsCards.push(['Líder Pilotos',leader?.name||'—']);statsCards.push(['Puntos líder',leader?leader._s.points:'—']);}
      if(tLeader){statsCards.push(['Líder Equipos',tLeader.name]);statsCards.push(['Puntos equipo',tLeader._s.points]);}
      statsCards.push(['Carreras',seasonRacesCount]);
      statsCards.push(['Pilotos',(a.driverIds||[]).length]);
      statsCards.push(['Equipos',getSeasonTeams(a.id).length]);
      statsCards.push(['Hall of Fame #1',hr?.name||'—']);
      document.getElementById('homeStats').innerHTML=statsCards.map(x=>`<div class="card statCard"><div class="statLabel">${x[0]}</div><div class="statValue">${esc(x[1])}</div></div>`).join('');
      let seasonRaces=db.races.filter(r=>r.seasonId===a.id).slice().sort((x,y)=>y.date.localeCompare(x.date));
      let nr=seasonRaces[0];
      document.getElementById('last').innerHTML=nr?renderLatestEventPodium(nr,seasonRaces):'<div class="empty">Todavía no hay carreras publicadas.</div>';
      renderHomeStandings();
    }
    if(isSectionVisible('campeonato')){
      document.getElementById('champName').innerHTML=`${getSeasonOrgBadgeHtml(a)} ${esc(a.name)} ${getSeasonCategoryBadgesHtml(a)}`;
      renderChampionBannerInChamp(a);
      if(champSwitcherOpen)renderChampionshipSwitcher(a);
      renderStandings();
      renderChampRounds(a.id);
    }
    if(isSectionVisible('resultados')){
      renderResultsOfficial(a);
    }
    if(isSectionVisible('temporadas')){
      renderSeasonsPublicSection();
    }
  }else{
    document.getElementById('seasonHint').textContent=curOrg==='ALL'
      ? 'RACECORE GLOBAL · Selecciona o crea un campeonato.'
      : `${activeOrganization()?.name||'Organización'} · Sin campeonatos activos.`;
    if(isSectionVisible('inicio')){
      const orgDriversCount=(OrgLib?OrgLib.getOrganizationDrivers(db,curOrg):db.drivers).length;
      const orgTracksCount=orgTracks.length;
      document.getElementById('homeSeason').textContent='Sin campeonatos activos';
      document.getElementById('homeDesc').textContent='Consulta los campeonatos activos disponibles o explora los torneos archivados en Temporadas.';
      document.getElementById('homeStats').innerHTML=[['Campeonatos activos',0],['Pilotos',orgDriversCount],['Carreras',(OrgLib?OrgLib.getOrganizationRaces(db,curOrg):db.races).length],['Pistas',orgTracksCount]].map(x=>`<div class="card statCard"><div class="statLabel">${x[0]}</div><div class="statValue">${esc(x[1])}</div></div>`).join('');
      renderHomeActiveChamps();
      renderHomeStandings();
      document.getElementById('last').innerHTML='<div class="empty">No hay carreras en campeonatos activos para esta selección.</div>';
    }
    if(isSectionVisible('campeonato')){
      document.getElementById('champName').textContent='No hay campeonato seleccionado';
      renderChampionBannerInChamp(null);
      document.getElementById('standings').innerHTML='<div class="empty">Crea un campeonato para ver la clasificación o selecciona uno archivado en Temporadas.</div>';
      document.getElementById('champRounds').innerHTML='<div class="empty">No hay rondas todavía.</div>';
    }
    if(isSectionVisible('resultados'))renderResultsOfficial(null);
    if(isSectionVisible('temporadas'))renderSeasonsPublicSection();
  }

  if(isSectionVisible('pistas')){
    const allCats=getAllCategoryObjects(true);
    document.getElementById('tracksPublic').innerHTML=orgTracks.map(t=>{
      let st=getTrackStats(t.id);
      const trackOrgId=t.organizationId||CategoriesLib.DEFAULT_ORG_ID;
      const trackCats=allCats.filter(c=>CategoriesLib.normalizeOrganizationId(c.organizationId)===trackOrgId||CategoriesLib.getTrackRecord(t,c.id)?.time);
      let recBadges=trackCats.map(c=>{
        const rec=CategoriesLib.getTrackRecord(t,c.id);
        if(!rec?.time)return '';
        return `<span class="catBadge ${esc(c.className||'')} dynamicCatBadge" style="${CategoriesLib.buildCategoryStyleVars(c)}">${esc(c.acronym)}: ${esc(rec.time)}</span>`;
      }).filter(Boolean).join('');
      return `<div class="card trackPublicCard" data-track-id="${esc(t.id)}" onclick="showTrackProfile('${t.id}')" style="cursor:pointer;transition:.18s ease" title="Haz clic para ver el perfil completo de ${esc(t.name)}">${t.image?`<img src="${esc(t.image)}" class="trackCardPhoto" onerror="this.style.display='none'">`:`<div class="trackCardPhotoFallback">🏁</div>`}<div style="display:flex;justify-content:space-between;align-items:start;gap:8px"><h2 style="margin:0 0 4px">${esc(t.name)}</h2><span class="pill" style="font-size:11px">🏁 ${st.racesCount} carrera${st.racesCount===1?'':'s'}</span></div><p class="muted" style="margin:2px 0 8px">${esc(t.country||'')}${t.length?' · '+esc(t.length):''}${t.disciplineId?' · '+getDisciplineBadge(t.disciplineId):''}</p><div class="small" style="margin-top:6px;color:var(--text)"><b>🏆 Más victorias:</b> <span class="muted">${esc(st.topWinnersText)}</span></div><div class="raceMeta" style="margin-top:8px">${recBadges}</div><div style="margin-top:10px;text-align:right"><span class="btn secondary" style="padding:5px 12px;font-size:12px">Ver perfil ›</span></div></div>`;
    }).join('')||'<div class="empty">No hay pistas registradas en esta organización.</div>';
  }

  renderDrivers();
  renderTeams();
  renderRanking();
  renderAdmin(a);
  if(typeof window.triggerAnalysisUpdate==='function')window.triggerAnalysisUpdate();
}
function renderChampRounds(seasonId){
  let s=db.seasons.find(x=>x.id===seasonId);
  let isMulti=isMulticlassSeason(s);
  let chronological=db.races.filter(r=>r.seasonId===seasonId).slice().sort((x,y)=>x.date.localeCompare(y.date)||String(x.id).localeCompare(String(y.id)));
  let races=chronological.slice().reverse();
  let el=document.getElementById('champRounds');
  if(!el)return;
  el.innerHTML=races.length?races.map(r=>{
    let round=chronological.findIndex(x=>x.id===r.id)+1,res=normalizeRaceResults(r);
    let winner=res.find(x=>Number(x.position)===1);
    let classWinnersHtml='';
    if(isMulti){
      classWinnersHtml=getSeasonClassObjects(s).map(co=>{
        const cw=res.find(x=>x.classId===co.id&&!x.dnf&&Number(x.classPosition)===1);
        if(!cw)return '';
        return `<span class="multiclassMiniAwardChip" style="${CategoriesLib.buildCategoryStyleVars(co)}">${esc(co.acronym)}: ${esc(driver(cw.driverId)?.name||'—')} (${cw.classPoints} pts)</span>`;
      }).filter(Boolean).join('');
    }
    return `<div class="card" style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap"><div><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="eyebrow">Ronda ${round}</span>${s?getSeasonOrgBadgeHtml(s,{compact:true}):''}${isMulti?getSeasonCategoryBadgesHtml(s):getCategoryBadge(r.category||getSeasonCategory(r.seasonId))}</div><h3 style="margin:4px 0">${esc(r.name)}</h3><div class="muted small">${fmt(r.date)} · ${res.length} participantes</div></div><button class="btn secondary" onclick="showRaceResult('${r.id}')">Ver resultado</button></div><div class="toolbar"><span class="pill">${isMulti?'🏆 General:':'Ganador:'} ${esc(driver(winner?.driverId)?.name||'—')}</span><span class="pill">${winner?.points||0} pts</span>${classWinnersHtml}</div></div>`;
  }).join(''):'<div class="empty">Todavía no hay rondas registradas.</div>';
}
function showRaceResult(id){let r=db.races.find(x=>x.id===id);if(r)openModal(`<button class="close" onclick="closeModal()">×</button>${raceCard(r,false,true)}`,'raceResultModal')}

const laurelLeft = `<svg class="podiumLaurelBranch" viewBox="0 0 24 40" fill="currentColor"><path d="M12 36 C10 30 5 22 5 14 C5 8 9 3 12 1 C10 4 9 9 9 14 C9 22 13 29 14 34 Z"/><path d="M8 30 C5 29 2 26 3 23 C4 23 8 26 9 29 Z"/><path d="M6 23 C3 22 1 18 2 15 C4 15 6 19 7 22 Z"/><path d="M5 16 C3 14 2 10 4 8 C5 9 6 12 6 15 Z"/><path d="M7 10 C6 7 7 4 9 3 C9 5 9 8 8 10 Z"/></svg>`;
const laurelRight = `<svg class="podiumLaurelBranch" style="transform:scaleX(-1)" viewBox="0 0 24 40" fill="currentColor"><path d="M12 36 C10 30 5 22 5 14 C5 8 9 3 12 1 C10 4 9 9 9 14 C9 22 13 29 14 34 Z"/><path d="M8 30 C5 29 2 26 3 23 C4 23 8 26 9 29 Z"/><path d="M6 23 C3 22 1 18 2 15 C4 15 6 19 7 22 Z"/><path d="M5 16 C3 14 2 10 4 8 C5 9 6 12 6 15 Z"/><path d="M7 10 C6 7 7 4 9 3 C9 5 9 8 8 10 Z"/></svg>`;

const raceCardViewTabs={};
function setRaceCardViewTab(raceId,classId,context='results'){
  raceCardViewTabs[raceId]=classId==='GENERAL'?'GENERAL':String(classId||'GENERAL');
  if(context==='modal'){
    showRaceResult(raceId);
    return;
  }
  if(context==='latest'){
    let a=active();
    if(a){
      let seasonRaces=db.races.filter(r=>r.seasonId===a.id).slice().sort((x,y)=>y.date.localeCompare(x.date));
      let nr=seasonRaces[0];
      let el=document.getElementById('last');
      if(el&&nr)el.innerHTML=renderLatestEventPodium(nr,seasonRaces);
    }
    return;
  }
  if(context==='admin'){
    renderAdminRaces();
    return;
  }
  if(isSectionVisible('resultados')){
    renderResultsOfficial(active());
  }
}

function renderRaceMulticlassTabs(r,season,activeTab,context){
  if(!isMulticlassSeason(season))return '';
  const classes=getSeasonClassObjects(season);
  return `<div class="multiclassTabsBar raceMulticlassTabs" role="tablist">
    <button type="button" class="mcTabBtn ${activeTab==='GENERAL'?'active':''}" onclick="setRaceCardViewTab('${esc(r.id)}','GENERAL','${esc(context)}')">General</button>
    ${classes.map(co=>`<button type="button" class="mcTabBtn mcTabClass ${activeTab===co.id?'active':''}" style="${CategoriesLib.buildCategoryStyleVars(co)}" onclick="setRaceCardViewTab('${esc(r.id)}','${esc(co.id)}','${esc(context)}')"><span class="mcTabDot"></span>${esc(co.acronym)}</button>`).join('')}
  </div>`;
}

function renderMulticlassRaceTable(r,res,viewTab){
  const isGeneral=viewTab==='GENERAL';
  const s=db.seasons.find(x=>x.id===r.seasonId);
  const rows=res.map(x=>{
    let d=driver(x.driverId);
    if(!d)return '';
    let isPole=Boolean(x.pole);
    let isClassPole=Boolean(x.classPole);
    let isDnf=Boolean(x.dnf);
    let pen=Math.max(0,Number(x.penaltyPoints||0)||0);
    let tName=teamName(x.teamId)||(r.seasonId?getTeamForDriverInSeason(d.id,r.seasonId)?.name:'')||d.team||'';
    if(isNoTeamName(tName))tName='';
    let co=getSeasonClassObject(s,x.classId);
    let extraParts=[];
    if(isDnf)extraParts.push('<span class="badgeDnf">DNF</span>');
    if(pen>0)extraParts.push(`<span class="badgePenalty">-${pen} pts pen.</span>`);
    if(isPole)extraParts.push('<span class="badgePoleGreen">🟢 POLE GRAL</span>');
    if(isClassPole&&(!isPole||!isGeneral))extraParts.push(`<span class="badgePoleClass" style="${CategoriesLib.buildCategoryStyleVars(co)}">🏁 POLE ${esc(co.acronym)}</span>`);
    if(x.time)extraParts.push(`<span class="resultTime">⏱ ${esc(x.time)}</span>`);
    if(x.laps)extraParts.push(`<span class="resultLaps">${esc(x.laps)} vueltas</span>`);
    if(isGeneral){
      return `<tr class="${isDnf?'raceRowDnf':''}">
        <td class="podiumTablePos">${isDnf?'DNF':x.position}</td>
        <td>
          <div class="driverMini" onclick="profile('${d.id}')" style="cursor:pointer" title="Ver perfil de ${esc(d.name)}">
            ${avatar(d)}
            <div>
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap"><b>${esc(d.name)}</b>${driverNumberBadge(d)}</div>
              ${tName?`<span class="rankTop">${esc(tName)}</span>`:''}
            </div>
          </div>
        </td>
        <td>${getSeasonClassBadge(s,co.id)}</td>
        <td class="podiumTableClassPos"><span class="classPosPill" style="${CategoriesLib.buildCategoryStyleVars(co)}">${isDnf?'DNF':`${x.classPosition}.º ${esc(co.acronym)}`}</span></td>
        <td class="podiumTablePoints"><b>${x.points}</b></td>
        <td class="podiumTableClassPts"><b style="color:${esc(co.color)}">${x.classPoints}</b></td>
        <td class="podiumTableExtra">${extraParts.join(' ')||'<span class="muted">—</span>'}</td>
      </tr>`;
    }
    return `<tr class="${isDnf?'raceRowDnf':''}">
      <td class="podiumTablePos">${isDnf?'DNF':x.classPosition}</td>
      <td>
        <div class="driverMini" onclick="profile('${d.id}')" style="cursor:pointer" title="Ver perfil de ${esc(d.name)}">
          ${avatar(d)}
          <div>
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap"><b>${esc(d.name)}</b>${driverNumberBadge(d)}</div>
            ${tName?`<span class="rankTop">${esc(tName)}</span>`:''}
          </div>
        </div>
      </td>
      <td>${getSeasonClassBadge(s,co.id)}</td>
      <td class="podiumTableClassPos"><span class="pill">${isDnf?'DNF':`P${x.position} Gral.`}</span></td>
      <td class="podiumTablePoints"><b style="color:${esc(co.color)}">${x.classPoints}</b></td>
      <td class="podiumTableClassPts"><b>${x.points}</b></td>
      <td class="podiumTableExtra">${extraParts.join(' ')||'<span class="muted">—</span>'}</td>
    </tr>`;
  }).join('');

  if(!rows)return '<div class="empty">No hay pilotos clasificados en esta clase para esta carrera.</div>';
  return `<div class="podiumTableWrap" style="margin-top:14px">
    <table class="podiumTable multiclassRaceTable">
      <thead>
        <tr>
          <th style="width:54px">${isGeneral?'POS.':'CLASE'}</th>
          <th>PILOTO</th>
          <th>NIVEL</th>
          <th style="width:110px">${isGeneral?'POS. CLASE':'POS. GRAL.'}</th>
          <th style="width:76px">${isGeneral?'PTS. GRAL.':'PTS. CLASE'}</th>
          <th style="width:76px">${isGeneral?'PTS. CLASE':'PTS. GRAL.'}</th>
          <th style="width:140px;text-align:center">EXTRA</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

function renderPodiumSlot(posNum, pData, dData, slotClass, pedestalClass, hasCrown, seasonId, podiumOpts={}) {
  if (!pData || !dData) {
    return `<div class="podiumSlot ${slotClass}">
      <div class="podiumPedestal ${pedestalClass}">
        <div class="podiumLaurelWrap">
          ${laurelLeft}
          <span class="podiumBigNum">${posNum}</span>
          ${laurelRight}
        </div>
      </div>
    </div>`;
  }
  const classMode = Boolean(podiumOpts?.classMode);
  const showClassInfo = Boolean(podiumOpts?.isMulticlass);
  let isPole = classMode ? Boolean(pData.classPole !== undefined ? pData.classPole : pData.pole) : Boolean(pData.pole);
  let displayPts = classMode ? (pData.classPoints !== undefined ? pData.classPoints : pData.points) : pData.points;
  let rankBadgeClass = posNum === 1 ? 'b1' : (posNum === 2 ? 'b2' : 'b3');
  let cardClass = posNum === 1 ? 'p1' : (posNum === 2 ? 'p2' : 'p3');

  let teamNameStr = '';
  if (pData.teamId) teamNameStr = teamName(pData.teamId);
  if (!teamNameStr && seasonId) teamNameStr = getTeamForDriverInSeason(dData.id, seasonId)?.name || '';
  if (!teamNameStr && dData.team) teamNameStr = dData.team;
  if (isNoTeamName(teamNameStr)) teamNameStr = '';

  const sObj = seasonId ? db.seasons.find(x => x.id === seasonId) : null;
  const co = showClassInfo && sObj ? getSeasonClassObject(sObj, pData.classId) : null;
  const dualMeta = showClassInfo && co
    ? (classMode
        ? `<div class="podiumDualMeta">P${pData.position} General · ${pData.points} pts gral.</div>`
        : `<div class="podiumDualMeta">${getSeasonClassBadge(sObj, co.id)} <span>${pData.classPosition}.º ${esc(co.acronym)} (${pData.classPoints} pts)</span></div>`)
    : '';

  return `<div class="podiumSlot ${slotClass}">
    <div class="podiumCard ${cardClass}" onclick="profile('${dData.id}')" title="Ver perfil de ${esc(dData.name)}">
      ${hasCrown ? '<div class="podiumCrown">👑</div>' : ''}
      ${isPole ? `<div class="podiumCardPoleBadge"><span class="badgePole">🏁 ${classMode?'POLE CLASE':'POLE'}</span></div>` : ''}
      <div class="podiumRankBadge ${rankBadgeClass}">${posNum}</div>
      <div class="podiumAvatarWrap">${avatar(dData, 'avatar')}</div>
      <div class="podiumDriverName">${esc(dData.name)}</div>
      ${driverNumberBadge(dData, 'podiumNum')}
      ${teamNameStr ? `<div class="podiumTeamName">${esc(teamNameStr)}</div>` : ''}
      <div class="podiumPoints">${displayPts} pts</div>
      ${dualMeta}
      ${(pData.time||pData.laps)?`<div class="podiumResultMeta">${pData.time?`⏱ ${esc(pData.time)}`:''}${pData.time&&pData.laps?' · ':''}${pData.laps?`${esc(pData.laps)} vueltas`:''}</div>`:''}
    </div>
    <div class="podiumPedestal ${pedestalClass}">
      <div class="podiumLaurelWrap">
        ${laurelLeft}
        <span class="podiumBigNum">${posNum}</span>
        ${laurelRight}
      </div>
    </div>
  </div>`;
}

function renderLatestEventPodium(r, allSeasonRaces){
  if(!r) return '<div class="empty">Todavía no hay carreras publicadas.</div>';
  let s = db.seasons.find(x => x.id === r.seasonId);
  let isMulti = isMulticlassSeason(s);
  let classes = isMulti ? getSeasonClasses(s) : [];
  let activeTab = isMulti ? (raceCardViewTabs[r.id] || 'GENERAL') : 'GENERAL';
  if (activeTab !== 'GENERAL' && !classes.includes(activeTab)) activeTab = 'GENERAL';
  let fullRes = normalizeRaceResults(r).slice().sort((a,b) => Number(Boolean(a.dnf)) - Number(Boolean(b.dnf)) || Number(a.position) - Number(b.position));
  let res = (isMulti && activeTab !== 'GENERAL')
    ? fullRes.filter(x => x.classId === activeTab).sort((a,b) => Number(Boolean(a.dnf)) - Number(Boolean(b.dnf)) || Number(a.classPosition) - Number(b.classPosition))
    : fullRes;
  let track = db.tracks.find(t => t.id === r.trackId);
  let cat = normalizeCategory(r.category || getSeasonCategory(r.seasonId));

  let chronological = (allSeasonRaces || db.races.filter(x => x.seasonId === r.seasonId))
    .slice()
    .sort((x,y) => x.date.localeCompare(y.date) || String(x.id).localeCompare(String(y.id)));
  let roundIdx = chronological.findIndex(x => x.id === r.id);
  let roundNum = roundIdx >= 0 ? roundIdx + 1 : 1;

  let recordText = '';
  const catRecord = track ? CategoriesLib.getTrackRecord(track, cat) : null;
  if (catRecord?.time) {
    recordText = `⏱️ Récord ${esc(categoryLabel(cat))}: ${esc(catRecord.time)} s`;
  } else if (track) {
    const firstRecCat = getAllCategoryObjects(true).find(c => CategoriesLib.getTrackRecord(track, c.id)?.time);
    const firstRec = firstRecCat ? CategoriesLib.getTrackRecord(track, firstRecCat.id) : null;
    if (firstRec?.time) {
      recordText = `⏱️ Récord ${esc(firstRecCat.acronym)}: ${esc(firstRec.time)} s`;
    } else if (track.record) {
      recordText = `⏱️ Récord: ${esc(track.record)}`;
    } else if (track.length) {
      recordText = `📏 Longitud: ${esc(track.length)}`;
    }
  }

  let isClassView = isMulti && activeTab !== 'GENERAL';
  let posKey = isClassView ? 'classPosition' : 'position';
  let p1 = res.find(x => !x.dnf && Number(x[posKey]) === 1);
  let p2 = res.find(x => !x.dnf && Number(x[posKey]) === 2);
  let p3 = res.find(x => !x.dnf && Number(x[posKey]) === 3);

  let d1 = p1 ? driver(p1.driverId) : null;
  let d2 = p2 ? driver(p2.driverId) : null;
  let d3 = p3 ? driver(p3.driverId) : null;

  let tableHtml = '';
  if (isMulti) {
    tableHtml = renderMulticlassRaceTable(r, res, activeTab);
  } else {
    let remaining = res.filter(x => Number(x.position) >= 4);
    if (remaining.length > 0) {
      let rows = remaining.map(x => {
        let d = driver(x.driverId);
        if (!d) return '';
        let isPole = Boolean(x.pole);
        let tName = teamName(x.teamId) || (r.seasonId ? getTeamForDriverInSeason(d.id, r.seasonId)?.name : '') || d.team || '';
        if (isNoTeamName(tName)) tName = '';
        return `<tr>
          <td class="podiumTablePos">${x.position}</td>
          <td>
            <div class="driverMini" onclick="profile('${d.id}')" style="cursor:pointer" title="Ver perfil de ${esc(d.name)}">
              ${avatar(d)}
              <div>
                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap"><b>${esc(d.name)}</b>${driverNumberBadge(d)}</div>
                ${tName ? `<span class="rankTop">${esc(tName)}</span>` : ''}
              </div>
            </div>
          </td>
          <td class="podiumTablePoints"><b>${x.points}</b></td>
          <td class="podiumTableExtra">${isPole ? '<span class="badgePoleGreen">🟢 POLE</span>' : ''}${x.time?`<span class="resultTime">⏱ ${esc(x.time)}</span>`:''}${x.laps?`<span class="resultLaps">${esc(x.laps)} vueltas</span>`:''}${!isPole&&!x.time&&!x.laps?'<span class="muted">—</span>':''}</td>
        </tr>`;
      }).join('');

      tableHtml = `<div class="podiumTableWrap">
        <table class="podiumTable">
          <thead>
            <tr>
              <th style="width:50px">POS</th>
              <th>PILOTO</th>
              <th style="width:70px">PTS</th>
              <th style="width:100px;text-align:center">EXTRA</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>`;
    }
  }

  let podiumOpts = { isMulticlass: isMulti, classMode: isClassView };
  return `<div class="latestEventContainer">
    <div class="latestEventHero">
      <div class="latestEventEyebrow">ÚLTIMO EVENTO</div>
      <h1 class="latestEventTitle">Último resultado</h1>
      <div class="latestEventRound">Ronda ${roundNum}${r.name && !r.name.toLowerCase().includes('ronda ' + roundNum) ? ' · ' + esc(r.name) : ''}</div>
      <div class="latestEventDate">${fmt(r.date)} ${r.laps ? '· ' + esc(r.laps) + ' vueltas' : ''}</div>
      <div class="latestEventMeta">
        ${track ? `<span class="latestEventBadge" onclick="showTrackProfile('${track.id}')" style="cursor:pointer" title="Ver perfil de circuito">🏁 ${esc(track.name)}</span>` : ''}
        ${recordText ? `<span class="latestEventBadge">${recordText}</span>` : ''}
        <span class="latestEventBadge">👤 ${fullRes.length} piloto${fullRes.length === 1 ? '' : 's'}</span>
        ${isMulti ? getSeasonCategoryBadgesHtml(s) : getCategoryBadge(cat)}
      </div>
    </div>

    ${renderRaceMulticlassTabs(r, s, activeTab, 'latest')}

    <div class="podiumStageWrapper">
      <div class="podiumGrid">
        ${renderPodiumSlot(2, p2, d2, 'slot2', 'pedestal2', false, r.seasonId, podiumOpts)}
        ${renderPodiumSlot(1, p1, d1, 'slot1', 'pedestal1', true, r.seasonId, podiumOpts)}
        ${renderPodiumSlot(3, p3, d3, 'slot3', 'pedestal3', false, r.seasonId, podiumOpts)}
      </div>
    </div>

    ${tableHtml}
  </div>`;
}

function raceCard(r,adminMode=false,modalContext=false){
  let s=db.seasons.find(x=>x.id===r.seasonId);
  let isMulti=isMulticlassSeason(s);
  let classes=isMulti?getSeasonClasses(s):[];
  let activeTab=isMulti?(raceCardViewTabs[r.id]||'GENERAL'):'GENERAL';
  if(activeTab!=='GENERAL'&&!classes.includes(activeTab))activeTab='GENERAL';
  let fullRes=normalizeRaceResults(r).slice().sort((a,b)=>Number(Boolean(a.dnf))-Number(Boolean(b.dnf))||Number(a.position)-Number(b.position));
  let res=(isMulti&&activeTab!=='GENERAL')
    ? fullRes.filter(x=>x.classId===activeTab).sort((a,b)=>Number(Boolean(a.dnf))-Number(Boolean(b.dnf))||Number(a.classPosition)-Number(b.classPosition))
    : fullRes;
  let track=db.tracks.find(t=>t.id===r.trackId);
  let cat=normalizeCategory(r.category||getSeasonCategory(r.seasonId));

  let isClassView=isMulti&&activeTab!=='GENERAL';
  let posKey=isClassView?'classPosition':'position';
  let p1=res.find(x=>!x.dnf&&Number(x[posKey])===1);
  let p2=res.find(x=>!x.dnf&&Number(x[posKey])===2);
  let p3=res.find(x=>!x.dnf&&Number(x[posKey])===3);

  let d1=p1?driver(p1.driverId):null;
  let d2=p2?driver(p2.driverId):null;
  let d3=p3?driver(p3.driverId):null;

  let tableHtml='';
  if(isMulti){
    tableHtml=renderMulticlassRaceTable(r,res,activeTab);
  }else{
    let remaining=res.filter(x=>Number(x.position)>=4);
    if(remaining.length>0){
      let rows=remaining.map(x=>{
        let d=driver(x.driverId);
        if(!d)return '';
        let isPole=Boolean(x.pole);
        let tName = teamName(x.teamId) || (r.seasonId ? getTeamForDriverInSeason(d.id, r.seasonId)?.name : '') || d.team || '';
        if(isNoTeamName(tName)) tName = '';
        return `<tr>
          <td class="podiumTablePos">${x.position}</td>
          <td>
            <div class="driverMini" onclick="profile('${d.id}')" style="cursor:pointer" title="Ver perfil de ${esc(d.name)}">
              ${avatar(d)}
              <div>
                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap"><b>${esc(d.name)}</b>${driverNumberBadge(d)}</div>
                ${tName ? `<span class="rankTop">${esc(tName)}</span>` : ''}
              </div>
            </div>
          </td>
          <td class="podiumTablePoints"><b>${x.points}</b></td>
          <td class="podiumTableExtra">${isPole?'<span class="badgePoleGreen">🟢 POLE</span>':''}${x.time?`<span class="resultTime">⏱ ${esc(x.time)}</span>`:''}${x.laps?`<span class="resultLaps">${esc(x.laps)} vueltas</span>`:''}${!isPole&&!x.time&&!x.laps?'<span class="muted">—</span>':''}</td>
        </tr>`;
      }).join('');

      tableHtml=`<div class="podiumTableWrap" style="margin-top:14px">
        <table class="podiumTable">
          <thead>
            <tr>
              <th style="width:50px">POS</th>
              <th>PILOTO</th>
              <th style="width:70px">PTS</th>
              <th style="width:100px;text-align:center">EXTRA</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>`;
    }
  }

  let trackRecBadges='';
  if(track){
    trackRecBadges=getAllCategoryObjects(true).map(c=>{
      const rec=CategoriesLib.getTrackRecord(track,c.id);
      if(!rec?.time)return '';
      return `<span class="catBadge ${esc(c.className||'')} dynamicCatBadge" style="font-size:10px;${CategoriesLib.buildCategoryStyleVars(c)}">⏱ ${esc(c.acronym)} ${esc(rec.time)}</span>`;
    }).filter(Boolean).join('');
  }

  let tabCtx=modalContext?'modal':(adminMode?'admin':'results');
  let podiumOpts={isMulticlass:isMulti,classMode:isClassView};
  return `<div class="card section" style="padding:20px;margin-bottom:18px">
    <div style="display:flex;justify-content:space-between;gap:12px;align-items:start;flex-wrap:wrap">
      <div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <h2 style="margin:0 0 5px">${esc(r.name)}</h2>
          ${s?getSeasonOrgBadgeHtml(s,{compact:true}):''}
          ${isMulti?getSeasonCategoryBadgesHtml(s):getCategoryBadge(cat)}
        </div>
        <div class="muted small">${fmt(r.date)} ${r.laps?'· '+esc(r.laps)+' vueltas':''}</div>
        <div class="raceMeta" style="margin-top:6px">
          ${track?`<span class="pill" style="cursor:pointer" onclick="showTrackProfile('${track.id}')" title="Ver perfil de pista">🏁 ${esc(track.name)}</span>`:''}
          ${trackRecBadges}
        </div>
      </div>
      <span class="pill" style="font-weight:700">👤 ${fullRes.length} pilotos</span>
    </div>
    <div class="accentLine"></div>

    ${renderRaceMulticlassTabs(r,s,activeTab,tabCtx)}

    <div class="podiumStageWrapper" style="margin:14px 0 10px">
      <div class="podiumGrid">
        ${renderPodiumSlot(2, p2, d2, 'slot2', 'pedestal2', false, r.seasonId, podiumOpts)}
        ${renderPodiumSlot(1, p1, d1, 'slot1', 'pedestal1', true, r.seasonId, podiumOpts)}
        ${renderPodiumSlot(3, p3, d3, 'slot3', 'pedestal3', false, r.seasonId, podiumOpts)}
      </div>
    </div>

    ${tableHtml}
    ${r.notes?`<p class="muted small" style="margin-top:12px">${esc(r.notes)}</p>`:''}
    ${adminMode?`<div class="toolbar" style="margin-top:14px"><button class="btn secondary" onclick="editRace('${r.id}')">Editar</button><button class="btn danger" onclick="deleteRace('${r.id}')">Eliminar</button></div>`:''}
  </div>`;
}

let currentChampClassTab = 'GENERAL'; // 'GENERAL' | categoryId
let currentHomeClassTab = 'GENERAL';  // 'GENERAL' | categoryId

function getValidatedClassTab(season, tabValue){
  if(!season || !isMulticlassSeason(season)) return 'GENERAL';
  if(!tabValue || tabValue === 'GENERAL') return 'GENERAL';
  const classes = getSeasonClassObjects(season);
  const found = classes.find(c => c.id === tabValue || c.id.toUpperCase() === String(tabValue).toUpperCase());
  return found ? found.id : 'GENERAL';
}

function setChampClassTab(classId){
  const a = active();
  currentChampClassTab = getValidatedClassTab(a, classId);
  renderStandings();
  if(typeof window.triggerAnalysisUpdate === 'function') window.triggerAnalysisUpdate();
}

function setHomeClassTab(classId){
  const a = active();
  currentHomeClassTab = getValidatedClassTab(a, classId);
  renderHomeStandings();
}

function renderMulticlassTabsBar(tabsId, hintId, season, activeTab, handlerName){
  const wrap = document.getElementById(tabsId);
  const hint = document.getElementById(hintId);
  if(!wrap) return;
  if(!season || !isMulticlassSeason(season)){
    wrap.classList.add('hidden');
    wrap.innerHTML = '';
    if(hint){ hint.classList.add('hidden'); hint.innerHTML = ''; }
    return;
  }
  const classes = getSeasonClassObjects(season);
  const resolved = getValidatedClassTab(season, activeTab);
  const totalDrivers = standings(season.id).length;
  wrap.classList.remove('hidden');
  wrap.innerHTML = `<button type="button" role="tab" aria-selected="${resolved==='GENERAL'?'true':'false'}" class="mcTabBtn ${resolved==='GENERAL'?'active':''}" onclick="${handlerName}('GENERAL')">GENERAL <span class="mcTabCount">${totalDrivers}</span></button>` +
    classes.map(co => {
      const count = classStandings(season.id, co.id).length;
      return `<button type="button" role="tab" aria-selected="${resolved===co.id?'true':'false'}" class="mcTabBtn mcTabClass ${resolved===co.id?'active':''}" style="${CategoriesLib.buildCategoryStyleVars(co)}" onclick="${handlerName}('${esc(co.id)}')"><span class="mcTabDot"></span>${esc(co.acronym)} <span class="mcTabCount">${count}</span></button>`;
    }).join('');
  if(hint){
    hint.classList.remove('hidden');
    if(resolved === 'GENERAL'){
      hint.innerHTML = 'Selecciona una clase para visualizar su clasificación independiente. Los puntos generales y de clase no se suman entre sí.';
    }else{
      const co = getSeasonClassObject(season, resolved);
      const sc = MulticlassLib ? MulticlassLib.getClassScoringConfig(season, resolved, db, normalizeCategory) : { points: db.points, pole: db.pole };
      hint.innerHTML = `Clasificación independiente de nivel <b style="color:${esc(co.color)}">${esc(co.name)} (${esc(co.acronym)})</b> · Escala de clase: ${esc((sc.points||[]).slice(0,6).join(', '))}${(sc.points||[]).length>6?'…':''}${sc.pole?' · +1 Pole clase':''}.`;
    }
  }
}

function probabilityRacePosition(race, entrantId, tabType, classFilter='GENERAL'){
  let results=normalizeRaceResults(race);
  const useClass=classFilter&&classFilter!=='GENERAL';
  if(useClass){
    results=results.filter(item=>item.classId===classFilter);
  }
  const posKey=useClass?'classPosition':'position';
  if(tabType==='teams'){
    let positions=results.filter(result=>result.teamId===entrantId&&!result.dnf).map(result=>Number(result[posKey])).filter(Boolean);
    return positions.length?Math.min(...positions):null;
  }
  let result=results.find(item=>item.driverId===entrantId);
  return (result&&!result.dnf)?Number(result[posKey])||null:null;
}

function probabilityCategoryRaces(seasonId, classFilter='GENERAL'){
  let category=getSeasonCategory(seasonId);
  return db.races.filter(race=>getSeasonCategory(race.seasonId)===category);
}

function probabilityHistoricalScore(entrantId, seasonId, tabType, classFilter='GENERAL'){
  let races=probabilityCategoryRaces(seasonId,classFilter).filter(race=>race.seasonId!==seasonId);
  let samples=[];
  races.forEach(race=>{
    let position=probabilityRacePosition(race,entrantId,tabType,'GENERAL');
    if(!position)return;
    let field=Math.max(2,normalizeRaceResults(race).length);
    let quality=Math.max(0,Math.min(1,1-(position-1)/(field-1)));
    let result=tabType==='teams'?normalizeRaceResults(race).find(item=>item.teamId===entrantId&&Number(item.position)===position):normalizeRaceResults(race).find(item=>item.driverId===entrantId);
    samples.push(quality*.62+(position===1?1:0)*.2+(position<=3?1:0)*.12+(result?.pole?1:0)*.06);
  });
  return samples.length?samples.reduce((sum,value)=>sum+value,0)/samples.length:.5;
}

function probabilityTrackScore(entrantId, seasonId, tabType, classFilter='GENERAL'){
  let season=db.seasons.find(item=>item.id===seasonId);
  if(!season)return .5;
  let currentRaces=db.races.filter(race=>race.seasonId===seasonId);
  let pendingTracks=new Set((season.schedule||[]).filter(event=>!currentRaces.some(race=>Number(race.round)===Number(event.round)||race.name===event.name)).map(event=>event.trackId).filter(Boolean));
  if(!pendingTracks.size)return .5;
  let samples=[];
  probabilityCategoryRaces(seasonId,classFilter).filter(race=>race.seasonId!==seasonId&&pendingTracks.has(race.trackId)).forEach(race=>{
    let position=probabilityRacePosition(race,entrantId,tabType,'GENERAL');
    if(!position)return;
    let field=Math.max(2,normalizeRaceResults(race).length);
    samples.push(Math.max(0,Math.min(1,1-(position-1)/(field-1))));
  });
  return samples.length?samples.reduce((sum,value)=>sum+value,0)/samples.length:.5;
}

function probabilityRivalryScore(entrantId, seasonId, tabType, entrantIds, classFilter='GENERAL'){
  let samples=[];
  db.races.filter(race=>race.seasonId===seasonId).forEach(race=>{
    let own=probabilityRacePosition(race,entrantId,tabType,classFilter);
    if(!own)return;
    let rivals=entrantIds.filter(id=>id!==entrantId).map(id=>probabilityRacePosition(race,id,tabType,classFilter)).filter(Boolean);
    if(rivals.length)samples.push(rivals.filter(position=>own<position).length/rivals.length);
  });
  return samples.length?samples.reduce((sum,value)=>sum+value,0)/samples.length:.5;
}

function getChampionshipProbabilities(seasonId, tabType='drivers', classFilter='GENERAL'){
  let season=db.seasons.find(item=>item.id===seasonId);
  if(!season||!window.MiniZRDChampionshipProbability)return [];
  const resolvedClass=getValidatedClassTab(season,classFilter);
  const useClass=resolvedClass!=='GENERAL';
  let table=tabType==='teams'
    ? (useClass?classTeamStandings(seasonId,resolvedClass):teamStandings(seasonId))
    : (useClass?classStandings(seasonId,resolvedClass):standings(seasonId));
  let races=db.races.filter(race=>race.seasonId===seasonId).slice().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||String(a.id).localeCompare(String(b.id)));
  let scoringCfg=MulticlassLib
    ? (useClass?MulticlassLib.getClassScoringConfig(season,resolvedClass,db,normalizeCategory):MulticlassLib.getGeneralScoringConfig(season,db))
    : {points:db.points,pole:db.pole,fast:db.fast};
  let maxDriverPoints=MulticlassLib
    ? MulticlassLib.maxPointsPerRoundForScoring(scoringCfg)
    : Math.max(0,...(db.points||[]).map(Number))+(db.pole?1:0)+(db.fast?1:0);
  let entrantIds=table.map(item=>item.id);
  let entrants=table.map(item=>{
    let positions=races.map(race=>probabilityRacePosition(race,item.id,tabType,resolvedClass)).filter(Boolean);
    let racedDriverCount=tabType==='teams'?Math.max(0,...races.map(race=>{
      let rr=normalizeRaceResults(race).filter(result=>result.teamId===item.id);
      if(useClass)rr=rr.filter(result=>result.classId===resolvedClass);
      return rr.length;
    })):1;
    let driverCount=tabType==='teams'?Math.max(1,(item._drivers||[]).length,racedDriverCount):1;
    return {
      id:item.id,
      name:item.name,
      points:Number(item._s.points)||0,
      starts:Number(item._s.starts)||0,
      wins:Number(item._s.wins)||0,
      podiums:Number(item._s.podiums)||0,
      poles:Number(item._s.poles)||0,
      positions,
      recentPositions:positions.slice(-3),
      maxPointsPerRound:maxDriverPoints*driverCount,
      historyScore:probabilityHistoricalScore(item.id,seasonId,tabType,resolvedClass),
      trackScore:probabilityTrackScore(item.id,seasonId,tabType,resolvedClass),
      rivalryScore:probabilityRivalryScore(item.id,seasonId,tabType,entrantIds,resolvedClass)
    };
  });
  const probPayload={
    entrants,
    totalRounds:Number(season.rounds)||0,
    completedRounds:races.length,
    maxPointsPerRound:maxDriverPoints,
    fieldSize:table.length,
    category:getSeasonCategory(seasonId),
    type:tabType
  };
  return window.MiniZRDChampionshipProbability.calculateChampionshipProbabilities(probPayload);
}

function renderChampionshipProbabilityCell(probability, seasonId, tabType, classFilter='GENERAL'){
  const cf=esc(classFilter||'GENERAL');
  if(!probability||probability.insufficient){
    return `<button class="champProbabilityButton insufficient" onclick="event.stopPropagation();showChampionshipProbabilityExplanation('${seasonId}','${tabType}','${probability?.id||''}','${cf}')"><span>DATOS INSUFICIENTES</span></button>`;
  }
  let value=Number(probability.roundedProbability)||0;
  let statusClass=probability.status==='champion'?' mathematical':(probability.status==='eliminated'?' eliminated':'');
  let statusLabel=probability.status==='champion'?'<small>CAMPEÓN MATEMÁTICO</small>':'';
  return `<button class="champProbabilityButton${statusClass}" onclick="event.stopPropagation();showChampionshipProbabilityExplanation('${seasonId}','${tabType}','${probability.id}','${cf}')" aria-label="Probabilidad de campeón: ${value} por ciento">
    <span class="champProbabilityValue">${value}%</span>${statusLabel}
    <span class="champProbabilityBar" aria-hidden="true"><i style="width:${value}%"></i></span>
  </button>`;
}

function showChampionshipProbabilityExplanation(seasonId,tabType,entrantId,classFilter='GENERAL'){
  let season=db.seasons.find(item=>item.id===seasonId);
  const resolvedClass=getValidatedClassTab(season,classFilter);
  const useClass=resolvedClass!=='GENERAL';
  let probabilities=getChampionshipProbabilities(seasonId,tabType,resolvedClass);
  let probability=probabilities.find(item=>item.id===entrantId);
  let table=tabType==='teams'
    ? (useClass?classTeamStandings(seasonId,resolvedClass):teamStandings(seasonId))
    : (useClass?classStandings(seasonId,resolvedClass):standings(seasonId));
  let entrant=table.find(item=>item.id===entrantId);
  if(!season||!probability||!entrant)return;
  let leaderPoints=table.length?Number(table[0]._s.points)||0:0;
  let gap=Math.max(0,leaderPoints-(Number(entrant._s.points)||0));
  let headline=probability.insufficient?'DATOS INSUFICIENTES':`${probability.roundedProbability}%`;
  let clsObj=useClass?getSeasonClassObject(season,resolvedClass):null;
  let scopeLabel=useClass?`CLASE ${clsObj.acronym} (${categoryLabel(season.category)})`:(isMulticlassSeason(season)?`GENERAL · ${categoryLabel(season.category)}`:categoryLabel(season.category));
  let mathMessage=probability.status==='champion'?'<div class="probabilityMathNotice champion">🏆 El campeonato está asegurado matemáticamente.</div>':(probability.status==='eliminated'?'<div class="probabilityMathNotice eliminated">Sin posibilidad matemática de alcanzar al líder.</div>':'');
  let factorRows=probability.insufficient?'<p class="muted">Todavía no existen resultados suficientes. La estimación aparecerá automáticamente al registrarse la primera carrera.</p>':`<ul class="probabilityFactorList">
    <li><span>Posición y puntos actuales</span><b>${entrant._s.points} pts</b></li>
    <li><span>Diferencia respecto al líder</span><b>${gap} pts</b></li>
    <li><span>Rondas restantes</span><b>${probability.remainingRounds}</b></li>
    <li><span>Victorias / podios / poles</span><b>${entrant._s.wins} / ${entrant._s.podiums} / ${entrant._s.poles}</b></li>
    <li><span>Forma y regularidad recientes</span><b>Incluidas</b></li>
    <li><span>Historial de ${esc(scopeLabel)}</span><b>Complementario</b></li>
    <li><span>Rendimiento en pistas restantes</span><b>Cuando existe</b></li>
  </ul>`;
  openModal(`<button class="close" onclick="closeModal()">×</button>
    <div class="eyebrow">${tabType==='teams'?'EQUIPO':'PILOTO'} · ${esc(scopeLabel)}</div>
    <h2 style="margin-bottom:4px">Probabilidad de Campeón: ${headline}</h2>
    <p class="muted" style="margin-top:0">${esc(entrant.name)} · ${esc(season.name)}</p>
    ${mathMessage}${factorRows}
    <p class="probabilityDisclaimer">Esta es una estimación calculada automáticamente con los datos oficiales registrados en RACECORE. Puede cambiar después de cada carrera.</p>`,'probabilityModal');
}

function generateStandingsHtml(seasonId, tabType, includeProbability=false, explicitClassFilter=null){
  let season=db.seasons.find(x=>x.id===seasonId);
  let isMulti=isMulticlassSeason(season);
  let rawClassFilter=explicitClassFilter!==null?explicitClassFilter:(includeProbability?currentChampClassTab:currentHomeClassTab);
  let activeClass=getValidatedClassTab(season,rawClassFilter);
  let isClassView=isMulti&&activeClass!=='GENERAL';
  let activeClassObj=isClassView?getSeasonClassObject(season,activeClass):null;
  let classBannerHtml=isClassView&&activeClassObj
    ? `<div class="multiclassTableHeader" style="${CategoriesLib.buildCategoryStyleVars(activeClassObj)}"><span class="mcTabDot"></span><b>Clasificación Clase ${esc(activeClassObj.name)} (${esc(activeClassObj.acronym)})</b><span>Posiciones y puntos independientes del nivel</span></div>`
    : '';
  let probabilities=includeProbability?getChampionshipProbabilities(seasonId,tabType,activeClass):[];
  let probabilityMap=new Map(probabilities.map(item=>[item.id,item]));
  if(tabType === 'teams'){
    let tst = isClassView ? classTeamStandings(seasonId, activeClass) : teamStandings(seasonId);
    if(!tst.length){
      return `${classBannerHtml}<div class="empty">No hay equipos registrados o puntuando en ${isClassView?`la clase ${esc(activeClassObj?.acronym||activeClass)}`:'este campeonato'}.</div>`;
    }
    return `${classBannerHtml}<table class="standingsTable">
      <thead>
        <tr>
          <th style="width:45px;text-align:center">#</th>
          <th>Escudería</th>
          <th>Pilotos Oficiales</th>
          <th style="text-align:center">Pts</th>
          <th style="text-align:center">Vict.</th>
          <th style="text-align:center">Podios</th>
          <th style="text-align:center">Carreras</th>
          <th style="text-align:center">Poles</th>
          ${includeProbability?'<th class="champProbabilityHeading">Probabilidad de Campeón</th>':''}
        </tr>
      </thead>
      <tbody>
        ${tst.map((t, i) => {
          let posCls = i === 0 ? 'p1' : (i === 1 ? 'p2' : (i === 2 ? 'p3' : ''));
          let dPills = (t._drivers || []).map(d => `<span class="teamDriverPill" onclick="profile('${d.id}')" title="Ver perfil de ${esc(d.name)}">${esc(d.name)}</span>`).join('');
          return `<tr>
            <td><div class="standingsPos ${posCls}">${i + 1}</div></td>
            <td>
              <div class="teamStandingsCell" onclick="showTeamProfile('${t.id}')" style="cursor:pointer" title="Ver perfil de ${esc(t.name)}">
                ${t.logo ? `<img class="teamMiniLogo" src="${esc(t.logo)}" onerror="this.outerHTML='<div class=&quot;teamMiniLogo fallback&quot;>${esc(initials(t.name))}</div>'">` : `<div class="teamMiniLogo fallback">${esc(initials(t.name))}</div>`}
                <div class="teamStandingsInfo">
                  <span class="teamStandingsName">${esc(t.name)}</span>
                  <span class="teamStandingsCountry">${esc(t.country || '')}</span>
                </div>
              </div>
            </td>
            <td><div class="teamDriverPills">${dPills || '<span class="muted">—</span>'}</div></td>
            <td style="text-align:center"><span class="standingsPts ${i === 0 ? 'leader' : ''}">${t._s.points}</span></td>
            <td style="text-align:center"><span class="standingsNum">${t._s.wins}</span></td>
            <td style="text-align:center"><span class="standingsNum">${t._s.podiums}</span></td>
            <td style="text-align:center"><span class="standingsNum">${t._s.starts}</span></td>
            <td style="text-align:center"><span class="standingsNum">${t._s.poles}</span></td>
            ${includeProbability?`<td class="champProbabilityCell">${renderChampionshipProbabilityCell(probabilityMap.get(t.id),seasonId,tabType,activeClass)}</td>`:''}
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
  }

  // Driver standings (General or Independent Class)
  let st = isClassView ? classStandings(seasonId, activeClass) : standings(seasonId);
  if(!st.length){
    return `${classBannerHtml}<div class="empty">No hay pilotos todavía en ${isClassView?`la clase ${esc(activeClassObj?.acronym||activeClass)}`:'este campeonato'}.</div>`;
  }
  const showClassColumn = isMulti;
  return `${classBannerHtml}<table class="standingsTable${isClassView?' standingsTableClass':''}" ${isClassView&&activeClassObj?`style="${CategoriesLib.buildCategoryStyleVars(activeClassObj)}"`:''}>
    <thead>
      <tr>
        <th style="width:45px;text-align:center">#</th>
        <th>Piloto</th>
        <th>Escudería</th>
        ${showClassColumn?'<th style="text-align:center">Clase</th>':''}
        <th style="text-align:center">Pts</th>
        <th style="text-align:center">Vict.</th>
        <th style="text-align:center">Podios</th>
        <th style="text-align:center">Carreras</th>
        <th style="text-align:center">Poles</th>
        ${includeProbability?'<th class="champProbabilityHeading">Probabilidad de Campeón</th>':''}
      </tr>
    </thead>
    <tbody>
      ${st.map((d, i) => {
        let posCls = i === 0 ? 'p1' : (i === 1 ? 'p2' : (i === 2 ? 'p3' : ''));
        let t = getTeamForDriverInSeason(d.id, seasonId);
        let teamCell = t ? `<div class="teamPillMini" onclick="showTeamProfile('${t.id}')" title="Ver escudería ${esc(t.name)}">
          ${t.logo ? `<img src="${esc(t.logo)}" class="teamMiniLogo" onerror="this.style.display='none'">` : ''}
          <span class="teamCellName">${esc(t.name)}</span>
        </div>` : `<span class="muted">—</span>`;
        let dClassId = isClassView ? activeClass : getDriverClassInSeason(d.id, seasonId);
        let classCell = showClassColumn ? `<td style="text-align:center">${getSeasonClassBadge(season, dClassId)}</td>` : '';
        return `<tr>
          <td><div class="standingsPos ${posCls}">${i + 1}</div></td>
          <td>
            <div class="standingsDriverCell" onclick="profile('${d.id}')" title="Ver perfil de ${esc(d.name)}">
              ${avatar(d, 'standingsDriverAvatar')}
              <div class="standingsDriverInfo">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><span class="standingsDriverName">${esc(d.name)}</span>${driverNumberBadge(d)}</div>
                <span class="standingsDriverCountry">${esc(d.country || '')}</span>
              </div>
            </div>
          </td>
          <td>${teamCell}</td>
          ${classCell}
          <td style="text-align:center"><span class="standingsPts ${i === 0 ? 'leader' : ''}">${d._s.points}</span></td>
          <td style="text-align:center"><span class="standingsNum">${d._s.wins}</span></td>
          <td style="text-align:center"><span class="standingsNum">${d._s.podiums}</span></td>
          <td style="text-align:center"><span class="standingsNum">${d._s.starts}</span></td>
          <td style="text-align:center"><span class="standingsNum">${d._s.poles}</span></td>
          ${includeProbability?`<td class="champProbabilityCell">${renderChampionshipProbabilityCell(probabilityMap.get(d.id),seasonId,tabType,activeClass)}</td>`:''}
        </tr>`;
      }).join('')}
    </tbody>
  </table>`;
}

let currentStandingsTab = 'drivers'; // 'drivers' | 'teams'
function setStandingsTab(tab){
  currentStandingsTab = tab;
  document.getElementById('btnStandingsDrivers')?.classList.toggle('active', tab==='drivers');
  document.getElementById('btnStandingsTeams')?.classList.toggle('active', tab==='teams');
  renderStandings();
}

function renderStandings(){
  if(!isSectionVisible('campeonato'))return;
  let a = active();
  let standingsEl = document.getElementById('standings');
  let toggleEl = document.getElementById('champStandingsToggle');
  let subtitleEl = document.getElementById('standingsSubtitle');
  if(!standingsEl) return;
  if(!a){
    standingsEl.innerHTML = '<div class="empty">Crea un campeonato para ver la clasificación.</div>';
    if(toggleEl) toggleEl.style.display = 'none';
    if(subtitleEl) subtitleEl.textContent = '';
    renderMulticlassTabsBar('champClassTabs', 'champClassHint', null, 'GENERAL', 'setChampClassTab');
    return;
  }

  currentChampClassTab = getValidatedClassTab(a, currentChampClassTab);
  renderMulticlassTabsBar('champClassTabs', 'champClassHint', a, currentChampClassTab, 'setChampClassTab');
  if(subtitleEl){
    if(isMulticlassSeason(a)){
      const classes = getSeasonClassObjects(a);
      subtitleEl.textContent = `${categoryLabel(a.category)} · ${standings(a.id).length} pilotos · ${classes.length} clases (${classes.map(c=>c.acronym).join(', ')})`;
    }else{
      subtitleEl.textContent = '';
    }
  }

  let cType = a.champType || 'both';
  if(toggleEl) toggleEl.style.display = 'flex';

  document.getElementById('btnStandingsDrivers')?.classList.toggle('active', currentStandingsTab === 'drivers');
  document.getElementById('btnStandingsTeams')?.classList.toggle('active', currentStandingsTab === 'teams');

  let probabilityStatus=document.getElementById('champProbabilityStatus');
  if(probabilityStatus)probabilityStatus.title=`Cálculo automático · ${Math.max(0,Number(a.rounds||0)-db.races.filter(r=>r.seasonId===a.id).length)} rondas restantes`;
  standingsEl.innerHTML = generateStandingsHtml(a.id, currentStandingsTab, true);
}

let currentHomeStandingsTab = 'drivers'; // 'drivers' | 'teams'
function setHomeStandingsTab(tab){
  currentHomeStandingsTab = tab;
  document.getElementById('btnHomeStandingsDrivers')?.classList.toggle('active', tab === 'drivers');
  document.getElementById('btnHomeStandingsTeams')?.classList.toggle('active', tab === 'teams');
  renderHomeStandings();
}

function renderHomeStandings(){
  if(!isSectionVisible('inicio'))return;
  let a = active();
  let tableEl = document.getElementById('homeStandingsTable');
  let titleEl = document.getElementById('homeStandingsTitle');
  let subEl = document.getElementById('homeChampSubtitle');
  let toggleEl = document.getElementById('homeStandingsToggle');
  let secEl = document.getElementById('homeChampSection');
  if(!tableEl) return;

  if(!a){
    if(secEl) secEl.style.display = 'none';
    return;
  }
  if(secEl) secEl.style.display = 'block';

  currentHomeClassTab = getValidatedClassTab(a, currentHomeClassTab);
  renderMulticlassTabsBar('homeClassTabs', 'homeClassHint', a, currentHomeClassTab, 'setHomeClassTab');

  if(titleEl) titleEl.innerHTML = `${getSeasonOrgBadgeHtml(a,{compact:true})} ${esc(a.name)} ${getSeasonCategoryBadgesHtml(a)}`;
  if(subEl) subEl.textContent = `${a.year ? 'Temporada ' + esc(a.year) + ' · ' : ''}${db.races.filter(r => r.seasonId === a.id).length}/${a.rounds || '?'} rondas disputadas${isMulticlassSeason(a) ? ' · ' + getSeasonClassObjects(a).length + ' clases' : ''}`;

  let cType = a.champType || 'both';
  if(toggleEl) toggleEl.style.display = 'flex';

  document.getElementById('btnHomeStandingsDrivers')?.classList.toggle('active', currentHomeStandingsTab === 'drivers');
  document.getElementById('btnHomeStandingsTeams')?.classList.toggle('active', currentHomeStandingsTab === 'teams');

  tableEl.innerHTML = generateStandingsHtml(a.id, currentHomeStandingsTab);
}

function renderDrivers(){
  if(!isSectionVisible('pilotos'))return;
  let q = (document.getElementById('driverSearch')?.value || '').toLowerCase();
  const activeFilter=driverCategoryFilter==='ALL'?'ALL':normalizeCategory(driverCategoryFilter);
  const genRanking=historicalRanking('general');
  const genRankMap=new Map(genRanking.map((x,i)=>[x.id,i+1]));
  const catRanking=activeFilter!=='ALL'?historicalRanking(activeFilter):[];
  const catRankMap=new Map(catRanking.map((x,i)=>[x.id,i+1]));
  const curOrg=currentOrgId();
  const orgDriversPool=OrgLib?OrgLib.getOrganizationDrivers(db,curOrg):db.drivers;
  let list=orgDriversPool.filter(d => {
    const orgTeamObj=(curOrg&&curOrg!=='ALL')?getDriverTeamForOrg(d.id,curOrg):null;
    const allOrgTeamsStr=d.orgProfiles?Object.values(d.orgProfiles).map(p=>p?.team||'').join(' '):'';
    const matchesSearch=(d.name+' '+(d.nickname||'')+' '+(d.team||'')+' '+(orgTeamObj?.name||'')+' '+allOrgTeamsStr).toLowerCase().includes(q);
    if(!matchesSearch)return false;
    if(activeFilter==='ALL')return true;
    const orgProf=curOrg&&curOrg!=='ALL'&&OrgLib?OrgLib.getDriverOrgProfile(db,d,curOrg,(_,cid)=>getCategoryOrgId(cid)):null;
    const orgProfCats=orgProf?orgProf.categories.map(c=>normalizeCategory(c,curOrg)):(Array.isArray(d.categories)?d.categories.map(normalizeCategory):[]);
    return getDriverProfileCategory(d.id,curOrg)===activeFilter||orgProfCats.includes(activeFilter)||isDriverParticipatingInCategory(d.id,activeFilter);
  });
  if(activeFilter!=='ALL'){
    list=list.slice().sort((a,b)=>(catRankMap.get(a.id)||9999)-(catRankMap.get(b.id)||9999)||(genRankMap.get(a.id)||9999)-(genRankMap.get(b.id)||9999));
  }
  const orgCatSet=curOrg==='ALL'?null:new Set(getOrgCategoryObjects(curOrg,true).map(c=>c.id));
  document.getElementById('drivers').innerHTML = list.map(d => {
    let ss = seasonStatsFor(d, db.activeSeason);
    let rk = genRankMap.get(d.id) || 0;
    let genRating = ratingFor(d, 'general');
    let catRk = activeFilter!=='ALL' ? (catRankMap.get(d.id) || 0) : 0;
    let catRating = activeFilter!=='ALL' ? ratingFor(d, activeFilter) : 0;
    let rankLine = activeFilter!=='ALL'
      ? (catRk ? `RANK #${catRk} ${esc(categoryLabel(activeFilter))} · Rating ${catRating}/99 · General ${genRating}/99` : `Sin carreras en ${esc(categoryLabel(activeFilter))} · General #${rk || '—'} (${genRating}/99)`)
      : `RANK #${rk || '—'} General · Rating ${genRating}/99`;
    let profCat = getDriverProfileCategory(d.id, curOrg);
    const orgProf=(curOrg&&curOrg!=='ALL'&&OrgLib)?OrgLib.getDriverOrgProfile(db,d,curOrg,(_,cid)=>getCategoryOrgId(cid)):null;
    const scopedCats=orgProf
      ? orgProf.categories.map(c=>normalizeCategory(c,curOrg))
      : (Array.isArray(d.categories)?d.categories.map(normalizeCategory):[]);
    let cats = [...new Set([...getDriverParticipatingCategories(d.id), ...scopedCats, profCat].filter(Boolean))];
    if(orgCatSet) cats = cats.filter(c => orgCatSet.has(c));
    let catBadges = cats.map(c => getCategoryBadge(c)).join(' ');
    const actSeasonTeam = getTeamForDriverInSeason(d.id, db.activeSeason);
    const actSeasonOrg = active() ? (active().organizationId || (OrgLib?OrgLib.DEFAULT_ORG_ID:'org_minizrd')) : null;
    let currentT = (curOrg && curOrg !== 'ALL')
      ? ((actSeasonTeam && actSeasonOrg === curOrg) ? actSeasonTeam : getDriverTeamForOrg(d.id, curOrg))
      : (actSeasonTeam || (d.teamId ? team(d.teamId) : null));
    let teamLabel = currentT ? `<span class="pill clickable" onclick="event.stopPropagation();showTeamProfile('${currentT.id}')" title="Ver escudería">🏎️ ${esc(currentT.name)}</span>` : '';
    const canEdit=canCurrentAdminEditDriver(d);
    return `<div class="card driverCard" role="button" tabindex="0" title="Ver perfil de ${esc(d.name)}" onclick="profile('${d.id}')" onkeydown="if(event.target===this&&(event.key==='Enter'||event.key===' ')){event.preventDefault();profile('${d.id}')}">
      <div class="driverCardTop">
        ${avatar(d, 'driverPhoto')}
        <div class="driverCardInfo">
          <div class="driverCardHeadRow">
            <h3 class="driverCardName">${esc(d.name)}</h3>
            <span class="number">#${esc(d.number || '—')}</span>
          </div>
          ${catBadges ? `<div class="driverCardCats">${catBadges}</div>` : ''}
          <div class="muted small" style="margin-top:4px">
            ${d.nickname ? '@' + esc(d.nickname) + ' · ' : ''}${rankLine}
          </div>
          ${teamLabel ? `<div style="margin-top:6px">${teamLabel}</div>` : ''}
        </div>
      </div>
      <div class="driverStats">
        <div class="miniStat"><b>${ss.points}</b><span>Pts</span></div>
        <div class="miniStat"><b>${ss.wins}</b><span>Victorias</span></div>
        <div class="miniStat"><b>${ss.podiums}</b><span>Podios</span></div>
        <div class="miniStat"><b>${ss.starts}</b><span>Salidas</span></div>
      </div>
      <div class="toolbar">
        <button class="btn secondary" onclick="event.stopPropagation();profile('${d.id}')">Ver perfil</button>
        ${canEdit?`<button type="button" class="btn driverCardEditBtn" onclick="event.stopPropagation();editDriver('${d.id}')">✏️ Editar perfil</button>`:''}
      </div>
    </div>`;
  }).join('') || '<div class="empty">No hay pilotos.</div>';
}

function teamMatchesCategory(t, catId){
  if(!t || catId==='ALL') return true;
  const target=normalizeCategory(catId);
  const officialDrivers=getTeamOfficialDrivers(t.id);
  if(officialDrivers.some(d=>getDriverProfileCategory(d)===target || isDriverParticipatingInCategory(d.id, target))) return true;
  if(db.races.some(r=>normalizeCategory(r.category||getSeasonCategory(r.seasonId))===target && normalizeRaceResults(r).some(x=>x.teamId===t.id))) return true;
  return db.seasons.some(s=>normalizeCategory(s.category)===target && getSeasonTeams(s.id).some(st=>st.id===t.id));
}

function renderTeams(){
  if(!isSectionVisible('equipos'))return;
  let q = (document.getElementById('teamSearch')?.value || '').trim().toLowerCase();
  let el = document.getElementById('teamsList');
  if(!el) return;
  const orgTeamsPool=OrgLib?OrgLib.getOrganizationTeams(db,currentOrgId()):(db.teams||[]);
  let list = orgTeamsPool.filter(t => !isNoTeamName(t.name));
  if(teamsCategoryFilter && teamsCategoryFilter !== 'ALL'){
    list = list.filter(t => teamMatchesCategory(t, teamsCategoryFilter));
  }
  if(q){
    list = list.filter(t => (t.name + ' ' + (t.country || '') + ' ' + (t.bio || '')).toLowerCase().includes(q));
  }
  if(!list.length){
    el.innerHTML = '<div class="empty">No hay equipos registrados o no coinciden con la búsqueda.</div>';
    return;
  }
  let activeSeasonId = db.activeSeason;
  let s = db.seasons.find(x => x.id === activeSeasonId);

  el.innerHTML = list.map(t => {
    let totals = teamHistoricalTotals(t.id);
    let currentDrivers = getTeamOfficialDrivers(t.id);
    if(!currentDrivers.length && s?.driverIds){
      currentDrivers = (s.driverIds || [])
        .map(did => driver(did))
        .filter(d => d && getTeamForDriverInSeason(d.id, activeSeasonId)?.id === t.id);
    }
    currentDrivers = sortTeamDriversByPerformance(currentDrivers, t.id);

    let driverPills = currentDrivers.map((d, idx) => {
      let cats = getDriverCategories(d.id);
      let catBadgeHtml = cats.map(c => getCategoryBadge(c)).join(' ');
      let isBoss = (t.bossDriverId && d.id === t.bossDriverId);
      let bossTag = isBoss ? ' <span style="color:#ffd700;font-size:9px;font-weight:900">★ Jefe</span>' : '';
      return `<span class="teamDriverPill ${isBoss ? 'bossPill' : ''}" onclick="event.stopPropagation();profile('${d.id}')" title="Ver perfil de ${esc(d.name)}">${d.number?`<b>#${esc(d.number)}</b> `:''}${esc(d.name)}${bossTag}${catBadgeHtml}</span>`;
    }).join('');

    let logoHtml = t.logo 
      ? `<img src="${esc(t.logo)}" class="teamLogo" alt="${esc(t.name)}" onerror="this.outerHTML='<div class=&quot;teamLogoFallback&quot;>${esc(initials(t.name))}</div>'">`
      : `<div class="teamLogoFallback">${esc(initials(t.name))}</div>`;

    return `<div class="teamCard" onclick="showTeamProfile('${t.id}')">
      <div class="teamCardHeader">
        ${logoHtml}
        <div class="teamCardInfo">
          <h3 class="teamCardName">${esc(t.name)}</h3>
          <div class="teamCardCountry">${t.country ? esc(t.country) : '<span class="muted">País no especificado</span>'}</div>
        </div>
      </div>
      <div class="teamCardStats">
        <div class="miniStat"><b>${totals.titles}</b><span>Títulos</span></div>
        <div class="miniStat"><b>${totals.wins}</b><span>Victorias</span></div>
        <div class="miniStat"><b>${totals.podiums}</b><span>Podios</span></div>
        <div class="miniStat"><b>${totals.points}</b><span>Puntos</span></div>
      </div>
      <div style="margin-top:12px">
        <div class="muted small" style="margin-bottom:6px;font-weight:600">Pilotos oficiales:</div>
        <div class="teamDriverPills">${driverPills || '<span class="muted small">Sin pilotos asignados</span>'}</div>
      </div>
      <div class="toolbar" style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;gap:8px">
        <button class="btn secondary" style="font-size:12px;padding:5px 12px" onclick="event.stopPropagation();showTeamProfile('${t.id}')">Ver perfil ›</button>
        <button class="btn secondary" style="font-size:12px;padding:5px 12px" onclick="event.stopPropagation();${isAdmin ? `editTeam('${t.id}')` : `loginForm()`}" title="${isAdmin ? 'Editar equipo y pilotos' : 'Iniciar sesión como admin para editar'}">✏️ Editar</button>
      </div>
    </div>`;
  }).join('');
}

function showTeamProfile(teamId){
  let t = team(teamId);
  if(!t) return;
  let totals = teamHistoricalTotals(teamId);
  let activeSeasonId = db.activeSeason;
  let s = db.seasons.find(x => x.id === activeSeasonId);

  let currentDrivers = getTeamOfficialDrivers(teamId);
  if(!currentDrivers.length && s?.driverIds){
    currentDrivers = (s.driverIds || [])
      .map(did => driver(did))
      .filter(d => d && getTeamForDriverInSeason(d.id, activeSeasonId)?.id === teamId);
  }
  currentDrivers = sortTeamDriversByPerformance(currentDrivers, teamId);

  let teamDriverStatsMap = {};
  db.races.forEach(r => {
    let res = normalizeRaceResults(r);
    res.forEach(x => {
      if(x.teamId === teamId){
        if(!teamDriverStatsMap[x.driverId]){
          teamDriverStatsMap[x.driverId] = { starts: 0, wins: 0, podiums: 0, points: 0, poles: 0, seasons: new Set() };
        }
        teamDriverStatsMap[x.driverId].starts++;
        teamDriverStatsMap[x.driverId].points += x.points;
        if(Number(x.position) === 1) teamDriverStatsMap[x.driverId].wins++;
        if(Number(x.position) <= 3) teamDriverStatsMap[x.driverId].podiums++;
        if(x.pole) teamDriverStatsMap[x.driverId].poles++;
        if(r.seasonId) teamDriverStatsMap[x.driverId].seasons.add(r.seasonId);
      }
    });
  });

  let historicalDriversList = Object.keys(teamDriverStatsMap)
    .map(did => ({ driver: driver(did), stats: teamDriverStatsMap[did] }))
    .filter(x => x.driver)
    .sort((a, b) => b.stats.points - a.stats.points || b.stats.wins - a.stats.wins);

  let seasonsHistory = db.seasons.map(season => {
    if(season.champType === 'individual') return null;
    let st = teamStatsFor(teamId, season.id);
    if(st.starts === 0) return null;
    let tStandings = teamStandings(season.id);
    let rank = tStandings.findIndex(x => x.id === teamId) + 1;
    let isChamp = isSeasonComplete(season.id) && rank === 1;
    return { season, stats: st, rank, isChamp };
  }).filter(Boolean);

  let raceHistory = [];
  db.races.forEach(r => {
    let res = normalizeRaceResults(r);
    let teamRes = res.filter(x => x.teamId === teamId);
    if(teamRes.length > 0){
      let trk = db.tracks.find(tr => tr.id === r.trackId);
      raceHistory.push({
        race: r,
        track: trk,
        results: teamRes
      });
    }
  });
  raceHistory.sort((a, b) => b.race.date.localeCompare(a.race.date) || String(b.race.id).localeCompare(String(a.race.id)));

  let logoHtml = t.logo 
    ? `<img src="${esc(t.logo)}" class="teamHeroLogo" alt="${esc(t.name)}" onerror="this.outerHTML='<div class=&quot;teamHeroLogo fallback&quot;>${esc(initials(t.name))}</div>'">`
    : `<div class="teamHeroLogo fallback">${esc(initials(t.name))}</div>`;

  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <div class="modalScroll">
      <div class="teamProfileHero">
        ${logoHtml}
        <div class="teamHeroInfo">
          <div class="eyebrow">Escudería Oficial</div>
          <h2 class="teamHeroName">${esc(t.name)}</h2>
          <div class="teamHeroCountry">${t.country ? esc(t.country) : '<span class="muted">País no especificado</span>'}</div>
          ${t.bio ? `<p class="teamHeroBio">${esc(t.bio)}</p>` : '<p class="muted small" style="margin-top:6px">Sin descripción registrada.</p>'}
          <div style="margin-top:10px">
            <button class="btn secondary" style="font-size:12px;padding:5px 12px" onclick="${isAdmin ? `editTeam('${t.id}')` : `loginForm()`}">
              ✏️ Editar Escudería y Pilotos
            </button>
          </div>
        </div>
      </div>

      <!-- 7 Estadísticas Clave -->
      <h3 style="margin:20px 0 10px">📊 Estadísticas Acumuladas</h3>
      <div class="teamStatsGrid">
        <div class="card"><div class="statLabel">🏆 Campeonatos</div><div class="statValue" style="color:var(--gold)">${totals.titles}</div></div>
        <div class="card"><div class="statLabel">🥇 Victorias</div><div class="statValue">${totals.wins}</div></div>
        <div class="card"><div class="statLabel">🥈🥉 Podios</div><div class="statValue">${totals.podiums}</div></div>
        <div class="card"><div class="statLabel">🟢 Poles</div><div class="statValue">${totals.poles}</div></div>
        <div class="card"><div class="statLabel">📈 Puntos Totales</div><div class="statValue" style="color:var(--accent2)">${totals.points}</div></div>
        <div class="card"><div class="statLabel">🏁 Carreras</div><div class="statValue">${totals.races}</div></div>
        <div class="card"><div class="statLabel">📅 Temporadas</div><div class="statValue">${totals.seasons}</div></div>
      </div>

      <!-- Pilotos Oficiales -->
      <div class="teamDriversSection" style="margin-top:24px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px">
          <h3 style="margin:0;font-size:18px">👤 Pilotos Oficiales</h3>
          ${isAdmin && currentDrivers.length ? `
            <div class="teamBossAdminBar" style="display:flex;align-items:center;gap:8px;background:#FEF7E6;border:1px solid rgba(182,106,19,0.35);padding:5px 10px;border-radius:8px">
              <span style="font-size:11px;font-weight:900;color:var(--gold)">👑 Cargo Jefe de Equipo:</span>
              <select id="selTeamProfileBoss" style="font-size:11px;padding:3px 8px;border-radius:6px;font-weight:700;cursor:pointer" onchange="setTeamBoss('${t.id}', this.value)">
                <option value="">-- Sin Jefe Asignado --</option>
                ${currentDrivers.map((d, i) => `
                  <option value="${d.id}" ${t.bossDriverId === d.id ? 'selected' : ''}>
                    ${i === 0 ? 'Primer Piloto' : (i === 1 ? 'Segundo Piloto' : `${i + 1}.º Piloto`)}: ${esc(d.name)}
                  </option>
                `).join('')}
              </select>
            </div>
          ` : ''}
        </div>
        ${currentDrivers.length ? `
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px">
            ${currentDrivers.map((d, idx) => {
              let cats = getDriverCategories(d.id);
              let teamSt = getDriverStatsInTeam(d.id, teamId);
              let isBoss = Boolean(t.bossDriverId && d.id === t.bossDriverId);
              let bossBadge = isBoss ? '<span class="teamBossBadge">🏆 JEFE DE EQUIPO</span>' : '';
              let roleText = idx === 0 ? 'Primer Piloto' : (idx === 1 ? 'Segundo Piloto' : `${idx + 1}.º Piloto`);
              let roleBadge = `<span class="teamPilotRoleBadge ${idx === 0 ? 'p1' : (idx === 1 ? 'p2' : 'other')}">${roleText}</span>`;
              let adminToggleBtn = isAdmin ? `
                <button class="btn ${isBoss ? 'danger' : 'secondary'}" style="font-size:10px;padding:3px 8px;border-radius:6px;white-space:nowrap;margin-left:auto;${isBoss ? '' : 'border-color:rgba(255,215,0,0.4);color:#ffd778'}" onclick="event.stopPropagation();setTeamBoss('${t.id}', '${isBoss ? '' : d.id}')" title="${isBoss ? 'Quitar cargo de Jefe de Equipo' : 'Asignar como Jefe de Equipo'}">
                  ${isBoss ? '✕ Quitar Jefe' : '👑 Asignar Jefe'}
                </button>
              ` : '';
              return `<div class="teamDriverCardItem ${isBoss ? 'isTeamBoss' : ''}" onclick="profile('${d.id}')" title="Ver perfil de ${esc(d.name)}">
                ${avatar(d, 'avatar')}
                <div style="flex:1;overflow:hidden">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <b>${esc(d.name)}</b>
                    ${driverNumberBadge(d)}
                    ${roleBadge}
                    ${bossBadge}
                  </div>
                  <div class="muted small" style="margin-top:2px">
                    ${cats.map(c => getCategoryBadge(c)).join(' ')} · ${teamSt.points} pts con el equipo (${teamSt.starts} carr. · ${teamSt.wins} vict.)
                  </div>
                </div>
                ${adminToggleBtn}
                <div class="subtle" style="margin-left:6px">›</div>
              </div>`;
            }).join('')}
          </div>
        ` : '<div class="empty">No hay pilotos asignados oficialmente a este equipo.</div>'}
      </div>

      <!-- Rivalidad entre Compañeros -->
      <div id="teamRivalrySection" style="margin-top:28px">
        <div id="teamRivalryContainer">
          ${renderTeammateRivalryHtml(teamId)}
        </div>
      </div>

      <!-- Pilotos Históricos (con estadísticas mientras corrían para este equipo) -->
      <div class="teamDriversSection" style="margin-top:24px">
        <h3 style="margin:0 0 4px">📜 Historial de Pilotos en el Equipo</h3>
        <p class="muted small" style="margin:0 0 10px">Estadísticas obtenidas exclusivamente mientras defendían los colores de ${esc(t.name)}. Haz clic en cualquier piloto para ver su perfil general.</p>
        ${historicalDriversList.length ? `
          <div class="tableWrap">
            <table>
              <thead>
                <tr>
                  <th>Piloto</th>
                  <th style="text-align:center">Salidas</th>
                  <th style="text-align:center">Victorias</th>
                  <th style="text-align:center">Podios</th>
                  <th style="text-align:center">Poles</th>
                  <th style="text-align:center">Puntos</th>
                </tr>
              </thead>
              <tbody>
                ${historicalDriversList.map(item => `
                  <tr style="cursor:pointer" onclick="profile('${item.driver.id}')" title="Ver perfil de ${esc(item.driver.name)}">
                    <td>
                      <div class="driverMini">
                        ${avatar(item.driver, 'avatar')}
                        <div>
                          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap"><b>${esc(item.driver.name)}</b>${driverNumberBadge(item.driver)}</div>
                          <span class="rankTop">${esc(item.driver.country || '')}</span>
                        </div>
                      </div>
                    </td>
                    <td style="text-align:center">${item.stats.starts}</td>
                    <td style="text-align:center;font-weight:700">${item.stats.wins}</td>
                    <td style="text-align:center">${item.stats.podiums}</td>
                    <td style="text-align:center">${item.stats.poles}</td>
                    <td style="text-align:center;font-weight:900;color:var(--accent2)">${item.stats.points}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<div class="empty">Todavía no hay carreras registradas con pilotos representando a este equipo.</div>'}
      </div>

      <!-- Historial de Campeonatos -->
      <div style="margin-top:24px">
        <h3 style="margin:0 0 10px">🏆 Historial de Campeonatos</h3>
        ${seasonsHistory.length ? `
          <div style="display:grid;gap:10px">
            ${seasonsHistory.map(sh => `
              <div class="card" style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-left:4px solid ${sh.isChamp ? '#ffd778' : '#344052'}">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                    <b style="font-size:15px">${esc(sh.season.name)}</b>
                    ${getCategoryBadge(sh.season.category)}
                    ${sh.isChamp ? '<span class="championTag">🏆 CAMPEÓN DE EQUIPOS</span>' : ''}
                  </div>
                  <div class="muted small" style="margin-top:3px">
                    ${esc(sh.season.year || '')} · ${sh.stats.starts} carreras · ${sh.stats.wins} victorias · ${sh.stats.podiums} podios · ${sh.stats.points} pts
                  </div>
                </div>
                <div style="font-size:22px;font-weight:900;color:${sh.rank === 1 ? '#ffd778' : sh.rank === 2 ? '#d6dde6' : sh.rank === 3 ? '#d89b68' : '#8f9aaa'}">
                  #${sh.rank || '—'}
                </div>
              </div>
            `).join('')}
          </div>
        ` : '<div class="empty">No ha participado en campeonatos de equipos todavía.</div>'}
      </div>

      <!-- Historial de Carreras -->
      <div style="margin-top:24px">
        <h3 style="margin:0 0 10px">🏁 Historial de Carreras</h3>
        ${raceHistory.length ? `
          <div style="display:grid;gap:8px">
            ${raceHistory.slice(0,getTeamHistoryLimit(teamId)).map(rh => {
              let finList = rh.results.map(x => {
                let d = driver(x.driverId);
                return `${esc(d?.name || 'Piloto')}: <b>P${x.position}</b> (${x.points} pts${x.pole ? ' · Pole' : ''})`;
              }).join(' &nbsp;|&nbsp; ');
              return `<div class="card" style="padding:10px 14px">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
                  <div>
                    <b>${esc(rh.race.name)}</b>
                    <span class="muted small"> · ${fmt(rh.race.date)} · 🏁 ${esc(rh.track?.name || 'Pista')}</span>
                  </div>
                  <div class="small">${finList}</div>
                </div>
              </div>`;
            }).join('')}
          </div>
          ${raceHistory.length>getTeamHistoryLimit(teamId)?`<button class="btn secondary" style="margin-top:10px" onclick="showMoreTeamHistory('${teamId}')">VER 5 MÁS</button>`:''}
        ` : '<div class="empty">No hay eventos registrados para este equipo todavía.</div>'}
      </div>
    </div>
  `);
}

let teammateRivalryState = {}; // teamId -> { pilotAId, pilotBId, cat }

function setTeammateRivalryCategory(teamId, cat){
  if(!teammateRivalryState[teamId]) teammateRivalryState[teamId] = {};
  teammateRivalryState[teamId].cat = cat;
  updateTeammateRivalryDom(teamId);
}

function setTeammateRivalryPilots(teamId, pA, pB){
  if(!teammateRivalryState[teamId]) teammateRivalryState[teamId] = {};
  teammateRivalryState[teamId].pilotAId = pA;
  teammateRivalryState[teamId].pilotBId = pB;
  updateTeammateRivalryDom(teamId);
}

function updateTeammateRivalryDom(teamId){
  let el = document.getElementById('teamRivalryContainer');
  if(!el) return;
  let st = teammateRivalryState[teamId] || {};
  el.innerHTML = renderTeammateRivalryHtml(teamId, st.pilotAId, st.pilotBId, st.cat);
}

function renderTeammateRivalryHtml(teamId, pAId, pBId, catFilter){
  let t = team(teamId);
  if(!t) return '';
  let teamDrivers = sortTeamDriversByPerformance(getTeamOfficialDrivers(teamId), teamId);
  if(teamDrivers.length < 2){
    return `
      <div class="rivalryHeader">
        <div>
          <div class="eyebrow" style="color:var(--accent)">Duelo Interno Oficial</div>
          <h3 style="margin:2px 0 0">⚔️ Rivalidad entre Compañeros</h3>
          <p class="muted small" style="margin:2px 0 0">Comparativa oficial exclusiva entre pilotos de la escudería respetando categorías</p>
        </div>
      </div>
      <div class="card" style="text-align:center;padding:24px 16px;background:#F6F8FB;border:1px solid var(--border);border-radius:12px">
        <div style="font-size:32px;margin-bottom:8px">⚔️</div>
        <h3 style="margin:0 0 6px">Se necesitan al menos 2 pilotos</h3>
        <p class="muted small" style="max-width:460px;margin:0 auto 14px">
          Para ver la comparativa de estadísticas y enfrentamientos de compañeros de escudería, asigna al menos dos pilotos a <b>${esc(t.name)}</b> desde el botón Editar.
        </p>
        <button class="btn secondary" style="font-size:12px;padding:6px 14px" onclick="${isAdmin ? `editTeam('${teamId}')` : `loginForm()`}">
          ✏️ Asignar pilotos a la escudería
        </button>
      </div>`;
  }

  let idA = pAId || teamDrivers[0].id;
  let idB = pBId || teamDrivers[1].id;
  if(idA === idB){
    idB = teamDrivers.find(d => d.id !== idA)?.id || teamDrivers[1].id;
  }
  let dA = driver(idA) || teamDrivers[0];
  let dB = driver(idB) || teamDrivers[1];

  let catsA = getDriverCategories(dA.id);
  let catsB = getDriverCategories(dB.id);
  let allCats = Array.from(new Set([...catsA, ...catsB]));
  let activeCat = catFilter || 'all';

  // Calculate statistics for both drivers exclusively while competing for this team
  let startsA = 0, winsA = 0, podiumsA = 0, polesA = 0, pointsA = 0, bestPosA = 999, posSumA = 0;
  let startsB = 0, winsB = 0, podiumsB = 0, polesB = 0, pointsB = 0, bestPosB = 999, posSumB = 0;
  let h2hRaces = 0, h2hWinsA = 0, h2hWinsB = 0, h2hTies = 0;

  db.races.forEach(r => {
    let rCat = r.category || getSeasonCategory(r.seasonId);
    if(activeCat !== 'all' && rCat !== activeCat) return;

    let res = normalizeRaceResults(r);
    let resA = res.find(x => x.driverId === dA.id && x.teamId === teamId);
    let resB = res.find(x => x.driverId === dB.id && x.teamId === teamId);

    if(resA){
      startsA++;
      pointsA += resA.points;
      if(Number(resA.position) === 1) winsA++;
      if(Number(resA.position) <= 3) podiumsA++;
      if(resA.pole) polesA++;
      bestPosA = Math.min(bestPosA, Number(resA.position));
      posSumA += Number(resA.position);
    }
    if(resB){
      startsB++;
      pointsB += resB.points;
      if(Number(resB.position) === 1) winsB++;
      if(Number(resB.position) <= 3) podiumsB++;
      if(resB.pole) polesB++;
      bestPosB = Math.min(bestPosB, Number(resB.position));
      posSumB += Number(resB.position);
    }
    // Direct encounters in the exact same race and category for this team
    if(resA && resB){
      h2hRaces++;
      if(Number(resA.position) < Number(resB.position)) h2hWinsA++;
      else if(Number(resB.position) < Number(resA.position)) h2hWinsB++;
      else h2hTies++;
    }
  });

  let avgPosA = startsA ? (posSumA / startsA).toFixed(1) : '—';
  let avgPosB = startsB ? (posSumB / startsB).toFixed(1) : '—';
  let effA = startsA ? Math.round((podiumsA / startsA) * 100) : 0;
  let effB = startsB ? Math.round((podiumsB / startsB) * 100) : 0;
  let bestPosStrA = bestPosA === 999 ? '—' : `P${bestPosA}`;
  let bestPosStrB = bestPosB === 999 ? '—' : `P${bestPosB}`;

  const cmpRow = (valA, valB, label, inverse = false, suffix = '') => {
    let numA = typeof valA === 'number' ? valA : parseFloat(valA) || 0;
    let numB = typeof valB === 'number' ? valB : parseFloat(valB) || 0;
    let winA = false, winB = false;

    if(valA !== '—' && valB !== '—'){
      if(inverse){
        if(numA > 0 && numB > 0){
          winA = numA < numB;
          winB = numB < numA;
        } else if(numA > 0) winA = true;
        else if(numB > 0) winB = true;
      } else {
        winA = numA > numB;
        winB = numB > numA;
      }
    } else if(valA !== '—') winA = true;
    else if(valB !== '—') winB = true;

    return `
      <tr>
        <td class="rivalryVal left ${winA ? 'rivalryWinner' : ''}">${valA}${suffix}</td>
        <td class="rivalryLabel">${label}</td>
        <td class="rivalryVal right ${winB ? 'rivalryWinner' : ''}">${valB}${suffix}</td>
      </tr>`;
  };

  const barRow = (valA, valB, label) => {
    let max = Math.max(valA, valB) || 1;
    let pctA = Math.round((valA / max) * 100);
    let pctB = Math.round((valB / max) * 100);
    return `
      <div class="rivalryBarWrapper">
        <div class="rivalryBarRow">
          <div class="rivalryBarVal left ${valA > valB ? 'rivalryWinner' : ''}">${valA}</div>
          <div class="rivalryBarTrack"><div class="rivalryBarFill left" style="width:${pctA}%"></div></div>
          <div class="rivalryBarLabel">${label}</div>
          <div class="rivalryBarTrack"><div class="rivalryBarFill right" style="width:${pctB}%"></div></div>
          <div class="rivalryBarVal right ${valB > valA ? 'rivalryWinner' : ''}">${valB}</div>
        </div>
      </div>`;
  };

  let sameCategory = catsA.some(c => catsB.includes(c));
  let isDifferentCategories = !sameCategory;

  let categoryNoticeHtml = '';
  if(isDifferentCategories){
    categoryNoticeHtml = `
      <div class="rivalryNoticeCard">
        <div style="font-size:22px">ℹ️</div>
        <div class="small" style="color:#93c5fd;line-height:1.4">
          <b>Compañeros en Distintas Categorías:</b> ${esc(dA.name)} compite en <b>${catsA.map(categoryLabel).join('/')||'GTS'}</b> y ${esc(dB.name)} compite en <b>${catsB.map(categoryLabel).join('/')||'GTP'}</b>. Ambos puntúan para <b>${esc(t.name)}</b>, pero sus resultados y clasificaciones de carrera se registran con total independencia para no mezclar categorías oficiales.
        </div>
      </div>`;
  }

  let catTabsHtml = '';
  if(allCats.length > 1){
    catTabsHtml = `
      <div class="rivalryCatTabs">
        <button class="rivalryCatBtn ${activeCat==='all'?'active':''}" onclick="setTeammateRivalryCategory('${teamId}','all')">🌐 Global</button>
        ${allCats.map(c => `<button class="rivalryCatBtn ${activeCat===c?'active':''}" onclick="setTeammateRivalryCategory('${teamId}','${c}')">${getCategoryBadge(c)}</button>`).join('')}
      </div>`;
  }

  let pilotSelectorHtml = '';
  if(teamDrivers.length > 2){
    pilotSelectorHtml = `
      <div style="display:flex;justify-content:center;gap:12px;margin-bottom:14px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:6px">
          <span class="small muted">Piloto 1:</span>
          <select style="font-size:12px;padding:4px 8px" onchange="setTeammateRivalryPilots('${teamId}', this.value, '${dB.id}')">
            ${teamDrivers.map((d, i) => `<option value="${d.id}" ${d.id===dA.id?'selected':''}>${esc(d.name)}${i===0?' [Primer Piloto]':(i===1?' [Segundo Piloto]':'')}${t.bossDriverId===d.id?' (🏆 Jefe)':''}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <span class="small muted">Piloto 2:</span>
          <select style="font-size:12px;padding:4px 8px" onchange="setTeammateRivalryPilots('${teamId}', '${dA.id}', this.value)">
            ${teamDrivers.map((d, i) => `<option value="${d.id}" ${d.id===dB.id?'selected':''}>${esc(d.name)}${i===0?' [Primer Piloto]':(i===1?' [Segundo Piloto]':'')}${t.bossDriverId===d.id?' (🏆 Jefe)':''}</option>`).join('')}
          </select>
        </div>
      </div>`;
  }

  let indexA = teamDrivers.findIndex(d => d.id === dA.id);
  let indexB = teamDrivers.findIndex(d => d.id === dB.id);
  let isBossA = Boolean(t.bossDriverId && dA.id === t.bossDriverId);
  let isBossB = Boolean(t.bossDriverId && dB.id === t.bossDriverId);
  let roleLabelA = indexA === 0 ? 'PRIMER PILOTO' : (indexA === 1 ? 'SEGUNDO PILOTO' : `${indexA + 1}.º PILOTO`);
  let roleLabelB = indexB === 0 ? 'PRIMER PILOTO' : (indexB === 1 ? 'SEGUNDO PILOTO' : `${indexB + 1}.º PILOTO`);
  let roleClsA = indexA === 0 ? 'p1' : (indexA === 1 ? 'p2' : 'other');
  let roleClsB = indexB === 0 ? 'p1' : (indexB === 1 ? 'p2' : 'other');

  return `
    <div class="rivalryHeader">
      <div>
        <div class="eyebrow" style="color:var(--accent)">Duelo Interno Oficial</div>
        <h3 style="margin:2px 0 0;font-size:18px">⚔️ Rivalidad entre Compañeros</h3>
        <p class="muted small" style="margin:2px 0 0">Comparativa oficial exclusiva entre pilotos de ${esc(t.name)}</p>
      </div>
      ${catTabsHtml}
    </div>

    ${pilotSelectorHtml}

    <div class="rivalryPilotsGrid">
      <!-- PILOTO A -->
      <div class="rivalryPilotCard" onclick="profile('${dA.id}')" style="cursor:pointer" title="Ver perfil de ${esc(dA.name)}">
        <div class="rivalryRoleHeader">
          <div class="rivalryRoleBadge ${roleClsA}">${roleLabelA}</div>
          ${isBossA ? '<div class="rivalryBossBadgeWrap"><span class="teamBossBadge">🏆 JEFE DE EQUIPO</span></div>' : ''}
        </div>
        <div class="rivalryPilotAvatarWrap">
          ${avatar(dA, 'rivalryPilotAvatar')}
        </div>
        <div class="rivalryPilotName">${esc(dA.name)}</div>
        <div class="rivalryPilotMeta">
          <span>${dA.country ? esc(dA.country) : ''}</span>
          <span>${catsA.map(c => getCategoryBadge(c)).join(' ')}</span>
        </div>
      </div>

      <!-- VS CENTER -->
      <div class="rivalryVsCenter">
        <div class="rivalryVsBadge">VS</div>
        ${h2hRaces > 0 ? `
          <div class="rivalryVsScore">${h2hWinsA} - ${h2hWinsB}</div>
          <div class="rivalryVsSub">${h2hRaces} duelo${h2hRaces===1?'':'s'} en pista</div>
        ` : `
          <div class="rivalryVsSub" style="text-align:center;padding:2px 8px;background:rgba(255,255,255,0.05);border-radius:6px">
            ${isDifferentCategories ? 'Categorías distintas' : 'Sin duelos directos'}
          </div>
        `}
      </div>

      <!-- PILOTO B -->
      <div class="rivalryPilotCard" onclick="profile('${dB.id}')" style="cursor:pointer" title="Ver perfil de ${esc(dB.name)}">
        <div class="rivalryRoleHeader">
          <div class="rivalryRoleBadge ${roleClsB}">${roleLabelB}</div>
          ${isBossB ? '<div class="rivalryBossBadgeWrap"><span class="teamBossBadge">🏆 JEFE DE EQUIPO</span></div>' : ''}
        </div>
        <div class="rivalryPilotAvatarWrap">
          ${avatar(dB, 'rivalryPilotAvatar')}
        </div>
        <div class="rivalryPilotName">${esc(dB.name)}</div>
        <div class="rivalryPilotMeta">
          <span>${dB.country ? esc(dB.country) : ''}</span>
          <span>${catsB.map(c => getCategoryBadge(c)).join(' ')}</span>
        </div>
      </div>
    </div>

    ${categoryNoticeHtml}

    <!-- TABLA COMPARATIVA ESTADÍSTICA -->
    <div class="rivalryTableWrap">
      <table class="rivalryTable">
        <thead>
          <tr>
            <th style="text-align:right">${esc(dA.name)}</th>
            <th style="text-align:center">Comparativa Estadística</th>
            <th style="text-align:left">${esc(dB.name)}</th>
          </tr>
        </thead>
        <tbody>
          ${cmpRow(startsA, startsB, 'Carreras Disputadas')}
          ${cmpRow(winsA, winsB, 'Victorias')}
          ${cmpRow(podiumsA, podiumsB, 'Podios')}
          ${cmpRow(polesA, polesB, 'Poles')}
          ${cmpRow(bestPosStrA, bestPosStrB, 'Mejor Posición', true)}
          ${cmpRow(pointsA, pointsB, 'Puntos Acumulados')}
          ${cmpRow(avgPosA, avgPosB, 'Promedio de Posición', true)}
          ${cmpRow(effA, effB, 'Efectividad (Podios/Carrera)', false, '%')}
          <tr>
            <td class="rivalryVal left ${h2hWinsA > h2hWinsB ? 'rivalryWinner' : ''}">${h2hRaces ? h2hWinsA : '0'}</td>
            <td class="rivalryLabel">Duelos Directos Ganados</td>
            <td class="rivalryVal right ${h2hWinsB > h2hWinsA ? 'rivalryWinner' : ''}">${h2hRaces ? h2hWinsB : '0'}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- BARRAS COMPARATIVAS -->
    <div style="padding:4px 8px 10px">
      ${barRow(pointsA, pointsB, 'Puntos en el equipo')}
      ${barRow(winsA, winsB, 'Victorias')}
      ${barRow(podiumsA, podiumsB, 'Podios')}
    </div>
  `;
}

function renderRanking(){
  if(!isSectionVisible('ranking'))return;
  renderRankScopeBar();
  const el=document.getElementById('rankingList');
  if(!el)return;
  if(currentRankTab==='teams'){
    let teams=teamHallRanking();
    if(currentRankScope==='org'&&OrgLib&&currentOrgId()!=='ALL'){
      const orgTeamIds=new Set(OrgLib.getOrganizationTeams(db,currentOrgId()).map(t=>t.id));
      teams=teams.filter(t=>orgTeamIds.has(t.id));
    }
    el.innerHTML=teams.length?`<div style="display:grid;gap:10px">${teams.map((t,i)=>{
      const topCls=i===0?'top1':(i===1?'top2':(i===2?'top3':''));
      return `<div class="hallCard teamHallCard ${topCls}" onclick="showTeamProfile('${t.id}')"><div class="hallPosBadge ${topCls}">#${i+1}</div>${t.logo?`<img src="${esc(t.logo)}" class="avatar">`:`<div class="avatar avatarFallback">${esc(initials(t.name))}</div>`}<div><h3>${esc(t.name)}</h3><span>${t._t.titles} títulos · ${t._t.wins} victorias · ${t._t.podiums} podios · ${t._t.points} puntos</span></div><div class="hallRatingBox"><div class="hallRating">${t._rating}<span class="subtle">/99</span></div><div class="subtle">TEAM RATING</div></div></div>`;
    }).join('')}</div>`:'<div class="empty">No hay equipos con resultados oficiales en esta selección.</div>';
    return;
  }

  // Scope: Competitive Class across multiclass championships (GTS / MASTER / PRO/AM / custom)
  if(currentRankScope==='class'){
    const targetCls=String(currentRankClass||'GTS');
    const mcSeasons=db.seasons.filter(s=>isMulticlassSeason(s)&&getSeasonClasses(s).includes(targetCls));
    const statsByDriver=new Map();
    mcSeasons.forEach(s=>{
      const cst=classStandings(s.id,targetCls);
      const champ=classChampionOf(s.id,targetCls);
      cst.forEach(entry=>{
        if(!entry._s.starts)return;
        if(!statsByDriver.has(entry.id)){
          statsByDriver.set(entry.id,{driver:driver(entry.id),points:0,starts:0,wins:0,podiums:0,poles:0,titles:0});
        }
        const agg=statsByDriver.get(entry.id);
        agg.points+=entry._s.points||0;
        agg.starts+=entry._s.starts||0;
        agg.wins+=entry._s.wins||0;
        agg.podiums+=entry._s.podiums||0;
        agg.poles+=entry._s.poles||0;
        if(champ&&champ.id===entry.id)agg.titles++;
      });
    });
    const list=Array.from(statsByDriver.values())
      .filter(x=>x.driver)
      .sort((a,b)=>b.titles-a.titles||b.points-a.points||b.wins-a.wins||b.podiums-a.podiums||a.driver.name.localeCompare(b.driver.name));
    el.innerHTML=list.length?`<div style="display:grid;gap:10px">${list.map((item,i)=>{
      const d=item.driver;
      const topCls=i===0?'top1':(i===1?'top2':(i===2?'top3':''));
      const genRt=ratingFor(d,'general');
      return `<div class="hallCard ${topCls}" onclick="profile('${d.id}')" style="cursor:pointer;display:grid;grid-template-columns:72px minmax(0,1fr) auto;align-items:center;gap:16px;padding:16px 18px">
        <div class="hallPosBadge ${topCls}">#${i+1}</div>
        <div class="hallTop">${avatar(d)}<div><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:18px">${esc(d.name)}</b>${driverNumberBadge(d)}<span class="pill" style="font-weight:900">🎯 Clase ${esc(targetCls)}</span></div><div class="muted small">${esc(d.team||'')}${d.country?' · '+esc(d.country):''}</div><div class="hallMeta"><span class="pill">${item.titles} título${item.titles===1?'':'s'} clase</span><span class="pill">${item.wins} victoria${item.wins===1?'':'s'}</span><span class="pill">${item.podiums} podio${item.podiums===1?'':'s'}</span><span class="pill">${item.starts} salida${item.starts===1?'':'s'}</span><span class="pill"><b>${item.points} pts clase</b></span></div></div></div>
        <div class="hallRatingBox"><div class="hallRating">${genRt}<span class="subtle">/99</span></div><div class="subtle">OVR GENERAL</div></div>
      </div>`;
    }).join('')}</div>`:`<div class="empty">Todavía no hay resultados registrados en la clase competitiva <b>${esc(targetCls)}</b>.</div>`;
    return;
  }

  let r=historicalRanking(currentRankTab);
  if(currentRankScope==='org'&&OrgLib&&currentOrgId()!=='ALL'){
    const orgDriverIds=new Set(OrgLib.getOrganizationDrivers(db,currentOrgId()).map(d=>d.id));
    r=r.filter(d=>orgDriverIds.has(d.id));
  }else if(currentRankScope==='discipline'&&OrgLib){
    const discId=currentRankDiscipline||'miniz';
    const discDriverIds=new Set();
    db.seasons.filter(s=>(s.disciplineId||'miniz')===discId).forEach(s=>{
      (s.driverIds||[]).forEach(did=>discDriverIds.add(did));
    });
    db.races.forEach(rc=>{
      const s=db.seasons.find(ss=>ss.id===rc.seasonId);
      if(s&&(s.disciplineId||'miniz')===discId){
        (rc.results||rc.grid||[]).forEach(x=>{const did=typeof x==='string'?x:x?.driverId;if(did)discDriverIds.add(did);});
      }
    });
    if(discId==='miniz'){
      db.drivers.filter(d=>Number(d.career?.starts||0)>0).forEach(d=>discDriverIds.add(d.id));
    }
    r=r.filter(d=>discDriverIds.has(d.id));
  }
  let displayList=r;
  el.innerHTML=displayList.length?`
  <div style="display:grid;gap:10px">
  ${displayList.map((d,i)=>{
    let cats=getDriverParticipatingCategories(d.id);
    let catBadges=cats.map(c=>getCategoryBadge(c)).join(' ');
    let bd=ratingBreakdownFor(d,currentRankTab);
    let bonusVal=Math.round((bd.championBonus||0)*10)/10;
    let bonusTxt=bonusVal>0?` · +${bonusVal} 🏆`:'';
    let topCls=i===0?'top1':(i===1?'top2':(i===2?'top3':''));
    let titleAttr=currentRankTab==='general'
      ?`Jerarquía Global RACECORE: Base ${Math.round(bd.baseScore||0)}${bonusVal>0?` + ${bonusVal} por títulos ponderados`:''}`
      :`Rating Oficial ${categoryLabel(currentRankTab)}: Base ${Math.round(bd.baseScore||0)}${bonusVal>0?` + ${bonusVal} por títulos`:''} (${bd.starts||d._t.starts||0} salidas)`;
    return `<div class="hallCard ${topCls}" onclick="profile('${d.id}')" style="cursor:pointer;display:grid;grid-template-columns:72px minmax(0,1fr) auto;align-items:center;gap:16px;padding:16px 18px">
      <div class="hallPosBadge ${topCls}">#${i+1}</div>
      <div class="hallTop">${avatar(d)}<div><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:18px">${esc(d.name)}</b>${driverNumberBadge(d)}${catBadges}</div><div class="muted small">${d.nickname?'@'+esc(d.nickname)+' · ':''}${esc(d.team||'')}${d.country?' · '+esc(d.country):''}</div><div class="hallMeta"><span class="pill">${d._t.titles} título${d._t.titles===1?'':'s'}</span><span class="pill">${d._t.wins} victoria${d._t.wins===1?'':'s'}</span><span class="pill">${d._t.podiums} podio${d._t.podiums===1?'':'s'}</span><span class="pill">${d._t.starts} salida${d._t.starts===1?'':'s'}</span></div></div></div>
      <div class="hallRatingBox" title="${esc(titleAttr)}"><div class="hallRating">${d._rating}<span class="subtle">/99</span></div><div class="subtle">${currentRankTab==='general'?'OVR GENERAL':esc(categoryLabel(currentRankTab))+' RATING'}</div>${bonusVal>0?`<div class="subtle" style="font-size:10px;color:#B66A13">Base ${Math.round(bd.baseScore||0)}${bonusTxt}</div>`:''}</div>
    </div>`;
  }).join('')}
  </div>`:`<div class="empty">No hay pilotos registrados con participación en esta selección del Hall of Fame.</div>`;
}
function renderAdminFinishedSeasons(){
  let el=document.getElementById('adminFinishedSeasons');
  if(!el)return;
  let q=(document.getElementById('adminFinishedSeasonSearch')?.value||'').trim().toLowerCase();
  let finished=db.seasons.filter(s=>isSeasonComplete(s.id)||Boolean(s.archived));
  if(!finished.length){
    el.innerHTML='<div class="empty">No hay campeonatos finalizados ni archivados en el archivo histórico.</div>';
    return;
  }
  let filtered=q?finished.filter(s=>(s.name+' '+(s.year||'')+' '+(s.category||'')+' '+categoryLabel(s.category)+' '+(s.archived?'archivado':'')).toLowerCase().includes(q)):finished;
  if(!filtered.length){
    el.innerHTML=`<div class="empty">No se encontró ningún campeonato finalizado o archivado que coincida con "${esc(q)}".</div>`;
    return;
  }
  el.innerHTML=`<div class="adminChampTableWrap"><table class="adminChampTable"><thead><tr><th>Campeonato Histórico</th><th>Estado</th><th>Pilotos</th><th style="text-align:right">Acciones</th></tr></thead><tbody>`+
  filtered.map(x=>{
    let done=db.races.filter(r=>r.seasonId===x.id).length;
    let champ=championOf(x.id);
    let status=getSeasonStatus(x);
    let pCount=(x.driverIds||[]).length;
    let isActive=x.id===db.activeSeason;
    let catBadge=getSeasonCategoryBadgesHtml(x);
    return `<tr>
      <td>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          ${getSeasonOrgBadgeHtml(x,{compact:true})}
          <b style="font-size:15px">${esc(x.name)}</b>
          ${isActive?'<span class="statusBadge activa">ACTIVA</span>':''}
          ${x.archived?'<span class="statusBadge archivado">📦 ARCHIVADO</span>':''}
          ${catBadge}
          ${champ?`<span class="championTag" title="Campeón">${isMulticlassSeason(x)?'🏆 General: ':'🏆 '}${esc(champ.name)}</span>`:''}
        </div>
        <div class="muted small" style="margin-top:3px">
          ${esc(x.year||'Año no especificado')} · ${esc(getSeasonCategoryLabelText(x))} · ${done}/${x.rounds||'?'} rondas completadas
        </div>
      </td>
      <td>
        <span class="statusBadge ${status.cls}">${status.icon} ${status.text}</span>
      </td>
      <td>
        <span class="pill" style="font-weight:700">👤 ${pCount} participantes</span>
      </td>
      <td style="text-align:right">
        <div class="toolbar" style="justify-content:flex-end;margin:0">
          <button class="btn green" style="padding:6px 11px;font-size:12px" onclick="activateSeason('${x.id}')">Usar</button>
          <button class="btn secondary" style="padding:6px 11px;font-size:12px" onclick="editSeason('${x.id}')">Editar</button>
          <button class="btn secondary ${x.archived?'seasonUnarchiveBtn':'seasonArchiveBtn'}" style="padding:6px 11px;font-size:12px" onclick="toggleArchiveSeason('${x.id}')">${x.archived?'♻️ Desarchivar':'📦 Archivar'}</button>
          ${db.seasons.length>1?`<button class="btn danger" style="padding:6px 11px;font-size:12px" onclick="deleteSeason('${x.id}')">Eliminar</button>`:''}
        </div>
      </td>
    </tr>`;
  }).join('')+`</tbody></table></div>`;
}

function syncRaceSeasonRounds(){
  let sId=document.getElementById('raceSeason')?.value||db.activeSeason;
  let s=db.seasons.find(x=>x.id===sId);
  let roundSel=document.getElementById('raceRoundSelect');
  if(!roundSel)return;
  if(!s){
    roundSel.innerHTML='<option value="">Selecciona un campeonato primero</option>';
    return;
  }
  let roundsTotal=Number(s.rounds)||8;
  let sRaces=db.races.filter(r=>r.seasonId===s.id);
  let html=`<option value="">-- Seleccionar ronda de ${esc(s.name)} --</option>`;
  for(let i=1;i<=roundsTotal;i++){
    let existing=sRaces.find(r=>Number(r.round)===i||(r.name&&r.name.toLowerCase().includes('ronda '+i)));
    let scheduled=(s.schedule||[]).find(e=>Number(e.round)===i);
    let statusText=existing?'(Ya registrada)':(scheduled?'(Programada)':'(Disponible)');
    html+=`<option value="Ronda ${i} — ${esc(s.name)}" data-round="${i}">Ronda ${i} — ${esc(s.name)} ${statusText}</option>`;
  }
  roundSel.innerHTML=html;
}

function applyRaceRoundSelect(el){
  if(!el?.value)return;
  let nameInput=document.getElementById('raceName');
  if(nameInput)nameInput.value=el.value;
  const opt=el.options?.[el.selectedIndex];
  const rMatch=String(el.value).match(/Ronda\s*(\d+)/i);
  const roundNum=Number(opt?.dataset?.round||rMatch?.[1])||null;
  el.dataset.roundNumber=roundNum?String(roundNum):'';
  const sId=document.getElementById('raceSeason')?.value||db.activeSeason;
  const s=db.seasons.find(x=>x.id===sId);
  if(s&&roundNum){
    const sched=(s.schedule||[]).find(e=>Number(e.round)===roundNum);
    if(sched){
      const tEl=document.getElementById('raceTrack');
      if(tEl&&sched.trackId)tEl.value=sched.trackId;
      const dEl=document.getElementById('raceDate');
      if(dEl&&sched.date)dEl.value=sched.date;
      if(typeof loadRaceGridFromScheduleOrSeason==='function'){
        loadRaceGridFromScheduleOrSeason(s.id,roundNum,true);
      }
    }
  }
}

function loadRaceGridFromScheduleOrSeason(seasonIdOverride=null,roundOverride=null,onlyIfEmpty=false){
  const sId=seasonIdOverride||document.getElementById('raceSeason')?.value||db.activeSeason;
  const s=db.seasons.find(x=>x.id===sId);
  const editor=document.getElementById('gridEditor');
  if(!s||!editor)return;
  if(onlyIfEmpty){
    const hasSelected=[...editor.querySelectorAll('.gridDriver')].some(sel=>Boolean(sel.value));
    if(hasSelected)return;
  }
  const rSel=document.getElementById('raceRoundSelect');
  const rMatch=String(rSel?.value||document.getElementById('raceName')?.value||'').match(/Ronda\s*(\d+)/i);
  const roundNum=Number(roundOverride||rSel?.dataset?.roundNumber||rMatch?.[1])||null;
  const sched=roundNum?(s.schedule||[]).find(e=>Number(e.round)===roundNum):null;
  const isMulti=isMulticlassSeason(s);

  let entries=[];
  if(sched&&Array.isArray(sched.qualifying)&&sched.qualifying.length){
    entries=sched.qualifying
      .slice()
      .sort((a,b)=>(Number(a.position)||999)-(Number(b.position)||999))
      .map(q=>({
        driverId:q.driverId,
        classId:q.classId||(isMulti?getDriverClassInSeason(q.driverId,s):''),
        pole:Number(q.position)===1,
        qualifyingPosition:Number(q.position)||null
      }));
  }else if(sched&&Array.isArray(sched.confirmedDriverIds)&&sched.confirmedDriverIds.length){
    entries=sched.confirmedDriverIds.filter(did=>driver(did)).map(did=>({
      driverId:did,
      classId:isMulti?getDriverClassInSeason(did,s):'',
      pole:false,
      qualifyingPosition:null
    }));
  }else{
    entries=getSeasonDrivers(s.id).map(d=>({
      driverId:d.id,
      classId:isMulti?getDriverClassInSeason(d.id,s):'',
      pole:false,
      qualifyingPosition:null
    }));
  }
  if(!entries.length){
    if(!onlyIfEmpty)alert('Este campeonato todavía no tiene pilotos inscritos ni clasificación cargada.');
    return;
  }
  editor.innerHTML='';
  entries.forEach(item=>{
    addGridRow(item.driverId,'','',item.pole,false,'',item.classId,item.pole,false,0,item.qualifyingPosition);
  });
}

function jumpToRecordRaceFromSchedule(seasonId,round){
  const s=db.seasons.find(x=>x.id===seasonId);
  if(!s)return;
  if(db.activeSeason!==seasonId){
    db.activeSeason=seasonId;
    selectedPublicSeasonId=seasonId;
  }
  navigateAdmin('sport','results');
  const rSelSeason=document.getElementById('raceSeason');
  if(rSelSeason){
    rSelSeason.value=seasonId;
    syncRaceSeasonDrivers();
  }
  const rRound=document.getElementById('raceRoundSelect');
  if(rRound){
    const opt=[...rRound.options].find(o=>Number(o.dataset?.round)===Number(round)||String(o.value).includes(`Ronda ${round} `));
    if(opt){
      rRound.value=opt.value;
      applyRaceRoundSelect(rRound);
    }
  }
  loadRaceGridFromScheduleOrSeason(seasonId,round,false);
}

function renderAdminRaces(){
  let sId=document.getElementById('raceSeason')?.value||db.activeSeason;
  let s=db.seasons.find(x=>x.id===sId);
  let el=document.getElementById('adminRaces');
  let titleEl=document.getElementById('adminRacesTitle');
  let subEl=document.getElementById('adminRacesSubtitle');
  if(titleEl&&s)titleEl.textContent=`Rondas de ${s.name} [${categoryLabel(s.category||'GT')}]`;
  if(subEl&&s)subEl.textContent=`Mostrando exclusivamente las rondas de este campeonato (${categoryLabel(s.category||'GT')})`;
  if(!el)return;
  if(!s){
    el.innerHTML='<p class="muted">Selecciona un campeonato para ver sus rondas.</p>';
    return;
  }
  let q=(document.getElementById('adminRaceRoundSearch')?.value||'').trim().toLowerCase();
  let races=db.races.filter(r=>r.seasonId===s.id);
  if(q){
    races=races.filter(r=>r.name.toLowerCase().includes(q)||(r.notes||'').toLowerCase().includes(q));
  }
  let sorted=races.slice().sort((x,y)=>y.date.localeCompare(x.date));
  el.innerHTML=sorted.length?sorted.map(r=>raceCard(r,true)).join(''):(q?`<p class="muted">No se encontraron rondas que coincidan con "${esc(q)}" en este campeonato.</p>`:'<p class="muted">No hay eventos registrados en este campeonato.</p>');
}

let adminCategoryView='all';
let adminCategoryOrgFilter='ALL';
function setAdminCategoryView(view){
  adminCategoryView=view||'all';
  document.getElementById('btnCatViewAll')?.classList.toggle('active',adminCategoryView==='all');
  document.getElementById('btnCatViewActive')?.classList.toggle('active',adminCategoryView==='active');
  document.getElementById('btnCatViewArchived')?.classList.toggle('active',adminCategoryView==='archived');
  renderAdminCategories();
}
function setAdminCategoryOrgFilter(orgId){
  adminCategoryOrgFilter=orgId||'ALL';
  renderAdminCategories();
}
function renderCategorySwatches(containerId,pickerId,hexId,previewFnName){
  const el=document.getElementById(containerId);
  if(!el)return;
  el.innerHTML=(CategoriesLib.QUICK_COLOR_SWATCHES||[]).map(hex=>`<button type="button" class="catSwatchBtn" style="background:${hex}" title="${hex}" onclick="var p=document.getElementById('${pickerId}');var h=document.getElementById('${hexId}');if(p)p.value='${hex}';if(h)h.value='${hex}';${previewFnName}();"></button>`).join('');
}
function syncNewCatColorFromPicker(val){
  const norm=CategoriesLib.normalizeHexColor(val);
  const hexEl=document.getElementById('newCatColorHex');
  if(hexEl)hexEl.value=norm;
  previewNewCategory();
}
function syncNewCatColorFromHex(val){
  if(CategoriesLib.isValidHexColor(val)){
    const picker=document.getElementById('newCatColor');
    if(picker)picker.value=CategoriesLib.normalizeHexColor(val);
  }
  previewNewCategory();
}
function syncNewCatWeight(val){
  const w=CategoriesLib.normalizeCompetitiveWeight(val,CategoriesLib.DEFAULT_CUSTOM_COMPETITIVE_WEIGHT);
  const rangeEl=document.getElementById('newCatWeightRange');
  const numEl=document.getElementById('newCatWeight');
  if(rangeEl)rangeEl.value=w;
  if(numEl)numEl.value=w;
  previewNewCategory();
}
function syncEditCatWeight(val){
  const w=CategoriesLib.normalizeCompetitiveWeight(val,CategoriesLib.DEFAULT_CUSTOM_COMPETITIVE_WEIGHT);
  const rangeEl=document.getElementById('editCatWeightRange');
  const numEl=document.getElementById('editCatWeight');
  if(rangeEl)rangeEl.value=w;
  if(numEl)numEl.value=w;
  previewEditCategory();
}
function previewNewCategory(){
  const el=document.getElementById('newCatPreview');
  const name=document.getElementById('newCatName')?.value.trim()||'Nueva Categoría';
  const acronym=(document.getElementById('newCatAcronym')?.value.trim()||'CAT').toUpperCase();
  const orgId=document.getElementById('newCatOrg')?.value?.trim()||'';
  const orgObj=(orgId&&OrgLib)?OrgLib.getOrganization(db,orgId):null;
  const rawHex=document.getElementById('newCatColorHex')?.value||document.getElementById('newCatColor')?.value||'#a855f7';
  const color=CategoriesLib.normalizeHexColor(rawHex);
  const w=CategoriesLib.normalizeCompetitiveWeight(document.getElementById('newCatWeight')?.value,CategoriesLib.DEFAULT_CUSTOM_COMPETITIVE_WEIGHT);
  const engine=window.MiniZRDRatingEngine;
  const maxW=Math.max(CategoriesLib.getMaxCategoryCompetitiveWeight(db),w);
  const band=engine?.getGlobalTierBand?engine.getGlobalTierBand(w,maxW):null;
  const hintEl=document.getElementById('newCatWeightHint');
  if(hintEl&&band)hintEl.textContent=`Rango global: ${Math.round(band.floor)}–${band.maxGlobalWithTitles}/99 · Nivel ${w}/100`;
  if(el)el.innerHTML=`${orgObj?`<span class="adminCatOrgPill">🏢 ${esc(orgObj.acronym||orgObj.name)}</span> `:''}<span class="catBadge dynamicCatBadge" style="${CategoriesLib.buildCategoryStyleVars({color})}">${esc(acronym)}</span> <span class="muted small">${esc(name)} · ⚖️ ${w}/100</span>`;
}
function syncEditCatColorFromPicker(val){
  const norm=CategoriesLib.normalizeHexColor(val);
  const hexEl=document.getElementById('editCatColorHex');
  if(hexEl)hexEl.value=norm;
  previewEditCategory();
}
function syncEditCatColorFromHex(val){
  if(CategoriesLib.isValidHexColor(val)){
    const picker=document.getElementById('editCatColor');
    if(picker)picker.value=CategoriesLib.normalizeHexColor(val);
  }
  previewEditCategory();
}
function previewEditCategory(){
  const el=document.getElementById('editCatPreview');
  const name=document.getElementById('editCatName')?.value.trim()||'Categoría';
  const acronym=(document.getElementById('editCatAcronym')?.value.trim()||'CAT').toUpperCase();
  const rawHex=document.getElementById('editCatColorHex')?.value||document.getElementById('editCatColor')?.value||'#3b82f6';
  const color=CategoriesLib.normalizeHexColor(rawHex);
  const w=CategoriesLib.normalizeCompetitiveWeight(document.getElementById('editCatWeight')?.value,CategoriesLib.DEFAULT_CUSTOM_COMPETITIVE_WEIGHT);
  const engine=window.MiniZRDRatingEngine;
  const maxW=Math.max(CategoriesLib.getMaxCategoryCompetitiveWeight(db),w);
  const band=engine?.getGlobalTierBand?engine.getGlobalTierBand(w,maxW):null;
  const hintEl=document.getElementById('editCatWeightHint');
  if(hintEl&&band)hintEl.textContent=`Rango global: ${Math.round(band.floor)}–${band.maxGlobalWithTitles}/99 · Nivel ${w}/100`;
  if(el)el.innerHTML=`<span class="catBadge dynamicCatBadge" style="${CategoriesLib.buildCategoryStyleVars({color})}">${esc(acronym)}</span> <span class="muted small">${esc(name)} · ⚖️ ${w}/100</span>`;
}
function suggestAcronymFromName(name,maxLen=12){
  const clean=String(name||'').trim();
  if(!clean)return '';
  const words=clean.split(/\s+/).filter(Boolean);
  if(words.length===1)return words[0].toUpperCase().slice(0,maxLen);
  const hasSlashOrNumber=words.some(w=>/\d|\//.test(w));
  if(hasSlashOrNumber){
    return words.map(w=>/\d|\//.test(w)?w.toUpperCase():w.slice(0,3).toUpperCase()).join(' ').slice(0,maxLen);
  }
  return words.map(w=>w.length<=3?w.toUpperCase():w[0].toUpperCase()).join('').slice(0,maxLen);
}
function autoSuggestCategoryAcronym(){
  const nameEl=document.getElementById('newCatName');
  const acroEl=document.getElementById('newCatAcronym');
  if(!nameEl||!acroEl)return;
  if(acroEl.dataset.manual==='true'&&acroEl.value.trim())return;
  acroEl.value=suggestAcronymFromName(nameEl.value,16);
  if(!acroEl.value)delete acroEl.dataset.manual;
}
function autoSuggestOrgAcronym(){
  const nameEl=document.getElementById('newOrgName');
  const acroEl=document.getElementById('newOrgAcronym');
  if(!nameEl||!acroEl)return;
  if(acroEl.dataset.manual==='true'&&acroEl.value.trim())return;
  acroEl.value=suggestAcronymFromName(nameEl.value,16);
  if(!acroEl.value)delete acroEl.dataset.manual;
}
function renderAdminCategories(){
  const listEl=document.getElementById('adminCategoriesList');
  const orgs=(Array.isArray(db.organizations)&&db.organizations.length?db.organizations:[OrgLib?.DEFAULT_MINIZRD_ORG].filter(Boolean));
  const curOrg=currentOrgId();
  const newCatOrgEl=document.getElementById('newCatOrg');
  if(newCatOrgEl){
    const prevVal=newCatOrgEl.value;
    const defaultVal=(prevVal&&orgs.some(o=>o.id===prevVal))
      ? prevVal
      : (curOrg!=='ALL'&&orgs.some(o=>o.id===curOrg)?curOrg:'');
    newCatOrgEl.innerHTML=`<option value="">🏢 Seleccionar organización (Obligatoria)...</option>`+
      orgs.filter(o=>!o.archived||o.id===defaultVal).map(o=>`<option value="${esc(o.id)}" ${o.id===defaultVal?'selected':''}>🏢 ${esc(o.name)} (${esc(o.acronym)})</option>`).join('');
    newCatOrgEl.value=defaultVal;
  }
  const filterOrgEl=document.getElementById('adminCatOrgFilter');
  if(filterOrgEl){
    if(adminCategoryOrgFilter!=='ALL'&&!orgs.some(o=>o.id===adminCategoryOrgFilter))adminCategoryOrgFilter='ALL';
    filterOrgEl.innerHTML=`<option value="ALL" ${adminCategoryOrgFilter==='ALL'?'selected':''}>🌐 Todas las organizaciones</option>`+
      orgs.map(o=>`<option value="${esc(o.id)}" ${o.id===adminCategoryOrgFilter?'selected':''}>🏢 ${esc(o.name)} (${getOrgCategoryObjects(o.id,true).length})</option>`).join('');
    filterOrgEl.value=adminCategoryOrgFilter;
  }
  renderCategorySwatches('newCatSwatches','newCatColor','newCatColorHex','previewNewCategory');
  previewNewCategory();
  if(!listEl)return;
  const catQ=(document.getElementById('adminCatSearch')?.value||'').trim().toLowerCase();
  const cats=getOrgCategoryObjects(adminCategoryOrgFilter,true).filter(c=>{
    if(adminCategoryView==='active'&&c.archived)return false;
    if(adminCategoryView==='archived'&&!c.archived)return false;
    if(catQ){
      const orgName=getCategoryOrgObj(c)?.name||'';
      return `${c.name||''} ${c.acronym||''} ${orgName}`.toLowerCase().includes(catQ);
    }
    return true;
  });
  if(!cats.length){
    const orgFilterObj=(adminCategoryOrgFilter!=='ALL'&&OrgLib)?OrgLib.getOrganization(db,adminCategoryOrgFilter):null;
    const orgHint=orgFilterObj?` para ${esc(orgFilterObj.name)}`:'';
    listEl.innerHTML=`<div class="empty">${adminCategoryView==='archived'?`No hay categorías archivadas${orgHint}.`:`No hay categorías registradas${orgHint}. Crea una arriba seleccionando su organización.`}</div>`;
    return;
  }
  const engine=window.MiniZRDRatingEngine;
  const maxW=CategoriesLib.getMaxCategoryCompetitiveWeight(db);
  listEl.innerHTML=cats.map(cat=>{
    const usage=CategoriesLib.getCategoryUsage(db,cat.id);
    const hasUsage=usage.total>0;
    const w=CategoriesLib.getCategoryCompetitiveWeight(db,cat.id);
    const band=engine?.getGlobalTierBand?engine.getGlobalTierBand(w,maxW):{maxGlobalWithTitles:99};
    const catOrg=getCategoryOrgObj(cat);
    const orgPillHtml=catOrg
      ? `<span class="adminCatOrgPill" title="Organización propietaria">${catOrg.logo?`<img src="${esc(catOrg.logo)}" alt="${esc(catOrg.name)}" onerror="this.style.display='none'">`:'🏢'} ${esc(catOrg.name)}</span>`
      : '';
    return `<div class="adminCatCard ${cat.archived?'archived':''}" style="--cat-color:${esc(cat.color||'#3b82f6')}">
      <div class="adminCatInfo">
        <div class="adminCatTitleRow">
          ${orgPillHtml}
          ${getCategoryBadge(cat.id)}
          <b>${esc(cat.name)}</b>
          ${cat.archived?'<span class="catArchivedPill">ARCHIVADA</span>':''}
          <span class="pill" style="font-size:10px;color:var(--gold);border-color:rgba(182,106,19,.35);background:#FEF7E6">⚖️ Nivel Global: ${w}/100 (Tope ~${band.maxGlobalWithTitles}/99)</span>
          <span class="pill" style="font-size:10px;font-family:monospace">${esc(cat.color)}</span>
          <span class="subtle" style="font-size:10px">ID: ${esc(cat.id)}</span>
        </div>
        ${cat.description?`<div class="muted small">${esc(cat.description)}</div>`:''}
        <div class="adminCatUsagePills">
          <span class="pill" style="font-size:10px">🏆 ${usage.seasons} camp.</span>
          <span class="pill" style="font-size:10px">🏁 ${usage.races} carreras</span>
          <span class="pill" style="font-size:10px">👤 ${usage.drivers} pilotos</span>
          <span class="pill" style="font-size:10px">⏱️ ${usage.trackRecords} récords</span>
          <span class="pill" style="font-size:10px">📰 ${usage.news} noticias</span>
        </div>
      </div>
      <div class="toolbar" style="margin:0">
        <button type="button" class="btn secondary" style="padding:6px 11px;font-size:12px" onclick="editCategoryModal('${esc(cat.id)}')">Editar</button>
        <button type="button" class="btn secondary" style="padding:6px 11px;font-size:12px" onclick="toggleArchiveCategory('${esc(cat.id)}')">${cat.archived?'Reactivar':'Archivar'}</button>
        <button type="button" class="btn ${hasUsage?'secondary':'danger'}" style="padding:6px 11px;font-size:12px${hasUsage?';opacity:.7':''}" onclick="deleteCategory('${esc(cat.id)}')" title="${hasUsage?'Protegida: tiene registros históricos asociados':'Eliminar categoría sin historial'}">${hasUsage?'🔒 Protegida':'Eliminar'}</button>
      </div>
    </div>`;
  }).join('');
}
async function addCategory(){
  if(!isAdmin)return alert('Debes iniciar sesión como administrador.');
  const organizationId=document.getElementById('newCatOrg')?.value?.trim()||'';
  if(!organizationId||organizationId==='ALL'){
    return alert('Debes seleccionar obligatoriamente la organización a la que pertenece esta categoría.');
  }
  const name=document.getElementById('newCatName')?.value.trim()||'';
  const acronym=document.getElementById('newCatAcronym')?.value.trim()||'';
  const rawHex=document.getElementById('newCatColorHex')?.value||document.getElementById('newCatColor')?.value||'';
  const description=document.getElementById('newCatDesc')?.value.trim()||'';
  const rawWeight=document.getElementById('newCatWeight')?.value;
  const validation=CategoriesLib.validateCategoryInput(db,{name,acronym,color:rawHex,description,competitiveWeight:rawWeight,organizationId,requireOrganization:true});
  if(!validation.ok)return alert(validation.error);
  const id=CategoriesLib.createCategoryId();
  const prevCats=JSON.parse(JSON.stringify(db.categories||[]));
  const nextOrder=CategoriesLib.getAllCategories(db,true).length;
  db.categories=[...(db.categories||[]),{
    id,
    organizationId:validation.data.organizationId,
    name:validation.data.name,
    acronym:validation.data.acronym,
    color:validation.data.color,
    description:validation.data.description,
    competitiveWeight:validation.data.competitiveWeight,
    icon:'',
    className:'',
    archived:false,
    order:nextOrder
  }];
  refreshCategoryLookups();
  const saved=await save();
  if(!saved){
    db.categories=prevCats;
    refreshCategoryLookups();
    cacheCurrentDb('rollback-category');
    render();
    return;
  }
  if(document.getElementById('newCatName'))document.getElementById('newCatName').value='';
  if(document.getElementById('newCatAcronym')){document.getElementById('newCatAcronym').value='';delete document.getElementById('newCatAcronym').dataset.manual;}
  if(document.getElementById('newCatDesc'))document.getElementById('newCatDesc').value='';
  syncNewCatWeight(CategoriesLib.DEFAULT_CUSTOM_COMPETITIVE_WEIGHT);
  toggleAdminDrawer('drawerNewCategory',false);
  render();
  const orgName=OrgLib?.getOrganization(db,validation.data.organizationId)?.name||validation.data.organizationId;
  alert(`Categoría "${validation.data.name}" (${validation.data.acronym}) creada para ${orgName} y confirmada en Firebase.`);
}
function editCategoryModal(id){
  const cat=getAllCategoryObjects(true).find(c=>c.id===id);
  if(!cat)return;
  const usage=CategoriesLib.getCategoryUsage(db,cat.id);
  const w=CategoriesLib.getCategoryCompetitiveWeight(db,cat.id);
  const catOrgId=CategoriesLib.normalizeOrganizationId(cat.organizationId);
  const catOrgObj=getCategoryOrgObj(cat);
  const orgs=(Array.isArray(db.organizations)&&db.organizations.length?db.organizations:[OrgLib?.DEFAULT_MINIZRD_ORG].filter(Boolean));
  const orgFieldHtml=usage.total===0
    ? `<div style="margin-top:10px">
        <label class="small muted">Organización propietaria (editable solo sin historial)</label>
        <select id="editCatOrg" style="width:100%">
          ${orgs.map(o=>`<option value="${esc(o.id)}" ${o.id===catOrgId?'selected':''}>🏢 ${esc(o.name)} (${esc(o.acronym)})</option>`).join('')}
        </select>
      </div>`
    : `<div style="margin-top:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span class="small muted" style="font-weight:700">Organización propietaria:</span>
        <span class="adminCatOrgPill">🔒 ${esc(catOrgObj?.name||catOrgId)}</span>
        <span class="subtle" style="font-size:11px">(bloqueada para proteger ${usage.total} registro${usage.total===1?'':'s'} histórico${usage.total===1?'':'s'})</span>
      </div>`;
  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <div class="eyebrow">Edición de categoría</div>
    <h2 style="margin-top:4px">Editar ${esc(cat.acronym)}</h2>
    <p class="muted small">ID permanente: <code>${esc(cat.id)}</code> · Cambiar nombre, siglas, color o nivel competitivo recalcula automáticamente toda la plataforma sin perder historiales (${usage.total} referencias actuales).</p>
    ${orgFieldHtml}
    <div class="formrow" style="margin-top:12px">
      <div style="flex:1.5;min-width:200px">
        <label class="small muted">Nombre completo</label>
        <input id="editCatName" value="${esc(cat.name)}" oninput="previewEditCategory()">
      </div>
      <div style="flex:1;min-width:130px">
        <label class="small muted">Siglas</label>
        <input id="editCatAcronym" value="${esc(cat.acronym)}" maxlength="16" oninput="previewEditCategory()">
      </div>
    </div>
    <div class="catColorPickerRow">
      <div class="catColorInputGroup">
        <label class="small muted" for="editCatColor">Color oficial:</label>
        <input id="editCatColor" type="color" value="${esc(cat.color||'#3b82f6')}" oninput="syncEditCatColorFromPicker(this.value)">
        <input id="editCatColorHex" class="catHexInput" value="${esc(cat.color||'#3b82f6')}" maxlength="7" oninput="syncEditCatColorFromHex(this.value)">
      </div>
      <div id="editCatSwatches" class="catSwatches"></div>
      <div class="catPreviewBox">
        <span class="small muted">Vista previa:</span>
        <span id="editCatPreview"></span>
      </div>
    </div>
    <div class="catWeightRow">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
        <label class="small muted" for="editCatWeight" style="font-weight:800">⚖️ Nivel competitivo global (10–100):</label>
        <span id="editCatWeightHint" class="small muted"></span>
      </div>
      <div class="catWeightInputs">
        <input id="editCatWeightRange" type="range" min="10" max="100" value="${w}" oninput="syncEditCatWeight(this.value)">
        <input id="editCatWeight" class="catWeightNum" type="number" min="10" max="100" value="${w}" oninput="syncEditCatWeight(this.value)">
        <div class="catWeightPresets">
          <button type="button" class="catWeightPresetBtn" onclick="syncEditCatWeight(100)">Élite (100)</button>
          <button type="button" class="catWeightPresetBtn" onclick="syncEditCatWeight(78)">Alto (78)</button>
          <button type="button" class="catWeightPresetBtn" onclick="syncEditCatWeight(58)">Intermedio (58)</button>
          <button type="button" class="catWeightPresetBtn" onclick="syncEditCatWeight(43)">Formativo (43)</button>
        </div>
      </div>
    </div>
    <div style="margin-top:10px">
      <label class="small muted">Descripción (opcional)</label>
      <textarea id="editCatDesc" style="min-height:70px">${esc(cat.description||'')}</textarea>
    </div>
    <div class="toolbar" style="margin-top:16px;justify-content:flex-end">
      <button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button>
      <button type="button" class="btn" onclick="updateCategoryFromForm('${esc(cat.id)}')">💾 Guardar cambios</button>
    </div>
  `);
  renderCategorySwatches('editCatSwatches','editCatColor','editCatColorHex','previewEditCategory');
  previewEditCategory();
}
async function updateCategoryFromForm(id){
  if(!isAdmin)return alert('Debes iniciar sesión como administrador.');
  const cat=(db.categories||[]).find(c=>c.id===id);
  if(!cat)return;
  const name=document.getElementById('editCatName')?.value.trim()||'';
  const acronym=document.getElementById('editCatAcronym')?.value.trim()||'';
  const rawHex=document.getElementById('editCatColorHex')?.value||document.getElementById('editCatColor')?.value||cat.color;
  const description=document.getElementById('editCatDesc')?.value.trim()||'';
  const rawWeight=document.getElementById('editCatWeight')?.value;
  const currentOrgId=CategoriesLib.normalizeOrganizationId(cat.organizationId);
  const nextOrgId=document.getElementById('editCatOrg')?.value?.trim()||currentOrgId;
  const validation=nextOrgId===currentOrgId
    ? CategoriesLib.validateCategoryInput(db,{name,acronym,color:rawHex,description,competitiveWeight:rawWeight},id)
    : CategoriesLib.validateCategoryInput(db,{name,acronym,color:rawHex,description,competitiveWeight:rawWeight,organizationId:nextOrgId,requireOrganization:true},id);
  if(!validation.ok)return alert(validation.error);
  const prevSnapshot=JSON.parse(JSON.stringify(cat));
  cat.organizationId=validation.data.organizationId;
  cat.name=validation.data.name;
  cat.acronym=validation.data.acronym;
  cat.color=validation.data.color;
  cat.description=validation.data.description;
  cat.competitiveWeight=validation.data.competitiveWeight;
  refreshCategoryLookups();
  const saved=await save();
  if(!saved){
    Object.assign(cat,prevSnapshot);
    refreshCategoryLookups();
    cacheCurrentDb('rollback-category');
    render();
    return;
  }
  closeModal();
  render();
  alert(`Categoría "${cat.name}" (${cat.acronym}) actualizada en toda la aplicación.`);
}
async function toggleArchiveCategory(id){
  if(!isAdmin)return alert('Debes iniciar sesión como administrador.');
  const cat=(db.categories||[]).find(c=>c.id===id);
  if(!cat)return;
  if(!cat.archived&&CategoriesLib.getActiveCategoryIds(db).length<=1){
    return alert('Debe permanecer al menos una categoría activa en el sistema.');
  }
  const prev=!!cat.archived;
  cat.archived=!prev;
  refreshCategoryLookups();
  const saved=await save();
  if(!saved){
    cat.archived=prev;
    refreshCategoryLookups();
    cacheCurrentDb('rollback-category');
    render();
    return;
  }
  render();
}
async function deleteCategory(id){
  if(!isAdmin)return alert('Debes iniciar sesión como administrador.');
  const cat=(db.categories||[]).find(c=>c.id===id);
  if(!cat)return;
  const usage=CategoriesLib.getCategoryUsage(db,id);
  if(usage.total>0){
    return alert(`No se puede eliminar la categoría "${cat.acronym}" porque tiene registros históricos asociados (${usage.seasons} campeonatos, ${usage.races} carreras, ${usage.drivers} pilotos, ${usage.trackRecords} récords de pista, ${usage.news} noticias).\n\nUsa el botón "Archivar" para dejar de mostrarla en nuevas altas conservando todo el historial.`);
  }
  if(!cat.archived&&CategoriesLib.getActiveCategoryIds(db).length<=1){
    return alert('Debe permanecer al menos una categoría activa en el sistema.');
  }
  const confirmed=await confirmAdminPassword(
    `Eliminar categoría "${cat.acronym}"`,
    `Esta categoría no tiene registros históricos asociados. Ingresa la contraseña administrativa para eliminar "${cat.name}" de forma permanente.`
  );
  if(!confirmed)return;
  const prevCats=JSON.parse(JSON.stringify(db.categories||[]));
  db.categories=(db.categories||[]).filter(c=>c.id!==id);
  refreshCategoryLookups();
  const saved=await save({allowedDeletions:[`categories/${id}`]});
  if(!saved){
    db.categories=prevCats;
    refreshCategoryLookups();
    cacheCurrentDb('rollback-category');
    render();
    return;
  }
  render();
}

/* Gestión de Organizaciones, Ligas y Disciplinas (RACECORE) */
function renderOrgDriversChecklist(prefix, selectedIdsSet){
  const listEl=document.getElementById(prefix==='edit'?'editOrgDriversList':'newOrgDriversList');
  if(!listEl)return;
  const cbName=prefix==='edit'?'editOrgDriverCheck':'newOrgDriverCheck';
  const prevChecked=selectedIdsSet instanceof Set
    ? selectedIdsSet
    : new Set([...listEl.querySelectorAll(`input[name="${cbName}"]:checked`)].map(i=>i.value));
  const sortedDrivers=(db.drivers||[]).slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
  listEl.innerHTML=sortedDrivers.length?sortedDrivers.map(d=>{
    const isChecked=prevChecked.has(d.id);
    const searchKey=esc(`${d.name||''} ${d.team||''} ${d.number||''}`.toLowerCase());
    return `<label class="addPilotItem orgDriverCheckItem" data-driver-search="${searchKey}" style="font-size:12px"><input type="checkbox" name="${cbName}" value="${esc(d.id)}" ${isChecked?'checked':''} onchange="updateOrgDriversCount('${prefix}')">${avatar(d,'avatar')}<div style="overflow:hidden;text-overflow:ellipsis;flex:1"><b>${esc(d.name)}</b><div class="muted" style="font-size:10px">${esc(d.team||'Sin equipo')}${d.number?' · #'+esc(d.number):''}</div></div></label>`;
  }).join(''):'<span class="muted small">No hay pilotos registrados todavía.</span>';
  updateOrgDriversCount(prefix);
}

function updateOrgDriversCount(prefix){
  const cbName=prefix==='edit'?'editOrgDriverCheck':'newOrgDriverCheck';
  const countEl=document.getElementById(prefix==='edit'?'editOrgDriversCount':'newOrgDriversCount');
  if(!countEl)return;
  const n=document.querySelectorAll(`input[name="${cbName}"]:checked`).length;
  countEl.textContent=`(${n} seleccionado${n===1?'':'s'})`;
}

function toggleAllOrgDrivers(prefix, checked){
  const listEl=document.getElementById(prefix==='edit'?'editOrgDriversList':'newOrgDriversList');
  if(!listEl)return;
  const cbName=prefix==='edit'?'editOrgDriverCheck':'newOrgDriverCheck';
  listEl.querySelectorAll(`label.orgDriverCheckItem:not(.hidden) input[name="${cbName}"]`).forEach(cb=>{cb.checked=checked;});
  updateOrgDriversCount(prefix);
}

function filterOrgDriversList(prefix, query){
  const q=String(query||'').trim().toLowerCase();
  const listEl=document.getElementById(prefix==='edit'?'editOrgDriversList':'newOrgDriversList');
  if(!listEl)return;
  listEl.querySelectorAll('label.orgDriverCheckItem').forEach(lbl=>{
    const hay=lbl.dataset.driverSearch||'';
    lbl.classList.toggle('hidden',Boolean(q)&&!hay.includes(q));
  });
}

function renderAdminOrganizations(){
  if(!OrgLib)return;
  const discChecks=document.getElementById('newOrgDisciplinesCheckboxes');
  const allDiscs=db.disciplines||OrgLib.DEFAULT_DISCIPLINES;
  if(discChecks){
    const prev=new Set([...discChecks.querySelectorAll('input:checked')].map(i=>i.value));
    discChecks.innerHTML=allDiscs.map(d=>`<label class="newsCatCheckItem" style="--cat-color:${esc(d.color||'#E60012')}"><input type="checkbox" name="newOrgDisciplineCheck" value="${esc(d.id)}" ${prev.has(d.id)?'checked':''}> ${esc(d.icon||'🏁')} ${esc(d.name)}</label>`).join('');
  }
  renderOrgDriversChecklist('new');
  const isGlobalAdmin=getCurrentAdminAccess().isGlobalAdmin;
  const discList=document.getElementById('adminDisciplinesList');
  if(discList){
    discList.innerHTML=allDiscs.map(d=>`<span class="disciplineBadge" style="--disc-color:${esc(d.color||'#164FDB')}">${esc(d.icon||'🏁')} ${esc(d.name)} <small>(peso ${d.difficultyWeight})</small>${!d.builtin&&isGlobalAdmin?`<button type="button" class="discDeleteBtn" onclick="deleteDiscipline('${esc(d.id)}')" title="Eliminar disciplina ${esc(d.name)}">×</button>`:''}</span>`).join('');
  }
  const seasonDisc=document.getElementById('seasonDiscipline');
  if(seasonDisc){
    const targetSeasonOrgId=document.getElementById('seasonOrgSelect')?.value||(currentOrgId()==='ALL'?'org_minizrd':currentOrgId());
    const targetOrgObj=OrgLib.getOrganization(db,targetSeasonOrgId);
    const allowedIds=Array.isArray(targetOrgObj?.disciplines)&&targetOrgObj.disciplines.length?new Set(targetOrgObj.disciplines):null;
    const orgDiscs=allowedIds?allDiscs.filter(d=>allowedIds.has(d.id)):allDiscs;
    const list=orgDiscs.length?orgDiscs:allDiscs;
    const defDisc=targetOrgObj?.defaultDiscipline||list[0]?.id||'miniz';
    const curVal=list.some(d=>d.id===seasonDisc.value)?seasonDisc.value:defDisc;
    seasonDisc.innerHTML=list.map(d=>`<option value="${esc(d.id)}" ${d.id===curVal?'selected':''}>${esc(d.icon||'🏁')} ${esc(d.name)}</option>`).join('');
  }
  const orgListEl=document.getElementById('adminOrganizationsList');
  if(!orgListEl)return;
  const orgQ=(document.getElementById('adminOrgSearch')?.value||'').trim().toLowerCase();
  const orgs=(db.organizations||[]).filter(o=>!orgQ||`${o.name||''} ${o.acronym||''} ${o.country||''}`.toLowerCase().includes(orgQ));
  const curId=currentOrgId();
  orgListEl.innerHTML=orgs.map(o=>{
    const cCount=getOrgCategoryObjects(o.id,false).length;
    const sCount=OrgLib.getOrganizationSeasons(db,o.id,true).length;
    const dCount=OrgLib.getOrganizationDrivers(db,o.id).length;
    const discBadges=(o.disciplines||['miniz']).map(did=>getDisciplineBadge(did)).join(' ');
    const isStuckOnMiniZ=o.id!==OrgLib.DEFAULT_ORG_ID&&Array.isArray(o.disciplines)&&o.disciplines.length===1&&o.disciplines[0]==='miniz';
    const isAct=o.id===curId;
    const logoHtml=o.logo
      ? `<img src="${esc(o.logo)}" class="orgAdminLogo" alt="${esc(o.name)}" onerror="this.outerHTML='<div class=&quot;orgAdminLogo fallback&quot;>${esc(initials(o.name))}</div>'">`
      : `<div class="orgAdminLogo fallback">${esc(initials(o.name))}</div>`;
    return `<div class="adminOrgCard ${isAct?'is-active':''}">
      <div style="display:flex;align-items:center;gap:12px;flex:1;min-width:220px">
        ${logoHtml}
        <div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <b style="font-size:15px">${esc(o.name)}</b>
            <span class="pill" style="font-size:10px;font-weight:800">${esc(o.acronym)}</span>
            ${o.builtin?'<span class="statusBadge activa">OFICIAL BASE</span>':''}
            ${isAct?'<span class="statusBadge enCurso">ACTIVA</span>':''}
          </div>
          <div class="muted small" style="margin-top:2px">${esc(o.country||'País no especificado')} · ${cCount} categoría${cCount===1?'':'s'} · ${sCount} campeonato${sCount===1?'':'s'} · ${dCount} piloto${dCount===1?'':'s'}</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:5px">${discBadges}</div>
        </div>
      </div>
      <div class="toolbar" style="margin:0">
        <button type="button" class="btn green" style="padding:6px 11px;font-size:12px" onclick="setOrganization('${esc(o.id)}')">Usar</button>
        ${isStuckOnMiniZ&&canCurrentAdminEditOrg(o.id)?`<button type="button" class="btn secondary" style="padding:6px 11px;font-size:12px" onclick="createOwnDisciplineForOrg('${esc(o.id)}')" title="Crear una disciplina propia para ${esc(o.name)} y desvincularla de Mini-Z">🏁 Crear disciplina propia</button>`:''}
        ${canCurrentAdminEditOrg(o.id)?`<button type="button" class="btn secondary" style="padding:6px 11px;font-size:12px" onclick="editOrganizationModal('${esc(o.id)}')">Editar</button>`:''}
        ${!o.builtin&&isGlobalAdmin?`<button type="button" class="btn danger" style="padding:6px 11px;font-size:12px" onclick="deleteOrganization('${esc(o.id)}')">Eliminar</button>`:''}
      </div>
    </div>`;
  }).join('')||(orgQ?'<div class="empty">No hay organizaciones que coincidan con la búsqueda.</div>':'<div class="empty">No hay organizaciones registradas.</div>');
}

async function addOrganization(){
  if(!isAdmin||!OrgLib)return alert('Debes iniciar sesión como administrador.');
  const name=document.getElementById('newOrgName')?.value.trim()||'';
  const acronym=document.getElementById('newOrgAcronym')?.value.trim()||'';
  const country=document.getElementById('newOrgCountry')?.value.trim()||'';
  const description=document.getElementById('newOrgDesc')?.value.trim()||'';
  const admins=document.getElementById('newOrgAdmins')?.value.trim()||'';
  const newDisciplineName=document.getElementById('newOrgDisciplineName')?.value.trim()||'';
  const newDisciplineIcon=document.getElementById('newOrgDisciplineIcon')?.value.trim()||'🏁';
  const newDisciplineColor=document.getElementById('newOrgDisciplineColor')?.value||'#E60012';
  const disciplines=[...document.querySelectorAll('input[name="newOrgDisciplineCheck"]:checked')].map(el=>el.value);
  const selectedDriverIds=[...document.querySelectorAll('input[name="newOrgDriverCheck"]:checked')].map(el=>el.value);
  const logoFile=document.getElementById('newOrgLogoFile')?.files?.[0];
  const logo=logoFile?await fileToDataURL(logoFile):'';
  const rawClasses=(document.getElementById('newOrgClasses')?.value||'').split(/[,&]+/).map(s=>s.trim()).filter(Boolean);
  const palette=['#E60012','#a855f7','#164FDB','#0EA5E9','#10B981','#F59E0B'];
  const defaultClasses=rawClasses.length>=2?rawClasses.map((nm,i)=>({
    id:MulticlassLib?MulticlassLib.normalizeClassId(nm):nm.toUpperCase(),
    name:nm,
    acronym:nm.toUpperCase().slice(0,16),
    color:palette[i%palette.length],
    order:i
  })):undefined;
  const validation=OrgLib.validateOrganizationInput(db,{
    name,acronym,country,description,logo,disciplines,
    newDisciplineName,newDisciplineIcon,newDisciplineColor,
    admins,defaultClasses
  });
  if(!validation.ok)return alert(validation.error);
  const prevOrgs=JSON.parse(JSON.stringify(db.organizations||[]));
  const prevDisciplines=JSON.parse(JSON.stringify(db.disciplines||[]));
  const prevDriverState=new Map((db.drivers||[]).map(d=>[d.id,{
    organizationIds:Array.isArray(d.organizationIds)?[...d.organizationIds]:null,
    orgProfiles:d.orgProfiles?JSON.parse(JSON.stringify(d.orgProfiles)):undefined
  }]));
  if(!Array.isArray(db.disciplines))db.disciplines=[];
  if(validation.createdDiscipline){
    db.disciplines.push(validation.createdDiscipline);
  }
  if(!Array.isArray(db.organizations))db.organizations=[];
  db.organizations.push(validation.data);
  const newOrgId=validation.data.id;
  selectedDriverIds.forEach(did=>{
    const d=driver(did);
    if(d){
      const base=Array.isArray(d.organizationIds)&&d.organizationIds.length?d.organizationIds:[OrgLib.DEFAULT_ORG_ID];
      d.organizationIds=[...new Set([...base,newOrgId])];
      if(OrgLib.normalizeDriverOrgProfiles)OrgLib.normalizeDriverOrgProfiles(db,d,(_,cid)=>getCategoryOrgId(cid));
    }
  });
  const saved=await save();
  if(!saved){
    db.organizations=prevOrgs;
    db.disciplines=prevDisciplines;
    (db.drivers||[]).forEach(d=>{
      const snap=prevDriverState.get(d.id);
      if(snap){
        if(snap.organizationIds)d.organizationIds=snap.organizationIds;
        if(snap.orgProfiles!==undefined)d.orgProfiles=snap.orgProfiles;
        else delete d.orgProfiles;
      }
    });
    cacheCurrentDb('rollback-org');
    render();
    return;
  }
  ['newOrgName','newOrgAcronym','newOrgCountry','newOrgDesc','newOrgAdmins','newOrgClasses','newOrgLogoFile','newOrgDriverSearch','newOrgDisciplineName'].forEach(fid=>{const el=document.getElementById(fid);if(el){el.value='';delete el.dataset.manual;}});
  const discIconEl=document.getElementById('newOrgDisciplineIcon');if(discIconEl)discIconEl.value='🏁';
  const discColorEl=document.getElementById('newOrgDisciplineColor');if(discColorEl)discColorEl.value='#E60012';
  document.querySelectorAll('input[name="newOrgDisciplineCheck"]').forEach(cb=>{cb.checked=false;});
  document.querySelectorAll('input[name="newOrgDriverCheck"]').forEach(cb=>{cb.checked=false;});
  toggleAdminDrawer('drawerNewOrg',false);
  render();
  const discNames=validation.data.disciplines.map(did=>getDisciplineInfo(did).name).join(', ');
  alert(`Organización "${validation.data.name}" creada con la disciplina "${discNames}" y ${selectedDriverIds.length} piloto${selectedDriverIds.length===1?'':'s'} asignado${selectedDriverIds.length===1?'':'s'}.`);
}

function editOrganizationModal(id){
  if(!OrgLib)return;
  if(!isAdmin||!canCurrentAdminEditOrg(id))return alert('No tienes permisos administrativos para editar esta organización.');
  const org=(db.organizations||[]).find(o=>o.id===id);
  if(!org)return;
  const allDiscs=db.disciplines||OrgLib.DEFAULT_DISCIPLINES;
  const selDiscs=new Set(org.disciplines||['miniz']);
  const isStuckOnMiniZ=org.id!==OrgLib.DEFAULT_ORG_ID&&selDiscs.size===1&&selDiscs.has('miniz');
  const currentMembers=new Set(OrgLib.getOrganizationDrivers(db,org.id).map(d=>d.id));
  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <div class="eyebrow">RACECORE · Organización</div>
    <h2 style="margin-top:4px">Editar ${esc(org.name)}</h2>
    <div class="formrow" style="margin-top:12px">
      <input id="editOrgName" value="${esc(org.name)}" placeholder="Nombre oficial" style="flex:2">
      <input id="editOrgAcronym" value="${esc(org.acronym)}" maxlength="16" placeholder="Siglas" style="flex:1">
      <input id="editOrgCountry" value="${esc(org.country||'')}" placeholder="País" style="flex:1">
    </div>
    <div style="margin-top:10px">
      <label class="small muted">Descripción</label>
      <textarea id="editOrgDesc" style="min-height:70px">${esc(org.description||'')}</textarea>
    </div>
    <div style="margin-top:10px">
      <label class="small muted">Administradores (correos separados por coma)</label>
      <input id="editOrgAdmins" value="${esc((org.admins||[]).join(', '))}" placeholder="admin@liga.com, director@liga.com">
    </div>
    <div style="margin-top:10px">
      <div class="small muted" style="font-weight:800;margin-bottom:6px">Disciplinas deportivas habilitadas:</div>
      ${isStuckOnMiniZ?`<div id="editOrgMiniZWarn" class="orgDiscWarnBanner">
        <span>⚠️ <b>${esc(org.name)}</b> solo tiene vinculada la disciplina <b>Mini-Z</b>.</span>
        <button type="button" class="btn secondary" style="padding:5px 10px;font-size:12px" onclick="createOwnDisciplineForOrg('${esc(org.id)}',true)">🏁 Crear disciplina "${esc(org.name)}" y quitar Mini-Z</button>
      </div>`:''}
      <div id="editOrgDiscCheckboxes" class="newsCatCheckGrid">${allDiscs.map(d=>`<label class="newsCatCheckItem" style="--cat-color:${esc(d.color||'#E60012')}"><input type="checkbox" name="editOrgDiscCheck" value="${esc(d.id)}" ${selDiscs.has(d.id)?'checked':''}> ${esc(d.icon||'🏁')} ${esc(d.name)}</label>`).join('')}</div>
      <div class="orgInlineDiscRow">
        <input id="editOrgNewDiscName" placeholder="Crear nueva disciplina (ej. ${esc(org.name)}, RC 1/8, Turismo...)" style="flex:2;min-width:190px">
        <input id="editOrgNewDiscIcon" value="🏁" maxlength="4" style="max-width:64px" title="Icono">
        <input id="editOrgNewDiscColor" type="color" value="#E60012" style="width:44px;padding:3px" title="Color">
        <button type="button" class="btn secondary" style="padding:7px 11px;font-size:12px;white-space:nowrap" onclick="quickCreateDisciplineForEditOrg('${esc(org.id)}')">+ Crear y activar</button>
      </div>
    </div>
    <div class="initialDriversContainer" style="margin-top:12px">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
        <div>
          <span style="font-size:13px;font-weight:800">👥 Pilotos participantes de ${esc(org.name)} <span id="editOrgDriversCount" class="muted small">(${currentMembers.size} seleccionados)</span></span>
          <div class="muted small">Marca los pilotos registrados (incluidos los de Mini-Z) que participan en esta organización.</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn secondary" style="padding:4px 8px;font-size:11px" onclick="toggleAllOrgDrivers('edit',true)">Marcar todos</button>
          <button type="button" class="btn secondary" style="padding:4px 8px;font-size:11px" onclick="toggleAllOrgDrivers('edit',false)">Desmarcar todos</button>
        </div>
      </div>
      <input id="editOrgDriverSearch" class="search" style="max-width:100%;margin-bottom:8px" placeholder="Buscar piloto por nombre o equipo..." oninput="filterOrgDriversList('edit',this.value)">
      <div id="editOrgDriversList" class="initialDriversList"></div>
    </div>
    <div style="margin-top:10px">
      <label class="filePicker">📷 Cambiar logotipo oficial<input id="editOrgLogoFile" type="file" accept="image/*"></label>
    </div>
    <div class="toolbar" style="margin-top:16px;justify-content:flex-end">
      <button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button>
      <button type="button" class="btn" onclick="updateOrganizationFromForm('${esc(org.id)}')">💾 Guardar organización</button>
    </div>
  `);
  renderOrgDriversChecklist('edit',currentMembers);
}

async function quickCreateDisciplineForEditOrg(orgId){
  if(!isAdmin||!OrgLib)return alert('Debes iniciar sesión como administrador.');
  if(!canCurrentAdminEditOrg(orgId))return alert('No tienes permisos administrativos para editar esta organización.');
  const nameEl=document.getElementById('editOrgNewDiscName');
  const iconEl=document.getElementById('editOrgNewDiscIcon');
  const colorEl=document.getElementById('editOrgNewDiscColor');
  const name=nameEl?.value.trim()||'';
  const icon=iconEl?.value.trim()||'🏁';
  const color=colorEl?.value||'#E60012';
  const validation=OrgLib.validateDisciplineInput(db,{name,icon,color,difficultyWeight:80});
  if(!validation.ok)return alert(validation.error);

  const prevDisciplines=JSON.parse(JSON.stringify(db.disciplines||[]));
  if(!Array.isArray(db.disciplines))db.disciplines=[];
  db.disciplines.push(validation.data);
  const saved=await save();
  if(!saved){
    db.disciplines=prevDisciplines;
    cacheCurrentDb('rollback-disc');
    return;
  }

  const boxWrap=document.getElementById('editOrgDiscCheckboxes');
  if(boxWrap){
    const prevChecked=[...boxWrap.querySelectorAll('input[name="editOrgDiscCheck"]:checked')].map(el=>el.value);
    const shouldDropAutoMiniZ=orgId!==OrgLib.DEFAULT_ORG_ID&&prevChecked.length===1&&prevChecked[0]==='miniz';
    const nextChecked=new Set(shouldDropAutoMiniZ?[validation.data.id]:[...prevChecked,validation.data.id]);
    const allDiscs=db.disciplines||OrgLib.DEFAULT_DISCIPLINES;
    boxWrap.innerHTML=allDiscs.map(d=>`<label class="newsCatCheckItem" style="--cat-color:${esc(d.color||'#E60012')}"><input type="checkbox" name="editOrgDiscCheck" value="${esc(d.id)}" ${nextChecked.has(d.id)?'checked':''}> ${esc(d.icon||'🏁')} ${esc(d.name)}</label>`).join('');
    if(shouldDropAutoMiniZ){
      const warnEl=document.getElementById('editOrgMiniZWarn');
      if(warnEl)warnEl.remove();
    }
  }
  if(nameEl)nameEl.value='';
  if(iconEl)iconEl.value='🏁';
  renderAdminOrganizations();
  alert(`Disciplina "${validation.data.name}" creada y activada. Pulsa "💾 Guardar organización" para confirmar los cambios de la liga.`);
}

async function createOwnDisciplineForOrg(orgId, fromModal=false){
  if(!isAdmin||!OrgLib)return alert('Debes iniciar sesión como administrador.');
  if(!canCurrentAdminEditOrg(orgId))return alert('No tienes permisos administrativos para editar esta organización.');
  if(orgId===OrgLib.DEFAULT_ORG_ID)return;
  const org=(db.organizations||[]).find(o=>o.id===orgId);
  if(!org)return;

  const resolved=OrgLib.resolveOrganizationDisciplines(db,{
    orgName:org.name,
    orgAcronym:org.acronym,
    selectedDisciplines:[],
    editingId:org.id
  });
  if(!resolved.ok)return alert(resolved.error||'No se pudo crear la disciplina.');

  const prevOrgs=JSON.parse(JSON.stringify(db.organizations||[]));
  const prevDisciplines=JSON.parse(JSON.stringify(db.disciplines||[]));
  const prevSeasons=JSON.parse(JSON.stringify(db.seasons||[]));
  const prevTracks=JSON.parse(JSON.stringify(db.tracks||[]));

  if(!Array.isArray(db.disciplines))db.disciplines=[];
  if(resolved.createdDiscipline)db.disciplines.push(resolved.createdDiscipline);
  org.disciplines=resolved.disciplines;
  org.defaultDiscipline=resolved.defaultDiscipline;

  (db.seasons||[]).forEach(s=>{
    if(s&&s.organizationId===orgId&&(!s.disciplineId||s.disciplineId==='miniz'||s.disciplineId==='circuit')){
      s.disciplineId=org.defaultDiscipline;
    }
  });
  (db.tracks||[]).forEach(t=>{
    if(t&&t.organizationId===orgId&&(!t.disciplineId||t.disciplineId==='miniz'||t.disciplineId==='circuit')){
      t.disciplineId=org.defaultDiscipline;
    }
  });

  const saved=await save();
  if(!saved){
    db.organizations=prevOrgs;
    db.disciplines=prevDisciplines;
    db.seasons=prevSeasons;
    db.tracks=prevTracks;
    cacheCurrentDb('rollback-org');
    render();
    return;
  }
  if(fromModal)closeModal();
  render();
  const discName=getDisciplineInfo(org.defaultDiscipline).name;
  alert(`Disciplina "${discName}" creada y asignada a ${org.name} (desvinculada de Mini-Z).`);
}

async function updateOrganizationFromForm(id){
  if(!isAdmin||!OrgLib)return alert('Debes iniciar sesión como administrador.');
  if(!canCurrentAdminEditOrg(id))return alert('No tienes permisos administrativos para editar esta organización.');
  const org=(db.organizations||[]).find(o=>o.id===id);
  if(!org)return;
  const name=document.getElementById('editOrgName')?.value.trim()||'';
  const acronym=document.getElementById('editOrgAcronym')?.value.trim()||'';
  const country=document.getElementById('editOrgCountry')?.value.trim()||'';
  const description=document.getElementById('editOrgDesc')?.value.trim()||'';
  const admins=document.getElementById('editOrgAdmins')?.value.trim()||'';
  const newDisciplineName=document.getElementById('editOrgNewDiscName')?.value.trim()||'';
  const newDisciplineIcon=document.getElementById('editOrgNewDiscIcon')?.value.trim()||'🏁';
  const newDisciplineColor=document.getElementById('editOrgNewDiscColor')?.value||'#E60012';
  const disciplines=[...document.querySelectorAll('input[name="editOrgDiscCheck"]:checked')].map(el=>el.value);
  const selectedDriverSet=new Set([...document.querySelectorAll('input[name="editOrgDriverCheck"]:checked')].map(el=>el.value));
  const logoFile=document.getElementById('editOrgLogoFile')?.files?.[0];
  const logo=logoFile?await fileToDataURL(logoFile):(org.logo||'');
  const validation=OrgLib.validateOrganizationInput(db,{
    name,acronym,country,description,logo,disciplines,
    newDisciplineName,newDisciplineIcon,newDisciplineColor,
    admins,defaultClasses:org.defaultClasses,difficultyMultiplier:org.difficultyMultiplier
  },id);
  if(!validation.ok)return alert(validation.error);
  const prev=JSON.parse(JSON.stringify(org));
  const prevDisciplines=JSON.parse(JSON.stringify(db.disciplines||[]));
  const prevSeasons=JSON.parse(JSON.stringify(db.seasons||[]));
  const prevTracks=JSON.parse(JSON.stringify(db.tracks||[]));
  const prevDriverOrgs=new Map((db.drivers||[]).map(d=>[d.id,Array.isArray(d.organizationIds)?[...d.organizationIds]:null]));
  if(!Array.isArray(db.disciplines))db.disciplines=[];
  if(validation.createdDiscipline)db.disciplines.push(validation.createdDiscipline);
  Object.assign(org,validation.data);
  if(org.id!==OrgLib.DEFAULT_ORG_ID&&!org.disciplines.includes('miniz')){
    (db.seasons||[]).forEach(s=>{
      if(s&&s.organizationId===org.id&&(s.disciplineId==='miniz'||s.disciplineId==='circuit')){
        s.disciplineId=org.defaultDiscipline;
      }
    });
    (db.tracks||[]).forEach(t=>{
      if(t&&t.organizationId===org.id&&(t.disciplineId==='miniz'||t.disciplineId==='circuit')){
        t.disciplineId=org.defaultDiscipline;
      }
    });
  }
  (db.drivers||[]).forEach(d=>{
    const base=Array.isArray(d.organizationIds)&&d.organizationIds.length?d.organizationIds:[OrgLib.DEFAULT_ORG_ID];
    if(selectedDriverSet.has(d.id)){
      d.organizationIds=[...new Set([...base,org.id])];
    }else if(base.includes(org.id)){
      const filtered=base.filter(oid=>oid!==org.id);
      d.organizationIds=filtered.length?filtered:[OrgLib.DEFAULT_ORG_ID];
    }
  });
  const saved=await save();
  if(!saved){
    Object.assign(org,prev);
    db.disciplines=prevDisciplines;
    db.seasons=prevSeasons;
    db.tracks=prevTracks;
    (db.drivers||[]).forEach(d=>{
      const old=prevDriverOrgs.get(d.id);
      if(old)d.organizationIds=old;
    });
    cacheCurrentDb('rollback-org');
    render();
    return;
  }
  closeModal();
  render();
  alert(`Organización "${org.name}" actualizada correctamente (${selectedDriverSet.size} piloto${selectedDriverSet.size===1?'':'s'} asignado${selectedDriverSet.size===1?'':'s'}).`);
}

async function deleteOrganization(id){
  if(!isAdmin||!OrgLib)return alert('Debes iniciar sesión como administrador.');
  if(!getCurrentAdminAccess().isGlobalAdmin)return alert('Solo el administrador general de RACECORE puede eliminar organizaciones.');
  if(id===OrgLib.DEFAULT_ORG_ID)return alert('MiniZRD es la organización oficial base y no puede eliminarse.');
  const org=(db.organizations||[]).find(o=>o.id===id);
  if(!org)return;
  const sCount=OrgLib.getOrganizationSeasons(db,id,true).length;
  if(sCount>0)return alert(`No se puede eliminar "${org.name}" porque tiene ${sCount} campeonato(s) asociado(s).`);
  const confirmed=await confirmAdminPassword('Eliminar organización',`¿Deseas eliminar la organización <b>"${esc(org.name)}"</b> de RACECORE?`);
  if(!confirmed)return;
  const prevOrgs=JSON.parse(JSON.stringify(db.organizations||[]));
  db.organizations=db.organizations.filter(o=>o.id!==id);
  if(currentOrgId()===id){selectedPublicOrgId=OrgLib.ALL_ORGS_ID;db.activeOrganization=OrgLib.ALL_ORGS_ID;}
  const saved=await save({allowedDeletions:[`organizations/${id}`]});
  if(!saved){
    db.organizations=prevOrgs;
    cacheCurrentDb('rollback-org');
    render();
    return;
  }
  render();
}

async function deleteDiscipline(discId){
  if(!isAdmin||!OrgLib)return alert('Debes iniciar sesión como administrador.');
  if(!getCurrentAdminAccess().isGlobalAdmin)return alert('Solo el administrador general puede eliminar disciplinas.');
  const disc=(db.disciplines||[]).find(d=>d.id===discId);
  if(!disc)return;
  if(disc.builtin)return alert(`La disciplina base "${disc.name}" no puede eliminarse.`);
  const usedByOrg=(db.organizations||[]).find(o=>o&&(o.defaultDiscipline===discId||(Array.isArray(o.disciplines)&&o.disciplines.includes(discId))));
  if(usedByOrg)return alert(`No se puede eliminar "${disc.name}" porque está vinculada a la organización "${usedByOrg.name}".`);
  const usedBySeason=(db.seasons||[]).find(s=>s&&s.disciplineId===discId);
  if(usedBySeason)return alert(`No se puede eliminar "${disc.name}" porque está en uso en el campeonato "${usedBySeason.name}".`);
  const usedByTrack=(db.tracks||[]).find(t=>t&&t.disciplineId===discId);
  if(usedByTrack)return alert(`No se puede eliminar "${disc.name}" porque está asignada al circuito "${usedByTrack.name}".`);
  const confirmed=await confirmAdminPassword('Eliminar disciplina',`¿Deseas eliminar la disciplina <b>"${esc(disc.name)}"</b> de RACECORE?`);
  if(!confirmed)return;
  const prevDisciplines=JSON.parse(JSON.stringify(db.disciplines||[]));
  db.disciplines=(db.disciplines||[]).filter(d=>d.id!==discId);
  const saved=await save({allowedDeletions:[`disciplines/${discId}`]});
  if(!saved){
    db.disciplines=prevDisciplines;
    cacheCurrentDb('rollback-disc');
    render();
    return;
  }
  render();
}

async function addDiscipline(){
  if(!isAdmin||!OrgLib)return alert('Debes iniciar sesión como administrador.');
  const name=document.getElementById('newDiscName')?.value.trim()||'';
  const acronym=document.getElementById('newDiscAcronym')?.value.trim()||'';
  const icon=document.getElementById('newDiscIcon')?.value.trim()||'🏁';
  const color=document.getElementById('newDiscColor')?.value||'#E60012';
  const difficultyWeight=document.getElementById('newDiscWeight')?.value||80;
  const validation=OrgLib.validateDisciplineInput(db,{name,acronym,icon,color,difficultyWeight});
  if(!validation.ok)return alert(validation.error);
  const prev=JSON.parse(JSON.stringify(db.disciplines||[]));
  db.disciplines.push(validation.data);
  const saved=await save();
  if(!saved){
    db.disciplines=prev;
    cacheCurrentDb('rollback-disc');
    render();
    return;
  }
  ['newDiscName','newDiscAcronym','newDiscIcon'].forEach(fid=>{const el=document.getElementById(fid);if(el)el.value='';});
  render();
  alert(`Disciplina "${validation.data.name}" agregada a RACECORE.`);
}

let adminActiveSection='overview';
let adminChampSubtab='list';
let adminSportSubtab='results';
let adminContentSubtab='forecasts';
let adminForecastSelectedSeasonId='';
let adminForecastSelectedRound='';
let adminForecastClassTab='ALL';
let forecastActiveClassTab='ALL';
let lastForecastRecalcInfo=null;

function setAdminSection(sectionId='overview'){
  if(typeof closeAdminDriverCardMenu==='function')closeAdminDriverCardMenu();
  const valid=new Set(['overview','championships','sport','organizers','content','settings']);
  adminActiveSection=valid.has(sectionId)?sectionId:'overview';
  document.querySelectorAll('.adminNavBtn').forEach(btn=>{
    btn.classList.toggle('active',btn.dataset.adminSection===adminActiveSection);
  });
  document.querySelectorAll('.adminSectionPanel').forEach(panel=>{
    panel.classList.toggle('hidden',panel.dataset.adminPanel!==adminActiveSection);
  });
  const a=active();
  if(adminActiveSection==='overview')renderAdminOverview(a);
  else if(adminActiveSection==='championships'&&adminChampSubtab==='calendar')renderScheduleAdmin();
  else if(adminActiveSection==='content'){
    if(adminContentSubtab==='forecasts')renderAdminForecasts();
    else if(adminContentSubtab==='stats')renderAdminStatsOverview();
  }else if(adminActiveSection==='settings')renderAdminSettings();
}

function setAdminChampSubtab(tab='list'){
  const valid=new Set(['list','calendar','scoring']);
  adminChampSubtab=valid.has(tab)?tab:'list';
  document.querySelectorAll('[data-champ-tab]').forEach(btn=>{
    btn.classList.toggle('active',btn.dataset.champTab===adminChampSubtab);
  });
  const map={list:'adminChampTabList',calendar:'adminChampTabCalendar',scoring:'adminChampTabScoring'};
  Object.entries(map).forEach(([k,id])=>document.getElementById(id)?.classList.toggle('hidden',k!==adminChampSubtab));
  if(adminChampSubtab==='calendar')renderScheduleAdmin();
}

function setAdminSportSubtab(tab='results'){
  if(typeof closeAdminDriverCardMenu==='function')closeAdminDriverCardMenu();
  const valid=new Set(['results','drivers','teams','categories','tracks']);
  adminSportSubtab=valid.has(tab)?tab:'results';
  document.querySelectorAll('[data-sport-tab]').forEach(btn=>{
    btn.classList.toggle('active',btn.dataset.sportTab===adminSportSubtab);
  });
  const map={results:'adminSportTabResults',drivers:'adminSportTabDrivers',teams:'adminSportTabTeams',categories:'adminSportTabCategories',tracks:'adminSportTabTracks'};
  Object.entries(map).forEach(([k,id])=>document.getElementById(id)?.classList.toggle('hidden',k!==adminSportSubtab));
}

function setAdminContentSubtab(tab='forecasts'){
  const valid=new Set(['forecasts','news','stats']);
  adminContentSubtab=valid.has(tab)?tab:'forecasts';
  document.querySelectorAll('[data-content-tab]').forEach(btn=>{
    btn.classList.toggle('active',btn.dataset.contentTab===adminContentSubtab);
  });
  const map={forecasts:'adminContentTabForecasts',news:'adminContentTabNews',stats:'adminContentTabStats'};
  Object.entries(map).forEach(([k,id])=>document.getElementById(id)?.classList.toggle('hidden',k!==adminContentSubtab));
  if(adminContentSubtab==='forecasts')renderAdminForecasts();
  else if(adminContentSubtab==='stats')renderAdminStatsOverview();
}

function toggleAdminDrawer(drawerId,forceOpen=null){
  const el=document.getElementById(drawerId);
  if(!el)return;
  const shouldOpen=forceOpen===null?el.classList.contains('hidden'):Boolean(forceOpen);
  el.classList.toggle('hidden',!shouldOpen);
  if(shouldOpen){
    const firstInput=el.querySelector('input:not([type="hidden"]),select,textarea');
    if(firstInput&&typeof firstInput.focus==='function'){
      setTimeout(()=>firstInput.focus(),30);
    }
  }
}

function navigateAdmin(sectionId,subtab=null,drawerId=null){
  if(!isAdmin){loginForm();return;}
  if(!isSectionVisible('admin'))show('admin');
  setAdminSection(sectionId);
  if(subtab){
    if(sectionId==='championships')setAdminChampSubtab(subtab);
    else if(sectionId==='sport')setAdminSportSubtab(subtab);
    else if(sectionId==='content')setAdminContentSubtab(subtab);
  }
  if(drawerId)toggleAdminDrawer(drawerId,true);
}

function renderAdminOverview(a){
  if(!isSectionVisible('admin'))return;
  const kpiEl=document.getElementById('adminOverviewKpis');
  const champsEl=document.getElementById('adminOverviewActiveChamps');
  const upEl=document.getElementById('adminOverviewUpcoming');
  const actEl=document.getElementById('adminOverviewActivity');
  if(!kpiEl||!champsEl||!upEl||!actEl)return;

  const curOrg=currentOrgId();
  const orgSeasons=getOrgSeasons(false);
  const activeSeasons=orgSeasons.filter(s=>!isSeasonComplete(s.id));
  const orgDrivers=(OrgLib&&curOrg!=='ALL')?OrgLib.getOrganizationDrivers(db,curOrg):(db.drivers||[]);
  const orgTeams=(OrgLib&&curOrg!=='ALL')?OrgLib.getOrganizationTeams(db,curOrg):(db.teams||[]).filter(t=>!isNoTeamName(t.name));
  const orgRaces=OrgLib?OrgLib.getOrganizationRaces(db,curOrg):(db.races||[]);
  const orgTracks=OrgLib?OrgLib.getOrganizationTracks(db,curOrg):(db.tracks||[]);

  const upcoming=[];
  activeSeasons.forEach(s=>{
    const autoEv=getAutoNextRoundForSeason(s);
    if(autoEv)upcoming.push({season:s,event:autoEv});
  });
  upcoming.sort((x,y)=>{
    const dx=String(x.event.date||'9999-99-99'),dy=String(y.event.date||'9999-99-99');
    return dx.localeCompare(dy)||Number(x.event.round||0)-Number(y.event.round||0);
  });

  kpiEl.innerHTML=[
    {label:'Campeonatos activos',val:activeSeasons.length,icon:'🏆',action:"navigateAdmin('championships','list')"},
    {label:'Próximas carreras',val:upcoming.length,icon:'📅',action:"navigateAdmin('championships','calendar')"},
    {label:'Pilotos registrados',val:orgDrivers.length,icon:'👤',action:"navigateAdmin('sport','drivers')"},
    {label:'Escuderías oficiales',val:orgTeams.filter(t=>!isNoTeamName(t.name)).length,icon:'🏎️',action:"navigateAdmin('sport','teams')"},
    {label:'Carreras oficiales',val:orgRaces.length,icon:'🏁',action:"navigateAdmin('sport','results')"},
    {label:'Pistas / Circuitos',val:orgTracks.length,icon:'🛣️',action:"navigateAdmin('sport','tracks')"}
  ].map(k=>`<button type="button" class="adminKpiCard" onclick="${k.action}"><span class="adminKpiIcon">${k.icon}</span><div><div class="adminKpiVal">${k.val}</div><div class="adminKpiLabel">${k.label}</div></div></button>`).join('');

  champsEl.innerHTML=activeSeasons.length
    ? activeSeasons.slice(0,5).map(s=>{
        const done=db.races.filter(r=>r.seasonId===s.id).length;
        const lead=standings(s.id)[0];
        return `<div class="adminCompactRow ${s.id===a?.id?'is-active':''}">
          <div style="min-width:0;flex:1">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              ${getSeasonOrgBadgeHtml(s,{compact:true})}
              <b>${esc(s.name)}</b>
              ${getSeasonCategoryBadgesHtml(s)}
            </div>
            <div class="muted small">${done}/${s.rounds||'?'} rondas · ${(s.driverIds||[]).length} pilotos${lead?` · Líder: <b>${esc(lead.name)}</b> (${lead._s.points} pts)`:''}</div>
          </div>
          <div class="toolbar" style="margin:0">
            <button type="button" class="btn secondary" style="padding:5px 9px;font-size:11px" onclick="activateSeason('${esc(s.id)}')">Usar</button>
            <button type="button" class="btn secondary" style="padding:5px 9px;font-size:11px" onclick="editSeason('${esc(s.id)}')">Editar</button>
          </div>
        </div>`;
      }).join('')
    : '<div class="empty">No hay campeonatos activos en este ámbito.</div>';

  upEl.innerHTML=upcoming.length
    ? upcoming.slice(0,4).map(({season:s,event:e})=>{
        const track=db.tracks.find(t=>t.id===e.trackId);
        const proj=projectionForSchedule(s,e);
        const viewFc=proj?.general||proj;
        const confCls=viewFc?.confidenceLevel||'low';
        const qualiCount=Array.isArray(e.qualifying)?e.qualifying.length:0;
        const confDrivers=Array.isArray(e.confirmedDriverIds)?e.confirmedDriverIds.length:(s.driverIds||[]).length;
        return `<div class="adminCompactRow">
          <div style="min-width:0;flex:1">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <b>${esc(s.name)} · R${e.round}</b>
              ${getCategoryBadge(e.category||s.category)}
              <span class="forecastConfBadge ${confCls}">Confianza ${esc(viewFc?.confidenceLabel||'Baja')}</span>
            </div>
            <div class="muted small">🏁 ${esc(track?.name||'Circuito automático')} · 📅 ${e.date?fmt(e.date):'Detección automática'} · 👥 ${confDrivers} pil.${qualiCount?` · ⏱️ Clasif. (${qualiCount})`:''}</div>
          </div>
          <div class="toolbar" style="margin:0">
            <button type="button" class="btn secondary" style="padding:5px 9px;font-size:11px" onclick="openAdminForecastFor('${esc(s.id)}',${Number(e.round)})">📊 Pronóstico</button>
            <button type="button" class="btn" style="padding:5px 9px;font-size:11px" onclick="jumpToRecordRaceFromSchedule('${esc(s.id)}',${Number(e.round)})">🏁 Cargar</button>
          </div>
        </div>`;
      }).join('')
    : '<div class="empty">No hay campeonatos activos con rondas pendientes.</div>';

  const recentRaces=orgRaces.slice().sort((x,y)=>String(y.date||'').localeCompare(String(x.date||''))).slice(0,4);
  const recentNews=filterStoriesByCurrentOrg(db.newsHistory||[]).slice().sort((x,y)=>String(y.publicationDate||y.eventDate||'').localeCompare(String(x.publicationDate||x.eventDate||''))).slice(0,4);
  const actItems=[
    ...recentRaces.map(r=>{
      const res=normalizeRaceResults(r);
      const win=res.find(x=>Number(x.position)===1);
      const s=db.seasons.find(ss=>ss.id===r.seasonId);
      return {
        date:r.date||'',
        icon:'🏁',
        title:`${r.name} (${s?.name||'Campeonato'})`,
        sub:`Ganador: ${driver(win?.driverId)?.name||'—'} · ${res.length} pilotos`,
        onclick:`showRaceResult('${esc(r.id)}')`
      };
    }),
    ...recentNews.map(n=>({
      date:n.publicationDate||n.eventDate||'',
      icon:n.isManual?'📢':'🤖',
      title:n.title||'Noticia',
      sub:`${n.isManual?'Comunicado':'Noticia automática'} · ${fmt(n.publicationDate||n.eventDate)}`,
      onclick:`openNewsStory('${esc(n.id)}')`
    }))
  ].sort((x,y)=>String(y.date).localeCompare(String(x.date))).slice(0,6);

  actEl.innerHTML=actItems.length
    ? `<div class="adminActivityGrid">${actItems.map(it=>`<button type="button" class="adminActivityItem" onclick="${it.onclick}"><span>${it.icon}</span><div style="min-width:0;text-align:left"><b>${esc(it.title)}</b><div class="muted small">${esc(it.sub)} · ${fmt(it.date)}</div></div></button>`).join('')}</div>`
    : '<div class="empty">Sin actividad reciente registrada.</div>';
}

function openAdminForecastFor(seasonId,round){
  adminForecastSelectedSeasonId=seasonId;
  adminForecastSelectedRound=String(round);
  adminForecastClassTab='ALL';
  navigateAdmin('content','forecasts');
}

function onAdminForecastSeasonChange(){
  adminForecastSelectedSeasonId=document.getElementById('adminForecastSeasonSelect')?.value||'';
  adminForecastSelectedRound='';
  adminForecastClassTab='ALL';
  renderAdminForecasts();
}

function onAdminForecastRoundChange(){
  adminForecastSelectedRound=document.getElementById('adminForecastRoundSelect')?.value||'';
  adminForecastClassTab='ALL';
  renderAdminForecasts();
}

function setAdminForecastClassTab(tab){
  adminForecastClassTab=tab||'ALL';
  renderAdminForecasts();
}

function recalculateAdminForecast(){
  invalidateDerivedCache();
  const sSel=document.getElementById('adminForecastSeasonSelect');
  const rSel=document.getElementById('adminForecastRoundSelect');
  const sid=sSel?.value||adminForecastSelectedSeasonId||active()?.id;
  const season=db.seasons.find(s=>s.id===sid);
  let count=0;
  if(season){
    const ev=getPendingRoundsForSeason(season).find(e=>String(e.round)===String(rSel?.value||adminForecastSelectedRound));
    if(ev){
      const proj=projectionForSchedule(season,ev);
      count=proj?.isMulticlass?(Object.keys(proj.byClass||{}).length||1):1;
    }
  }
  lastForecastRecalcInfo={time:new Date().toLocaleTimeString(),count};
  renderAdminForecasts();
  renderAdminOverview(active());
  renderResultsForecast();
}

function renderAdminForecasts(){
  if(!isSectionVisible('admin'))return;
  const sSel=document.getElementById('adminForecastSeasonSelect');
  const rSel=document.getElementById('adminForecastRoundSelect');
  const statusEl=document.getElementById('adminForecastStatus');
  const bodyEl=document.getElementById('adminForecastsBody');
  if(!sSel||!rSel||!bodyEl)return;

  const visibleSeasons=getOrgSeasons(false).filter(s=>!isSeasonComplete(s.id));
  if(!visibleSeasons.length){
    sSel.innerHTML='<option value="">Sin campeonatos activos</option>';
    rSel.innerHTML='<option value="">Sin rondas</option>';
    if(statusEl)statusEl.textContent='';
    bodyEl.innerHTML='<div class="empty">No hay campeonatos activos en esta organización para generar pronósticos.</div>';
    return;
  }

  if(!adminForecastSelectedSeasonId||!visibleSeasons.some(s=>s.id===adminForecastSelectedSeasonId)){
    const withSched=visibleSeasons.find(s=>getPendingRoundsForSeason(s).length>0);
    adminForecastSelectedSeasonId=(withSched||active()||visibleSeasons[0]).id;
  }
  sSel.innerHTML=visibleSeasons.map(s=>`<option value="${esc(s.id)}" ${s.id===adminForecastSelectedSeasonId?'selected':''}>${OrgLib?`[${esc(OrgLib.getOrganization(db,s.organizationId||'org_minizrd')?.acronym||'ORG')}] `:''}${esc(s.name)} [${esc(getSeasonCategoryLabelText(s))}]</option>`).join('');
  sSel.value=adminForecastSelectedSeasonId;

  const season=visibleSeasons.find(s=>s.id===adminForecastSelectedSeasonId);
  const pendingRounds=getPendingRoundsForSeason(season);

  if(!pendingRounds.length){
    rSel.innerHTML='<option value="">Campeonato completado</option>';
    if(statusEl)statusEl.textContent='Todas las rondas completadas';
    bodyEl.innerHTML=`<div class="forecastEmpty" style="min-height:240px">
      <div class="forecastEmptyIcon">🏆</div>
      <h3>${esc(season.name)} ya completó todas sus rondas</h3>
      <p class="muted small">Selecciona otro campeonato activo o crea uno nuevo para consultar pronósticos automáticos de su siguiente ronda.</p>
    </div>`;
    return;
  }

  if(!adminForecastSelectedRound||!pendingRounds.some(e=>String(e.round)===String(adminForecastSelectedRound))){
    adminForecastSelectedRound=String(pendingRounds[0].round);
  }
  rSel.innerHTML=pendingRounds.map(e=>{
    const tr=db.tracks.find(t=>t.id===e.trackId);
    return `<option value="${esc(String(e.round))}" ${String(e.round)===String(adminForecastSelectedRound)?'selected':''}>Ronda ${e.round} · ${esc(tr?.name||'Circuito automático')}${e.date?` (${fmt(e.date)})`:' (Auto)'}</option>`;
  }).join('');
  rSel.value=adminForecastSelectedRound;

  const ev=pendingRounds.find(e=>String(e.round)===String(adminForecastSelectedRound))||pendingRounds[0];
  const proj=projectionForSchedule(season,ev);
  const isMulti=Boolean(proj?.isMulticlass&&Array.isArray(proj.classes)&&proj.classes.length>=2);

  let activeTab='GENERAL';
  if(isMulti){
    const validClassIds=proj.classes.map(c=>c.id);
    if(adminForecastClassTab!=='GENERAL'&&validClassIds.includes(adminForecastClassTab)){
      activeTab=adminForecastClassTab;
    }else if(adminForecastClassTab==='ALL'){
      activeTab=validClassIds[0];
    }else{
      activeTab=validClassIds.includes(adminForecastClassTab)?adminForecastClassTab:'GENERAL';
    }
  }
  const viewFc=(isMulti&&activeTab!=='GENERAL'&&proj.byClass?.[activeTab])?proj.byClass[activeTab]:(proj.general||proj);
  const audit=viewFc.audit||{};

  if(statusEl){
    statusEl.textContent=lastForecastRecalcInfo
      ? `Último recálculo: ${lastForecastRecalcInfo.time} · Automático (solo lectura)`
      : `Calculado automáticamente · Confianza ${viewFc.confidenceLabel||'Baja'}`;
  }

  const classTabsHtml=isMulti?`
    <div class="forecastMulticlassTabs" style="margin-bottom:12px">
      ${proj.classes.map(c=>`<button type="button" class="mcTabBtn ${activeTab===c.id?'active':''}" style="${CategoriesLib.buildCategoryStyleVars(c)}" onclick="setAdminForecastClassTab('${esc(c.id)}')">${esc(c.acronym)}</button>`).join('')}
      <button type="button" class="mcTabBtn ${activeTab==='GENERAL'?'active':''}" onclick="setAdminForecastClassTab('GENERAL')">🌐 GENERAL</button>
    </div>`:'';

  const auditHtml=`
    <div class="forecastAuditPanel">
      <div class="editSectionTitle" style="margin-bottom:10px">
        <div>
          <h4 style="margin:0">🔍 Auditoría y verificación de datos utilizados (Solo lectura)</h4>
          <p class="muted small" style="margin:2px 0 0">Estos datos deportivos alimentan el cálculo automático. Para actualizarlos, gestiona resultados, participantes o clasificación.</p>
        </div>
        <div class="toolbar" style="margin:0">
          <button type="button" class="btn secondary" style="padding:5px 10px;font-size:11px" onclick="openScheduleParticipantsModal('${esc(season.id)}',${Number(ev.round)})">👥 Participantes (${audit.participantsCount||0})</button>
          <button type="button" class="btn secondary" style="padding:5px 10px;font-size:11px" onclick="openScheduleQualifyingModal('${esc(season.id)}',${Number(ev.round)})">⏱️ Clasificación (${audit.driversWithQualifying||0})</button>
        </div>
      </div>
      <div class="forecastAuditGrid">
        <div class="forecastAuditStat"><span>Organización</span><b>${esc(audit.organizationName||'—')}</b></div>
        <div class="forecastAuditStat"><span>Ámbito</span><b>${esc(audit.className?`${audit.categoryName} · ${audit.className}`:(audit.categoryName||'—'))}</b></div>
        <div class="forecastAuditStat"><span>Nivel competitivo</span><b>${Number(audit.categoryDifficultyScore||0).toFixed(1)}/10 (Peso ${audit.categoryCompetitiveWeight||60})</b></div>
        <div class="forecastAuditStat"><span>Fuente de parrilla</span><b>${audit.participantsSource==='confirmed'?'Confirmados en ronda':'Inscritos del campeonato'} (${audit.participantsCount||0})</b></div>
        <div class="forecastAuditStat"><span>Carreras analizadas</span><b>${audit.totalOfficialRacesAnalyzed||0} oficiales (${audit.seasonCompletedRounds||0}/${audit.seasonTotalRounds||'?'} del torneo)</b></div>
        <div class="forecastAuditStat"><span>Cobertura histórica</span><b>${audit.driversWithCategoryHistory||0}/${audit.participantsCount||0} en cat. · ${audit.driversWithTrackHistory||0} en circuito</b></div>
      </div>
      <div class="forecastAuditFactorsList">
        ${(audit.factorsApplied||[]).map(f=>`<span class="forecastAuditFactor ${f.active?'active':'inactive'}">
          <i>${f.active?'✔':'○'}</i> ${esc(f.label)}${f.effectiveWeightPct!=null?` <b>${f.active?f.effectiveWeightPct+'%':'N/D'}</b>`:(f.detail?` <b>${esc(f.detail)}</b>`:'')}
        </span>`).join('')}
      </div>
    </div>`;

  bodyEl.innerHTML=classTabsHtml+renderForecastDetailHtml(season,ev,viewFc,{adminMode:true})+auditHtml;
}

function renderAdminStatsOverview(){
  const el=document.getElementById('adminStatsOverview');
  if(!el||!isSectionVisible('admin'))return;
  const curOrg=currentOrgId();
  const orgSeasons=getOrgSeasons(false);
  const orgDrivers=(OrgLib&&curOrg!=='ALL')?OrgLib.getOrganizationDrivers(db,curOrg):(db.drivers||[]);
  const orgRaces=OrgLib?OrgLib.getOrganizationRaces(db,curOrg):(db.races||[]);
  const orgCats=getOrgCategoryObjects(curOrg,false);
  const autoNewsCount=filterStoriesByCurrentOrg(db.newsHistory||[]).filter(n=>!n.isManual).length;
  const manualNewsCount=filterStoriesByCurrentOrg(db.newsHistory||[]).filter(n=>n.isManual).length;

  const topCatDiffs=orgCats.map(c=>calculateCategoryCompetitiveDifficulty(c.id)).sort((a,b)=>b.score-a.score);
  const topGen=historicalRanking('general').slice(0,5);

  el.innerHTML=`
    <div class="editSectionTitle">
      <div>
        <h3 style="margin:0">Motor automático de estadísticas y rankings</h3>
        <p class="muted small" style="margin:3px 0 0">Todos los ratings 0–99, dificultad de categorías, récords, probabilidad de campeón y noticias se derivan automáticamente sin edición manual.</p>
      </div>
      <button type="button" class="btn secondary" onclick="invalidateDerivedCache();render();alert('Estadísticas, ratings y pronósticos recalculados.')">🔄 Recalcular todo</button>
    </div>
    <div class="adminKpiGrid" style="margin-top:12px">
      <div class="adminKpiCard static"><span class="adminKpiIcon">📊</span><div><div class="adminKpiVal">${orgDrivers.filter(d=>ratingFor(d)>0).length}/${orgDrivers.length}</div><div class="adminKpiLabel">Pilotos con Rating 0–99</div></div></div>
      <div class="adminKpiCard static"><span class="adminKpiIcon">🏆</span><div><div class="adminKpiVal">${orgSeasons.length}</div><div class="adminKpiLabel">Campeonatos supervisados</div></div></div>
      <div class="adminKpiCard static"><span class="adminKpiIcon">🏁</span><div><div class="adminKpiVal">${orgRaces.length}</div><div class="adminKpiLabel">Carreras oficiales procesadas</div></div></div>
      <div class="adminKpiCard static"><span class="adminKpiIcon">🤖</span><div><div class="adminKpiVal">${autoNewsCount} / ${manualNewsCount}</div><div class="adminKpiLabel">Noticias Auto / Manual</div></div></div>
    </div>
    <div class="adminOverviewGrid" style="margin-top:14px">
      <div class="adminCompactCard subBox">
        <h4>🏅 Top 5 Rating General (Automático)</h4>
        ${topGen.length?topGen.map((d,i)=>`<div class="adminCompactRow"><span><b>#${i+1}</b> ${esc(d.name)}</span><b>${ratingFor(d)}/99</b></div>`).join(''):'<div class="muted small">Sin datos suficientes.</div>'}
      </div>
      <div class="adminCompactCard subBox">
        <h4>⚖️ Dificultad competitiva por categoría</h4>
        ${topCatDiffs.length?topCatDiffs.map(c=>`<div class="adminCompactRow"><span>${getCategoryBadge(c.category)} ${esc(c.label)}</span><b>${c.score.toFixed(1)}/10 · ${c.driversCount} pil.</b></div>`).join(''):'<div class="muted small">Sin categorías registradas.</div>'}
      </div>
    </div>`;
}

function renderAdminSettings(){
  if(!isSectionVisible('admin'))return;
  const siteInp=document.getElementById('cfgSiteName');
  if(siteInp)siteInp.value=db.site||'RACECORE';
  const defOrgSel=document.getElementById('cfgDefaultOrgSelect');
  if(defOrgSel){
    const orgs=db.organizations||[];
    const curDef=db.defaultOrganization||'ALL';
    defOrgSel.innerHTML=`<option value="ALL" ${curDef==='ALL'?'selected':''}>🌐 RACECORE GLOBAL (Todas las organizaciones)</option>`+
      orgs.map(o=>`<option value="${esc(o.id)}" ${curDef===o.id?'selected':''}>🏢 ${esc(o.name)} (${esc(o.acronym)})</option>`).join('');
  }
  const permEl=document.getElementById('adminPermissionsBox');
  if(permEl){
    const access=getCurrentAdminAccess();
    const orgs=db.organizations||[];
    const globalList=Array.isArray(db.globalAdmins)?db.globalAdmins:[];
    permEl.innerHTML=`
      <div class="adminPermSummary">
        <div><span class="muted small">Sesión activa:</span> <b>${esc(currentAdminEmail||'Administrador')}</b></div>
        <div><span class="pill">${access.isGlobalAdmin?'🌐 Administrador Global RACECORE':'🏢 Administrador de Organización'}</span></div>
      </div>
      ${access.isGlobalAdmin?`
        <div class="editDriverField" style="margin-top:10px">
          <label for="cfgGlobalAdminsInput">Administradores globales (correos separados por coma)</label>
          <div class="formrow">
            <input id="cfgGlobalAdminsInput" value="${esc(globalList.join(', '))}" placeholder="super@racecore.gg, admin@racecore.gg" style="flex:1">
            <button type="button" class="btn secondary" onclick="saveGlobalAdminsSettings()">Guardar permisos</button>
          </div>
        </div>`:'<p class="muted small" style="margin-top:8px">Solo un administrador global puede modificar los permisos globales.</p>'}
      <div class="adminPermOrgList" style="margin-top:10px">
        ${orgs.map(o=>`<div class="adminCompactRow">
          <div><b>${esc(o.name)}</b> <span class="muted small">(${(o.admins||[]).length?(o.admins||[]).map(esc).join(', '):'Admins globales'})</span></div>
          ${canCurrentAdminEditOrg(o.id)?`<button type="button" class="btn secondary" style="padding:4px 9px;font-size:11px" onclick="editOrganizationModal('${esc(o.id)}')">Permisos</button>`:''}
        </div>`).join('')}
      </div>`;
  }
}

async function saveAdminGeneralSettings(){
  if(!isAdmin)return alert('Debes iniciar sesión como administrador.');
  const prevSite=db.site;
  const prevDefOrg=db.defaultOrganization;
  const nextSite=document.getElementById('cfgSiteName')?.value.trim()||'RACECORE';
  const nextDefOrg=document.getElementById('cfgDefaultOrgSelect')?.value||'ALL';
  db.site=nextSite;
  db.defaultOrganization=nextDefOrg;
  const saved=await save();
  if(!saved){
    db.site=prevSite;
    db.defaultOrganization=prevDefOrg;
    cacheCurrentDb('rollback-settings');
    render();
    return;
  }
  alert('Ajustes generales guardados y confirmados en Firebase.');
}

async function saveGlobalAdminsSettings(){
  if(!isAdmin||!getCurrentAdminAccess().isGlobalAdmin)return alert('Solo un administrador global puede editar estos permisos.');
  const raw=document.getElementById('cfgGlobalAdminsInput')?.value||'';
  const next=raw.split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
  const prev=Array.isArray(db.globalAdmins)?[...db.globalAdmins]:[];
  db.globalAdmins=next;
  const saved=await save();
  if(!saved){
    db.globalAdmins=prev;
    cacheCurrentDb('rollback-settings');
    render();
    return;
  }
  alert('Permisos globales actualizados correctamente.');
}

function clearLocalAdminCache(){
  invalidateDerivedCache();
  try{localStorage.removeItem('minizrd_data');}catch(_){}
  render();
  alert('Caché local limpiada y cálculos derivados actualizados.');
}

function getAdminDriverAvailableOrgs(access=getCurrentAdminAccess()){
  const raw=(Array.isArray(db.organizations)&&db.organizations.length)
    ? db.organizations
    : [OrgLib?.DEFAULT_MINIZRD_ORG].filter(Boolean);
  const nonArchived=raw.filter(o=>o&&!o.archived);
  const list=nonArchived.length?nonArchived:raw.filter(Boolean);
  if(isAdmin&&!access?.isGlobalAdmin&&Array.isArray(access?.orgIds)&&access.orgIds.length){
    const allowed=new Set(access.orgIds);
    return list.filter(o=>allowed.has(o.id));
  }
  return list;
}

function syncAdminDriverFilterOptions(curOrg=currentOrgId()){
  const access=getCurrentAdminAccess();
  const orgs=getAdminDriverAvailableOrgs(access);
  const includeAllOrg=!isAdmin||access.isGlobalAdmin||orgs.length>1;
  const orgSel=document.getElementById('adminDriverOrgFilter');
  let effectiveOrg=curOrg||'ALL';
  if(orgSel){
    const prevVal=orgSel.value||'ALL';
    const hasGlobalChanged=(orgSel.dataset?.lastGlobalOrg||'')!==curOrg;
    const opts=[];
    if(includeAllOrg)opts.push(`<option value="ALL">Todos los organizadores</option>`);
    orgs.forEach(o=>opts.push(`<option value="${esc(o.id)}">${esc(o.name)}${o.acronym&&o.acronym!==o.name?' ('+esc(o.acronym)+')':''}</option>`));
    orgSel.innerHTML=opts.join('');
    const validVals=new Set();
    if(includeAllOrg)validVals.add('ALL');
    orgs.forEach(o=>validVals.add(o.id));
    let targetVal=includeAllOrg?'ALL':(orgs[0]?.id||'ALL');
    if(hasGlobalChanged){
      targetVal=validVals.has(curOrg)?curOrg:targetVal;
    }else if(validVals.has(prevVal)){
      targetVal=prevVal;
    }else if(validVals.has(curOrg)){
      targetVal=curOrg;
    }
    orgSel.value=targetVal;
    if(orgSel.dataset)orgSel.dataset.lastGlobalOrg=curOrg;
    effectiveOrg=targetVal;
  }else if(isAdmin&&!access.isGlobalAdmin&&orgs.length===1){
    effectiveOrg=orgs[0].id;
  }

  const catSel=document.getElementById('adminDriverCatFilter');
  if(catSel){
    const prevCat=catSel.value||'ALL';
    const pool=(effectiveOrg&&effectiveOrg!=='ALL')
      ? getOrgCategoryObjects(effectiveOrg,true)
      : getAllCategoryObjects(true);
    const cats=pool.filter(c=>!c.archived||c.id===prevCat);
    catSel.innerHTML=`<option value="ALL">Todas las categorías</option>`+
      cats.map(c=>`<option value="${esc(c.id)}">${formatCategoryFilterLabel(c,effectiveOrg==='ALL')}</option>`).join('');
    catSel.value=(prevCat!=='ALL'&&cats.some(c=>c.id===prevCat))?prevCat:'ALL';
  }

  const teamSel=document.getElementById('adminDriverTeamFilter');
  if(teamSel){
    const prevTeam=teamSel.value||'ALL';
    const rawTeams=(effectiveOrg&&effectiveOrg!=='ALL'&&OrgLib&&typeof OrgLib.getOrganizationTeams==='function')
      ? OrgLib.getOrganizationTeams(db,effectiveOrg)
      : (db.teams||[]);
    const seenIds=new Set();
    const teamsList=rawTeams
      .filter(t=>t&&t.id&&!isNoTeamName(t.name)&&!seenIds.has(t.id)&&seenIds.add(t.id))
      .slice()
      .sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
    const showTeamOrg=effectiveOrg==='ALL'&&orgs.length>1;
    teamSel.innerHTML=
      `<option value="ALL">Todos los equipos</option>`+
      `<option value="NO_TEAM">Sin equipo</option>`+
      teamsList.map(t=>{
        const org=OrgLib?OrgLib.getOrganization(db,t.organizationId):null;
        const suffix=(showTeamOrg&&org)?` (${org.acronym||org.name})`:'';
        return `<option value="${esc(t.id)}">${esc(t.name+suffix)}</option>`;
      }).join('');
    teamSel.value=(prevTeam==='NO_TEAM'||teamsList.some(t=>t.id===prevTeam))?prevTeam:'ALL';
  }
  return effectiveOrg;
}

function onAdminDriverOrgFilterChange(){
  syncAdminDriverFilterOptions(currentOrgId());
  renderAdminDriversGrid(active());
}

function resetAdminDriverFilters(){
  const sEl=document.getElementById('adminDriverSearch');
  const oEl=document.getElementById('adminDriverOrgFilter');
  const cEl=document.getElementById('adminDriverCatFilter');
  const tEl=document.getElementById('adminDriverTeamFilter');
  if(sEl)sEl.value='';
  if(cEl)cEl.value='ALL';
  if(tEl)tEl.value='ALL';
  if(oEl&&oEl.dataset)oEl.dataset.lastGlobalOrg='';
  syncAdminDriverFilterOptions(currentOrgId());
  renderAdminDriversGrid(active());
}

function getDriverAdminTeams(d, scopeOrgId='ALL'){
  if(!d)return [];
  const out=[];
  const seen=new Set();
  const pushTeam=tObj=>{
    if(!tObj||!tObj.id||isNoTeamName(tObj.name)||seen.has(tObj.id))return;
    seen.add(tObj.id);
    out.push(tObj);
  };
  if(scopeOrgId&&scopeOrgId!=='ALL'){
    pushTeam(getDriverTeamForOrg(d.id,scopeOrgId));
    return out;
  }
  if(d.teamId)pushTeam(team(d.teamId));
  if(d.orgProfiles&&typeof d.orgProfiles==='object'){
    Object.values(d.orgProfiles).forEach(prof=>{
      if(!prof||typeof prof!=='object')return;
      if(prof.teamId)pushTeam(team(prof.teamId));
      else if(prof.team&&!isNoTeamName(prof.team))pushTeam(team(prof.team));
    });
  }
  if(d.team&&!isNoTeamName(d.team))pushTeam(team(d.team));
  return out;
}

function getDriverAdminCategories(d, scopeOrgId='ALL'){
  if(!d)return [];
  const out=[];
  const seen=new Set();
  const pushCat=(rawCat, orgHint=null)=>{
    if(!rawCat)return;
    const norm=normalizeCategory(rawCat,orgHint);
    if(norm&&!seen.has(norm)){
      seen.add(norm);
      out.push(norm);
    }
  };
  if(scopeOrgId&&scopeOrgId!=='ALL'){
    const prof=(OrgLib&&typeof OrgLib.getDriverOrgProfile==='function')
      ? OrgLib.getDriverOrgProfile(db,d,scopeOrgId,(_,cid)=>getCategoryOrgId(cid))
      : null;
    if(prof){
      if(prof.category)pushCat(prof.category,scopeOrgId);
      if(Array.isArray(prof.categories))prof.categories.forEach(c=>pushCat(c,scopeOrgId));
    }
    if(!out.length){
      const orgCatSet=new Set(getOrgCategoryObjects(scopeOrgId,true).map(c=>c.id));
      if(d.category){
        const nc=normalizeCategory(d.category,scopeOrgId);
        if(orgCatSet.has(nc))pushCat(nc,scopeOrgId);
      }
      if(Array.isArray(d.categories)){
        d.categories.forEach(c=>{
          const nc=normalizeCategory(c,scopeOrgId);
          if(orgCatSet.has(nc))pushCat(nc,scopeOrgId);
        });
      }
    }
    return out;
  }
  if(OrgLib&&typeof OrgLib.getDriverOrganizations==='function'&&typeof OrgLib.getDriverOrgProfile==='function'){
    OrgLib.getDriverOrganizations(db,d.id).forEach(o=>{
      const prof=OrgLib.getDriverOrgProfile(db,d,o.id,(_,cid)=>getCategoryOrgId(cid));
      if(prof){
        if(prof.category)pushCat(prof.category,o.id);
        if(Array.isArray(prof.categories))prof.categories.forEach(c=>pushCat(c,o.id));
      }
    });
  }
  if(!out.length){
    if(d.category)pushCat(d.category);
    if(Array.isArray(d.categories))d.categories.forEach(c=>pushCat(c));
  }
  return out;
}

function closeAdminDriverCardMenu(){
  openAdminDriverMenuId=null;
  const menu=typeof document!=='undefined'?document.getElementById('adminDriverActionMenu'):null;
  if(menu)menu.classList.add('hidden');
  if(typeof document!=='undefined'){
    document.querySelectorAll('.adminDriverCard.is-selected').forEach(el=>el.classList.remove('is-selected'));
    document.querySelectorAll('.adminDriverMenuBtn[aria-expanded="true"]').forEach(el=>el.setAttribute('aria-expanded','false'));
  }
}

function openAdminDriverCardMenu(ev, driverId, triggerEl){
  if(ev&&typeof ev.stopPropagation==='function')ev.stopPropagation();
  if(openAdminDriverMenuId===driverId){
    closeAdminDriverCardMenu();
    return;
  }
  closeAdminDriverCardMenu();
  const d=driver(driverId);
  if(!d||typeof document==='undefined')return;
  const cards=Array.from(document.querySelectorAll('.adminDriverCard')||[]);
  const cardEl=(triggerEl&&typeof triggerEl.closest==='function'?triggerEl.closest('.adminDriverCard'):null)
    ||cards.find(el=>el.dataset?.driverId===driverId)
    ||null;
  const btnEl=(triggerEl&&triggerEl.classList?.contains('adminDriverMenuBtn'))
    ? triggerEl
    : (cardEl?cardEl.querySelector('.adminDriverMenuBtn'):null);
  const anchorEl=btnEl||cardEl;
  if(cardEl)cardEl.classList.add('is-selected');
  if(btnEl)btnEl.setAttribute('aria-expanded','true');
  openAdminDriverMenuId=driverId;

  let menu=document.getElementById('adminDriverActionMenu');
  if(!menu){
    menu=document.createElement('div');
    menu.id='adminDriverActionMenu';
    menu.className='adminDriverActionMenu hidden';
    menu.setAttribute('role','menu');
    document.body.appendChild(menu);
  }
  const access=getCurrentAdminAccess();
  menu.innerHTML=`
    <div class="adminDriverActionHead">
      <b>${esc(d.name)}</b>
      ${d.number?`<span>#${esc(d.number)}</span>`:''}
    </div>
    <button type="button" class="adminDriverActionItem" role="menuitem" onclick="handleAdminDriverMenuAction('edit','${esc(d.id)}')">✏️ Editar perfil</button>
    <button type="button" class="adminDriverActionItem" role="menuitem" onclick="handleAdminDriverMenuAction('profile','${esc(d.id)}')">👤 Ver perfil</button>
    ${access.isGlobalAdmin?`<div class="adminDriverActionDivider"></div><button type="button" class="adminDriverActionItem is-danger" role="menuitem" onclick="handleAdminDriverMenuAction('delete','${esc(d.id)}')">🗑️ Eliminar piloto</button>`:''}
  `;
  menu.classList.remove('hidden');
  if(anchorEl&&typeof anchorEl.getBoundingClientRect==='function'){
    const rect=anchorEl.getBoundingClientRect();
    const mRect=typeof menu.getBoundingClientRect==='function'?menu.getBoundingClientRect():{width:190,height:130};
    const vw=(typeof window!=='undefined'&&window.innerWidth)?window.innerWidth:1280;
    const vh=(typeof window!=='undefined'&&window.innerHeight)?window.innerHeight:800;
    const mW=mRect.width||190;
    const mH=mRect.height||130;
    let left=(rect.right||0)-mW;
    if(left<10)left=Math.max(10,rect.left||10);
    if(left+mW>vw-10)left=Math.max(10,vw-mW-10);
    let top=(rect.bottom||0)+6;
    if(top+mH>vh-10&&rect.top-mH-6>=10){
      top=rect.top-mH-6;
    }else if(top+mH>vh-10){
      top=Math.max(10,vh-mH-10);
    }
    menu.style.left=`${Math.round(left)}px`;
    menu.style.top=`${Math.round(top)}px`;
  }
}

function handleAdminDriverMenuAction(action, driverId){
  closeAdminDriverCardMenu();
  if(action==='edit')editDriver(driverId);
  else if(action==='profile')profile(driverId);
  else if(action==='delete')deleteDriver(driverId);
}

function renderAdminDriversGrid(a=active()){
  closeAdminDriverCardMenu();
  const container=document.getElementById('adminDrivers');
  if(!container)return;
  const globalOrg=currentOrgId();
  const effectiveOrg=syncAdminDriverFilterOptions(globalOrg);
  const aq=(document.getElementById('adminDriverSearch')?.value||'').trim().toLowerCase();
  const catFilter=document.getElementById('adminDriverCatFilter')?.value||'ALL';
  const teamFilter=document.getElementById('adminDriverTeamFilter')?.value||'ALL';
  const access=getCurrentAdminAccess();
  const orgs=getAdminDriverAvailableOrgs(access);
  const includeAllOrg=!isAdmin||access.isGlobalAdmin||orgs.length>1;
  const defaultOrg=(orgs.some(o=>o.id===globalOrg)||(globalOrg==='ALL'&&includeAllOrg))
    ? globalOrg
    : (includeAllOrg?'ALL':(orgs[0]?.id||'ALL'));

  const orgFilteredDrivers=(effectiveOrg==='ALL'||!OrgLib)
    ? (db.drivers||[])
    : OrgLib.getOrganizationDrivers(db,effectiveOrg);
  const editableDrivers=orgFilteredDrivers
    .filter(d=>!isAdmin||canCurrentAdminEditDriver(d))
    .slice()
    .sort((x,y)=>String(x.name||'').localeCompare(String(y.name||'')));
  const missingNumCount=(access.isGlobalAdmin?(db.drivers||[]):editableDrivers)
    .filter(d=>!OrgLib||OrgLib.driverNumberNumericKey(d.number)===null).length;
  const autoNumBtn=document.getElementById('btnAutoAssignNumbers');
  if(autoNumBtn)autoNumBtn.classList.toggle('hidden',missingNumCount===0);

  const matchedDrivers=editableDrivers.filter(d=>{
    const driverTeams=getDriverAdminTeams(d,effectiveOrg);
    const legacyTeamText=(effectiveOrg==='ALL'&&d.team&&!isNoTeamName(d.team))?String(d.team).trim():'';
    const driverCats=getDriverAdminCategories(d,effectiveOrg);
    const driverOrgs=OrgLib?OrgLib.getDriverOrganizations(db,d.id):[];

    if(catFilter!=='ALL'){
      if(!driverCats.includes(catFilter)&&!isDriverParticipatingInCategory(d.id,catFilter))return false;
    }
    if(teamFilter!=='ALL'){
      if(teamFilter==='NO_TEAM'){
        if(driverTeams.length>0||Boolean(legacyTeamText))return false;
      }else if(!driverTeams.some(t=>t.id===teamFilter)){
        return false;
      }
    }
    if(!aq)return true;
    const allOrgTeams=d.orgProfiles?Object.values(d.orgProfiles).map(p=>p?.team||'').join(' '):'';
    const orgNames=driverOrgs.map(o=>`${o.name||''} ${o.acronym||''}`).join(' ');
    const catNames=driverCats.map(cid=>{
      const cObj=categoryObject(cid);
      return `${cObj?.acronym||''} ${cObj?.name||''}`;
    }).join(' ');
    const teamNames=driverTeams.map(t=>t.name).join(' ');
    return `${d.name||''} ${d.nickname||''} ${d.team||''} ${teamNames} ${allOrgTeams} ${d.number||''} #${d.number||''} ${d.country||''} ${orgNames} ${catNames}`.toLowerCase().includes(aq);
  });

  const isFiltered=Boolean(aq)||catFilter!=='ALL'||teamFilter!=='ALL'||effectiveOrg!==defaultOrg;
  const sumEl=document.getElementById('adminDriversSummary');
  if(sumEl){
    const countTxt=isFiltered
      ? `${matchedDrivers.length} de ${editableDrivers.length} piloto${editableDrivers.length===1?'':'s'}`
      : `${editableDrivers.length} piloto${editableDrivers.length===1?'':'s'}`;
    sumEl.textContent=`${countTxt} · ${missingNumCount?`${missingNumCount} sin #`:'Todos con # único'}`;
  }
  const resetBtn=document.getElementById('btnResetAdminDriverFilters');
  if(resetBtn)resetBtn.classList.toggle('hidden',!isFiltered);

  container.innerHTML=matchedDrivers.map(d=>{
    const driverTeams=getDriverAdminTeams(d,effectiveOrg);
    const legacyTeamText=(effectiveOrg==='ALL'&&d.team&&!isNoTeamName(d.team))?String(d.team).trim():'';
    const teamLabel=driverTeams.length?driverTeams.map(t=>t.name).join(' · '):(legacyTeamText||'Sin equipo');
    const driverOrgs=OrgLib?OrgLib.getDriverOrganizations(db,d.id):[];
    const orgPillsHtml=driverOrgs.map(o=>`<span class="adminDriverOrgPill" title="${esc(o.name)}">${esc(o.acronym||o.name)}</span>`).join('');
    const driverCats=getDriverAdminCategories(d,effectiveOrg);
    const catBadgesHtml=driverCats.map(cid=>{
      const cObj=categoryObject(cid);
      return getCategoryBadge(cid,{showOrg:effectiveOrg==='ALL'&&hasDuplicateCategoryAcronymAcrossOrgs(cObj.acronym)});
    }).join('');
    return `<article class="adminDriverCard" role="listitem" tabindex="0" data-driver-id="${esc(d.id)}" onclick="openAdminDriverCardMenu(event,'${esc(d.id)}',this)" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openAdminDriverCardMenu(event,'${esc(d.id)}',this)}">
      <div class="adminDriverCardTop">
        ${avatar(d,'avatar adminDriverCardAvatar')}
        <div class="adminDriverCardInfo">
          <div class="adminDriverCardName" title="${esc(d.name+(d.nickname?' · '+d.nickname:''))}">${esc(d.name)}</div>
          <div class="adminDriverCardSub" title="${esc(teamLabel+(d.number?' · #'+d.number:''))}">
            <span class="adminDriverCardTeam">${esc(teamLabel)}</span>
            <span class="adminDriverCardDot">·</span>
            ${d.number?`<span class="adminDriverCardNum">#${esc(d.number)}</span>`:`<span class="adminDriverCardNum is-missing">Sin #</span>`}
          </div>
        </div>
        <button type="button" class="adminDriverMenuBtn" aria-label="Opciones de ${esc(d.name)}" aria-haspopup="menu" aria-expanded="false" title="Opciones" onclick="openAdminDriverCardMenu(event,'${esc(d.id)}',this)">⋮</button>
      </div>
      <div class="adminDriverCardTags">
        ${orgPillsHtml}${catBadgesHtml||(!orgPillsHtml?'<span class="adminDriverTagMuted">Sin asignar</span>':'')}
      </div>
    </article>`;
  }).join('')||`<div class="empty adminDriversEmpty">${(aq||catFilter!=='ALL'||teamFilter!=='ALL')?'No hay pilotos que coincidan con los filtros seleccionados.':'No hay pilotos autorizados en esta organización.'}</div>`;
}

function renderAdmin(a){
  if(!isSectionVisible('admin')){renderV04(a);return}
  if(isAdmin){document.getElementById('adminControls').classList.remove('hidden');document.getElementById('logoutBtn').classList.remove('hidden');document.getElementById('adminLogin').classList.add('hidden');}
  else{document.getElementById('adminControls').classList.add('hidden');document.getElementById('logoutBtn').classList.add('hidden');document.getElementById('adminLogin').classList.remove('hidden');}
  const curOrg=currentOrgId();
  const orgPill=document.getElementById('adminContextOrgPill');
  const seasonPill=document.getElementById('adminContextSeasonPill');
  if(orgPill)orgPill.textContent=curOrg==='ALL'?'🌐 RACECORE GLOBAL':`🏢 ${activeOrganization()?.name||curOrg}`;
  if(seasonPill)seasonPill.textContent=a?`🏆 ${a.name}`:'🏆 Sin campeonato activo';
  const yInp=document.getElementById('seasonYear');
  if(yInp&&!yInp.value)yInp.value=String(new Date().getFullYear());
  const dInp=document.getElementById('raceDate');
  if(dInp&&!dInp.value)dInp.value=new Date().toISOString().slice(0,10);

  renderAdminOrganizations();
  renderAdminCategories();
  if(typeof renderAdminNews==='function')renderAdminNews();

  const seasonQ=(document.getElementById('adminSeasonSearch')?.value||'').trim().toLowerCase();
  let activeSeasons=getOrgSeasons(false).filter(s=>!isSeasonComplete(s.id));
  if(seasonQ){
    activeSeasons=activeSeasons.filter(s=>`${s.name||''} ${s.year||''} ${getSeasonCategoryLabelText(s)}`.toLowerCase().includes(seasonQ));
  }
  let stHtml='';
  if(activeSeasons.length){
    stHtml=`<div class="adminChampTableWrap"><table class="adminChampTable"><thead><tr><th>Campeonato Activo</th><th>Estado</th><th>Pilotos</th><th style="text-align:right">Acciones</th></tr></thead><tbody>`+
    activeSeasons.map(x=>{
      let done=db.races.filter(r=>r.seasonId===x.id).length;
      let champ=championOf(x.id);
      let status=getSeasonStatus(x);
      let pCount=(x.driverIds||[]).length;
      let isActive=x.id===db.activeSeason;
      let catBadge=getSeasonCategoryBadgesHtml(x);
      return `<tr>
        <td>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            ${getSeasonOrgBadgeHtml(x,{compact:true})}
            <b style="font-size:15px">${esc(x.name)}</b>
            ${isActive?'<span class="statusBadge activa">ACTIVA</span>':''}
            ${catBadge}
            ${champ?`<span class="championTag" title="Campeón">${isMulticlassSeason(x)?'🏆 General: ':'🏆 '}${esc(champ.name)}</span>`:''}
          </div>
          <div class="muted small" style="margin-top:3px">
            ${esc(x.year||'Año no especificado')} · ${esc(getSeasonCategoryLabelText(x))} · ${done}/${x.rounds||'?'} rondas
          </div>
        </td>
        <td>
          <span class="statusBadge ${status.cls}">${status.icon} ${status.text}</span>
        </td>
        <td>
          <span class="pill" style="font-weight:700">👤 ${pCount} participantes</span>
        </td>
        <td style="text-align:right">
          <div class="toolbar" style="justify-content:flex-end;margin:0">
            <button class="btn green" style="padding:6px 11px;font-size:12px" onclick="activateSeason('${x.id}')">Usar</button>
            <button class="btn secondary" style="padding:6px 11px;font-size:12px" onclick="editSeason('${x.id}')">Editar</button>
            <button class="btn secondary seasonArchiveBtn" style="padding:6px 11px;font-size:12px" onclick="toggleArchiveSeason('${x.id}')">📦 Archivar</button>
            ${db.seasons.length>1?`<button class="btn danger" style="padding:6px 11px;font-size:12px" onclick="deleteSeason('${x.id}')">Eliminar</button>`:''}
          </div>
        </td>
      </tr>`;
    }).join('')+`</tbody></table></div>`;
  }else{
    stHtml=seasonQ
      ? `<div class="empty">No se encontró ningún campeonato activo que coincida con "${esc(seasonQ)}".</div>`
      : '<div class="empty">No hay campeonatos activos en este momento. Pulsa <b>+ Nuevo campeonato</b> o abre el histórico abajo.</div>';
  }
  document.getElementById('adminSeasons').innerHTML=stHtml;
  renderAdminFinishedSeasons();

  initNewSeasonMulticlassForm();
  renderNewSeasonDriversList();

  renderNewDriverTeamsForOrg(newDriverSelectedOrgId || (curOrg==='ALL'?(OrgLib?OrgLib.DEFAULT_ORG_ID:'org_minizrd'):curOrg));

  renderAdminDriversGrid(a);
  
  renderAdminTeams();

  const allCats=getAllCategoryObjects(true);
  const trackQ=(document.getElementById('adminTrackSearch')?.value||'').trim().toLowerCase();
  const orgTracksPool=(OrgLib&&curOrg!=='ALL')?OrgLib.getOrganizationTracks(db,curOrg):(db.tracks||[]);
  const matchedTracks=orgTracksPool.filter(t=>!trackQ||`${t.name||''} ${t.country||''} ${t.length||''}`.toLowerCase().includes(trackQ));
  document.getElementById('adminTracks').innerHTML=matchedTracks.map(t=>{
    let st=getTrackStats(t.id);
    let recPills=allCats.map(c=>{
      const rec=CategoriesLib.getTrackRecord(t,c.id);
      if(!rec?.time)return '';
      return `<span class="catBadge ${esc(c.className||'')} dynamicCatBadge" style="${CategoriesLib.buildCategoryStyleVars(c)};font-size:10px">${esc(c.acronym)}: ${esc(rec.time)} (${esc(driver(rec.driverId)?.name||'—')})</span>`;
    }).filter(Boolean).join('');
    return `<div class="card" style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
      <div>
        <b style="font-size:15px">${esc(t.name)}</b> · ${esc(t.country||'')} · ${esc(t.length||'')} · <span class="pill" style="font-weight:700">🏁 ${st.racesCount} carrera${st.racesCount===1?'':'s'}</span>
        <div style="margin-top:4px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          ${recPills||'<span class="subtle" style="font-size:11px">Sin récords de pista registrados</span>'}
        </div>
      </div>
      <div class="toolbar" style="margin:0">
        <button class="btn secondary" style="padding:6px 11px;font-size:12px" onclick="editTrack('${t.id}')">Editar</button>
        <button class="btn" style="padding:6px 11px;font-size:12px;background:#1e3a8a;border-color:#3b82f6" onclick="editTrackRecordsModal('${t.id}')">⏱️ Récords</button>
        <button class="btn danger" style="padding:6px 11px;font-size:12px" onclick="deleteTrack('${t.id}')">Eliminar</button>
      </div>
    </div>`;
  }).join('')||(trackQ?'<div class="empty">No hay pistas que coincidan con la búsqueda.</div>':'<p class="muted">No hay pistas.</p>');
  syncRaceSeasonRounds();
  syncRaceSeasonDrivers();
  renderAdminRaces();
  document.getElementById('pointsInput').value=db.points.join(',');
  document.getElementById('poleBonus').checked=!!db.pole;
  if(document.getElementById('fastBonus')) document.getElementById('fastBonus').checked=!!db.fast;
  const scorPrev=document.getElementById('adminScoringPreview');
  if(scorPrev){
    scorPrev.innerHTML=(db.points||[]).map((pt,idx)=>`<span class="pill" style="font-size:11px"><b>P${idx+1}:</b> ${pt} pts</span>`).join('')+(db.pole?'<span class="pill" style="font-size:11px;color:var(--electric)">🏁 Pole: +1 pt</span>':'');
  }
  renderV04(a);
  setAdminSection(adminActiveSection);
  setAdminChampSubtab(adminChampSubtab);
  setAdminSportSubtab(adminSportSubtab);
  setAdminContentSubtab(adminContentSubtab);
  renderAdminOverview(a);
  renderAdminForecasts();
  renderAdminStatsOverview();
  renderAdminSettings();
}

const mcFormDrafts={new:[],edit:[]};
const mcRosterDrafts={new:{},edit:{}};

function getMulticlassFormIds(prefix){
  if(prefix==='edit')return {list:'editClassList',roster:'editClassRoster',summary:'editRosterSummary',genPts:'editGeneralPoints',genPole:'editGeneralPole',toggle:'editMulticlassToggle',panel:'editMulticlassConfig',suggest:'editSeasonSuggestBar'};
  return {list:'newSeasonClassList',roster:'newSeasonClassRoster',summary:'newSeasonRosterSummary',genPts:'seasonGeneralPoints',genPole:'seasonGeneralPole',toggle:'seasonMulticlassToggle',panel:'seasonMulticlassConfig',suggest:'newSeasonSuggestBar'};
}

function buildDefaultLevelDrafts(){
  const org=activeOrganization();
  const orgPresets=(org&&Array.isArray(org.defaultClasses)&&org.defaultClasses.length>=2)?org.defaultClasses:null;
  const presets=orgPresets||(MulticlassLib?MulticlassLib.DEFAULT_MULTICLASS_CLASSES:[
    {id:'GTS',name:'GTS',acronym:'GTS',color:'#f59e0b',order:0},
    {id:'MASTER',name:'MASTER',acronym:'MASTER',color:'#a855f7',order:1},
    {id:'PRO_AM',name:'PRO/AM',acronym:'PRO/AM',color:'#2563eb',order:2}
  ]);
  const defaultPts=(db.points||[25,18,15,12,10,8,6,4,2,1]).join(',');
  return presets.map((p,idx)=>({
    ...p,
    order:idx,
    points:defaultPts,
    pole:!!db.pole
  }));
}

function syncDraftsFromSeason(prefix,season){
  if(!season||!isMulticlassSeason(season)){
    mcFormDrafts[prefix]=buildDefaultLevelDrafts();
    const roster={};
    if(season&&Array.isArray(season.driverIds)&&season.driverClasses){
      const validIds=new Set(mcFormDrafts[prefix].map(c=>c.id));
      season.driverIds.forEach(did=>{
        const cid=season.driverClasses[did];
        if(cid&&validIds.has(cid))roster[did]=cid;
      });
    }
    mcRosterDrafts[prefix]=roster;
    return;
  }
  const classes=getSeasonClassObjects(season);
  mcFormDrafts[prefix]=classes.map((cls,idx)=>{
    const sc=MulticlassLib?MulticlassLib.getClassScoringConfig(season,cls.id,db,normalizeCategory):{points:db.points,pole:!!db.pole};
    return {
      id:cls.id,
      name:cls.name,
      acronym:cls.acronym,
      color:cls.color,
      order:idx,
      points:MulticlassLib?MulticlassLib.formatPointsInput(sc.points):(db.points||[]).join(','),
      pole:!!sc.pole
    };
  });
  const roster={};
  const enrolled=Array.isArray(season.driverIds)?season.driverIds:db.drivers.map(d=>d.id);
  enrolled.forEach(did=>{
    const cid=getDriverClassInSeason(did,season);
    if(cid)roster[did]=cid;
  });
  mcRosterDrafts[prefix]=roster;
}

function readLevelDraftsFromDom(prefix){
  const ids=getMulticlassFormIds(prefix);
  const cards=[...document.querySelectorAll(`#${ids.list} .mcLevelRow`)];
  if(!cards.length){
    if(!mcFormDrafts[prefix]||mcFormDrafts[prefix].length<2)mcFormDrafts[prefix]=buildDefaultLevelDrafts();
    return mcFormDrafts[prefix];
  }
  const updated=cards.map((card,idx)=>{
    const prevId=card.dataset.levelId||'';
    const name=card.querySelector('.mcLvlName')?.value.trim()||prevId||`Clase ${idx+1}`;
    const acronym=(card.querySelector('.mcLvlAcronym')?.value.trim()||name).toUpperCase().slice(0,16);
    const color=card.querySelector('.mcLvlColor')?.value||'#3b82f6';
    const points=card.querySelector('.mcLvlPoints')?.value.trim()||(db.points||[]).join(',');
    const pole=!!card.querySelector('.mcLvlPole')?.checked;
    return {
      id:prevId||(MulticlassLib?MulticlassLib.normalizeClassId(acronym||name):acronym),
      name,
      acronym,
      color,
      order:idx,
      points,
      pole
    };
  });
  mcFormDrafts[prefix]=updated;
  return updated;
}

function renderMulticlassLevelEditor(prefix){
  const ids=getMulticlassFormIds(prefix);
  const el=document.getElementById(ids.list);
  if(!el)return;
  if(!mcFormDrafts[prefix]||!mcFormDrafts[prefix].length){
    mcFormDrafts[prefix]=buildDefaultLevelDrafts();
  }
  const list=mcFormDrafts[prefix];
  el.innerHTML=list.map((cls,idx)=>`<div class="mcLevelRow" data-level-id="${esc(cls.id)}" style="${CategoriesLib.buildCategoryStyleVars(cls)}">
    <div class="mcLevelOrderCol">
      <span class="mcOrderNum">#${idx+1}</span>
    </div>
    <div class="mcLevelFields">
      <div class="mcLevelTopInputs">
        <input type="color" class="mcLvlColor" value="${esc(cls.color||'#3b82f6')}" title="Color identificativo" onchange="updateMulticlassLevelField('${prefix}',${idx},'color',this.value)">
        <input class="mcLvlName" value="${esc(cls.name)}" placeholder="Nombre" onchange="updateMulticlassLevelField('${prefix}',${idx},'name',this.value)">
        <input class="mcLvlAcronym" value="${esc(cls.acronym)}" maxlength="16" placeholder="Siglas" onchange="updateMulticlassLevelField('${prefix}',${idx},'acronym',this.value)">
      </div>
      <div class="mcLevelScoreInputs">
        <input class="mcLvlPoints" value="${esc(cls.points)}" placeholder="25,18,15,12,10,8,6,4,2,1" title="Sistema de puntuación independiente para ${esc(cls.acronym)}" onchange="updateMulticlassLevelField('${prefix}',${idx},'points',this.value)">
        <label class="multiclassPoleCheck"><input type="checkbox" class="mcLvlPole" ${cls.pole?'checked':''} onchange="updateMulticlassLevelField('${prefix}',${idx},'pole',this.checked)"> +1 Pole ${esc(cls.acronym)}</label>
      </div>
    </div>
  </div>`).join('');
}

function renderMulticlassRosterBoard(prefix){
  const ids=getMulticlassFormIds(prefix);
  const board=document.getElementById(ids.roster);
  if(!board)return;
  if(!mcFormDrafts[prefix]||mcFormDrafts[prefix].length<2){
    mcFormDrafts[prefix]=buildDefaultLevelDrafts();
  }
  const classes=mcFormDrafts[prefix];
  const rosterMap=mcRosterDrafts[prefix]||{};
  const state=MulticlassLib
    ? MulticlassLib.getClassRosters(classes,rosterMap,db.drivers)
    : {classes,rosters:{},unassigned:db.drivers,assignedIds:[]};

  const summaryEl=ids.summary?document.getElementById(ids.summary):null;
  if(summaryEl){
    const parts=state.classes.map(c=>`${c.acronym}: ${(state.rosters[c.id]||[]).length}`);
    summaryEl.textContent=`${state.assignedIds.length} piloto${state.assignedIds.length===1?'':'s'} asignado${state.assignedIds.length===1?'':'s'} (${parts.join(' · ')})`;
  }

  const editSeasonObj=prefix==='edit'?db.seasons.find(x=>x.id===editingSeasonId):null;
  const unassignedOpts=state.unassigned.length
    ? '<option value="">-- Seleccionar piloto disponible --</option>'+state.unassigned.map(d=>`<option value="${esc(d.id)}">${esc(d.name)}${d.team?' ('+esc(d.team)+')':''}</option>`).join('')
    : '<option value="">(Todos los pilotos ya tienen clase)</option>';

  board.innerHTML=state.classes.map(cls=>{
    const members=state.rosters[cls.id]||[];
    const otherClasses=state.classes.filter(o=>o.id!==cls.id);
    return `<div class="mcRosterColumn" data-roster-class="${esc(cls.id)}" style="${CategoriesLib.buildCategoryStyleVars(cls)}">
      <div class="mcRosterColumnHead">
        <div style="display:flex;align-items:center;gap:7px">
          <span class="mcTabDot"></span>
          <b>${esc(cls.acronym)}</b>
        </div>
        <span class="mcRosterCount">${members.length}</span>
      </div>
      <div class="mcRosterAddRow">
        <select id="mcClassAddSel_${prefix}_${esc(cls.id)}" class="mcRosterSelect" ${state.unassigned.length?'':'disabled'}>${unassignedOpts}</select>
        <button type="button" class="btn green mcRosterAddBtn" onclick="addPilotToClassRoster('${prefix}','${esc(cls.id)}')" ${state.unassigned.length?'':'disabled'}>+ Agregar</button>
      </div>
      <div class="mcRosterPilotList">
        ${members.length?members.map(d=>{
          let teamSelHtml='';
          if(prefix==='edit'&&editSeasonObj){
            const curTeam=(editSeasonObj.driverTeams&&editSeasonObj.driverTeams[d.id]!==undefined)?editSeasonObj.driverTeams[d.id]:(d.teamId||null);
            const teamOpts='<option value="">(Sin equipo)</option>'+(db.teams||[]).filter(t=>!isNoTeamName(t.name)).map(t=>`<option value="${t.id}" ${curTeam===t.id?'selected':''}>🏎️ ${esc(t.name)}</option>`).join('');
            teamSelHtml=`<select class="mcRosterTeamSel" onchange="setSeasonDriverTeam('${editSeasonObj.id}','${d.id}',this.value)">${teamOpts}</select>`;
          }
          const moveBtns=otherClasses.map(oc=>`<button type="button" class="mcMoveBtn" style="${CategoriesLib.buildCategoryStyleVars(oc)}" title="Cambiar a ${esc(oc.acronym)}" onclick="movePilotInClassRoster('${prefix}','${esc(d.id)}','${esc(oc.id)}')">→ ${esc(oc.acronym)}</button>`).join('');
          return `<div class="mcRosterPilotCard" data-driver-id="${esc(d.id)}">
            <div class="mcRosterPilotTop">
              ${avatar(d,'avatar')}
              <div class="mcRosterPilotInfo">
                <b>${esc(d.name)}</b>
                <span class="muted small">${esc(d.team||'Sin equipo')}${d.number?' · #'+esc(d.number):''}</span>
                ${teamSelHtml}
              </div>
              <button type="button" class="mcRosterRemoveBtn" title="Quitar de ${esc(cls.acronym)}" onclick="removePilotFromClassRoster('${prefix}','${esc(d.id)}')">✕</button>
            </div>
            <div class="mcRosterMoveRow">
              <span class="subtle" style="font-size:10px">Mover a:</span>
              ${moveBtns}
            </div>
          </div>`;
        }).join(''):`<div class="mcRosterEmpty">Sin pilotos en ${esc(cls.acronym)}. Usa el selector superior para agregar.</div>`}
      </div>
    </div>`;
  }).join('');
}

function addPilotToClassRoster(prefix,classId){
  const sel=document.getElementById(`mcClassAddSel_${prefix}_${classId}`);
  const driverId=sel?.value||'';
  if(!driverId)return;
  mcRosterDrafts[prefix]=MulticlassLib
    ? MulticlassLib.assignDriverToClass(mcRosterDrafts[prefix],driverId,classId)
    : {...(mcRosterDrafts[prefix]||{}),[driverId]:classId};
  if(prefix==='edit'&&!editingSeasonParticipants.includes(driverId)){
    editingSeasonParticipants.push(driverId);
  }
  renderMulticlassRosterBoard(prefix);
}

function movePilotInClassRoster(prefix,driverId,targetClassId){
  if(!driverId||!targetClassId)return;
  mcRosterDrafts[prefix]=MulticlassLib
    ? MulticlassLib.assignDriverToClass(mcRosterDrafts[prefix],driverId,targetClassId)
    : {...(mcRosterDrafts[prefix]||{}),[driverId]:targetClassId};
  if(prefix==='edit'&&!editingSeasonParticipants.includes(driverId)){
    editingSeasonParticipants.push(driverId);
  }
  renderMulticlassRosterBoard(prefix);
}

function removePilotFromClassRoster(prefix,driverId){
  if(!driverId)return;
  if(prefix==='edit'){
    let d=driver(driverId);
    let hasRaces=db.races.some(r=>r.seasonId===editingSeasonId&&(r.results||r.grid||[]).some(x=>(typeof x==='string'?x:x.driverId)===driverId));
    if(hasRaces){
      if(!confirm(`El piloto "${d?.name||''}" tiene carreras registradas en este campeonato. ¿Deseas quitarlo?`))return;
    }
    editingSeasonParticipants=editingSeasonParticipants.filter(id=>id!==driverId);
  }
  mcRosterDrafts[prefix]=MulticlassLib
    ? MulticlassLib.removeDriverFromClasses(mcRosterDrafts[prefix],driverId)
    : (()=>{const cp={...(mcRosterDrafts[prefix]||{})};delete cp[driverId];return cp;})();
  renderMulticlassRosterBoard(prefix);
}

function loadDefaultLevelPresets(prefix){
  mcFormDrafts[prefix]=buildDefaultLevelDrafts();
  renderMulticlassLevelEditor(prefix);
  renderMulticlassRosterBoard(prefix);
  if(prefix==='new')renderMulticlassSuggestBar('new');
  if(prefix==='edit'){syncCurrentEditSeasonInputs();renderEditSeasonModal();}
}

function updateMulticlassLevelField(prefix,idx,field,value){
  const list=mcFormDrafts[prefix]||[];
  if(!list[idx])return;
  if(field==='acronym')list[idx].acronym=String(value||'').trim().toUpperCase().slice(0,16)||list[idx].acronym;
  else if(field==='pole')list[idx].pole=Boolean(value);
  else list[idx][field]=String(value||'').trim();
  renderMulticlassLevelEditor(prefix);
  renderMulticlassRosterBoard(prefix);
}

function renderMulticlassSuggestBar(prefix){
  const ids=getMulticlassFormIds(prefix);
  const bar=ids.suggest?document.getElementById(ids.suggest):null;
  if(!bar)return;
  const isMulti=!!document.getElementById(ids.toggle)?.checked;
  const classes=mcFormDrafts[prefix]||[];
  if(!isMulti||classes.length<2){
    bar.classList.add('hidden');
    bar.innerHTML='';
    return;
  }
  const prevCriterion=document.getElementById(`mcSuggestMetric_${prefix}`)?.value||'rating';
  const prevMode=document.getElementById(`mcSuggestMode_${prefix}`)?.value||'proportional';
  const prevThresholds={};
  bar.querySelectorAll('.mcThresholdInput').forEach(inp=>{prevThresholds[inp.dataset.levelId]=inp.value;});
  bar.classList.remove('hidden');
  bar.innerHTML=`<div class="mcSuggestRow">
    <span class="small" style="font-weight:800">💡 Distribución rápida opcional:</span>
    <select id="mcSuggestMetric_${prefix}" class="mcSuggestSelect">
      <option value="rating" ${prevCriterion==='rating'?'selected':''}>Rating general</option>
      <option value="categoryRating" ${prevCriterion==='categoryRating'?'selected':''}>Rating de categoría</option>
      <option value="starts" ${prevCriterion==='starts'?'selected':''}>Experiencia (salidas)</option>
      <option value="wins" ${prevCriterion==='wins'?'selected':''}>Victorias históricas</option>
    </select>
    <select id="mcSuggestMode_${prefix}" class="mcSuggestSelect" onchange="toggleSuggestThresholds('${prefix}')">
      <option value="proportional" ${prevMode==='proportional'?'selected':''}>Grupos proporcionales</option>
      <option value="thresholds" ${prevMode==='thresholds'?'selected':''}>Umbrales configurables</option>
    </select>
    <button type="button" class="btn secondary" style="padding:5px 10px;font-size:11px" onclick="applyMulticlassSuggestions('${prefix}')">Sugerir todos los pilotos</button>
  </div>
  <div id="mcSuggestThresholds_${prefix}" class="mcSuggestThresholds ${prevMode==='thresholds'?'':'hidden'}">
    <span class="muted small">Mínimo por clase (configurable):</span>
    ${classes.map((cls,i)=>`<label class="mcThresholdItem" style="${CategoriesLib.buildCategoryStyleVars(cls)}"><span>${esc(cls.acronym)} ≥</span><input type="number" class="mcThresholdInput" data-level-id="${esc(cls.id)}" value="${esc(prevThresholds[cls.id]||'')}" placeholder="${i===classes.length-1?'Resto':'Ej. 70'}"></label>`).join('')}
  </div>`;
}

function toggleSuggestThresholds(prefix){
  const mode=document.getElementById(`mcSuggestMode_${prefix}`)?.value;
  document.getElementById(`mcSuggestThresholds_${prefix}`)?.classList.toggle('hidden',mode!=='thresholds');
}

function applyMulticlassSuggestions(prefix){
  const classes=readLevelDraftsFromDom(prefix);
  if(classes.length<2||!MulticlassLib)return;
  const metric=document.getElementById(`mcSuggestMetric_${prefix}`)?.value||'rating';
  const mode=document.getElementById(`mcSuggestMode_${prefix}`)?.value||'proportional';
  const thresholds={};
  document.querySelectorAll(`#mcSuggestThresholds_${prefix} .mcThresholdInput`).forEach(inp=>{
    if(inp.value.trim()!=='')thresholds[inp.dataset.levelId]=Number(inp.value);
  });
  let vehCat='GT';
  if(prefix==='new')vehCat=document.querySelector('input[name="seasonCategoryRadio"]:checked')?.value||'GT';
  else if(prefix==='edit')vehCat=document.getElementById('mSC')?.value||db.seasons.find(x=>x.id===editingSeasonId)?.category||'GT';
  const targetDrivers=db.drivers.map(d=>{
    const tot=totalsFor(d);
    let score=0;
    if(metric==='rating')score=ratingFor(d,'general');
    else if(metric==='categoryRating')score=ratingFor(d,vehCat);
    else if(metric==='starts')score=tot.starts||0;
    else if(metric==='wins')score=tot.wins||0;
    return {driverId:d.id,name:d.name,score,tieBreaker:tot.points||0};
  });
  const suggested=MulticlassLib.suggestDriverClasses(targetDrivers,classes,{mode,thresholds});
  mcRosterDrafts[prefix]={...suggested};
  if(prefix==='edit'){
    editingSeasonParticipants=Object.keys(suggested);
  }
  renderMulticlassRosterBoard(prefix);
}

function collectMulticlassConfigFromForm(prefix){
  const ids=getMulticlassFormIds(prefix);
  const isMulti=!!document.getElementById(ids.toggle)?.checked;
  if(!isMulti)return {multiclass:false};
  const drafts=readLevelDraftsFromDom(prefix);
  const effectiveDrafts=drafts.length>=2?drafts:buildDefaultLevelDrafts();
  const genPtsRaw=document.getElementById(ids.genPts)?.value;
  const genPole=!!document.getElementById(ids.genPole)?.checked;
  const generalScoring={
    points:MulticlassLib?MulticlassLib.parsePointsInput(genPtsRaw,db.points):db.points,
    pole:genPole,
    fast:!!db.fast
  };
  const classes=[];
  const classScoring={};
  effectiveDrafts.forEach((cls,idx)=>{
    classes.push({
      id:cls.id,
      name:cls.name,
      acronym:cls.acronym,
      color:MulticlassLib?MulticlassLib.normalizeHexColor(cls.color):cls.color,
      order:idx
    });
    classScoring[cls.id]={
      points:MulticlassLib?MulticlassLib.parsePointsInput(cls.points,generalScoring.points):generalScoring.points,
      pole:!!cls.pole,
      fast:!!db.fast
    };
  });
  const validClassIds=new Set(classes.map(c=>c.id));
  const rawRoster=mcRosterDrafts[prefix]||{};
  const driverClasses={};
  Object.entries(rawRoster).forEach(([did,cid])=>{
    if(driver(did)&&validClassIds.has(cid)){
      driverClasses[did]=cid;
    }
  });
  const driverIds=Object.keys(driverClasses);
  return {multiclass:true,classes,generalScoring,classScoring,driverClasses,driverIds};
}

function initNewSeasonMulticlassForm(){
  const toggle=document.getElementById('seasonMulticlassToggle');
  const genPts=document.getElementById('seasonGeneralPoints');
  const genPole=document.getElementById('seasonGeneralPole');
  const rosterEl=document.getElementById('newSeasonClassRoster');
  if(!toggle||!rosterEl)return;
  if(genPts&&!genPts.value)genPts.value=(db.points||[]).join(',');
  if(genPole&&!genPole.dataset.initialized){genPole.checked=!!db.pole;genPole.dataset.initialized='1';}
  if(!mcFormDrafts.new||mcFormDrafts.new.length<2){
    mcFormDrafts.new=buildDefaultLevelDrafts();
  }
  renderMulticlassLevelEditor('new');
  renderMulticlassRosterBoard('new');
  toggleNewSeasonMulticlass(false);
}

function toggleNewSeasonMulticlass(rerenderDrivers=true){
  const isMulti=!!document.getElementById('seasonMulticlassToggle')?.checked;
  document.getElementById('seasonMulticlassConfig')?.classList.toggle('hidden',!isMulti);
  document.getElementById('newSeasonStandardDriversWrap')?.classList.toggle('hidden',isMulti);
  if(isMulti){
    if(!mcFormDrafts.new||mcFormDrafts.new.length<2){
      mcFormDrafts.new=buildDefaultLevelDrafts();
    }
    renderMulticlassLevelEditor('new');
    renderMulticlassRosterBoard('new');
    renderMulticlassSuggestBar('new');
  }else{
    renderMulticlassSuggestBar('new');
    if(rerenderDrivers)renderNewSeasonDriversList();
  }
}

function renderNewSeasonDriversList(orgId=null,resetSelection=false){
  const newDList=document.getElementById('newSeasonDriversList');
  if(!newDList)return;
  const targetOrgId=(orgId&&orgId!=='ALL')?orgId:(document.getElementById('seasonOrgSelect')?.value||(currentOrgId()==='ALL'?'org_minizrd':currentOrgId()));
  const orgDriverIds=new Set((OrgLib?OrgLib.getOrganizationDrivers(db,targetOrgId):db.drivers).map(d=>d.id));
  const prevChecked=resetSelection?new Map():new Map([...newDList.querySelectorAll('.newSeasonDriverCb')].map(cb=>[cb.value,cb.checked]));
  const sortedDrivers=(db.drivers||[]).slice().sort((a,b)=>Number(orgDriverIds.has(b.id))-Number(orgDriverIds.has(a.id))||String(a.name||'').localeCompare(String(b.name||'')));
  newDList.innerHTML=sortedDrivers.length?sortedDrivers.map(d=>{
    const inOrg=orgDriverIds.has(d.id);
    const checked=prevChecked.size?(prevChecked.get(d.id)!==false):(orgDriverIds.size?inOrg:true);
    return `<label class="addPilotItem" style="font-size:12px"><input type="checkbox" class="newSeasonDriverCb" value="${d.id}" ${checked?'checked':''}>${avatar(d,'avatar')}<div style="overflow:hidden;text-overflow:ellipsis;flex:1"><b>${esc(d.name)}</b><div class="muted" style="font-size:10px">${esc(d.team||'')}${inOrg?'':' · Otra org.'}</div></div></label>`;
  }).join(''):'<span class="muted small">No hay pilotos registrados todavía.</span>';
}

function toggleAllInitialDrivers(checked){
  document.querySelectorAll('.newSeasonDriverCb').forEach(cb=>cb.checked=checked);
}

async function addSeason(){
  let n=seasonName.value.trim(),rounds=Number(seasonRounds.value)||0;
  if(!n)return alert('Escribe el nombre del campeonato');
  if(rounds<1)return alert('Indica cuántas rondas tendrá el campeonato.');
  const targetOrgId=document.getElementById('seasonOrgSelect')?.value?.trim()||(currentOrgId()==='ALL'?'org_minizrd':currentOrgId());
  const targetOrgObj=OrgLib?OrgLib.getOrganization(db,targetOrgId):null;
  if(!targetOrgId||targetOrgId==='ALL'){
    return alert('Debes seleccionar una organización válida para crear el campeonato.');
  }
  const orgActiveCats=getOrgCategoryObjects(targetOrgId,false);
  if(!orgActiveCats.length){
    return alert(`La organización "${targetOrgObj?.name||targetOrgId}" todavía no tiene categorías activas.\n\nCrea primero al menos una categoría para esta organización en "Gestión de Categorías por Organización".`);
  }
  let catEl=document.querySelector('input[name="seasonCategoryRadio"]:checked');
  let vehCat=catEl?catEl.value.trim():'';
  if(!vehCat)return alert('Debes seleccionar una categoría de vehículos oficial de esta organización.');
  const normVehCat=normalizeCategory(vehCat,targetOrgId);
  if(CategoriesLib.getCategoryOrganizationId(db,normVehCat)!==targetOrgId){
    return alert(`La categoría seleccionada no pertenece a "${targetOrgObj?.name||targetOrgId}". Selecciona una categoría perteneciente a esa organización.`);
  }
  const mcCfg=collectMulticlassConfigFromForm('new');
  if(mcCfg.error)return alert(mcCfg.error);
  let cat=mcCfg.multiclass
    ? `${categoryLabel(normVehCat)} · MULTICLASE (${mcCfg.classes.map(c=>c.acronym).join(' / ')})`
    : categoryLabel(normVehCat);
  let champType=document.getElementById('seasonChampType')?.value||'both';
  let id='s'+Date.now();
  let selectedDrivers=mcCfg.multiclass
    ? mcCfg.driverIds
    : [...document.querySelectorAll('.newSeasonDriverCb:checked')].map(cb=>cb.value);
  let desc=seasonDesc.value.trim();
  let rules=document.getElementById('seasonRulesV04')?.value.trim()||desc;
  let image=await fileToDataURL(document.getElementById('seasonImageV04')?.files?.[0]);
  let year=seasonYear.value.trim();
  let driverTeams={};
  let driverClasses=mcCfg.multiclass?{...mcCfg.driverClasses}:{};
  selectedDrivers.forEach(did=>{
    let d=driver(did);
    driverTeams[did]=(d?.teamId && db.teams.some(t=>t.id===d.teamId))?d.teamId:null;
  });
  let previousActiveSeason=db.activeSeason;
  let previousCategories=new Map(selectedDrivers.map(did=>[did,[...(driver(did)?.categories||[])]]));
  const disciplineId=document.getElementById('seasonDiscipline')?.value||targetOrgObj?.defaultDiscipline||'miniz';
  const raceFormat=document.getElementById('seasonRaceFormat')?.value||'sprint';
  const dropWorstRounds=Math.max(0,Number(document.getElementById('seasonDropWorst')?.value||0)||0);
  const tieBreaker=document.getElementById('seasonTieBreaker')?.value||'wins_podiums_best';
  const newSeasonObj={
    id,
    organizationId:targetOrgId,
    disciplineId,
    raceFormat,
    dropWorstRounds,
    tieBreaker,
    name:n,
    year,
    rounds,
    category:normVehCat,
    multiclass:!!mcCfg.multiclass,
    classes:mcCfg.multiclass?mcCfg.classes:[],
    generalScoring:mcCfg.multiclass?mcCfg.generalScoring:null,
    classScoring:mcCfg.multiclass?mcCfg.classScoring:{},
    driverClasses,
    desc,
    rules,
    image,
    schedule:[],
    champType,
    driverIds:selectedDrivers,
    driverTeams,
    archived:false
  };
  db.seasons.push(newSeasonObj);
  selectedDrivers.forEach(did=>{
    let d=driver(did);
    if(d){
      d.categories=[...new Set([...(d.categories||[]),normVehCat])];
      d.organizationIds=[...new Set([...(Array.isArray(d.organizationIds)?d.organizationIds:[]),targetOrgId])];
    }
  });
  db.activeSeason=id;
  const saved=await save();
  if(!saved){
    db.seasons=db.seasons.filter(s=>s.id!==id);
    db.activeSeason=previousActiveSeason;
    previousCategories.forEach((categories,did)=>{let d=driver(did);if(d)d.categories=categories});
    cacheCurrentDb('rollback');
    render();
    return;
  }
  seasonName.value=seasonYear.value=seasonRounds.value=seasonDesc.value='';
  mcRosterDrafts.new={};
  if(document.getElementById('seasonMulticlassToggle')){
    document.getElementById('seasonMulticlassToggle').checked=false;
    toggleNewSeasonMulticlass(true);
  }
  const defaultResetCat=orgActiveCats[0]?.id||'';
  document.querySelectorAll('input[name="seasonCategoryRadio"]').forEach(r=>{r.checked=(r.value===defaultResetCat);});
  if(typeof updateCatRadioStyle==='function')updateCatRadioStyle();
  toggleAdminDrawer('drawerNewSeason',false);
  alert(`Campeonato "${n}" (${cat}) creado y confirmado en Firebase (${targetOrgObj?.name||targetOrgId}) con ${selectedDrivers.length} pilotos participantes.`);
}

function activateSeason(id){db.activeSeason=id;save()}

/* Gestión de Escuderías en el Panel de Administrador */
function previewNewTeamLogo(e){
  let f=e.target.files?.[0],el=document.getElementById('newTeamLogoPreview');
  if(!el)return;
  if(!f){el.innerHTML='';return}
  let u=URL.createObjectURL(f);
  el.innerHTML=`<div style="display:flex;align-items:center;gap:12px;margin-top:10px">
    <span class="small muted" style="font-weight:700">Vista previa recuadro:</span>
    <img src="${u}" class="teamLogo" alt="Vista previa logo" onload="URL.revokeObjectURL('${u}')">
  </div>`;
}

async function addTeam(){
  let name=document.getElementById('newTeamName')?.value.trim();
  if(!name)return alert('Escribe el nombre del equipo o escudería.');
  if(isNoTeamName(name)){
    return alert('Nombre no válido para una escudería.');
  }
  if(db.teams.some(t=>t.name.trim().toLowerCase()===name.toLowerCase())){
    return alert(`Ya existe un equipo registrado con el nombre "${name}".`);
  }
  let country=document.getElementById('newTeamCountry')?.value.trim()||'';
  let bio=document.getElementById('newTeamBio')?.value.trim()||'';
  let f=document.getElementById('newTeamLogoFile')?.files?.[0];
  let logo=f?await fileToDataURL(f):'';

  let newT={
    id:'team_'+Date.now(),
    organizationId:currentOrgId()==='ALL'?'org_minizrd':currentOrgId(),
    name,
    country,
    logo,
    bio,
    driverIds:[],
    bossDriverId:null
  };
  db.teams.push(newT);
  renderAdminTeams();
  const saved=await save();
  if(!saved){
    db.teams=db.teams.filter(t=>t.id!==newT.id);
    cacheCurrentDb('rollback');
    renderAdminTeams();
    return;
  }
  document.getElementById('newTeamName').value='';
  document.getElementById('newTeamCountry').value='';
  document.getElementById('newTeamBio').value='';
  if(document.getElementById('newTeamLogoFile'))document.getElementById('newTeamLogoFile').value='';
  if(document.getElementById('newTeamLogoPreview'))document.getElementById('newTeamLogoPreview').innerHTML='';
  toggleAdminDrawer('drawerNewTeam',false);
  renderAdminTeams();
  alert(`Equipo "${name}" creado y confirmado en Firebase.`);
}

function renderAdminTeams(){
  let el=document.getElementById('adminTeams');
  if(!el)return;
  let q=(document.getElementById('adminTeamSearch')?.value||'').trim().toLowerCase();
  let list=(db.teams||[]).filter(t=>!isNoTeamName(t.name));
  if(q){
    list=list.filter(t=>(t.name+' '+(t.country||'')).toLowerCase().includes(q));
  }
  if(!list.length){
    el.innerHTML='<div class="empty">No hay equipos registrados o no coinciden con la búsqueda.</div>';
    return;
  }
  let activeSeasonId=db.activeSeason;
  let s=db.seasons.find(x=>x.id===activeSeasonId);

  el.innerHTML=list.map(t=>{
    let totals=teamHistoricalTotals(t.id);
    let currentDrivers=sortTeamDriversByPerformance(getTeamOfficialDrivers(t.id), t.id);

    return `<div class="card adminDriverItem" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
      <div style="display:flex;align-items:center;gap:12px">
        ${t.logo?`<img src="${esc(t.logo)}" class="teamLogo" style="width:84px;height:38px;border-radius:8px;padding:2px 4px" onerror="this.outerHTML='<div class=&quot;teamLogoFallback&quot; style=&quot;width:84px;height:38px;border-radius:8px;font-size:14px&quot;>${esc(initials(t.name))}</div>'">`:`<div class="teamLogoFallback" style="width:84px;height:38px;border-radius:8px;font-size:14px">${esc(initials(t.name))}</div>`}
        <div>
          <b style="font-size:15px">${esc(t.name)}</b>
          <div class="small muted">${esc(t.country||'Sin país')} · ${totals.titles} títulos · ${totals.wins} vict. · ${totals.podiums} podios · ${totals.points} pts</div>
          <div class="small muted" style="margin-top:2px">Pilotos en activo: ${currentDrivers.map((d, idx) => {
            let role = idx === 0 ? '1.er Piloto' : (idx === 1 ? '2.º Piloto' : `${idx + 1}.º Piloto`);
            let isBoss = Boolean(t.bossDriverId && d.id === t.bossDriverId);
            return `${isBoss ? `<b>${esc(d.name)}</b>` : esc(d.name)} (${role}${isBoss ? ' · 🏆 Jefe' : ''})`;
          }).join(', ')||'Ninguno'}</div>
        </div>
      </div>
      <div class="toolbar" style="margin:0">
        <button class="btn secondary" style="padding:6px 11px;font-size:12px" onclick="showTeamProfile('${t.id}')">Ver perfil</button>
        <button class="btn secondary" style="padding:6px 11px;font-size:12px" onclick="editTeam('${t.id}')">Editar</button>
        <button class="btn danger" style="padding:6px 11px;font-size:12px" onclick="deleteTeam('${t.id}')">Eliminar</button>
      </div>
    </div>`;
  }).join('');
}

let currentEditTeamDriverIds = [];
let currentEditTeamBossDriverId = '';
let currentEditTeamId = '';

function setTeamBoss(teamId, driverId){
  let t = team(teamId);
  if(!t) return false;
  if(!isAdmin){
    loginForm();
    return false;
  }
  if(driverId && !getTeamOfficialDrivers(teamId).some(d => d.id === driverId)){
    alert('El Jefe de Equipo debe ser uno de los pilotos oficiales de esta escudería.');
    return false;
  }
  t.bossDriverId = driverId || null;
  save();
  showTeamProfile(teamId);
  renderTeams();
  if(document.getElementById('adminTeams')) renderAdminTeams();
  return true;
}

function editTeam(id){
  let t = team(id);
  if(!t) return;
  if(!isAdmin){
    loginForm();
    return;
  }

  // Initialize currentEditTeamDriverIds with official team drivers ordered by performance
  let currentList = sortTeamDriversByPerformance(getTeamOfficialDrivers(id), id).map(d => d.id);
  currentEditTeamId = id;
  currentEditTeamDriverIds = [...currentList];
  currentEditTeamBossDriverId = t.bossDriverId || '';

  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <div class="modalScroll" style="max-height:85vh">
      <h2>⚙️ Editar Escudería: ${esc(t.name)}</h2>
      <p class="muted small" style="margin:-6px 0 16px">Configuración oficial de la escudería y asignación de pilotos en todas las categorías.</p>

      <div class="formrow">
        <div style="flex:2;min-width:180px">
          <label class="small muted">Nombre del equipo</label>
          <input id="mTeamName" value="${esc(t.name)}" placeholder="Nombre de la escudería">
        </div>
        <div style="flex:1.5;min-width:140px">
          <label class="small muted">País</label>
          <input id="mTeamCountry" value="${esc(t.country||'')}" placeholder="País">
        </div>
        <div style="flex:1;min-width:120px">
          <label class="small muted">Logo (PNG con fondo transparente)</label>
          <label class="filePicker">📷 Cambiar logo<input id="mTeamLogoFile" type="file" accept="image/*" onchange="previewEditTeamLogo(event)"></label>
        </div>
      </div>
      <div id="editTeamLogoPreview" style="margin-top:8px">
        ${t.logo ? `
          <div style="display:flex;align-items:center;gap:12px">
            <span class="small muted" style="font-weight:700">Logo actual:</span>
            <img src="${esc(t.logo)}" class="teamLogo" alt="${esc(t.name)}">
          </div>
        ` : '<span class="muted small">Sin logo asignado</span>'}
      </div>
      <div style="margin-top:10px">
        <label class="small muted">Historia / Descripción</label>
        <textarea id="mTeamBio" placeholder="Historia, logros o descripción..." style="min-height:70px">${esc(t.bio||'')}</textarea>
      </div>

      <!-- GESTIÓN DE PILOTOS DEL EQUIPO -->
      <div class="teamDriversManageBox" style="margin-top:20px">
        <div style="margin-bottom:12px">
          <h3 style="margin:0 0 2px;font-size:16px;color:var(--navy)">👥 Pilotos Asignados a la Escudería</h3>
          <p class="muted small" style="margin:0">Los pilotos pertenecerán a esta escudería en todas las categorías donde compitan. El 1.er y 2.º piloto se ordenan según estadísticas acumuladas, mientras que el cargo de Jefe de Equipo es una designación manual.</p>
        </div>

        <div id="editTeamDriversList" style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px">
          ${renderEditTeamDriversListHtml()}
        </div>

        <!-- ASIGNACIÓN MANUAL DE JEFE DE EQUIPO -->
        <div style="margin-bottom:14px;padding:10px 12px;background:#FEF7E6;border:1px solid rgba(182,106,19,0.35);border-radius:10px">
          <label class="small muted" style="font-weight:800;display:block;margin-bottom:4px;color:var(--gold)">👑 ASIGNACIÓN DE JEFE DE EQUIPO (CARGO OFICIAL)</label>
          <p class="muted small" style="margin:0 0 8px">Designa cuál de los pilotos ocupa el cargo de Jefe de Equipo (independiente de quién sea el 1.er o 2.º piloto por rendimiento):</p>
          <select id="mTeamBossDriver" style="width:100%;padding:7px 10px;border-radius:8px;font-weight:700" onchange="currentEditTeamBossDriverId=this.value;let listEl=document.getElementById('editTeamDriversList');if(listEl)listEl.innerHTML=renderEditTeamDriversListHtml()">
            ${renderEditTeamBossOptionsHtml()}
          </select>
        </div>

        <!-- AGREGAR PILOTO A ESTE EQUIPO -->
        <div style="padding-top:12px;border-top:1px dashed var(--border)">
          <label class="small muted" style="font-weight:700;display:block;margin-bottom:6px">AGREGAR PILOTO A ESTE EQUIPO</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <select id="selAddDriverToTeam" style="flex:1;min-width:220px">
              ${renderAddDriverOptionsHtml()}
            </select>
            <button class="btn secondary" type="button" onclick="addDriverToCurrentEditTeam()" style="white-space:nowrap;padding:7px 14px">
              + Agregar piloto a este equipo
            </button>
          </div>
        </div>
      </div>

      <div class="toolbar" style="margin-top:20px;justify-content:flex-end">
        <button class="btn secondary" onclick="closeModal()">Cancelar</button>
        <button class="btn" onclick="updateTeamFromForm('${id}')">💾 Guardar cambios</button>
      </div>
    </div>
  `);
}

function renderEditTeamDriversListHtml(){
  if(!currentEditTeamDriverIds.length){
    return '<div class="muted small" style="padding:12px;text-align:center;background:#F6F8FB;border:1px dashed var(--border);border-radius:8px">No hay pilotos asignados a este equipo. Selecciona uno abajo para agregarlo.</div>';
  }
  let orderedIds = currentEditTeamId
    ? sortTeamDriversByPerformance(currentEditTeamDriverIds.map(driver).filter(Boolean), currentEditTeamId).map(d => d.id)
    : [...currentEditTeamDriverIds];
  return orderedIds.map((did, idx) => {
    let d = driver(did);
    if(!d) return '';
    let cats = getDriverCategories(d.id);
    let catBadges = cats.map(c => getCategoryBadge(c)).join(' ');
    let isBoss = (currentEditTeamBossDriverId === did);
    let bossTag = isBoss ? '<span class="teamBossBadge" style="font-size:9px;padding:1px 6px;margin-left:4px">🏆 JEFE</span>' : '';
    let roleCls = idx === 0 ? 'p1' : (idx === 1 ? 'p2' : 'other');
    let roleLabel = idx === 0 ? '1.er Piloto' : (idx === 1 ? '2.º Piloto Oficial' : `${idx + 1}.º Piloto`);

    return `
      <div class="editTeamDriverItem ${isBoss ? 'isTeamBoss' : ''}">
        <span class="editTeamDriverRole ${roleCls}">${roleLabel}</span>
        ${avatar(d, 'avatar')}
        <div style="flex:1;overflow:hidden">
          <div style="display:flex;align-items:center;gap:6px">
            <b style="font-size:14px;color:var(--navy)">${esc(d.name)}</b>
            ${bossTag}
          </div>
          <div class="muted small" style="display:flex;align-items:center;gap:6px;margin-top:2px">
            <span>${d.country ? esc(d.country) : 'Sin país'}</span>
            ${catBadges}
          </div>
        </div>
        <div style="display:flex;gap:4px">
          <button type="button" class="btnActionMini danger" onclick="removeDriverFromCurrentEditTeam('${d.id}')" title="Quitar de este equipo">🗑️ Quitar</button>
        </div>
      </div>`;
  }).join('');
}

function renderEditTeamBossOptionsHtml(){
  let orderedIds = currentEditTeamId
    ? sortTeamDriversByPerformance(currentEditTeamDriverIds.map(driver).filter(Boolean), currentEditTeamId).map(d => d.id)
    : [...currentEditTeamDriverIds];
  return '<option value="">-- Sin Jefe de Equipo Asignado --</option>' + orderedIds.map((did, idx) => {
    let d = driver(did);
    return `<option value="${did}" ${currentEditTeamBossDriverId === did ? 'selected' : ''}>${idx === 0 ? 'Primer Piloto' : (idx === 1 ? 'Segundo Piloto' : `${idx + 1}.º Piloto`)}: ${esc(d?.name || did)}</option>`;
  }).join('');
}

function renderAddDriverOptionsHtml(){
  let available = db.drivers.filter(d => !currentEditTeamDriverIds.includes(d.id));
  if(!available.length){
    return '<option value="">Todos los pilotos ya están asignados a este equipo</option>';
  }
  return '<option value="">-- Seleccionar piloto para agregar --</option>' + available.map(d => {
    let cats = getDriverCategories(d.id);
    let currentTeamInfo = d.team ? ` · Actualmente en ${esc(d.team)}` : ' · Sin equipo';
    return `<option value="${d.id}">${esc(d.name)} [${cats.map(categoryLabel).join('/')||'GTS'}]${currentTeamInfo}</option>`;
  }).join('');
}

function addDriverToCurrentEditTeam(){
  let sel = document.getElementById('selAddDriverToTeam');
  if(!sel || !sel.value) return alert('Selecciona un piloto de la lista para agregar.');
  let did = sel.value;
  if(!currentEditTeamDriverIds.includes(did)){
    currentEditTeamDriverIds.push(did);
  }
  let listEl = document.getElementById('editTeamDriversList');
  if(listEl) listEl.innerHTML = renderEditTeamDriversListHtml();
  sel.innerHTML = renderAddDriverOptionsHtml();
  let bossSel = document.getElementById('mTeamBossDriver');
  if(bossSel) bossSel.innerHTML = renderEditTeamBossOptionsHtml();
}

function removeDriverFromCurrentEditTeam(did){
  currentEditTeamDriverIds = currentEditTeamDriverIds.filter(id => id !== did);
  if(currentEditTeamBossDriverId === did) currentEditTeamBossDriverId = '';
  let listEl = document.getElementById('editTeamDriversList');
  if(listEl) listEl.innerHTML = renderEditTeamDriversListHtml();
  let sel = document.getElementById('selAddDriverToTeam');
  if(sel) sel.innerHTML = renderAddDriverOptionsHtml();
  let bossSel = document.getElementById('mTeamBossDriver');
  if(bossSel) bossSel.innerHTML = renderEditTeamBossOptionsHtml();
}

function previewEditTeamLogo(e){
  let f=e.target.files?.[0],el=document.getElementById('editTeamLogoPreview');
  if(!el||!f)return;
  let u=URL.createObjectURL(f);
  el.innerHTML=`<div style="display:flex;align-items:center;gap:12px">
    <span class="small muted" style="font-weight:700">Nuevo logo:</span>
    <img src="${u}" class="teamLogo" alt="Vista previa logo" onload="URL.revokeObjectURL('${u}')">
  </div>`;
}

async function updateTeamFromForm(id){
  let t=team(id);
  if(!t)return;
  let newName=document.getElementById('mTeamName')?.value.trim();
  if(!newName)return alert('El nombre del equipo no puede estar vacío.');
  if(isNoTeamName(newName))return alert('Nombre no permitido.');
  let oldName=t.name;
  t.name=newName;
  t.country=document.getElementById('mTeamCountry')?.value.trim()||'';
  t.bio=document.getElementById('mTeamBio')?.value.trim()||'';
  let f=document.getElementById('mTeamLogoFile')?.files?.[0];
  if(f){
    t.logo=await fileToDataURL(f);
  }

  // Update drivers
  let oldAssigned = db.drivers.filter(d => d.teamId === id || d.team === oldName);
  t.driverIds = [...currentEditTeamDriverIds];
  let bossId = document.getElementById('mTeamBossDriver')?.value || currentEditTeamBossDriverId || null;
  t.bossDriverId = (bossId && t.driverIds.includes(bossId)) ? bossId : null;

  // Set team for assigned drivers
  t.driverIds.forEach(did => {
    syncDriverTeam(did, id);
  });

  // Unset team for removed drivers
  oldAssigned.forEach(od => {
    if(!t.driverIds.includes(od.id) && od.teamId === id){
      syncDriverTeam(od.id, null);
    }
  });

  // Update season driverTeams maps
  db.seasons.forEach(s => {
    if(s.driverTeams){
      t.driverIds.forEach(did => {
        s.driverTeams[did] = id;
      });
      oldAssigned.forEach(od => {
        if(!t.driverIds.includes(od.id) && s.driverTeams[od.id] === id){
          s.driverTeams[od.id] = null;
        }
      });
    }
  });

  closeModal();
  save();
  renderTeams();
  renderAdminTeams();
  alert(`Equipo "${newName}" y sus pilotos actualizados correctamente.`);
}

async function deleteTeam(id){
  let t=team(id);
  if(!t)return;
  let confirmed=await confirmAdminPassword(
    'Eliminar Escudería',
    `¿Estás seguro de que deseas eliminar permanentemente la escudería <b>"${esc(t.name)}"</b>?<br><br>Los pilotos que pertenecían a este equipo quedarán como pilotos independientes (sin equipo asignado).`
  );
  if(!confirmed)return;
  let tName=t.name;
  db.drivers.forEach(d=>{
    if(d.teamId===id||d.team===tName){
      d.teamId=null;
      d.team='';
    }
  });
  db.seasons.forEach(s=>{
    if(s.driverTeams){
      Object.keys(s.driverTeams).forEach(did=>{
        if(s.driverTeams[did]===id)s.driverTeams[did]=null;
      });
    }
  });
  db.races.forEach(r=>{
    (r.results||r.grid||[]).forEach(x=>{
      if(x&&x.teamId===id)x.teamId=null;
    });
  });
  db.teams=db.teams.filter(x=>x.id!==id);
  save({allowedDeletions:[`teams/${id}`]});
  renderAdminTeams();
  alert(`Equipo "${tName}" eliminado correctamente.`);
}

let editingSeasonId=null;
let editingSeasonParticipants=[];
let addPilotDrawerOpen=false;

function editSeason(id){
  let s=db.seasons.find(x=>x.id===id);
  if(!s)return;
  editingSeasonId=id;
  editingSeasonParticipants=Array.isArray(s.driverIds)?[...s.driverIds]:db.drivers.map(d=>d.id);
  addPilotDrawerOpen=false;
  delete s._tempMulticlass;
  delete s._tempGeneralPoints;
  delete s._tempGeneralPole;
  delete s._tempChampType;
  delete s._tempDisciplineId;
  delete s._tempRaceFormat;
  delete s._tempDropWorst;
  delete s._tempTieBreaker;
  syncDraftsFromSeason('edit',s);
  renderEditSeasonModal();
}

function toggleEditSeasonMulticlass(){
  syncCurrentEditSeasonInputs();
  renderEditSeasonModal();
}

function setSeasonDriverClass(seasonId, driverId, classId){
  let s=db.seasons.find(x=>x.id===seasonId);
  if(!s)return;
  if(!s.driverClasses||typeof s.driverClasses!=='object')s.driverClasses={};
  const co=getSeasonClassObject(s,classId);
  // Aplica la reclasificación a futuro conservando intacta la clase registrada en resultados históricos
  s.driverClasses[driverId]=co.id;
  save();
  if(editingSeasonId===seasonId&&document.getElementById('modal')?.innerHTML){
    syncCurrentEditSeasonInputs();
    renderEditSeasonModal();
  }
}

function applyDriverClassToHistory(seasonId, driverId){
  let s=db.seasons.find(x=>x.id===seasonId);
  let d=driver(driverId);
  if(!s||!d)return;
  const targetClassId=s.driverClasses?.[driverId]||getSeasonClasses(s)[0];
  const co=getSeasonClassObject(s,targetClassId);
  const affectedRaces=db.races.filter(r=>r.seasonId===seasonId&&(r.results||r.grid||[]).some(x=>x&&typeof x==='object'&&x.driverId===driverId&&x.classId!==co.id));
  if(!affectedRaces.length)return alert(`${d.name} ya tiene todos sus resultados históricos registrados en la clase ${co.acronym}.`);
  if(!confirm(`Corrección administrativa explícita:\n\n¿Deseas cambiar la clase de "${d.name}" a "${co.acronym}" en ${affectedRaces.length} carrera(s) histórica(s) ya registrada(s) en este campeonato?\n\nEsto recalculará las clasificaciones de las clases afectadas.`))return;
  affectedRaces.forEach(r=>{
    (r.results||r.grid||[]).forEach(x=>{
      if(x&&typeof x==='object'&&x.driverId===driverId){
        x.classId=co.id;
      }
    });
  });
  save();
  if(editingSeasonId===seasonId&&document.getElementById('modal')?.innerHTML){
    syncCurrentEditSeasonInputs();
    renderEditSeasonModal();
  }
}

function renderEditSeasonModal(){
  let s=db.seasons.find(x=>x.id===editingSeasonId);
  if(!s)return closeModal();
  let status=getSeasonStatus(s);
  let done=db.races.filter(r=>r.seasonId===s.id).length;
  let enrolledDrivers=editingSeasonParticipants.map(id=>driver(id)).filter(Boolean);
  let availableDrivers=db.drivers.filter(d=>!editingSeasonParticipants.includes(d.id));
  const isMulti=s._tempMulticlass!==undefined?Boolean(s._tempMulticlass):isMulticlassSeason(s);
  if(isMulti&&(!mcFormDrafts.edit||mcFormDrafts.edit.length<2)){
    mcFormDrafts.edit=buildDefaultLevelDrafts();
  }
  const levelClasses=isMulti?(mcFormDrafts.edit||[]):[];
  const levelIds=levelClasses.map(c=>c.id);
  const genCfg=MulticlassLib?MulticlassLib.getGeneralScoringConfig(s,db):{points:db.points,pole:db.pole};
  const genPtsStr=s._tempGeneralPoints!==undefined?s._tempGeneralPoints:(MulticlassLib?MulticlassLib.formatPointsInput(genCfg.points):(db.points||[]).join(','));
  const genPoleVal=s._tempGeneralPole!==undefined?Boolean(s._tempGeneralPole):Boolean(genCfg.pole);
  const seasonRaces=db.races.filter(r=>r.seasonId===s.id);

  const seasonOrgId=s.organizationId||CategoriesLib.DEFAULT_ORG_ID;
  const seasonOrgObj=OrgLib?OrgLib.getOrganization(db,seasonOrgId):null;

  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap">
      <h2 style="margin:0">Editar campeonato</h2>
      ${seasonOrgObj?`<span class="adminCatOrgPill">🏢 ${esc(seasonOrgObj.name)}</span>`:''}
      <span class="statusBadge ${status.cls}">${status.icon} ${status.text} (${done}/${s.rounds||'?'} rondas)</span>
      ${s.id===db.activeSeason?'<span class="statusBadge activa">ACTIVA</span>':''}
      ${s.archived?'<span class="statusBadge archivado">📦 ARCHIVADO</span>':''}
      ${isMulti?'<span class="multiclassBadge">MULTICLASE</span>':''}
    </div>

    <!-- Sección 1: Información del campeonato -->
    <div class="editSectionBox">
      <div class="editSectionTitle">
        <h3>📋 Información general del campeonato</h3>
      </div>
      <div class="formrow">
        <div style="flex:2;min-width:200px">
          <label class="small muted">Nombre</label>
          <input id="mSN" value="${esc(s._tempName!=null?s._tempName:s.name)}" placeholder="Nombre del campeonato">
        </div>
        <div style="flex:1;min-width:100px">
          <label class="small muted">Año / Fecha</label>
          <input id="mSY" value="${esc(s._tempYear!=null?s._tempYear:(s.year||''))}" placeholder="Ej. 2026">
        </div>
        <div style="flex:1;min-width:100px">
          <label class="small muted">Rondas totales</label>
          <input id="mSR" type="number" min="1" value="${s._tempRounds!=null?s._tempRounds:(s.rounds||1)}" placeholder="Rondas">
        </div>
        <div style="flex:1.5;min-width:150px">
          <label class="small muted">Categoría de vehículos (${esc(seasonOrgObj?.name||'Organización')})</label>
          <select id="mSC">
            ${(()=>{
              const curCat=normalizeCategory(s._tempCategory!=null?s._tempCategory:(s.category||''),seasonOrgId);
              const orgCats=getOrgCategoryObjects(seasonOrgId,true);
              const list=orgCats.filter(c=>!c.archived||c.id===curCat);
              if(curCat&&!list.some(c=>c.id===curCat))list.unshift(categoryObject(curCat));
              return list.map(c=>`<option value="${esc(c.id)}" ${c.id===curCat?'selected':''}>${esc(c.acronym)}${c.archived?' (Archivada)':''}</option>`).join('');
            })()}
          </select>
        </div>
      </div>

      <div class="multiclassToggleBox" style="margin-top:10px">
        <label class="multiclassToggleLabel">
          <input type="checkbox" id="editMulticlassToggle" ${isMulti?'checked':''} onchange="toggleEditSeasonMulticlass()">
          <span><b>🏁 Formato Multiclase (GTS · MASTER · PRO/AM + General)</b><small>Distribuye los pilotos manualmente en las clases GTS, MASTER y PRO/AM dentro de esta misma categoría de vehículos. Se generan 4 tablas independientes automáticamente.</small></span>
        </label>
      </div>
      <div id="editMulticlassConfig" class="multiclassConfigPanel ${isMulti?'':'hidden'}">
        <div class="multiclassConfigHead">
          <div><b>Clases activas: GTS · MASTER · PRO/AM</b></div>
          <button type="button" class="btn secondary" style="padding:5px 10px;font-size:11px" onclick="loadDefaultLevelPresets('edit')">⚡ Restaurar GTS / MASTER / PRO/AM</button>
        </div>
        <details class="mcScoringDetails">
          <summary>⚙️ Personalizar nombres, colores y puntuación independiente (opcional)</summary>
          <div class="multiclassScoringSection">
            <div class="multiclassScoringHead"><b>📊 Sistema de puntuación general (posición absoluta)</b></div>
            <div class="formrow" style="align-items:center">
              <input id="editGeneralPoints" value="${esc(genPtsStr)}" placeholder="25,18,15,12,10,8,6,4,2,1">
              <label class="multiclassPoleCheck"><input type="checkbox" id="editGeneralPole" ${genPoleVal?'checked':''}> +1 por pole general</label>
            </div>
            <div class="multiclassScoringHead" style="margin-top:12px"><b>🎯 Colores, siglas y puntuación por clase</b></div>
            <div id="editClassList" class="mcLevelsList"></div>
          </div>
        </details>
      </div>

      <details class="adminAdvancedDetails" style="margin-top:10px">
        <summary>⚙️ Formato, disciplina, reglas, reglamento y foto oficial (opcional)</summary>
        <div class="adminAdvancedBody">
          ${(()=>{
            const curType=s._tempChampType!==undefined?s._tempChampType:(s.champType||'both');
            const allDiscs=(Array.isArray(db.disciplines)&&db.disciplines.length)?db.disciplines:(OrgLib?OrgLib.DEFAULT_DISCIPLINES:[]);
            const allowedIds=Array.isArray(seasonOrgObj?.disciplines)&&seasonOrgObj.disciplines.length?new Set(seasonOrgObj.disciplines):null;
            const scopedDiscs=allowedIds?allDiscs.filter(d=>allowedIds.has(d.id)):allDiscs;
            const baseDiscs=scopedDiscs.length?scopedDiscs:allDiscs;
            const curDisc=s._tempDisciplineId!==undefined?s._tempDisciplineId:(s.disciplineId||seasonOrgObj?.defaultDiscipline||baseDiscs[0]?.id||'miniz');
            const discOptsList=(curDisc&&!baseDiscs.some(d=>d.id===curDisc)&&allDiscs.some(d=>d.id===curDisc))?[...baseDiscs,allDiscs.find(d=>d.id===curDisc)]:baseDiscs;
            const curFmt=s._tempRaceFormat!==undefined?s._tempRaceFormat:(s.raceFormat||'sprint');
            const curDrop=Number(s._tempDropWorst!==undefined?s._tempDropWorst:(s.dropWorstRounds||0));
            const curTie=s._tempTieBreaker!==undefined?s._tempTieBreaker:(s.tieBreaker||'wins_podiums_best');
            return `<div class="driverFormGrid2" style="margin-bottom:10px">
              <div class="driverFormField">
                <label class="driverFormLabel" for="mSChampType">Tipo de clasificación</label>
                <select id="mSChampType">
                  <option value="both" ${curType==='both'?'selected':''}>Individual + Equipos</option>
                  <option value="individual" ${curType==='individual'?'selected':''}>Individual (Solo pilotos)</option>
                  <option value="teams" ${curType==='teams'?'selected':''}>Por equipos (Solo escuderías)</option>
                </select>
              </div>
              <div class="driverFormField">
                <label class="driverFormLabel" for="mSDiscipline">Disciplina deportiva</label>
                <select id="mSDiscipline">
                  ${discOptsList.map(d=>`<option value="${esc(d.id)}" ${d.id===curDisc?'selected':''}>${esc(d.icon||'🏁')} ${esc(d.name)}</option>`).join('')}
                </select>
              </div>
              <div class="driverFormField">
                <label class="driverFormLabel" for="mSRaceFormat">Formato de carrera</label>
                <select id="mSRaceFormat">
                  <option value="sprint" ${curFmt==='sprint'?'selected':''}>🏁 Carreras individuales (Sprint / GP)</option>
                  <option value="endurance" ${curFmt==='endurance'?'selected':''}>⏱️ Resistencia (Endurance)</option>
                </select>
              </div>
              <div class="driverFormField">
                <label class="driverFormLabel" for="mSDropWorst">Resultados descartables</label>
                <select id="mSDropWorst">
                  <option value="0" ${curDrop===0?'selected':''}>Sin descartes (0)</option>
                  <option value="1" ${curDrop===1?'selected':''}>Descartar 1 peor ronda</option>
                  <option value="2" ${curDrop===2?'selected':''}>Descartar 2 peores rondas</option>
                  <option value="3" ${curDrop===3?'selected':''}>Descartar 3 peores rondas</option>
                </select>
              </div>
              <div class="driverFormField" style="grid-column:1 / -1">
                <label class="driverFormLabel" for="mSTieBreaker">Criterio de desempate</label>
                <select id="mSTieBreaker">
                  <option value="wins_podiums_best" ${curTie==='wins_podiums_best'?'selected':''}>Desempate: Victorias → Podios → Mejor pos.</option>
                  <option value="wins_best" ${curTie==='wins_best'?'selected':''}>Desempate: Victorias → Mejor pos.</option>
                  <option value="best_finish" ${curTie==='best_finish'?'selected':''}>Desempate: Mejor posición primero</option>
                </select>
              </div>
            </div>`;
          })()}
          <label class="small muted">Descripción breve</label>
          <textarea id="mSD" placeholder="Descripción del torneo" style="min-height:60px">${esc(s._tempDesc!=null?s._tempDesc:(s.desc||''))}</textarea>
          <label class="small muted" style="display:block;margin-top:6px">Reglamento</label>
          <textarea id="mSRules" placeholder="Reglamento completo" style="min-height:80px">${esc(s.rules||s.desc||'')}</textarea>
          <div style="margin-top:8px"><label class="filePicker">📷 Cambiar foto oficial<input id="mSImage" type="file" accept="image/*"></label></div>
        </div>
      </details>
    </div>

    <!-- Sección 2: Pilotos participantes -->
    <div class="editSectionBox" style="margin-top:14px">
      ${isMulti?`
        <div class="editSectionTitle">
          <div>
            <h3>🏎️ Distribución de pilotos por clase (GTS · MASTER · PRO/AM)</h3>
            <p class="muted small" style="margin:3px 0 0">Agrega, elimina o cambia pilotos entre GTS, MASTER y PRO/AM. Cada piloto solo puede pertenecer a una clase a la vez.</p>
          </div>
          <span id="editRosterSummary" class="muted small"></span>
        </div>
        <div id="editSeasonSuggestBar" class="mcSuggestBar hidden"></div>
        <div id="editClassRoster" class="mcRosterBoard"></div>
      `:`
        <div class="editSectionTitle">
          <div>
            <h3>🏎️ Pilotos participantes (${enrolledDrivers.length})</h3>
            <p class="muted small" style="margin:3px 0 0">Solo estos pilotos aparecen en la tabla de clasificación.</p>
          </div>
          <button type="button" class="btn ${addPilotDrawerOpen?'secondary':'green'}" style="padding:8px 14px;font-size:13px" onclick="toggleAddPilotDrawer()">
            ${addPilotDrawerOpen?'✕ Cerrar selector':'+ Añadir piloto'}
          </button>
        </div>

        <!-- Panel para Añadir Piloto -->
        ${addPilotDrawerOpen?`
          <div class="addPilotDrawer">
            <div class="addPilotHeader">
              <div>
                <b style="font-size:14px">Seleccionar pilotos registrados para incorporar</b>
                <div class="muted small">Mostrando pilotos registrados que todavía no forman parte de este campeonato</div>
              </div>
              <div style="display:flex;gap:6px;align-items:center">
                ${availableDrivers.length>1?`
                  <button type="button" class="btn secondary" style="padding:5px 9px;font-size:11px" onclick="addAllAvailablePilots()">Añadir todos (${availableDrivers.length})</button>
                `:''}
              </div>
            </div>
            <div style="margin-bottom:10px">
              <input id="addPilotSearchInput" class="addPilotSearch" placeholder="Buscar piloto por nombre o equipo..." oninput="filterAvailablePilots(this.value)">
            </div>
            <div id="addPilotListContainer" class="addPilotList">
              ${availableDrivers.length?availableDrivers.map(d=>`
                <div class="addPilotItem" onclick="addSinglePilotToSeason('${d.id}')" title="Haz clic para añadir a ${esc(d.name)}">
                  ${avatar(d,'avatar')}
                  <div style="flex:1;overflow:hidden;text-overflow:ellipsis">
                    <b>${esc(d.name)}</b>
                    <div class="muted small">${d.team?esc(d.team)+' · ':''}${d.number?'#'+esc(d.number):''}</div>
                  </div>
                  <button type="button" class="btn green" style="padding:4px 9px;font-size:11px;border-radius:6px">+ Añadir</button>
                </div>
              `).join(''):'<div class="empty" style="grid-column:1/-1;padding:15px">Todos los pilotos registrados ya forman parte de este campeonato.</div>'}
            </div>
          </div>
        `:''}

        <!-- Grid de participantes actuales -->
        <div class="participantGrid">
          ${enrolledDrivers.length?enrolledDrivers.map(d=>{
            let currentTeamId = (s.driverTeams && s.driverTeams[d.id] !== undefined) ? s.driverTeams[d.id] : (d.teamId || null);
            let teamOpts = '<option value="">(Sin equipo en este torneo)</option>' + (db.teams||[]).filter(t=>!isNoTeamName(t.name)).map(t=>`<option value="${t.id}" ${currentTeamId===t.id?'selected':''}>🏎️ ${esc(t.name)}</option>`).join('');
            return `<div class="participantCard">
              <div class="participantInfo" style="width:100%">
                ${avatar(d,'avatar')}
                <div style="overflow:hidden;flex:1">
                  <div class="participantName">${esc(d.name)} ${d.number?'<span class="muted small">#'+esc(d.number)+'</span>':''}</div>
                  <div style="margin-top:4px">
                    <select class="participantTeamSelect" onchange="setSeasonDriverTeam('${s.id}','${d.id}',this.value)" style="background:#090d13;color:#ffd778;border:1px solid #344052;font-size:11px;padding:3px 6px;border-radius:6px;width:100%;max-width:190px">
                      ${teamOpts}
                    </select>
                  </div>
                </div>
              </div>
              <button type="button" class="removeParticipantBtn" title="Quitar del campeonato" onclick="removePilotFromSeason('${d.id}')">✕</button>
            </div>`;
          }).join(''):'<div class="empty" style="grid-column:1/-1;padding:18px">No hay pilotos inscritos en este campeonato todavía. Pulsa <b>+ Añadir piloto</b> para incorporar competidores.</div>'}
        </div>
      `}
    </div>

    <!-- Botones de guardar / cancelar -->
    <div class="toolbar" style="margin-top:20px;justify-content:space-between;flex-wrap:wrap">
      <button type="button" class="btn secondary ${s.archived?'seasonUnarchiveBtn':'seasonArchiveBtn'}" onclick="toggleArchiveSeason('${editingSeasonId}')">${s.archived?'♻️ Desarchivar campeonato':'📦 Archivar campeonato'}</button>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn secondary" onclick="closeModal()">Cancelar</button>
        <button class="btn" style="padding:10px 22px" onclick="updateSeason('${editingSeasonId}')">Guardar cambios</button>
      </div>
    </div>
  `);
  if(isMulti){
    renderMulticlassLevelEditor('edit');
    renderMulticlassRosterBoard('edit');
    renderMulticlassSuggestBar('edit');
  }
}

function setSeasonDriverTeam(seasonId, driverId, teamId){
  let s = db.seasons.find(x => x.id === seasonId);
  if(!s) return;
  if(!s.driverTeams) s.driverTeams = {};
  if(teamId && isNoTeamName(teamId)) teamId = null;
  s.driverTeams[driverId] = teamId || null;
  db.races.filter(r => r.seasonId === seasonId).forEach(r => {
    (r.results || r.grid || []).forEach(x => {
      if(x.driverId === driverId){
        x.teamId = teamId || null;
      }
    });
  });
  save();
}

function syncCurrentEditSeasonInputs(){
  let s=db.seasons.find(x=>x.id===editingSeasonId);
  if(!s)return;
  let sn=document.getElementById('mSN')?.value;
  let sy=document.getElementById('mSY')?.value;
  let sr=document.getElementById('mSR')?.value;
  let sc=document.getElementById('mSC')?.value;
  let sd=document.getElementById('mSD')?.value;
  let mcToggle=document.getElementById('editMulticlassToggle');
  let genPts=document.getElementById('editGeneralPoints')?.value;
  let genPole=document.getElementById('editGeneralPole');
  if(sn!==undefined)s._tempName=sn;
  if(sy!==undefined)s._tempYear=sy;
  if(sr!==undefined)s._tempRounds=sr;
  if(sc!==undefined)s._tempCategory=sc;
  if(sd!==undefined)s._tempDesc=sd;
  if(mcToggle!==undefined&&mcToggle!==null)s._tempMulticlass=!!mcToggle.checked;
  if(genPts!==undefined)s._tempGeneralPoints=genPts;
  if(genPole!==undefined&&genPole!==null)s._tempGeneralPole=!!genPole.checked;
  const ct=document.getElementById('mSChampType')?.value;
  const dc=document.getElementById('mSDiscipline')?.value;
  const rf=document.getElementById('mSRaceFormat')?.value;
  const dw=document.getElementById('mSDropWorst')?.value;
  const tb=document.getElementById('mSTieBreaker')?.value;
  if(ct!==undefined)s._tempChampType=ct;
  if(dc!==undefined)s._tempDisciplineId=dc;
  if(rf!==undefined)s._tempRaceFormat=rf;
  if(dw!==undefined)s._tempDropWorst=dw;
  if(tb!==undefined)s._tempTieBreaker=tb;
  readLevelDraftsFromDom('edit');
}

function toggleAddPilotDrawer(){
  syncCurrentEditSeasonInputs();
  addPilotDrawerOpen=!addPilotDrawerOpen;
  renderEditSeasonModal();
}

function addSinglePilotToSeason(driverId){
  if(!editingSeasonParticipants.includes(driverId)){
    editingSeasonParticipants.push(driverId);
  }
  syncCurrentEditSeasonInputs();
  renderEditSeasonModal();
}

function addAllAvailablePilots(){
  db.drivers.forEach(d=>{
    if(!editingSeasonParticipants.includes(d.id))editingSeasonParticipants.push(d.id);
  });
  syncCurrentEditSeasonInputs();
  renderEditSeasonModal();
}

function removePilotFromSeason(driverId){
  let d=driver(driverId);
  let hasRaces=db.races.some(r=>r.seasonId===editingSeasonId&&(r.results||r.grid||[]).some(x=>(typeof x==='string'?x:x.driverId)===driverId));
  if(hasRaces){
    if(!confirm(`El piloto "${d?.name||''}" tiene carreras registradas en este campeonato. Si lo quitas de los participantes, ya no aparecerá en la tabla de clasificación. ¿Deseas quitarlo?`))return;
  }
  editingSeasonParticipants=editingSeasonParticipants.filter(id=>id!==driverId);
  syncCurrentEditSeasonInputs();
  renderEditSeasonModal();
}

function filterAvailablePilots(query){
  let q=(query||'').trim().toLowerCase();
  let availableDrivers=db.drivers.filter(d=>!editingSeasonParticipants.includes(d.id));
  let filtered=availableDrivers.filter(d=>(d.name+' '+(d.team||'')).toLowerCase().includes(q));
  let container=document.getElementById('addPilotListContainer');
  if(!container)return;
  container.innerHTML=filtered.length?filtered.map(d=>`
    <div class="addPilotItem" onclick="addSinglePilotToSeason('${d.id}')" title="Haz clic para añadir a ${esc(d.name)}">
      ${avatar(d,'avatar')}
      <div style="flex:1;overflow:hidden;text-overflow:ellipsis">
        <b>${esc(d.name)}</b>
        <div class="muted small">${d.team?esc(d.team)+' · ':''}${d.number?'#'+esc(d.number):''}</div>
      </div>
      <button type="button" class="btn green" style="padding:4px 9px;font-size:11px;border-radius:6px">+ Añadir</button>
    </div>
  `).join(''):'<div class="empty" style="grid-column:1/-1;padding:15px">No se encontraron pilotos que coincidan.</div>';
}

async function updateSeason(id){
  let s=db.seasons.find(x=>x.id===id);
  if(!s)return;
  const mcCfg=collectMulticlassConfigFromForm('edit');
  if(mcCfg.error)return alert(mcCfg.error);
  let sn=document.getElementById('mSN')?.value.trim()||s._tempName||s.name;
  let sy=document.getElementById('mSY')?.value.trim();
  if(sy===undefined)sy=s._tempYear||s.year||'';
  let sr=Number(document.getElementById('mSR')?.value||s._tempRounds||s.rounds)||1;
  let sc=document.getElementById('mSC')?.value?.trim()||s._tempCategory||s.category||'GT';
  let sd=document.getElementById('mSD')?.value.trim();
  if(sd===undefined)sd=s._tempDesc||s.desc||'';

  delete s._tempName;
  delete s._tempYear;
  delete s._tempRounds;
  delete s._tempCategory;
  delete s._tempDesc;
  delete s._tempMulticlass;
  delete s._tempCategories;
  delete s._tempGeneralPoints;
  delete s._tempGeneralPole;
  delete s._tempClassScoring;
  const nextChampType=document.getElementById('mSChampType')?.value||s._tempChampType||s.champType||'both';
  const nextDiscId=document.getElementById('mSDiscipline')?.value||s._tempDisciplineId||s.disciplineId||'miniz';
  const nextRaceFmt=document.getElementById('mSRaceFormat')?.value||s._tempRaceFormat||s.raceFormat||'sprint';
  const nextDropWorst=Math.max(0,Number(document.getElementById('mSDropWorst')?.value??s._tempDropWorst??s.dropWorstRounds??0)||0);
  const nextTieBreaker=document.getElementById('mSTieBreaker')?.value||s._tempTieBreaker||s.tieBreaker||'wins_podiums_best';
  delete s._tempChampType;
  delete s._tempDisciplineId;
  delete s._tempRaceFormat;
  delete s._tempDropWorst;
  delete s._tempTieBreaker;

  if(nextChampType!==s.champType){
    let seasonRaces=db.races.filter(r=>r.seasonId===s.id);
    if(seasonRaces.length>0){
      let typeLabels={
        both:'Individual + Equipos (ambas clasificaciones)',
        individual:'Individual (solo pilotos)',
        teams:'Por equipos (solo escuderías)'
      };
      if(!confirm(`Este campeonato ya cuenta con ${seasonRaces.length} carrera(s) registrada(s).\n\nCambiar el tipo a "${typeLabels[nextChampType]}" afectará las tablas de clasificación, los podios y la coronación oficial de campeones.\n\n¿Deseas continuar?`)){
        return;
      }
    }
    s.champType=nextChampType;
  }
  s.disciplineId=nextDiscId;
  s.raceFormat=nextRaceFmt;
  s.dropWorstRounds=nextDropWorst;
  s.tieBreaker=nextTieBreaker;

  s.name=sn;
  s.year=sy;
  s.rounds=Math.max(1,sr);
  const seasonOrgId=s.organizationId||CategoriesLib.DEFAULT_ORG_ID;
  const nextCatId=normalizeCategory(sc,seasonOrgId);
  if(nextCatId&&CategoriesLib.getCategoryOrganizationId(db,nextCatId)===seasonOrgId){
    s.category=nextCatId;
  }
  if(mcCfg.multiclass){
    s.multiclass=true;
    s.classes=mcCfg.classes;
    s.generalScoring=mcCfg.generalScoring;
    s.classScoring=mcCfg.classScoring;
    s.driverClasses={...mcCfg.driverClasses};
    s.driverIds=[...mcCfg.driverIds];
    if(!s.driverTeams||typeof s.driverTeams!=='object')s.driverTeams={};
    s.driverIds.forEach(did=>{
      if(s.driverTeams[did]===undefined){
        let d=driver(did);
        s.driverTeams[did]=(d?.teamId&&db.teams.some(t=>t.id===d.teamId))?d.teamId:null;
      }
    });
    // Mantener consistencia de clase en carreras del campeonato cuando se redistribuyen pilotos
    db.races.filter(r=>r.seasonId===s.id).forEach(r=>{
      (r.results||r.grid||[]).forEach(x=>{
        if(x&&typeof x==='object'&&x.driverId&&s.driverClasses[x.driverId]){
          x.classId=s.driverClasses[x.driverId];
        }
      });
    });
  }else{
    s.multiclass=false;
    s.classes=[];
    s.generalScoring=null;
    s.classScoring={};
    s.driverIds=[...editingSeasonParticipants];
  }
  syncSeasonCategoryToResults(s.id);
  s.desc=sd;
  s.rules=document.getElementById('mSRules')?.value.trim()||s.rules||sd;
  let seasonImageFile=document.getElementById('mSImage')?.files?.[0];if(seasonImageFile)s.image=await fileToDataURL(seasonImageFile);
  s.driverIds.forEach(did=>{
    let d=driver(did);
    if(d)d.categories=[...new Set([...(d.categories||[]),s.category])];
  });

  closeModal();
  save();
  alert(`Campeonato "${s.name}" (${getSeasonCategoryLabelText(s)}) actualizado correctamente (${s.driverIds.length} pilotos participantes).`);
}

async function deleteSeason(id){
  let s=db.seasons.find(x=>x.id===id);
  let name=s?.name||'este campeonato';
  let cat=s?.category||'GT';
  if(db.seasons.length===1)return alert('Debes conservar al menos una temporada.');
  let confirmed=await confirmAdminPassword(
    'Eliminar Campeonato',
    `¿Estás seguro de que deseas eliminar permanentemente el campeonato <b>"${esc(name)}"</b> [${cat}] y todas sus carreras asociadas?`
  );
  if(!confirmed)return;
  const allowedDeletions=[`seasons/${id}`,...db.races.filter(r=>r.seasonId===id).map(r=>`races/${r.id}`)];
  db.seasons=db.seasons.filter(x=>x.id!==id);
  db.races=db.races.filter(r=>r.seasonId!==id);
  db.drivers.forEach(d=>{if(d.seasonStats)delete d.seasonStats[id]});
  if(db.activeSeason===id)db.activeSeason=(db.seasons.find(x=>!x.archived)||db.seasons[0])?.id||null;
  save({allowedDeletions});
  alert(`Campeonato "${name}" eliminado correctamente.`);
}

async function deleteDriver(id){
  let d=driver(id);
  if(!d)return;
  if(!isAdmin||!canCurrentAdminEditDriver(d))return alert('No tienes permisos administrativos para eliminar este piloto.');
  let confirmed=await confirmAdminPassword(
    'Eliminar Piloto',
    `¿Estás seguro de que deseas eliminar permanentemente al piloto <b>"${esc(d.name)}"</b>? Se removerá del sistema y de las listas de los campeonatos.`
  );
  if(!confirmed)return;
  db.drivers=db.drivers.filter(x=>x.id!==id);
  db.seasons.forEach(s=>{
    if(Array.isArray(s.driverIds))s.driverIds=s.driverIds.filter(x=>x!==id);
    if(s.driverClasses&&typeof s.driverClasses==='object')delete s.driverClasses[id];
  });
  await save({allowedDeletions:[`drivers/${id}`]});
  alert(`Piloto "${d.name}" eliminado correctamente.`);
}
function fileToDataURL(file){
  return new Promise((resolve, reject) => {
    if(!file) return resolve('');
    let r = new FileReader();
    r.onload = () => {
      let img = new Image();
      img.onload = () => {
        let max = 600, w = img.width, h = img.height;
        if(w > max || h > max){
          let k = Math.min(max / w, max / h);
          w = Math.max(1, Math.round(w * k));
          h = Math.max(1, Math.round(h * k));
        }
        let c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        let ctx = c.getContext('2d');
        let isPng = file.type === 'image/png' || (!file.type && file.name && file.name.toLowerCase().endsWith('.png'));
        if(!isPng){
          // For non-png, draw a clean background if needed or draw directly
          ctx.drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', 0.88));
        } else {
          // Preserve transparency for PNG
          ctx.drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/png'));
        }
      };
      img.onerror = () => resolve(r.result);
      img.src = r.result;
    };
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}
function previewNewPhoto(e){let f=e.target.files?.[0],el=document.getElementById('newPhotoPreview');if(!el)return;if(!f){el.innerHTML='';return}el.innerHTML=`<div class="photoPreview"><span>Vista previa:</span><img alt="Vista previa"></div>`;let img=el.querySelector('img');let u=URL.createObjectURL(f);img.onload=()=>URL.revokeObjectURL(u);img.src=u}
function previewEditDriverPhoto(e){let f=e.target.files?.[0],el=document.getElementById('editPhotoPreview');if(!el)return;if(!f){return}el.innerHTML=`<div class="photoPreview"><span>Vista previa nueva foto:</span><img alt="Vista previa"></div>`;let img=el.querySelector('img');let u=URL.createObjectURL(f);img.onload=()=>URL.revokeObjectURL(u);img.src=u}
function randomizeEditDriverNumber(driverId){
  if(!OrgLib)return;
  const numInput=document.getElementById('mNumber');
  if(!numInput)return;
  const next=OrgLib.pickRandomAvailableDriverNumber(db.drivers,driverId);
  if(next)numInput.value=next;
}
let newDriverSelectedOrgId='';
let newDriverExtraOrgDrafts={};
function getDriverEditableOrganizations(){
  const orgs=(Array.isArray(db?.organizations)?db.organizations:[]).filter(o=>o&&!o.archived);
  const access=getCurrentAdminAccess();
  if(access.isAuthenticated&&!access.isGlobalAdmin){
    const allowed=orgs.filter(o=>access.orgIds.includes(o.id));
    if(allowed.length)return allowed;
  }
  return orgs.length?orgs:(OrgLib?.DEFAULT_MINIZRD_ORG?[OrgLib.DEFAULT_MINIZRD_ORG]:[]);
}
function updateDriverOrgRadioStyle(){
  document.querySelectorAll('#driverOrgGroup .orgRadioLabel').forEach(lbl=>{
    const radio=lbl.querySelector('input[type="radio"]');
    lbl.classList.toggle('is-checked',Boolean(radio&&radio.checked));
  });
}
function renderNewDriverCategoriesForOrg(orgId){
  const driverCatGroup=document.getElementById('driverCategoryGroup');
  if(!driverCatGroup)return;
  const targetOrg=orgId||newDriverSelectedOrgId||(OrgLib?OrgLib.DEFAULT_ORG_ID:'org_minizrd');
  const driverOrgObj=OrgLib?OrgLib.getOrganization(db,targetOrg):null;
  const driverOrgCats=getOrgCategoryObjects(targetOrg,false);
  const prevChecked=document.querySelector('input[name="driverCategoryRadio"]:checked')?.value||'';
  const currentChecked=driverOrgCats.some(c=>c.id===prevChecked)?prevChecked:(driverOrgCats[0]?.id||'');
  const legacyLbl={GT:'lblDriverCatGT',GTP:'lblDriverCatGTP',LM_GYRO:'lblDriverCatLMGYRO',PRO_AM:'lblDriverCatPROAM'};
  if(driverOrgCats.length){
    driverCatGroup.innerHTML=driverOrgCats.map((c,idx)=>{
      const checked=c.id===currentChecked||(idx===0&&!driverOrgCats.some(x=>x.id===currentChecked));
      return `<label class="catRadioLabel dynamicCatRadio ${c.className?'active-'+c.className:''}" ${legacyLbl[c.id]?`id="${legacyLbl[c.id]}"`:''} style="${CategoriesLib.buildCategoryStyleVars(c)}"><input type="radio" name="driverCategoryRadio" value="${esc(c.id)}" ${checked?'checked':''} onchange="updateDriverCatRadioStyle()"> ${c.icon?c.icon+' ':''}${esc(c.acronym)}</label>`;
    }).join('');
    updateDriverCatRadioStyle();
  }else{
    driverCatGroup.innerHTML=`<div class="catEmptyOrgNotice">ℹ️ ${esc(driverOrgObj?.name||'Esta organización')} aún no tiene categorías creadas. Puedes crear el piloto ahora y asignarle su categoría más adelante.</div>`;
  }
}
function renderNewDriverTeamsForOrg(orgId){
  const newTeamSel=document.getElementById('newTeamSelect');
  if(!newTeamSel)return;
  const targetOrg=orgId||newDriverSelectedOrgId||(OrgLib?OrgLib.DEFAULT_ORG_ID:'org_minizrd');
  const prevVal=newTeamSel.value||'';
  const orgTeams=(OrgLib&&typeof OrgLib.getOrganizationTeams==='function')
    ? OrgLib.getOrganizationTeams(db,targetOrg)
    : (db.teams||[]);
  const validTeams=orgTeams
    .filter(t=>t&&!isNoTeamName(t.name))
    .slice()
    .sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
  const orgObj=OrgLib?OrgLib.getOrganization(db,targetOrg):null;
  const emptyLabel=validTeams.length
    ? '(Sin equipo habitual)'
    : `(Sin equipos en ${orgObj?.acronym||orgObj?.name||'este organizador'})`;
  newTeamSel.innerHTML=`<option value="">${esc(emptyLabel)}</option>`+
    validTeams.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
  newTeamSel.value=validTeams.some(t=>t.id===prevVal)?prevVal:'';
}
function onNewDriverExtraOrgChange(orgId){
  const enabledEl=document.getElementById(`newExtraOrgEnable_${orgId}`);
  const catEl=document.getElementById(`newExtraOrgCat_${orgId}`);
  const teamEl=document.getElementById(`newExtraOrgTeam_${orgId}`);
  const prev=newDriverExtraOrgDrafts[orgId]||{};
  const enabled=enabledEl?Boolean(enabledEl.checked):Boolean(prev.enabled);
  const orgCats=getOrgCategoryObjects(orgId,false);
  const category=catEl?catEl.value:(prev.category||orgCats[0]?.id||'');
  const teamId=teamEl?teamEl.value:(prev.teamId||'');
  newDriverExtraOrgDrafts[orgId]={enabled,category,teamId};
  if(catEl)catEl.disabled=!enabled;
  if(teamEl)teamEl.disabled=!enabled;
}
function renderNewDriverExtraOrgsPanel(primaryOrgId){
  const container=document.getElementById('newDriverExtraOrgsContainer');
  if(!container)return;
  const orgs=getDriverEditableOrganizations().filter(o=>o.id!==primaryOrgId);
  if(!orgs.length){
    container.innerHTML='<div class="small muted">Solo hay un organizador disponible para tu perfil administrativo.</div>';
    return;
  }
  container.innerHTML=orgs.map(org=>{
    const draft=newDriverExtraOrgDrafts[org.id]||{enabled:false,category:'',teamId:''};
    const orgCats=getOrgCategoryObjects(org.id,false);
    const orgTeams=(OrgLib&&typeof OrgLib.getOrganizationTeams==='function'?OrgLib.getOrganizationTeams(db,org.id):(db.teams||[]))
      .filter(t=>t&&!isNoTeamName(t.name))
      .slice()
      .sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
    const selCat=orgCats.some(c=>c.id===draft.category)?draft.category:(orgCats[0]?.id||'');
    const selTeam=orgTeams.some(t=>t.id===draft.teamId)?draft.teamId:'';
    newDriverExtraOrgDrafts[org.id]={enabled:Boolean(draft.enabled),category:selCat,teamId:selTeam};
    const catOpts=orgCats.length
      ? orgCats.map(c=>`<option value="${esc(c.id)}" ${c.id===selCat?'selected':''}>${c.icon?c.icon+' ':''}${esc(c.acronym||c.name)}</option>`).join('')
      : '<option value="">(Sin categorías)</option>';
    const teamOpts='<option value="">(Sin equipo)</option>'+
      orgTeams.map(t=>`<option value="${esc(t.id)}" ${t.id===selTeam?'selected':''}>${esc(t.name)}</option>`).join('');
    return `<div class="driverExtraOrgRow">
      <label class="driverExtraOrgCheck">
        <input type="checkbox" id="newExtraOrgEnable_${esc(org.id)}" ${draft.enabled?'checked':''} onchange="onNewDriverExtraOrgChange('${esc(org.id)}')">
        <span><b>${esc(org.name)}</b></span>
      </label>
      <div class="driverFormGrid2" style="margin-top:6px">
        <select id="newExtraOrgCat_${esc(org.id)}" ${draft.enabled?'':'disabled'} onchange="onNewDriverExtraOrgChange('${esc(org.id)}')">${catOpts}</select>
        <select id="newExtraOrgTeam_${esc(org.id)}" ${draft.enabled?'':'disabled'} onchange="onNewDriverExtraOrgChange('${esc(org.id)}')">${teamOpts}</select>
      </div>
    </div>`;
  }).join('');
}
function renderNewDriverOrgSelector(globalOrgId=null){
  const orgGroup=document.getElementById('driverOrgGroup');
  const orgs=getDriverEditableOrganizations();
  const curGlobal=globalOrgId!==null?globalOrgId:currentOrgId();
  let targetOrgId=newDriverSelectedOrgId;
  if(orgGroup&&orgGroup.dataset.lastGlobalOrg!==curGlobal){
    if(curGlobal&&curGlobal!=='ALL'&&orgs.some(o=>o.id===curGlobal)){
      targetOrgId=curGlobal;
    }
    orgGroup.dataset.lastGlobalOrg=curGlobal;
  }
  if(!targetOrgId||!orgs.some(o=>o.id===targetOrgId)){
    targetOrgId=(curGlobal&&curGlobal!=='ALL'&&orgs.some(o=>o.id===curGlobal))
      ? curGlobal
      : (orgs[0]?.id||(OrgLib?OrgLib.DEFAULT_ORG_ID:'org_minizrd'));
  }
  newDriverSelectedOrgId=targetOrgId;
  if(orgGroup){
    orgGroup.innerHTML=orgs.map(org=>{
      const checked=org.id===targetOrgId;
      return `<label class="orgRadioLabel ${checked?'is-checked':''}"><input type="radio" name="driverOrgRadio" value="${esc(org.id)}" ${checked?'checked':''} onchange="onNewDriverOrgChange(this.value)"> ${esc(org.name)}</label>`;
    }).join('');
    updateDriverOrgRadioStyle();
  }
  renderNewDriverCategoriesForOrg(targetOrgId);
  renderNewDriverTeamsForOrg(targetOrgId);
  renderNewDriverExtraOrgsPanel(targetOrgId);
}
function onNewDriverOrgChange(orgId){
  if(!orgId)return;
  newDriverSelectedOrgId=orgId;
  if(newDriverExtraOrgDrafts[orgId])newDriverExtraOrgDrafts[orgId].enabled=false;
  updateDriverOrgRadioStyle();
  renderNewDriverCategoriesForOrg(orgId);
  renderNewDriverTeamsForOrg(orgId);
  renderNewDriverExtraOrgsPanel(orgId);
}
async function addDriver(){
  if(!isAdmin)return alert('Debes iniciar sesión como administrador.');
  let n=document.getElementById('newName')?.value.trim()||'';
  if(!n)return alert('Escribe el nombre');
  let rawNum=document.getElementById('newNumber')?.value?.trim()||'';
  let assignedNumber='';
  if(OrgLib){
    if(rawNum){
      const numCheck=OrgLib.validateDriverNumber(db,rawNum,null);
      if(!numCheck.ok)return alert(numCheck.error);
      assignedNumber=numCheck.number;
    }else{
      assignedNumber=OrgLib.pickRandomAvailableDriverNumber(db.drivers,null);
    }
  }else{
    assignedNumber=rawNum;
  }
  let photo=await fileToDataURL(document.getElementById('newPhotoFile')?.files?.[0]);
  let tid=document.getElementById('newTeamSelect')?.value||null;
  if(tid && isNoTeamName(tid)) tid=null;
  let tObj=team(tid);
  let tName=tObj?tObj.name:'';
  let driverId='d'+Date.now();
  const targetOrgId=document.querySelector('input[name="driverOrgRadio"]:checked')?.value||newDriverSelectedOrgId||(currentOrgId()==='ALL'?(OrgLib?OrgLib.DEFAULT_ORG_ID:'org_minizrd'):currentOrgId());
  let catVal=document.querySelector('input[name="driverCategoryRadio"]:checked')?.value||document.getElementById('newDriverCategory')?.value||document.querySelector('input[name="newDriverCategoryV04"]:checked')?.value||'';
  let cat=catVal?normalizeCategory(catVal,targetOrgId):'';
  const createdDriver={
    id:driverId,
    name:n,
    nickname:document.getElementById('newNickname')?.value.trim()||'',
    teamId:tObj?tObj.id:null,
    team:tName,
    number:assignedNumber,
    country:document.getElementById('newCountry')?.value.trim()||'',
    photo,
    bio:document.getElementById('newBio')?.value.trim()||'',
    category:cat,
    categories:cat?[cat]:[],
    organizationIds:[targetOrgId],
    orgProfiles:{},
    career:{
      points:+(document.getElementById('newPoints')?.value||0),
      starts:+(document.getElementById('newStarts')?.value||0),
      wins:+(document.getElementById('newWins')?.value||0),
      podiums:+(document.getElementById('newPodiums')?.value||0),
      poles:+(document.getElementById('newPoles')?.value||0),
      titles:+(document.getElementById('newTitles')?.value||0)
    },
    seasonStats:{}
  };
  db.drivers.push(createdDriver);
  if(OrgLib&&typeof OrgLib.setDriverOrgProfile==='function'){
    OrgLib.setDriverOrgProfile(db,createdDriver,targetOrgId,{
      category:cat,
      categories:cat?[cat]:[],
      teamId:tObj?tObj.id:'',
      team:tName
    },(_,cid)=>getCategoryOrgId(cid));
    Object.entries(newDriverExtraOrgDrafts).forEach(([extraOid,draft])=>{
      if(!extraOid||extraOid===targetOrgId||!draft||!draft.enabled)return;
      const exCat=draft.category?normalizeCategory(draft.category,extraOid):'';
      const exTeamId=draft.teamId&&!isNoTeamName(draft.teamId)?draft.teamId:'';
      const exTeamObj=exTeamId?team(exTeamId):null;
      OrgLib.setDriverOrgProfile(db,createdDriver,extraOid,{
        category:exCat,
        categories:exCat?[exCat]:[],
        teamId:exTeamObj?exTeamObj.id:'',
        team:exTeamObj?exTeamObj.name:''
      },(_,cid)=>getCategoryOrgId(cid));
      if(exTeamObj)syncDriverTeam(createdDriver.id,exTeamObj.id,extraOid);
    });
  }
  if(tObj)syncDriverTeam(createdDriver.id,tObj.id,targetOrgId);
  const saved=await save();
  if(!saved){
    db.drivers=db.drivers.filter(d=>d.id!==driverId);
    db.teams.forEach(t=>{t.driverIds=(t.driverIds||[]).filter(id=>id!==driverId)});
    db.seasons.forEach(s=>{if(s.driverTeams)delete s.driverTeams[driverId]});
    cacheCurrentDb('rollback');
    render();
    return;
  }
  ['newName','newNickname','newNumber','newCountry','newPhotoFile','newBio','newPoints','newStarts','newWins','newPodiums','newPoles','newTitles'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
  if(document.getElementById('newTeamSelect'))document.getElementById('newTeamSelect').value='';
  newDriverExtraOrgDrafts={};
  const extraDet=document.getElementById('newDriverExtraOrgsDetails');
  if(extraDet)extraDet.open=false;
  renderNewDriverOrgSelector(currentOrgId());
  if(document.getElementById('newPhotoPreview'))document.getElementById('newPhotoPreview').innerHTML='';
  toggleAdminDrawer('drawerNewDriver',false);
  alert(`Piloto "${n}" creado y confirmado en Firebase con el número #${assignedNumber||'—'}.`);
}
async function removeDriverPhoto(id){
  let d=driver(id);
  if(!d)return;
  if(!isAdmin||!canCurrentAdminEditDriver(d))return alert('No tienes permisos administrativos para modificar este piloto.');
  let confirmed=await confirmAdminPassword(
    'Eliminar Foto',
    `¿Deseas eliminar la foto de perfil del piloto <b>"${esc(d.name)}"</b>?`
  );
  if(!confirmed)return;
  const prevPhoto=d.photo;
  d.photo='';
  const saved=await save();
  if(!saved){
    d.photo=prevPhoto;
    cacheCurrentDb('rollback-driver');
    render();
    return;
  }
  let fi=document.getElementById('mPhotoFile');
  if(fi)fi.value='';
  let p=document.getElementById('editPhotoPreview');
  if(p)p.innerHTML='<span class="muted small">Sin foto</span>';
  let b=document.getElementById('editDriverDeletePhotoBtn');
  if(b)b.remove();
  alert('Foto eliminada correctamente.');
}
let editDriverOrgDrafts={};
let editDriverActiveOrgId='';
let editDriverEditingId='';

function initEditDriverOrgDrafts(d){
  editDriverOrgDrafts={};
  editDriverEditingId=d.id;
  const orgs=(Array.isArray(db?.organizations)?db.organizations:[]).filter(o=>o&&!o.archived);
  const allOrgIds=[...new Set([...orgs.map(o=>o.id),...(Array.isArray(d.organizationIds)?d.organizationIds:[]),...(d.orgProfiles?Object.keys(d.orgProfiles):[])].filter(id=>id&&id!=='ALL'))];
  const allPartCats=getDriverParticipatingCategories(d.id);

  allOrgIds.forEach(oid=>{
    const prof=OrgLib?OrgLib.getDriverOrgProfile(db,d,oid,(_,cid)=>getCategoryOrgId(cid)):null;
    const orgCatIds=new Set(getOrgCategoryObjects(oid,true).map(c=>c.id));
    const partInOrg=allPartCats.filter(c=>orgCatIds.has(normalizeCategory(c,oid))||getCategoryOrgId(c)===oid).map(c=>normalizeCategory(c,oid));
    const member=Boolean(prof||partInOrg.length);
    const profCats=prof&&Array.isArray(prof.categories)?prof.categories.map(c=>normalizeCategory(c,oid)).filter(c=>orgCatIds.has(c)):[];
    const merged=[...new Set([...profCats,...partInOrg].filter(Boolean))];
    let prim=(prof?.category&&merged.includes(normalizeCategory(prof.category,oid)))
      ? normalizeCategory(prof.category,oid)
      : (merged[0]||'');
    let tid=prof?.teamId||'';
    if(tid&&team(tid)&&(team(tid).organizationId||(OrgLib?OrgLib.DEFAULT_ORG_ID:'org_minizrd'))!==oid)tid='';
    editDriverOrgDrafts[oid]={
      member,
      category:prim,
      categories:merged,
      teamId:tid
    };
  });

  const access=getCurrentAdminAccess();
  const curGlobal=currentOrgId();
  const editableIds=allOrgIds.filter(oid=>access.isGlobalAdmin||access.orgIds.includes(oid));
  let pick='';
  if(curGlobal&&curGlobal!=='ALL'&&editDriverOrgDrafts[curGlobal]){
    pick=curGlobal;
  }else{
    pick=allOrgIds.find(oid=>editDriverOrgDrafts[oid]?.member&&editableIds.includes(oid))
      || allOrgIds.find(oid=>editDriverOrgDrafts[oid]?.member)
      || editableIds[0]
      || allOrgIds[0]
      || (OrgLib?OrgLib.DEFAULT_ORG_ID:'org_minizrd');
  }
  editDriverActiveOrgId=pick;
  if(editDriverOrgDrafts[pick]&&!Object.values(editDriverOrgDrafts).some(x=>x.member)){
    const defCat=getOrgCategoryObjects(pick,false)[0]?.id||'';
    editDriverOrgDrafts[pick].member=true;
    if(defCat){
      editDriverOrgDrafts[pick].category=defCat;
      editDriverOrgDrafts[pick].categories=[defCat];
    }
  }
}

function flushCurrentEditDriverOrgDraft(){
  const oid=editDriverActiveOrgId;
  if(!oid||!editDriverOrgDrafts[oid])return;
  const draft=editDriverOrgDrafts[oid];
  const toggleEl=document.getElementById('editDriverOrgMemberToggle');
  if(toggleEl)draft.member=Boolean(toggleEl.checked);
  const catSel=document.getElementById('mCategory');
  const teamSel=document.getElementById('mTeamSelect');
  const catBoxes=[...document.querySelectorAll('input[name="editDriverCategoryV04"]')];
  if(draft.member&&(catSel||teamSel||catBoxes.length)){
    const partInOrg=getDriverParticipatingCategories(editDriverEditingId).filter(c=>getCategoryOrgId(c)===oid).map(c=>normalizeCategory(c,oid));
    const checked=catBoxes.filter(x=>x.checked).map(x=>normalizeCategory(x.value,oid));
    const merged=[...new Set([...checked,...partInOrg].filter(Boolean))];
    let prim=catSel?.value?normalizeCategory(catSel.value,oid):'';
    if(!prim&&merged.length)prim=merged[0];
    if(prim&&!merged.includes(prim))merged.unshift(prim);
    draft.category=prim;
    draft.categories=merged;
    let tid=teamSel?.value||'';
    if(tid&&isNoTeamName(tid))tid='';
    draft.teamId=tid;
  }
}

function refreshEditDriverOrgUiChrome(){
  const tabsEl=document.getElementById('editDriverOrgTabs');
  if(tabsEl)tabsEl.innerHTML=buildEditDriverOrgTabsHtml();
  const chipsEl=document.getElementById('editDriverOrgSummaryChips');
  if(chipsEl)chipsEl.innerHTML=buildEditDriverOrgSummaryChipsHtml();
}

function switchEditDriverOrg(nextOrgId){
  if(!nextOrgId||nextOrgId===editDriverActiveOrgId)return;
  flushCurrentEditDriverOrgDraft();
  editDriverActiveOrgId=nextOrgId;
  refreshEditDriverOrgUiChrome();
  const panelEl=document.getElementById('editDriverOrgPanel');
  if(panelEl)panelEl.innerHTML=buildEditDriverOrgPanelHtml(editDriverActiveOrgId);
}

function onEditDriverOrgMemberToggle(checked){
  const oid=editDriverActiveOrgId;
  const draft=editDriverOrgDrafts[oid];
  if(!draft)return;
  draft.member=Boolean(checked);
  if(draft.member){
    const orgCats=getOrgCategoryObjects(oid,false);
    if(!draft.category&&orgCats.length){
      draft.category=orgCats[0].id;
      draft.categories=[orgCats[0].id];
    }
  }
  refreshEditDriverOrgUiChrome();
  const panelEl=document.getElementById('editDriverOrgPanel');
  if(panelEl)panelEl.innerHTML=buildEditDriverOrgPanelHtml(oid);
}

function onEditDriverTeamChange(){
  flushCurrentEditDriverOrgDraft();
  refreshEditDriverOrgUiChrome();
}

function onEditDriverPrimaryCatChange(sel){
  if(!sel)return;
  const orgScope=editDriverActiveOrgId||null;
  const newPrimary=sel.value?normalizeCategory(sel.value,orgScope):'';
  const prevPrimary=sel.dataset?.prevPrimary?normalizeCategory(sel.dataset.prevPrimary,orgScope):'';
  const partCats=new Set((sel.dataset?.partCats||'').split(',').map(s=>s.trim()).filter(Boolean).map(c=>normalizeCategory(c,orgScope)));
  const boxes=[...document.querySelectorAll('input[name="editDriverCategoryV04"]')];
  if(newPrimary){
    const matchBox=boxes.find(cb=>normalizeCategory(cb.value,orgScope)===newPrimary);
    if(matchBox&&!matchBox.disabled)matchBox.checked=true;
  }
  if(prevPrimary&&prevPrimary!==newPrimary&&!partCats.has(prevPrimary)){
    const prevBox=boxes.find(cb=>normalizeCategory(cb.value,orgScope)===prevPrimary);
    if(prevBox&&!prevBox.disabled)prevBox.checked=false;
  }
  sel.dataset.prevPrimary=newPrimary;
  flushCurrentEditDriverOrgDraft();
  refreshEditDriverOrgUiChrome();
}
function onEditDriverCategoryCheckChange(cb){
  const sel=document.getElementById('mCategory');
  if(!sel||!cb)return;
  const orgScope=editDriverActiveOrgId||null;
  const changedCat=cb.value?normalizeCategory(cb.value,orgScope):'';
  const curPrimary=sel.value?normalizeCategory(sel.value,orgScope):'';
  if(!cb.checked&&curPrimary===changedCat){
    const allChecked=[...document.querySelectorAll('input[name="editDriverCategoryV04"]:checked')];
    const nextBox=allChecked.find(x=>!x.disabled)||allChecked[0];
    const nextPrimary=nextBox?normalizeCategory(nextBox.value,orgScope):'';
    sel.value=nextPrimary;
    sel.dataset.prevPrimary=nextPrimary;
  }else if(cb.checked&&!curPrimary){
    sel.value=changedCat;
    sel.dataset.prevPrimary=changedCat;
  }
  flushCurrentEditDriverOrgDraft();
  refreshEditDriverOrgUiChrome();
}
async function updateDriverFromForm(id){
  let d=driver(id);
  if(!d)return alert('No se encontró el piloto seleccionado.');
  if(!isAdmin||!canCurrentAdminEditDriver(d)){
    return alert('No tienes permisos administrativos para editar este piloto.');
  }
  flushCurrentEditDriverOrgDraft();
  const nameVal=document.getElementById('mName')?.value.trim()||'';
  if(nameVal.length<2){
    return alert('El nombre y apellido del piloto debe tener al menos 2 caracteres.');
  }
  const rawNumber=document.getElementById('mNumber')?.value?.trim()||'';
  let nextNumber=rawNumber;
  if(OrgLib){
    if(rawNumber){
      const numCheck=OrgLib.validateDriverNumber(db,rawNumber,d.id);
      if(!numCheck.ok)return alert(numCheck.error);
      nextNumber=numCheck.number;
    }else{
      nextNumber=OrgLib.pickRandomAvailableDriverNumber(db.drivers,d.id);
    }
  }
  const draftOrgEntries=Object.entries(editDriverOrgDrafts);
  const memberOrgs=draftOrgEntries.filter(([,dr])=>dr&&dr.member);
  if(draftOrgEntries.length&&!memberOrgs.length){
    return alert('El piloto debe permanecer activo en al menos un organizador.');
  }

  const file=document.getElementById('mPhotoFile')?.files?.[0];
  let uploadedPhoto='';
  if(file)uploadedPhoto=await fileToDataURL(file);

  const access=getCurrentAdminAccess();
  const prevDriverSnapshot=JSON.parse(JSON.stringify(d));
  const prevHadOrgProfiles=Object.prototype.hasOwnProperty.call(d,'orgProfiles');
  const prevTeamIds=new Map((db.teams||[]).map(t=>[t.id,{driverIds:[...(t.driverIds||[])],bossDriverId:t.bossDriverId||null}]));
  const prevSeasonTeams=new Map((db.seasons||[]).map(s=>[s.id,s.driverTeams?{...s.driverTeams}:null]));

  d.name=nameVal;
  d.nickname=document.getElementById('mNickname')?.value.trim()||'';
  d.number=nextNumber;
  d.country=document.getElementById('mCountry')?.value.trim()||'';
  if(uploadedPhoto)d.photo=uploadedPhoto;
  d.bio=document.getElementById('mBio')?.value.trim()||'';

  const activeOid=editDriverActiveOrgId;
  const allCatBoxes=[...document.querySelectorAll('input[name="editDriverCategoryV04"]')];
  const resolvedCats=CategoriesLib.resolveDriverCategorySelection(db,d,{
    primaryCategory:document.getElementById('mCategory')?.value||'',
    checkedCategories:allCatBoxes.filter(x=>x.checked&&!x.disabled).map(x=>x.value),
    uncheckedCategories:allCatBoxes.filter(x=>!x.checked&&!x.disabled).map(x=>x.value),
    hasCategoryCheckboxes:allCatBoxes.length>0,
    access
  });
  d.category=resolvedCats.category;
  d.categories=resolvedCats.categories;

  if(activeOid&&editDriverOrgDrafts[activeOid]&&editDriverOrgDrafts[activeOid].member){
    const activeOrgCatIds=new Set(getOrgCategoryObjects(activeOid,true).map(c=>c.id));
    const activeCats=(resolvedCats.categories||[]).map(c=>normalizeCategory(c,activeOid)).filter(c=>activeOrgCatIds.has(c));
    const normPrim=resolvedCats.category?normalizeCategory(resolvedCats.category,activeOid):'';
    editDriverOrgDrafts[activeOid].categories=activeCats;
    editDriverOrgDrafts[activeOid].category=(normPrim&&activeOrgCatIds.has(normPrim))?normPrim:(activeCats[0]||'');
  }

  const editableOrgIds=new Set(access.isGlobalAdmin?(db.organizations||[]).map(o=>o.id):access.orgIds);
  if(OrgLib&&typeof OrgLib.setDriverOrgProfile==='function'&&draftOrgEntries.length){
    draftOrgEntries.forEach(([oid,draft])=>{
      if(!editableOrgIds.has(oid))return;
      if(draft.member){
        const tObj=draft.teamId&&!isNoTeamName(draft.teamId)?team(draft.teamId):null;
        OrgLib.setDriverOrgProfile(db,d,oid,{
          category:draft.category||'',
          categories:Array.isArray(draft.categories)?draft.categories:[],
          teamId:tObj?tObj.id:'',
          team:tObj?tObj.name:''
        },(_,cid)=>getCategoryOrgId(cid));
      }else{
        const hasPart=getDriverParticipatingCategories(d.id).some(c=>getCategoryOrgId(c)===oid);
        if(!hasPart){
          OrgLib.setDriverOrgProfile(db,d,oid,null,(_,cid)=>getCategoryOrgId(cid));
        }
      }
    });
  }

  const onlyDraftTeamId=memberOrgs.length===1?(memberOrgs[0][1]?.teamId||null):null;
  let tid=(memberOrgs.length===1&&memberOrgs[0][0]===activeOid&&document.getElementById('mTeamSelect'))
    ? (document.getElementById('mTeamSelect')?.value||null)
    : onlyDraftTeamId;
  if(tid && isNoTeamName(tid)) tid=null;
  if(memberOrgs.length<=1){
    syncDriverTeam(d.id, tid);
  }else{
    draftOrgEntries.forEach(([oid,draft])=>{
      if(!editableOrgIds.has(oid))return;
      syncDriverTeam(d.id,draft.member?(draft.teamId||null):null,oid);
    });
  }

  d.career={
    ...d.career,
    points:Number(document.getElementById('mPoints')?.value)||0,
    starts:Number(document.getElementById('mStarts')?.value)||0,
    wins:Number(document.getElementById('mWins')?.value)||0,
    podiums:Number(document.getElementById('mPodiums')?.value)||0,
    poles:Number(document.getElementById('mPoles')?.value)||0,
    titles:Number(document.getElementById('mTitles')?.value)||0
  };
  document.querySelectorAll('.driverCatTitleInput').forEach(inp=>{
    const cid=inp.dataset.catTitleId;
    if(cid)CategoriesLib.setDriverLegacyTitlesForCategory(d,cid,Math.max(0,Number(inp.value)||0));
  });

  const saved=await save();
  if(!saved){
    Object.assign(d,prevDriverSnapshot);
    if(!prevHadOrgProfiles)delete d.orgProfiles;
    (db.teams||[]).forEach(t=>{
      const snap=prevTeamIds.get(t.id);
      if(snap){t.driverIds=snap.driverIds;t.bossDriverId=snap.bossDriverId;}
    });
    (db.seasons||[]).forEach(s=>{
      const snap=prevSeasonTeams.get(s.id);
      if(snap)s.driverTeams=snap;
      else if(snap===null)delete s.driverTeams;
    });
    cacheCurrentDb('rollback-driver');
    render();
    return;
  }
  closeModal();
  render();
  alert(`Perfil de "${d.name}" (#${d.number||'—'}) actualizado y confirmado en Firebase. El historial deportivo se mantiene intacto.`);
}

function buildEditDriverOrgTabsHtml(){
  const access=getCurrentAdminAccess();
  const orgIds=Object.keys(editDriverOrgDrafts);
  return orgIds.map(oid=>{
    const org=OrgLib?OrgLib.getOrganization(db,oid):null;
    const label=org?org.name:oid;
    const isActive=oid===editDriverActiveOrgId;
    const isMember=Boolean(editDriverOrgDrafts[oid]?.member);
    const editable=access.isGlobalAdmin||access.orgIds.includes(oid);
    return `<button type="button" class="orgRadioLabel ${isActive?'is-checked':''}" onclick="switchEditDriverOrg('${esc(oid)}')">
      <span>${esc(label)}</span>
      ${isMember?'<span class="orgRadioBadgeCheck">✓</span>':''}
      ${editable?'':'<span>🔒</span>'}
    </button>`;
  }).join('');
}

function buildEditDriverOrgSummaryChipsHtml(){
  const activeEntries=Object.entries(editDriverOrgDrafts).filter(([,dr])=>dr&&dr.member);
  if(!activeEntries.length)return '';
  return activeEntries.map(([oid,dr])=>{
    const org=OrgLib?OrgLib.getOrganization(db,oid):null;
    const catTxt=dr.category?categoryLabel(dr.category):'Sin cat.';
    const tObj=dr.teamId?team(dr.teamId):null;
    const teamTxt=tObj?` · ${tObj.name}`:'';
    return `<span class="driverOrgSummaryChip">${esc(org?.acronym||org?.name||oid)}: <b>${esc(catTxt)}</b>${esc(teamTxt)}</span>`;
  }).join('');
}

function editDriver(id){
  let d=driver(id);
  if(!d)return;
  if(!isAdmin||!canCurrentAdminEditDriver(d)){
    return alert('No tienes permisos administrativos para editar este piloto.');
  }
  initEditDriverOrgDrafts(d);
  let c=d.career||{},ss=seasonStatsFor(d,active()?.id),rk=historicalRanking('general').findIndex(x=>x.id===id)+1;
  const access=getCurrentAdminAccess();
  const allHistCats=getAllCategoryObjects(true).filter(cat=>!cat.archived||cat.id===d.category||(Array.isArray(d.categories)&&d.categories.includes(cat.id))||CategoriesLib.getDriverLegacyTitlesForCategory(d,cat.id)>0);
  const multiOrgs=(db.organizations||[]).length>1;
  const catWithOrgLabel=(cat)=>{
    if(!multiOrgs)return cat.acronym;
    const o=getCategoryOrgObj(cat);
    return o?`[${o.acronym||o.name}] ${cat.acronym}`:cat.acronym;
  };
  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <div class="modalScroll">
      <div class="profileTop">${avatar(d,'profileHeroPhoto')}
        <div style="flex:1;min-width:190px">
          <div class="eyebrow">Edición administrativa de piloto</div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <h2 style="margin:4px 0">${esc(d.name)}</h2>
            ${driverNumberBadge(d,'lg')}
          </div>
          <div class="muted">Hall of Fame: <b>${ratingFor(d)}/99</b> · RANK #${rk} · ${access.isGlobalAdmin?'Acceso total RACECORE':'Admin de organización'}</div>
        </div>
      </div>

      <div class="driverOrgScopeBox" style="margin-bottom:12px">
        <div class="driverFormField">
          <span class="driverFormLabel">Organizador (categoría y equipo vinculados por liga)</span>
          <div class="driverOrgRadioGroup" id="editDriverOrgTabs">${buildEditDriverOrgTabsHtml()}</div>
        </div>
        <div id="editDriverOrgPanel" style="margin-top:10px">${buildEditDriverOrgPanelHtml(editDriverActiveOrgId)}</div>
        <div class="driverOrgSummaryChips" id="editDriverOrgSummaryChips">${buildEditDriverOrgSummaryChipsHtml()}</div>
      </div>

      <div class="driverFormGrid2">
        <div class="driverFormField">
          <label class="driverFormLabel" for="mName">Nombre y apellido</label>
          <input id="mName" value="${esc(d.name)}" placeholder="Nombre y apellido">
        </div>
        <div class="driverFormField">
          <label class="driverFormLabel" for="mNickname">Nickname / Apodo</label>
          <input id="mNickname" value="${esc(d.nickname||'')}" placeholder="Nickname">
        </div>
        <div class="driverFormField">
          <label class="driverFormLabel" for="mNumber">Número de piloto (1–999)</label>
          <div class="editNumberRow">
            <input id="mNumber" type="number" min="1" max="999" value="${esc(d.number||'')}" placeholder="1–999">
            <button type="button" class="btn secondary" style="padding:7px 10px;font-size:12px;white-space:nowrap" onclick="randomizeEditDriverNumber('${id}')" title="Asignar número aleatorio disponible">🎲 Aleatorio</button>
          </div>
        </div>
        <div class="driverFormField">
          <label class="driverFormLabel" for="mCountry">País</label>
          <input id="mCountry" value="${esc(d.country||'')}" placeholder="Nacionalidad / País">
        </div>
        <div class="driverFormField">
          <label class="driverFormLabel" for="mPhotoFile">Fotografía de perfil</label>
          <div class="driverPhotoFieldCompact">
            <label class="filePicker" style="margin:0">📷 Cambiar<input id="mPhotoFile" type="file" accept="image/*" onchange="previewEditDriverPhoto(event)"></label>
            ${d.photo?`<button id="editDriverDeletePhotoBtn" class="btn danger" type="button" style="padding:7px 10px;font-size:12px" onclick="removeDriverPhoto('${id}')">🗑</button>`:''}
            <div class="photoSlot" id="editPhotoPreview" style="margin:0">${d.photo?avatar(d,'avatar'):'<span class="muted small">Sin foto</span>'}</div>
          </div>
        </div>
        <div class="driverFormField">
          <label class="driverFormLabel" for="mBio">Biografía / Notas</label>
          <textarea id="mBio" placeholder="Biografía, trayectoria y notas" style="min-height:58px">${esc(d.bio||'')}</textarea>
        </div>
      </div>

      <details class="adminAdvancedDetails" style="margin-top:12px">
        <summary>📜 Estadísticas históricas anteriores a RACECORE (opcional)</summary>
        <div class="adminAdvancedBody">
          <div class="hint" style="margin-top:0">Estas casillas solo cargan marcas previas a RACECORE. Los campeonatos y resultados ya registrados nunca se alteran al editar el perfil.</div>
          <div class="editableGrid">
            <label>Puntos<input id="mPoints" type="number" value="${c.points||0}"></label>
            <label>Salidas<input id="mStarts" type="number" value="${c.starts||0}"></label>
            <label>Victorias<input id="mWins" type="number" value="${c.wins||0}"></label>
            <label>Podios<input id="mPodiums" type="number" value="${c.podiums||0}"></label>
            <label>Poles<input id="mPoles" type="number" value="${c.poles||0}"></label>
            <label>Títulos Totales<input id="mTitles" type="number" value="${c.titles||0}"></label>
            ${allHistCats.map(cat=>{
              const legacyInputId={GT:'mGTTitles',GTP:'mGTPTitles',PRO_AM:'mPROAMTitles'}[cat.id]||'';
              const titleVal=CategoriesLib.getDriverLegacyTitlesForCategory(d,cat.id);
              return `<label>Títulos ${esc(catWithOrgLabel(cat))}<input ${legacyInputId?`id="${legacyInputId}"`:''} class="driverCatTitleInput" data-cat-title-id="${esc(cat.id)}" type="number" min="0" value="${titleVal}"></label>`;
            }).join('')}
          </div>
        </div>
      </details>
      ${active()?`
        <h3>${esc(active().name)} — automático desde eventos</h3>
        <div class="profileStats">
          <div class="card"><div class="statLabel">Puntos</div><div class="statValue">${ss.points}</div></div>
          <div class="card"><div class="statLabel">Victorias</div><div class="statValue">${ss.wins}</div></div>
          <div class="card"><div class="statLabel">Podios</div><div class="statValue">${ss.podiums}</div></div>
          <div class="card"><div class="statLabel">Salidas</div><div class="statValue">${ss.starts}</div></div>
        </div>
      `:''}
      <div class="toolbar" style="margin-top:16px;justify-content:flex-end">
        <button type="button" class="btn secondary" onclick="profile('${id}')">Ver perfil</button>
        <button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button>
        <button type="button" class="btn" onclick="updateDriverFromForm('${id}')">💾 Guardar perfil</button>
      </div>
    </div>
  `);
}

function buildEditDriverOrgPanelHtml(orgId){
  const d=driver(editDriverEditingId);
  const draft=editDriverOrgDrafts[orgId]||{member:false,category:'',categories:[],teamId:''};
  const orgObj=OrgLib?OrgLib.getOrganization(db,orgId):null;
  const orgName=orgObj?.name||orgId;
  const access=getCurrentAdminAccess();
  const editable=access.isGlobalAdmin||access.orgIds.includes(orgId);
  const partCatsInOrg=d?getDriverParticipatingCategories(d.id).filter(c=>getCategoryOrgId(c)===orgId).map(c=>normalizeCategory(c,orgId)):[];
  const hasLockedPart=partCatsInOrg.length>0;
  const orgCats=getOrgCategoryObjects(orgId,true).filter(cat=>!cat.archived||cat.id===draft.category||(draft.categories||[]).includes(cat.id)||partCatsInOrg.includes(cat.id));
  const orgTeams=(OrgLib&&typeof OrgLib.getOrganizationTeams==='function'?OrgLib.getOrganizationTeams(db,orgId):(db.teams||[]))
    .filter(t=>t&&!isNoTeamName(t.name))
    .slice()
    .sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
  const memberChecked=draft.member||hasLockedPart;
  const activeOtherCount=Object.entries(editDriverOrgDrafts).filter(([oid,dr])=>oid!==orgId&&dr&&dr.member).length;
  const canToggleMember=editable&&!hasLockedPart&&(activeOtherCount>0||!memberChecked);
  const teamOpts=`<option value="">${orgTeams.length?'(Sin equipo habitual)':`(Sin equipos en ${esc(orgObj?.acronym||orgName)})`}</option>`+
    orgTeams.map(t=>`<option value="${esc(t.id)}" ${draft.teamId===t.id?'selected':''}>🏎️ ${esc(t.name)}</option>`).join('');

  if(!memberChecked){
    return `<div class="driverOrgInactiveNotice">
      <label class="driverExtraOrgCheck" style="margin-bottom:6px">
        <input type="checkbox" id="editDriverOrgMemberToggle" ${editable?'':'disabled'} onchange="onEditDriverOrgMemberToggle(this.checked)">
        <span>Activar participación de este piloto en <b>${esc(orgName)}</b></span>
      </label>
      <div class="small muted">Podrás asignarle su categoría y equipo independientes dentro de ${esc(orgName)} sin duplicar su perfil.</div>
    </div>`;
  }

  return `
    <label class="driverExtraOrgCheck" style="margin-bottom:8px">
      <input type="checkbox" id="editDriverOrgMemberToggle" checked ${canToggleMember?'':'disabled'} onchange="onEditDriverOrgMemberToggle(this.checked)">
      <span>Participa en <b>${esc(orgName)}</b>${hasLockedPart?' (con carreras oficiales)':''}${editable?'':' 🔒'}</span>
    </label>
    <div class="driverFormGrid2">
      <div class="driverFormField">
        <label class="driverFormLabel" for="mCategory">Categoría principal (${esc(orgObj?.acronym||orgName)})</label>
        <select id="mCategory" data-prev-primary="${esc(draft.category||'')}" data-part-cats="${esc(partCatsInOrg.join(','))}" ${editable?'':'disabled'} onchange="onEditDriverPrimaryCatChange(this)">
          <option value="" ${!draft.category?'selected':''}>(Sin categoría asignada)</option>
          ${orgCats.map(cat=>{
            const sel=draft.category===cat.id;
            return `<option value="${esc(cat.id)}" ${sel?'selected':''}>${cat.icon?cat.icon+' ':''}${esc(cat.acronym)}${cat.archived?' (Archivada)':''}</option>`;
          }).join('')}
        </select>
      </div>
      <div class="driverFormField">
        <label class="driverFormLabel" for="mTeamSelect">Equipo en ${esc(orgObj?.acronym||orgName)}</label>
        <select id="mTeamSelect" ${editable?'':'disabled'} onchange="onEditDriverTeamChange()">${teamOpts}</select>
      </div>
    </div>
    <div class="categoryChecks" style="margin-top:8px">
      <b>Categorías en ${esc(orgName)}</b>
      ${orgCats.length?orgCats.map(cat=>{
        const hasRaced=partCatsInOrg.includes(cat.id);
        const isChecked=cat.id===draft.category||(draft.categories||[]).includes(cat.id)||hasRaced;
        return `<label title="${hasRaced?'Tiene carreras registradas en esta categoría':''}"><input type="checkbox" name="editDriverCategoryV04" value="${esc(cat.id)}" ${isChecked?'checked':''} ${editable?'':'disabled'} onchange="onEditDriverCategoryCheckChange(this)"> ${esc(cat.acronym)}${hasRaced?' 🏁':''}</label>`;
      }).join(''):'<span class="small muted">Sin categorías registradas en esta organización.</span>'}
    </div>`;
}

function getDriverChampionStatus(driverId){
  let d=driver(driverId);
  if(!d) return { isGTChamp:false,isGTPChamp:false,isLMGYROChamp:false,isPROAMChamp:false,wonCategories:[],themeClass:'',badgeHtml:'' };

  const wonCatIds=new Set();
  db.seasons.forEach(s=>{
    if(isSeasonComplete(s.id)){
      let champ=championOf(s.id,'driver');
      if(champ && champ.id===driverId){
        wonCatIds.add(normalizeCategory(getSeasonCategory(s)));
      }
    }
  });

  getAllCategoryObjects(true).forEach(cat=>{
    if(CategoriesLib.getDriverLegacyTitlesForCategory(d,cat.id)>0){
      wonCatIds.add(cat.id);
    }
  });

  if(wonCatIds.size===0 && Number(d.career?.titles||0)>0){
    const cats=getDriverParticipatingCategories(driverId);
    if(cats.length===1)wonCatIds.add(cats[0]);
    else wonCatIds.add(normalizeCategory(d.category||'GT'));
  }

  const isGTChamp=wonCatIds.has('GT');
  const isGTPChamp=wonCatIds.has('GTP');
  const isLMGYROChamp=wonCatIds.has('LM_GYRO');
  const isPROAMChamp=wonCatIds.has('PRO_AM');
  const wonCats=[...wonCatIds].map(cid=>categoryObject(cid));

  let themeClass='';
  let badgeHtml='';
  if(wonCats.length>1){
    themeClass='profileChampionDiamond';
    badgeHtml=`<div class="champTitleBanner champDiamond">💎 CAMPEÓN MULTICATEGORÍA (${wonCats.map(c=>esc(c.acronym)).join(' · ')})</div>`;
  } else if(wonCats.length===1){
    const c=wonCats[0];
    if(c.id==='PRO_AM'){
      themeClass='profileChampionBlue';
      badgeHtml=`<div class="champTitleBanner champProAm">🔵 CAMPEÓN HISTÓRICO ${esc(c.acronym)}</div>`;
    } else if(c.id==='LM_GYRO'){
      themeClass='profileChampionGold';
      badgeHtml=`<div class="champTitleBanner champLmGyro">🟢 CAMPEÓN HISTÓRICO ${esc(c.acronym)}</div>`;
    } else if(c.id==='GTP'){
      themeClass='profileChampionRedDiamond';
      badgeHtml=`<div class="champTitleBanner champRedDiamond">⚡ CAMPEÓN HISTÓRICO ${esc(c.acronym)}</div>`;
    } else if(c.id==='GT'){
      themeClass='profileChampionGold';
      badgeHtml=`<div class="champTitleBanner champGold">🏆 CAMPEÓN HISTÓRICO ${esc(c.acronym)}</div>`;
    } else {
      themeClass='profileChampionGold';
      badgeHtml=`<div class="champTitleBanner dynamicChampBanner" style="${CategoriesLib.buildCategoryStyleVars(c)}">🏆 CAMPEÓN HISTÓRICO ${esc(c.acronym)}</div>`;
    }
  }

  return { isGTChamp,isGTPChamp,isLMGYROChamp,isPROAMChamp,wonCategories:[...wonCatIds],themeClass,badgeHtml };
}

function getDriverBestTrack(driverId){
  let trackWins={};
  db.races.forEach(r=>{
    if(!r.trackId)return;
    let norm=normalizeRaceResults(r);
    let win=norm.find(x=>Number(x.position)===1 && x.driverId===driverId);
    if(win){
      trackWins[r.trackId]=(trackWins[r.trackId]||0)+1;
    }
  });
  let entries=Object.entries(trackWins);
  if(!entries.length) return { hasWins: false, text: 'Sin victorias registradas' };
  entries.sort((a,b)=>b[1]-a[1]);
  let maxWins=entries[0][1];
  let best=entries.filter(e=>e[1]===maxWins);
  let names=best.map(e=>{
    let t=db.tracks.find(tr=>tr.id===e[0]);
    return t?t.name:'Pista desconocida';
  }).join(' / ');
  return {
    hasWins: true,
    wins: maxWins,
    names: names,
    text: `${names} (${maxWins} victoria${maxWins===1?'':'s'})`
  };
}

function getDriverCategoryComp(driverId){
  let d=driver(driverId);
  if(!d) return null;
  let partCats=getDriverParticipatingCategories(driverId);
  let statsGT=categoryStatsFor(d,'GT');
  let statsGTP=categoryStatsFor(d,'GTP');

  if(partCats.length<2){
    return {
      hasComparison: false,
      reason: 'Requiere competir en al menos 2 categorías para calcular comparación'
    };
  }

  const entries=partCats.map(cid=>{
    const st=categoryStatsFor(d,cid);
    const rt=ratingFor(d,cid);
    const ptsPerRace=st.starts?(st.points/st.starts):0;
    const strength=(rt*0.6)+(ptsPerRace*2.0);
    return {cid,label:categoryLabel(cid),color:categoryObject(cid).color,stats:st,rating:rt,strength};
  }).filter(e=>e.stats.starts>0).sort((a,b)=>b.strength-a.strength||b.rating-a.rating);

  const totalStarts=entries.reduce((s,e)=>s+e.stats.starts,0);
  if(entries.length<2 || totalStarts<2){
    return {
      hasComparison: false,
      reason: 'Requiere participar con salidas oficiales en al menos 2 categorías'
    };
  }

  const top=entries[0], second=entries[1];
  const diff=top.strength-second.strength;
  let bestCat=top.cid;
  let bestLabel=`Dominio ${top.label}`;
  let score=7;
  if(Math.abs(diff)<1.5){
    bestCat='Equilibrado';
    bestLabel=`Rendimiento Equilibrado (${entries.slice(0,2).map(e=>e.label).join(' / ')})`;
    score=10;
  }else{
    score=Math.min(10,Math.max(6,Math.round(6+Math.min(diff/4,4))));
  }

  return {
    hasComparison: true,
    bestCat,
    bestLabel,
    bestColor:bestCat==='Equilibrado'?'var(--accent2)':top.color,
    score,
    entries,
    summaryText:entries.map(e=>`${e.label}: Rating ${e.rating} (${e.stats.wins}V/${e.stats.starts}S)`).join(' · '),
    statsGT,
    statsGTP,
    ratingGT: ratingFor(d,'GT'),
    ratingGTP: ratingFor(d,'GTP')
  };
}

function getDriverTrackRecords(driverId){
  let records=[];
  const allCats=getAllCategoryObjects(true);
  db.tracks.forEach(t=>{
    allCats.forEach(cat=>{
      const rec=CategoriesLib.getTrackRecord(t,cat.id);
      if(rec?.driverId===driverId && rec?.time){
        records.push({
          trackName: t.name,
          category: cat.id,
          time: rec.time
        });
      }
    });
  });
  return records;
}

function profile(id){
  let d=driver(id);
  if(!d)return;
  let t=totalsFor(d),genBreakdown=ratingBreakdownFor(d,'general'),ratingGeneral=genBreakdown.rating,rk=historicalRanking('general').findIndex(x=>x.id===id)+1;

  let hist=db.seasons.map(s=>({season:s,stats:seasonStatsFor(d,s.id),rank:standings(s.id).findIndex(x=>x.id===id)+1})).filter(x=>x.stats.starts);
  
  let champStatus=getDriverChampionStatus(id);
  let bestTrack=getDriverBestTrack(id);
  let comp=getDriverCategoryComp(id);
  let cats=getDriverParticipatingCategories(id);
  const curOrg=currentOrgId();
  let profileCat=getDriverProfileCategory(d, curOrg);
  let otherCats=cats.filter(c=>c!==profileCat);
  const driverOrgsList=OrgLib?OrgLib.getDriverOrganizations(db,id):[];
  const orgSummaryPills=driverOrgsList.map(o=>{
    const prof=OrgLib?OrgLib.getDriverOrgProfile(db,d,o.id,(_,cid)=>getCategoryOrgId(cid)):null;
    const catTxt=prof?.category?categoryLabel(prof.category):'Sin cat.';
    const tObj=prof?.teamId?team(prof.teamId):null;
    return `<span class="driverOrgSummaryChip">${esc(o.acronym||o.name)}: <b>${esc(catTxt)}</b>${tObj?' · '+esc(tObj.name):''}</span>`;
  }).join('');
  let catCards=cats.map(cid=>({
    cid,
    cat:categoryObject(cid),
    stats:categoryStatsFor(d,cid),
    bd:ratingBreakdownFor(d,cid),
    catRank:historicalRanking(cid).findIndex(x=>x.id===id)+1
  }));
  let records=getDriverTrackRecords(id);
  let teamTitlesList = getDriverTeamChampionships(id);
  let teamTitlesCount = teamTitlesList.length;
  const canEditProfile = canCurrentAdminEditDriver(d);

  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <div class="modalScroll">
      ${champStatus.badgeHtml}
      
      <div class="profileTop" style="flex-wrap:wrap; padding:16px 18px; background:linear-gradient(145deg,#191f29,#10151d); border:1px solid #ffffff0b; border-radius:18px">
        <div style="position:relative">
          ${avatar(d,'profileHeroPhoto')}
          <div style="position:absolute; bottom:-6px; right:-6px; background:var(--navy); border:2px solid #FFFFFF; border-radius:10px; padding:2px 8px; font-size:15px; font-weight:900; color:${rk===1?'#FBBF24':rk===2?'#E2E8F0':rk===3?'#FB923C':'#FFFFFF'}">#${rk}</div>
        </div>
        <div style="flex:1; min-width:200px">
          <div class="eyebrow">Perfil de piloto</div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <h2 style="margin:4px 0; font-size:26px">${esc(d.name)}</h2>
            ${driverNumberBadge(d,'lg')}
            ${canEditProfile?`<button type="button" class="btn secondary profileAdminActions" style="padding:6px 12px;font-size:12px" onclick="editDriver('${d.id}')">✏️ Editar perfil</button>`:''}
          </div>
          ${(()=>{
            const actSeasonTeam = getTeamForDriverInSeason(id, db.activeSeason);
            const actSeasonOrg = active() ? (active().organizationId || (OrgLib?OrgLib.DEFAULT_ORG_ID:'org_minizrd')) : null;
            let curT = (curOrg && curOrg !== 'ALL')
              ? ((actSeasonTeam && actSeasonOrg === curOrg) ? actSeasonTeam : getDriverTeamForOrg(id, curOrg))
              : (actSeasonTeam || (d.teamId ? team(d.teamId) : null));
            let tBadge = curT ? `<span class="pill clickable" onclick="event.stopPropagation();showTeamProfile('${curT.id}')" title="Ver perfil de la escudería">🏎️ ${esc(curT.name)}</span>` : '';
            return `<div class="muted small" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              ${d.nickname ? '@' + esc(d.nickname) + ' · ' : ''}${d.country ? esc(d.country) + ' · ' : ''}${d.number ? '#' + esc(d.number) : 'Sin número'}
              ${tBadge}
            </div>`;
          })()}
          <div style="display:flex;align-items:center;gap:8px;margin-top:6px;flex-wrap:wrap">
            <span class="small" style="font-weight:800;letter-spacing:0.5px">CATEGORÍA:</span>
            ${getCategoryBadge(profileCat)} <span style="font-weight:900;font-size:13px">${esc(categoryLabel(profileCat))}</span>
            ${(()=>{
              let act=active();
              if(!act||!isMulticlassSeason(act))return '';
              let inAct=Array.isArray(act.driverIds)?act.driverIds.includes(id):true;
              let stAct=seasonStatsFor(d,act.id);
              if(!inAct&&!stAct.starts)return '';
              let cid=getDriverClassInSeason(id,act.id);
              if(!cid)return '';
              return `<span class="small" style="font-weight:800;letter-spacing:0.5px;margin-left:6px">NIVEL (${esc(act.name)}):</span> ${getSeasonClassBadge(act,cid)}`;
            })()}
            ${otherCats.length?`<span class="muted small" style="margin-left:6px">(Otras participaciones: ${otherCats.map(c=>getCategoryBadge(c)).join(' ')})</span>`:''}
          </div>
          ${driverOrgsList.length>1?`<div class="driverOrgSummaryChips" style="margin-top:8px">${orgSummaryPills}</div>`:''}
          ${(()=>{
            let classTitles=getDriverClassChampionships(id);
            if(!classTitles.length)return '';
            return `<div class="multiclassMiniAwards" style="margin-top:6px">${classTitles.map(ct=>`<span class="multiclassMiniAwardChip" style="${CategoriesLib.buildCategoryStyleVars(ct.classObj)}">🥇 Campeón ${esc(ct.classObj.acronym)} · ${esc(ct.season.name)}</span>`).join('')}</div>`;
          })()}
          <div class="hallMeta" style="margin-top:8px">
            <span class="pill" title="Campeonatos individuales ganados">🏆 ${t.titles} Camp. Indiv.</span>
            <span class="pill" title="Campeonatos en equipo ganados">🏎️ ${teamTitlesCount} Camp. en Equipo</span>
            <span class="pill">${t.wins} victoria${t.wins===1?'':'s'}</span>
            <span class="pill">${t.podiums} podio${t.podiums===1?'':'s'}</span>
            <span class="pill">${t.starts} salida${t.starts===1?'':'s'}</span>
          </div>
        </div>
        <div class="profileRatingsGrid">
          <div class="profileRatingCard ovr" title="Rating General Global RACECORE: Base ${Math.round(genBreakdown.baseScore||0)}${genBreakdown.championBonus?` + ${Math.round(genBreakdown.championBonus*10)/10} por títulos ponderados`:''}">
            <div class="profileRatingNum" style="color:var(--gold)">${ratingGeneral}<span class="subtle" style="font-size:11px">/99</span></div>
            <div class="profileRatingLabel" style="color:var(--gold)">RATING GENERAL</div>
            <div class="profileRatingRank">${rk?`Rank #${rk} General`:'Sin ranking global'}</div>
            ${genBreakdown.championBonus?`<div class="subtle" style="font-size:10px;color:var(--gold)">Base ${Math.round(genBreakdown.baseScore||0)} + ${Math.round(genBreakdown.championBonus*10)/10} 🏆</div>`:''}
          </div>
          ${catCards.length?catCards.map(x=>{
            const catOrg=getCategoryOrgObj(x.cat);
            const showCatOrg=Boolean(catOrg&&(db.organizations||[]).length>1);
            return `
            <div class="profileRatingCard dynamicCatCard" style="${CategoriesLib.buildCategoryStyleVars(x.cat)}" title="Rating Oficial ${esc(x.cat.name)}${catOrg?` (${esc(catOrg.name)})`:''}: Base ${Math.round(x.bd.baseScore||0)}${x.bd.championBonus?` + ${x.bd.championBonus} por título(s)`:''} (${x.bd.starts||0} salidas)">
              <div class="profileRatingNum">${x.bd.rating}<span class="subtle" style="font-size:11px">/99</span></div>
              <div class="profileRatingLabel">RATING ${esc(x.cat.acronym)}</div>
              ${showCatOrg?`<div class="profileCatOrgTag">🏢 ${esc(catOrg.acronym||catOrg.name)}</div>`:''}
              <div class="profileRatingRank">${x.catRank?`Rank #${x.catRank} en ${esc(x.cat.acronym)}`:`${x.stats.starts} salidas`}</div>
              ${x.bd.championBonus?`<div class="subtle" style="font-size:10px;color:var(--gold)">Base ${Math.round(x.bd.baseScore||0)} + ${x.bd.championBonus} 🏆</div>`:`<div class="subtle" style="font-size:10px">${x.stats.wins}V · ${x.stats.podiums}P · ${x.stats.starts}S</div>`}
            </div>`;
          }).join(''):`
            <div class="profileRatingCard">
              <div class="profileRatingInactive">Sin carreras</div>
              <div class="profileRatingLabel" style="color:#8f9aaa">SIN CATEGORÍA</div>
            </div>
          `}
        </div>
      </div>

      <p class="muted" style="margin:12px 0">${esc(d.bio||'Sin biografía.')}</p>

      <!-- SECCIÓN: TRAYECTORIA RACECORE POR ORGANIZACIÓN Y DISCIPLINA -->
      ${(()=>{
        if(!OrgLib)return '';
        const dOrgs=OrgLib.getDriverOrganizations(db,id);
        const dDiscs=OrgLib.getDriverDisciplines(db,id);
        const orgRows=dOrgs.map(org=>{
          const oSeasons=OrgLib.getOrganizationSeasons(db,org.id,true);
          let pts=0,starts=0,wins=0,podiums=0;
          oSeasons.forEach(s=>{
            const st=seasonStatsFor(d,s.id);
            pts+=st.points;starts+=st.starts;wins+=st.wins;podiums+=st.podiums;
          });
          if(org.id===OrgLib.DEFAULT_ORG_ID&&d.career){
            pts+=Number(d.career.points||0);starts+=Number(d.career.starts||0);wins+=Number(d.career.wins||0);podiums+=Number(d.career.podiums||0);
          }
          const orgCatBadges=getOrgCategoryObjects(org.id,true)
            .filter(c=>cats.includes(c.id)||(Array.isArray(d.categories)&&d.categories.map(normalizeCategory).includes(c.id)))
            .map(c=>getCategoryBadge(c.id))
            .join(' ');
          return `<div class="driverOrgCareerRow">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              ${org.logo?`<img src="${esc(org.logo)}" class="orgBadgeLogo" alt="${esc(org.name)}" onerror="this.style.display='none'">`:''}
              <b>${esc(org.name)}</b>
              <span class="muted small">${esc(org.country||'')}</span>
              ${orgCatBadges}
            </div>
            <div class="small muted"><b>${pts} pts</b> · ${starts} sal. · ${wins} vic. · ${podiums} pod.</div>
          </div>`;
        }).join('');
        return `<div class="card" style="padding:14px;margin-bottom:14px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
            <div class="statLabel" style="margin:0">🌐 Trayectoria RACECORE · Organizaciones y Disciplinas</div>
            <div style="display:flex;gap:5px;flex-wrap:wrap">${dDiscs.map(disc=>getDisciplineBadge(disc.id)).join('')}</div>
          </div>
          <div style="display:grid;gap:6px">${orgRows}</div>
        </div>`;
      })()}

      <!-- SECCIÓN: CIRCUITO CON MÁS VICTORIAS & CATEGORÍA MÁS COMPETITIVA -->
      <div class="driverFeatureGrid" style="margin-bottom:14px">
        <div class="card" style="padding:14px">
          <div class="statLabel">🏆 Circuito con más victorias</div>
          <div style="font-size:16px;font-weight:800;margin-top:4px;color:${bestTrack.hasWins?'var(--gold)':'var(--muted)'}">
            ${esc(bestTrack.text)}
          </div>
          <div class="subtle" style="font-size:11px;margin-top:4px">Basado en todas las carreras oficiales del sistema</div>
        </div>

        <div class="card" style="padding:14px">
          <div class="statLabel">📊 Categoría más competitiva (1 a 10)</div>
          ${comp&&comp.hasComparison?`
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:4px">
              <div style="font-size:16px;font-weight:800">
                ${esc(comp.bestLabel)}
              </div>
              <span class="compScoreBadge">${comp.score}/10</span>
            </div>
            <div class="compMeter" style="margin-top:6px">
              <div class="compMeterFill" style="width:${comp.score*10}%;background:${comp.bestColor||'var(--accent2)'}"></div>
            </div>
            <div class="subtle" style="font-size:11px;margin-top:4px">${esc(comp.summaryText)}</div>
          `:`
            <div class="muted small" style="margin-top:4px">
              ${comp?esc(comp.reason):'Datos insuficientes para comparar'}
            </div>
          `}
        </div>
      </div>

      <!-- SECCIÓN: RÉCORD DE PISTA VIGENTES (SOLO SI POSEE) -->
      ${records.length?`
        <div class="driverRecordSection" style="margin-bottom:14px">
          <div class="driverRecordTitle">🏁 Récords de Pista Vigentes</div>
          <div class="driverRecordGrid">
            ${records.map(rec=>`
              <div class="driverRecordItem">
                <div>
                  <div class="driverRecordTrack">🏁 ${esc(rec.trackName)}</div>
                  <div class="driverRecordTime">⏱️ ${esc(rec.time)}</div>
                </div>
                <div>
                  ${getCategoryBadge(rec.category)}
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `:''}

      <!-- HISTORIAL DE EQUIPOS Y ESCUDERÍAS DEL PILOTO -->
      ${(()=>{
        let teamTimeline = [];
        db.seasons.forEach(s => {
          let t = getTeamForDriverInSeason(id, s.id);
          let st = seasonStatsFor(d, s.id);
          if(t && !isNoTeamName(t.name) && st.starts > 0){
            teamTimeline.push({
              season: s,
              team: t,
              stats: st
            });
          }
        });
        if(!teamTimeline.length) return '';
        return `<div class="driverTeamTimeline" style="margin-bottom:18px">
          <h3 style="margin:0 0 10px;font-size:16px">🏎️ Historial de Equipos y Escuderías</h3>
          <div style="display:grid;gap:8px">
            ${teamTimeline.slice().reverse().map(item => `
              <div class="driverTeamTimelineItem" onclick="showTeamProfile('${item.team.id}')" style="cursor:pointer" title="Ver perfil del equipo ${esc(item.team.name)}">
                <div style="display:flex;align-items:center;gap:10px">
                  ${item.team.logo ? `<img src="${esc(item.team.logo)}" class="driverTeamTimelineLogo" onerror="this.outerHTML='<div class=&quot;driverTeamTimelineLogo fallback&quot;>${esc(initials(item.team.name))}</div>'">` : `<div class="driverTeamTimelineLogo fallback">${esc(initials(item.team.name))}</div>`}
                  <div>
                    <b style="font-size:14px">${esc(item.team.name)}</b>
                    <div class="muted small">${esc(item.season.name)} (${esc(item.season.year || '')}) ${getCategoryBadge(item.season.category)}</div>
                  </div>
                </div>
                <div class="small muted" style="text-align:right">
                  <b>${item.stats.points} pts</b> · ${item.stats.starts} salidas
                </div>
              </div>
            `).join('')}
          </div>
        </div>`;
      })()}

      <!-- SECCIÓN: CAMPEONATOS EN EQUIPO DEL PILOTO -->
      <div class="driverTeamChampsSection" style="margin-bottom:20px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;flex-wrap:wrap">
          <h3 style="margin:0;font-size:16px;display:flex;align-items:center;gap:8px">
            🏎️🏆 Campeonatos en Equipo
            <span class="teamChampCountBadge ${teamTitlesCount>0?'':'zero'}">${teamTitlesCount}</span>
          </h3>
          <span class="small muted">Títulos oficiales ganados por escudería</span>
        </div>
        ${teamTitlesList.length ? `
          <div class="teamChampsGrid">
            ${teamTitlesList.map(item => `
              <div class="teamChampCard">
                <div class="teamChampTrophyWrap">
                  <div class="teamChampTrophyIcon">🏆</div>
                  <div class="teamChampRoleTag">CAMPEÓN</div>
                </div>
                <div class="teamChampCardBody">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <span class="eyebrow">${esc(item.season.year || 'Temporada')}</span>
                    ${getCategoryBadge(item.category,{showOrg:(db.organizations||[]).length>1})}
                  </div>
                  <div class="teamChampSeasonName" title="${esc(item.season.name)}">${esc(item.season.name)}</div>
                  <div class="teamChampTeamInfo" onclick="showTeamProfile('${item.team.id}')" style="cursor:pointer" title="Ver perfil de la escudería ${esc(item.team.name)}">
                    ${item.team.logo ? `<img src="${esc(item.team.logo)}" class="teamChampTeamLogo" onerror="this.outerHTML='<div class=&quot;teamChampTeamLogo fallback&quot;>${esc(initials(item.team.name))}</div>'">` : `<div class="teamChampTeamLogo fallback">${esc(initials(item.team.name))}</div>`}
                    <div style="min-width:0">
                      <span class="teamChampTeamLabel">Escudería Campeona</span>
                      <div class="teamChampTeamName">🏎️ ${esc(item.team.name)}</div>
                    </div>
                  </div>
                  <div class="teamChampDriverStats muted small">
                    Participación: <b>${item.driverStats?.points || 0} pts</b> en ${item.driverStats?.starts || 0} carreras ${item.driverStats?.wins ? `· 🥇 ${item.driverStats.wins} vic.` : ''}
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        ` : `
          <div class="card" style="padding:14px 16px;text-align:center;background:rgba(255,255,255,0.02);border:1px dashed rgba(255,255,255,0.08);border-radius:12px">
            <span class="muted small">Este piloto no posee campeonatos por equipos registrados todavía.</span>
          </div>
        `}
      </div>

      <div class="profileStats">
        ${[
          ['RATING GENERAL',ratingGeneral+'/99'],
          ...catCards.map(x=>['RATING '+x.cat.acronym,x.bd.rating+'/99']),
          ['WIN RATE',t.starts?Math.round((t.wins/t.starts)*100)+'%':'0%'],
          ['PODIUM RATE',t.starts?Math.round((t.podiums/t.starts)*100)+'%':'0%'],
          ['Puntos',t.points],
          ['Victorias',t.wins],
          ['Podios',t.podiums],
          ['Salidas',t.starts],
          ['Poles',t.poles],
          ['Camp. Individuales',t.titles],
          ['Camp. en Equipo',teamTitlesCount]
        ].map(x=>`<div class="card"><div class="statLabel">${esc(x[0])}</div><div class="statValue" style="${String(x[0]).startsWith('RATING')?'color:var(--electric)':(String(x[0]).startsWith('Camp.')?'color:var(--gold)':'')}">${esc(x[1])}</div></div>`).join('')}
      </div>

      <div class="profileHistory">
        <h3>Historial de campeonatos</h3>
        <p class="muted small">Pulsa un campeonato para abrir toda la información de esa temporada.</p>
        ${hist.length?hist.slice().reverse().map(x=>{
          let won=championOf(x.season.id)?.id===d.id;
          let cat=getSeasonCategory(x.season);
          let isMc=isMulticlassSeason(x.season);
          let mcClassId=isMc?getDriverClassInSeason(id,x.season.id):null;
          let mcClassObj=isMc&&mcClassId?getSeasonClassObject(x.season,mcClassId):null;
          let mcClassRank=isMc&&mcClassId?(classStandings(x.season.id,mcClassId).findIndex(r=>r.id===id)+1):0;
          let mcClassStats=isMc&&mcClassId?classSeasonStatsFor(d,x.season.id,mcClassId):null;
          let wonClass=isMc&&mcClassId&&(classChampionOf(x.season.id,mcClassId)?.id===d.id);
          return `<div class="seasonHistoryCard compact ${won||wonClass?'champion':''}" onclick="showSeasonDetail('${id}','${x.season.id}')">
            <div class="seasonHistoryCompact">
              <div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <span class="eyebrow">${esc(x.season.year||'Temporada')}</span>
                  ${getCategoryBadge(cat)}
                  ${isMc&&mcClassObj?getSeasonClassBadge(x.season,mcClassObj.id):''}
                </div>
                <div class="seasonHistoryTitle">${esc(x.season.name)}</div>
                <div class="seasonHistorySub">${x.stats.starts} salidas · General: <b>${x.stats.points} pts</b>${won?' · 🏆 Campeón General':''}${isMc&&mcClassStats&&mcClassObj?` &nbsp;|&nbsp; Clase ${esc(mcClassObj.acronym)}: <b>#${mcClassRank||'—'} (${mcClassStats.points} pts)</b>${wonClass?` · 🥇 Campeón ${esc(mcClassObj.acronym)}`:''}`:''}</div>
              </div>
              <div class="seasonPosition">#${x.rank||'—'}</div>
              <div class="subtle">Ver ›</div>
            </div>
          </div>`;
        }).join(''):'<div class="empty">Sin participaciones registradas todavía.</div>'}
      </div>

      ${canEditProfile?`<div class="toolbar"><button type="button" class="btn" onclick="editDriver('${id}')">✏️ Editar perfil</button></div>`:''}
    </div>
  `, champStatus.themeClass);
}

function showSeasonDetail(driverId,seasonId){
  let d=driver(driverId),s=db.seasons.find(x=>x.id===seasonId);
  if(!d||!s)return;
  let st=seasonStatsFor(d,seasonId),rk=standings(seasonId).findIndex(x=>x.id===driverId)+1,won=championOf(seasonId)?.id===driverId,races=db.races.filter(r=>r.seasonId===seasonId).slice().sort((a,b)=>a.date.localeCompare(b.date)||String(a.id).localeCompare(String(a.id))),rows=races.map((r,i)=>{let rr=normalizeRaceResults(r).find(x=>x.driverId===driverId);let tr=db.tracks.find(t=>t.id===r.trackId);return rr?{round:i+1,race:r,result:rr,track:tr}:null}).filter(Boolean);
  let cat=getSeasonCategory(s);
  let isMc=isMulticlassSeason(s);
  let mcClassId=isMc?getDriverClassInSeason(driverId,seasonId):null;
  let mcClassObj=isMc&&mcClassId?getSeasonClassObject(s,mcClassId):null;
  let mcClassStats=isMc&&mcClassId?classSeasonStatsFor(d,seasonId,mcClassId):null;
  let mcClassRank=isMc&&mcClassId?(classStandings(seasonId,mcClassId).findIndex(x=>x.id===driverId)+1):0;
  let wonClass=isMc&&mcClassId&&(classChampionOf(seasonId,mcClassId)?.id===driverId);
  let sTeam=getTeamForDriverInSeason(driverId,seasonId);
  let sTeamHtml=sTeam?`<span class="pill clickable" onclick="showTeamProfile('${sTeam.id}')" style="font-size:11px" title="Ver perfil de la escudería">🏎️ ${esc(sTeam.name)}</span>`:'';
  openModal(`
    <div class="modalScroll">
      <button class="btn secondary backBtn" onclick="profile('${driverId}')">← Volver al perfil</button>
      <div class="seasonDetailHero">
        <div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <span class="eyebrow">${esc(s.year||'Temporada')}</span>
            ${getCategoryBadge(cat)}
            ${isMc&&mcClassObj?getSeasonClassBadge(s,mcClassObj.id):''}
          </div>
          <h2 style="margin:3px 0">${esc(s.name)}</h2>
          <div class="muted" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            Historial de ${esc(d.name)}${d.nickname?' · @'+esc(d.nickname):''}
            ${sTeamHtml}
          </div>
        </div>
        <div class="seasonPosition">#${rk||'—'}</div>
      </div>
      ${won?`<div class="championBanner">🏆 CAMPEÓN ${isMc?'GENERAL':'DE LA TEMPORADA'} ${esc(categoryLabel(cat))}</div>`:''}
      ${wonClass&&mcClassObj?`<div class="championBanner" style="margin-top:6px;border-color:${esc(mcClassObj.color)}66">🥇 CAMPEÓN DE CLASE ${esc(mcClassObj.acronym)} (${esc(mcClassObj.name)})</div>`:''}
      <div class="profileStats">
        <div class="card"><div class="statLabel">${isMc?'Pts. General':'Puntos'}</div><div class="statValue">${st.points}</div></div>
        <div class="card"><div class="statLabel">Victorias</div><div class="statValue">${st.wins}</div></div>
        <div class="card"><div class="statLabel">Podios</div><div class="statValue">${st.podiums}</div></div>
        <div class="card"><div class="statLabel">Salidas</div><div class="statValue">${st.starts}</div></div>
        <div class="card"><div class="statLabel">Poles</div><div class="statValue">${st.poles}</div></div>
        <div class="card"><div class="statLabel">Pts/Salida</div><div class="statValue">${st.starts?Math.round(st.points/st.starts*10)/10:0}</div></div>
      </div>
      ${isMc&&mcClassObj&&mcClassStats?`<div class="card" style="margin-top:10px;border-left:4px solid ${esc(mcClassObj.color)}">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <div style="display:flex;align-items:center;gap:8px">${getSeasonClassBadge(s,mcClassObj.id)} <b>Estadísticas independientes en clase ${esc(mcClassObj.name)}</b></div>
          <span class="pill" style="font-weight:900">Pos. clase #${mcClassRank||'—'}</span>
        </div>
        <div class="muted small">Puntos de clase: <b style="color:${esc(mcClassObj.color)}">${mcClassStats.points} pts</b> · Victorias clase: <b>${mcClassStats.wins}</b> · Podios clase: <b>${mcClassStats.podiums}</b> · Poles clase: <b>${mcClassStats.poles}</b> · Carreras: <b>${mcClassStats.starts}</b></div>
      </div>`:''}
      <div class="section">
        <h3>Resultados del campeonato</h3>
        <div class="seasonDetailRaces">
          ${rows.length?rows.map(x=>{
            let rClassObj=isMc?getSeasonClassObject(s,x.result.classId):null;
            return `<div class="seasonRaceItem">
              <div class="round">R${x.round}</div>
              <div>
                <div class="raceName">${esc(x.race.name)} ${isMc&&rClassObj?getSeasonClassBadge(s,rClassObj.id):''}</div>
                <div class="raceSub">${esc(x.track?.name||'Pista no especificada')} · ${fmt(x.race.date)}</div>
              </div>
              <div class="racePts">${x.result.dnf?'DNF':`#${x.result.position}`} · ${x.result.points} pts${isMc&&rClassObj?` <span style="color:${esc(rClassObj.color)};font-weight:800">(${x.result.dnf?'DNF':`${x.result.classPosition}.º`} ${esc(rClassObj.acronym)}: ${x.result.classPoints} pts)</span>`:''}${x.result.pole?' · POLE':''}${x.result.penaltyPoints?` · -${x.result.penaltyPoints} pen`:''}</div>
            </div>`;
          }).join(''):'<div class="empty">No hay resultados registrados de este piloto en esta temporada.</div>'}
        </div>
      </div>
    </div>
  `);
}

function getTrackStats(trackId){
  let tRaces=db.races.filter(r=>r.trackId===trackId);
  let racesCount=tRaces.length;
  let winCountsByDriver={};
  tRaces.forEach(r=>{
    let norm=normalizeRaceResults(r);
    let winnerRow=norm.find(x=>Number(x.position)===1);
    if(winnerRow){
      let did=winnerRow.driverId;
      let cat=normalizeCategory(r.category||getSeasonCategory(r.seasonId));
      if(!winCountsByDriver[did]){
        winCountsByDriver[did]={total:0,GT:0,GTP:0,LM_GYRO:0,PRO_AM:0,byCat:{},driver:driver(did)};
      }
      winCountsByDriver[did].total++;
      winCountsByDriver[did][cat]=(winCountsByDriver[did][cat]||0)+1;
      winCountsByDriver[did].byCat[cat]=(winCountsByDriver[did].byCat[cat]||0)+1;
    }
  });
  let winnersList=Object.values(winCountsByDriver).sort((a,b)=>b.total-a.total||(a.driver?.name||'').localeCompare(b.driver?.name||''));
  let topWinner=null;
  let topWinnersText='Sin victorias registradas';
  if(winnersList.length>0 && winnersList[0].total>0){
    let maxWins=winnersList[0].total;
    let tied=winnersList.filter(x=>x.total===maxWins);
    let names=tied.map(x=>x.driver?.name||'Piloto').join(' / ');
    topWinner={ names, wins: maxWins, drivers: tied.map(x=>x.driver) };
    topWinnersText=`${names} (${maxWins} victoria${maxWins===1?'':'s'})`;
  }
  return { racesCount, winCountsByDriver, winnersList, topWinner, topWinnersText };
}

function showTrackProfile(trackId){
  let t=db.tracks.find(x=>x.id===trackId);
  if(!t)return;
  let st=getTrackStats(trackId);
  const trackOrgId=t.organizationId||CategoriesLib.DEFAULT_ORG_ID;
  const allCats=getAllCategoryObjects(true);
  const displayCats=allCats.filter(c=>(CategoriesLib.normalizeOrganizationId(c.organizationId)===trackOrgId&&!c.archived)||CategoriesLib.getTrackRecord(t,c.id)?.time);
  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <div class="modalScroll">
      <div class="trackProfileHero">
        ${t.image?`<img class="trackProfilePhoto" src="${esc(t.image)}" onerror="this.outerHTML='<div class=&quot;trackProfilePhoto&quot; style=&quot;display:flex;align-items:center;justify-content:center;font-size:48px;background:#141b25&quot;>🏁</div>'">`:`<div class="trackProfilePhoto" style="display:flex;align-items:center;justify-content:center;font-size:48px;background:#141b25">🏁</div>`}
        <div style="flex:1;min-width:200px">
          <div class="eyebrow">Perfil de Pista Oficial</div>
          <h2 style="margin:4px 0;font-size:26px">${esc(t.name)}</h2>
          <div class="muted small">${t.country?'📍 '+esc(t.country)+' · ':''}${t.length?'📏 '+esc(t.length)+' · ':''}<span class="pill" style="font-weight:700">🏁 ${st.racesCount} carrera${st.racesCount===1?'':'s'} realizadas</span></div>
          <div class="trackTopWinnerCard" style="margin-top:12px">
            🏆 Piloto con más victorias: <b style="color:var(--text)">${st.topWinner?esc(st.topWinner.names):'Sin victorias registradas'}</b>
            ${st.topWinner?`<span style="margin-left:6px;color:#ffd778;font-weight:700">(${st.topWinner.wins} victoria${st.topWinner.wins===1?'':'s'})</span>`:''}
          </div>
        </div>
      </div>

      <!-- SECCIÓN INDEPENDIENTE: RÉCORDS DE PISTA POR CATEGORÍA -->
      <div style="margin-top:20px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <h3 style="margin:0">🏁 Récords Oficiales de Pista</h3>
          <span class="subtle" style="font-size:11px">La pole position no modifica automáticamente el récord de pista</span>
        </div>
        <div class="trackRecordGrid">
          ${displayCats.map(cat=>{
            const rec=CategoriesLib.getTrackRecord(t,cat.id);
            const recDriver=rec?.driverId?driver(rec.driverId):null;
            return `<div class="recordBox dynamicRecordBox ${esc(cat.className||'')}" style="${CategoriesLib.buildCategoryStyleVars(cat)}">
              <div class="recordHeader">
                <span class="catBadge ${esc(cat.className||'')} dynamicCatBadge" style="${CategoriesLib.buildCategoryStyleVars(cat)}">RÉCORD ${esc(cat.acronym)}</span>
                <span class="recordTimeBadge">${rec?.time?esc(rec.time):'—'}</span>
              </div>
              ${rec?.driverId&&rec?.time?`
                <div class="recordDriverRow" onclick="profile('${esc(rec.driverId)}')" style="cursor:pointer" title="Ver perfil de ${esc(recDriver?.name||'')}">
                  ${avatar(recDriver,'avatar')}
                  <div>
                    <b style="font-size:15px">${esc(recDriver?.name||'Piloto')}</b>
                    <div class="muted small">${recDriver?.team?esc(recDriver.team):''}</div>
                  </div>
                </div>
                <div class="recordMetaInfo">
                  ${rec.championship?`<div>🏆 <b>Campeonato:</b> ${esc(rec.championship)}</div>`:''}
                  ${rec.round?`<div>🏁 <b>Ronda:</b> ${esc(rec.round)}</div>`:''}
                </div>
              `:`<div class="subtle" style="padding:14px 0;text-align:center">Sin récord registrado en ${esc(cat.acronym)}</div>`}
            </div>`;
          }).join('')}
        </div>
      </div>

      <!-- HISTORIAL DE GANADORES -->
      <div style="margin-top:24px">
        <h3 style="margin:0 0 10px">🏆 Historial de Ganadores</h3>
        ${st.winnersList.length?`
          <div class="tableWrap">
            <table class="winnersTable">
              <thead>
                <tr>
                  <th>Piloto</th>
                  <th style="text-align:center">Victorias Totales</th>
                  <th>Categorías</th>
                </tr>
              </thead>
              <tbody>
                ${st.winnersList.map(w=>`
                  <tr>
                    <td>
                      <div class="driverMini" onclick="profile('${w.driver?.id}')" style="cursor:pointer">
                        ${avatar(w.driver,'avatar')}
                        <div>
                          <b>${esc(w.driver?.name||'Desconocido')}</b>
                          <span class="rankTop">${w.driver?.team?esc(w.driver.team):''}</span>
                        </div>
                      </div>
                    </td>
                    <td style="text-align:center;font-weight:900;font-size:16px;color:var(--gold)">${w.total}</td>
                    <td>
                      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                        ${allCats.map(cat=>{
                          const cnt=w.byCat?.[cat.id]||w[cat.id]||0;
                          if(!cnt)return '';
                          return `<span class="catBadge ${esc(cat.className||'')} dynamicCatBadge" style="${CategoriesLib.buildCategoryStyleVars(cat)}" title="${cnt} victoria${cnt===1?'':'s'} en ${esc(cat.acronym)}">${esc(cat.acronym)} (${cnt})</span>`;
                        }).filter(Boolean).join('')}
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `:`<div class="empty">No hay victorias oficiales registradas en este circuito todavía.</div>`}
      </div>

      ${isAdmin?`
        <div class="toolbar" style="margin-top:20px;justify-content:flex-end">
          <button class="btn secondary" onclick="editTrack('${t.id}')">Editar Pista</button>
          <button class="btn" style="background:#1e3a8a;border-color:#3b82f6" onclick="editTrackRecordsModal('${t.id}')">⏱️ Gestionar Récords</button>
        </div>
      `:''}
    </div>
  `);
}

function editTrackRecordsModal(trackId){
  let t=db.tracks.find(x=>x.id===trackId);
  if(!t)return;
  const trackOrgId=t.organizationId||CategoriesLib.DEFAULT_ORG_ID;
  const allCats=getAllCategoryObjects(true);
  const displayCats=allCats.filter(c=>(CategoriesLib.normalizeOrganizationId(c.organizationId)===trackOrgId&&!c.archived)||CategoriesLib.getTrackRecord(t,c.id)?.time);

  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <h2>⏱️ Récords de Pista: ${esc(t.name)}</h2>
    <p class="muted small">Actualiza de forma manual e independiente los récords oficiales de esta pista por cada categoría. Marcar pole en una carrera nunca altera estos datos.</p>
    ${displayCats.map((cat,idx)=>{
      const rec=CategoriesLib.getTrackRecord(t,cat.id)||{};
      const eligibleDrivers=db.drivers.filter(d=>isDriverParticipatingInCategory(d.id,cat.id)||d.id===rec.driverId);
      const driverPool=eligibleDrivers.length?eligibleDrivers:db.drivers;
      const driverOpts='<option value="">(Sin récord)</option>'+driverPool.map(d=>`<option value="${esc(d.id)}" ${rec.driverId===d.id?'selected':''}>${esc(d.name)}${d.team?` (${esc(d.team)})`:''}</option>`).join('');
      return `<div class="editSectionBox trackRecEditBlock" data-rec-cat="${esc(cat.id)}" style="border-left:4px solid ${esc(cat.color||'#3b82f6')};margin-top:${idx===0?'10px':'14px'}">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap">
          ${getCategoryBadge(cat.id)}
          <b>Parámetros oficiales — ${esc(cat.name)}</b>
          ${!eligibleDrivers.length?'<span class="subtle" style="font-size:11px">(Mostrando todos los pilotos: categoría sin carreras previas)</span>':''}
        </div>
        <div class="formrow">
          <div style="flex:2;min-width:180px">
            <label class="small muted">Piloto poseedor del récord</label>
            <select data-rec-field="driverId" id="mRecDriver_${esc(cat.id)}">${driverOpts}</select>
          </div>
          <div style="flex:1;min-width:120px">
            <label class="small muted">Tiempo (ej. 12.345s)</label>
            <input data-rec-field="time" id="mRecTime_${esc(cat.id)}" value="${esc(rec.time||'')}" placeholder="00.000s">
          </div>
        </div>
        <div class="formrow" style="margin-top:8px">
          <div style="flex:2;min-width:180px">
            <label class="small muted">Campeonato donde se logró</label>
            <input data-rec-field="championship" id="mRecChamp_${esc(cat.id)}" value="${esc(rec.championship||'')}" placeholder="Nombre del campeonato">
          </div>
          <div style="flex:1;min-width:120px">
            <label class="small muted">Ronda</label>
            <input data-rec-field="round" id="mRecRound_${esc(cat.id)}" value="${esc(rec.round||'')}" placeholder="Ej. Ronda 2 / Final">
          </div>
        </div>
      </div>`;
    }).join('')}
    <div class="toolbar" style="margin-top:20px;justify-content:flex-end">
      <button class="btn secondary" onclick="showTrackProfile('${t.id}')">Volver al perfil</button>
      <button class="btn" onclick="saveTrackRecords('${t.id}')">Guardar récords</button>
    </div>
  `);
}

function saveTrackRecords(trackId){
  let t=db.tracks.find(x=>x.id===trackId);
  if(!t)return;
  document.querySelectorAll('.trackRecEditBlock').forEach(block=>{
    const cid=block.dataset.recCat;
    if(!cid)return;
    const driverId=block.querySelector('[data-rec-field="driverId"]')?.value||'';
    const time=block.querySelector('[data-rec-field="time"]')?.value.trim()||'';
    const championship=block.querySelector('[data-rec-field="championship"]')?.value.trim()||'';
    const round=block.querySelector('[data-rec-field="round"]')?.value.trim()||'';
    CategoriesLib.setTrackRecord(t,cid,{driverId,time,championship,round});
  });
  save();
  alert(`Récords de pista actualizados para ${t.name}.`);
  showTrackProfile(trackId);
}

async function addTrack(){
  let n=document.getElementById('trackName').value.trim();
  if(!n)return alert('Escribe el nombre de la pista');
  let f=document.getElementById('trackImageFile')?.files?.[0];
  let img=f?await fileToDataURL(f):'';
  let trackId='t'+Date.now();
  db.tracks.push({
    id:trackId,
    organizationId:currentOrgId()==='ALL'?'org_minizrd':currentOrgId(),
    disciplineId:activeOrganization()?.defaultDiscipline||'miniz',
    name:n,
    country:document.getElementById('trackCountry').value.trim(),
    length:document.getElementById('trackLength').value.trim(),
    image:img,
    records:{},
    recordGT:null,
    recordGTP:null,
    recordLMGYRO:null,
    recordPROAM:null
  });
  const saved=await save();
  if(!saved){
    db.tracks=db.tracks.filter(t=>t.id!==trackId);
    cacheCurrentDb('rollback');
    render();
    return;
  }
  document.getElementById('trackName').value='';
  document.getElementById('trackCountry').value='';
  document.getElementById('trackLength').value='';
  if(document.getElementById('trackRecord'))document.getElementById('trackRecord').value='';
  document.getElementById('trackImageFile').value='';
  toggleAdminDrawer('drawerNewTrack',false);
  alert('Pista creada y confirmada en Firebase.');
}

function editTrack(id){
  let t=db.tracks.find(x=>x.id===id);
  if(!t)return;
  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <h2>Editar pista: ${esc(t.name)}</h2>
    <div class="formrow">
      <div style="flex:2;min-width:180px">
        <label class="small muted">Nombre del circuito</label>
        <input id="mTN" value="${esc(t.name)}" placeholder="Nombre">
      </div>
      <div style="flex:1.5;min-width:140px">
        <label class="small muted">País</label>
        <input id="mTC" value="${esc(t.country||'')}" placeholder="País">
      </div>
      <div style="flex:1.5;min-width:140px">
        <label class="small muted">Longitud / Trazado</label>
        <input id="mTL" value="${esc(t.length||'')}" placeholder="ej. 15m, 4 curvas">
      </div>
      <div style="flex:1;min-width:120px">
        <label class="small muted">Foto</label>
        <label class="filePicker">📷 Cambiar foto<input id="mTIF" type="file" accept="image/*"></label>
      </div>
    </div>
    ${t.image?`<div class="photoSlot"><img src="${esc(t.image)}" style="width:80px;height:55px;border-radius:8px;object-fit:cover"></div>`:''}
    <div class="toolbar" style="margin-top:16px;justify-content:flex-end">
      <button class="btn secondary" onclick="closeModal()">Cancelar</button>
      <button class="btn" onclick="updateTrack('${id}')">Guardar cambios</button>
    </div>
  `);
}

async function updateTrack(id){
  let t=db.tracks.find(x=>x.id===id);
  if(!t)return;
  t.name=mTN.value.trim()||t.name;
  t.country=mTC.value.trim();
  t.length=mTL.value.trim();
  let f=document.getElementById('mTIF')?.files?.[0];
  if(f)t.image=await fileToDataURL(f);
  closeModal();
  save();
  alert('Pista actualizada correctamente');
}

async function deleteTrack(id){
  let t=db.tracks.find(x=>x.id===id);
  let name=t?.name||'esta pista';
  let confirmed=await confirmAdminPassword(
    'Eliminar Pista',
    `¿Estás seguro de que deseas eliminar permanentemente el trazado <b>"${esc(name)}"</b>?`
  );
  if(!confirmed)return;
  db.tracks=db.tracks.filter(t=>t.id!==id);
  save({allowedDeletions:[`tracks/${id}`]});
  alert(`Pista "${name}" eliminada correctamente.`);
}

function getDriverSelectOptions(selectedId='',seasonId=null){
  let sid=seasonId||document.getElementById('raceSeason')?.value||db.activeSeason;
  let s=db.seasons.find(x=>x.id===sid);
  let seasonDriverIds=s?.driverIds||[];
  let seasonList=db.drivers.filter(d=>seasonDriverIds.includes(d.id));
  let otherList=db.drivers.filter(d=>!seasonDriverIds.includes(d.id));
  let html='<option value="">Seleccionar piloto</option>';
  if(seasonList.length>0){
    html+=`<optgroup label="Pilotos del campeonato (${seasonList.length})">`+seasonList.map(d=>{
      let t=getTeamForDriverInSeason(d.id, sid);
      let tSuffix=t?` [${esc(t.name)}]`:'';
      return `<option value="${d.id}" ${d.id===selectedId?'selected':''}>${esc(d.name)}${tSuffix}</option>`;
    }).join('')+`</optgroup>`;
    if(otherList.length>0){
      html+=`<optgroup label="Otros pilotos registrados">`+otherList.map(d=>{
        let t=d.teamId?team(d.teamId):null;
        let tSuffix=t?` [${esc(t.name)}]`:'';
        return `<option value="${d.id}" ${d.id===selectedId?'selected':''}>${esc(d.name)}${tSuffix}</option>`;
      }).join('')+`</optgroup>`;
    }
  }else{
    html+=db.drivers.map(d=>`<option value="${d.id}" ${d.id===selectedId?'selected':''}>${esc(d.name)}</option>`).join('');
  }
  return html;
}

function getRaceClassSelectOptions(season,selectedClassId=''){
  const classes=getSeasonClassObjects(season);
  if(!classes.length)return '';
  const sel=selectedClassId&&classes.some(c=>c.id===selectedClassId)?selectedClassId:classes[0].id;
  return classes.map(co=>`<option value="${esc(co.id)}" ${co.id===sel?'selected':''}>${esc(co.acronym)}</option>`).join('');
}

function updateRaceBuilderLayout(containerId,headId,season){
  const isMulti=isMulticlassSeason(season);
  const head=document.getElementById(headId);
  const box=head?.closest('.raceBuilder');
  if(box)box.classList.toggle('is-multiclass',isMulti);
  if(head){
    head.innerHTML=isMulti
      ? '<div>#</div><div>Piloto</div><div>Nivel</div><div class="teamCol">Equipo</div><div>Pos. Gen.</div><div>Pts Gral. / Clase</div><div>Extra (DNF / Pen)</div><div></div>'
      : '<div>#</div><div>Piloto</div><div class="teamCol">Equipo</div><div>Posición</div><div>Puntos</div><div>Extra</div><div></div>';
  }
}

function recomputeRaceBuilderPoints(containerSelector='#gridEditor',modalMode=false,seasonIdOverride=null){
  const sId=seasonIdOverride||document.getElementById('raceSeason')?.value||db.activeSeason;
  const s=db.seasons.find(x=>x.id===sId);
  const isMulti=isMulticlassSeason(s);
  const rows=[...document.querySelectorAll(containerSelector+' .raceRow')];
  const selDriver=modalMode?'.modalDriver':'.gridDriver';
  const selClass=modalMode?'.modalClass':'.gridClass';
  const selPos=modalMode?'.modalPosition':'.gridPosition';
  const selPole=modalMode?'.modalPole':'.gridPole';
  const selClassPole=modalMode?'.modalClassPole':'.gridClassPole';
  const selDnf=modalMode?'.modalDnf':'.gridDnf';
  const selPen=modalMode?'.modalPenalty':'.gridPenalty';
  const selFast=modalMode?'.modalFast':'.gridFast';
  const selPts=modalMode?'.modalPoints':'.gridPointsDisplay';

  if(!isMulti){
    rows.forEach(row=>{
      const pos=Number(row.querySelector(selPos)?.value)||0;
      const pole=!!row.querySelector(selPole)?.checked;
      const fast=!!row.querySelector(selFast)?.checked;
      const dnf=!!row.querySelector(selDnf)?.checked;
      const penaltyPoints=Math.max(0,Number(row.querySelector(selPen)?.value)||0);
      const disp=row.querySelector(selPts);
      if(disp)disp.textContent=pos?pointsForSeasonPosition(s,pos,pole,fast,null,{dnf,penaltyPoints}):'—';
    });
    return;
  }

  const classes=getSeasonClassObjects(s);
  const defaultClassId=classes[0]?.id||'PRO';
  const parsed=rows.map((row,idx)=>({
    row,
    idx,
    driverId:row.querySelector(selDriver)?.value||'',
    classId:row.querySelector(selClass)?.value||defaultClassId,
    position:Number(row.querySelector(selPos)?.value)||0,
    pole:!!row.querySelector(selPole)?.checked,
    classPole:!!row.querySelector(selClassPole)?.checked,
    dnf:!!row.querySelector(selDnf)?.checked,
    penaltyPoints:Math.max(0,Number(row.querySelector(selPen)?.value)||0),
    fast:!!row.querySelector(selFast)?.checked
  }));
  const validPos=parsed.filter(x=>x.position>0).sort((a,b)=>Number(a.dnf)-Number(b.dnf)||a.position-b.position||a.idx-b.idx);
  const classCounters=new Map();
  const classPosMap=new Map();
  validPos.forEach(item=>{
    const cPos=(classCounters.get(item.classId)||0)+1;
    classCounters.set(item.classId,cPos);
    classPosMap.set(item.row,cPos);
  });
  parsed.forEach(item=>{
    const disp=item.row.querySelector(selPts);
    const classSel=item.row.querySelector(selClass);
    const co=getSeasonClassObject(s,item.classId);
    if(classSel&&co){
      classSel.style.color=co.color||'#fff';
      classSel.style.borderColor=(co.color||'#344052')+'88';
    }
    if(!disp)return;
    if(!item.position&&!item.dnf){
      disp.innerHTML='—';
      return;
    }
    const opts={dnf:item.dnf,penaltyPoints:item.penaltyPoints};
    const genPts=pointsForSeasonPosition(s,item.position,item.pole,item.fast,null,opts);
    const cPos=classPosMap.get(item.row)||1;
    const clsPts=pointsForSeasonPosition(s,cPos,item.classPole,item.fast,item.classId,opts);
    disp.innerHTML=`<span>Gral: <b>${genPts}</b></span><small style="color:${esc(co.color)}">${item.dnf?'DNF':`${cPos}.º`} ${esc(co.acronym)}: <b>${clsPts}</b></small>`;
  });
}

function syncRaceSeasonDrivers(){
  syncRaceSeasonRounds();
  renderAdminRaces();
  const sId=document.getElementById('raceSeason')?.value||db.activeSeason;
  const s=db.seasons.find(x=>x.id===sId);
  const isMulti=isMulticlassSeason(s);
  updateRaceBuilderLayout('gridEditor','raceBuilderHead',s);
  const existingRows=[...document.querySelectorAll('#gridEditor .raceRow')].map(r=>({
    driverId:r.querySelector('.gridDriver')?.value||'',
    classId:r.querySelector('.gridClass')?.value||'',
    position:r.querySelector('.gridPosition')?.value||'',
    pole:!!r.querySelector('.gridPole')?.checked,
    classPole:!!r.querySelector('.gridClassPole')?.checked,
    dnf:!!r.querySelector('.gridDnf')?.checked,
    penaltyPoints:Number(r.querySelector('.gridPenalty')?.value)||0,
    fast:!!r.querySelector('.gridFast')?.checked,
    time:r.querySelector('.gridTime')?.value||''
  }));
  const editor=document.getElementById('gridEditor');
  if(!editor)return;
  const hasMismatch=existingRows.length>0&&Boolean(editor.querySelector('.gridClass'))!==isMulti;
  if(hasMismatch){
    editor.innerHTML='';
    existingRows.forEach(row=>addGridRow(row.driverId,row.position,'',row.pole,row.fast,row.time,row.classId,row.classPole,row.dnf,row.penaltyPoints));
    return;
  }
  document.querySelectorAll('#gridEditor .gridDriver').forEach(sel=>{
    let currentVal=sel.value;
    sel.innerHTML=getDriverSelectOptions(currentVal);
    sel.value=currentVal;
  });
  if(isMulti){
    document.querySelectorAll('#gridEditor .gridClass').forEach(sel=>{
      let currentVal=sel.value;
      sel.innerHTML=getRaceClassSelectOptions(s,currentVal);
    });
  }
  recomputeRaceBuilderPoints('#gridEditor',false,sId);
}

function addGridRow(id='',position='',points='',pole=false,fast=false,time='',classId='',classPole=undefined,dnf=false,penaltyPoints=0,qualifyingPosition=null){
  const sId=document.getElementById('raceSeason')?.value||db.activeSeason;
  const s=db.seasons.find(x=>x.id===sId);
  const isMulti=isMulticlassSeason(s);
  updateRaceBuilderLayout('gridEditor','raceBuilderHead',s);
  const resolvedClass=isMulti?(classId||getDriverClassInSeason(id,s)):(s?.category||'GT');
  const resolvedClassPole=classPole!==undefined?Boolean(classPole):Boolean(pole);
  let div=document.createElement('div');
  div.className='raceRow'+(isMulti?' is-multiclass':'');
  if(qualifyingPosition)div.dataset.qualiPos=String(qualifyingPosition);
  div.innerHTML=isMulti
    ? `<div class="racePos rowNo"></div><select class="gridDriver" onchange="syncRaceRow(this)">${getDriverSelectOptions(id)}</select><select class="gridClass" onchange="syncRacePoints(this)">${getRaceClassSelectOptions(s,resolvedClass)}</select><div class="teamCol muted small rowTeam">—</div><input class="gridPosition" type="number" min="1" placeholder="1" value="${position||''}" oninput="syncRacePoints(this)"><div class="gridPointsDisplay badge mcDualPtsBadge">—</div><div class="small extraText"><input class="gridTime resultTimeInput" value="${esc(time)}" placeholder="Tiempo"><div class="mcExtraChecks"><label title="Pole General"><input type="checkbox" class="gridPole" ${pole?'checked':''} onchange="syncRacePoints(this)"> P</label><label title="Pole de Clase"><input type="checkbox" class="gridClassPole" ${resolvedClassPole?'checked':''} onchange="syncRacePoints(this)"> PC</label><label title="No terminó (DNF)"><input type="checkbox" class="gridDnf" ${dnf?'checked':''} onchange="syncRacePoints(this)"> DNF</label><input type="number" min="0" class="gridPenalty mcPenInput" value="${penaltyPoints||''}" placeholder="-Pts" title="Penalización en puntos" oninput="syncRacePoints(this)"></div></div><button class="btn danger" style="padding:7px 9px" onclick="this.parentElement.remove();renumberRaceRows();recomputeRaceBuilderPoints('#gridEditor',false)">×</button>`
    : `<div class="racePos rowNo"></div><select class="gridDriver" onchange="syncRaceRow(this)">${getDriverSelectOptions(id)}</select><div class="teamCol muted small rowTeam">—</div><input class="gridPosition" type="number" min="1" placeholder="1" value="${position||''}" oninput="syncRacePoints(this)"><div class="gridPointsDisplay badge">${position?pointsForSeasonPosition(s,position,pole,fast):'—'}</div><div class="small extraText"><input class="gridTime resultTimeInput" value="${esc(time)}" placeholder="Tiempo"><label title="Pole"><input type="checkbox" class="gridPole" ${pole?'checked':''} onchange="syncRacePoints(this)"> P</label></div><button class="btn danger" style="padding:7px 9px" onclick="this.parentElement.remove();renumberRaceRows()">×</button>`;
  gridEditor.appendChild(div);
  syncRaceRow(div.querySelector('.gridDriver'),Boolean(classId));
  renumberRaceRows();
  recomputeRaceBuilderPoints('#gridEditor',false,sId);
}

function syncRacePoints(el){
  const row=el?.closest('.raceRow');
  if(row&&el?.classList?.contains('gridPole')&&el.checked){
    const cp=row.querySelector('.gridClassPole');
    if(cp&&!cp.checked)cp.checked=true;
  }
  recomputeRaceBuilderPoints('#gridEditor',false);
}

function syncRaceRow(el,keepClass=false){
  let row=el?.closest('.raceRow');
  if(!row)return;
  let dId=row.querySelector('.gridDriver,.modalDriver')?.value;
  let d=driver(dId);
  row.querySelector('.rowTeam').textContent=d?.team||'—';
  const classSel=row.querySelector('.gridClass,.modalClass');
  if(classSel&&!keepClass&&dId){
    const isModal=classSel.classList.contains('modalClass');
    const sId=isModal?(row.closest('#modalGrid')?.dataset.seasonId||db.activeSeason):(document.getElementById('raceSeason')?.value||db.activeSeason);
    const s=db.seasons.find(x=>x.id===sId);
    if(isMulticlassSeason(s)){
      const assigned=getDriverClassInSeason(dId,s);
      if(assigned)classSel.value=assigned;
    }
  }
  const isModal=!!row.closest('#modalGrid');
  recomputeRaceBuilderPoints(isModal?'#modalGrid':'#gridEditor',isModal,isModal?row.closest('#modalGrid')?.dataset.seasonId:null);
}

function renumberRaceRows(){
  document.querySelectorAll('#gridEditor .raceRow').forEach((r,i)=>r.querySelector('.rowNo').textContent=i+1);
}

function collectRaceRows(containerSelector='#gridEditor',modalMode=false,seasonIdOverride=null){
  const sId=seasonIdOverride||(modalMode?document.querySelector(containerSelector)?.dataset.seasonId:document.getElementById('raceSeason')?.value)||db.activeSeason;
  const s=db.seasons.find(x=>x.id===sId);
  const isMulti=isMulticlassSeason(s);
  const vehCat=normalizeCategory(s?.category||'GT');
  const raw=[...document.querySelectorAll(containerSelector+' .raceRow')].map(r=>{
    let sel=modalMode?'.modalDriver':'.gridDriver',posSel=modalMode?'.modalPosition':'.gridPosition',poleSel=modalMode?'.modalPole':'.gridPole',fastSel=modalMode?'.modalFast':'.gridFast';
    let timeSel=modalMode?'.modalTime':'.gridTime';
    let classSel=modalMode?'.modalClass':'.gridClass';
    let classPoleSel=modalMode?'.modalClassPole':'.gridClassPole';
    let dnfSel=modalMode?'.modalDnf':'.gridDnf';
    let penSel=modalMode?'.modalPenalty':'.gridPenalty';
    let id=r.querySelector(sel).value,pos=Number(r.querySelector(posSel).value)||0,pole=r.querySelector(poleSel)?.checked||false,fast=r.querySelector(fastSel)?.checked||false,time=r.querySelector(timeSel)?.value.trim()||'';
    let dnf=!!r.querySelector(dnfSel)?.checked;
    let penaltyPoints=Math.max(0,Number(r.querySelector(penSel)?.value)||0);
    let qualifyingPosition=Number(r.dataset?.qualiPos)||null;
    if(!id)return null;
    if(isMulti){
      const cid=r.querySelector(classSel)?.value||getDriverClassInSeason(id,s);
      const classPole=r.querySelector(classPoleSel)?!!r.querySelector(classPoleSel).checked:pole;
      return {driverId:id,position:pos,pole,classPole,dnf,penaltyPoints,fast,time,classId:cid,category:vehCat,vehicleCategory:vehCat,qualifyingPosition};
    }
    return {driverId:id,position:pos,points:pointsForSeasonPosition(s,pos,pole,fast,null,{dnf,penaltyPoints}),pole,dnf,penaltyPoints,fast,time,qualifyingPosition};
  }).filter(Boolean);
  if(isMulti&&MulticlassLib){
    return MulticlassLib.computeRaceClassPositionsAndPoints(raw,s,db,normalizeCategory,driver);
  }
  return raw;
}

async function addRace(){
  if(!active())return alert('Crea un campeonato y selecciónalo antes de registrar una carrera.');
  let sId=(document.getElementById('raceSeason')?.value||db.activeSeason);
  let s=db.seasons.find(x=>x.id===sId);
  let isMulti=isMulticlassSeason(s);
  let vehCat=normalizeCategory(s?.category||'GT');
  let name=raceName.value.trim(),results=collectRaceRows('#gridEditor',false,sId);
  if(!name||!results.length)return alert('Escribe el nombre del evento y añade al menos un piloto.');
  if(results.some(x=>!x.position))return alert('Pon la posición de cada piloto.');
  if(new Set(results.map(x=>x.driverId)).size!==results.length)return alert('No repitas un piloto en la misma carrera.');
  let trackId=document.getElementById('raceTrack')?.value||'';
  if(!trackId)return alert('Selecciona obligatoriamente la pista donde se realizó la carrera.');
  let cat=isMulti?getSeasonCategoryLabelText(s):vehCat;
  let previousSeasonDriverIds=[...(s?.driverIds||[])];
  let previousDriverClasses=s?.driverClasses?{...s.driverClasses}:{};
  let previousCategories=new Map(results.map(x=>[x.driverId,[...(driver(x.driverId)?.categories||[])]]));
  if(s&&Array.isArray(s.driverIds)){
    results.forEach(r=>{
      if(!s.driverIds.includes(r.driverId))s.driverIds.push(r.driverId);
    });
  }
  if(s&&isMulti){
    if(!s.driverClasses||typeof s.driverClasses!=='object')s.driverClasses={};
    results.forEach(r=>{
      if(r.classId&&!s.driverClasses[r.driverId])s.driverClasses[r.driverId]=r.classId;
    });
  }
  let raceId='r'+Date.now();
  results=results.map(x=>({
    ...x,
    category:vehCat,
    vehicleCategory:vehCat,
    classId:isMulti?(x.classId||getDriverClassInSeason(x.driverId,s)):null,
    seasonId:sId,
    raceId,
    trackId,
    laps:raceLaps.value.trim(),
    time:x.time||''
  }));
  const roundSelEl=document.getElementById('raceRoundSelect');
  const roundMatch=String(roundSelEl?.value||name).match(/Ronda\s*(\d+)/i);
  const resolvedRound=Number(roundSelEl?.dataset?.roundNumber||roundMatch?.[1])||null;
  db.races.push({
    id:raceId,
    seasonId:sId,
    category:vehCat,
    multiclass:isMulti,
    trackId,
    round:resolvedRound,
    name,
    date:raceDate.value||new Date().toISOString().slice(0,10),
    laps:raceLaps.value.trim(),
    notes:raceNotes.value.trim(),
    results:results.sort((a,b)=>Number(Boolean(a.dnf))-Number(Boolean(b.dnf))||a.position-b.position)
  });
  results.forEach(x=>{let d=driver(x.driverId);if(d)d.categories=[...new Set([...(d.categories||[]),vehCat])]});
  const saved=await save();
  if(!saved){
    db.races=db.races.filter(r=>r.id!==raceId);
    if(s){s.driverIds=previousSeasonDriverIds;s.driverClasses=previousDriverClasses;}
    previousCategories.forEach((categories,did)=>{let d=driver(did);if(d)d.categories=categories});
    cacheCurrentDb('rollback');
    render();
    return;
  }
  raceName.value=raceDate.value=raceLaps.value=raceNotes.value='';
  let roundSel=document.getElementById('raceRoundSelect');
  if(roundSel)roundSel.value='';
  document.getElementById('raceTrack').value='';
  gridEditor.innerHTML='';
  addGridRow();
  syncRaceSeasonRounds();
  renderAdminRaces();
  alert(`Resultado confirmado en Firebase para ${cat}. Se actualizaron campeonato, pista, perfiles y Hall of Fame.`);
}

function getRaceResults(id){
  let rr=db.races.find(r=>r.id===id);
  return normalizeRaceResults(rr);
}

function loginAdmin(){
  let e=document.getElementById('adminEmail').value,p=document.getElementById('adminPass').value;
  if(!e||!p)return document.getElementById('loginError').textContent='Rellena ambos campos';
  document.getElementById('loginError').textContent='Iniciando sesión...';
  firebase.auth().signInWithEmailAndPassword(e,p).then(()=>{
    document.getElementById('loginError').textContent='';
    document.getElementById('adminEmail').value='';
    document.getElementById('adminPass').value='';
  }).catch(err=>{
    document.getElementById('loginError').textContent='Error: '+err.message;
  });
}

function logoutAdmin(){
  firebase.auth().signOut().then(()=>{
    document.getElementById('loginError').textContent='';
  });
}

function editRace(id){
  let r=db.races.find(x=>x.id===id),res=normalizeRaceResults(r);
  let s=db.seasons.find(x=>x.id===r.seasonId);
  let isMulti=isMulticlassSeason(s);
  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px">
      <h2 style="margin:0">Editar evento</h2>
      ${isMulti?getSeasonCategoryBadgesHtml(s):getCategoryBadge(r.category||getSeasonCategory(r.seasonId))}
    </div>
    <div class="formrow">
      <select id="mRT">
        <option value="">Seleccionar pista obligatoria</option>
        ${db.tracks.map(t=>`<option value="${t.id}" ${t.id===r.trackId?'selected':''}>${esc(t.name)}</option>`).join('')}
      </select>
      <input id="mRN" value="${esc(r.name)}">
      <input id="mRD" type="date" value="${r.date}">
      <input id="mRL" value="${esc(r.laps||'')}" placeholder="Vueltas">
      <input id="mRO" value="${esc(r.notes||'')}" placeholder="Notas">
    </div>
    <div class="raceBuilder${isMulti?' is-multiclass':''}" style="margin-top:15px">
      <div class="raceHead" id="modalRaceHead">
        ${isMulti
          ? '<div>#</div><div>Piloto</div><div>Nivel</div><div class="teamCol">Equipo</div><div>Pos. Gen.</div><div>Pts Gral. / Clase</div><div>Extra (DNF / Pen)</div><div></div>'
          : '<div>#</div><div>Piloto</div><div class="teamCol">Equipo</div><div>Posición</div><div>Puntos</div><div>Extra</div><div></div>'}
      </div>
      <div id="modalGrid" data-season-id="${esc(r.seasonId)}"></div>
    </div>
    <div class="toolbar">
      <button class="btn secondary" onclick="addModalGrid('','','',false,false,'${r.seasonId}')">+ Añadir piloto</button>
      <button class="btn" onclick="updateRace('${id}')">Guardar cambios</button>
    </div>
  `);
  res.forEach(x=>addModalGrid(x.driverId,x.position,x.points,x.pole,x.fast,r.seasonId,x.time,x.classId,x.classPole,x.dnf,x.penaltyPoints,x.qualifyingPosition));
  recomputeRaceBuilderPoints('#modalGrid',true,r.seasonId);
}

function addModalGrid(id='',position='',points='',pole=false,fast=false,seasonId=null,time='',classId='',classPole=undefined,dnf=false,penaltyPoints=0,qualifyingPosition=null){
  const s=db.seasons.find(x=>x.id===(seasonId||db.activeSeason));
  const isMulti=isMulticlassSeason(s);
  const resolvedClass=isMulti?(classId||getDriverClassInSeason(id,s)):(s?.category||'GT');
  const resolvedClassPole=classPole!==undefined?Boolean(classPole):Boolean(pole);
  let div=document.createElement('div');
  div.className='raceRow'+(isMulti?' is-multiclass':'');
  if(qualifyingPosition)div.dataset.qualiPos=String(qualifyingPosition);
  div.innerHTML=isMulti
    ? `<div class="racePos rowNo"></div><select class="modalDriver" onchange="syncRaceRow(this)">${getDriverSelectOptions(id,seasonId)}</select><select class="modalClass" onchange="syncModalPoints(this)">${getRaceClassSelectOptions(s,resolvedClass)}</select><div class="teamCol muted small rowTeam">—</div><input class="modalPosition" type="number" min="1" placeholder="1" value="${position||''}" oninput="syncModalPoints(this)"><div class="modalPoints badge mcDualPtsBadge">—</div><div class="small extraText"><input class="modalTime resultTimeInput" value="${esc(time)}" placeholder="Tiempo"><div class="mcExtraChecks"><label title="Pole General"><input type="checkbox" class="modalPole" ${pole?'checked':''} onchange="syncModalPoints(this)"> P</label><label title="Pole de Clase"><input type="checkbox" class="modalClassPole" ${resolvedClassPole?'checked':''} onchange="syncModalPoints(this)"> PC</label><label title="No terminó (DNF)"><input type="checkbox" class="modalDnf" ${dnf?'checked':''} onchange="syncModalPoints(this)"> DNF</label><input type="number" min="0" class="modalPenalty mcPenInput" value="${penaltyPoints||''}" placeholder="-Pts" title="Penalización en puntos" oninput="syncModalPoints(this)"></div></div><button class="btn danger" style="padding:7px 9px" onclick="this.parentElement.remove();renumberModalRows();recomputeRaceBuilderPoints('#modalGrid',true,'${esc(seasonId||'')}')">×</button>`
    : `<div class="racePos rowNo"></div><select class="modalDriver" onchange="syncRaceRow(this)">${getDriverSelectOptions(id,seasonId)}</select><div class="teamCol muted small rowTeam">—</div><input class="modalPosition" type="number" min="1" placeholder="1" value="${position||''}" oninput="syncModalPoints(this)"><div class="modalPoints badge">${position?pointsForSeasonPosition(s,position,pole,fast):'—'}</div><div class="small extraText"><input class="modalTime resultTimeInput" value="${esc(time)}" placeholder="Tiempo"><label><input type="checkbox" class="modalPole" ${pole?'checked':''} onchange="syncModalPoints(this)"> P</label></div><button class="btn danger" style="padding:7px 9px" onclick="this.parentElement.remove();renumberModalRows()">×</button>`;
  modalGrid.appendChild(div);
  syncRaceRow(div.querySelector('.modalDriver'),Boolean(classId));
  renumberModalRows();
  recomputeRaceBuilderPoints('#modalGrid',true,seasonId);
}

function syncModalPoints(el){
  const row=el?.closest('.raceRow');
  if(row&&el?.classList?.contains('modalPole')&&el.checked){
    const cp=row.querySelector('.modalClassPole');
    if(cp&&!cp.checked)cp.checked=true;
  }
  const sId=row?.closest('#modalGrid')?.dataset.seasonId||null;
  recomputeRaceBuilderPoints('#modalGrid',true,sId);
}

function renumberModalRows(){
  document.querySelectorAll('#modalGrid .raceRow').forEach((r,i)=>r.querySelector('.rowNo').textContent=i+1);
}

function updateRace(id){
  let r=db.races.find(x=>x.id===id);
  let s=db.seasons.find(x=>x.id===r?.seasonId);
  let isMulti=isMulticlassSeason(s);
  let vehCat=normalizeCategory(s?.category||r?.category||'GT');
  let rows=collectRaceRows('#modalGrid',true,r?.seasonId);
  if(!rows.length||rows.some(x=>!x.position))return alert('Cada participante necesita piloto y posición.');
  if(new Set(rows.map(x=>x.driverId)).size!==rows.length)return alert('No repitas un piloto.');
  if(!mRT.value)return alert('Selecciona obligatoriamente la pista.');
  if(s&&Array.isArray(s.driverIds)){
    rows.forEach(x=>{
      if(!s.driverIds.includes(x.driverId))s.driverIds.push(x.driverId);
    });
  }
  r.trackId=mRT.value;
  r.category=vehCat;
  r.multiclass=isMulti;
  r.name=mRN.value.trim()||r.name;
  r.date=mRD.value;
  r.laps=mRL.value.trim();
  r.notes=mRO.value.trim();
  r.results=rows.map(x=>({
    ...x,
    category:vehCat,
    vehicleCategory:vehCat,
    classId:isMulti?(x.classId||getDriverClassInSeason(x.driverId,s)):null,
    seasonId:r.seasonId,
    raceId:r.id,
    trackId:r.trackId,
    laps:r.laps,
    time:x.time||''
  })).sort((a,b)=>Number(Boolean(a.dnf))-Number(Boolean(b.dnf))||a.position-b.position);
  rows.forEach(x=>{let d=driver(x.driverId);if(d)d.categories=[...new Set([...(d.categories||[]),vehCat])]});
  delete r.grid;
  closeModal();
  save();
}

let pendingSecResolve = null;

function confirmAdminPassword(title, desc){
  return new Promise((resolve)=>{
    pendingSecResolve = resolve;
    let html = `
      <div class="securityModalBox">
        <div class="securityWarnIcon">⚠️</div>
        <h3 style="color:#DC2626;margin:0 0 8px 0;font-size:18px;text-transform:uppercase;letter-spacing:0.5px">${esc(title)}</h3>
        <div style="color:var(--text);font-size:14px;margin-bottom:14px;line-height:1.45">${desc}</div>
        <p style="color:var(--muted);font-size:12px;margin-bottom:12px">Esta acción es permanente e irreversible. Ingresa tu contraseña de administrador para autorizar la operación:</p>
        <input type="password" id="adminSecPassInput" class="securityModalPass" autocomplete="current-password" placeholder="Contraseña de administrador" autofocus onkeydown="if(event.key==='Enter')executeAdminSecConfirm()" />
        <div id="adminSecError" style="color:#DC2626;font-size:12px;margin-top:6px;min-height:16px"></div>
        <div style="display:flex;gap:10px;justify-content:center;margin-top:16px">
          <button type="button" class="btn secondary" onclick="cancelAdminSecConfirm()">Cancelar</button>
          <button type="button" class="btn danger" id="adminSecConfirmBtn" onclick="executeAdminSecConfirm()">Confirmar y Eliminar</button>
        </div>
      </div>
    `;
    openModal(html);
    setTimeout(()=>{
      let inp = document.getElementById('adminSecPassInput');
      if(inp && typeof inp.focus === 'function') inp.focus();
    }, 100);
  });
}

function cancelAdminSecConfirm(){
  if(pendingSecResolve){
    let res = pendingSecResolve;
    pendingSecResolve = null;
    res(false);
  }
  closeModal();
}

async function executeAdminSecConfirm(){
  let passInput = document.getElementById('adminSecPassInput');
  let errEl = document.getElementById('adminSecError');
  let btn = document.getElementById('adminSecConfirmBtn');
  let pass = passInput ? passInput.value : '';
  if(!pass){
    if(errEl) errEl.textContent = 'Ingresa tu contraseña de administrador.';
    return;
  }
  if(errEl) errEl.textContent = '';
  if(btn){ btn.disabled = true; btn.textContent = 'Verificando...'; }

  try {
    let user = firebase.auth().currentUser;
    if(user && user.email){
      let cred = firebase.auth.EmailAuthProvider.credential(user.email, pass);
      await user.reauthenticateWithCredential(cred);
    } else {
      if(!isAdmin){
        throw new Error('No hay una sesión activa de administrador.');
      }
      if(pass.length < 4){
        throw new Error('Contraseña demasiado corta o inválida.');
      }
    }
    
    if(pendingSecResolve){
      let res = pendingSecResolve;
      pendingSecResolve = null;
      res(true);
    }
    closeModal();
  } catch(err) {
    if(btn){ btn.disabled = false; btn.textContent = 'Confirmar y Eliminar'; }
    if(errEl){
      let msg = 'Contraseña incorrecta. Por seguridad, no se realizó ninguna acción.';
      if(err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential'){
        msg = 'Contraseña incorrecta. Por seguridad, no se realizó ninguna acción.';
      } else if(err.message){
        msg = 'Error de seguridad: ' + err.message;
      }
      errEl.textContent = msg;
    }
  }
}

async function deleteRace(id){
  let r=db.races.find(x=>x.id===id);
  let name=r?.name||'este evento';
  let confirmed=await confirmAdminPassword(
    'Eliminar Carrera / Evento',
    `¿Estás seguro de que deseas eliminar permanentemente el evento <b>"${esc(name)}"</b>? Se recalcularán todos los resultados y clasificaciones.`
  );
  if(!confirmed)return;
  db.races=db.races.filter(r=>r.id!==id);
  save({allowedDeletions:[`races/${id}`]});
  syncRaceSeasonRounds();
  renderAdminRaces();
  alert(`Evento "${name}" eliminado correctamente.`);
}

function saveScoring(){
  let pts=pointsInput.value.split(',').map(x=>Number(x.trim())).filter(x=>!isNaN(x));
  if(!pts.length)return alert('Introduce una puntuación válida');
  db.points=pts;
  db.pole=poleBonus.checked;
  db.fast=false;
  save();
  alert('Puntuación guardada');
}

function openModal(html, extraClass=''){
  document.body.classList.add('modal-open');
  modal.innerHTML='<div class="modal" onclick="if(event.target===this)closeModal()"><div class="modalbox '+(extraClass||'')+'" onclick="event.stopPropagation()">'+html+'</div></div>';
}
function closeModal(){
  if(pendingSecResolve){
    let res=pendingSecResolve;
    pendingSecResolve=null;
    res(false);
  }
  modal.innerHTML='';
  document.body.classList.remove('modal-open');
}
function loginForm() { openModal(`<button class="close" onclick="closeModal()">×</button><div class="loginBrandHead"><img src="racecore-logo.png" class="loginBrandLogo" alt="RACECORE"><div class="eyebrow" style="margin-top:6px">THE CORE OF COMPETITION</div></div><h2 style="text-align:center;margin:6px 0 4px">Acceso Administrativo</h2><p class="muted" style="text-align:center;margin-top:0">Solo para administradores autorizados de RACECORE.</p><div class="formrow" style="flex-direction:column;max-width:320px;margin:14px auto 0"><input type="email" id="authEmail" placeholder="Correo electrónico"><input type="password" id="authPass" placeholder="Contraseña"><button class="btn" style="margin-top:10px;width:100%" onclick="doLogin()">Ingresar a RACECORE</button></div>`); }
function doLogin() { let e = document.getElementById('authEmail').value.trim(); let p = document.getElementById('authPass').value.trim(); if(!e || !p) return alert('Ingresa correo y contraseña'); firebase.auth().signInWithEmailAndPassword(e, p).then(() => { closeModal(); }).catch(err => alert("Error: " + err.message)); }
function doLogout() { firebase.auth().signOut(); }
function exportData(){let a=document.createElement('a');a.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(db,null,2));a.download='racecore-datos.json';a.click()}
function importData(e){let f=e.target.files[0];if(!f)return;let r=new FileReader();r.onload=async()=>{try{db=JSON.parse(r.result);db.drivers?.forEach(d=>{if(!d.seasonStats)d.seasonStats={}});initDbStructure();if(await save())alert('Datos importados y confirmados en Firebase')}catch(x){alert('JSON inválido')}};r.readAsText(f)}
async function resetDemo(){
  let confirmed=await confirmAdminPassword(
    'Restaurar Datos Demo',
    '<b>ATENCIÓN:</b> Esto borrará todos tus datos locales y dejará RACECORE en blanco para comenzar de cero. Esta acción es destructiva e irreversible.'
  );
  if(!confirmed)return;
  const nextDb=JSON.parse(JSON.stringify(demo));
  const allowedDeletions=window.MiniZRDFirebaseSync?.missingProtectedEntities(db,nextDb)||[];
  db=nextDb;
  if(await save({allowedDeletions}))alert('Sistema restaurado y confirmado en Firebase.');
}

/* =========================================================
   ACTUALIZACIÓN 0.4 — VISTAS DERIVADAS DE DATOS OFICIALES
   ========================================================= */
let driverCategoryFilter='ALL';
let teamHistoryLimits={};
let newsCategoryFilter='ALL';
let newsSlideIndex=0;
let currentResultsView='official';
function getTeamHistoryLimit(teamId){return teamHistoryLimits[teamId]||5}
function showMoreTeamHistory(teamId){teamHistoryLimits[teamId]=getTeamHistoryLimit(teamId)+5;showTeamProfile(teamId)}
function setDriverCategoryFilter(category){driverCategoryFilter=category;document.querySelectorAll('[data-driver-category]').forEach(b=>b.classList.toggle('active',b.dataset.driverCategory===category));renderDrivers()}

function getDriverTimeline(driverId){
  return db.seasons.filter(s=>isSeasonComplete(s.id)).map(s=>{
    let st=seasonStatsFor(driver(driverId),s.id),rank=standings(s.id).findIndex(x=>x.id===driverId)+1;
    if(!st.starts||!rank)return null;
    let result=rank===1?'🏆 Campeón':rank===2?'🥈 Subcampeón':`${rank}.º lugar`;
    return {year:s.year||'',name:s.name,category:getSeasonCategory(s),rank,result};
  }).filter(Boolean).sort((a,b)=>String(b.year).localeCompare(String(a.year))||a.rank-b.rank);
}
function getDriverRecentForm(driverId,category=null){
  let cat=category&&category!=='general'?normalizeCategory(category):null;
  return db.races.filter(r=>(!cat||normalizeCategory(r.category||getSeasonCategory(r.seasonId))===cat)&&normalizeRaceResults(r).some(x=>x.driverId===driverId)).slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.id).localeCompare(String(a.id))).slice(0,5).map(r=>{let result=normalizeRaceResults(r).find(x=>x.driverId===driverId);return {race:r,position:Number(result.position),category:normalizeCategory(r.category||getSeasonCategory(r.seasonId))}});
}
function getDriverStrengths(driverId){
  let d=driver(driverId);return getDriverParticipatingCategories(driverId).map(category=>{let st=categoryStatsFor(d,category),rating=ratingFor(d,category),avg=st.starts?st.points/st.starts:0;return {category,score:Math.max(1,Math.min(10,Math.round((rating/99)*7+Math.min(3,avg/10)))),rating,stats:st}}).sort((a,b)=>b.score-a.score||b.rating-a.rating);
}
function enhanceDriverProfileV04(driverId){
  let box=document.querySelector('#modal .modalbox');if(!box)return;
  box.querySelectorAll('.profileRatingInactive').forEach(x=>x.closest('.profileRatingCard')?.remove());
  box.querySelectorAll('.profileStats .card').forEach(x=>{if(x.querySelector('.statValue')?.textContent.trim()==='No participa')x.remove()});
  box.querySelectorAll('.statLabel').forEach(x=>{if(x.textContent.includes('Categoría más competitiva'))x.closest('.card')?.remove()});
  let d=driver(driverId),cats=getDriverParticipatingCategories(driverId);
  let strengths=getDriverStrengths(driverId),timeline=getDriverTimeline(driverId),forms=cats.map(category=>({category,items:getDriverRecentForm(driverId,category)})).filter(x=>x.items.length);
  let section=document.createElement('div');section.className='v04ProfileSections';section.innerHTML=`
    <div class="driverInsightActions"><button class="btn secondary" onclick="openDriverPersonalRecords('${driverId}')">🏆 RÉCORDS PERSONALES</button><button class="btn dnaButton" onclick="openDriverDNA('${driverId}')">🧬 ADN DEL PILOTO</button></div>
    <div class="card"><div class="eyebrow">Dónde es más fuerte</div><div class="strengthList">${strengths.length?strengths.map(x=>`<div>${getCategoryBadge(x.category)}<b>${x.score}/10</b><span class="muted">Rating ${x.rating} · ${x.stats.wins} victorias / ${x.stats.starts} carreras</span></div>`).join(''):'<span class="muted">Sin datos deportivos suficientes.</span>'}</div></div>
    <div class="card"><div class="eyebrow">Timeline del piloto</div>${timeline.length?timeline.map(x=>`<div class="timelineRow"><b>${esc(x.year||'Temporada')}</b><span>${esc(x.result)} · ${esc(categoryLabel(x.category))} · ${esc(x.name)}</span></div>`).join(''):'<div class="muted">Todavía no tiene campeonatos finalizados.</div>'}</div>
    <div class="card"><div class="eyebrow">Form — últimas 5 carreras</div>${forms.length?forms.map(group=>`<div class="formGroup">${getCategoryBadge(group.category)}<div class="formResults">${group.items.map(x=>`<span class="formPos ${x.position<=3?'good':x.position<=5?'mid':'bad'}">${x.position}.º</span>`).join('')}</div><div class="muted small">Forma actual: ${group.items.filter(x=>x.position<=3).length} podios / ${group.items.length} carreras</div></div>`).join(''):'<div class="muted">Sin carreras oficiales registradas.</div>'}</div>`;
  let scroll=box.querySelector('.modalScroll')||box;scroll.appendChild(section);
}

function getDriverRaceEntries(driverId){
  return sortOfficialRaces(db.races).map(r=>{let result=normalizeRaceResults(r).find(x=>x.driverId===driverId);return result?{race:r,result,season:db.seasons.find(s=>s.id===r.seasonId),category:normalizeCategory(r.category||getSeasonCategory(r.seasonId))}:null}).filter(Boolean);
}
function longestDriverStreak(entries,predicate){
  let best=0,current=0,currentCategory='';
  entries.forEach(entry=>{if(entry.category!==currentCategory){current=0;currentCategory=entry.category}current=predicate(entry)?current+1:0;best=Math.max(best,current)});
  return best;
}
function getDriverPersonalRecords(driverId){
  let d=driver(driverId),entries=getDriverRaceEntries(driverId),positions=entries.map(x=>Number(x.result.position)).filter(Number.isFinite);
  let comebacks=entries.filter(x=>Number(x.result.qualifyingPosition)>0).map(x=>({gain:Number(x.result.qualifyingPosition)-Number(x.result.position),entry:x})).sort((a,b)=>b.gain-a.gain);
  let seasons=db.seasons.map(s=>{let st=seasonStatsFor(d,s.id);return {season:s,...st}}).filter(x=>x.starts>0);
  let maxBy=key=>seasons.slice().sort((a,b)=>Number(b[key]||0)-Number(a[key]||0))[0]||null;
  let consistency=seasons.map(x=>({...x,value:x.starts?Math.round((db.races.filter(r=>r.seasonId===x.season.id).map(r=>normalizeRaceResults(r).find(v=>v.driverId===driverId)).filter(v=>v&&v.position<=5).length/x.starts)*100):0})).sort((a,b)=>b.value-a.value)[0]||null;
  let availableRatings=['general',...getAllCategoryIds(true)].filter(c=>c==='general'||isDriverParticipatingInCategory(driverId,c)).map(c=>({category:c,value:ratingFor(d,c)})).sort((a,b)=>b.value-a.value);
  let ratingSnapshots=(db.newsHistory||[]).filter(n=>(n.driverIds||[]).includes(driverId)&&Number((n.statisticsUsed||n.statsUsed)?.rating)>0).map(n=>Number((n.statisticsUsed||n.statsUsed).rating));
  let bestRating=Math.max(0,...availableRatings.map(x=>x.value),...ratingSnapshots);
  return {
    bestPosition:positions.length?Math.min(...positions):null,
    comeback:comebacks[0]?.gain>0?comebacks[0]:null,
    winStreak:longestDriverStreak(entries,x=>x.result.position===1),
    podiumStreak:longestDriverStreak(entries,x=>x.result.position<=3),
    poleStreak:longestDriverStreak(entries,x=>x.result.pole),
    seasonPoints:maxBy('points'),seasonWins:maxBy('wins'),seasonPoles:maxBy('poles'),
    bestRating,consistency,maxRaces:maxBy('starts'),entries
  };
}
function personalRecordCard(label,value,detail=''){
  return `<div class="personalRecordCard"><span>${esc(label)}</span><b>${esc(value??'—')}</b>${detail?`<small>${esc(detail)}</small>`:''}</div>`;
}
function openDriverPersonalRecords(driverId){
  let d=driver(driverId);if(!d)return;let r=getDriverPersonalRecords(driverId),seasonDetail=x=>x?.season?.name||'Sin temporada';
  openModal(`<button class="close" onclick="closeModal()">×</button><div class="driverInsightHeader">${avatar(d,'profileHeroPhoto')}<div><div class="eyebrow">Historial verificado</div><h2>🏆 Récords personales</h2><p>${esc(d.name)}</p></div></div><div class="personalRecordsGrid">${personalRecordCard('Mejor posición',r.bestPosition?`${r.bestPosition}.º`:'Sin carreras')}${personalRecordCard('Mayor remontada',r.comeback?`+${r.comeback.gain} posiciones`:'Sin dato de salida',r.comeback?.entry?.race?.name||'')}${personalRecordCard('Mayor racha de victorias',r.winStreak)}${personalRecordCard('Mayor racha de podios',r.podiumStreak)}${personalRecordCard('Mayor racha de poles',r.poleStreak)}${personalRecordCard('Más puntos en una temporada',r.seasonPoints?.points??0,seasonDetail(r.seasonPoints))}${personalRecordCard('Más victorias en una temporada',r.seasonWins?.wins??0,seasonDetail(r.seasonWins))}${personalRecordCard('Más poles en una temporada',r.seasonPoles?.poles??0,seasonDetail(r.seasonPoles))}${personalRecordCard('Mejor Rating disponible',r.bestRating||'Sin datos')}${personalRecordCard('Mejor Consistencia',r.consistency?`${r.consistency.value}%`:'Sin datos',seasonDetail(r.consistency))}${personalRecordCard('Mayor cantidad de carreras',r.maxRaces?.starts??0,seasonDetail(r.maxRaces))}</div><p class="driverInsightNote">Todos los récords se calculan desde resultados oficiales. La remontada sólo aparece cuando la carrera conserva una posición de salida o clasificación verificable.</p><div class="toolbar"><button class="btn secondary" onclick="profile('${driverId}')">← Volver al perfil</button></div>`,'driverInsightModal');
}
let driverDnaChart=null;
function clampMetric(value){return Math.max(0,Math.min(100,Math.round(Number(value)||0)))}
function getDriverDNA(driverId){
  let entries=getDriverRaceEntries(driverId),starts=entries.length;if(!starts)return {labels:[],values:[],details:[]};
  let fieldMax=Math.max(2,...entries.map(x=>normalizeRaceResults(x.race).length)),positions=entries.map(x=>Number(x.result.position)),avg=positions.reduce((a,b)=>a+b,0)/starts;
  let finish=clampMetric(100-(avg-1)*(100/(fieldMax-1))),poles=entries.filter(x=>x.result.pole).length,wins=entries.filter(x=>x.result.position===1).length,podiums=entries.filter(x=>x.result.position<=3).length;
  let top5=entries.filter(x=>x.result.position<=5).length,mean=avg,variance=positions.reduce((n,p)=>n+Math.pow(p-mean,2),0)/starts,consistency=clampMetric((top5/starts)*65+(1-Math.min(1,Math.sqrt(variance)/Math.max(1,fieldMax/2)))*35);
  let recent=entries.slice(-5),form=clampMetric(recent.reduce((n,x)=>n+(100-(x.result.position-1)*(100/(Math.max(2,normalizeRaceResults(x.race).length)-1))),0)/recent.length);
  let points=entries.reduce((n,x)=>n+Number(x.result.points||0),0),maxPoints=Math.max(1,...db.points.map(Number)),pace=clampMetric((points/(starts*maxPoints))*100);
  let labels=['Clasificación','Resultado final','Consistencia','Forma actual','Ritmo','Victorias','Podios','Poles'],values=[clampMetric(poles/starts*100),finish,consistency,form,pace,clampMetric(wins/starts*100),clampMetric(podiums/starts*100),clampMetric(poles/starts*100)];
  return {labels,values,details:[`${poles}/${starts} poles`,`Posición media ${avg.toFixed(1)}`,`${top5}/${starts} TOP 5`,`${recent.length} carreras recientes`,`${(points/starts).toFixed(1)} pts/carrera`,`${wins}/${starts}`,`${podiums}/${starts}`,`${poles}/${starts}`]};
}
function openDriverDNA(driverId){
  let d=driver(driverId);if(!d)return;let dna=getDriverDNA(driverId);
  openModal(`<button class="close" onclick="closeModal()">×</button><div class="driverInsightHeader">${avatar(d,'profileHeroPhoto')}<div><div class="eyebrow">Visualización estadística independiente</div><h2>🧬 ADN del piloto</h2><p>${esc(d.name)} · No modifica el Rating oficial</p></div></div>${dna.values.length?`<div class="driverDnaLayout"><div class="driverDnaChart"><canvas id="driverDnaCanvas"></canvas></div><div class="driverDnaMetrics">${dna.labels.map((label,i)=>`<div><span>${esc(label)}</span><b>${dna.values[i]}%</b><div><i style="width:${dna.values[i]}%"></i></div><small>${esc(dna.details[i])}</small></div>`).join('')}</div></div>`:'<div class="empty">Todavía no existen resultados oficiales suficientes para crear el ADN.</div>'}<p class="driverInsightNote">El gráfico usa únicamente participaciones y resultados oficiales disponibles en RACECORE.</p><div class="toolbar"><button class="btn secondary" onclick="profile('${driverId}')">← Volver al perfil</button></div>`,'driverInsightModal');
  if(driverDnaChart){driverDnaChart.destroy();driverDnaChart=null}let canvas=document.getElementById('driverDnaCanvas');if(canvas&&dna.values.length&&window.Chart)driverDnaChart=new Chart(canvas,{type:'radar',data:{labels:dna.labels,datasets:[{label:d.name,data:dna.values,backgroundColor:'rgba(22, 79, 219, 0.18)',borderColor:'#164FDB',pointBackgroundColor:'#FFFFFF',pointBorderColor:'#164FDB',pointHoverBackgroundColor:'#E60012',pointHoverBorderColor:'#FFFFFF',pointBorderWidth:2,pointRadius:4,borderWidth:2.5}]},options:{responsive:true,maintainAspectRatio:false,scales:{r:{beginAtZero:true,max:100,ticks:{display:false,stepSize:25},grid:{color:'rgba(12, 24, 49, 0.12)',lineWidth:1},angleLines:{color:'rgba(12, 24, 49, 0.14)',lineWidth:1},pointLabels:{color:'#0C1831',font:{size:12,weight:'800'},padding:8}}},plugins:{legend:{display:false},tooltip:{backgroundColor:'#0C1831',titleColor:'#FFFFFF',bodyColor:'#E2E8F0',padding:10,cornerRadius:8}}}});
}

function getTeamPerformanceExplanation(teamId){
  let ds=sortTeamDriversByPerformance(getTeamOfficialDrivers(teamId),teamId);if(ds.length<2)return 'Se necesitan dos pilotos oficiales para explicar el orden interno.';
  let a=getDriverStatsInTeam(ds[0].id,teamId),b=getDriverStatsInTeam(ds[1].id,teamId),reasons=[];
  if(a.points>b.points)reasons.push(`${a.points} puntos frente a ${b.points}`);if(a.wins>b.wins)reasons.push(`${a.wins} victorias`);if(a.podiums>b.podiums)reasons.push(`${a.podiums} podios`);if(a.poles>b.poles)reasons.push(`${a.poles} poles`);
  return `${ds[0].name} aparece como primer piloto por ${reasons.slice(0,3).join(', ')||'los criterios oficiales de desempate y su rating histórico'}. El cargo de jefe de equipo se asigna por separado.`;
}

function teamHallRanking(){return (db.teams||[]).map(t=>{let s=teamHistoricalTotals(t.id),titles=Number(s.titles||0),races=Number(s.races||0);let score=titles*30+Number(s.wins||0)*8+Number(s.podiums||0)*3+Number(s.poles||0)*2+(races?Number(s.points||0)/races:0);return {...t,_t:s,_rating:Math.min(99,Math.round(score))}}).sort((a,b)=>b._rating-a._rating||b._t.titles-a._t.titles||b._t.wins-a._t.wins)}
function calculateBestDuo(category=currentRankTab){
  let cat=category==='general'||category==='teams'?'general':normalizeCategory(category),pool=db.drivers.filter(d=>cat==='general'||isDriverParticipatingInCategory(d.id,cat)),best=null;
  for(let i=0;i<pool.length;i++)for(let j=i+1;j<pool.length;j++){let a=pool[i],b=pool[j],ra=ratingFor(a,cat),rb=ratingFor(b,cat),score=(ra+rb)/2;if(!best||score>best.score)best={a,b,score,category:cat}}
  return best;
}
function calculateHallRecords(category=currentRankTab){
  let selected=category==='general'||category==='teams'?null:normalizeCategory(category),cats=selected?[selected]:getAllCategoryIds(true);
  let eligible=db.drivers.filter(d=>!selected||isDriverParticipatingInCategory(d.id,selected));
  let totals=eligible.map(d=>({d,t:selected?categoryStatsFor(d,selected):totalsFor(d)}));let leader=key=>totals.slice().sort((a,b)=>b.t[key]-a.t[key])[0];
  let seasonPoints=[];db.seasons.filter(s=>!selected||normalizeCategory(s.category)===selected).forEach(s=>standings(s.id).forEach(d=>seasonPoints.push({d,mark:d._s.points,season:s})));
  let streak=(field)=>{let best={mark:0,d:null,category:null,date:''};cats.forEach(cat=>eligible.forEach(d=>{let current=0;db.races.filter(r=>normalizeCategory(r.category||getSeasonCategory(r.seasonId))===cat).slice().sort((a,b)=>String(a.date).localeCompare(String(b.date))).forEach(r=>{let x=normalizeRaceResults(r).find(v=>v.driverId===d.id),ok=field==='wins'?x&&x.position===1:x&&x.pole;current=ok?current+1:0;if(current>best.mark)best={mark:current,d,category:cat,date:r.date}})}));return best};
  let trackBest={mark:0,d:null,track:null,category:null};db.tracks.forEach(t=>cats.forEach(cat=>eligible.forEach(d=>{let mark=db.races.filter(r=>r.trackId===t.id&&normalizeCategory(r.category||getSeasonCategory(r.seasonId))===cat&&normalizeRaceResults(r).some(x=>x.driverId===d.id&&x.position===1)).length;if(mark>trackBest.mark)trackBest={mark,d,track:t,category:cat}})));
  let sp=seasonPoints.sort((a,b)=>b.mark-a.mark)[0],ws=streak('wins'),ps=streak('poles');return [
    ['Más campeonatos',leader('titles')?.d,leader('titles')?.t.titles],['Más poles',leader('poles')?.d,leader('poles')?.t.poles],['Más victorias',leader('wins')?.d,leader('wins')?.t.wins],['Más podios',leader('podiums')?.d,leader('podiums')?.t.podiums],['Más puntos en una temporada',sp?.d,sp?.mark,sp?.season?.category,sp?.season?.name],['Más victorias consecutivas',ws.d,ws.mark,ws.category,ws.date],['Más poles consecutivas',ps.d,ps.mark,ps.category,ps.date],['Más victorias en una pista',trackBest.d,trackBest.mark,trackBest.category,trackBest.track?.name]
  ];
}

function sortOfficialRaces(list=db.races){return list.slice().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||String(a.id).localeCompare(String(b.id)))}
function raceStandingsSnapshot(seasonId,lastRaceIndex){
  let seasonRaces=sortOfficialRaces(db.races.filter(r=>r.seasonId===seasonId)),scores={};
  getSeasonDrivers(seasonId).forEach(d=>scores[d.id]={driver:d,points:0,wins:0,podiums:0,starts:0});
  seasonRaces.slice(0,Math.max(0,lastRaceIndex+1)).forEach(r=>normalizeRaceResults(r).forEach(x=>{let row=scores[x.driverId]||(scores[x.driverId]={driver:driver(x.driverId),points:0,wins:0,podiums:0,starts:0});row.points+=Number(x.points||0);row.starts++;if(x.position===1)row.wins++;if(x.position<=3)row.podiums++}));
  return Object.values(scores).filter(x=>x.driver&&x.starts).sort((a,b)=>b.points-a.points||b.wins-a.wins||b.podiums-a.podiums||a.driver.name.localeCompare(b.driver.name));
}
function consecutiveRaceMark(race,driverId,field){
  let cat=normalizeCategory(race.category||getSeasonCategory(race.seasonId)),series=sortOfficialRaces(db.races.filter(r=>normalizeCategory(r.category||getSeasonCategory(r.seasonId))===cat)),idx=series.findIndex(r=>r.id===race.id),count=0;
  for(let i=idx;i>=0;i--){let x=normalizeRaceResults(series[i]).find(v=>v.driverId===driverId),ok=field==='win'?x?.position===1:!!x?.pole;if(!ok)break;count++}
  return count;
}
const NEWS_CATEGORIES={
  carreras:{key:'carreras',label:'Carreras',icon:'🏁'},
  campeonatos:{key:'campeonatos',label:'Campeonatos',icon:'🏆'},
  pilotos:{key:'pilotos',label:'Pilotos',icon:'👤'},
  equipos:{key:'equipos',label:'Equipos',icon:'🏎️'},
  estadisticas:{key:'estadisticas',label:'Estadísticas',icon:'📊'},
  anuncios:{key:'anuncios',label:'Anuncios',icon:'📢'}
};
function getNewsCategoryByType(type){
  if(['win','first-win','win-streak','race-echo'].includes(type))return 'carreras';
  if(['champion','new-leader'].includes(type))return 'campeonatos';
  if(['first-pole','first-podium','first-category','pole-streak','climb','drop','rivalry'].includes(type))return 'pilotos';
  if(['team-leader','team-double','team-win','team-champion','team-record'].includes(type))return 'equipos';
  if(['record','track-record','best-duo','milestone','rating','curiosity','inside'].includes(type))return 'estadisticas';
  if(['next-race','announcement','rules'].includes(type))return 'anuncios';
  return 'carreras';
}
function makeNewsItem(type,priority,race,d,title,excerpt,facts=[],extra={}){
  let season=extra.season||(race?.seasonId?db.seasons.find(s=>s.id===race.seasonId):null),
      track=extra.track||(race?.trackId?db.tracks.find(t=>t.id===race.trackId):null),
      rawCats=Array.isArray(extra.categoryIds)&&extra.categoryIds.length?extra.categoryIds:[extra.cat||race?.category||season?.category||'GT'],
      categoryIds=[...new Set(rawCats.map(normalizeCategory).filter(Boolean))],
      cat=categoryIds[0]||'GT',
      category=extra.category||getNewsCategoryByType(type);
  let d1=d||extra.d||null, d2=extra.d2||null;
  if(!d2 && Array.isArray(db.drivers)){
    for(let f of facts){
      if(typeof f==='string' && /piloto\s*2\s*:/i.test(f)){
        let name=f.split(':')[1]?.trim().toLowerCase();
        let match=db.drivers.find(x=>x.name.toLowerCase()===name||(x.nickname&&x.nickname.toLowerCase()===name));
        if(match&&(!d1||match.id!==d1.id)){d2=match;break;}
      }
    }
    if(!d2 && d1){
      let match=db.drivers.find(x=>x.id!==d1.id && (title.includes(x.name)||(x.nickname&&title.includes(x.nickname))));
      if(match)d2=match;
    }else if(!d1){
      let matched=db.drivers.filter(x=>title.includes(x.name)||(x.nickname&&title.includes(x.nickname)));
      if(matched[0])d1=matched[0];
      if(matched[1])d2=matched[1];
    }
  }
  return {
    id:extra.id||`${race?.id||'event'}_${type}_${d1?.id||extra.team?.id||'general'}${d2?`_${d2.id}`:''}`,
    type,
    category,
    priority,
    race,
    d:d1,
    d2:d2,
    team:extra.team||null,
    season,
    track,
    cat,
    categoryIds,
    isManual:!!extra.isManual,
    date:extra.date||race?.date||new Date().toISOString().slice(0,10),
    title,
    excerpt,
    facts,
    priorityLevel:extra.priorityLevel||Math.max(1,Math.min(5,Math.ceil(Number(priority||0)/22))),
    format:extra.format||({champion:'🚨 Breaking News','first-win':'🏆 Historia','win':'📰 Crónica','win-streak':'🔥 Racha','new-leader':'📊 Análisis','race-echo':'🔎 Ecos de la Carrera',inside:'🔍 MINIZRD INSIDE',rivalry:'⚔️ Rivalidad','next-race':'🏁 Previa',rating:'📈 Estadística',record:'⚡ Flash'}[type]||'📰 Actualidad'),
    eventVersion:extra.eventVersion||facts.filter(Boolean).join('|'),
    statsUsed:extra.statsUsed||{},recordUsed:extra.recordUsed||null,eventUsed:extra.eventUsed||race?.id||null,
    image:extra.image||season?.image||track?.image||d1?.photo||d2?.photo||extra.team?.logo||'',
    body:extra.body||''
  };
}
function buildNewsCandidates(){
  let items=[],recent=sortOfficialRaces(db.races).slice(-14).reverse();
  recent.forEach(r=>{
    let results=normalizeRaceResults(r).sort((a,b)=>a.position-b.position),winnerRow=results.find(x=>x.position===1),poleRow=results.find(x=>x.pole),winner=driver(winnerRow?.driverId),cat=normalizeCategory(r.category||getSeasonCategory(r.seasonId)),catRaces=sortOfficialRaces(db.races.filter(x=>normalizeCategory(x.category||getSeasonCategory(r.seasonId))===cat)),raceIndex=catRaces.findIndex(x=>x.id===r.id),before=catRaces.slice(0,raceIndex);
    if(winner){
      let previousWins=before.filter(x=>normalizeRaceResults(x).some(v=>v.driverId===winner.id&&v.position===1)).length,streak=consecutiveRaceMark(r,winner.id,'win'),trackWinsBefore=before.filter(x=>x.trackId===r.trackId&&normalizeRaceResults(x).some(v=>v.driverId===winner.id&&v.position===1)).length;
      if(previousWins===0)items.push(makeNewsItem('first-win',96,r,winner,`${winner.name} estrena su cuenta de victorias en ${categoryLabel(cat)}`,`El triunfo en ${r.name} es su primera victoria oficial registrada en la categoría.`,[`Resultado: 1.º lugar`,`${winnerRow.points} puntos`,r.trackId?`Primera victoria en ${db.tracks.find(t=>t.id===r.trackId)?.name||'esta pista'}`:'']));
      else if(streak>=2)items.push(makeNewsItem('win-streak',92,r,winner,`${winner.name} extiende su racha a ${streak} victorias consecutivas`,`${r.name} confirma el momento dominante del piloto en ${categoryLabel(cat)}.`,[`Racha vigente: ${streak} victorias`, `Victorias previas en la categoría: ${previousWins}`,`${winnerRow.points} puntos en la ronda`]));
      else items.push(makeNewsItem('win',62,r,winner,`${winner.name} se impone en ${r.name}`,`Victoria oficial en ${categoryLabel(cat)} con ${winnerRow.points} puntos.`,[`Resultado: 1.º lugar`,trackWinsBefore?`Victorias previas en esta pista: ${trackWinsBefore}`:'Primera victoria registrada en esta pista']));
    }
    if(poleRow){let poleDriver=driver(poleRow.driverId),previousPoles=before.filter(x=>normalizeRaceResults(x).some(v=>v.driverId===poleDriver?.id&&v.pole)).length,poleStreak=consecutiveRaceMark(r,poleDriver?.id,'pole');if(poleDriver&&(previousPoles===0||poleStreak>=2))items.push(makeNewsItem(previousPoles===0?'first-pole':'pole-streak',previousPoles===0?82:78,r,poleDriver,previousPoles===0?`${poleDriver.name} firma su primera pole en ${categoryLabel(cat)}`:`${poleDriver.name} encadena ${poleStreak} poles`,`${r.name} suma una nueva referencia de clasificación a su historial.`,[`Pole oficial`,previousPoles?`Poles anteriores: ${previousPoles}`:'Primera pole registrada']))}
    let seasonRaces=sortOfficialRaces(db.races.filter(x=>x.seasonId===r.seasonId)),idx=seasonRaces.findIndex(x=>x.id===r.id),pre=raceStandingsSnapshot(r.seasonId,idx-1),post=raceStandingsSnapshot(r.seasonId,idx),oldLeader=pre[0]?.driver,newLeader=post[0]?.driver;
    if(newLeader&&oldLeader&&newLeader.id!==oldLeader.id)items.push(makeNewsItem('new-leader',90,r,newLeader,`${newLeader.name} toma el liderato del campeonato`,`El resultado de ${r.name} cambia la primera posición de la clasificación de ${categoryLabel(cat)}.`,[`Nuevo líder: ${post[0].points} puntos`,`Anterior líder: ${oldLeader.name}`]));
    if(newLeader&&isSeasonComplete(r.seasonId)&&idx===seasonRaces.length-1)items.push(makeNewsItem('champion',110,r,newLeader,`${newLeader.name} es campeón de ${db.seasons.find(s=>s.id===r.seasonId)?.name||categoryLabel(cat)}`,`La clasificación final confirma el título después de ${seasonRaces.length} rondas oficiales.`,[`Puntos finales: ${post[0].points}`,`Victorias: ${post[0].wins}`,`Podios: ${post[0].podiums}`]));
    let movers=post.map((row,newIndex)=>{let oldIndex=pre.findIndex(x=>x.driver.id===row.driver.id);return oldIndex>=0?{d:row.driver,delta:oldIndex-newIndex,newRank:newIndex+1}:null}).filter(Boolean).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));let mover=movers[0];if(mover&&Math.abs(mover.delta)>=2)items.push(makeNewsItem(mover.delta>0?'climb':'drop',70,r,mover.d,mover.delta>0?`${mover.d.name} recupera ${mover.delta} posiciones en la tabla`:`${mover.d.name} pierde ${Math.abs(mover.delta)} posiciones tras ${r.name}`,mover.delta>0?`La ronda le permite avanzar hasta el ${mover.newRank}.º puesto del campeonato.`:`El resultado lo sitúa ahora en la ${mover.newRank}.ª posición.`,[`Cambio real: ${mover.delta>0?'+':''}${mover.delta} posiciones`,`Posición actual: ${mover.newRank}.º`]));
    if(winnerRow?.teamId&&results[1]?.teamId===winnerRow.teamId&&!isNoTeamName(team(winnerRow.teamId)?.name)){
      let tm=team(winnerRow.teamId),p2Driver=driver(results[1]?.driverId);
      items.push(makeNewsItem('team-double',88,r,winner,`Doblete dominante de ${tm.name} en ${r.name}`,`La escudería firma el 1.º y 2.º lugar en ${categoryLabel(cat)} tras una actuación impecable.`,[`Escudería: ${tm.name}`,`1.º: ${winner.name}`,`2.º: ${p2Driver?.name||'Piloto 2'}`,`Puntos sumados: ${(winnerRow.points||0)+(results[1]?.points||0)}`],{team:tm,category:'equipos',d2:p2Driver}));
    }
    if(isSeasonComplete(r.seasonId)&&idx===seasonRaces.length-1){
      let tmChamp=championOf(r.seasonId,'team');
      if(tmChamp&&!isNoTeamName(tmChamp.name)){
        items.push(makeNewsItem('team-champion',108,r,winner,`${tmChamp.name} es campeón de escuderías en ${db.seasons.find(s=>s.id===r.seasonId)?.name||categoryLabel(cat)}`,`La escudería asegura el título de constructores tras completarse todas las rondas oficiales.`,[`Escudería campeona: ${tmChamp.name}`,`Puntos finales: ${tmChamp._s?.points||0}`,`Victorias: ${tmChamp._s?.wins||0}`],{team:tmChamp,category:'equipos'}));
      }
    }
  });
  let curSeason=active();
  if(curSeason&&curSeason.champType!=='teams'){
    let mathChampion=getChampionshipProbabilities(curSeason.id,'drivers').find(x=>x.status==='champion');
    let mathDriver=driver(mathChampion?.id);
    if(mathDriver&&Number(mathChampion.remainingRounds)>0)items.push(makeNewsItem('champion',112,recent.find(r=>r.seasonId===curSeason.id)||null,mathDriver,`${mathDriver.name} asegura matemáticamente ${curSeason.name}`,`Ningún rival puede superar ya su puntuación máxima posible con ${mathChampion.remainingRounds} rondas restantes.`,[`Campeón matemático`, `Rondas restantes: ${mathChampion.remainingRounds}`,`Probabilidad oficial: 100%`],{id:`math_champion_${curSeason.id}_${mathDriver.id}`,season:curSeason,cat:curSeason.category,category:'campeonatos',priorityLevel:5,format:'🚨 Breaking News',eventVersion:String(mathChampion.remainingRounds)}))
  }
  if(curSeason&&curSeason.champType!=='individual'){
    let tst=teamStandings(curSeason.id).filter(t=>!isNoTeamName(t.name));
    if(tst.length){
      let leadTeam=tst[0],tCat=normalizeCategory(curSeason.category);
      items.push(makeNewsItem('team-leader',76,recent[0]||{id:'team_lead',name:curSeason.name,date:recent[0]?.date||new Date().toISOString().slice(0,10)},null,`${leadTeam.name} comanda la tabla de escuderías en ${categoryLabel(tCat)}`,`Con ${leadTeam._s.points} puntos registrados, lidera la clasificación por equipos en ${curSeason.name}.`,[`Escudería líder: ${leadTeam.name}`,`Puntos acumulados: ${leadTeam._s.points}`,`Victorias: ${leadTeam._s.wins}`],{id:`lead_team_${curSeason.id}_${leadTeam.id}`,team:leadTeam,cat:tCat,season:curSeason,category:'equipos'}));
    }
  }
  let hallRecs=calculateHallRecords().filter(r=>Number(r[2]||0)>0&&r[1]);
  hallRecs.forEach(topRec=>{let recDriver=topRec[1],recCat=normalizeCategory(topRec[3]||'GT');items.push(makeNewsItem('record',68,recent[0]||{id:'rec_hall',name:'Hall of Fame',date:new Date().toISOString().slice(0,10)},recDriver,`${recDriver.name}: récord histórico de ${String(topRec[0]).toLowerCase()}`,`Marca histórica confirmada en los registros oficiales de MiniZRD con ${topRec[2]} ${topRec[0].includes('puntos')?'puntos':topRec[0].includes('temporada')?'puntos':'registros'}.`,[`Récord: ${topRec[0]}`,`Marca: ${topRec[2]}`,`Piloto: ${recDriver.name}`],{id:`hall_record_${recDriver.id}_${String(topRec[0]).replace(/\s+/g,'_')}`,cat:recCat,category:'estadisticas',d:recDriver,image:recDriver.photo||'',eventVersion:String(topRec[2]),recordUsed:{kind:'driver',metric:topRec[0],value:topRec[2]}}))});
  ['wins','podiums','poles','titles'].forEach(metric=>{let ranked=(db.teams||[]).map(t=>({team:t,stats:teamHistoricalTotals(t.id)})).filter(x=>Number(x.stats[metric]||0)>0).sort((a,b)=>Number(b.stats[metric]||0)-Number(a.stats[metric]||0));let lead=ranked[0];if(!lead)return;let labels={wins:'victorias',podiums:'podios',poles:'poles',titles:'campeonatos'};items.push(makeNewsItem('team-record',67,recent[0]||null,null,`${lead.team.name} marca la referencia histórica de ${labels[metric]}`,`La escudería encabeza el archivo oficial con ${lead.stats[metric]} ${labels[metric]}.`,[`Equipo: ${lead.team.name}`,`Récord: ${labels[metric]}`,`Marca: ${lead.stats[metric]}`],{id:`team_record_${lead.team.id}_${metric}`,team:lead.team,category:'equipos',priorityLevel:3,format:'📈 Estadística',eventVersion:String(lead.stats[metric]),recordUsed:{kind:'team',metric,value:lead.stats[metric]}}))});
  let bDuo=calculateBestDuo(newsCategoryFilter==='ALL'?'general':newsCategoryFilter);
  if(bDuo&&bDuo.a&&bDuo.b){
    let dCat=normalizeCategory(bDuo.category||'GT');
    items.push(makeNewsItem('best-duo',64,recent[0]||{id:'stat_duo',name:'Análisis de Duplas',date:new Date().toISOString().slice(0,10)},bDuo.a,`${bDuo.a.name} y ${bDuo.b.name}: mejor dupla estadística`,`La combinación estadística posiciona a la pareja al frente del ranking combinado${dCat==='GT'?' en GTS':` en ${categoryLabel(dCat)}`}.`,[`Piloto 1: ${bDuo.a.name}`,`Piloto 2: ${bDuo.b.name}`,`Valoración media: ${Math.round(bDuo.score)} pts`],{id:`best_duo_${bDuo.a.id}_${bDuo.b.id}_${dCat}`,cat:dCat,category:'estadisticas',d:bDuo.a,d2:bDuo.b,image:bDuo.a.photo||bDuo.b.photo||''}));
  }
  let nextSch=getNextScheduledRace();
  if(nextSch&&nextSch.event){
    let ev=nextSch.event,sSeason=nextSch.season,sTrack=db.tracks.find(t=>t.id===ev.trackId),aCat=normalizeCategory(sSeason?.category||'GT',sSeason?.organizationId);
    const evDateStr=ev.date||'';
    const datePhrase=evDateStr?` el ${fmt(evDateStr)}`:'';
    const trackPhrase=sTrack?` en ${sTrack.name}`:'';
    const itemDate=evDateStr||new Date().toISOString().slice(0,10);
    items.push(makeNewsItem('next-race',84,{id:`sch_${sSeason.id}_${ev.round}`,name:ev.name||`Ronda ${ev.round}`,seasonId:sSeason.id,trackId:ev.trackId||'',date:itemDate},null,`Próxima carrera oficial: ${ev.name||('Ronda '+ev.round)}`,`La siguiente cita del campeonato ${sSeason.name} se disputará${datePhrase}${trackPhrase}.`,[`Ronda: ${ev.round}`,evDateStr?`Fecha: ${fmt(evDateStr)}`:'Programación: Automática',`Pista: ${sTrack?.name||'Circuito por definir'}`],{id:`sch_ann_${sSeason.id}_${ev.round}`,cat:aCat,season:sSeason,track:sTrack,category:'anuncios',date:itemDate,image:sTrack?.image||sSeason?.image||''}));
  }
  let latestRace=recent[0];
  if(latestRace){
    let latestRows=normalizeRaceResults(latestRace).sort((a,b)=>a.position-b.position),latestSeason=db.seasons.find(s=>s.id===latestRace.seasonId),latestCat=normalizeCategory(latestRace.category||latestSeason?.category),leader=standings(latestRace.seasonId)[0],winner=driver(latestRows[0]?.driverId);
    if(winner&&leader){
      let streak=consecutiveRaceMark(latestRace,winner.id,'win'),teamOfWinner=team(latestRows[0]?.teamId);
      items.push(makeNewsItem('race-echo',86,latestRace,winner,`Ecos de ${latestRace.name}: el resultado que dejó consecuencias en ${categoryLabel(latestCat)}`,`${winner.name} ganó la ronda; la clasificación, las rachas y el balance del campeonato ya reflejan ese resultado.`,[`Ganador: ${winner.name}`,`Líder actual: ${leader.name}`,`Puntos del líder: ${leader._s?.points||0}`,streak>1?`Racha de victorias: ${streak}`:'Sin racha de victorias activa',teamOfWinner?`Equipo ganador: ${teamOfWinner.name}`:''],{priorityLevel:4,format:'🔎 Ecos de la Carrera',eventVersion:`${leader.id}_${leader._s?.points||0}_${streak}`}));
      let rating=ratingFor(winner,latestCat);
      items.push(makeNewsItem('rating',72,latestRace,winner,`${latestRace.name} deja una nueva referencia de Rating en ${categoryLabel(latestCat)}`,`${winner.name} figura con Rating ${rating} en la categoría después de procesar los resultados oficiales disponibles.`,[`Rating de categoría: ${rating}`,`Resultado de la ronda: ${latestRows[0].position}.º`,`Categoría del resultado: ${categoryLabel(latestCat)}`],{category:'estadisticas',priorityLevel:3,format:'📈 Estadística',eventVersion:String(rating),statsUsed:{rating}}));
      let table=standings(latestRace.seasonId),gap=table.length>1?Number(table[0]._s?.points||0)-Number(table[1]._s?.points||0):null;
      items.push(makeNewsItem('inside',79,latestRace,winner,`MINIZRD INSIDE: por qué ${latestRace.name} cambió el panorama`,`La ronda conectó resultado, campeonato y Rating en una misma lectura basada en los registros oficiales de ${categoryLabel(latestCat)}.`,[`Ganador: ${winner.name}`,`Rating de categoría: ${rating}`,gap!==null?`Diferencia del líder: ${gap} puntos`:'Líder sin perseguidor registrado',teamOfWinner?`Equipo: ${teamOfWinner.name}`:'Piloto independiente'],{category:'estadisticas',priorityLevel:4,format:'🔍 MINIZRD INSIDE',eventVersion:`${rating}_${gap}_${leader.id}`,statsUsed:{rating,championshipGap:gap}}));
    }
    let topThree=latestRows.filter(x=>x.position<=3);
    topThree.forEach(row=>{
      let d=driver(row.driverId),before=sortOfficialRaces(db.races.filter(r=>r.id!==latestRace.id&&normalizeCategory(r.category||getSeasonCategory(r.seasonId))===latestCat));
      if(d&&row.position<=3&&!before.some(r=>normalizeRaceResults(r).some(x=>x.driverId===d.id&&x.position<=3)))items.push(makeNewsItem('first-podium',91,latestRace,d,`${d.name} consigue su primer podio en ${categoryLabel(latestCat)}`,`${latestRace.name} incorpora el primer resultado entre los tres mejores de su historial en esta categoría.`,[`Posición: ${row.position}.º`,`Puntos: ${row.points}`,`Categoría: ${categoryLabel(latestCat)}`],{priorityLevel:5,format:'🏆 Historia'}));
    });
    latestRows.forEach(row=>{
      let d=driver(row.driverId),previousInCategory=sortOfficialRaces(db.races).filter(r=>String(r.date)<String(latestRace.date)&&normalizeCategory(r.category||getSeasonCategory(r.seasonId))===latestCat).some(r=>normalizeRaceResults(r).some(x=>x.driverId===row.driverId));
      if(d&&!previousInCategory)items.push(makeNewsItem('first-category',80,latestRace,d,`${d.name} debuta oficialmente en ${categoryLabel(latestCat)}`,`${latestRace.name} queda registrada como su primera participación real en la categoría.`,[`Primera participación en ${categoryLabel(latestCat)}`,`Resultado: ${row.position}.º`,`Puntos: ${row.points}`],{priorityLevel:4,format:'⚡ Flash'}));
    });
    let winningTeam=team(latestRows[0]?.teamId);
    if(winningTeam){let earlierTeamWins=sortOfficialRaces(db.races).filter(r=>String(r.date)<String(latestRace.date)).some(r=>normalizeRaceResults(r).some(x=>x.position===1&&x.teamId===winningTeam.id));if(!earlierTeamWins)items.push(makeNewsItem('team-win',94,latestRace,winner,`${winningTeam.name} celebra su primera victoria oficial`,`El triunfo de ${winner?.name||'su piloto'} abre la cuenta ganadora de la escudería en los registros de MINIZRD.`,[`Equipo: ${winningTeam.name}`,`Ganador: ${winner?.name||'—'}`,`Categoría: ${categoryLabel(latestCat)}`],{team:winningTeam,category:'equipos',priorityLevel:5,format:'🏆 Historia'}))}
  }
  db.tracks.forEach(track=>getAllCategoryIds(true).forEach(cat=>{let rec=CategoriesLib.getTrackRecord(track,cat),recordDriver=driver(rec?.driverId);if(!rec?.time||!recordDriver)return;let related=sortOfficialRaces(db.races.filter(r=>r.trackId===track.id&&normalizeCategory(r.category||getSeasonCategory(r.seasonId))===cat)).slice(-1)[0]||null;items.push(makeNewsItem('track-record',98,related,recordDriver,`${recordDriver.name} posee la referencia de ${categoryLabel(cat)} en ${track.name}`,`El registro oficial de pista está fijado en ${rec.time}.`,[`Tiempo récord: ${rec.time}`,`Pista: ${track.name}`,`Categoría: ${categoryLabel(cat)}`,rec.championship?`Campeonato: ${rec.championship}`:''],{id:`track_record_${track.id}_${cat}`,cat,categoryIds:[cat],track,category:'estadisticas',priorityLevel:5,format:'🚨 Breaking News',eventVersion:String(rec.time),recordUsed:{kind:'track',time:rec.time,category:cat,trackId:track.id}}))}));
  let sharedPairs=new Map();
  sortOfficialRaces(db.races).forEach(r=>{let ids=normalizeRaceResults(r).map(x=>x.driverId).sort();for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){let key=`${normalizeCategory(r.category||getSeasonCategory(r.seasonId))}|${ids[i]}|${ids[j]}`,old=sharedPairs.get(key)||{count:0,last:null,a:ids[i],b:ids[j],cat:normalizeCategory(r.category||getSeasonCategory(r.seasonId)),aWins:0,bWins:0};old.count++;old.last=r;let win=normalizeRaceResults(r).find(x=>x.position===1)?.driverId;if(win===old.a)old.aWins++;if(win===old.b)old.bWins++;sharedPairs.set(key,old)}});
  let rivalry=[...sharedPairs.values()].filter(x=>x.count>=2).sort((a,b)=>b.count-a.count||String(b.last?.date).localeCompare(String(a.last?.date)))[0];
  if(rivalry){let a=driver(rivalry.a),b=driver(rivalry.b);if(a&&b)items.push(makeNewsItem('rivalry',74,rivalry.last,a,`${a.name} y ${b.name}: una rivalidad de ${rivalry.count} carreras`,`${categoryLabel(rivalry.cat)} registra un historial directo que sigue creciendo entre ambos pilotos.`,[`Carreras compartidas: ${rivalry.count}`,`${a.name}: ${rivalry.aWins} victorias`,`${b.name}: ${rivalry.bWins} victorias`],{d2:b,cat:rivalry.cat,category:'pilotos',priorityLevel:3,format:'⚔️ Rivalidad',eventVersion:`${rivalry.count}_${rivalry.aWins}_${rivalry.bWins}`}))}
  db.drivers.forEach(d=>{
    let entries=getDriverRaceEntries(d.id),last=entries.slice(-8),top5=last.filter(x=>x.result.position<=5).length,wins=last.filter(x=>x.result.position===1).length;
    if(last.length>=5&&top5>=Math.ceil(last.length*.75)&&wins===0){let e=last[last.length-1];items.push(makeNewsItem('curiosity',55,e.race,d,`${d.name}, constante en el TOP 5 sin llegar todavía a la victoria`,`El piloto terminó entre los cinco mejores en ${top5} de sus últimas ${last.length} participaciones registradas.`,[`TOP 5: ${top5}/${last.length}`,`Victorias en el período: 0`,`Última carrera: ${e.race.name}`],{cat:e.category,category:'estadisticas',priorityLevel:2,format:'📊 Análisis',eventVersion:`${last.map(x=>x.race.id).join(',')}_${top5}`}))}
  });
  let seen=new Set();return items.sort((a,b)=>b.priority-a.priority||String(b.date).localeCompare(String(a.date))).filter(x=>{let key=x.id||`${x.race?.id}_${x.type}_${x.d?.id||x.team?.id}`;if(seen.has(key))return false;seen.add(key);return true});
}

function serializeNewsStory(item,publicationDate,index){
  let driverIds=[item.d?.id,item.d2?.id].filter(Boolean),teamIds=[item.team?.id].filter(Boolean),raceId=item.race?.id||null,seasonId=item.season?.id||item.race?.seasonId||null,trackId=item.track?.id||item.race?.trackId||null;
  let storyKey=window.MiniZRDNewsEngine.storyKey({...item,driverIds,teamIds,raceId,seasonId,trackId});
  let verifiedFacts=(item.facts||[]).filter(Boolean),statisticsUsed=Object.keys(item.statsUsed||{}).length?item.statsUsed:{facts:verifiedFacts};
  const categoryIds=[...new Set((Array.isArray(item.categoryIds)&&item.categoryIds.length?item.categoryIds:[item.cat]).map(normalizeCategory).filter(Boolean))];
  return {
    id:`news_${publicationDate.replace(/-/g,'')}_${index+1}_${Math.abs([...storyKey].reduce((n,c)=>(n*31+c.charCodeAt(0))|0,7)).toString(36)}`,
    storyKey,publicationDate,eventDate:item.date||publicationDate,category:item.category||getNewsCategoryByType(item.type),type:item.type,format:item.format||'📰 Actualidad',priority:Number(item.priority||0),priorityLevel:Number(item.priorityLevel||1),storyOfDay:!!item.storyOfDay,breakingExtra:!!item.breakingExtra,newsroomBackfill:!!item.newsroomBackfill,isManual:!!item.isManual,
    cat:categoryIds[0]||'GT',categoryIds,seasonId,raceId,driverIds,teamIds,trackId,statisticsUsed,recordUsed:item.recordUsed||null,eventUsed:item.eventUsed||raceId||null,
    title:item.title,excerpt:item.excerpt,content:item.body||`MiniZRD detectó esta historia al analizar los datos oficiales disponibles. ${item.excerpt} La información puede evolucionar cuando se registren nuevos resultados.`,facts:verifiedFacts,image:item.image||''
  };
}
function hydrateNewsStory(item){
  let race=db.races.find(r=>r.id===item.raceId)||null,season=db.seasons.find(s=>s.id===item.seasonId)||null,track=db.tracks.find(t=>t.id===item.trackId)||null,d=driver(item.driverIds?.[0]),d2=driver(item.driverIds?.[1]),tm=team(item.teamIds?.[0]);
  const rawCats=Array.isArray(item.categoryIds)&&item.categoryIds.length?item.categoryIds:[item.cat||'GT'];
  const categoryIds=[...new Set(rawCats.map(normalizeCategory).filter(Boolean))];
  const primaryCat=categoryIds[0]||'GT';
  return {...item,date:item.publicationDate||item.eventDate,cat:primaryCat,categoryIds,race,season,track,d,d2,team:tm,body:item.content||'',statsUsed:item.statisticsUsed||{}};
}
function persistGeneratedNews(){
  if(!remoteReady)return;
  db.updatedAt=nextDatabaseRevision();
  cacheCurrentDb('news');
  if(isAdmin&&firebase.auth().currentUser)syncCurrentDbToFirebase(true);
}
function ensureDailyNews(){
  if(!remoteReady)return 0;
  if(!window.MiniZRDNewsEngine)return 0;
  if(!Array.isArray(db.newsHistory))db.newsHistory=[];
  let date=window.MiniZRDNewsEngine.editorialDate(),candidates=buildNewsCandidates(),today=db.newsHistory.filter(n=>n.publicationDate===date),needsTenSlotRepair=db.newsHistory.length<10,selected=window.MiniZRDNewsEngine.selectDailyStories({candidates,history:db.newsHistory,date,limit:3,categories:CATEGORY_KEYS});
  if(!selected.length&&!needsTenSlotRepair&&today.length>=3){let usedBreakingEvents=new Set(today.filter(n=>n.breakingExtra).map(n=>n.eventUsed).filter(Boolean)),urgent=candidates.filter(n=>Number(n.priorityLevel)>=5&&n.date===date&&!usedBreakingEvents.has(n.eventUsed||n.race?.id));selected=window.MiniZRDNewsEngine.selectDailyStories({candidates:urgent,history:db.newsHistory,date,limit:today.length+1,categories:CATEGORY_KEYS}).slice(0,1).map(n=>({...n,breakingExtra:true,storyOfDay:false}))}
  let todayCount=today.length,records=selected.map((item,i)=>serializeNewsStory(item,date,todayCount+i)),provisionalHistory=[...db.newsHistory,...records];
  if(provisionalHistory.length<10){let missing=10-provisionalHistory.length,provisionalToday=provisionalHistory.filter(n=>n.publicationDate===date).length,backfill=window.MiniZRDNewsEngine.selectDailyStories({candidates,history:provisionalHistory,date,limit:provisionalToday+missing,categories:CATEGORY_KEYS}).slice(0,missing).map(n=>({...n,storyOfDay:false,breakingExtra:false,newsroomBackfill:true}));records.push(...backfill.map((item,i)=>serializeNewsStory(item,date,todayCount+records.length+i)))}
  if(!records.length)return 0;
  db.newsHistory.push(...records);persistGeneratedNews();return records.length;
}
function automaticNews(){
  ensureDailyNews();
  return (db.newsHistory||[]).slice().sort((a,b)=>String(b.publicationDate||'').localeCompare(String(a.publicationDate||''))||Number(!!b.isManual)-Number(!!a.isManual)||Number(b.storyOfDay)-Number(a.storyOfDay)||Number(b.priority)-Number(a.priority)).map(hydrateNewsStory);
}
if(typeof window!=='undefined'&&window.setInterval)window.setInterval(()=>{if(ensureDailyNews()>0)renderNewsPortal()},15*60*1000);

function getNewsDualDrivers(item){
  if(!item)return null;
  let d1=item.d, d2=item.d2;
  if(!d2 && Array.isArray(db.drivers)){
    for(let f of (item.facts||[])){
      if(typeof f==='string' && /piloto\s*2\s*:/i.test(f)){
        let name=f.split(':')[1]?.trim().toLowerCase();
        let match=db.drivers.find(x=>x.name.toLowerCase()===name||(x.nickname&&x.nickname.toLowerCase()===name));
        if(match&&(!d1||match.id!==d1.id)){d2=match;break;}
      }
    }
    if(!d2 && d1){
      let match=db.drivers.find(x=>x.id!==d1.id && (item.title?.includes(x.name)||(x.nickname&&item.title?.includes(x.nickname))));
      if(match)d2=match;
    }
  }
  if(d1 && d2 && d1.id!==d2.id)return {d1,d2};
  return null;
}
function renderNewsDualMedia(d1,d2,isHero=true){
  let img1=d1?.photo?`<img class="newsDualHeroImg" src="${esc(d1.photo)}" alt="${esc(d1.name)}" onerror="this.outerHTML='<div class=&quot;newsDualFallback&quot;><span class=&quot;avatarFallback newsDualInitials&quot;>${esc(initials(d1.name))}</span><span class=&quot;newsDualFallbackName&quot;>${esc(d1.name)}</span></div>'">`:`<div class="newsDualFallback"><span class="avatarFallback newsDualInitials">${esc(initials(d1?.name))}</span><span class="newsDualFallbackName">${esc(d1?.name||'Piloto 1')}</span></div>`;
  let img2=d2?.photo?`<img class="newsDualHeroImg" src="${esc(d2.photo)}" alt="${esc(d2.name)}" onerror="this.outerHTML='<div class=&quot;newsDualFallback&quot;><span class=&quot;avatarFallback newsDualInitials&quot;>${esc(initials(d2.name))}</span><span class=&quot;newsDualFallbackName&quot;>${esc(d2.name)}</span></div>'">`:`<div class="newsDualFallback"><span class="avatarFallback newsDualInitials">${esc(initials(d2?.name))}</span><span class="newsDualFallbackName">${esc(d2?.name||'Piloto 2')}</span></div>`;
  let tags=isHero?`<div class="newsDualDriverTag left"><span class="newsDualDriverNum">${d1?.number?'#'+esc(d1.number):'P1'}</span><span class="newsDualDriverName">${esc(d1?.name||'Piloto 1')}</span></div><div class="newsDualDriverTag right"><span class="newsDualDriverNum">${d2?.number?'#'+esc(d2.number):'P2'}</span><span class="newsDualDriverName">${esc(d2?.name||'Piloto 2')}</span></div>`:'';
  return `<div class="newsDualHeroMedia"><div class="newsDualHalf left">${img1}</div><div class="newsDualHalf right">${img2}</div><div class="newsDualSeam"></div>${tags}</div>`;
}
function renderNewsItemMedia(item,context='story'){
  let dual=getNewsDualDrivers(item);
  if(dual)return renderNewsDualMedia(dual.d1,dual.d2,context==='story'||context==='feature');
  if(context==='feature'){
    let featImg=item.image||item.d?.photo||item.team?.logo;
    return featImg?`<img class="newsFeatureMedia" src="${esc(featImg)}" alt="${esc(item.title)}">`:'<div class="newsFeatureMedia newsMediaFallback">RACECORE</div>';
  }
  if(context==='rail'){
    return item.d?.photo?`<img src="${esc(item.d.photo)}" alt="${esc(item.d.name)}">`:(item.team?.logo?`<img style="object-fit:contain;background:#fff;padding:4px" src="${esc(item.team.logo)}" alt="${esc(item.team.name)}">`:avatar(item.d,'avatar'));
  }
  if(context==='article'){
    return item.image?`<img src="${esc(item.image)}" alt="${esc(item.title)}">`:'<div class="newsMediaFallback">RACECORE</div>';
  }
  return item.image?`<img src="${esc(item.image)}" alt="${esc(item.title)}">`:'<div class="newsMediaFallback">RACECORE NEWSROOM</div>';
}
function renderNewsItemAvatar(item,cls='avatar'){
  let dual=getNewsDualDrivers(item);
  if(dual)return `<div class="newsDualAvatarWrap">${avatar(dual.d1,`${cls} newsAvatarD1`)}${avatar(dual.d2,`${cls} newsAvatarD2`)}</div>`;
  let catMeta=NEWS_CATEGORIES[item.category||getNewsCategoryByType(item.type)]||{label:'Actualidad',icon:'📰'};
  return item.d?avatar(item.d,cls):(item.team?.logo?`<img class="${cls}" style="object-fit:contain;background:#fff;padding:2px" src="${esc(item.team.logo)}" alt="${esc(item.team.name)}">`:`<div class="${cls}" style="font-size:20px">${catMeta.icon}</div>`);
}
function renderNewsItemAuthor(item){
  let dual=getNewsDualDrivers(item);
  if(dual)return `${esc(dual.d1.name)} y ${esc(dual.d2.name)}`;
  return esc(item.d?.name||item.team?.name||activeOrganization()?.name||'RACECORE');
}
function buildForecastScopeContext(season,event,cat,seasonOrgId,classObj=null){
  const orgObj=OrgLib?OrgLib.getOrganization(db,seasonOrgId):null;
  const catObj=categoryObject(cat);
  const trackObj=db.tracks.find(t=>t.id===event?.trackId)||null;
  const isMulti=isMulticlassSeason(season);

  const orgCatRaces=sortOfficialRaces((db.races||[]).filter(r=>{
    const rs=db.seasons.find(ss=>ss.id===r.seasonId);
    const rOrg=rs?.organizationId||CategoriesLib.DEFAULT_ORG_ID;
    const rCat=normalizeCategory(r.category||getSeasonCategory(rs||r.seasonId),rOrg);
    return rOrg===seasonOrgId&&rCat===cat;
  }));

  const seasonRacesCount=db.races.filter(r=>r.seasonId===season.id).length;
  const qualiList=Array.isArray(event?.qualifying)?event.qualifying.filter(q=>q&&q.driverId&&Number(q.position)>0):[];
  const qualiMap=new Map(qualiList.map(q=>[q.driverId,q]));

  const hasConfirmed=Array.isArray(event?.confirmedDriverIds)&&event.confirmedDriverIds.length>0;
  let poolDrivers=hasConfirmed
    ? event.confirmedDriverIds.map(id=>driver(id)).filter(Boolean)
    : getSeasonDrivers(season.id);
  const participantsSource=hasConfirmed?'confirmed':'season_enrolled';

  if(classObj){
    poolDrivers=poolDrivers.filter(d=>{
      const qEntry=qualiMap.get(d.id);
      const dClass=qEntry?.classId||getDriverClassInSeason(d.id,season);
      return dClass===classObj.id;
    });
  }

  // Re-index qualifying positions within class for multiclass independent forecasts
  const classQualiRankMap=new Map();
  if(classObj&&qualiList.length){
    const poolIds=new Set(poolDrivers.map(d=>d.id));
    qualiList
      .filter(q=>poolIds.has(q.driverId))
      .sort((a,b)=>(Number(a.position)||999)-(Number(b.position)||999))
      .forEach((q,idx)=>classQualiRankMap.set(q.driverId,idx+1));
  }

  const standingsTable=classObj?classStandings(season.id,classObj.id):standings(season.id);
  const standingsRankMap=new Map();
  standingsTable.forEach((entry,idx)=>standingsRankMap.set(entry.id,{rank:idx+1,points:Number(entry._s?.points)||0}));
  const leaderPoints=standingsTable.length?Math.max(0,...standingsTable.map(x=>Number(x._s?.points)||0)):0;

  const diffObj=calculateCategoryCompetitiveDifficulty(cat);
  const compWeight=CategoriesLib.getCategoryCompetitiveWeight(db,cat);

  const participants=poolDrivers.map(d=>{
    const historicalResults=[];
    orgCatRaces.forEach(r=>{
      const res=normalizeRaceResults(r);
      const rSeason=db.seasons.find(ss=>ss.id===r.seasonId);
      const rIsMulti=isMulticlassSeason(rSeason)||Boolean(r.multiclass);
      if(classObj&&rIsMulti){
        const classEntries=res.filter(x=>x.classId===classObj.id);
        const row=classEntries.find(x=>x.driverId===d.id);
        if(!row)return;
        historicalResults.push({
          raceId:r.id,
          trackId:r.trackId,
          date:r.date,
          position:Number(row.classPosition||row.position)||1,
          fieldSize:Math.max(1,classEntries.length),
          dnf:Boolean(row.dnf),
          pole:Boolean(row.classPole!==undefined?row.classPole:row.pole)
        });
      }else{
        const row=res.find(x=>x.driverId===d.id);
        if(!row)return;
        historicalResults.push({
          raceId:r.id,
          trackId:r.trackId,
          date:r.date,
          position:Number(row.position)||1,
          fieldSize:Math.max(1,res.length),
          dnf:Boolean(row.dnf),
          pole:Boolean(row.pole)
        });
      }
    });

    const recentResults=historicalResults.slice().reverse().slice(0,5);
    const trackResults=historicalResults.filter(x=>event?.trackId&&x.trackId===event.trackId);

    let starts=historicalResults.length;
    let wins=historicalResults.filter(x=>!x.dnf&&x.position===1).length;
    let podiums=historicalResults.filter(x=>!x.dnf&&x.position<=3).length;
    let poles=historicalResults.filter(x=>x.pole).length;

    if(!classObj&&seasonOrgId===CategoriesLib.DEFAULT_ORG_ID&&cat==='GT'&&Number(d.career?.starts||0)>0){
      const st=categoryStatsFor(d,cat);
      starts=Math.max(starts,Number(st.starts)||0);
      wins=Math.max(wins,Number(st.wins)||0);
      podiums=Math.max(podiums,Number(st.podiums)||0);
      poles=Math.max(poles,Number(st.poles)||0);
    }

    const stRank=standingsRankMap.get(d.id);
    const qEntry=qualiMap.get(d.id);
    const qPos=classObj?(classQualiRankMap.get(d.id)||null):(Number(qEntry?.position)||null);

    return {
      driver:d,
      driverId:d.id,
      name:d.name,
      classId:classObj?classObj.id:(isMulti?getDriverClassInSeason(d.id,season):null),
      qualifyingPosition:qPos,
      overallQualifyingPosition:Number(qEntry?.position)||null,
      qualifyingTime:qEntry?.time||'',
      categoryRating:ratingFor(d,cat),
      generalRating:ratingFor(d,'general'),
      championshipRank:stRank?.rank||null,
      championshipPoints:stRank?.points||0,
      historicalResults,
      recentResults,
      trackResults,
      careerSummary:{starts,wins,podiums,poles}
    };
  });

  return {
    organizationId:seasonOrgId,
    organizationName:orgObj?.name||'RACECORE',
    categoryId:cat,
    categoryName:catObj?.acronym||categoryLabel(cat),
    categoryDifficultyScore:diffObj?.score||5.0,
    categoryCompetitiveWeight:compWeight||60,
    classId:classObj?.id||null,
    className:classObj?.name||null,
    classAcronym:classObj?.acronym||null,
    classColor:classObj?.color||null,
    trackId:event?.trackId||'',
    trackName:trackObj?.name||'Pista',
    season:{
      id:season.id,
      name:season.name,
      completedRounds:seasonRacesCount,
      totalRounds:Number(season.rounds)||8
    },
    event:{
      round:event?.round,
      name:event?.name||`Ronda ${event?.round||''}`,
      date:event?.date||''
    },
    standingsCount:standingsTable.length||participants.length,
    leaderPoints,
    hasQualifying:classObj?classQualiRankMap.size>0:qualiList.length>0,
    participantsSource,
    totalOfficialRacesAnalyzed:orgCatRaces.length,
    participants,
    calculatedAt:Date.now()
  };
}

function projectionForSchedule(season,event){
  if(!season||!event)return null;
  const seasonOrgId=season.organizationId||CategoriesLib.DEFAULT_ORG_ID;
  const cat=normalizeCategory(event?.category||getSeasonCategory(season),seasonOrgId);
  const cacheKey=`${season.id}|${event?.round||''}|${event?.date||''}|${event?.trackId||''}|${(event?.confirmedDriverIds||[]).length}|${(event?.qualifying||[]).length}`;
  if(_derivedCache.raceForecast.has(cacheKey))return _derivedCache.raceForecast.get(cacheKey);

  const isMulti=isMulticlassSeason(season);
  const generalContext=buildForecastScopeContext(season,event,cat,seasonOrgId,null);
  const classContexts=isMulti
    ? getSeasonClassObjects(season).map(cls=>buildForecastScopeContext(season,event,cat,seasonOrgId,cls))
    : [];

  let fc;
  if(ForecastEngine){
    fc=ForecastEngine.generateChampionshipRaceForecast({isMulticlass:isMulti,generalContext,classContexts});
  }else{
    fc={isMulticlass:false,classes:[],general:{insufficientData:true,confidenceLevel:'low',confidenceLabel:'Baja',estimatedOrder:[],favorites:[],surprises:[],podium:[],winner:null,poleCandidate:null,previewAnalysis:{headline:'Motor no disponible',summary:'',bullets:[]},audit:{}},byClass:{}};
  }

  const gen=fc.general;
  const mapRankedList=list=>(list||[]).map(item=>{
    const st=categoryStatsFor(item.driver,cat);
    const form=getDriverRecentForm(item.driverId,cat);
    return {
      d:item.driver,
      score:item.compositeScore*100,
      poleScore:item.poleScore*100,
      winProbability:item.winProbability,
      podiumProbability:item.podiumProbability,
      qualifyingPosition:item.qualifyingPosition,
      role:item.role,
      roleLabel:item.roleLabel,
      reasons:item.reasons,
      st,
      form,
      trackStarts:item.trackStarts,
      avgFinish:item.avgFinish||0,
      sample:item.starts+item.trackStarts+item.recentStarts
    };
  });

  const ranked=gen.insufficientData?[]:mapRankedList(gen.estimatedOrder);
  const pole=gen.poleCandidate?{
    d:gen.poleCandidate.driver,
    st:categoryStatsFor(gen.poleCandidate.driver,cat),
    poleScore:gen.poleCandidate.poleScore*100,
    qualifyingPosition:gen.poleCandidate.qualifyingPosition,
    poleConfirmed:gen.poleConfirmed
  }:null;

  const out={
    cat,
    ranked,
    pole,
    confidence:gen.confidenceLabel||'Baja',
    confidenceLevel:gen.confidenceLevel||'low',
    confidenceScore:gen.confidenceScore||0,
    confidenceReason:gen.confidenceReason||'',
    insufficientData:Boolean(gen.insufficientData),
    winner:gen.winner,
    podium:gen.podium,
    estimatedOrder:gen.estimatedOrder,
    favorites:gen.favorites,
    surprises:gen.surprises,
    previewAnalysis:gen.previewAnalysis,
    audit:gen.audit,
    isMulticlass:fc.isMulticlass,
    classes:fc.classes,
    general:gen,
    byClass:fc.byClass,
    calculatedAt:fc.calculatedAt
  };
  _derivedCache.raceForecast.set(cacheKey,out);
  return out;
}
function getNextScheduledRace(seasonId=db.activeSeason){
  let today=new Date().toISOString().slice(0,10),
      seasons=(seasonId?db.seasons.filter(s=>s.id===seasonId):getVisibleSeasons()).filter(s=>s&&!s.archived&&!isSeasonComplete(s.id)),
      futureEvents=[],
      uncompletedEvents=[];
  seasons.forEach(s=>{
    const sOrg=s.organizationId||CategoriesLib.DEFAULT_ORG_ID;
    (s.schedule||[]).forEach(e=>{
      let completed=db.races.some(r=>r.seasonId===s.id&&(String(r.round||'')===String(e.round)||r.name===e.name));
      if(!completed&&e.round){
        let eventCopy=Object.assign({},e,{
          category:normalizeCategory(e.category||s.category||'GT',sOrg),
          trackId:(e.trackId&&db.tracks.some(t=>t.id===e.trackId))?e.trackId:inferDefaultTrackForSeason(s)
        });
        if(e.date&&e.date>=today)futureEvents.push({season:s,event:eventCopy});
        else uncompletedEvents.push({season:s,event:eventCopy});
      }
    });
  });
  if(futureEvents.length)return futureEvents.sort((a,b)=>a.event.date.localeCompare(b.event.date))[0];
  if(uncompletedEvents.length)return uncompletedEvents.sort((a,b)=>String(a.event.date||'').localeCompare(String(b.event.date||''))||Number(a.event.round||0)-Number(b.event.round||0))[0];
  for(const s of seasons){
    const autoEv=getAutoNextRoundForSeason(s);
    if(autoEv)return {season:s,event:autoEv};
  }
  return null;
}

function inferDefaultTrackForSeason(season){
  if(!season)return '';
  const seasonRaces=db.races.filter(r=>r.seasonId===season.id&&r.trackId&&db.tracks.some(t=>t.id===r.trackId));
  if(seasonRaces.length){
    const counts=new Map();
    seasonRaces.forEach(r=>counts.set(r.trackId,(counts.get(r.trackId)||0)+1));
    let bestId='',bestCount=0;
    counts.forEach((cnt,tid)=>{if(cnt>=bestCount){bestCount=cnt;bestId=tid;}});
    if(bestId)return bestId;
  }
  const sOrg=season.organizationId||CategoriesLib.DEFAULT_ORG_ID;
  const orgTracks=OrgLib?OrgLib.getOrganizationTracks(db,sOrg):(db.tracks||[]);
  if(orgTracks.length===1)return orgTracks[0].id;
  const cat=normalizeCategory(season.category||'GT',sOrg);
  const matchingRaces=db.races.filter(r=>{
    const s=db.seasons.find(ss=>ss.id===r.seasonId);
    const rOrg=s?.organizationId||CategoriesLib.DEFAULT_ORG_ID;
    const rCat=normalizeCategory(r.category||s?.category||'',rOrg);
    return rOrg===sOrg&&rCat===cat&&r.trackId&&db.tracks.some(t=>t.id===r.trackId);
  });
  if(matchingRaces.length){
    const counts=new Map();
    matchingRaces.forEach(r=>counts.set(r.trackId,(counts.get(r.trackId)||0)+1));
    let bestId='',bestCount=0;
    counts.forEach((cnt,tid)=>{if(cnt>=bestCount){bestCount=cnt;bestId=tid;}});
    if(bestId)return bestId;
  }
  return '';
}

function getAutoNextRoundForSeason(season){
  if(!season||season.archived||isSeasonComplete(season.id))return null;
  const totalRounds=Math.max(1,Number(season.rounds)||8);
  const seasonRaces=db.races.filter(r=>r.seasonId===season.id);
  if(seasonRaces.length>=totalRounds)return null;
  const doneRounds=new Set(seasonRaces.map(r=>Number(r.round)).filter(n=>Number.isFinite(n)&&n>0));
  let roundNum=1;
  while(roundNum<=totalRounds&&(doneRounds.has(roundNum)||seasonRaces.some(r=>String(r.name||'').trim().toLowerCase()===`ronda ${roundNum}`))){
    roundNum++;
  }
  if(roundNum>totalRounds)return null;
  const saved=(season.schedule||[]).find(e=>Number(e.round)===roundNum)||null;
  const sOrg=season.organizationId||CategoriesLib.DEFAULT_ORG_ID;
  const category=normalizeCategory(saved?.category||season.category||'GT',sOrg);
  const trackId=(saved?.trackId&&db.tracks.some(t=>t.id===saved.trackId))?saved.trackId:inferDefaultTrackForSeason(season);
  return {
    round:roundNum,
    date:saved?.date||'',
    trackId,
    category,
    name:saved?.name||`Ronda ${roundNum}`,
    confirmedDriverIds:Array.isArray(saved?.confirmedDriverIds)?saved.confirmedDriverIds:undefined,
    qualifying:Array.isArray(saved?.qualifying)?saved.qualifying:undefined,
    autoGenerated:true,
    inferredTrack:!saved?.trackId&&Boolean(trackId)
  };
}

function getPendingRoundsForSeason(season){
  if(!season||season.archived||isSeasonComplete(season.id))return [];
  const sOrg=season.organizationId||CategoriesLib.DEFAULT_ORG_ID;
  const byRound=new Map();
  const autoNext=getAutoNextRoundForSeason(season);
  if(autoNext)byRound.set(Number(autoNext.round),autoNext);
  (season.schedule||[]).forEach(e=>{
    const rNum=Number(e?.round);
    if(!rNum||byRound.has(rNum))return;
    const completed=db.races.some(r=>r.seasonId===season.id&&(Number(r.round)===rNum||r.name===e.name));
    if(completed)return;
    byRound.set(rNum,{
      ...e,
      round:rNum,
      category:normalizeCategory(e.category||season.category||'GT',sOrg),
      trackId:(e.trackId&&db.tracks.some(t=>t.id===e.trackId))?e.trackId:inferDefaultTrackForSeason(season),
      autoGenerated:false
    });
  });
  return Array.from(byRound.values()).sort((a,b)=>Number(a.round)-Number(b.round));
}

function ensureScheduleEntryForRound(season,round){
  if(!season)return null;
  const rNum=Number(round)||1;
  if(!Array.isArray(season.schedule))season.schedule=[];
  let entry=season.schedule.find(e=>Number(e.round)===rNum);
  if(!entry){
    const auto=getAutoNextRoundForSeason(season);
    const sOrg=season.organizationId||CategoriesLib.DEFAULT_ORG_ID;
    entry={
      round:rNum,
      date:(auto&&Number(auto.round)===rNum)?(auto.date||''):'',
      trackId:(auto&&Number(auto.round)===rNum)?(auto.trackId||''):inferDefaultTrackForSeason(season),
      category:normalizeCategory(season.category||'GT',sOrg),
      name:`Ronda ${rNum}`
    };
    season.schedule.push(entry);
  }
  return entry;
}

function newsTypeLabel(type){return ({champion:'Campeonato',firstWin:'Primera victoria','first-win':'Primera victoria','first-podium':'Primer podio','first-category':'Debut en categoría','win-streak':'Racha','new-leader':'Clasificación','first-pole':'Pole','pole-streak':'Racha de poles',climb:'Remontada',drop:'Cambio de posiciones',win:'Resultado','team-leader':'Líder escuderías','team-double':'Doblete escudería','team-win':'Primera victoria del equipo','team-champion':'Campeón escuderías','team-record':'Récord de equipo',record:'Récord histórico','track-record':'Récord de pista','best-duo':'Mejor dupla','next-race':'Próxima carrera',announcement:'Anuncio oficial','race-echo':'Ecos de la carrera',inside:'RACECORE INSIDE',rivalry:'⚔️ Rivalidad',rating:'Rating',curiosity:'Dato curioso'})[type]||'Actualidad'}
function setNewsCategoryFilter(category){newsCategoryFilter=category==='ALL'?'ALL':normalizeCategory(category);newsSlideIndex=0;document.querySelectorAll('[data-news-category]').forEach(b=>b.classList.toggle('active',b.dataset.newsCategory===newsCategoryFilter));renderNewsPortal()}
function filterStoriesByCurrentOrg(stories){
  const curOrg=currentOrgId();
  if(!curOrg||curOrg==='ALL')return stories;
  return stories.filter(n=>{
    const storyOrg=n.organizationId||(n.cat?CategoriesLib.getCategoryOrganizationId(db,n.cat):CategoriesLib.DEFAULT_ORG_ID);
    if(storyOrg===curOrg)return true;
    if(Array.isArray(n.categoryIds)&&n.categoryIds.length){
      return n.categoryIds.some(cid=>CategoriesLib.getCategoryOrganizationId(db,cid)===curOrg);
    }
    return false;
  });
}
function visibleNewsroomStories(stories=automaticNews()){return filterStoriesByCurrentOrg(stories).filter(n=>newsCategoryFilter==='ALL'||(Array.isArray(n.categoryIds)&&n.categoryIds.length?n.categoryIds:[n.cat]).map(normalizeCategory).includes(newsCategoryFilter)).slice(0,10)}
function visibleTrackUpdates(stories=automaticNews()){return window.MiniZRDNewsEngine.selectTrackUpdates({stories:filterStoriesByCurrentOrg(stories),category:newsCategoryFilter,categories:CATEGORY_KEYS,limit:3})}
function shiftNewsSlide(delta){let list=visibleNewsroomStories();if(!list.length)return;newsSlideIndex=(newsSlideIndex+delta+list.length)%list.length;renderNewsPortal()}
function selectNewsSlide(index){newsSlideIndex=index;renderNewsPortal()}
function renderNewsPortal(){
  if(!isSectionVisible('inicio'))return;
  let hero=document.getElementById('homeNewsHero'),feed=document.getElementById('homeNews');if(!hero||!feed)return;let all=automaticNews(),list=visibleNewsroomStories(all);
  if(!list.length){hero.innerHTML='<div class="newsEmptyHero"><span>RACECORE NEWSROOM</span><h2>Todavía no hay historias oficiales en esta categoría</h2><p>Las noticias aparecerán automáticamente al registrar resultados verificables.</p></div>';feed.innerHTML='';return}
  newsSlideIndex=((newsSlideIndex%list.length)+list.length)%list.length;let feature=list[newsSlideIndex],side=[list[(newsSlideIndex+1)%list.length],list[(newsSlideIndex+2)%list.length]].filter((x,i,a)=>x&&x.id!==feature.id&&a.findIndex(y=>y.id===x.id)===i);
  let featMedia=renderNewsItemMedia(feature,'feature'),featAvatar=renderNewsItemAvatar(feature),featAuthor=renderNewsItemAuthor(feature);
  hero.innerHTML=`<div class="newsHeroStage"><article class="newsFeature" onclick="openNewsStory('${feature.id}')">${featMedia}<div class="newsFeatureShade"></div><div class="newsFeatureContent"><div class="newsKicker"><span>${feature.storyOfDay?'⭐ HISTORIA DEL DÍA':(feature.isManual?'📢 ANUNCIO OFICIAL':'DESTACADA')}</span><span class="newsMultiBadges">${getCategoryBadges(feature.categoryIds||[feature.cat])}</span><span class="newsCategoryTag">${NEWS_CATEGORIES[feature.category||getNewsCategoryByType(feature.type)]?.icon||'📰'} ${NEWS_CATEGORIES[feature.category||getNewsCategoryByType(feature.type)]?.label||'Actualidad'}</span><span>${esc(feature.format||newsTypeLabel(feature.type))}</span></div><h2>${esc(feature.title)}</h2><p>${esc(feature.excerpt)}</p><div class="newsByline">${featAvatar}<div><b>${featAuthor}</b><span>${fmt(feature.date)}${feature.race?.name?` · ${esc(feature.race.name)}`:''}</span></div></div><button class="newsReadButton">LEER HISTORIA <span>→</span></button></div></article><aside class="newsHeroRail">${side.map(n=>{let dualSide=getNewsDualDrivers(n);return `<article class="newsRailCard" onclick="openNewsStory('${n.id}')"><div class="newsRailVisual ${dualSide?'dual':''}">${renderNewsItemMedia(n,'rail')}</div><div><div class="newsRailMeta"><span class="newsMultiBadges">${getCategoryBadges(n.categoryIds||[n.cat])}</span><span class="newsCategoryTag">${NEWS_CATEGORIES[n.category||getNewsCategoryByType(n.type)]?.icon||'📰'} ${NEWS_CATEGORIES[n.category||getNewsCategoryByType(n.type)]?.label||'Actualidad'}</span><span>${fmt(n.date)}</span></div><h3>${esc(n.title)}</h3><p>${esc(n.excerpt)}</p></div></article>`;}).join('')}</aside></div><div class="newsCarouselControls"><button onclick="shiftNewsSlide(-1)" aria-label="Noticia anterior">‹</button><div>${list.map((_,i)=>`<button class="newsDot ${i===newsSlideIndex?'active':''}" onclick="selectNewsSlide(${i})" aria-label="Ver noticia ${i+1}"></button>`).join('')}</div><button onclick="shiftNewsSlide(1)" aria-label="Noticia siguiente">›</button><span>${newsSlideIndex+1} / ${list.length}</span></div>`;

  let actualidades=visibleTrackUpdates(all);

  feed.innerHTML=actualidades.map((n,i)=>{
    let catMeta=NEWS_CATEGORIES[n.category||getNewsCategoryByType(n.type)]||{label:'Actualidad',icon:'📰'};
    let dualArt=getNewsDualDrivers(n);
    let avatarEl=renderNewsItemAvatar(n,'avatar');
    let mediaEl=renderNewsItemMedia(n,'article');
    return `<article class="newsArticleCard ${i===0?'lead':''}" onclick="openNewsStory('${n.id}')"><div class="newsArticleImage ${dualArt?'dual':''}">${mediaEl}<div class="newsArticleAvatar">${avatarEl}</div></div><div class="newsArticleBody"><div class="newsArticleMeta"><span class="newsMultiBadges">${getCategoryBadges(n.categoryIds||[n.cat])}</span><span class="newsCategoryTag">${catMeta.icon} ${esc(catMeta.label)}</span><span>${esc(n.format||newsTypeLabel(n.type))}</span><time>${fmt(n.date)}</time></div><h3>${esc(n.title)}</h3><p>${esc(n.excerpt)}</p><span class="newsArticleLink">Leer noticia →</span></div></article>`;
  }).join('')||'<div class="empty">No hay actualidades en esta selección.</div>';
}
function openNewsStory(id){
  let item=automaticNews().find(n=>n.id===id);if(!item)return;
  let dual=getNewsDualDrivers(item);
  let result=item.race?normalizeRaceResults(item.race):[],row=item.d?result.find(x=>x.driverId===item.d?.id):null,track=item.track,catMeta=NEWS_CATEGORIES[item.category||getNewsCategoryByType(item.type)]||{label:'Actualidad',icon:'📰'};
  let mediaHtml=renderNewsItemMedia(item,'story');
  let avatarHtml=renderNewsItemAvatar(item,'avatar');
  let authorName=renderNewsItemAuthor(item);
  let toolbarDriversHtml=dual?`<button class="btn" onclick="profile('${dual.d1.id}')">Ver perfil: ${esc(dual.d1.name)}</button><button class="btn secondary" onclick="profile('${dual.d2.id}')">Ver perfil: ${esc(dual.d2.name)}</button>`:(item.d?`<button class="btn" onclick="profile('${item.d.id}')">Ver perfil del piloto</button>`:'');
  openModal(`<button class="close" onclick="closeModal()">×</button><article class="newsStory"><div class="newsStoryHero">${mediaHtml}<div class="newsStoryShade"></div><div class="newsStoryHeadline"><div><span class="newsMultiBadges">${getCategoryBadges(item.categoryIds||[item.cat])}</span> <span class="newsCategoryTag">${catMeta.icon} ${esc(catMeta.label)}</span> <span>${esc(item.format||newsTypeLabel(item.type))}</span></div><h1>${esc(item.title)}</h1><p>${esc(item.excerpt)}</p></div></div><div class="newsStoryByline">${avatarHtml}<div><b>${authorName}</b><span>${fmt(item.date)}${item.race?.name?` · Datos oficiales de ${esc(item.race.name)}`:''}</span></div></div><div class="newsStoryCopy"><p>${esc(item.body||'RACECORE detectó este acontecimiento al procesar los registros oficiales de la competición. La información se actualiza automáticamente desde la base de datos oficial.')}</p><div class="newsFacts">${(item.facts||[]).filter(Boolean).map(f=>`<div><span>Dato verificado</span><b>${esc(f)}</b></div>`).join('')}${row?`<div><span>Posición final</span><b>${row.position}.º · ${row.points} puntos</b></div>`:''}${track?`<div><span>Pista</span><b>${esc(track.name)}</b></div>`:''}</div><p class="newsDataNotice">${item.isManual?'Comunicado publicado oficialmente por la administración de RACECORE.':'Contenido generado automáticamente con datos oficiales en RACECORE. No se añaden estadísticas no registradas.'}</p></div><div class="toolbar">${item.race?.id&&!String(item.race.id).startsWith('sch_')&&!['stat','stat_duo','rec_hall'].includes(item.race.id)?`<button class="btn secondary" onclick="showRaceResult('${item.race.id}')">Ver resultado oficial</button>`:''}${toolbarDriversHtml}${item.team?`<button class="btn secondary" onclick="showTeamProfile('${item.team.id}')">Ver perfil de la escudería</button>`:''}</div></article>`,'newsStoryModal');
}

function renderAdminNews(){
  const listEl=document.getElementById('adminNewsList');
  if(!listEl)return;
  const dateInput=document.getElementById('newNewsDate');
  if(dateInput&&!dateInput.value)dateInput.value=new Date().toISOString().slice(0,10);
  const q=(document.getElementById('adminNewsSearch')?.value||'').trim().toLowerCase();
  const srcFilter=document.getElementById('adminNewsSourceFilter')?.value||'all';
  const items=(db.newsHistory||[]).slice()
    .sort((a,b)=>String(b.publicationDate||'').localeCompare(String(a.publicationDate||''))||Number(!!b.isManual)-Number(!!a.isManual)||Number(b.priority||0)-Number(a.priority||0))
    .filter(n=>{
      if(srcFilter==='auto'&&n.isManual)return false;
      if(srcFilter==='manual'&&!n.isManual)return false;
      return !q||(`${n.title||''} ${n.excerpt||''} ${n.category||''}`).toLowerCase().includes(q);
    })
    .slice(0,30);
  listEl.innerHTML=items.length?items.map(n=>{
    const cats=Array.isArray(n.categoryIds)&&n.categoryIds.length?n.categoryIds:[n.cat||'GT'];
    return `<div class="adminNewsItem">
      <div style="flex:1;min-width:220px">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px">
          <span class="newsMultiBadges">${getCategoryBadges(cats)}</span>
          <span class="pill" style="font-size:10px">${n.isManual?'📢 Manual':'🤖 Automática'}</span>
          <span class="muted small">${fmt(n.publicationDate||n.eventDate)}</span>
        </div>
        <b style="font-size:14px">${esc(n.title||'Sin título')}</b>
        ${n.excerpt?`<div class="muted small" style="margin-top:2px">${esc(n.excerpt)}</div>`:''}
      </div>
      <div class="toolbar" style="margin:0">
        <button type="button" class="btn secondary" style="padding:6px 11px;font-size:12px" onclick="editNewsModal('${esc(n.id)}')">Editar</button>
        <button type="button" class="btn danger" style="padding:6px 11px;font-size:12px" onclick="deleteNewsItem('${esc(n.id)}')">Eliminar</button>
      </div>
    </div>`;
  }).join(''):'<div class="empty">No hay noticias registradas que coincidan.</div>';
}

async function addManualNews(){
  if(!isAdmin)return alert('Debes iniciar sesión como administrador.');
  const title=document.getElementById('newNewsTitle')?.value.trim()||'';
  if(!title)return alert('Escribe el titular de la noticia.');
  const topic=document.getElementById('newNewsTopic')?.value||'anuncios';
  const pubDate=document.getElementById('newNewsDate')?.value||new Date().toISOString().slice(0,10);
  const excerpt=document.getElementById('newNewsExcerpt')?.value.trim()||'';
  const body=document.getElementById('newNewsBody')?.value.trim()||'';
  const categoryIds=[...document.querySelectorAll('input[name="newNewsCategoryCheck"]:checked')].map(el=>normalizeCategory(el.value));
  if(!categoryIds.length)return alert('Selecciona al menos una categoría asociada a la noticia.');
  const imgFile=document.getElementById('newNewsImageFile')?.files?.[0];
  const image=imgFile?await fileToDataURL(imgFile):'';
  const id=`news_manual_${Date.now()}`;
  const prevNews=JSON.parse(JSON.stringify(db.newsHistory||[]));
  if(!Array.isArray(db.newsHistory))db.newsHistory=[];
  db.newsHistory.push({
    id,
    storyKey:`manual_${id}`,
    publicationDate:pubDate,
    eventDate:pubDate,
    category:topic,
    type:'announcement',
    format:'📢 Anuncio Oficial',
    priority:105,
    priorityLevel:4,
    storyOfDay:false,
    breakingExtra:false,
    newsroomBackfill:false,
    isManual:true,
    cat:categoryIds[0],
    categoryIds,
    seasonId:null,
    raceId:null,
    driverIds:[],
    teamIds:[],
    trackId:null,
    statisticsUsed:{},
    recordUsed:null,
    eventUsed:null,
    title,
    excerpt:excerpt||(body?body.slice(0,140):title),
    content:body||excerpt||title,
    facts:[],
    image
  });
  const saved=await save();
  if(!saved){
    db.newsHistory=prevNews;
    cacheCurrentDb('rollback-news');
    render();
    return;
  }
  ['newNewsTitle','newNewsExcerpt','newNewsBody','newNewsImageFile'].forEach(fid=>{const el=document.getElementById(fid);if(el)el.value='';});
  toggleAdminDrawer('drawerNewNews',false);
  render();
  alert('Noticia publicada y asociada a las categorías seleccionadas.');
}

function editNewsModal(id){
  const item=(db.newsHistory||[]).find(n=>n.id===id);
  if(!item)return;
  const currentCats=new Set((Array.isArray(item.categoryIds)&&item.categoryIds.length?item.categoryIds:[item.cat||'GT']).map(normalizeCategory));
  const catOpts=getAllCategoryObjects(true).filter(c=>!c.archived||currentCats.has(c.id));
  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <div class="eyebrow">Edición de noticia</div>
    <h2 style="margin-top:4px">Editar comunicado</h2>
    <div class="formrow">
      <input id="editNewsTitle" value="${esc(item.title||'')}" placeholder="Titular" style="flex:2;min-width:220px">
      <select id="editNewsTopic" style="flex:1;min-width:140px">
        ${Object.values(NEWS_CATEGORIES).map(nc=>`<option value="${esc(nc.key)}" ${item.category===nc.key?'selected':''}>${nc.icon} ${esc(nc.label)}</option>`).join('')}
      </select>
      <input id="editNewsDate" type="date" value="${esc(item.publicationDate||item.eventDate||'')}" style="flex:1;min-width:140px">
    </div>
    <div style="margin-top:8px"><input id="editNewsExcerpt" value="${esc(item.excerpt||'')}" placeholder="Resumen breve"></div>
    <div style="margin-top:8px"><textarea id="editNewsBody" style="min-height:90px" placeholder="Contenido completo">${esc(item.content||'')}</textarea></div>
    <div style="margin-top:10px">
      <div class="small muted" style="font-weight:800;margin-bottom:6px">Categorías asociadas (una o varias):</div>
      <div class="newsCatCheckGrid">
        ${catOpts.map(c=>`<label class="newsCatCheckItem" style="${CategoriesLib.buildCategoryStyleVars(c)}"><input type="checkbox" name="editNewsCategoryCheck" value="${esc(c.id)}" ${currentCats.has(c.id)?'checked':''}> ${getCategoryBadge(c.id)}</label>`).join('')}
      </div>
    </div>
    <div style="margin-top:10px">
      <label class="filePicker">📷 Reemplazar imagen opcional<input id="editNewsImageFile" type="file" accept="image/*"></label>
    </div>
    <div class="toolbar" style="margin-top:16px;justify-content:flex-end">
      <button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button>
      <button type="button" class="btn" onclick="updateNewsFromForm('${esc(item.id)}')">💾 Guardar noticia</button>
    </div>
  `);
}

async function updateNewsFromForm(id){
  if(!isAdmin)return alert('Debes iniciar sesión como administrador.');
  const item=(db.newsHistory||[]).find(n=>n.id===id);
  if(!item)return;
  const title=document.getElementById('editNewsTitle')?.value.trim()||'';
  if(!title)return alert('El titular no puede estar vacío.');
  const categoryIds=[...document.querySelectorAll('input[name="editNewsCategoryCheck"]:checked')].map(el=>normalizeCategory(el.value));
  if(!categoryIds.length)return alert('Selecciona al menos una categoría para esta noticia.');
  const prevSnapshot=JSON.parse(JSON.stringify(item));
  const imgFile=document.getElementById('editNewsImageFile')?.files?.[0];
  if(imgFile)item.image=await fileToDataURL(imgFile);
  item.title=title;
  item.category=document.getElementById('editNewsTopic')?.value||item.category||'anuncios';
  const nextDate=document.getElementById('editNewsDate')?.value||item.publicationDate;
  item.publicationDate=nextDate;
  item.eventDate=nextDate;
  item.excerpt=document.getElementById('editNewsExcerpt')?.value.trim()||'';
  item.content=document.getElementById('editNewsBody')?.value.trim()||item.excerpt;
  item.categoryIds=categoryIds;
  item.cat=categoryIds[0];
  const saved=await save();
  if(!saved){
    Object.assign(item,prevSnapshot);
    cacheCurrentDb('rollback-news');
    render();
    return;
  }
  closeModal();
  render();
}

async function deleteNewsItem(id){
  if(!isAdmin)return alert('Debes iniciar sesión como administrador.');
  const item=(db.newsHistory||[]).find(n=>n.id===id);
  if(!item)return;
  const confirmed=await confirmAdminPassword(
    'Eliminar noticia',
    `¿Deseas eliminar permanentemente la noticia <b>"${esc(item.title||id)}"</b>?`
  );
  if(!confirmed)return;
  const prevNews=JSON.parse(JSON.stringify(db.newsHistory||[]));
  db.newsHistory=(db.newsHistory||[]).filter(n=>n.id!==id);
  const saved=await save({allowedDeletions:[`newsHistory/${id}`]});
  if(!saved){
    db.newsHistory=prevNews;
    cacheCurrentDb('rollback-news');
    render();
    return;
  }
  render();
}

function setResultsView(view){currentResultsView=view==='forecast'?'forecast':'official';document.getElementById('resultsOfficialView')?.classList.toggle('hidden',currentResultsView!=='official');document.getElementById('resultsForecastView')?.classList.toggle('hidden',currentResultsView!=='forecast');document.getElementById('btnResultsOfficial')?.classList.toggle('active',currentResultsView==='official');document.getElementById('btnResultsForecast')?.classList.toggle('active',currentResultsView==='forecast');if(currentResultsView==='forecast')renderResultsForecast();else renderResultsOfficial(active());}
function projectionLevel(index,total){if(index===0)return'Muy alta';if(index<Math.max(2,Math.ceil(total*.3)))return'Alta';if(index<Math.max(4,Math.ceil(total*.6)))return'Media-alta';return'Media'}
function calculateTeamForecast(season,nextEvent,p){
  if(!season||!nextEvent||!p)return [];
  let sId=season.id;
  let seasonTeams=getSeasonTeams(sId);
  let teamMap=new Map();
  seasonTeams.forEach(t=>{if(t&&!isNoTeamName(t.name))teamMap.set(t.id,t);});
  (p.ranked||[]).forEach(x=>{
    let t=getTeamForDriverInSeason(x.d.id,sId);
    if(t&&!isNoTeamName(t.name)&&!teamMap.has(t.id)){
      teamMap.set(t.id,t);
    }
  });
  let teams=Array.from(teamMap.values());
  if(!teams.length)return [];
  let results=teams.map(t=>{
    let seasonDrivers=getSeasonDrivers(sId);
    let assigned=seasonDrivers.filter(d=>getTeamForDriverInSeason(d.id,sId)?.id===t.id);
    (p.ranked||[]).forEach(x=>{
      if(getTeamForDriverInSeason(x.d.id,sId)?.id===t.id&&!assigned.some(d=>d.id===x.d.id)){
        assigned.push(x.d);
      }
    });
    if(Array.isArray(t.driverIds)){
      t.driverIds.forEach(did=>{
        let d=driver(did);
        if(d&&!assigned.some(x=>x.id===d.id)&&isDriverParticipatingInCategory(d.id,p.cat)){
          assigned.push(d);
        }
      });
    }
    let mappedDrivers=assigned.map(d=>{
      let rIdx=(p.ranked||[]).findIndex(x=>x.d.id===d.id);
      if(rIdx>=0){
        let pos=rIdx+1;
        let pts=Number(db.points[rIdx]||0);
        return {d,pos,pts,hasForecast:true};
      }
      return {d,pos:null,pts:0,hasForecast:false};
    });
    mappedDrivers.sort((a,b)=>{
      if(a.hasForecast&&!b.hasForecast)return -1;
      if(!a.hasForecast&&b.hasForecast)return 1;
      if(a.hasForecast&&b.hasForecast)return a.pos-b.pos;
      return a.d.name.localeCompare(b.d.name);
    });
    let d1Entry=mappedDrivers[0]||null;
    let d2Entry=mappedDrivers[1]||null;
    let d1=d1Entry?.d||null,d1Pos=d1Entry?.pos||null,d1Pts=d1Entry?.pts||0;
    let d2=d2Entry?.d||null,d2Pos=d2Entry?.pos||null,d2Pts=d2Entry?.pts||0;
    let teamPoleDriver=(p.pole?.d&&(d1?.id===p.pole.d.id||d2?.id===p.pole.d.id))?p.pole.d:null;
    let poleBonusActive=!!db.pole;
    let polePts=(poleBonusActive&&teamPoleDriver)?1:0;
    let totalPoints=d1Pts+d2Pts+polePts;
    let bestPos=Math.min(...[d1Pos,d2Pos].filter(Boolean));
    if(!isFinite(bestPos))bestPos=999;
    return {
      team:t,
      d1,d1Pos,d1Pts,d1HasForecast:!!d1Entry?.hasForecast,
      d2,d2Pos,d2Pts,d2HasForecast:!!d2Entry?.hasForecast,
      teamPoleDriver,poleBonusActive,polePts,totalPoints,bestPos
    };
  });
  results.sort((a,b)=>b.totalPoints-a.totalPoints||a.bestPos-b.bestPos||a.team.name.localeCompare(b.team.name));
  return results;
}
function setForecastClassTab(tab){
  forecastActiveClassTab=tab||'ALL';
  renderResultsForecast();
}

function renderForecastDetailHtml(season,event,fc,options={}){
  if(!fc)return '<div class="empty">Pronóstico no disponible.</div>';
  const adminMode=Boolean(options.adminMode);
  const audit=fc.audit||{};
  const scopeLabel=audit.className
    ? `${audit.categoryName||''} · Clase ${audit.className}`
    : (audit.categoryName||categoryLabel(season.category));

  if(fc.insufficientData){
    return `
      <div class="forecastLowConfBanner is-insufficient">
        <div>
          <b>⚠️ Nivel de confianza bajo · Datos estadísticos insuficientes (${fc.confidenceScore||0}/100)</b>
          <p>${esc(fc.confidenceReason||'No hay suficiente historial oficial ni clasificación publicada para calcular probabilidades.')}</p>
        </div>
      </div>
      <div class="forecastAnalysisCard">
        <div class="eyebrow">ANÁLISIS PREVIO RACECORE</div>
        <h3>${esc(fc.previewAnalysis?.headline||'Previa sin datos suficientes')}</h3>
        <p>${esc(fc.previewAnalysis?.summary||'')}</p>
        ${fc.previewAnalysis?.bullets?.length?`<ul class="forecastAnalysisBullets">${fc.previewAnalysis.bullets.map(b=>`<li>${esc(b)}</li>`).join('')}</ul>`:''}
      </div>
      ${fc.estimatedOrder?.length?`
        <div class="forecastRanking" style="margin-top:14px">
          <div class="forecastTitleRow">
            <div><span>PARTICIPANTES REGISTRADOS</span><h3>Parrilla base — ${esc(scopeLabel)}</h3></div>
            <small>Sin porcentajes inventados</small>
          </div>
          ${fc.estimatedOrder.map((x,i)=>`
            <div class="forecastDriverRow" ${adminMode?'':`onclick="profile('${esc(x.driverId)}')" style="cursor:pointer"`}>
              <div class="forecastPosition">${i+1}</div>
              ${avatar(x.driver,'avatar')}
              <div class="forecastDriverInfo">
                <b>${esc(x.name)} ${driverNumberBadge(x.driver)}</b>
                <span>${esc(x.driver?.team||'Independiente')} · Sin historial previo en esta categoría</span>
              </div>
              <span class="forecastRoleTag insufficient">Sin historial</span>
            </div>`).join('')}
        </div>`:''}`;
  }

  const lowConfBanner=fc.confidenceLevel==='low'?`
    <div class="forecastLowConfBanner">
      <div>
        <b>⚠️ Pronóstico con nivel de confianza bajo (${fc.confidenceScore}/100)</b>
        <p>${esc(fc.confidenceReason||'La muestra estadística todavía es limitada; interpreta las probabilidades con cautela.')}</p>
      </div>
    </div>`:'';

  const winner=fc.winner;
  const podium=Array.isArray(fc.podium)?fc.podium:[];
  const poleCand=fc.poleCandidate;

  const topCardsHtml=`
    <div class="forecastTopGrid">
      <article class="forecastWinnerCard">
        <div class="forecastCardKicker"><span>🏆 PREDICCIÓN DEL GANADOR</span><span class="forecastConfBadge ${fc.confidenceLevel}">${esc(fc.confidenceLabel)} (${fc.confidenceScore}/100)</span></div>
        ${winner?`
          <div class="forecastWinnerHero" ${adminMode?'':`onclick="profile('${esc(winner.driverId)}')" style="cursor:pointer"`}>
            ${avatar(winner.driver,'profileHeroPhoto')}
            <div style="min-width:0;flex:1">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <h3>${esc(winner.name)}</h3>
                ${driverNumberBadge(winner.driver)}
              </div>
              <div class="muted small">${esc(winner.driver?.team||'Independiente')} · Cat. Rating ${winner.categoryRating}/99 · Gral. ${winner.generalRating}/99</div>
              <div class="forecastWinnerProbs">
                <span class="forecastWinProbPill">🥇 Victoria: <b>${winner.winProbability}%</b></span>
                <span class="forecastPodProbPill">🏆 Podio: <b>${winner.podiumProbability}%</b></span>
              </div>
              ${winner.reasons?.length?`<div class="forecastWinnerReasons">${winner.reasons.map(r=>`<span>• ${esc(r)}</span>`).join('')}</div>`:''}
            </div>
          </div>`:'<div class="empty">Sin datos</div>'}
      </article>

      <article class="forecastPodiumCard">
        <div class="forecastCardKicker"><span>🥇🥈🥉 PODIO ESTIMADO</span><small>${esc(scopeLabel)}</small></div>
        <div class="forecastPodiumMini">
          ${podium.map((p,idx)=>{
            const medals=['🥇 1.º','🥈 2.º','🥉 3.º'];
            return `<div class="forecastPodiumSlot pos${idx+1}" ${adminMode?'':`onclick="profile('${esc(p.driverId)}')" style="cursor:pointer"`}>
              <span class="forecastPodiumMedal">${medals[idx]||`#${idx+1}`}</span>
              ${avatar(p.driver,'avatar')}
              <b class="forecastPodiumName">${esc(p.name)}</b>
              <div class="forecastPodiumProbs">
                <span>Vic: <b>${p.winProbability}%</b></span>
                <span>Pod: <b>${p.podiumProbability}%</b></span>
              </div>
            </div>`;
          }).join('')}
        </div>
        ${poleCand?`
          <div class="forecastPoleInline">
            <span>${fc.poleConfirmed?'🏁 POLE CONFIRMADA (CLASIFICACIÓN)':'⚡ PRONÓSTICO DE POLE'}</span>
            <b>${esc(poleCand.name)}</b>
            <small>${fc.poleConfirmed?(poleCand.qualifyingTime?`Tiempo ${esc(poleCand.qualifyingTime)}`:'P1 en clasificación'):`${poleCand.poles} pole${poleCand.poles===1?'':'s'} oficial${poleCand.poles===1?'':'es'}`}</small>
          </div>`:''}
      </article>
    </div>`;

  const orderRowsHtml=(fc.estimatedOrder||[]).map(x=>{
    const roleCls=x.role||'contender';
    const formHtml=x.recentPositions?.length
      ? x.recentPositions.slice(0,4).map(p=>`<span class="miniPos ${p==='DNF'?'dnf':(p<=3?'top3':'')}">${p==='DNF'?'DNF':p+'º'}</span>`).join('')
      : '<span class="muted small">—</span>';
    return `<tr ${adminMode?'':`onclick="profile('${esc(x.driverId)}')" style="cursor:pointer"`}>
      <td><span class="forecastPosNum ${x.estimatedPosition<=3?'top3':''}">${x.estimatedPosition}</span></td>
      <td>
        <div class="forecastTblDriver">
          ${avatar(x.driver,'avatar')}
          <div>
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
              <b>${esc(x.name)}</b>
              ${driverNumberBadge(x.driver)}
            </div>
            <small class="muted">${esc(x.driver?.team||'Independiente')}${x.qualifyingPosition?` · Parrilla P${x.qualifyingPosition}`:''}</small>
          </div>
        </div>
      </td>
      <td>
        <div class="forecastProbCell">
          <b>${x.winProbability}%</b>
          <div class="forecastProbTrack"><div class="forecastProbFill win" style="width:${Math.max(2,x.winProbability)}%"></div></div>
        </div>
      </td>
      <td>
        <div class="forecastProbCell">
          <b>${x.podiumProbability}%</b>
          <div class="forecastProbTrack"><div class="forecastProbFill podium" style="width:${Math.max(2,x.podiumProbability)}%"></div></div>
        </div>
      </td>
      <td><span class="pill" style="font-size:11px">${x.categoryRating}/99 <small class="muted">(G:${x.generalRating})</small></span></td>
      <td><div class="miniPosGroup">${formHtml}</div></td>
      <td><span class="forecastRoleTag ${roleCls}" title="${esc(x.surpriseReason||'')}">${esc(x.roleLabel)}</span></td>
    </tr>`;
  }).join('');

  const insightsHtml=`
    <div class="forecastInsightsGrid">
      <article class="forecastInsightCard">
        <div class="eyebrow">⭐ PILOTOS FAVORITOS</div>
        ${fc.favorites?.length?fc.favorites.map(f=>`
          <div class="forecastInsightRow">
            ${avatar(f.driver,'avatar')}
            <div style="min-width:0;flex:1">
              <div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(f.name)}</b><span class="forecastWinText">${f.winProbability}% victoria</span></div>
              <div class="muted small">${f.reasons?.length?esc(f.reasons.join(' · ')):`Rating ${f.categoryRating}/99`}</div>
            </div>
          </div>`).join(''):'<div class="muted small">No hay favoritos destacados todavía.</div>'}
      </article>

      <article class="forecastInsightCard">
        <div class="eyebrow">⚡ POSIBLES SORPRESAS</div>
        ${fc.surprises?.length?fc.surprises.map(s=>`
          <div class="forecastInsightRow">
            ${avatar(s.driver,'avatar')}
            <div style="min-width:0;flex:1">
              <div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(s.name)}</b><span class="forecastPodText">${s.podiumProbability}% podio</span></div>
              <div class="muted small">${esc(s.surpriseReason)}</div>
            </div>
          </div>`).join(''):'<div class="muted small">Sin candidatos objetivos a sorpresa detectados con los datos actuales.</div>'}
      </article>
    </div>`;

  const analysisHtml=`
    <article class="forecastAnalysisCard">
      <div class="forecastCardKicker"><span>🧠 ANÁLISIS PREVIO DE LA COMPETICIÓN</span><small>Generado automáticamente por RACECORE</small></div>
      <h3>${esc(fc.previewAnalysis?.headline||'Análisis de la carrera')}</h3>
      <p>${esc(fc.previewAnalysis?.summary||'')}</p>
      ${fc.previewAnalysis?.bullets?.length?`<ul class="forecastAnalysisBullets">${fc.previewAnalysis.bullets.map(b=>`<li>${esc(b)}</li>`).join('')}</ul>`:''}
      <div class="forecastConfidenceNote">${esc(fc.previewAnalysis?.confidenceNote||'')}</div>
    </article>`;

  return `
    ${lowConfBanner}
    ${topCardsHtml}
    <div class="forecastOrderCard">
      <div class="forecastTitleRow">
        <div><span>ORDEN ESTIMADO DE LLEGADA</span><h3>PROYECCIÓN COMPLETA — ${esc(scopeLabel)}</h3></div>
        <small>${audit.participantsSource==='confirmed'?'Basado en participantes confirmados':'Basado en inscritos del campeonato'} · La suma de victoria es 100%</small>
      </div>
      <div class="forecastOrderTableWrap">
        <table class="forecastOrderTable">
          <thead><tr><th>Est.</th><th>Piloto</th><th>% Victoria</th><th>% Podio</th><th>Ratings</th><th>Últimas</th><th>Lectura</th></tr></thead>
          <tbody>${orderRowsHtml}</tbody>
        </table>
      </div>
    </div>
    ${insightsHtml}
    ${analysisHtml}`;
}

function renderResultsForecast(){
  if(!isSectionVisible('resultados')||currentResultsView!=='forecast')return;
  let target=document.getElementById('resultsForecast');if(!target)return;
  let season=active(),next=getNextScheduledRace(season?.id);
  if(!season){target.innerHTML='<div class="forecastEmpty"><span>PRONÓSTICO NO DISPONIBLE</span><h2>No hay un campeonato seleccionado</h2></div>';return}
  if(!next){target.innerHTML=`<div class="forecastEmpty"><div class="forecastEmptyIcon">🏆</div>${getCategoryBadge(season.category)}<h2>Campeonato finalizado</h2><p>Todas las rondas configuradas para ${esc(season.name)} ya cuentan con resultados oficiales. No se mostrarán pilotos ni proyecciones inventadas.</p></div>`;return}

  let p=projectionForSchedule(season,next.event),track=db.tracks.find(t=>t.id===next.event.trackId);
  const isMulti=Boolean(p?.isMulticlass&&Array.isArray(p.classes)&&p.classes.length>=2);
  let activeTab='GENERAL';
  if(isMulti){
    const validIds=p.classes.map(c=>c.id);
    if(forecastActiveClassTab!=='GENERAL'&&validIds.includes(forecastActiveClassTab))activeTab=forecastActiveClassTab;
    else if(forecastActiveClassTab==='ALL')activeTab=validIds[0];
    else activeTab=validIds.includes(forecastActiveClassTab)?forecastActiveClassTab:'GENERAL';
  }
  const viewFc=(isMulti&&activeTab!=='GENERAL'&&p.byClass?.[activeTab])?p.byClass[activeTab]:(p.general||p);
  const activeClassObj=isMulti&&activeTab!=='GENERAL'?p.classes.find(c=>c.id===activeTab):null;

  let teamForecasts=calculateTeamForecast(season,next.event,p);
  let teamsSectionHtml=`<section class="forecastTeamsSection"><div class="forecastTitleRow"><div><span>PRONÓSTICO POR EQUIPOS</span><h3>PUNTOS PROYECTADOS POR ESCUDERÍA</h3></div><small>Suma directa de sus pilotos + Pole (según reglamento)</small></div>${teamForecasts.length?`<div class="forecastTeamsGrid">${teamForecasts.map((tf,i)=>{let teamLogo=tf.team.logo?`<img src="${esc(tf.team.logo)}" alt="${esc(tf.team.name)}" class="forecastTeamLogo" onerror="this.outerHTML='<div class=&quot;forecastTeamLogo fallback&quot;>${esc(initials(tf.team.name))}</div>'">`:`<div class="forecastTeamLogo fallback">${esc(initials(tf.team.name))}</div>`;let d1Line=tf.d1?(tf.d1HasForecast?`<b>${esc(tf.d1.name)}</b>: ${tf.d1Pos}.º → <strong>${tf.d1Pts} pts</strong>`:`<b>${esc(tf.d1.name)}</b>: Sin pronóstico → <strong>0 pts</strong>`):'<span class="muted">Sin piloto asignado → 0 pts</span>';let d2Line=tf.d2?(tf.d2HasForecast?`<b>${esc(tf.d2.name)}</b>: ${tf.d2Pos}.º → <strong>${tf.d2Pts} pts</strong>`:`<b>${esc(tf.d2.name)}</b>: Sin pronóstico → <strong>0 pts</strong>`):'<span class="muted">Sin segundo piloto → 0 pts</span>';let poleLine=(tf.poleBonusActive&&tf.teamPoleDriver)?`<div class="forecastTeamRow poleRow"><span>🏁 Pole:</span> <strong>+${tf.polePts} pt</strong> <small>(${esc(tf.teamPoleDriver.name)})</small></div>`:'';return `<article class="forecastTeamCard ${i===0?'leader':''}"><div class="forecastTeamCardTop"><div class="forecastTeamHeaderLeft">${teamLogo}<div><span class="forecastTeamRank">#${i+1}</span><h4 class="forecastTeamName">${esc(tf.team.name)}</h4></div></div><div class="forecastTeamTotalBadge"><span>Pronóstico</span><b>${tf.totalPoints} pts</b></div></div><div class="forecastTeamBody"><div class="forecastTeamRow"><span class="forecastDriverTag">Piloto 1</span><div class="forecastDriverData">${d1Line}</div></div><div class="forecastTeamRow"><span class="forecastDriverTag">Piloto 2</span><div class="forecastDriverData">${d2Line}</div></div>${poleLine}</div><div class="forecastTeamFooter"><span>Pronóstico del equipo:</span><b>${tf.totalPoints} pts</b></div></article>`}).join('')}</div>`:'<div class="empty muted" style="padding:20px 0">No hay escuderías con pilotos asignados en este campeonato.</div>'}</section>`;

  const classTabsHtml=isMulti?`
    <div class="forecastMulticlassTabs" role="tablist" aria-label="Pronóstico independiente por clase">
      ${p.classes.map(c=>`<button type="button" class="mcTabBtn ${activeTab===c.id?'active':''}" style="${CategoriesLib.buildCategoryStyleVars(c)}" onclick="setForecastClassTab('${esc(c.id)}')">${esc(c.acronym)}</button>`).join('')}
      <button type="button" class="mcTabBtn ${activeTab==='GENERAL'?'active':''}" onclick="setForecastClassTab('GENERAL')">🌐 GENERAL</button>
    </div>`:'';

  const factorsSummary=(viewFc.audit?.factorsApplied||[]).filter(f=>f.active).map(f=>`<span>${esc(f.label)}${f.effectiveWeightPct!=null?` ${f.effectiveWeightPct}%`:''}</span>`).join('');

  target.innerHTML=`
    <div class="forecastHero">
      ${track?.image?`<img src="${esc(track.image)}" alt="${esc(track.name)}">`:'<div class="forecastTrackFallback">🏁</div>'}
      <div class="forecastHeroShade"></div>
      <div class="forecastHeroContent">
        <span>PRONÓSTICOS AUTOMÁTICOS RACECORE</span>
        <h2>${esc(next.event.name||`Ronda ${next.event.round}`)}</h2>
        <div>
          ${getSeasonOrgBadgeHtml(season,{compact:true})}
          ${getCategoryBadge(p.cat)}
          ${activeClassObj?`<span class="multiclassBadge" style="background:${esc(activeClassObj.color)};color:#fff">${esc(activeClassObj.acronym)}</span>`:''}
          <b>🏁 ${esc(track?.name||'Circuito por confirmar')}</b>
          <b>📅 ${next.event.date?fmt(next.event.date):'Próxima ronda automática'}</b>
        </div>
        <p>Nivel competitivo ${Number(viewFc.audit?.categoryDifficultyScore||5).toFixed(1)}/10 · Confianza ${esc(viewFc.confidenceLabel||'Baja')} (${viewFc.confidenceScore||0}/100)${viewFc.audit?.hasQualifying?' · ⏱️ Clasificación aplicada':''}</p>
      </div>
    </div>
    ${classTabsHtml}
    ${renderForecastDetailHtml(season,next.event,viewFc,{adminMode:false})}
    ${teamsSectionHtml}
    <div class="forecastMethod"><b>Modelo RACECORE</b>${factorsSummary||'<span>Factores oficiales en espera de datos</span>'}</div>`;
}

function deleteScheduledRound(seasonId,round){
  let season=db.seasons.find(s=>s.id===seasonId);
  if(!season)return;
  season.schedule=(season.schedule||[]).filter(e=>Number(e.round)!==Number(round));
  save();
  render();
}

function onScheduleSeasonChange(){
  renderScheduleAdmin();
}

function renderScheduleAdmin(){
  if(!isSectionVisible('admin'))return;
  const el=document.getElementById('scheduleListV04');
  const sSel=document.getElementById('scheduleSeasonV04');
  const schedSeasonsList=getVisibleSeasons();
  const activeList=schedSeasonsList.filter(s=>!isSeasonComplete(s.id));

  if(sSel){
    const prevVal=sSel.value||'ALL';
    if(!activeList.length){
      sSel.innerHTML='<option value="ALL">Sin campeonatos activos</option>';
      sSel.value='ALL';
    }else{
      sSel.innerHTML=`<option value="ALL">Todos los campeonatos activos (${activeList.length})</option>`+
        activeList.map(s=>`<option value="${esc(s.id)}">${OrgLib?`[${esc(OrgLib.getOrganization(db,s.organizationId||'org_minizrd')?.acronym||'ORG')}] `:''}${esc(s.name)} [${esc(getSeasonCategoryLabelText(s))}]</option>`).join('');
      sSel.value=(prevVal==='ALL'||activeList.some(s=>s.id===prevVal))?prevVal:'ALL';
    }
  }
  if(!el)return;

  const filterSid=sSel?.value||'ALL';
  const targetSeasons=filterSid==='ALL'?activeList:activeList.filter(s=>s.id===filterSid);
  const rows=[];
  targetSeasons.forEach(s=>{
    getPendingRoundsForSeason(s).forEach(ev=>rows.push({season:s,event:ev}));
  });

  if(!rows.length){
    el.innerHTML='<div class="empty">No hay campeonatos activos con rondas pendientes.</div>';
    return;
  }

  el.innerHTML=rows.map(({season,event:e})=>{
    const track=db.tracks.find(t=>t.id===e.trackId);
    const catBadge=getCategoryBadge(e.category||season.category);
    const confCount=Array.isArray(e.confirmedDriverIds)&&e.confirmedDriverIds.length?e.confirmedDriverIds.length:(season.driverIds||[]).length;
    const hasExplicitConf=Array.isArray(e.confirmedDriverIds)&&e.confirmedDriverIds.length>0;
    const qualiCount=Array.isArray(e.qualifying)?e.qualifying.length:0;
    const proj=projectionForSchedule(season,e);
    const viewFc=proj?.general||proj;
    const hasSavedMeta=(season.schedule||[]).some(x=>Number(x.round)===Number(e.round));
    return `<div class="scheduleAdminRow">
      <div class="scheduleAdminMain">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          ${getSeasonOrgBadgeHtml(season,{compact:true})}
          <b>${esc(season.name)} · Ronda ${e.round}/${Number(season.rounds)||8}</b>
          ${catBadge}
          <span class="statusBadge activa">🤖 Automática</span>
          <span class="forecastConfBadge ${viewFc?.confidenceLevel||'low'}">Pronóstico: ${esc(viewFc?.confidenceLabel||'Baja')}</span>
        </div>
        <div class="muted small" style="margin-top:3px">
          🏁 ${esc(track?.name||'Circuito por confirmar')}${e.date?` · 📅 ${fmt(e.date)}`:''} · 👥 ${confCount} ${hasExplicitConf?'confirmados':'inscritos'}${qualiCount?` · ⏱️ Clasificación (${qualiCount})`:' · Sin clasificación'}
        </div>
      </div>
      <div class="toolbar" style="margin:0;gap:6px">
        <button type="button" class="btn secondary" style="padding:5px 9px;font-size:11px" onclick="openScheduleParticipantsModal('${esc(season.id)}',${Number(e.round)})">👥 Participantes</button>
        <button type="button" class="btn secondary" style="padding:5px 9px;font-size:11px" onclick="openScheduleQualifyingModal('${esc(season.id)}',${Number(e.round)})">⏱️ Clasificación</button>
        <button type="button" class="btn secondary" style="padding:5px 9px;font-size:11px" onclick="openAdminForecastFor('${esc(season.id)}',${Number(e.round)})">📊 Pronóstico</button>
        <button type="button" class="btn" style="padding:5px 9px;font-size:11px" onclick="jumpToRecordRaceFromSchedule('${esc(season.id)}',${Number(e.round)})">🏁 Cargar resultado</button>
        ${hasSavedMeta?`<button type="button" class="btnActionMini" onclick="deleteScheduledRound('${esc(season.id)}',${Number(e.round)})" title="Restaurar valores automáticos de esta ronda">Restaurar auto</button>`:''}
      </div>
    </div>`;
  }).join('');
}

function openScheduleParticipantsModal(seasonId,round){
  const season=db.seasons.find(s=>s.id===seasonId);
  if(!season)return;
  const ev=getPendingRoundsForSeason(season).find(e=>Number(e.round)===Number(round))||getAutoNextRoundForSeason(season);
  if(!ev)return;
  const drivers=getSeasonDrivers(season.id);
  const confirmedSet=new Set(Array.isArray(ev.confirmedDriverIds)?ev.confirmedDriverIds:[]);
  const usingAll=!confirmedSet.size;
  const isMulti=isMulticlassSeason(season);

  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <div class="eyebrow">${esc(season.name)} · Ronda ${ev.round}</div>
    <h2 style="margin-top:4px">👥 Participantes confirmados</h2>
    <p class="muted small">Marca quiénes asistirán a esta carrera. Al guardar, RACECORE recalculará automáticamente los pronósticos solo con estos participantes.</p>
    <div class="formrow" style="align-items:center;margin:10px 0">
      <input id="schedPartSearch" class="search" style="flex:1;max-width:none" placeholder="Buscar piloto..." oninput="filterScheduleParticipantsModal(this.value)">
      <button type="button" class="btn secondary" style="padding:6px 10px;font-size:11px" onclick="toggleSchedulePartAll(true)">Marcar todos</button>
      <button type="button" class="btn secondary" style="padding:6px 10px;font-size:11px" onclick="toggleSchedulePartAll(false)">Desmarcar</button>
    </div>
    <div id="schedPartList" class="initialDriversList" style="max-height:300px">
      ${drivers.map(d=>{
        const checked=usingAll||confirmedSet.has(d.id);
        const clsObj=isMulti?getSeasonClassObject(season,getDriverClassInSeason(d.id,season)):null;
        return `<label class="addPilotItem schedPartItem" data-part-search="${esc((d.name+' '+(d.team||'')+' '+(d.number||'')).toLowerCase())}">
          <input type="checkbox" name="schedConfirmedDriver" value="${esc(d.id)}" ${checked?'checked':''}>
          ${avatar(d,'avatar')}
          <div style="flex:1;min-width:0">
            <b>${esc(d.name)}</b> ${driverNumberBadge(d)}
            <div class="muted small">${esc(d.team||'Independiente')}${clsObj?` · ${esc(clsObj.acronym)}`:''}</div>
          </div>
        </label>`;
      }).join('')}
    </div>
    <div class="toolbar" style="margin-top:16px;justify-content:space-between">
      <button type="button" class="btn secondary" onclick="saveScheduledRoundParticipants('${esc(season.id)}',${Number(ev.round)},true)">Usar todos los inscritos (Auto)</button>
      <div style="display:flex;gap:8px">
        <button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button>
        <button type="button" class="btn" onclick="saveScheduledRoundParticipants('${esc(season.id)}',${Number(ev.round)},false)">💾 Guardar y recalcular</button>
      </div>
    </div>
  `);
}

function filterScheduleParticipantsModal(query){
  const q=(query||'').trim().toLowerCase();
  document.querySelectorAll('#schedPartList .schedPartItem').forEach(el=>{
    el.classList.toggle('hidden',Boolean(q)&&!(el.dataset.partSearch||'').includes(q));
  });
}

function toggleSchedulePartAll(checked){
  document.querySelectorAll('input[name="schedConfirmedDriver"]').forEach(cb=>{cb.checked=checked;});
}

async function saveScheduledRoundParticipants(seasonId,round,resetToAll=false){
  const season=db.seasons.find(s=>s.id===seasonId);
  if(!season)return;
  const prevSchedule=JSON.parse(JSON.stringify(season.schedule||[]));
  const ev=ensureScheduleEntryForRound(season,round);
  if(!ev)return;
  if(resetToAll){
    delete ev.confirmedDriverIds;
  }else{
    const selected=[...document.querySelectorAll('input[name="schedConfirmedDriver"]:checked')].map(cb=>cb.value);
    if(!selected.length)return alert('Selecciona al menos un participante confirmado o elige "Usar todos los inscritos".');
    ev.confirmedDriverIds=selected;
  }
  const saved=await save();
  if(!saved){
    season.schedule=prevSchedule;
    cacheCurrentDb('rollback-schedule');
    render();
    return;
  }
  closeModal();
  render();
}

function openScheduleQualifyingModal(seasonId,round){
  const season=db.seasons.find(s=>s.id===seasonId);
  if(!season)return;
  const ev=getPendingRoundsForSeason(season).find(e=>Number(e.round)===Number(round))||getAutoNextRoundForSeason(season);
  if(!ev)return;
  const isMulti=isMulticlassSeason(season);
  const existing=Array.isArray(ev.qualifying)?ev.qualifying.slice().sort((a,b)=>(Number(a.position)||999)-(Number(b.position)||999)):[];
  const poolIds=(Array.isArray(ev.confirmedDriverIds)&&ev.confirmedDriverIds.length)?ev.confirmedDriverIds:(season.driverIds||[]);
  const seedRows=existing.length
    ? existing
    : poolIds.map((did,idx)=>({driverId:did,position:idx+1,time:'',classId:isMulti?getDriverClassInSeason(did,season):''}));

  openModal(`
    <button class="close" onclick="closeModal()">×</button>
    <div class="eyebrow">${esc(season.name)} · Ronda ${ev.round}</div>
    <h2 style="margin-top:4px">⏱️ Clasificación de la ronda</h2>
    <p class="muted small">Publica la parrilla de salida y tiempos opcionales. Al guardar, RACECORE actualizará automáticamente el pronóstico (incluyendo Pole y posibles sorpresas).</p>
    <div id="schedQualiList" data-season-id="${esc(season.id)}" style="display:grid;gap:8px;max-height:320px;overflow-y:auto;margin-top:10px"></div>
    <div class="toolbar" style="margin-top:10px;justify-content:space-between">
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" class="btn secondary" style="padding:6px 10px;font-size:12px" onclick="addScheduleQualiRow('${esc(season.id)}')">+ Fila</button>
        <button type="button" class="btn secondary" style="padding:6px 10px;font-size:12px" onclick="loadScheduleQualiParticipants('${esc(season.id)}',${Number(ev.round)})">⚡ Cargar participantes</button>
        ${existing.length?`<button type="button" class="btn danger" style="padding:6px 10px;font-size:12px" onclick="clearScheduledRoundQualifying('${esc(season.id)}',${Number(ev.round)})">Limpiar clasif.</button>`:''}
      </div>
      <div style="display:flex;gap:8px">
        <button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button>
        <button type="button" class="btn" onclick="saveScheduledRoundQualifying('${esc(season.id)}',${Number(ev.round)})">💾 Publicar clasificación</button>
      </div>
    </div>
  `);
  seedRows.forEach(q=>addScheduleQualiRow(season.id,q.driverId,q.position,q.time||'',q.classId||''));
}

function addScheduleQualiRow(seasonId,driverId='',position='',time='',classId=''){
  const list=document.getElementById('schedQualiList');
  if(!list)return;
  const season=db.seasons.find(s=>s.id===seasonId);
  const isMulti=isMulticlassSeason(season);
  const nextPos=position||(list.querySelectorAll('.adminQualiRow').length+1);
  const row=document.createElement('div');
  row.className='adminQualiRow';
  row.innerHTML=`
    <input type="number" min="1" class="qualiPosInput" value="${esc(String(nextPos))}" placeholder="Pos" style="max-width:72px">
    <select class="qualiDriverSelect" style="flex:1.6">${getDriverSelectOptions(driverId,seasonId)}</select>
    ${isMulti?`<select class="qualiClassSelect" style="max-width:120px">${getRaceClassSelectOptions(season,classId||getDriverClassInSeason(driverId,season))}</select>`:''}
    <input class="qualiTimeInput" value="${esc(time)}" placeholder="Tiempo (ej. 6.012)" style="max-width:130px">
    <button type="button" class="btn danger" style="padding:6px 9px" onclick="this.parentElement.remove()">×</button>
  `;
  list.appendChild(row);
}

function loadScheduleQualiParticipants(seasonId,round){
  const season=db.seasons.find(s=>s.id===seasonId);
  const ev=season?(getPendingRoundsForSeason(season).find(e=>Number(e.round)===Number(round))||getAutoNextRoundForSeason(season)):null;
  const list=document.getElementById('schedQualiList');
  if(!season||!list)return;
  const poolIds=(Array.isArray(ev?.confirmedDriverIds)&&ev.confirmedDriverIds.length)?ev.confirmedDriverIds:(season.driverIds||[]);
  list.innerHTML='';
  poolIds.forEach((did,idx)=>addScheduleQualiRow(season.id,did,idx+1,'',isMulticlassSeason(season)?getDriverClassInSeason(did,season):''));
}

async function saveScheduledRoundQualifying(seasonId,round){
  const season=db.seasons.find(s=>s.id===seasonId);
  if(!season)return;
  const isMulti=isMulticlassSeason(season);
  const rows=[...document.querySelectorAll('#schedQualiList .adminQualiRow')].map(row=>{
    const driverId=row.querySelector('.qualiDriverSelect')?.value||'';
    const position=Number(row.querySelector('.qualiPosInput')?.value)||0;
    const time=row.querySelector('.qualiTimeInput')?.value.trim()||'';
    const classId=isMulti?(row.querySelector('.qualiClassSelect')?.value||getDriverClassInSeason(driverId,season)):null;
    if(!driverId)return null;
    return {driverId,position,time,classId};
  }).filter(Boolean);
  if(!rows.length)return alert('Añade al menos un piloto con su posición de clasificación.');
  if(rows.some(r=>r.position<1))return alert('Cada piloto debe tener una posición válida (1 o mayor).');
  if(new Set(rows.map(r=>r.driverId)).size!==rows.length)return alert('No repitas un piloto en la clasificación.');
  rows.sort((a,b)=>a.position-b.position);

  const prevSchedule=JSON.parse(JSON.stringify(season.schedule||[]));
  const ev=ensureScheduleEntryForRound(season,round);
  if(!ev)return;
  ev.qualifying=rows;
  ev.qualifyingUpdatedAt=Date.now();
  const saved=await save();
  if(!saved){
    season.schedule=prevSchedule;
    cacheCurrentDb('rollback-quali');
    render();
    return;
  }
  closeModal();
  render();
}

async function clearScheduledRoundQualifying(seasonId,round){
  const season=db.seasons.find(s=>s.id===seasonId);
  const ev=(season?.schedule||[]).find(e=>Number(e.round)===Number(round));
  if(!season||!ev)return;
  const prevQ=ev.qualifying?[...ev.qualifying]:undefined;
  delete ev.qualifying;
  delete ev.qualifyingUpdatedAt;
  const saved=await save();
  if(!saved){
    if(prevQ)ev.qualifying=prevQ;
    cacheCurrentDb('rollback-quali');
    render();
    return;
  }
  closeModal();
  render();
}

function showSeasonRules(id){let s=db.seasons.find(x=>x.id===id);if(s)openModal(`<button class="close" onclick="closeModal()">×</button><div class="eyebrow">${esc(s.name)}</div><h2>Reglamento</h2><div class="rulesText">${esc(s.rules||s.desc||'No hay reglamento registrado.')}</div>`)}

function decorateSeasonsV04Cards(){
  document.querySelectorAll('#seasonsPublic>.card').forEach((card,i)=>{
    let s=card.dataset.seasonId?db.seasons.find(x=>x.id===card.dataset.seasonId):db.seasons[i];
    if(!s||card.querySelector('.seasonV04Meta'))return;
    card.insertAdjacentHTML('afterbegin',`<div class="seasonV04Meta">${s.image?`<img src="${esc(s.image)}" alt="${esc(s.name)}" loading="lazy" decoding="async" onerror="this.parentElement.style.display=\'none\'">`:''}</div>`);
    const archiveBtnHtml=isAdmin?`<button type="button" class="btn secondary ${s.archived?'seasonUnarchiveBtn':'seasonArchiveBtn'}" onclick="event.stopPropagation();toggleArchiveSeason('${esc(s.id)}')">${s.archived?'♻️ DESARCHIVAR':'📦 ARCHIVAR'}</button>`:'';
    card.insertAdjacentHTML('beforeend',`<div class="seasonCardActions"><button type="button" class="btn secondary rulesBtn" onclick="event.stopPropagation();showSeasonRules('${esc(s.id)}')">VER REGLAMENTO</button>${archiveBtnHtml}</div>`);
  });
}

function renderV04(a){
  const visible={admin:isSectionVisible('admin'),home:isSectionVisible('inicio'),seasons:isSectionVisible('temporadas'),champ:isSectionVisible('campeonato'),results:isSectionVisible('resultados'),tracks:isSectionVisible('pistas'),drivers:isSectionVisible('pilotos'),ranking:isSectionVisible('ranking'),competitive:isSectionVisible('competitiveCategories')};
  let seasonAdmin=visible.admin?document.getElementById('seasonName')?.closest('.admin'):null;if(seasonAdmin&&!document.getElementById('seasonRulesV04'))seasonAdmin.querySelector('.formrow')?.insertAdjacentHTML('beforeend','<input id="seasonRulesV04" placeholder="Reglamento"><label class="filePicker">📷 Foto oficial<input id="seasonImageV04" type="file" accept="image/*"></label>');
  if(visible.seasons)decorateSeasonsV04Cards();
  let champ=visible.champ?document.getElementById('champName')?.parentElement:null;if(champ&&a){let old=document.getElementById('champLeaderV04');if(old)old.remove();let lead=standings(a.id)[0],finished=isSeasonComplete(a.id);if(lead)champ.insertAdjacentHTML('beforeend',`<div id="champLeaderV04" class="champLeaderCard" onclick="profile('${lead.id}')">${avatar(lead,'avatar')}<div><span>${finished?'CAMPEÓN':'LÍDER DEL CAMPEONATO'}</span><b>${esc(lead.name)}</b></div></div>`)}
  renderNewsPortal();
  renderResultsForecast();
  if(visible.results)setResultsView(currentResultsView);
  renderScheduleAdmin();
  let duo=visible.ranking?document.getElementById('bestDuo'):null;if(duo){let b=calculateBestDuo(currentRankTab);duo.innerHTML=b?`<div class="bestDuoCard">${avatar(b.a,'avatar')}<b>${esc(b.a.name)} + ${esc(b.b.name)}</b>${avatar(b.b,'avatar')}<span>Mayor valoración estadística combinada según el rendimiento registrado${b.category==='general'?'.':` en ${esc(categoryLabel(b.category))}.`}</span></div>`:'<div class="empty">Datos insuficientes para calcular una dupla.</div>'}
  let records=visible.ranking?document.getElementById('hallRecords'):null;if(records)records.innerHTML=calculateHallRecords(currentRankTab).map(r=>{let valid=Number(r[2]||0)>0;return `<div class="recordCard"><span>${r[0]}</span><b>${esc(valid?r[1]?.name||'Sin marca':'Sin marca')}</b><strong>${valid?Number(r[2]):'—'}</strong>${valid&&r[3]?getCategoryBadge(r[3]):''}${valid&&r[4]?`<small>${esc(r[4])}</small>`:''}</div>`}).join('');
  renderCompetitiveCategories();
}

function calculateCategoryCompetitiveDifficulty(cat){
  let category=normalizeCategory(cat),
      label=categoryLabel(category),
      drivers=db.drivers.filter(d=>isDriverParticipatingInCategory(d.id,category)),
      races=db.races.filter(r=>normalizeCategory(r.category||getSeasonCategory(r.seasonId))===category),
      seasons=db.seasons.filter(s=>normalizeCategory(s.category)===category);

  if(!drivers.length){
    return {
      category,
      label,
      score: 1.0,
      driversCount: 0,
      racesCount: races.length,
      seasonsCount: seasons.length,
      uniqueWinners: 0,
      uniquePodiums: 0,
      avgTop3: 0,
      avgGroup: 0,
      topDrivers: [],
      explanation: `Actualmente no hay pilotos registrados en la categoría ${label}.`
    };
  }

  let driverCaliber=drivers.map(d=>{
    let catR=ratingFor(d,category),
        genR=ratingFor(d,'general'),
        catSt=categoryStatsFor(d,category),
        genSt=totalsFor(d);
    let effective=races.length>0?(catR*0.75+genR*0.25):(genR*0.82);
    return {d,catR,genR,effective,catSt,genSt};
  }).sort((a,b)=>b.effective-a.effective||b.genR-a.genR);

  let top3=driverCaliber.slice(0,3);
  let avgTop3=top3.reduce((s,x)=>s+x.effective,0)/Math.max(1,top3.length);
  let cTop=1.0+9.0*Math.min(1.0,avgTop3/70);

  let top5=driverCaliber.slice(0,5);
  let avgTop5=top5.reduce((s,x)=>s+x.effective,0)/Math.max(1,top5.length);
  let midCaliber=driverCaliber.filter(x=>x.effective>=20).length;
  let depthFactor=(avgTop5/55)*0.65+(Math.min(5,midCaliber)/5)*0.35;
  let cDepth=1.0+9.0*Math.min(1.0,depthFactor);

  let fieldFactor=Math.min(1.0,drivers.length/16);
  let cSize=1.0+9.0*fieldFactor;

  let uniqueWinners=new Set(races.flatMap(r=>normalizeRaceResults(r).filter(x=>x.position===1).map(x=>x.driverId))).size;
  let uniquePodiums=new Set(races.flatMap(r=>normalizeRaceResults(r).filter(x=>x.position<=3).map(x=>x.driverId))).size;
  let cResults=1.0;
  if(races.length>0){
    let parity=Math.min(1.0,uniqueWinners/Math.min(races.length,4));
    let volume=Math.min(1.0,races.length/6);
    cResults=1.0+9.0*(parity*0.5+volume*0.5);
  }else{
    cResults=1.0+9.0*Math.min(1.0,(avgTop3/100)*0.45);
  }

  let rawScore=cTop*0.30+cDepth*0.30+cSize*0.25+cResults*0.15;
  let score=Math.max(1.0,Math.min(10.0,Math.round(rawScore*10)/10));
  let avgGroup=Math.round(driverCaliber.reduce((s,x)=>s+(races.length?x.catR:x.genR),0)/drivers.length);

  let explanation='';
  if(races.length===0){
    explanation=`La categoría ${label} cuenta actualmente con ${drivers.length} pilotos inscritos y se encuentra en fase inicial sin carreras oficiales completadas. Su índice actual de ${score.toFixed(1)}/10 evalúa la experiencia general del grupo a la espera de sus primeros resultados oficiales en pista.`;
  }else if(score>=8.0){
    explanation=`La ${label} presenta una alta dificultad competitiva al concentrar ${drivers.length} pilotos participantes, una parrilla extensa y una sólida profundidad con ${uniqueWinners} ${uniqueWinners===1?'ganador diferente':'ganadores diferentes'} y múltiples aspirantes al podio en ${races.length} carreras oficiales disputadas.`;
  }else if(score>=6.5){
    explanation=`La ${label} presenta una notable exigencia en la lucha por el título con un grupo de punta de alto rating, aunque con una parrilla de ${drivers.length} pilotos donde la diferencia entre los líderes y el resto del grupo es más pronunciada.`;
  }else{
    explanation=`La ${label} presenta una dificultad moderada con ${drivers.length} pilotos participantes y un historial en desarrollo (${races.length} carrera${races.length===1?'':'s'} oficial${races.length===1?'':'es'}), con margen para una mayor paridad competitiva a medida que avance el campeonato.`;
  }

  return {
    category,
    label,
    score,
    driversCount:drivers.length,
    racesCount:races.length,
    seasonsCount:seasons.length,
    uniqueWinners,
    uniquePodiums,
    avgTop3:Math.round(avgTop3),
    avgGroup,
    topDrivers:driverCaliber.slice(0,4).map(x=>({driver:x.d,rating:Math.round(x.effective)})),
    explanation
  };
}

function renderCompetitiveCategories(){
  if(!isSectionVisible('competitiveCategories'))return;
  let target=document.getElementById('competitiveCategoriesList');
  if(!target)return;
  const curOrg=currentOrgId();
  const categories=getOrgCategoryObjects(curOrg,false).map(c=>c.id);
  let list=categories.map(calculateCategoryCompetitiveDifficulty).sort((a,b)=>b.score-a.score||b.driversCount-a.driversCount);
  const rankMedals=['🥇','🥈','🥉','4️⃣'];
  const rankLabels=['1.er Lugar · Máxima Dificultad','2.º Lugar · Alta Competitividad','3.er Lugar · Dificultad Moderada','4.º Lugar · Competitividad en desarrollo'];
  const catThemeClasses={GT:'theme-gt',GTP:'theme-gtp',LM_GYRO:'theme-lmgyro',PRO_AM:'theme-proam'};

  target.innerHTML=list.length?list.map((item,index)=>{
    const catObj=categoryObject(item.category);
    let medal=rankMedals[index]||`#${index+1}`;
    let rankText=rankLabels[index]||`Puesto ${index+1}`;
    let themeClass=catThemeClasses[item.category]||'';
    let pct=Math.min(100,Math.max(10,Math.round((item.score/10)*100)));
    let topPilotsHtml=item.topDrivers.length?`
      <div class="compTopDrivers">
        <span class="compSectionLabel">Pilotos de referencia:</span>
        <div class="compDriverPills">
          ${item.topDrivers.map(x=>`
            <div class="compDriverPill" onclick="profile('${x.driver.id}')" title="Ver perfil de ${esc(x.driver.name)}">
              ${avatar(x.driver,'avatar')}
              <b>${esc(x.driver.name)}</b>
              <span class="compRatingPill">Rating ${x.rating}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `:'';

    return `
      <article class="compCard dynamicCompCard ${themeClass}" style="${CategoriesLib.buildCategoryStyleVars(catObj)}">
        <div class="compCardHeader">
          <div class="compCardMeta">
            ${getCategoryBadge(item.category,{showOrg:curOrg==='ALL'})}
            <span class="compRankBadge">${medal} ${rankText}</span>
          </div>
          <h2 class="compCatTitle">${esc(item.label)}</h2>
        </div>

        <div class="compScoreBlock">
          <div class="compScoreInfo">
            <span class="compScoreLabel">DIFICULTAD COMPETITIVA</span>
            <div class="compScoreValue">
              <b>${item.score.toFixed(1)}</b><span>/10</span>
            </div>
          </div>
          <div class="compGaugeWrap">
            <div class="compGaugeTrack">
              <div class="compGaugeFill" style="width:${pct}%"></div>
            </div>
            <div class="compGaugeTicks">
              <span>1.0</span>
              <span>Dificultad evaluada: ${item.score.toFixed(1)}/10</span>
              <span>10.0</span>
            </div>
          </div>
        </div>

        <div class="compSummaryBlock">
          <span class="compSectionLabel">Resumen analítico:</span>
          <blockquote class="compSummaryQuote">
            “${esc(item.explanation)}”
          </blockquote>
        </div>

        <div class="compMetricsGrid">
          <div class="compMetricItem">
            <span>Pilotos participantes</span>
            <b>${item.driversCount}</b>
          </div>
          <div class="compMetricItem">
            <span>Carreras oficiales</span>
            <b>${item.racesCount}</b>
          </div>
          <div class="compMetricItem">
            <span>Ganadores distintos</span>
            <b>${item.uniqueWinners?item.uniqueWinners:(item.racesCount?'1':'—')}</b>
          </div>
          <div class="compMetricItem">
            <span>Rating promedio grupo</span>
            <b>${item.avgGroup} pts</b>
          </div>
        </div>

        ${topPilotsHtml}
      </article>
    `;
  }).join(''):'<div class="empty">No hay categorías activas registradas.</div>';
}

const profileV03=profile;profile=function(id){profileV03(id);enhanceDriverProfileV04(id)};
const showTeamProfileV03=showTeamProfile;showTeamProfile=function(id){showTeamProfileV03(id);let box=document.querySelector('#modal .modalbox');let title=[...box.querySelectorAll('h3')].find(x=>x.textContent.toLowerCase().includes('rivalidad'));if(title&&!box.querySelector('.rivalryExplanation'))title.insertAdjacentHTML('afterend',`<p class="rivalryExplanation">${esc(getTeamPerformanceExplanation(id))}</p>`)};
renderChampRounds=function(seasonId){
  if(!isSectionVisible('campeonato'))return;
  let season=db.seasons.find(s=>s.id===seasonId),chronological=db.races.filter(r=>r.seasonId===seasonId).slice().sort((x,y)=>String(x.date).localeCompare(String(y.date))),el=document.getElementById('champRounds');if(!el)return;
  let completed=chronological.slice().reverse().map((r,index)=>{let res=normalizeRaceResults(r),winner=res.find(x=>x.position===1),track=db.tracks.find(t=>t.id===r.trackId),round=r.round||chronological.length-index;return `<div class="card roundCard"><div class="roundTrack">${track?.image?`<img src="${esc(track.image)}" alt="${esc(track.name)}">`:'<div class="trackFallback">🏁</div>'}<div><span class="eyebrow">RONDA ${round} · OFICIAL</span><h3>${esc(track?.name||r.name)}</h3>${getCategoryBadge(r.category||getSeasonCategory(r.seasonId))}<div class="muted small">${fmt(r.date)} · Ganador: ${esc(driver(winner?.driverId)?.name||'—')}</div></div></div><button class="btn secondary" onclick="showRaceResult('${r.id}')">Ver resultado</button></div>`}).join('');
  let future=getPendingRoundsForSeason(season).map(e=>{let track=db.tracks.find(t=>t.id===e.trackId);return `<div class="card roundCard upcoming"><div class="roundTrack">${track?.image?`<img src="${esc(track.image)}" alt="${esc(track.name)}">`:'<div class="trackFallback">🏁</div>'}<div><span class="eyebrow">RONDA ${e.round} · PRÓXIMA AUTOMÁTICA</span><h3>${esc(track?.name||'Circuito por confirmar')}</h3>${getCategoryBadge(e.category||season.category)}<div class="muted small">${e.date?fmt(e.date)+' · ':''}Próxima carrera</div></div></div></div>`}).join('');
  el.innerHTML=future+completed||'<div class="empty">Todavía no hay rondas registradas.</div>';
};

function applyTheme(){
  if(typeof document!=='undefined'&&document.body){
    document.body.classList.remove('dark-theme');
  }
  if(typeof localStorage!=='undefined'){
    localStorage.setItem('racecore_theme','apex');
  }
}
function toggleTheme(){}
applyTheme();
db.races=db.races.map((r,i)=>{let seasonId=r.seasonId||db.seasons[0]?.id,raceId=r.id||('r'+Date.now()+i),season=db.seasons.find(s=>s.id===seasonId),category=normalizeCategory(season?.category||r.category||'GT'),trackId=r.trackId||'';let results=(r.results||r.grid||[]).map((x,j)=>{let obj=typeof x==='string'?{driverId:x,position:j+1,pole:false,fast:false}:x;let position=Number(obj.position)||j+1;return {...obj,driverId:obj.driverId,position,pole:!!obj.pole,fast:!!obj.fast,points:pointsForPosition(position,!!obj.pole,!!obj.fast),laps:obj.laps??r.laps??'',time:obj.time??'',category,seasonId,raceId,trackId}});return {...r,id:raceId,seasonId,category,trackId,results};});cacheCurrentDb('startup');render();addGridRow();show('inicio');maybeFinishInitialLoad();
