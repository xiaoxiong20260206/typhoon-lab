import {weatherAt,clamp,displayName} from './rules.js?v=56dd5a71ce70';
import {buildScene} from './impact.js?v=56dd5a71ce70';
const $=id=>document.getElementById(id);
export function series(frames,id,lon,lat){
  let peak=0,total=0;
  return frames.map(({storms})=>{
    const s=storms.find(s=>s.sourceId===id);
    const {wind,rain}=s?weatherAt(s,lon,lat):{wind:0,rain:0};
    peak=Math.max(peak,wind);total=total*.92+rain;
    return {wind,rain,peak,total,dir:s?Math.atan2(lon-s.lon,lat-s.lat):0};
  });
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

 enter({frames,storm,lon,lat,japan,hour}){
   this.render??=buildScene(this.theater.T,this.map.models);
   this.data=series(frames,storm.sourceId,lon,lat);
   this.end=this.data.length-1;
   this.peakTime=this.data.reduce((best,v,i)=>v.wind>this.data[best].wind?i:best,0);
   this.hour=japan?Math.max(0,this.peakTime-8):hour;
   this.land=japan||this.map.isLand(lon,lat);
   this.coast=japan||[0,1,2,3,4,5,6,7].some(i=>this.map.isLand(lon+.22*Math.cos(i*.785),lat+.22*Math.sin(i*.785))!==this.land);
   this.city=this.land||this.coast;
   this.active=true;this.play=japan;this.camera(0);
   $('siteTitle').textContent=(japan?'东京湾 · 2019 ':'')+displayName(storm);
   $('localHour').max=this.end;
   this.coord=lon.toFixed(2)+'°E · '+lat.toFixed(2)+'°N';
   this.notify();return true;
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
   for(const k of ['wind','rain','peak','total'])v[k]=a[k]+f*(b[k]-a[k]);
   v.dir=a.dir+f*Math.atan2(Math.sin(b.dir-a.dir),Math.cos(b.dir-a.dir));
   this.wind=v.wind;
   this.damage=this.render(this.theater.renderer,this,v,reduced);
   $('localWind').textContent=v.wind.toFixed(1)+' m/s · '+v.rain.toFixed(1)+' mm/h';
   $('damage').textContent=this.coord+' · '+(this.city?'倒树 '+this.damage.trees+' · 屋损 '+this.damage.roofs:'外海');
   $('localTime').textContent='+'+this.hour.toFixed(1)+'h';
   $('localHour').value=this.hour;
   $('localPlay').textContent=this.play?'暂停':'播放';
   this.notify();
 }
 get diagnostics(){return {active:this.active,cam:this.cam,hour:this.hour,wind:this.wind,damage:this.damage,city:this.city};}
}
