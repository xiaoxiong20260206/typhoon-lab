import {simulate,DEFAULT_ENV,SCENARIOS} from './model.js?v=b55dcb9a169f';
import {summaryName,displayName,asymmetry,formatWind} from './rules.js?v=b55dcb9a169f';
import {makeLandTest} from './geo.js?v=b55dcb9a169f';
import {experimentNames,localizeNames} from './names.js?v=b55dcb9a169f';
import {PacificMap} from './map.js?v=b55dcb9a169f';
import {$,updatePanels,renderNames,toast} from './panels.js?v=b55dcb9a169f';
import {bindForge} from './forge.js?v=b55dcb9a169f';
import {bindStormLibrary} from './library.js?v=b55dcb9a169f';
import {StormSound,audioPreference,SOUND_BEDS,SOUND_SPOTS} from './sound.js?v=b55dcb9a169f';
import {initShell} from './shell.js?v=b55dcb9a169f';
import {loadSession,saveSession,storageAvailable,serializeSession,mergeSession,mergeSessionChanges} from './history.js?v=b55dcb9a169f';
import {cleanCustomName,isCustomNameTaken,nextCustomName} from './naming.js?v=b55dcb9a169f';
import {bindJapanDemo,japanRenderStorm,JAPAN_SITES,DEMO_END} from './japan-demo.js?v=b55dcb9a169f';
import {makeCityDemo} from './collapse.js?v=b55dcb9a169f';
import {sourceLabel,SOURCE_TYPES} from './provenance.js?v=b55dcb9a169f';
import {fetchWithin,lastIndexMatching} from './compat.js?v=b55dcb9a169f';

const savedSession=loadSession();
let storageReady=storageAvailable();
const assetVersion=new URL(import.meta.url).searchParams.get('v')||'';
if(assetVersion)$('buildTag').title=`资源缓存版本 ${assetVersion}`;
const state={scenario:['recurve','landfall','ocean'].includes(savedSession?.scenario)?savedSession.scenario:'recurve',env:{...DEFAULT_ENV,...savedSession?.env},seeds:[],history:savedSession?.history||[],activeHistory:new Set(savedSession?.activeHistory||[]),activeOfficial:new Set(savedSession?.activeOfficial||[]),visibleStorms:savedSession?.visibleStorms==null?null:new Set(savedSession.visibleStorms),hour:savedSession?.hour??48,selected:1,playing:false,speed:4};
let map,run,names,officialStorms=[],isLand,forge,library,last=0,animationTime=0,lastPaint=0;
let theater=null,shell;const sound=new StormSound();
let soundWanted=audioPreference('master');
let activation,audioFailed=false;
function syncSoundControls(){
  const label=!soundWanted?'开启声音':activation?'声音加载中 · 可关闭':audioFailed?'声音不可用 · 点击重试':!sound.enabled?'声音待播放 · 点击启用':sound.buffers.size<SOUND_TOTAL?'关闭声音 · 部分素材缺失':'关闭声音';
  for(const id of ['soundButton','siteSound']){
    const button=$(id);
    if(button.textContent!==label)button.textContent=label;
    if(button.getAttribute('aria-pressed')!==String(soundWanted))button.setAttribute('aria-pressed',String(soundWanted));
  }
}
const SOUND_TOTAL=SOUND_BEDS.length+SOUND_SPOTS.length;
let baseline,pendingRestore;
function updateComparison(storm,hour){
  const seed=state.seeds.find(item=>item.sourceId===storm?.sourceId);
  const eligible=storm?.sourceType===SOURCE_TYPES.SYNTHETIC&&seed;
  $('captureBaseline').disabled=!eligible;
  if(!$('experimentCompare').open)return;
  const same=eligible&&baseline?.scenario===state.scenario&&baseline.seed===JSON.stringify(seed);
  const original=same?baseline.track[hour]:null;
  $('comparisonTable').hidden=!original;
  $('comparisonContext').textContent=!eligible?'请选择教育模型风暴。':!baseline?'尚未记录基线。':!original?'请选择记录基线时的风暴与时段，或重新记录。':
    `+${hour} h · 基线：海温 ${baseline.env.sst}°C / 风切变 ${baseline.env.shear} m/s / 规模 ${baseline.env.size} / 冷空气 ${baseline.env.cold}%`;
  if(!original)return;
  const rows=[['持续风速 (m/s)',original.wind.toFixed(1),storm.wind.toFixed(1)],['中心气压 (hPa)',original.pressure,storm.pressure],['当前峰值 (m/s)',original.peak.toFixed(1),storm.peak.toFixed(1)]];
  $('comparisonRows').replaceChildren(...rows.map(row=>{
    const tr=document.createElement('tr');
    row.forEach((value,index)=>{const cell=document.createElement(index?'td':'th');if(!index)cell.scope='row';cell.textContent=value;tr.append(cell);});
    return tr;
  }));
}
const endHour=()=>run.frames.length-1;
function applySeeds(){
  const preset=SCENARIOS[state.scenario];
  state.seeds=[{sourceId:'base',lon:preset.lon,lat:preset.lat},
    ...state.history.filter(entry=>state.activeHistory.has(entry.id)).map(entry=>({...entry.seed,sourceId:entry.id})),
    ...officialStorms.filter(storm=>state.activeOfficial.has(storm.id)&&storm.points).map(storm=>({sourceId:'official:'+storm.id,kind:'official',official:storm}))];
  if(state.visibleStorms){
    const keys=new Set(state.seeds.map(seed=>seed.sourceId));
    for(const id of state.activeOfficial)keys.add('official:'+id);
    for(const key of state.visibleStorms)if(!keys.has(key))state.visibleStorms.delete(key);
    if(!state.visibleStorms.size&&keys.size)state.visibleStorms.add(state.seeds[0].sourceId);
  }
  if(!state.visibleStorms){
    state.visibleStorms=new Set(state.seeds.filter(seed=>seed.kind!=='official').map(seed=>seed.sourceId));
    if(!state.visibleStorms.size&&state.seeds.length)state.visibleStorms.add(state.seeds[0].sourceId);
  }
}
function sessionSnapshot(){
  const savedHour=pendingRestore&&pendingRestore.roster===state.activeOfficial&&!state.playing&&state.hour===pendingRestore.firstHour
    ?pendingRestore.restoreHour:state.hour;
  const selectedSource=pendingRestore?.selectedSource||selectedSourceId()||'base';
  return {version:1,scenario:state.scenario,env:state.env,hour:Math.floor(savedHour),selectedSource,history:state.history,activeHistory:[...state.activeHistory],activeOfficial:[...state.activeOfficial],visibleStorms:state.visibleStorms===null?null:[...state.visibleStorms]};
}
let lastSavedLocal;
function persist(quiet=false){
  const snapshot=sessionSnapshot(),stored=loadSession();
  const saved=saveSession(mergeSessionChanges(lastSavedLocal,snapshot,stored));
  if(saved)lastSavedLocal=structuredClone(snapshot);
  if(storageReady!==saved){storageReady=saved;updateLibrary();}
  if(!saved&&!quiet)toast('当前浏览器无法自动保存历史创建，模拟仍可继续使用。');
  return saved;
}
let persistTimer=0;
function schedulePersist(){clearTimeout(persistTimer);persistTimer=setTimeout(()=>persist(true),250);}
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const tablet=/iPad/.test(navigator.userAgent)||(/Mac/.test(navigator.platform)&&navigator.maxTouchPoints>1);
const touchDevice=tablet||/iPhone|iPod|Android/.test(navigator.userAgent)||matchMedia('(pointer: coarse)').matches;
const asset=path=>assetVersion?path+'?v='+encodeURIComponent(assetVersion):path;
function get(path,timeout=60000){
  return fetchWithin(asset(path),timeout,async response=>{
  if(!response.ok)throw Object.assign(Error(path+' 加载失败：'+response.status),{status:response.status});
  return response.json();
  });
}
let catalogRequest;
function loadCatalog(){
  return catalogRequest??=Promise.all([get('assets/official-index.json').catch(error=>{
    if(error.status!==404)throw error;
    return get('assets/official-storms.json');
  }),get('assets/official-name-translations.json')])
    .then(([officialData,translations])=>{
      if(officialData?.version!==1||!Array.isArray(officialData.storms)||officialData.count!==officialData.storms.length||
         translations?.version!==1||translations.count!==Object.keys(translations.names).length)throw Error('官方数据不完整');
      officialStorms=officialData.storms.map(storm=>({...storm,nameZh:storm.nameZh||translations.names[storm.name]||storm.name}));
      updateLibrary();
    }).catch(error=>{catalogRequest=null;throw error;});
}
const trackRequests=new Map();
async function loadOfficial(id){
  await loadCatalog();
  const storm=officialStorms.find(item=>item.id===id);
  if(!storm||storm.points)return storm;
  const {decade}=storm;
  if(!trackRequests.has(decade))trackRequests.set(decade,get(`assets/official-tracks/${decade}.json`).catch(error=>{
    trackRequests.delete(decade);throw error;
  }));
  const tracks=await trackRequests.get(decade);
  if(!Array.isArray(tracks[id])||!tracks[id].length)throw Error('缺少历史轨迹');
  storm.points=tracks[id];
  return storm;
}
async function init(){
  shell=initShell({select:selectStorm});
  const view=new URLSearchParams(location.search).get('view');
  const use3D=view==='3d'||(view!=='2d'&&!touchDevice);
  const landPath=touchDevice?'assets/land-pacific.json':'assets/land.json';
  const landRequest=get(landPath).catch(error=>{
    if(!touchDevice||error.status!==404)throw error;
    return get('assets/land.json');
  }),nameRequest=get('assets/names.json');
  const [land,nameData]=await Promise.all([landRequest,nameRequest]);
  if(nameData.names.length!==140||!land.polygons.length)throw Error('本地数据不完整');
  names=experimentNames(localizeNames(nameData));isLand=makeLandTest(land.polygons);
  map=new PacificMap($('mapCanvas'),land.polygons,isLand);
  map.lightweight=touchDevice;
  map.landSourceIds=land.sourceIds;
  map.models={relief:asset('assets/relief.jpg')};
  map.onCreate=(lon,lat)=>{if(forge?.picking){setCreating(false);forge.locate(lon,lat);}else createAt(lon,lat);};map.onSelect=selectStorm;
  const restoreHour=state.hour;
  applySeeds();
  restoreSelectedSource(savedSession?.selectedSource);
  rebuild();bind();
  map.resize();
  if(!use3D)set3D(false);
  $('loadState').hidden=true;
  requestAnimationFrame(tick);
  // Read-only diagnostics for reproducible local verification, no simulation mutations exposed.
  Object.defineProperty(window,'typhoonLab',{value:{get state(){return structuredClone(state);},get frame(){return structuredClone(run.frames[Math.floor(state.hour)]);},get events(){return structuredClone(run.events);},get names(){return names.map(n=>({...n}));},get map(){return {width:map.width,height:map.height,zoom:map.zoom,layers:{...map.layers},visibleStorms:map.frame?.storms.length??0};},project3D(lon,lat){return theater?.screen(lon,lat);},get theater(){return theater?.diagnostics||{active:false};},get sound(){return sound.diagnostics;}}});
  pendingRestore=state.activeOfficial.size?{roster:state.activeOfficial,restoreHour,firstHour:state.hour,
    selectedSource:savedSession?.selectedSource?.startsWith('official:')?savedSession.selectedSource:null}:null;
  lastSavedLocal=structuredClone(sessionSnapshot());
  const flushSession=()=>{
    clearTimeout(persistTimer);
    if(JSON.stringify(sessionSnapshot())!==JSON.stringify(lastSavedLocal))persist(true);
  };
  window.addEventListener('pagehide',event=>{flushSession();if(!event.persisted)sound.disable();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flushSession();});
  requestAnimationFrame(()=>setTimeout(()=>{
    if(use3D&&!theaterInit)void initTheater();
    if(pendingRestore&&pendingRestore.roster===state.activeOfficial)void restoreOfficial(pendingRestore);
  },0));
}
async function restoreOfficial({roster,restoreHour,firstHour}){
  const restored=await Promise.allSettled([...roster].map(async id=>({id,storm:await loadOfficial(id)})));
  if(roster!==state.activeOfficial)return;
  const selected=pendingRestore?.selectedSource||selectedSourceId();
  pendingRestore=null;
  for(const result of restored){
    if(result.status==='fulfilled'&&!result.value.storm){
      roster.delete(result.value.id);state.visibleStorms?.delete('official:'+result.value.id);
    }
  }
  if(!state.playing&&state.hour===firstHour)state.hour=restoreHour;
  applySeeds();restoreSelectedSource(selected);rebuild();
  if(restored.some(result=>result.status==='rejected'))toast('部分历史轨迹未能加载；原选择已保留，可重新打开页面重试。');
}
let theaterInit;
function loadTheaterAssets(){
  return Promise.all([
    import('./theater.js?v=b55dcb9a169f'),
    get('assets/models.json',touchDevice?5500:60000).catch(()=>({})),
    new Promise((resolve,reject)=>{
      if(window.THREE){resolve();return;}
      const script=document.createElement('script');
      script.async=true;script.fetchPriority='low';
      const timer=setTimeout(()=>{script.remove();reject(Error('3D 引擎加载超时'));},45000);
      script.onload=()=>{clearTimeout(timer);resolve();};
      script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error('3D 引擎未加载'));};
      script.src=asset('assets/vendor/three.min.js');
      document.head.append(script);
    })
  ]);
}
function initTheater(activate=true){
  return theaterInit??=createTheater(loadTheaterAssets(),activate).finally(()=>{if(!theater)theaterInit=null;});
}
async function createTheater(assets3D,activate){
  try{
    const [{StormTheater},models]=await assets3D;
    Object.assign(map.models,models);
    theater=new StormTheater($('sceneCanvas'),map,map.polygons,message=>{set3D(false);$('renderToggle').disabled=true;toast(message);});
    if(touchDevice)$('quality').value='low';
    $('renderToggle').disabled=false;
    theater.game.sound=sound;
    theater.onGameMessage=message=>updateGameHud(message);map.onDraw=()=>theater.sync();set3D(activate);
    get('assets/city-detail.json').then(detail=>{map.models.city=detail;}).catch(()=>{});
  }
  catch(error){console.warn('3D unavailable:',error.message);set3D(false);$('renderToggle').disabled=true;$('renderToggle').textContent='二维 · 3D 未就绪';toast('3D 未能加载，可从情景入口重试；二维模拟仍可使用。');}
}
function set3D(active){
  map.render3D=active;
  theater?.setActive(active);$('sceneCanvas').hidden=!active;$('sceneLabels').hidden=!active;
  $('mapStage').classList.toggle('three-active',active);$('mapCanvas').tabIndex=active?-1:0;
  $('renderToggle').textContent=active?'3D / 切换二维':'开启 3D';$('renderToggle').setAttribute('aria-pressed',String(active));
  $('quality').disabled=!active;document.querySelectorAll('[data-view]').forEach(b=>b.disabled=!active);refresh();
  $('cameraSelect').disabled=!active;
}
function updateGameHud(){
  const g=theater.game,hud=$('gameHud');
  if(g.active){
    if(hud.hidden){
      g.resume=state.playing;state.playing=false;updatePlayback();
      hud.hidden=false;document.body.classList.add('game-active');$('menuToggle').focus({preventScroll:true});
    }
    if(!g.play||document.hidden)g.flashTime=null;
    if(g.flashTime&&performance.now()/1000-g.flashTime>1.6){
      if(sound.enabled)sound.thunder();g.flashTime=null;
    }
    syncSoundControls();
    sound.update({wind:g.wind||0,status:'tropical',pan:g.pan,rain:g.rain||0,city:g.city,coast:g.coast,splash:g.splash,swell:g.swell,indoors:g.cam===6,narrating:g.narrating,impacts:g.impacts,area:g.region||g.coord,series:g.data,hour:g.hour},'follow',g.play);
  }else{
    hud.hidden=true;document.body.classList.remove('game-active');
    state.playing=g.resume;updatePlayback();$('gameButton').focus();
  }
}
function rebuild(){
  run=simulate({scenario:state.scenario,env:state.env,seeds:state.seeds,names,isLand});
  state.hour=Math.min(state.hour,endHour());
  map.run=run;map.weather.rain.clear();refresh();
}
function refresh(){
  const hour=Math.floor(state.hour),fullFrame=run.frames[hour];
  const visibleSet=state.visibleStorms||new Set(fullFrame.storms.map(storm=>storm.sourceId));
  const visible=fullFrame.storms.filter(storm=>visibleSet.has(storm.sourceId));
  // A saved display selection is a strict allow-list. Never re-add another system
  // just because the selected storm has not been born at the replayed hour.
  if(visible.length&&!visible.some(s=>s.id===state.selected))state.selected=visible[0].id;
  map.frame=visible.length===fullFrame.storms.length?fullFrame:{...fullFrame,storms:visible};map.selected=state.selected;
  updatePanels(run,hour,state.selected,selectStorm);
  shell?.update(map.frame,state.selected);
  const count=fullFrame.storms.filter(s=>s.name&&!s.custom&&!s.official).length;
  $('nextName').textContent=`下一名：${names[count%names.length].cn} · 第 ${Math.floor(count/names.length)+1} 轮`;
  $('undoButton').hidden=!state.history.some(entry=>state.activeHistory.has(entry.id));
  const selected=fullFrame.storms.find(s=>s.id===state.selected)||fullFrame.storms[0];
  updateComparison(selected,hour);
  $('cinemaReadout').textContent=`${summaryName(selected)} · ${sourceLabel(selected)} · ${selected.officialEnded?'—':formatWind(selected.wind,selected.infinite)} m/s · ${selected.pressure??'—'} hPa`;
  $('theaterCaption').querySelector('strong').textContent=selected.status==='dissipated'?'风暴终将归于平静。':selected.status==='extratropical'?'在北方，成为另一种风暴。':'走近风暴的中心。';
  map.draw();lastPaint=performance.now();updatePlayback();
  updateLibrary();
}
function stormForHistory(historyId,frame=run.frames[Math.floor(state.hour)]){
  const index=state.seeds.findIndex(seed=>seed.sourceId===historyId);
  return index>=0?frame.storms.find(storm=>storm.id===index+1)||null:null;
}
function updateLibrary(){
  if(!library)return;
  const fullFrame=run.frames[Math.floor(state.hour)],roster=run.frames[endHour()].storms;
  library.update({
    storms:roster,
    activeNowIds:new Set(fullFrame.storms.map(storm=>storm.sourceId)),
    hour:Math.floor(state.hour),
    visibleIds:state.visibleStorms?new Set(state.visibleStorms):new Set(roster.map(storm=>storm.sourceId)),
    selectedId:state.selected,
    history:state.history,
    activeHistory:state.activeHistory,
    officialStorms,
    activeOfficial:state.activeOfficial,
    storageReady
  });
}
function selectStorm(id){
  let storm=run.frames[Math.floor(state.hour)].storms.find(item=>item.id===id);
  if(!storm){
    const known=run.frames[endHour()].storms.find(item=>item.id===id);
    if(known)state.hour=Math.min(endHour(),Math.max(0,known.bornAt));
    storm=run.frames[Math.floor(state.hour)].storms.find(item=>item.id===id);
  }
  if(!storm)return;
  if(pendingRestore)pendingRestore.selectedSource=null;
  if(state.visibleStorms&&!state.visibleStorms.has(storm.sourceId)){
    state.visibleStorms.add(storm.sourceId);persist(true);
  }
  state.selected=id;sound.cue();refresh();schedulePersist();
}
function selectedSourceId(){
  return run.frames[Math.floor(state.hour)].storms.find(storm=>storm.id===state.selected)?.sourceId||null;
}
function restoreSelectedSource(sourceId){
  const index=state.seeds.findIndex(seed=>seed.sourceId===sourceId);
  state.selected=index>=0?index+1:1;
}
function toggleHistory(id,active){
  const sourceId=selectedSourceId();
  if(active)state.activeHistory.add(id);else state.activeHistory.delete(id);
  if(!active)state.visibleStorms?.delete(id);
  applySeeds();restoreSelectedSource(sourceId);state.playing=false;rebuild();persist();
  const entry=state.history.find(item=>item.id===id);
  toast(active?`已加入实验：+${entry.seed.bornAt}h 创建的系统。是否上屏请在「演示筛选」中单独选择。`:'已移出实验，历史创建仍保留在本浏览器。');
  return true;
}
async function toggleOfficial(id,active){
  let storm=officialStorms.find(item=>item.id===id);
  const roster=state.activeOfficial;
  if(active){
    try{storm=await loadOfficial(id);}catch{toast('历史轨迹加载失败，请重试。');return false;}
    if(roster!==state.activeOfficial)return false;
  }
  if(!storm)return false;
  const sourceId=selectedSourceId();
  if(active)state.activeOfficial.add(id);else state.activeOfficial.delete(id);
  if(!active)state.visibleStorms?.delete('official:'+id);
  applySeeds();restoreSelectedSource(sourceId);state.playing=false;rebuild();persist();
  toast(active?'已加入实验：官方台风「'+(storm.nameZh||storm.name)+' / '+storm.name+'」；是否上屏请在「演示筛选」中单独选择。':'已移出实验；官方资料仍保留在台风库。');
  return true;
}
function renameHistory(id,value){
  const entry=state.history.find(item=>item.id===id),name=cleanCustomName(value);
  if(!entry)return {ok:false,error:'这个台风已经不在历史中。'};
  if(!name)return {ok:false,error:'名称不能为空，请填写 1–20 个字符。'};
  if(isCustomNameTaken(name,state.history,id))return {ok:false,error:'这个名称已经被另一个自建台风使用。'};
  const previous=cleanCustomName(entry.seed.customName);
  if(previous===name)return {ok:true,name};
  const sourceId=selectedSourceId();
  entry.seed.customName=name;applySeeds();restoreSelectedSource(sourceId);
  if(state.activeHistory.has(id)){state.playing=false;rebuild();}else refresh();
  const saved=persist(true);toast(`名称已改为「${name}」${saved?'，并自动保存。':'，但当前浏览器未能保存。'}`);
  return {ok:true,name};
}
function deleteHistory(id){
  const index=state.history.findIndex(item=>item.id===id);
  if(index<0)return false;
  const sourceId=selectedSourceId(),[entry]=state.history.splice(index,1);
  state.activeHistory.delete(id);state.visibleStorms?.delete(id);applySeeds();restoreSelectedSource(sourceId);
  state.playing=false;rebuild();persist();
  toast(`已删除自建台风「${cleanCustomName(entry.seed.customName)||'未命名'}」。历史记录已同步移除。`);
  return true;
}
function exportHistoryBackup(){
  const saved=persist(true)?loadSession():null;
  const snapshot=saved||sessionSnapshot();
  const content=serializeSession(snapshot),count=snapshot.history.length;
  toast(`已导出 ${count} 个自建台风与当前实验选择的本地备份。`);
  return {content,count};
}
async function importHistoryBackup(content){
  const merged=mergeSession(sessionSnapshot(),content);
  if(!merged){
    toast('无法识别这个备份文件；现有记录没有改变。');
    return false;
  }
  let official;
  try{official=await Promise.all(merged.session.activeOfficial.map(loadOfficial));}
  catch{toast('历史轨迹暂时无法加载，备份未写入；请重试。');return false;}
  state.history=merged.session.history;
  state.activeHistory=new Set(merged.session.activeHistory);
  state.activeOfficial=new Set(official.filter(Boolean).map(storm=>storm.id));
  applySeeds();restoreSelectedSource(selectedSourceId());state.playing=false;rebuild();persist(true);
  toast(`备份已恢复：读取 ${merged.imported} 个自建台风，新增 ${merged.added} 个；原有记录未被删除。`);
  return true;
}
function showAllStorms(){
  const frame=run.frames[Math.floor(state.hour)];
  state.visibleStorms=new Set(frame.storms.map(storm=>storm.sourceId));refresh();persist();
}
function showCurrentStorm(){
  const frame=run.frames[Math.floor(state.hour)],storm=frame.storms.find(item=>item.id===state.selected);
  if(!storm)return;
  state.visibleStorms=new Set([storm.sourceId]);refresh();persist();
}
function toggleStormVisibility(sourceId,visible){
  const frame=run.frames[Math.floor(state.hour)];
  if(!state.visibleStorms)state.visibleStorms=new Set(frame.storms.map(storm=>storm.sourceId));
  if(!visible&&state.visibleStorms.size<=1){toast('地图至少保留一个展示系统；可切换当前系统后再隐藏它。');refresh();return false;}
  if(visible)state.visibleStorms.add(sourceId);else state.visibleStorms.delete(sourceId);
  if(!visible&&!state.visibleStorms.has(frame.storms.find(storm=>storm.id===state.selected)?.sourceId)){
    const next=frame.storms.find(storm=>state.visibleStorms.has(storm.sourceId));
    if(next)state.selected=next.id;
  }
  refresh();persist();return true;
}
function updatePlayback(){
  if(theater?.game.active&&!$('gameHud').hidden)return updateGameHud();
  const timeline=$('timeline'),span=Math.max(1,endHour());
  timeline.style.setProperty('--timeline-progress',`${Math.min(100,Math.max(0,state.hour/span*100))}%`);
  $('playButton').textContent=state.playing?'Ⅱ':'▶';
  $('playButton').setAttribute('aria-label',state.playing?'暂停模拟':'播放模拟');
  $('mapStatus').textContent=state.playing?'正在演化':state.hour===0?'等待生成':'暂停 · 可自由探索';
  sound.update(run.frames[Math.floor(state.hour)].storms.find(s=>s.id===state.selected),theater?.active?theater.mode:'overview',state.playing);
}
function togglePlay(){
  if(state.hour>=endHour()){state.hour=0;refresh();}
  state.playing=!state.playing;updatePlayback();
}
function setCreating(active){
  if(!active&&forge)forge.picking=false;
  map.creating=active;$('mapCanvas').classList.toggle('creating',active);$('createButton').classList.toggle('active',active);
  $('mapStage').classList.toggle('creating',active);
  $('createButton').textContent=active?'取消生成 · 点击地图落点':'＋ 在海面生成扰动';
  $('mapHint').textContent=active?'请点击 5°N—28°N 的西北太平洋海面':'点击系统查看 · 滚轮缩放 · 拖动调整视角';
}
function createAt(lon,lat,options={}){
  const infinite=options.infinite===true,wind=infinite?75:(options.wind??9),size=options.size??state.env.size,sst=options.sst??state.env.sst,shear=options.shear??state.env.shear;
  let customName=options.nameMode==='auto'?'':cleanCustomName(options.customName);
  if(![lon,lat,wind,size,sst,shear].every(Number.isFinite)||lon<110||lon>165||lat<5||lat>28||wind<1||wind>75||size<.6||size>2||sst<24||sst>32||shear<0||shear>30){toast('请填写有效的海洋位置、风速、海温与风切变。');return false;}
  if(isLand(lon,lat)){toast('系统需要在海面生成，请选择海洋位置。');return false;}
  if(options.nameMode!=='auto'){
    customName=customName||nextCustomName(state.history);
    if(isCustomNameTaken(customName,state.history)){toast('这个名称已经属于另一个自建台风，请换一个名称。');return false;}
  }
  state.hour=Math.floor(state.hour);
  const seed={lon,lat,wind,infinite,size,sst,shear,scenario:options.scenario||state.scenario,bornAt:state.hour,customName:customName||undefined};
  const entry={id:`h${Date.now().toString(36)}${Math.random().toString(36).slice(2,6)}`,seed,createdAt:Date.now()};
  if(pendingRestore)pendingRestore.selectedSource=null;
  state.history.push(entry);state.activeHistory.add(entry.id);if(state.visibleStorms)state.visibleStorms.add(entry.id);applySeeds();
  restoreSelectedSource(entry.id);state.playing=false;setCreating(false);rebuild();
  const s=map.frame.storms.find(s=>s.id===state.selected);
  const saved=persist();
  toast(`已在 +${state.hour}h 创建系统 #${s.id}：${s.name?.cn||`${s.invest} · 未命名`}。${saved?'已自动保存。':'本浏览器暂不能自动保存。'}${state.seeds.length>24?'系统较多，绘制可能变慢。':''}`);
  return true;
}
function bind(){
  $('experimentCompare').addEventListener('toggle',()=>{if($('experimentCompare').open)refresh();});
  $('captureBaseline').onclick=()=>{
    const storm=run.frames[Math.floor(state.hour)].storms.find(item=>item.id===state.selected);
    if(storm?.sourceType!==SOURCE_TYPES.SYNTHETIC)return;
    baseline={scenario:state.scenario,seed:JSON.stringify(state.seeds.find(seed=>seed.sourceId===storm.sourceId)),env:{...state.env},
      track:run.frames.map(frame=>frame.storms.find(item=>item.sourceId===storm.sourceId))};
    updateComparison(storm,Math.floor(state.hour));
  };
  library=bindStormLibrary({
    loadCatalog,
    onVisibility:toggleStormVisibility,
    onSelect:selectStorm,
    onHistory:toggleHistory,
    onOfficial:toggleOfficial,
    onRename:renameHistory,
    onDelete:deleteHistory,
    onExport:exportHistoryBackup,
    onImport:importHistoryBackup,
    onShowAll:showAllStorms,
    onShowCurrent:showCurrentStorm,
    onCreate:()=>$('forgeButton').click(),
    getStorm:id=>stormForHistory(id)
  });
  document.addEventListener('lab:panel-open',refresh);
  forge=bindForge({create:createAt,onOpen:()=>{state.playing=false;setCreating(false);updatePlayback();return {scenario:state.scenario,env:state.env,hour:state.hour,history:state.history,nextName:nextCustomName(state.history)};},onPick:()=>{setCreating(true);if(theater?.active)theater.setMode('overview');$(theater?.active?'sceneCanvas':'mapCanvas').focus();}});
  $('renderToggle').addEventListener('click',async()=>{
    if(theater)set3D(!theater.active);
    else{await initTheater();if(theater&&!theater.failed&&!theater.active)set3D(true);}
  });
  document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{theater?.setMode(button.dataset.view);document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',String(b===button));});sound.cue();updatePlayback();}));
  if(!document.body.classList.contains('immersive'))$('forgeButton').after($('gameButton'));
  const scenes={
    japan:['2019278N16165',139.75,35.62,2019],faxai:['CMA-2762474',139.75,35.62,2019],
    shanghai:['2024253N11148',121.49,31.24,2024],infa:['2021197N17135',121.49,31.24,2021]
  };
  let siteRequest=0;
  let returnToJapan2D=false;
  let returnToCity2D=false;
  const feedback=$('siteFeedback'),message=$('siteFeedbackText'),retry=$('siteRetry');
  function hideSiteFeedback(){feedback.hidden=true;retry.onclick=null;}
  async function requestSite(label,action){
    const request=++siteRequest;
    feedback.hidden=false;retry.hidden=true;retry.onclick=null;$('site2DExample').hidden=true;
    message.textContent=`正在准备${label}…`;
    try{
      await action(()=>request===siteRequest);
      if(request===siteRequest)hideSiteFeedback();
    }catch(error){
      if(request!==siteRequest)return;
      message.textContent=error.message;$('site2DExample').hidden=false;
      retry.hidden=false;retry.onclick=()=>requestSite(label,action);
    }
  }
  $('siteDismiss').onclick=()=>{siteRequest++;hideSiteFeedback();};
  function ensureScene(){
    const verify=()=>{if(!theater||theater.failed)throw Error('三维现场未能开启。可重试，或查看日本二维情景。');};
    if(!theater)return initTheater(false).then(verify);
    verify();
  }
  const japanDemo=bindJapanDemo(map.polygons,{
    sourceIds:map.landSourceIds,
    onOpen:()=>{siteRequest++;hideSiteFeedback();shell.close();state.playing=false;setCreating(false);updatePlayback();},
    onTokyo:async(hour,close,scenario)=>{
      const request=++siteRequest,was3D=map.render3D;
      if(!theater)await initTheater(false);
      if(!theater||theater.failed)return false;
      if(request!==siteRequest||!$('japanDemo').open)return false;
      if(!theater.active)set3D(true);
      const [,lon,lat]=JAPAN_SITES.find(([name])=>name==='东京湾');
      const frames=Array.from({length:DEMO_END+1},(_,time)=>({storms:[japanRenderStorm(time)]}));
      const storm=frames[0].storms[0];
      returnToJapan2D=!was3D;
      close();
      theater.enterGame({frames,storm,ids:new Set([storm.sourceId]),point:{lon,lat},hour,fiction:true,
        collapseAt:time=>scenario.damageAt(time,lon,lat)});
      theater.game.camera(1);
      return true;
    }
  });
  $('site2DExample').onclick=()=>japanDemo.open();
  const leaveSite=()=>{
    siteRequest++;hideSiteFeedback();
    if(!theater?.game.active)return;
    const {site,hour}=theater.game;
    theater.exitGame();
    if(site.fiction){
      if(returnToJapan2D&&theater.active)set3D(false);
      japanDemo.open(hour);
    }else if(site.cityDemo&&returnToCity2D&&theater.active)set3D(false);
  };
  function openSite(example=null,point=null){
    return requestSite(example?'历史过境情景':point?'定点观测':'现场观测',async current=>{
      let official;
      if(example){
        try{official=await loadOfficial(scenes[example][0]);}catch{throw Error('历史台风资料暂未加载，请重试。');}
        if(!current())return;
        if(!official)throw Error('未找到这场历史台风。');
      }
      const loading=ensureScene();if(loading)await loading;
      if(!current())return;
      if(!theater.active)set3D(true);
      let frames=run.frames,storm=map.frame.storms.find(s=>s.id===state.selected)||map.frame.storms[0]||
        frames.at(-1).storms.find(s=>state.visibleStorms.has(s.sourceId));
      let destination=point;
      if(example){
        const [,lon,lat,year]=scenes[example];
        frames=simulate({seeds:[{kind:'official',official,sourceId:'official:'+official.id}],isLand}).frames;
        storm=frames[0].storms[0];destination={lon,lat,year};
      }
      if(!storm)return toast('当前时刻没有展示系统');
      map.pickSite=null;
      theater.enterGame({frames,storm,ids:example?new Set([storm.sourceId]):new Set(state.visibleStorms),
        point:destination,example,hour:destination?.hour??state.hour});
    });
  }
  document.querySelectorAll('[data-site-example]').forEach(button=>button.onclick=()=>openSite(button.dataset.siteExample));
  for(const id of Object.keys(scenes)){
    $(id).textContent='单场 · '+$(id).textContent;
    $(id).onclick=()=>openSite(id);
  }
  for(const [id,point] of [
    ['tokyoStation',{lon:scenes.japan[1],lat:scenes.japan[2]}],
    ['shanghaiStation',{lon:scenes.shanghai[1],lat:scenes.shanghai[2]}],
    ['hachijoStation',{name:'八丈岛',lon:139.79,lat:33.11,island:true}]
  ]){
    $(id).onclick=()=>{
      const g=theater.game;
      openSite(null,{...point,hour:g.site.example?state.hour:g.hour});
    };
  }
  $('gameButton').onclick=()=>openSite();
  const dialog=$('overlapDialog'),list=$('hotspots'),status=$('scanStatus');
  document.body.append(dialog);
  $('cityDemoButton').onclick=$('overlapCityDemo').onclick=()=>{
    const was3D=map.render3D;
    shell.close();
    if(dialog.open)dialog.close();
    return requestSite('东京湾十二场情景',async current=>{
      const loading=ensureScene();if(loading)await loading;
      if(!current())return;
      if(!theater.active)set3D(true);
      returnToCity2D=!was3D;
      map.pickSite=null;
      setCreating(false);
      theater.enterGame(makeCityDemo());
    });
  };
  let scan=0;
  dialog.onclose=()=>scan++;
  $('findOverlap').onclick=$('mapOverlap').onclick=async e=>{
    e.preventDefault();
    const token=++scan,ids=new Set(state.visibleStorms),frames=run.frames;
    if(theater?.game.active)theater.game.play=false;
    state.playing=false;updatePlayback();
    const modes=$('rankModes');
    modes.hidden=true;
    list.replaceChildren();dialog.showModal();dialog.scrollTop=0;
    if(ids.size<2){status.textContent='请在地图展示中勾选至少两场台风。';return;}
    status.textContent='正在逐小时比较城市与海岛…';
    try{
      const {stations,observe,bestWindow,compareSites}=await import('./game.js?v=b55dcb9a169f');
      const boards={score:[],wind:[],count:[],impact:[],city:[]},storm=frames.at(-1).storms.find(s=>ids.has(s.sourceId));
      let tick=performance.now();
      for(const point of stations){
        if(token!==scan||!dialog.open)return;
        const {data}=observe(frames,ids,storm,point,isLand);
        for(const mode of Object.keys(boards)){
          if(mode==='city'&&!data[0].urban)continue;
          const best=bestWindow(data,mode);
          if(best)boards[mode].push({...point,...best});
        }
        if(performance.now()-tick>16){
          await new Promise(resolve=>setTimeout(resolve,0));tick=performance.now();
        }
      }
      if(token!==scan||!dialog.open)return;
      const total=new Set([...boards.score,...boards.city].map(point=>point.name)).size;
      status.textContent='地图已选 '+ids.size+' 场 · '+stations.length+' 个站点'+(total?' · '+total+' 处有叠加':'均未出现明显的同时影响');
      if(!total)return;
      modes.hidden=false;
      function show(mode){
        for(const tab of modes.children)tab.setAttribute('aria-pressed',String(tab.dataset.rank===mode));
        list.replaceChildren();
        for(const [i,site] of boards[mode].sort((a,b)=>compareSites(mode,a,b)).slice(0,5).entries()){
        const {hour,start,end,name,count,wind,rain,impact,city}=site;
        const row=document.createElement('button'),title=document.createElement('strong');
        const severity=document.createElement('b'),speed=document.createElement('span');
        const level=mode==='city'?city*100:impact;
        severity.dataset.level=level>=70?3:level>=45?2:level>=20?1:0;
        speed.dataset.level=wind>=41.5?3:wind>=32.7?2:wind>=17.2?1:0;
        severity.textContent=mode==='city'?'城区负荷 '+Math.round(city*100)+'%':
          '灾损 '+impact+'/100 · '+['轻微','中等','较重','严重'][severity.dataset.level];
        title.textContent=(i+1)+'  '+name+' · '+count+'/'+ids.size+' 场';
        speed.textContent='合成风 '+wind.toFixed(1)+' m/s';
        row.append(severity,title,speed,' · 雨强 '+rain.toFixed(1)+' mm/h',
          document.createElement('br'),'峰值 +'+hour+'h　叠加 +'+start+'h'+(end===start?'':' 至 +'+end+'h'));
        row.onclick=()=>{dialog.close();openSite(null,{...site,cityMode:mode==='city'});};
        list.append(row);
        }
      }
      for(const tab of modes.children)tab.onclick=()=>show(tab.dataset.rank);
      show(boards.score.length?'score':'city');
    }catch{status.textContent='站点计算失败，请关闭后重试。';}
  };
  $('chooseSite').onclick=$('pinSite').onclick=e=>{
    e.preventDefault();
    const hour=theater?.game.active&&!theater.game.site.example?theater.game.hour:state.hour;
    theater?.exitGame();state.playing=false;updatePlayback();setCreating(false);
    map.pickSite=p=>openSite(false,{...p,hour});toast('选择观测位置 · Esc 取消');
  };
  $('gameExit').addEventListener('click',leaveSite);
  $('cinemaButton').addEventListener('click',()=>{const active=document.body.classList.toggle('cinema');$('cinemaButton').textContent=active?'退出影院':'影院模式';$('cinemaButton').setAttribute('aria-pressed',String(active));$('cinemaReadout').hidden=!active;document.dispatchEvent(new Event('lab:cinema-change'));});
  function activateSound(explicit=false){
    if(!soundWanted||sound.enabled)return;
    if(!activation||explicit){
      audioFailed=false;
      const request=enableSound().finally(()=>{if(activation===request){activation=null;syncSoundControls();}});
      activation=request;
      syncSoundControls();
    }
  }
  async function enableSound(){
    try{
      await sound.enable();
      if(!soundWanted)sound.disable();
    }catch(error){
      if(soundWanted){audioFailed=true;toast(`声音未开启：${error.message}`);}
    }finally{syncSoundControls();updatePlayback();}
  }
  function toggleSound(){
    if(soundWanted&&(sound.enabled||activation)){
      soundWanted=audioPreference('master',false);
      theater?.game.stopVoice();
      sound.disable();
    }else{
      soundWanted=audioPreference('master',true);
      if(!sound.volume){$('volume').value=40;sound.setVolume(.4);}
      activateSound(true);
    }
    syncSoundControls();
    updatePlayback();
  }
  syncSoundControls();
  for(const type of ['click','keydown'])document.addEventListener(type,event=>{
    if(!event.isTrusted||event.target.closest?.('#soundButton,#siteSound')||
       type==='keydown'&&!['Enter',' '].includes(event.key))return;
    activateSound();
  },true);
  $('siteSound').onclick=toggleSound;
  $('soundButton').onclick=toggleSound;
  $('volume').addEventListener('input',e=>{
    sound.setVolume(Number(e.target.value)/100);
    if(!sound.volume)theater?.game.stopVoice();
  });
  $('quality').addEventListener('change',e=>theater?.setQuality(e.target.value));
  $('playButton').addEventListener('click',togglePlay);
  $('resetButton').addEventListener('click',()=>{state.hour=0;state.playing=false;animationTime=0;refresh();toast('已回到扰动生成时刻，命名与演化顺序保持不变。');});
  $('speed').addEventListener('change',e=>state.speed=Number(e.target.value));
  $('timeline').addEventListener('input',e=>{state.hour=Number(e.target.value);state.playing=false;refresh();schedulePersist();});
  for(const key of ['sst','shear','size','cold']){
    const input=$(key),units={sst:'°C',shear:'m/s',size:'倍',cold:'%'};
    input.addEventListener('input',()=>{state.env[key]=Number(input.value);$(`${key}Value`).innerHTML=`${input.value} <em>${units[key]}</em>`;});
    input.addEventListener('change',()=>{rebuild();toast('环境已更新：重新计算同一实验，当前回放时刻已保留。');});
  }
  document.querySelectorAll('[data-scenario]').forEach(button=>button.addEventListener('click',()=>{
    state.scenario=button.dataset.scenario;state.activeHistory.clear();state.activeOfficial=new Set();state.visibleStorms=new Set(['base']);applySeeds();state.selected=1;state.hour=0;state.playing=false;setCreating(false);
    document.querySelectorAll('[data-scenario]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',String(b===button));});
    rebuild();persist(true);toast('已开启「'+SCENARIOS[state.scenario].title+'」实验；历史创建与官方资料保留，可重新勾选加入。');
  }));
  document.querySelectorAll('[data-layer]').forEach(button=>button.addEventListener('click',()=>{
    const layer=button.dataset.layer;map.layers[layer]=!map.layers[layer];button.classList.toggle('active',map.layers[layer]);button.setAttribute('aria-pressed',String(map.layers[layer]));
    $('rainLegend').hidden=!map.layers.rain;map.draw();
  }));
  $('zoomIn').addEventListener('click',()=>theater?.active?theater.zoom(.8):map.setZoom(map.zoom*1.25));$('zoomOut').addEventListener('click',()=>theater?.active?theater.zoom(1.25):map.setZoom(map.zoom/1.25));$('fitMap').addEventListener('click',()=>theater?.active?$('mapStage').querySelector('[data-view="overview"]').click():map.fit());
  $('createButton').addEventListener('click',()=>{setCreating(!map.creating);if(map.creating){state.playing=false;if(theater?.active)theater.setMode('overview');updatePlayback();toast('点击暖海生成；键盘操作可聚焦地图并按 Enter 使用默认海洋落点。');}});
  $('undoButton').addEventListener('click',()=>{
    if(!state.history.some(entry=>state.activeHistory.has(entry.id)))return;
    const index=lastIndexMatching(state.history,entry=>state.activeHistory.has(entry.id));
    if(index<0)return;
    const [entry]=state.history.splice(index,1);state.activeHistory.delete(entry.id);state.visibleStorms?.delete(entry.id);applySeeds();
    state.selected=Math.min(state.selected,state.seeds.length);rebuild();persist();toast('已撤销最后创建的系统，并同步更新本浏览器历史。');
  });
  $('stormLibraryButton').addEventListener('click',e=>library.open('official',e.currentTarget));
  $('historyButton').addEventListener('click',e=>library.open('history',e.currentTarget));
  $('namesButton').addEventListener('click',()=>{const used=run.frames[Math.floor(state.hour)].storms.filter(s=>s.name&&!s.custom&&!s.official).map(s=>s.name.en);renderNames(names,used);$('namesDialog').showModal();});
  $('closeNames').addEventListener('click',()=>$('namesDialog').close());
  document.addEventListener('keydown',e=>{
    if($('japanDemo').open)return;
    if(dialog.open)return;
    if(theater?.game.active){
      if(e.key==='Escape'&&!$('stationDialog').open){e.preventDefault();leaveSite();}
      return;
    }
    if(e.key==='Escape')map.pickSite=null;
    if(e.key==='Escape'){
      setCreating(false);
      if(document.body.classList.contains('cinema'))$('cinemaButton').click();
    }
    if(['INPUT','SELECT','TEXTAREA','BUTTON','A'].includes(document.activeElement?.tagName)||$('namesDialog').open||$('forgeDialog').open||$('stormLibraryDialog').open)return;
    if(e.code==='Space'){e.preventDefault();togglePlay();}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();state.playing=false;state.hour=Math.max(0,Math.min(endHour(),Math.floor(state.hour)+(e.key==='ArrowLeft'?-1:1)));refresh();}
  });
  document.addEventListener('visibilitychange',()=>{last=0;sound.visibility(document.hidden).catch(()=>{});});
}
function tick(now){
  requestAnimationFrame(tick);
  if(document.hidden){last=now;return;}
  const dt=last?Math.min((now-last)/1000,.1):0;last=now;
  if(state.playing){
    const previous=Math.floor(state.hour);state.hour=Math.min(endHour(),state.hour+dt*state.speed);
    if(!reduced)animationTime+=dt;
    if(state.hour>=endHour())state.playing=false;
    if(Math.floor(state.hour)!==previous){const s=run.frames[Math.floor(state.hour)].storms.find(s=>s.id===state.selected),old=run.frames[previous].storms.find(s=>s.id===state.selected);if(s?.name&&!old?.name)sound.cue('named');else if(s?.status!==old?.status)sound.cue('stage');refresh();}
  }
  if(!map.render3D&&state.playing&&now-lastPaint>33){map.time=animationTime;map.draw();lastPaint=now;}
  theater?.update(dt,state.playing,reduced);
}
init().catch(error=>{
  console.error(error);$('loadState').classList.add('error');$('loadState').replaceChildren();
  const text=document.createElement('p');text.textContent=error.name==='AbortError'?'地图资源加载超时，请检查网络后重试。':`无法准备模拟器：${error.message}。请重新加载页面。`;
  const retry=document.createElement('button');retry.textContent='重新加载';retry.onclick=()=>location.reload();$('loadState').append(text,retry);
});
