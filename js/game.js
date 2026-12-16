import {weatherAt,clamp,displayName,eyeRadius,asymmetry,describe,beaufort} from './rules.js?v=7f7bb9e25182';
import {buildScene} from './impact.js?v=7f7bb9e25182';
const $=id=>document.getElementById(id);
function district(lon,lat){
  if(Math.hypot(lon-121.49,lat-31.24)<.15)return '上海 · 黄浦江';
  if(Math.hypot(lon-139.75,lat-35.62)<.15)return '东京湾';
  return '';
}
export function observe(frames,ids,storm,point,isLand){
  let soil=0,pond=0,fatigue=0,treeLoad=0,roofLoad=0;
  const exposure=new Map();
  const peaks=new Map(),events=[];
  let peak=0,total=0,lastLand,accum=0,lastRain=0,swell=0,dir=0;
  const origin=point?null:frames.find(f=>f.storms.some(s=>s.sourceId===storm.sourceId))?.storms.find(s=>s.sourceId===storm.sourceId);
  const data=frames.map(({storms},hour)=>{
    const target=storms.find(s=>s.sourceId===storm.sourceId);
    const s=target||origin||storm;
    const lon=point?.lon??s.lon,lat=point?.lat??s.lat;
    const land=isLand(lon,lat);
    const coast=Array.from({length:8},(_,i)=>i*Math.PI/4).some(a=>isLand(lon+.22*Math.cos(a),lat+.22*Math.sin(a))!==land);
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
    const wind=hits[0]?.wind||0;
    const districtName=district(lon,lat);
    const area=point?'station':districtName||((land||coast?'land':'water')+Math.round(lon*2)+':'+Math.round(lat*2));
    if(!point)peak=treeLoad=roofLoad=exposure.get(area)||0;
    peak=Math.max(peak,wind);
    exposure.set(area,peak);
    // World axes: +X east, -Z north. Retain wave energy through a short lull.
    if(wind)dir=hits[0].dir;
    swell=Math.max(wind,swell*.84);
    const interval=hour?(lastRain+rain)/2:0;
    accum+=interval;
    lastRain=rain;
    total=point?total*.88+interval:rain*3;
    // Dimensionless exposure indices for the illustrative street, not measured depths.
    if(point){
      soil=clamp(soil*.976+interval/340,0,1);
      pond=Math.max(0,pond*.962+interval*(.48+.52*soil)-5);
      fatigue=fatigue*.94+Math.max(0,wind-17)**2/650;
    }
    treeLoad=Math.max(treeLoad,wind*(1+.18*soil));
    roofLoad=Math.max(roofLoad,wind+Math.min(5,fatigue));
    return {area,wind,rain,peak,total,treeLoad,roofLoad,pond,lon,lat,land,coast,hits,dir,eye,swell,accum,
      grade:target?describe(target).name:'待生成',pressure:target?.pressure,
      terrain:coast?.5:land?1:0,status:target?.status};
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
 if(v.eye>.5)return '这里进入了模拟风眼。短暂的平静不代表台风已经过去。';
 if(prev.eye&&!follow&&v.wind>prev.wind)return '风眼远离，风又强了起来。留意雨丝偏转的方向。';
 if(!follow&&v.pond>30&&v.rain<8)return '雨势已弱，街面积水还在。排水需要时间。';
 if(water&&v.swell>v.wind+6)return '风已减弱，水面仍在起伏。浪比风更晚平息。';
 if(v.wind-prev.wind>5)return '风速正在快速上升。风速翻倍，风压约为原来的四倍。';
 if(v.rain>18)return '密集的雨滴散射光线，远处的轮廓开始模糊。';
 if(water&&v.wind>17)return '浪尖破碎，泡沫被强风拉成长条，指向下风侧。';
 if(v.wind>17)return '强风穿过楼群，楼角和狭窄街道容易出现局地强风。';
 if(v.rain>2)return '风把下落的雨滴推向一侧。雨线越斜，横向风的影响越明显。';
 if(follow)return '镜头跟随最大风速带。台风最强的风通常出现在眼墙附近。';
 return '这里是固定观测点。台风中心的最大风速，不等于这里的风速。';
}
export class StormGame{
 constructor(theater,map,notify){
   this.theater=theater;this.map=map;this.notify=notify;this.active=false;this.rate=1;
   $('highlights').onclick=()=>{
     this.auto=!this.auto;
     this.heldShot=null;
     if(this.auto){
       if(this.hour>=this.end||this.hour>this.cues.at(-1).hour)this.hour=Math.max(0,this.cues[0].hour-4);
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
   this.captions=true;
   const voice=document.createElement('button');
   voice.id='voiceGuide';voice.textContent='中文旁白';voice.setAttribute('aria-pressed','false');
   $('captionToggle').after(voice);
   const synth=window.speechSynthesis;
   this.stopVoice=()=>{
     if(this.utterance){this.utterance=null;synth.cancel();}
     this.spoken='';
   };
   const unavailable=()=>{
     this.voice=false;voice.textContent='仅字幕';voice.setAttribute('aria-pressed','false');
     voice.title='未找到可用的本地中文语音';
   };
   this.narrate=()=>{
     if(!this.voice||!this.play||document.hidden||this.utterance)return;
     const line=$('stormCaption').textContent;
     if(!line||line===this.spoken)return;
     const speaker=synth.getVoices().find(v=>v.localService&&/^zh[-_]CN/i.test(v.lang));
     if(!speaker)return unavailable();
     const u=new SpeechSynthesisUtterance(line);
     this.utterance=u;this.spoken=line;
     u.voice=speaker;u.lang=speaker.lang;u.rate=1.04;u.volume=.78;
     u.onend=()=>{if(this.utterance===u)this.utterance=null;};
     u.onerror=()=>{if(this.utterance===u){this.utterance=null;unavailable();}};
     synth.speak(u);
   };
   if(!synth||!window.SpeechSynthesisUtterance){unavailable();voice.disabled=true;}
   else synth.getVoices();
   voice.onclick=()=>{
     this.voice=!this.voice;
     voice.setAttribute('aria-pressed',String(this.voice));
     voice.textContent=this.voice?'关闭旁白':'中文旁白';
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
     this.play=false;this.hour=clamp((e.clientX-box.left)/box.width,0,1)*this.end;
   };
   $('localHour').oninput=e=>{this.hour=+e.target.value;this.play=false;};
   $('localPlay').onclick=()=>{if(this.hour>=this.end)this.hour=0;this.play=!this.play;};
   $('peakWind').onclick=()=>{this.hour=this.peakTime;this.play=false;};
   for(const b of hud.querySelectorAll('[data-cam]'))b.onclick=()=>this.camera(+b.dataset.cam);
   $('clearView').onclick=()=>{
     const clean=hud.classList.toggle('clear-view');
     $('clearView').textContent=clean?'展开面板':'收起面板';
     $('clearView').setAttribute('aria-pressed',clean);
   };
   let drag;
   hud.onpointerdown=e=>{
     if(e.target!==hud)return;
     if(this.auto)this.heldShot=this.shotHour;
     hud.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,this.angle,this.zoom];
   };
   hud.onpointermove=e=>{if(drag){this.angle=drag[2]+(e.clientX-drag[0])*.009;this.zoom=clamp(drag[3]+(e.clientY-drag[1])*.006,.4,2);}};
   hud.onlostpointercapture=()=>drag=null;
   hud.onwheel=e=>{e.preventDefault();this.zoom=clamp(this.zoom+e.deltaY*.001,.4,2);};
 }
 camera(i){
   this.heldShot=null;
   this.cam=i;this.angle=0;this.zoom=1;
   for(const b of document.querySelectorAll('[data-cam]'))b.setAttribute('aria-pressed',+b.dataset.cam===i);
 }

 enter(site){
   this.render??=buildScene(this.theater.T,this.map.models);
   this.flashTime=null;this.nextFlash=0;this.site=site;this.hour=site.hour;this.active=true;this.play=!!site.example;this.camera(0);
   this.station=null;
   this.configure(site.point);
   for(const b of document.querySelectorAll('#cityScenes button'))b.setAttribute('aria-pressed',b.id===site.example);
   if(site.example)this.hour=Math.max(0,this.peakTime-8);
   $('lockSite').onclick=()=>this.configure(this.station||{lon:this.lon,lat:this.lat});
   $('stationList').onclick=()=>this.compare();
   $('followSite').onclick=()=>this.configure(null);
   this.notify();return true;
 }
 compare(){
   this.play=false;
   this.stopVoice();
   const dialog=$('stationDialog');
   const current=new Map(this.data[Math.floor(this.hour)].hits.map(h=>[h.id,h]));
   $('reportTitle').textContent=this.follow?'选择追风目标':(this.region||this.coord)+' · '+this.report.length+' 场对比';
   $('stationNote').textContent=this.follow?'跟随单场 · 保留地图选择':'实验 +'+this.hour.toFixed(1)+'h · 本站风速取最强一场，雨强相加。各场峰值独立统计。';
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
         peak.onclick=()=>{this.hour=hour;dialog.close();};
         line.append(peak);
       }
     }
     const track=document.createElement('button');
     track.textContent='跟随';
     track.onclick=()=>{this.site.storm=storm;this.configure(null);dialog.close();};
     line.append(track);return line;
   }));
   dialog.showModal();
 }
 configure(point){
   this.stopVoice();
   this.auto=false;
   this.motionTime=this.driftX=this.driftZ=0;
   this.captionUntil=0;
   const {storm,frames,ids}=this.site;
   this.follow=!point;
   if(point)this.station=point;
   $('lockSite').textContent=this.follow&&this.station?'返回原站':'定在此处';
   $('stationList').textContent=(this.follow?'选台风':'对比')+' · '+ids.size;
   $('stationList').hidden=ids.size<2;
   const {data,events}=observe(frames,ids,storm,point,(x,y)=>this.map.isLand(x,y));
   this.report=stationReport(frames,ids,data);
   const strip=$('impactStrip');
   strip.hidden=this.follow||ids.size<2;
   strip.replaceChildren();
   this.chips=new Map();
   if(!strip.hidden)for(const row of this.report){
     const chip=document.createElement('button');
     chip.disabled=row.hour===null;
     chip.onclick=()=>{this.hour=row.hour;this.play=false;};
     strip.append(chip);this.chips.set(row.storm.sourceId,chip);
   }
   this.stripHour=-1;
   this.data=data;this.end=data.length-1;
   const maxAt=key=>data.reduce((best,v,i)=>v[key]>data[best][key]?i:best,0);
   this.peakTime=maxAt('wind');
   $('peakWind').disabled=!data[this.peakTime].wind;
   const high=maxAt('pond');
   if(point&&data[high].land&&data[high].pond>10)events.push({hour:high,label:'积水最深'});
   const wet=maxAt('rain');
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
     b.onclick=()=>{this.hour=hour;this.play=false;};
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
   this.voice=false;
   $('voiceGuide').setAttribute('aria-pressed','false');
   if(!$('voiceGuide').disabled)$('voiceGuide').textContent='中文旁白';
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
   if(this.play)this.hour=Math.min(this.end,this.hour+dt*.7*rate);
   if(this.hour>=this.end)this.play=false;
   if(!this.play)this.stopVoice();
   if(this.play)this.still=null;
   else{
     const last=this.still;
     if(last&&last.data===this.data&&last.hour===this.hour&&last.cam===this.cam&&
        last.angle===this.angle&&last.zoom===this.zoom&&last.reduced===reduced)return;
     this.still={data:this.data,hour:this.hour,cam:this.cam,angle:this.angle,zoom:this.zoom,reduced};
   }
   const i=Math.floor(this.hour),a=this.data[i],b=this.data[Math.min(i+1,this.end)],f=this.hour-i;
   $('highlights').setAttribute('aria-pressed',this.auto);
   $('highlights').textContent=this.auto?'退出回放':'精彩回放';
   $('siteRate').textContent=rate+'×';
   $('liveCue').textContent=this.auto?highlightAt(this.cues,this.hour).label:'';
   const v={};
   for(const k of ['wind','rain','peak','total','pond','accum','swell','lon','lat','terrain'])v[k]=a[k]+f*(b[k]-a[k]);
   v.dir=a.dir+f*Math.atan2(Math.sin(b.dir-a.dir),Math.cos(b.dir-a.dir));
   v.area=this.follow?(district(v.lon,v.lat)||a.area):a.area;
   if(a.area!==b.area)v.peak=a.peak;
   this.locate(v);
   $('traceCursor').style.left=100*this.hour/(this.end||1)+'%';
   const from=['西','西北','北','东北','东','东南','南','西南'][(Math.round(v.dir*4/Math.PI)+8)%8];
   const phase=this.follow?a.grade+(a.pressure&&a.status!=='dissipated'?' · 中心 '+Math.round(a.pressure)+' hPa':''):
     (a.eye?'模拟眼区 · ':'')+'累计 '+v.accum.toFixed(1)+' mm'+(this.city?' · '+(v.pond>160?'深积水':v.pond>60?'明显积水':v.pond>10?'浅积水':'无积水'):'');
   $('sitePhase').textContent=phase+' · '+(v.wind<.3?'静风':from+'风 '+beaufort(v.wind)+' 级');
   const {storm,example,ids}=this.site;
   $('siteTitle').textContent=this.follow?'跟随 · '+displayName(storm)+(a.status==='dissipated'?' · 已消散':!a.status?' · 待生成':' · 最大风速带'):
     (this.region||'定点')+' · '+(example?this.site.point.year+' '+displayName(storm):ids.size+' 场台风');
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
   if(this.region)v.terrain=.5;
   this.damage=this.render(this.theater.renderer,this,v,reduced);
   const now=performance.now(),inEye=v.eye>.5;
   if(!this.play||now>=this.captionUntil||inEye!==this.captionEye){
     $('stormCaption').textContent=explainScene(v,this.data[Math.max(0,i-1)],!this.city||this.coast,this.follow);
     this.captionUntil=now+3600;this.captionEye=inEye;
   }
   this.swell=v.swell;
   this.narrate();
   $('localWind').textContent=v.wind.toFixed(1)+' m/s · '+v.rain.toFixed(1)+' mm/h';
   $('damage').textContent=this.coord+(this.city?' · 倒树 '+this.damage.trees+' · 屋损 '+this.damage.roofs:this.follow?'':' · 外海');
   $('localTime').textContent='+'+this.hour.toFixed(1)+'h';
   $('localHour').value=this.hour;
   $('localPlay').textContent=this.play?'暂停':this.hour>=this.end?'重播':'播放';
   this.notify();
 }
 get diagnostics(){return {follow:this.follow,lon:this.lon,lat:this.lat,active:this.active,cam:this.cam,hour:this.hour,wind:this.wind,damage:this.damage,pond:this.pond,region:this.region,city:this.city};}
}
