import {clamp,weatherAt,eyeRadius,asymmetry} from './rules.js?v=99db4522b3a5';
import {flightView} from './flight.js?v=99db4522b3a5';

// Local east/south offsets in km; travel time is compressed for play.
export class Mission {
  constructor(s){
    this.storm=s;
    this.home=180*s.size;
    this.radius=eyeRadius(s);
    this.eye=s.wind>=32.7&&s.status==='tropical';
    this.vx=0;this.vz=0;this.heading=0;this.bank=0;this.peak=0;this.track=[];
    this.x=0;this.z=this.home;this.time=0;
    this.phase='approach';this.fuel=this.hull=100;
    this.update(0,new Set());
  }
  scan(){
    if(this.phase==='approach'&&this.range<=this.radius*.52){
      this.sample={wind:this.wind,rain:this.rain};
      this.phase='return';this.range=Math.hypot(this.x,this.home-this.z);
    }
  }
  update(dt,keys){
    if(this.done)return;
    const s=this.storm,axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
    const dx=axis('KeyD','KeyA'),dz=axis('KeyS','KeyW');
    const boost=keys.has('ShiftLeft'),speed=(boost?26:14)*s.size/Math.max(1,Math.hypot(dx,dz));
    const response=1-Math.exp(-dt*6);
    this.vx+=(dx*speed-this.vx)*response;
    this.vz+=(dz*speed-this.vz)*response;
    // Counter-clockwise circulation with partial drift compensation.
    const drift=(this.wind||0)*.013*s.size/Math.max(1,Math.hypot(this.x,this.z));
    this.x=clamp(this.x+(this.vx+this.z*drift)*dt,-this.home,this.home);
    this.z=clamp(this.z+(this.vz-this.x*drift)*dt,-this.home,this.home*1.4);
    if(dx||dz){
      const angle=Math.atan2(-dx,-dz)-this.heading;
      this.heading+=Math.atan2(Math.sin(angle),Math.cos(angle))*response;
    }
    const lon=s.lon+this.x/(111.2*Math.cos(s.lat*Math.PI/180)),lat=s.lat-this.z/111.2;
    const {wind,rain}=weatherAt(s,lon,lat);
    this.wind=wind;this.rain=rain;this.time+=dt;
    const r=Math.hypot(this.x,this.z)/asymmetry(Math.atan2(-this.z,this.x),s);
    this.zone=this.eye&&r<this.radius*.65?'风眼':this.eye&&r<this.radius*1.35?'眼墙':wind>=32.7?'十二级风区':wind>=24.5?'十级风区':wind>=13.9?'七级风区':'外围';
    this.range=Math.hypot(this.x,this.z-(this.sample?this.home:0));
    this.bank+=(dx-this.bank)*response;
    if(!this.track.length||this.time-this.track.at(-1).time>.18)this.track.push({x:this.x,z:this.z,time:this.time});
    this.peak=Math.max(this.peak,wind);
    this.fuel=Math.max(0,this.fuel-dt*((boost?2.4:.85)+wind*.009));
    this.hull=Math.max(0,this.hull-dt*(wind*.025+rain*.016));
    if(!this.fuel||!this.hull)this.phase='failed';
    else if(this.sample&&this.range<=this.home*.1)this.phase='complete';
    this.done=['failed','complete'].includes(this.phase);
  }
}

export class StormGame {
  constructor(theater,map,notify){
    this.theater=theater;this.map=map;this.notify=notify;this.keys=new Set();this.active=false;
    const aliases={ArrowUp:'KeyW',ArrowDown:'KeyS',ArrowLeft:'KeyA',ArrowRight:'KeyD',ShiftRight:'ShiftLeft'};
    window.addEventListener('keydown',e=>{
      if(!this.active)return;
      if(e.code==='Escape'){this.exit();return;}
      if(e.code==='KeyE'){this.scan();return;}
      const key=aliases[e.code]||e.code;
      if(['KeyW','KeyA','KeyS','KeyD','ShiftLeft'].includes(key)){e.preventDefault();this.keys.add(key);}
    });
    window.addEventListener('keyup',e=>this.keys.delete(aliases[e.code]||e.code));
    window.addEventListener('blur',()=>this.keys.clear());
    for(const b of document.querySelectorAll('[data-flight]')){
      b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);this.keys.add(b.dataset.flight);};
      b.onlostpointercapture=b.onpointercancel=b.onpointerup=()=>this.keys.delete(b.dataset.flight);
    }
  }
  enter(){
    const s=this.map.frame.storms.find(s=>s.id===this.map.selected);
    if(!s||s.status==='dissipated'||!s.wind)return false;
    this.view??=flightView(this.theater.T);
    this.m=new Mission(s);this.active=true;this.keys.clear();this.notify();return true;
  }
  exit(){
    if(!this.active)return;
    this.keys.clear();this.active=false;this.theater.dirty=true;this.notify();
  }
  scan(){if(this.active){this.m.scan();this.notify();}}
  update(dt,reduced){
    this.m.update(dt,this.keys);
    this.view(this.theater.renderer,this.m,reduced);
    this.notify();
  }
  get diagnostics(){
    if(!this.active)return {active:false};
    const {storm,...data}=this.m;
    return {active:true,sourceId:storm.sourceId,...data};
  }
}
