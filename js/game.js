import {weatherAt,clamp,displayName,eyeRadius,asymmetry,describe,beaufort} from './rules.js?v=430e4f285216';
import {buildScene} from './impact.js?v=430e4f285216';
import {PLACES} from './geo.js?v=430e4f285216';
import {PILOT_REGION,junctionRunoff,junctionStage} from './junction.js?v=430e4f285216';
import {CommentaryPlayback,commentaryCue} from './commentary.js?v=430e4f285216';
import {audioPreference} from './sound.js?v=430e4f285216';
import {cityProgress,compoundExposure,fictionalProgress,cityScenario,cityMilestones,cityStage,CITY_SECTORS,CITY_DEMO_STOPS} from './collapse.js?v=430e4f285216';
const $=id=>document.getElementById(id);
import {distance,radiusAt,windRings} from './rules.js?v=430e4f285216';

// Experimental station blend: weight by wind energy, cap reinforcement at 25%.
export function combineWind(hits,previous=0){
  let x=0,z=0,total=0,max=0;
  for(const h of hits){
    const weight=h.wind*h.wind;
    x+=weight*Math.cos(h.dir);z+=weight*Math.sin(h.dir);
    total+=weight;max=Math.max(max,h.wind);
  }
  if(!total||Math.hypot(x,z)<1e-8)return {wind:0,dir:previous};
  if(hits.length===1)return {wind:max,dir:hits[0].dir};
  return {wind:Math.min(max*1.25,Math.sqrt(total))*Math.hypot(x,z)/total,dir:Math.atan2(z,x)};
}
function district(lon,lat){
  if(Math.hypot(lon-121.49,lat-31.24)<.15)return PILOT_REGION;
  if(Math.hypot(lon-139.75,lat-35.62)<.15)return '东京湾';
  return '';
}
export const stations=[
  ...PLACES.filter(([name,x,y])=>x>=100&&y>=0&&!['东京','上海'].includes(name)),
  ['东京湾',139.75,35.62],['上海',121.49,31.24],['温州',120.7,28],['珠海',113.58,22.27],
  ['三亚',109.51,18.25],['高雄',120.3,22.63],['花莲',121.61,23.98],['鹿儿岛',130.56,31.6],
  ['父岛',142.19,27.09],['硫黄岛',141.32,24.78],['八丈岛',139.79,33.11],['宫古岛',125.28,24.8],
  ['石垣岛',124.16,24.34],['南大东岛',131.23,25.83],['济州岛',126.53,33.5],['舟山岛',122.11,30],
  ['巴丹岛',121.97,20.45],['雅浦岛',138.13,9.51],['威克岛',166.62,19.29],['南鸟岛',153.98,24.29]
].map(([name,lon,lat])=>({name,lon,lat,island:/岛$|^(塞班|帕劳|那霸|马朱罗)$/.test(name)}));

// A viewing index, never a replacement for the station's wind and rainfall.
function writeLabel(id,text){
  const node=$(id);
  if(node.textContent!==text)node.textContent=text;
}

export function overlap(hits,wind,rain){
  const sources=hits.filter(h=>h.wind>=10||h.rain>=5);
  if(sources.length<2)return {score:0,load:0,count:sources.length};
  const weights=sources.map(h=>Math.hypot(h.wind/30,h.rain/25)).sort((a,b)=>b-a);
  const extra=weights.slice(1).reduce((sum,w)=>sum+w,0);
  const support=weights[1]+.4*extra;
  return {count:sources.length,load:Math.min(1,support/2.5),
    score:Math.sqrt(support*(wind/30+Math.log1p(rain/25)))};
}

export function structuralGust(hits,wind){
  let energy=0,strongest=0,count=0;
  for(const hit of hits){
    if(hit.wind<17)continue;
    energy+=hit.wind**2;
    strongest=Math.max(strongest,hit.wind);
    count++;
  }
  if(count<2)return wind;
  const extra=Math.max(0,energy-strongest**2);
  return Math.max(wind,Math.min(strongest*1.4,Math.sqrt(strongest**2+.55*extra)));
}

// Illustrative exposure, using the same loads as the street scene.
export function impactIndex(v){
  const load=(value,min,span)=>Math.max(0,Math.min(1,(value-min)/span));
  return Math.round(35*load(v.treeLoad,19,34)+40*load(v.roofLoad,23,33)+25*load(v.pond,0,160));
}
export function compareSites(mode,a,b){
  return b[mode]-a[mode]||(mode==='count'?b.wind-a.wind:0)||b.score-a.score;
}
export function bestWindow(data,mode='score'){
  let hour=-1,best;
  const active=sample=>mode==='city'?sample?.overlap.count>=2:sample?.overlap.score>0;
  data.forEach((v,i)=>{
    if(!active(v))return;
    const candidate={score:v.overlap.score,count:v.overlap.count,wind:v.wind,rain:v.rain,impact:impactIndex(v),city:v.cityDamage??0};
    if(!best||compareSites(mode,candidate,best)<0){best=candidate;hour=i;}
  });
  if(hour<0)return null;
  let start=hour,end=hour;
  while(active(data[start-1]))start--;
  while(active(data[end+1]))end++;
  return {...best,hour,start,end};
}

export function observe(frames,ids,storm,point,isLand){
  let soil=0,pond=0,fatigue=0,treeLoad=0,roofLoad=0;
  const exposure=new Map();
  const peaks=new Map(),events=[];
  let peak=0,total=0,lastLand,accum=0,lastRain=0,swell=0,dir=0;
  const origin=point?null:frames.find(f=>f.storms.some(s=>s.sourceId===storm.sourceId))?.storms.find(s=>s.sourceId===storm.sourceId);
  let gridStress=0,cityDose=0;
  let junction=point&&district(point.lon,point.lat)===PILOT_REGION?[0,0,0,0]:null;
  const fixedLand=point?isLand(point.lon,point.lat):null;
  const nearCoast=(lon,lat,land)=>Array.from({length:8},(_,index)=>index*Math.PI/4)
    .some(angle=>isLand(lon+.22*Math.cos(angle),lat+.22*Math.sin(angle))!==land);
  const fixedCoast=point?!!point.island||nearCoast(point.lon,point.lat,fixedLand):null;
  const data=frames.map(({storms},hour)=>{
    const target=storms.find(s=>s.sourceId===storm.sourceId);
    const s=target||origin||storm;
    const lon=point?.lon??s.lon,lat=point?.lat??s.lat;
    const land=fixedLand??isLand(lon,lat);
    const coast=fixedCoast??nearCoast(lon,lat,land);
    if(!point&&target&&target.status!=='dissipated'&&lastLand!==undefined&&land!==lastLand)
      events.push({hour,label:land?'登陆':'出海'});
    if(target)lastLand=land;
    const hits=[];
    let rain=0,eye=false;
    for(const t of storms){
      if(point?!ids.has(t.sourceId):t!==target)continue;
      const x=point?lon:t.lon+eyeRadius(t)*asymmetry(0,t)/(111.2*Math.cos(t.lat*Math.PI/180));
      const w=weatherAt(t,x,lat);
      rain+=w.rain;
      const east=(x-t.lon)*Math.cos(t.lat*Math.PI/180),north=lat-t.lat;
      const radius=111.2*Math.hypot(east,north)/asymmetry(Math.atan2(north,east),t);
      if(point&&t.status==='tropical'&&t.wind>=32.7&&radius<eyeRadius(t)*.65)eye=true;
      if(!w.wind&&!w.rain)continue;
      const hit={name:displayName(t),wind:w.wind,rain:w.rain,id:t.sourceId,dir:Math.atan2(-east,-north)-.22};
      hits.push(hit);
      if(point&&w.wind>(peaks.get(hit.id)?.wind||0))peaks.set(hit.id,{hour,label:hit.name,wind:w.wind});
    }
    hits.sort((a,b)=>b.wind-a.wind);
    const combined=combineWind(hits,dir),wind=combined.wind;
    const districtName=district(lon,lat);
    const urban=!!(land||point?.island||districtName);
    const area=point?'station':districtName||((land||coast?'land':'water')+Math.round(lon*2)+':'+Math.round(lat*2));
    if(!point)peak=treeLoad=roofLoad=exposure.get(area)||0;
    peak=Math.max(peak,wind);
    exposure.set(area,peak);
    // World axes: +X east, -Z north. Retain wave energy through a short lull.
    dir=combined.dir;
    swell=Math.max(wind,swell*.84);
    const interval=hour?(lastRain+rain)/2:0;
    accum+=interval;
    lastRain=rain;
    total=point?total*.88+interval:rain*3;
    const gust=point?structuralGust(hits,wind):wind;
    // Dimensionless exposure indices for the illustrative street, not measured depths.
    if(point){
      if(junction)junction=junctionRunoff(junction,interval,gust);
      soil=clamp(soil*.976+interval/340,0,1);
      pond=Math.max(0,pond*.962+interval*(.48+.52*soil)-5);
      fatigue=fatigue*.94+Math.max(0,gust-17)**2/650;
      if(urban)cityDose+=compoundExposure(hits);
    }
    treeLoad=Math.max(treeLoad,gust*(1+.18*soil));
    roofLoad=Math.max(roofLoad,gust+Math.min(5,fatigue));
    gridStress=Math.max(gust,gridStress-(gust<12&&pond<30?1.5:0));
    return {area,wind,rain,peak,total,treeLoad,roofLoad,pond,lon,lat,land,coast,hits,dir,eye,swell,accum,gridStress,junction,
      cityDose,cityDamage:cityProgress(cityDose),urban,
      grade:target?describe(target).name:'待生成',pressure:target?.pressure,
      overlap:overlap(hits,wind,rain),terrain:coast?.5:land||point?.name?1:0,status:target?.status};
  });
  return {data,events:point?[...peaks.values()].sort((a,b)=>a.hour-b.hour):events};
}
export function stationReport(frames,ids,data){
  const byId=new Map();
  for(const storm of frames.at(-1).storms){
    if(ids.has(storm.sourceId))byId.set(storm.sourceId,{storm,wind:0,rain:0,hour:null});
  }
  data.forEach(({hits},hour)=>{
    for(const hit of hits){
      const row=byId.get(hit.id);
      if(!row)continue;
      row.first??=hour;row.last=hour;
      row.hours=(row.hours||0)+1;
      row.load=(row.load||0)+Math.max(0,hit.wind-17)**2+hit.rain;
      if(row.hour===null||hit.wind>row.wind||(!row.wind&&hit.rain>row.rain))row.hour=hour;
      row.wind=Math.max(row.wind,hit.wind);
      row.rain=Math.max(row.rain,hit.rain);
    }
  });
  return [...byId.values()].sort((a,b)=>(a.hour??Infinity)-(b.hour??Infinity));
}
export function series(frames,id,lon,lat){
  return observe(frames,new Set([id]),{sourceId:id},{lon,lat},()=>false).data;
}
export function highlightAt(cues,hour){
 const nearest=cues.reduce((best,c)=>!best||Math.abs(c.hour-hour)<Math.abs(best.hour-hour)?c:best,null);
 const gap=nearest?Math.abs(nearest.hour-hour):Infinity;
 return {rate:gap<1?.5:gap<4?2:12,label:gap<1?nearest.label:gap<4?(nearest.hour>hour?'即将 · ':'过后 · ')+nearest.label:'快进'};
}
export function explainScene(v,prev,water,follow){
 return commentaryCue(v,prev,{water,follow,city:!water}).text;
}
export class StormGame{
 constructor(theater,map,notify){
   this.theater=theater;this.map=map;this.notify=notify;this.active=false;this.rate=1;
   this.commentary=new CommentaryPlayback();
   $('highlights').onclick=()=>{
     this.auto=!this.auto;
     this.heldShot=null;
     if(this.auto){
       if(this.hour>=this.end||this.hour>this.cues.at(-1).hour)this.seek(Math.max(0,this.cues[0].hour-4));
       this.play=true;
     }
     this.still=null;
   };
   $('siteRate').onclick=()=>{
     this.auto=false;this.still=null;
     this.rate=({1:4,4:12,12:.25,.25:1})[this.rate];
     $('siteRate').textContent=this.rate+'×';
   };
   const hud=$('gameHud'),plot=$('profilePlot');
   this.captions=false;
   this.voice=audioPreference('voice');
   const voice=document.createElement('button');
   voice.id='voiceGuide';
   const syncVoice=()=>{
     voice.setAttribute('aria-pressed',String(this.voice));
     voice.textContent=this.voice?'关闭旁白':'开启中文旁白';
   };
   syncVoice();
   $('captionToggle').after(voice);
   this.stopVoice=()=>{
     this.narrating=false;
     if(this.voiceRequest)this.voiceRequest=null;
     if(this.voiceClip){const clip=this.voiceClip;this.voiceClip=null;clip.stop();}
   };
   this.narrate=()=>{
     const sound=this.sound;
     if(!this.voice||!this.play||!sound?.enabled||!sound.volume||document.hidden||this.voiceClip||this.voiceRequest)return;
     const beat=this.commentary.next(this.caption,performance.now());
     if(!beat)return;
     const name=this.commentary.recording(beat);
     const failed=this.voiceFailures.get(name);
     if(failed&&(failed.attempts>=2||performance.now()<failed.retryAt))return;
     const request=this.voiceRequest={};
     sound.narrationBuffer(name).then(buffer=>{
       if(this.voiceRequest!==request)return;
       if(this.caption?.id!==beat.id||!this.play||!this.voice||!this.commentary.next(this.caption,performance.now()))return;
       const clip=sound.speak(name,buffer,completed=>{
         this.voiceClip=null;this.narrating=false;
         if(completed)this.commentary.defer(performance.now()+4200);
       });
       if(clip){this.voiceFailures.delete(name);this.voiceClip=clip;this.narrating=true;this.commentary.started(beat.id);}
     }).catch(()=>{
       if(this.voiceRequest!==request)return;
       this.voiceFailures.set(name,{attempts:(failed?.attempts||0)+1,retryAt:performance.now()+2200});
       this.captions=true;$('stormCaption').hidden=false;$('captionToggle').setAttribute('aria-pressed','true');
     }).finally(()=>{if(this.voiceRequest===request)this.voiceRequest=null;});
   };
   voice.onclick=()=>{
     this.voice=audioPreference('voice',!this.voice);
     syncVoice();
     if(this.voice)this.narrate();else this.stopVoice();
   };
   document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stopVoice();});
   $('captionToggle').onclick=()=>{
     this.captions=!this.captions;
     $('captionToggle').setAttribute('aria-pressed',this.captions);
     $('stormCaption').hidden=!this.captions;
   };
   plot.onpointerdown=e=>{plot.setPointerCapture(e.pointerId);plot.onpointermove(e);};
   plot.onpointermove=e=>{
     if(!plot.hasPointerCapture(e.pointerId))return;
     const box=plot.getBoundingClientRect();
     this.seek(clamp((e.clientX-box.left)/box.width,0,1)*this.end);
   };
   $('localHour').oninput=e=>this.seek(+e.target.value);
   $('localPlay').onclick=()=>{
     if(this.hour>=this.end){this.hour=0;this.commentary.reset();this.windowNoteUntil=0;}
     this.play=!this.play;
   };
   $('peakWind').onclick=()=>this.seek(this.peakTime);
   for(const b of hud.querySelectorAll('[data-cam]'))b.onclick=()=>this.camera(+b.dataset.cam,true);
   this.citySectorLabels=CITY_SECTORS.map(name=>{
     const label=document.createElement('li');
     label.textContent=name;
     $('citySectors').append(label);
     return label;
   });
   for(const button of hud.querySelectorAll('[data-impact-cam]'))button.onclick=()=>this.camera(+button.dataset.impactCam,true);
   $('cityExtreme').onchange=()=>{
     this.extremeCity=!!this.cityScenario?.window&&$('cityExtreme').checked;
     this.still=null;
     this.updateCityStops();
   };
   const toggle=$('menuToggle'),options=$('siteOptions');
   const menu=open=>{
     options.hidden=!open;
     toggle.setAttribute('aria-expanded',String(open));
     if(open)options.scrollTop=0;
     else for(const item of options.querySelectorAll('details[open]'))item.open=false;
   };
   toggle.onclick=()=>menu(options.hidden);
   options.addEventListener('click',e=>{
     if(!e.target.closest('button'))return;
     menu(false);
     if(this.active&&!document.querySelector('dialog[open]'))toggle.focus({preventScroll:true});
   });
   hud.addEventListener('keydown',e=>{
     if(e.key!=='Escape'||$('stationDialog').open)return;
     if(!options.hidden)menu(false);
     else if(!$('radarPanel').hidden)$('radarToggle').click();
     else return;
     e.stopPropagation();
     toggle.focus({preventScroll:true});
   });
   let drag;
   hud.onpointerdown=e=>{
     if(!options.hidden&&!$('siteMenu').contains(e.target)){
       menu(false);
       if(e.target===hud)return;
     }
     if(e.target!==hud)return;
     if(this.auto)this.heldShot=this.shotHour;
     hud.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,this.angle,this.zoom];
   };
   hud.onpointermove=e=>{if(drag){this.angle=drag[2]+(e.clientX-drag[0])*.009;this.zoom=clamp(drag[3]+(e.clientY-drag[1])*.006,.4,2);}};
   hud.onlostpointercapture=()=>drag=null;
   hud.onwheel=e=>{if(e.target!==hud)return;e.preventDefault();this.zoom=clamp(this.zoom+e.deltaY*.001,.4,2);};
 }
 seek(hour){
   this.play=false;this.hour=hour;this.still=null;this.windowNoteUntil=0;
   this.motionTime=this.driftX=this.driftZ=0;
   this.commentary.skipAtNextFrame();
   this.stopVoice();
 }
 camera(i,requested=false){
   if(i!==6)this.windowNoteUntil=0;
   else if(requested&&this.cam!==6)this.windowNoteUntil=performance.now()+11000;
   this.heldShot=null;
   this.cam=i;this.angle=0;this.zoom=1;
   for(const b of document.querySelectorAll('[data-cam]'))b.setAttribute('aria-pressed',+b.dataset.cam===i);
   for(const b of $('cityImpactViews').children)b.setAttribute('aria-pressed',+b.dataset.impactCam===i);
 }

 updateCityStops(){
   const stops=this.site.cityDemo?CITY_DEMO_STOPS.map(([hour,label])=>[hour,!this.extremeCity&&label==='终局'?'有限对照':label]):
     cityMilestones(this.data,this.cityScenario,this.extremeCity);
   $('cityDemoStops').replaceChildren(...stops.map(([hour,label])=>{
     const button=document.createElement('button');
     button.type='button';button.textContent=label;button.title='+'+hour+'h';
     button.onclick=()=>this.seek(hour);
     return button;
   }));
 }

 enter(site){
   this.render??=buildScene(this.theater.T,this.map.models);
   this.flashTime=null;this.nextFlash=0;this.site=site;this.hour=site.hour;this.active=true;this.play=!!site.example;this.camera(0);
   $('fictionBadge').hidden=!site.fiction;
   $('siteLocations').hidden=!!(site.fiction||site.cityDemo);
   $('gameExit').textContent=site.fiction?'返回日本全域':'返回地图';
   this.station=null;
   this.configure(site.point);
   if(site.point?.island)this.camera(2);
   if(this.citywide&&(site.cityDemo||site.point?.cityMode))this.camera(7);
   for(const b of document.querySelectorAll('#cityScenes button'))b.setAttribute('aria-pressed',b.id===site.example);
   if(site.example)this.hour=Math.max(0,this.peakTime-8);
   $('lockSite').onclick=()=>this.configure(this.station||{lon:this.lon,lat:this.lat});
   $('stationList').onclick=()=>this.compare();
   $('radarToggle').onclick=()=>{
     const panel=$('radarPanel');
     panel.hidden=!panel.hidden;
     $('radarToggle').setAttribute('aria-pressed',String(!panel.hidden));
     if(!panel.hidden)this.radar(Math.floor(this.hour));
   };
   $('nextStorm').onclick=()=>{
     const next=this.report.find(r=>r.hour!==null&&r.hour>this.hour);
     if(next)this.seek(next.hour);
   };
   $('followSite').onclick=()=>this.configure(null);
   this.notify();return true;
 }
 radar(i){
   const {frames}=this.site,station=this.station;
   const canvas=$('stationRadar'),c=canvas.getContext('2d');
   const at=j=>new Map(frames[j].storms.map(s=>[s.sourceId,s]));
   const current=at(i),past=at(Math.max(0,i-1));
   const offset=s=>[(s.lon-station.lon)*111.2*Math.cos((s.lat+station.lat)*Math.PI/360),(station.lat-s.lat)*111.2];
   const targets=[];
   let extent=100;
   this.report.forEach(({storm,hour},n)=>{
     const s=current.get(storm.sourceId);
     if(!s||s.status==='dissipated')return;
     const [x,y]=offset(s),[px,py]=offset(past.get(s.sourceId)||s);
     const km=distance(s.lon,s.lat,station.lon,station.lat);
     extent=Math.max(extent,km+radiusAt(s,7)*1.25);
     targets.push({s,x,y,px,py,km,hour,n,color:'hsl('+n*137.5+' 85% 72%)'});
   });
   const range=Math.ceil(extent/100)*100,scale=144/range;
   c.fillStyle='#061e2a';c.fillRect(0,0,480,360);
   c.strokeStyle='#31515e';c.lineWidth=2;
   for(const r of [48,96,144]){
     c.beginPath();c.arc(240,180,r,0,Math.PI*2);c.stroke();
   }
   c.font='20px system-ui';c.fillStyle='#bce9ee';
   c.fillText('北 ↑',12,26);c.fillText(range+' km',12,344);c.fillText('七级风圈',380,344);
   const follow=s=>{this.site.storm=s;this.configure(null);};
   const buttons=targets.map(t=>{
     const {s,x,y,px,py,n,color,km,hour}=t;
     const X=t.X=240+x*scale,Y=t.Y=180+y*scale;
     c.strokeStyle=c.fillStyle=color;
     if(windRings(s).includes(7)){
       c.beginPath();
       for(let j=0;j<=48;j++){
         const a=j*Math.PI/24,r=radiusAt(s,7,a)*scale;
         c.lineTo(X+r*Math.cos(a),Y-r*Math.sin(a));
       }
       c.stroke();
     }
     c.beginPath();c.arc(X,Y,7,0,2*Math.PI);c.fill();
     if(px!==x||py!==y){
       c.save();c.translate(X,Y);c.rotate(Math.atan2(y-py,x-px));
       c.beginPath();c.moveTo(0,0);c.lineTo(28,0);c.lineTo(19,-6);c.moveTo(28,0);c.lineTo(19,6);c.stroke();c.restore();
     }
     const b=document.createElement('button'),change=km-Math.hypot(px,py);
     b.style.color=color;
     b.textContent=(n+1)+' '+displayName(s)+' · '+Math.round(km)+' km · '+(change>1?'远离':change< -1?'接近':'平稳')+
       (hour===null?' · 未影响':hour>i?' · 距峰 '+(hour-i)+'h':hour===i?' · 峰值':' · 已过峰');
     b.onclick=()=>follow(s);
     return b;
   });
   const clusters=[];
   for(const t of targets){
     const group=clusters.find(g=>Math.hypot(t.X-g.X,t.Y-g.Y)<32);
     if(group)group.count++;else clusters.push({...t,count:1});
   }
   c.fillStyle='#fff';
   for(const g of clusters)c.fillText(g.count>1?'×'+g.count:String(g.n+1),g.X+10,g.Y+23);
   c.fillRect(234,174,12,12);c.fillText('本站',250,164);
   canvas.onclick=e=>{
     const rect=canvas.getBoundingClientRect();
     let best=26,chosen;
     for(const t of targets){
       const d=Math.hypot(t.X-(e.clientX-rect.left)*480/rect.width,t.Y-(e.clientY-rect.top)*360/rect.height);
       if(d<best){best=d;chosen=t;}
     }
     if(chosen)follow(chosen.s);
   };
   const list=$('radarTargets'),scroll=list.scrollTop;
   list.replaceChildren(...buttons);
   list.scrollTop=scroll;
 }
 compare(){
   this.play=false;
   this.stopVoice();
   const dialog=$('stationDialog');
   const current=new Map(this.data[Math.floor(this.hour)].hits.map(h=>[h.id,h]));
   $('reportTitle').textContent=this.follow?'选择追风目标':(this.region||this.coord)+' · '+this.report.length+' 场对比';
   $('stationNote').textContent='跟随单场 · 保留地图选择';
   if(!this.follow){
     const top=k=>this.report.reduce((best,r)=>(r[k]||0)>(best?.[k]||0)?r:best,null);
     const longest=top('hours'),heavy=top('load');
     $('reportTitle').textContent=(this.region||this.coord)+' · 全程报告';
     $('stationNote').textContent='合成风峰 '+this.data[this.peakTime].wind.toFixed(1)+' m/s · 雨峰 '+this.data[this.wet].rain.toFixed(1)+' mm/h · 累计 '+this.data.at(-1).accum.toFixed(1)+' mm'+
       (longest?'\n影响最长：'+displayName(longest.storm)+'（'+longest.hours+' 个整点）':'')+
       (heavy?'\n风雨负荷最高：'+displayName(heavy.storm)+'（模拟指标，非实测损失）':'')+
       '\n实验 +'+this.hour.toFixed(1)+'h · 风向合成，雨强相加';
   }
   if(!this.follow){
     if(!this.site.cities){
       const {frames,ids,storm}=this.site;
       this.site.cities=[['上海',121.49,31.24],['东京湾',139.75,35.62]].map(([name,lon,lat])=>{
         const {data}=observe(frames,ids,storm,{lon,lat},()=>true);
         return name+' '+data.at(-1).peak.toFixed(1)+' m/s · '+data.at(-1).accum.toFixed(1)+' mm';
       }).join(' ｜ ');
     }
     $('stationNote').append('\n同组对比（风峰 · 累计雨量）\n'+this.site.cities+'\n');
     for(const [name,h] of [['起始画面',0],['结束画面',this.end]]){
       const b=document.createElement('button');b.textContent=name;
       b.onclick=()=>{this.seek(h);dialog.close();};
       $('stationNote').append(b);
     }
   }
   $('stationRows').replaceChildren(...this.report.map(({storm,wind,rain,hour},i)=>{
     const line=document.createElement('article'),label=document.createElement('div');
     const hit=current.get(storm.sourceId);
     label.textContent=(i+1)+' · '+displayName(storm);
     line.append(label);
     if(!this.follow){
       const stats=document.createElement('small');
       stats.textContent=hour===null?'全程未影响本站':
         (hit?'当前 '+hit.wind.toFixed(1)+' m/s · '+hit.rain.toFixed(1)+' mm/h':'当前无影响')+
         ' ｜ 峰值 '+wind.toFixed(1)+' m/s · '+rain.toFixed(1)+' mm/h';
       label.append(stats);
       if(hour!==null){
         const peak=document.createElement('button');
         peak.textContent=(wind?'风峰':'雨峰')+' +'+hour+'h';
         peak.onclick=()=>{this.seek(hour);dialog.close();};
         line.append(peak);
       }
     }
     const track=document.createElement('button');
     track.textContent='跟随';
     track.onclick=()=>{this.site.storm=storm;this.configure(null);dialog.close();};
     if(!this.site.cityDemo&&!this.site.fiction)line.append(track);
     return line;
   }));
   dialog.showModal();
 }
 configure(point){
   this.stopVoice();
   this.auto=false;
   this.motionTime=this.driftX=this.driftZ=0;
   this.commentary.reset();this.caption=null;this.windowNoteUntil=0;
   this.voiceFailures=new Map();
   const {storm,frames,ids}=this.site;
   this.follow=!point;
   $('radarPanel').hidden=true;
   $('radarToggle').setAttribute('aria-pressed','false');
   $('radarToggle').hidden=$('nextStorm').hidden=this.follow;
   if(point)this.station=point;
   $('lockSite').textContent=this.follow&&this.station?'返回原站':'定在此处';
   $('stationList').textContent=(this.follow?'选台风':'报告')+' · '+ids.size;
   $('stationList').hidden=this.follow&&ids.size<2;
   const {data,events}=observe(frames,ids,storm,point,(x,y)=>this.map.isLand(x,y));
   this.citywide=!!(point&&(this.site.cityDemo||data[0].urban&&data.some(sample=>sample.overlap.count>=2)));
   this.cityScenario=this.citywide?cityScenario(data,this.site.cityDemo):{window:null};
   this.extremeCity=!!this.site.cityDemo;
   $('cityExtreme').checked=this.extremeCity;
   $('cityExtremeOption').hidden=!this.cityScenario.window;
   $('cityDemoControls').hidden=!this.citywide;
   $('cityImpact').hidden=!this.citywide;
   $('cityView').hidden=!this.citywide;
   if(this.citywide)writeLabel('cityImpactPlace',(district(point.lon,point.lat)||point.name||'地图定点')+' · 合成城区 · 虚构模拟，非实况');
   if(!this.citywide&&this.cam===7)this.camera(0);
   this.report=stationReport(frames,ids,data);
   const strip=$('impactStrip');
   strip.hidden=this.follow||ids.size<2;
   strip.replaceChildren();
   this.chips=new Map();
   if(!strip.hidden)for(const row of this.report){
     const chip=document.createElement('button');
     chip.disabled=row.hour===null;
     chip.onclick=()=>this.seek(row.hour);
     strip.append(chip);this.chips.set(row.storm.sourceId,chip);
   }
   this.stripHour=-1;
   this.data=data;this.end=data.length-1;
   if(this.citywide)this.updateCityStops();
   const maxAt=key=>data.reduce((best,v,i)=>v[key]>data[best][key]?i:best,0);
   this.peakTime=maxAt('wind');
   $('peakWind').disabled=!data[this.peakTime].wind;
   const high=maxAt('pond');
   if(point&&data[high].land&&data[high].pond>10)events.push({hour:high,label:'积水最深'});
   const wet=maxAt('rain');
   this.wet=wet;this.radarHour=-1;
   if(data[wet].rain)events.push({hour:wet,label:'雨最强'});
   for(const [hour,v] of data.entries()){
     const prev=data[hour-1];
     if(point){
       if(v.eye&&!prev?.eye)events.push({hour,label:'进入眼区'});
       if(prev?.eye&&!v.eye)events.push({hour,label:'离开眼区'});
       if(v.wind>=13.9&&!(prev?.wind>=13.9))events.push({hour,label:'起七级风'});
       if(v.wind<13.9&&prev?.wind>=13.9)events.push({hour,label:'降至七级以下'});
     }else if(v.status&&prev?.status!==v.status){
       events.push({hour,label:!prev?.status?'生成':v.grade});
     }
   }
   events.sort((a,b)=>a.hour-b.hour);
   const best=point&&bestWindow(data);
   if(best)events.unshift({hour:best.hour,label:'叠加最强'});
   this.cues=events.map(e=>e.wind?{hour:e.hour,label:'风速峰值'}:e);
   if(data[this.peakTime].wind)this.cues.unshift({hour:this.peakTime,label:'最强风'});
   this.cues.sort((a,b)=>a.hour-b.hour);
   $('highlights').disabled=!this.cues.length;
   $('passages').scrollLeft=0;
   const ceiling=Math.max(10,Math.ceil(Math.max(data[wet].rain,data[this.peakTime].wind)/10)*10);
   for(const key of ['wind','rain']){
     $('trace-'+key).setAttribute('points',data.map((v,i)=>[640*i/(this.end||1),46-43*v[key]/ceiling].join(',')).join(' '));
   }
   $('traceScale').textContent='0–'+ceiling;
   $('localHour').max=this.end;
   $('followSite').setAttribute('aria-pressed',this.follow);
   $('lockSite').setAttribute('aria-pressed',!this.follow);
   $('passages').replaceChildren(...events.map(({hour,label,wind})=>{
     const b=document.createElement('button');
     b.textContent='+'+hour+'h · '+label+(wind?' '+wind.toFixed(1)+' m/s':'');
     b.title=b.textContent;
     b.onclick=()=>this.seek(hour);
     return b;
   }));
   this.hour=clamp(this.hour,0,this.end);
   this.locate(data[Math.floor(this.hour)]);
 }
 locate(v){
   this.lon=v.lon;this.lat=v.lat;
   this.land=v.terrain>=.5;this.coast=v.terrain>0&&v.terrain<1;this.city=this.land||this.coast;
   this.region=district(v.lon,v.lat);
   if(this.region)this.city=this.coast=true;
   this.coord=v.lon.toFixed(2)+'°E · '+Math.abs(v.lat).toFixed(2)+(v.lat<0?'°S':'°N');
 }
 exit(){
   this.stopVoice();
   if(!this.active)return;
   this.active=false;this.notify();
   if(!this.theater.renderer.getContext().isContextLost()){
     this.theater.resize();this.theater.update(0,false,true);
   }
 }
 update(dt,reduced){
   const rate=this.auto?highlightAt(this.cues,this.hour).rate:this.rate;
   this.motionStep=this.play&&!reduced?Math.min(dt,.1):0;
   this.motionTime+=this.motionStep;
   const finishing=this.play&&this.hour<this.end;
   if(this.play)this.hour=Math.min(this.end,this.hour+dt*.7*rate);
   if(this.hour>=this.end)this.play=false;
   if(!this.play)this.stopVoice();
   if(this.play)this.still=null;
   else{
     const last=this.still;
     if(last&&last.data===this.data&&last.hour===this.hour&&last.cam===this.cam&&
        last.angle===this.angle&&last.zoom===this.zoom&&last.reduced===reduced&&
        last.cityMesh===this.map.models.city&&last.quality===this.theater.quality)return;
     this.still={data:this.data,hour:this.hour,cam:this.cam,angle:this.angle,zoom:this.zoom,reduced,
       cityMesh:this.map.models.city,quality:this.theater.quality};
   }
   const i=Math.floor(this.hour),a=this.data[i],b=this.data[Math.min(i+1,this.end)],f=this.hour-i;
   if(!this.follow&&this.radarHour!==i){
     this.radarHour=i;
     if(!$('radarPanel').hidden)this.radar(i);
     this.upcoming=this.report.find(r=>r.hour!==null&&r.hour>i);
     $('nextStorm').disabled=!this.upcoming;
   }
   if($('highlights').getAttribute('aria-pressed')!==String(this.auto))$('highlights').setAttribute('aria-pressed',this.auto);
   writeLabel('highlights',this.auto?'退出回放':'精彩回放');
   writeLabel('siteRate',rate+'×');
   writeLabel('liveCue',this.auto?highlightAt(this.cues,this.hour).label:'');
   const v={};
   const finite=this.citywide?a.cityDamage+f*(b.cityDamage-a.cityDamage):0;
   const window=this.cityScenario.window;
   const infinity=!!(this.citywide&&this.extremeCity&&window&&this.hour>=window.end);
   const ramping=!!(this.citywide&&this.extremeCity&&window&&this.hour>window.start);
   const progress=fictionalProgress(this.hour,finite,this.citywide&&this.extremeCity,window);
   v.citywide=this.citywide;
   v.cityDamage=Math.max(this.site.collapseAt?.(this.hour)??0,progress);
   v.collapse=v.cityDamage;
   v.gridStress=a.gridStress+f*(b.gridStress-a.gridStress);
   v.cross=a.hits[1];
   v.overlap=a.overlap.load+f*(b.overlap.load-a.overlap.load);
   for(const k of ['wind','rain','peak','total','treeLoad','roofLoad','pond','accum','swell','lon','lat','terrain'])v[k]=a[k]+f*(b[k]-a[k]);
   v.dir=a.dir+f*Math.atan2(Math.sin(b.dir-a.dir),Math.cos(b.dir-a.dir));
   v.area=this.follow?(district(v.lon,v.lat)||a.area):a.area;
   if(a.junction){
     v.junction=a.junction.map((value,index)=>value+(b.junction[index]-value)*f);
     v.junctionStage=junctionStage(v.junction,v.rain,v.wind);
   }
   if(a.area!==b.area)for(const key of ['peak','treeLoad','roofLoad'])v[key]=a[key];
   this.locate(v);
   $('windowView').hidden=!this.city;
   if(!this.city&&this.cam===6)this.camera(0);
   $('traceCursor').style.left=100*this.hour/(this.end||1)+'%';
   const from=['西','西北','北','东北','东','东南','南','西南'][(Math.round(v.dir*4/Math.PI)+8)%8];
   const phase=this.follow?a.grade+(a.pressure&&a.status!=='dissipated'?' · 中心 '+Math.round(a.pressure)+' hPa':''):
     (a.eye?'模拟眼区 · ':'')+'累计 '+v.accum.toFixed(1)+' mm'+(this.city?' · '+(v.pond>160?'深积水':v.pond>60?'明显积水':v.pond>10?'浅积水':'无积水'):'');
   writeLabel('sitePhase',phase+' · '+(v.wind<.3?'静风':from+'风 '+beaufort(v.wind)+' 级')+
     (v.junctionStage?' · '+v.junctionStage:''));
   const {storm,example,ids}=this.site;
   $('siteTitle').textContent=this.site.cityDemo?'东京湾 · 十二场虚构风暴':this.site.fiction?'东京湾 · 虚构 '+displayName(storm):this.follow?'跟随 · '+displayName(storm)+(a.status==='dissipated'?' · 已消散':!a.status?' · 待生成':' · 最大风速带'):
     (this.region||this.station?.name||'定点')+' · '+(example?this.site.point.year+' '+displayName(storm):ids.size+' 场台风');
   if(this.chips.size&&this.stripHour!==i){
     this.stripHour=i;
     const hits=new Map(a.hits.map(h=>[h.id,h]));
     const present=new Set(this.site.frames[i].storms.map(s=>s.sourceId));
     for(const {storm:s,hour,first,last} of this.report){
       const chip=this.chips.get(s.sourceId),h=hits.get(s.sourceId);
       chip.classList.toggle('affecting',!!h);
       chip.textContent=displayName(s)+' · '+(h?h.wind.toFixed(1)+' m/s · '+h.rain.toFixed(1)+' mm/h':
         !present.has(s.sourceId)?'待生成':hour===null?'全程未影响':i<first?'预计 +'+first+'h 起':i>last?'已离开':'暂歇');
     }
   }
   $('contributors').textContent=this.follow?(this.coast?'近岸':this.city?'内陆':'外海'):
     a.hits.length?'本站影响 '+a.hits.length+'/'+ids.size+' · 主导 '+a.hits[0].name:'当前无风暴影响';
   this.wind=v.wind;this.rain=v.rain;
   this.pond=v.pond;v.eye=Number(a.eye)*(1-f)+Number(b.eye)*f;
   this.junction=v.junction?{runoff:v.junction,stage:v.junctionStage,rain:v.rain}:null;
   if(this.region)v.terrain=.5;
   this.damage=this.render(this.theater.renderer,this,v,reduced);
   this.cityImpact=null;
   if(this.citywide){
     const stage=cityStage(progress,infinity,ramping);
     this.cityImpact={...this.damage.citywide,progress,finite,active:a.overlap.count,infinity,stage};
     const {collapsed,total,sectors}=this.cityImpact;
     writeLabel('cityImpactTitle',stage);
     const percent=infinity?100:Math.min(99,Math.round(progress*100));
     writeLabel('cityImpactStatus','同时影响 '+a.overlap.count+' / '+ids.size+' 场 · 城区负荷 '+percent+'% · 坍塌 '+collapsed+'/'+total);
     const street=this.damage.street;
     $('streetImpactStatus').hidden=this.cam===7;
     writeLabel('streetImpactStatus','街道 · 受损 '+street.damaged+' · 坍塌 '+street.collapsed+'/'+street.total);
     this.citySectorLabels.forEach((label,index)=>{
       const sector=sectors[index];
       const text=CITY_SECTORS[index]+' '+sector.collapsed+'/20';
       if(label.textContent!==text)label.textContent=text;
       label.dataset.level=sector.collapsed===20?'lost':sector.collapsed||sector.damaged?'damage':'safe';
     });
   }
   const now=performance.now(),previous=this.data[Math.max(0,i-1)],next=this.upcoming;
   this.caption=commentaryCue(v,{...previous,eye:a.eye||previous.eye},{
     follow:this.follow,city:this.city,water:!this.city||this.coast,hits:a.hits,overlapCount:a.overlap.count,
     upcoming:!this.follow&&ids.size>1&&next&&next.hour-i<=12?{name:displayName(next.storm),hours:next.hour-i}:null,
     windowNote:this.cam===6&&now<this.windowNoteUntil
   });
   this.commentary.observe(this.caption.id);
   writeLabel('stormCaption',this.commentary.subtitle(this.caption));
   const lightning=this.flashTime&&now-this.flashTime*1000<1750;
   if(this.play&&(this.impacts?.some(event=>event.distance<50)||lightning)){
     this.stopVoice();
     this.commentary.defer(now+(lightning?4800:1600));
   }
   this.swell=v.swell;
   this.narrate();
   writeLabel('localWind',(this.site.fiction?'有限视听代理 · ':this.site.cityDemo?'渲染值 · ':'')+v.wind.toFixed(1)+' m/s · '+v.rain.toFixed(1)+' mm/h');
   writeLabel('damage',this.coord+(this.city?' · 倒树 '+this.damage.trees+' · 屋损 '+this.damage.roofs+
     (this.site.fiction||this.citywide?' · 坍塌 '+this.damage.collapsed:''):this.follow?'':' · 外海'));
   writeLabel('localTime','+'+this.hour.toFixed(1)+'h');
   $('localHour').value=this.hour;
   writeLabel('localPlay',this.play?'暂停':this.hour>=this.end?'重播':'播放');
   if(finishing&&this.hour===this.end&&!this.follow&&!this.site.fiction&&!this.site.cityDemo&&!this.extremeCity&&!$('stationDialog').open)this.compare();
   this.notify();
 }
 get diagnostics(){return {follow:this.follow,lon:this.lon,lat:this.lat,active:this.active,cam:this.cam,hour:this.hour,wind:this.wind,damage:this.damage,pond:this.pond,region:this.region,city:this.city,cityGeometry:this.cityGeometry,junction:this.junction,cityImpact:this.cityImpact};}
}
