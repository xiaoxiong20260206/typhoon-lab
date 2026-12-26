import {clamp} from './rules.js?v=430e4f285216';

export const CITY_SECTORS=['港区','滨水商业区','东部住宅区','西部产业区','市中心','北部住宅区'];
export const CITY_DEMO_POINT={name:'东京湾',lon:139.75,lat:35.62};
export const CITY_DEMO_END=84;
export const CITY_DEMO_SURGE=68;
export const CITY_DEMO_FINALE=78;
export const CITY_DEMO_STOPS=[
  [0,'初始'],[10,'首轮'],[26,'扩散'],[50,'十二场'],[66,'濒毁'],[CITY_DEMO_FINALE,'终局']
];
const DEMO_WINDOW={start:CITY_DEMO_SURGE,end:CITY_DEMO_FINALE};
const SPREAD=.36,CRISIS=.83;

export function compoundExposure(hits){
  let sources=0,load=0;
  for(const {wind,rain} of hits){
    if(wind<25&&rain<20)continue;
    sources++;
    load+=(Math.max(0,wind-22)/36)**2+Math.max(0,rain-14)/120;
  }
  return sources>=2?load:0;
}

export const cityProgress=dose=>.91*(1-Math.exp(-dose/360));

export function fictionalProgress(hour,finite,enabled,window=DEMO_WINDOW){
  if(!enabled||!window)return finite;
  const step=clamp((hour-window.start)/(window.end-window.start),0,1);
  return finite+(1-finite)*step*step*(3-2*step);
}

export function cityScenario(data,preset=false){
  const first=data.findIndex(sample=>sample.cityDose>0);
  if(preset)return {first,window:DEMO_WINDOW};
  if(first<0||data.length<2)return {first,window:null};
  const last=data.findIndex(sample=>sample.cityDose===data.at(-1).cityDose);
  const end=Math.min(data.length-1,Math.max(last+3,first+8));
  return {first,window:{start:Math.max(first-1,Math.min(end-1,first+Math.floor((end-first)*.47))),end}};
}

export function cityMilestones(data,scenario,enabled=false){
  const {first,window}=scenario;
  const points=[[0,'初始']];
  if(first>0)points.push([first,'首轮']);
  for(const [threshold,label] of [[SPREAD,'扩散'],[CRISIS,'濒毁']]){
    const hour=data.findIndex((sample,time)=>fictionalProgress(time,sample.cityDamage,enabled,window)>=threshold);
    if(hour>=0&&(!enabled||hour<window?.end))points.push([hour,label]);
  }
  if(enabled&&window)points.push([window.end,'终局']);
  else points.push([data.length-1,'回放末尾']);
  return points;
}

export function cityStage(progress,infinity,ramping){
  if(infinity)return '全城毁灭 · ∞';
  const stage=progress>=CRISIS?'全城濒毁':progress>=.60?'城区大面积坍塌':
    progress>=SPREAD?'坍塌蔓延':progress>=.16?'局部结构失效':'尚未进入坍塌阶段';
  return ramping?'虚构极限冲击 · '+stage:stage;
}

export function buildingFailure(progress,sector,resistance){
  const threshold=.12+sector*.05+.44*resistance;
  const step=clamp((progress-threshold)/.17,0,1);
  return step*step*(3-2*step);
}

export function streetFailure(progress,east,north,resistance){
  const sector=(north>2?3:0)+(east<-20?0:east>20?2:1);
  return buildingFailure(progress,sector,resistance);
}

export function makeCityDemo(){
  const tracks=Array.from({length:12},(_,index)=>{
    const angle=(index%6)*.32+.25;
    return {
      sourceId:'demo:compound:'+index,name:{cn:'虚构风暴 '+(index+1)},status:'tropical',
      heading:.2+angle*.25,size:1.65+(index%4)*.12,start:3+index*4,
      lon:CITY_DEMO_POINT.lon+Math.cos(angle)*1.05,lat:CITY_DEMO_POINT.lat-Math.sin(angle)*.86
    };
  });
  const frames=Array.from({length:CITY_DEMO_END+1},(_,hour)=>({storms:tracks.filter(track=>hour>=track.start).map(track=>{
    const drift=clamp((hour-70)/14,0,1);
    return {...track,lon:track.lon+.52*drift,lat:track.lat+.38*drift,
      wind:(78+(track.start%7)*2)*clamp(1-(hour-69)/10,0,1),
      status:hour>=79?'dissipated':'tropical'};
  })}));
  return {frames,storm:tracks[0],ids:new Set(tracks.map(track=>track.sourceId)),point:{...CITY_DEMO_POINT},hour:0,cityDemo:true};
}
