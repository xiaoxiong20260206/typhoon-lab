import {clamp,weatherAt,eyeRadius,asymmetry} from './rules.js?v=88c985405392';
import {flightView} from './flight.js?v=88c985405392';

// Local east/south offsets in km; travel time is compressed for play.
export class Mission {
  constructor(s,mode='survey'){
    this.mode=mode;this.free=mode==='free';this.alt=7;this.throttle=9;
    this.samples=[];this.score=0;
    this.targetZ=mode==='rescue'?85*s.size:0;
    this.limit=mode==='history'?40:Infinity;
    this.cockpit=false;this.paused=false;
    this.storm=s;
    this.home=180*s.size;
    this.radius=eyeRadius(s);
    this.eye=s.wind>=32.7&&s.status==='tropical';
    this.vx=0;this.vz=0;this.yaw=0;this.peak=0;this.drift=0;
    this.x=0;this.z=this.home;this.time=0;
    this.phase='approach';this.fuel=this.hull=100;
    this.update(0,new Set());
  }
  scan(){
    if(this.free&&!this.paused){
      if(this.samples.length===3){this.samples=[];this.score=0;return;}
      if(this.canDrop){
        this.samples.push({x:this.x,z:this.z,wind:this.wind,rain:this.rain});
        this.score+=Math.round(100+this.accuracy*100);
        this.canDrop=false;
      }
      return;
    }
    if(!this.free&&!this.paused&&this.phase==='approach'&&this.range<=this.radius*.52){
      this.sample={wind:this.wind,rain:this.rain};
      this.phase='return';this.range=Math.hypot(this.x,this.home-this.z);
    }
  }
  update(dt,keys,stick={x:0,y:0}){
    if(this.done||this.paused)return;
    const s=this.storm,axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
    this.alt=clamp(this.alt+axis('KeyR','KeyF')*dt*6,2,36);
    let dx=axis('KeyD','KeyA'),dz=axis('KeyS','KeyW');
    dx=clamp(dx+stick.x,-1,1);dz=clamp(dz+stick.y,-1,1);
    if(this.free){
      this.bank=(this.bank||0)+(dx-(this.bank||0))*(1-Math.exp(-dt*(dx?8:16)));
      this.yaw-=this.bank*dt*1.26;
      const cruise=9-dz*(dz>0?8:10);
      this.throttle+=(cruise-this.throttle)*(1-Math.exp(-dt*5));
      dx=-Math.sin(this.yaw);dz=-Math.cos(this.yaw);
    }
    const boost=keys.has('ShiftLeft'),speed=(boost?26:this.free?this.throttle:14)*s.size/Math.max(1,Math.hypot(dx,dz));
    const response=1-Math.exp(-dt*5);
    const gust=(this.free?3:1)*(this.wind||0)*(.004+.003*Math.sin(this.time*2.4));
    const radius=Math.max(1,Math.hypot(this.x,this.z));
    this.drift=gust*this.z/radius;
    this.vx+=(dx*speed+this.drift*s.size-this.vx)*response;
    this.vz+=(dz*speed-gust*this.x/radius*s.size-this.vz)*response;
    const turn=(dx||dz)?Math.atan2(-dx,-dz)-this.yaw:0;
    const delta=Math.atan2(Math.sin(turn),Math.cos(turn));
    if(!this.free)this.yaw+=delta*(1-Math.exp(-dt*3));
    this.x=clamp(this.x+this.vx*dt,-this.home,this.home);
    this.z=clamp(this.z+this.vz*dt,-this.home,this.home*1.4);
    const lon=s.lon+this.x/(111.2*Math.cos(s.lat*Math.PI/180)),lat=s.lat-this.z/111.2;
    const {wind,rain}=weatherAt(s,lon,lat);
    this.wind=wind;this.rain=rain;this.time+=dt;
    const r=Math.hypot(this.x,this.z)/asymmetry(Math.atan2(-this.z,this.x),s);
    this.zone=this.eye&&r<this.radius*.65?'风眼':this.eye&&r<this.radius*1.35?'眼墙':wind>=32.7?'十二级风区':wind>=24.5?'十级风区':wind>=13.9?'七级风区':'外围';
    this.range=Math.hypot(this.x,this.z-(this.sample?this.home:this.targetZ));
    if(!this.free)this.bank=clamp(delta,-1,1);this.peak=Math.max(this.peak,wind);
    if(this.free){
      const stage=this.samples.length;
      const target=[this.radius+91*s.size,this.radius,0][stage]??0;
      const margin=[39*s.size,this.radius*.39,this.radius*.52][stage]||1;
      this.targetRadius=target;
      this.deviation=r-target;
      this.accuracy=1-Math.abs(this.deviation)/margin;
      this.canDrop=stage<3&&this.accuracy>=0&&speed<=12*s.size;
      this.zoneGoal=['雨带',this.eye?'眼墙':'强风带',this.eye?'风眼':'核心区'][stage];
      if(Math.abs(this.x)>=this.home||this.z<=-this.home||this.z>=this.home*1.4){
        this.yaw=Math.atan2(this.x,this.z);this.vx=this.vz=0;
        this.x*=.98;this.z*=.98;
      }
      return;
    }
    this.fuel=Math.max(0,this.fuel-dt*((boost?2.4:.85)+wind*.009));
    this.hull=Math.max(0,this.hull-dt*(wind*.025+rain*.016));
    if(this.time>=this.limit||!this.fuel||!this.hull)this.phase='failed';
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
      if(e.code==='KeyC'&&!e.repeat)this.m.cockpit=!this.m.cockpit;
      if(e.code==='KeyP'&&!e.repeat)this.m.paused=!this.m.paused;
      if(e.code==='KeyE'){if(!e.repeat)this.scan();return;}
      if(e.target.tagName==='SELECT')return;
      const key=aliases[e.code]||e.code;
      if(['KeyW','KeyA','KeyS','KeyD','KeyR','KeyF','ShiftLeft'].includes(key)){e.preventDefault();this.keys.add(key);}
    });
    window.addEventListener('keyup',e=>this.keys.delete(aliases[e.code]||e.code));
    const pad=document.getElementById('flightStick');
    let pointer=null;
    this.resetStick=()=>{
      pointer=null;this.stick={x:0,y:0};pad.firstChild.style.transform='';
    };
    this.resetStick();
    const move=e=>{
      if(e.pointerId!==pointer)return;
      const b=pad.getBoundingClientRect(),x=e.clientX-b.left-b.width/2,y=e.clientY-b.top-b.height/2;
      const d=Math.hypot(x,y)||1,k=clamp((d-5)/(b.width*.32-5),0,1)/d;
      this.stick={x:x*k,y:y*k};
      pad.firstChild.style.transform='translate('+x*k*35+'px,'+y*k*35+'px)';
    };
    pad.onpointerdown=e=>{
      if(pointer!==null)return;
      pointer=e.pointerId;pad.setPointerCapture(pointer);move(e);
    };
    pad.onpointermove=move;
    pad.onpointerup=pad.onlostpointercapture=pad.onpointercancel=e=>{
      if(e.pointerId===pointer)this.resetStick();
    };
    window.addEventListener('blur',()=>{this.keys.clear();this.resetStick();});
    for(const b of document.querySelectorAll('[data-flight]')){
      b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);this.keys.add(b.dataset.flight);};
      b.onlostpointercapture=b.onpointercancel=b.onpointerup=()=>this.keys.delete(b.dataset.flight);
    }
  }
  enter(mode='survey'){
    const s=this.map.frame.storms.find(s=>s.id===this.map.selected);
    if(!s||s.status==='dissipated'||!s.wind)return false;
    this.view??=flightView(this.theater.T,this.map.models);
    this.m=new Mission(s,mode);this.active=true;this.keys.clear();this.resetStick();this.notify();return true;
  }
  exit(){
    if(!this.active)return;
    this.keys.clear();this.resetStick();this.active=false;this.theater.dirty=true;this.notify();
    if(!this.theater.renderer.getContext().isContextLost()){this.theater.resize();this.theater.update(0,false,true);}
  }
  scan(){if(this.active){this.m.scan();this.notify();}}
  update(dt,reduced){
    this.m.update(dt,this.keys,this.stick);
    this.view(this.theater.renderer,this.m,reduced);
    this.notify();
  }
  get diagnostics(){
    if(!this.active)return {active:false};
    const {storm,...data}=this.m;
    return {active:true,sourceId:storm.sourceId,...data};
  }
}
