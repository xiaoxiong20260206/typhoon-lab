import {cleanCustomName} from './naming.js?v=8f61fd2ce25a';

export const SESSION_KEY='typhoon-lab-session-v1';
export const BACKUP_KEY=`${SESSION_KEY}-backup`;
export const ARCHIVE_KEY=`${SESSION_KEY}-archive`;
export const BACKUP_FORMAT='typhoon-lab-backup';

function defaultStorage(){
  try{return globalThis.localStorage;}catch{return null;}
}
const finite=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
function normalizeSeed(seed){
  if(!seed||typeof seed!=='object')return null;
  const lon=Number(seed.lon),lat=Number(seed.lat),wind=Number(seed.wind??9),size=Number(seed.size??1.2),
    sst=Number(seed.sst??29.5),shear=Number(seed.shear??9),bornAt=Math.floor(Number(seed.bornAt??0));
  if(!finite(lon,110,165)||!finite(lat,5,28)||!finite(wind,1,75)||!finite(size,.6,2)||!finite(sst,24,32)||!finite(shear,0,30)||!finite(bornAt,0,2000))return null;
  const customName=cleanCustomName(seed.customName),infinite=seed.infinite===true;
  return {lon,lat,wind,size,sst,shear,bornAt,infinite,scenario:['recurve','landfall','ocean'].includes(seed.scenario)?seed.scenario:undefined,customName:customName||undefined};
}
function normalizeHistory(value){
  if(!Array.isArray(value))return [];
  const seen=new Set(),entries=[];
  for(const item of value.slice(0,500)){
    const seed=normalizeSeed(item?.seed);
    if(!item?.id||typeof item.id!=='string'||seen.has(item.id)||!seed)continue;
    seen.add(item.id);entries.push({id:item.id,seed,createdAt:finite(Number(item.createdAt),0,4102444800000)?Number(item.createdAt):0});
  }
  return entries;
}
function looksLikeSession(data){
  return !!data&&typeof data==='object'&&!Array.isArray(data)&&
    (Array.isArray(data.history)||Array.isArray(data.activeHistory)||Array.isArray(data.activeOfficial)||
      Array.isArray(data.visibleStorms)||typeof data.scenario==='string'||Number.isFinite(Number(data.hour)));
}
function normalizeEnv(value){
  const source=value&&typeof value==='object'?value:{},env={sst:29.5,shear:9,cold:65,size:1.2};
  for(const key of Object.keys(env)){const n=Number(source[key]);if(finite(n,0,100))env[key]=n;}
  env.sst=Math.min(32,Math.max(24,env.sst));env.shear=Math.min(30,Math.max(0,env.shear));
  env.cold=Math.min(100,Math.max(0,env.cold));env.size=Math.min(2,Math.max(.6,env.size));
  return env;
}
function parseSession(raw){
  if(!raw)return null;
  try{
    const data=JSON.parse(raw);
    if(!looksLikeSession(data))return null;
    const history=normalizeHistory(data.history);
    const scenario=['recurve','landfall','ocean'].includes(data?.scenario)?data.scenario:'recurve';
    const active=new Set((Array.isArray(data?.activeHistory)?data.activeHistory:[]).filter(id=>history.some(entry=>entry.id===id)));
    const activeOfficial=[...new Set((Array.isArray(data?.activeOfficial)?data.activeOfficial:[]).filter(value=>typeof value==='string'))].slice(0,500);
    const visibleStorms=data?.visibleStorms===null?null:Array.isArray(data?.visibleStorms)
      ?[...new Set(data.visibleStorms.filter(value=>typeof value==='string'))].slice(0,500):null;
    return {version:1,scenario,env:normalizeEnv(data?.env),history,activeHistory:[...active],activeOfficial,visibleStorms,
      hour:finite(Number(data?.hour),0,2500)?Number(data.hour):48,
      ...(typeof data.selectedSource==='string'?{selectedSource:data.selectedSource}:{})};
  }catch{return null;}
}
function parseBackup(raw){
  if(!raw)return null;
  try{
    const data=typeof raw==='string'?JSON.parse(raw):raw;
    if(data?.format!==BACKUP_FORMAT||!Number.isInteger(data?.version)||data.version<1)return parseSession(JSON.stringify(data));
    return parseSession(JSON.stringify(data.session));
  }catch{return null;}
}
function readKeys(storage){
  const keys=[];
  try{
    for(let index=0;index<storage.length;index++){
      const key=storage.key(index);
      if(typeof key==='string'&&key.startsWith('typhoon-lab-session-'))keys.push(key);
    }
  }catch{}
  return keys;
}
export function loadSession(storage=defaultStorage()){
  if(!storage)return null;
  const keys=[SESSION_KEY,BACKUP_KEY,ARCHIVE_KEY];
  for(const [index,key] of keys.entries()){
    let raw;
    try{raw=storage.getItem(key);}catch{return null;}
    const session=parseSession(raw);
    if(session){
      if(index&&raw){
        try{storage.setItem(SESSION_KEY,raw);storage.setItem(BACKUP_KEY,raw);}catch{}
      }
      return session;
    }
  }
  // Recover a valid session from older builds or experimental forks that used
  // another version suffix. Existing keys remain untouched.
  let recovered=null,recoveredRaw='';
  for(const key of readKeys(storage).filter(key=>!keys.includes(key))){
    let raw;
    try{raw=storage.getItem(key);}catch{continue;}
    const session=parseSession(raw);
    if(session&&(!recovered||session.history.length>recovered.history.length)){
      recovered=session;recoveredRaw=raw;
    }
  }
  if(recovered&&recoveredRaw){
    try{storage.setItem(SESSION_KEY,recoveredRaw);storage.setItem(BACKUP_KEY,recoveredRaw);storage.setItem(ARCHIVE_KEY,recoveredRaw);}catch{}
    return recovered;
  }
  return null;
}
export function saveSession(session,storage=defaultStorage()){
  if(!storage)return false;
  let raw;
  try{raw=JSON.stringify(session);}catch{return false;}
  // The primary is authoritative on reload; a mirror alone can be masked
  // by an older primary, so it cannot count as a successful save.
  try{
    storage.setItem(SESSION_KEY,raw);
    if(storage.getItem(SESSION_KEY)!==raw)return false;
  }catch{return false;}
  for(const key of [BACKUP_KEY,ARCHIVE_KEY])try{storage.setItem(key,raw);}catch{}
  return true;
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// Apply only changes made in this tab to the latest authoritative save.
// Unchanged stale records cannot overwrite newer edits or revive deletions.
export function mergeSessionChanges(previous,current,stored){
  if(!stored||!previous)return current;
  const oldHistory=new Map(previous.history.map(entry=>[entry.id,entry]));
  const currentHistory=new Map(current.history.map(entry=>[entry.id,entry]));
  const history=stored.history.filter(entry=>!oldHistory.has(entry.id)||currentHistory.has(entry.id)).map(entry=>{
    const prior=oldHistory.get(entry.id),after=currentHistory.get(entry.id);
    return prior&&after&&!same(prior,after)?after:entry;
  });
  const ids=new Set(history.map(entry=>entry.id));
  for(const entry of current.history)if(!oldHistory.has(entry.id)&&!ids.has(entry.id)){history.push(entry);ids.add(entry.id);}
  const changed=key=>!same(current[key],previous[key]);
  const choose=key=>changed(key)?current[key]:(stored[key]??current[key]);
  const newScenario=changed('scenario');
  const selections=key=>{
    if(!changed(key))return newScenario?current[key]:stored[key];
    if(newScenario||!current[key]||!previous[key])return current[key];
    const old=new Set(previous[key]),local=new Set(current[key]);
    return [...new Set([...(stored[key]??previous[key]).filter(id=>!old.has(id)||local.has(id)),...current[key].filter(id=>!old.has(id))])];
  };
  const activeHistory=selections('activeHistory').filter(id=>ids.has(id));
  const activeOfficial=selections('activeOfficial');
  const inExperiment=new Set(['base',...activeHistory,...activeOfficial.map(id=>'official:'+id)]);
  const visibleStorms=selections('visibleStorms')?.filter(id=>inExperiment.has(id))??null;
  const selectedSource=choose('selectedSource');
  const hour=changed('selectedSource')&&history.find(entry=>entry.id===selectedSource)?.seed.bornAt>choose('hour')
    ?current.hour:choose('hour');
  return {
    version:1,history,activeHistory,activeOfficial,visibleStorms,
    selectedSource:inExperiment.has(selectedSource)?selectedSource:'base',
    scenario:choose('scenario'),hour,
    env:Object.fromEntries(Object.keys(current.env).map(key=>[key,same(current.env[key],previous.env[key])?stored.env[key]:current.env[key]]))
  };
}
export function serializeSession(session,{now=Date.now()}={}){
  return JSON.stringify({format:BACKUP_FORMAT,version:1,exportedAt:new Date(now).toISOString(),session},null,2);
}
export function mergeSession(current,incoming){
  const base=parseSession(JSON.stringify(current||{}))||{version:1,scenario:'recurve',env:normalizeEnv(),history:[],activeHistory:[],activeOfficial:[],visibleStorms:null,hour:48};
  const restored=parseBackup(incoming);
  if(!restored)return null;
  const history=[...base.history],seen=new Set(history.map(entry=>entry.id));
  let added=0;
  for(const entry of restored.history){
    if(seen.has(entry.id))continue;
    seen.add(entry.id);history.push(entry);added++;
  }
  const activeHistory=[...new Set([...base.activeHistory,...restored.activeHistory])].filter(id=>seen.has(id));
  const activeOfficial=[...new Set([...base.activeOfficial,...restored.activeOfficial])];
  return {
    session:{version:1,scenario:base.scenario,env:base.env,hour:base.hour,history,activeHistory,activeOfficial,visibleStorms:base.visibleStorms},
    added,imported:restored.history.length
  };
}
export function storageAvailable(storage=defaultStorage()){
  if(!storage)return false;
  const probe=`${SESSION_KEY}-probe`;
  try{storage.setItem(probe,'1');storage.removeItem(probe);return true;}catch{return false;}
}
