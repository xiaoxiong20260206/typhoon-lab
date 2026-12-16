import {weatherAt,clamp,displayName,eyeRadius,asymmetry} from './rules.js?v=9f1a644d4ee9';
import {buildScene} from './impact.js?v=9f1a644d4ee9';
const $=id=>document.getElementById(id);
export function observe(frames,ids,storm,point,isLand){
  const peaks=new Map(),events=[];
  let peak=0,total=0,lastLand=false;
  const data=frames.map(({storms},hour)=>{
    const target=storms.find(s=>s.sourceId===storm.sourceId);
    const s=target||storm;
    const lon=point?.lon??s.lon,lat=point?.lat??s.lat;
    const land=isLand(lon,lat);
    const coast=Array.from({length:8},(_,i)=>i*Math.PI/4).some(a=>isLand(lon+.22*Math.cos(a),lat+.22*Math.sin(a))!==land);
    if(!point&&target&&target.status!=='dissipated'&&hour&&land!==lastLand)
      events.push({hour,label:land?'登陆':'出海'});
    lastLand=land;
    const hits=[];
    let rain=0;
    for(const t of storms){
      if(point?!ids.has(t.sourceId):t!==target)continue;
      const x=point?lon:t.lon+eyeRadius(t)*asymmetry(0,t)/(111.2*Math.cos(t.lat*Math.PI/180));
      const w=weatherAt(t,x,lat);
      rain+=w.rain;
      if(!w.wind&&!w.rain)continue;
      const hit={name:displayName(t),wind:w.wind,id:t.sourceId,dir:Math.atan2(x-t.lon,lat-t.lat)};
      hits.push(hit);
      if(point&&w.wind>(peaks.get(hit.id)?.wind||0))peaks.set(hit.id,{hour,label:hit.name,wind:w.wind});
    }
    hits.sort((a,b)=>b.wind-a.wind);
    const wind=hits[0]?.wind||0;
    peak=point?Math.max(peak,wind):wind;
    total=point?total*.92+rain:rain*3;
    return {wind,rain,peak,total,lon,lat,land,coast,hits,dir:hits[0]?.dir||0,
      terrain:coast?.5:land?1:0,status:target?.status};
  });
  return {data,events:point?[...peaks.values()].sort((a,b)=>a.hour-b.hour):events};
}
export function series(frames,id,lon,lat){
  return observe(frames,new Set([id]),{sourceId:id},{lon,lat},()=>false).data;
}
export class StormGame{
 constructor(theater,map,notify){
   this.theater=theater;this.map=map;this.notify=notify;this.active=false;
   const hud=$('gameHud');
   $('localHour').oninput=e=>{this.hour=+e.target.value;this.play=false;};
   $('localPlay').onclick=()=>{if(this.hour>=this.end)this.hour=0;this.play=!this.play;};
   $('peakWind').onclick=()=>{this.hour=this.peakTime;this.play=false;};
   for(const b of hud.querySelectorAll('[data-cam]'))b.onclick=()=>this.camera(+b.dataset.cam);
   let drag;
   hud.onpointerdown=e=>{
     if(e.target!==hud)return;
     hud.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,this.angle,this.zoom];
   };
   hud.onpointermove=e=>{if(drag){this.angle=drag[2]+(e.clientX-drag[0])*.009;this.zoom=clamp(drag[3]+(e.clientY-drag[1])*.006,.4,2);}};
   hud.onlostpointercapture=()=>drag=null;
   hud.onwheel=e=>{e.preventDefault();this.zoom=clamp(this.zoom+e.deltaY*.001,.4,2);};
 }
 camera(i){
   this.cam=i;this.angle=0;this.zoom=1;
   for(const b of document.querySelectorAll('[data-cam]'))b.setAttribute('aria-pressed',+b.dataset.cam===i);
 }

 enter(site){
   this.render??=buildScene(this.theater.T,this.map.models);
   this.site=site;this.hour=site.hour;this.active=true;this.play=site.japan;this.camera(0);
   this.configure(site.point);
   if(site.japan)this.hour=Math.max(0,this.peakTime-8);
   $('lockSite').onclick=()=>this.configure({lon:this.lon,lat:this.lat});
   $('followSite').onclick=()=>this.configure(null);
   this.notify();return true;
 }
 configure(point){
   const {storm,frames,ids}=this.site;
   this.follow=!point;
   const {data,events}=observe(frames,ids,storm,point,(x,y)=>this.map.isLand(x,y));
   this.data=data;this.end=data.length-1;
   this.peakTime=data.reduce((best,v,i)=>v.wind>data[best].wind?i:best,0);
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
   this.locate(data[Math.floor(this.hour)]);
 }
 locate(v){
   this.lon=v.lon;this.lat=v.lat;
   this.land=v.terrain>=.5;this.coast=v.terrain>0&&v.terrain<1;this.city=this.land||this.coast;
   this.coord=v.lon.toFixed(2)+'°E · '+Math.abs(v.lat).toFixed(2)+(v.lat<0?'°S':'°N');
 }
 exit(){
   if(!this.active)return;
   this.active=false;this.notify();
   if(!this.theater.renderer.getContext().isContextLost()){
     this.theater.resize();this.theater.update(0,false,true);
   }
 }
 update(dt,reduced){
   if(this.play)this.hour=Math.min(this.end,this.hour+dt*.7);
   if(this.hour>=this.end)this.play=false;
   const i=Math.floor(this.hour),a=this.data[i],b=this.data[Math.min(i+1,this.end)],f=this.hour-i;
   const v={};
   for(const k of ['wind','rain','peak','total','lon','lat','terrain'])v[k]=a[k]+f*(b[k]-a[k]);
   v.dir=a.dir+f*Math.atan2(Math.sin(b.dir-a.dir),Math.cos(b.dir-a.dir));
   this.locate(v);
   const {storm,japan,ids}=this.site;
   $('siteTitle').textContent=this.follow?'跟随 · '+displayName(storm)+(a.status==='dissipated'?' · 已消散':!a.status?' · 待生成':' · 最大风速带'):
     (japan&&this.site.point.lon===v.lon?'东京湾 · 2019 ':'定点 · ')+ids.size+' 场台风';
   $('contributors').textContent=this.follow?(this.coast?'近岸':this.city?'内陆':'外海'):
     a.hits.map(h=>h.name+' '+h.wind.toFixed(1)+' m/s').join(' · ')||'当前无风暴影响';
   this.wind=v.wind;
   this.damage=this.render(this.theater.renderer,this,v,reduced);
   $('localWind').textContent=v.wind.toFixed(1)+' m/s · '+v.rain.toFixed(1)+' mm/h';
   $('damage').textContent=this.coord+(this.city?' · 倒树 '+this.damage.trees+' · 屋损 '+this.damage.roofs:this.follow?'':' · 外海');
   $('localTime').textContent='+'+this.hour.toFixed(1)+'h';
   $('localHour').value=this.hour;
   $('localPlay').textContent=this.play?'暂停':'播放';
   this.notify();
 }
 get diagnostics(){return {follow:this.follow,lon:this.lon,lat:this.lat,active:this.active,cam:this.cam,hour:this.hour,wind:this.wind,damage:this.damage,city:this.city};}
}
