import {clamp} from './rules.js?v=90a9a7769273';

export function audioPreference(name,value){
  try{
    const key=`typhoon-lab-audio-${name}`;
    if(value!==undefined)localStorage.setItem(key,value?'on':'off');
    return localStorage.getItem(key)!=='off';
  }catch{return value??true;}
}

export const SOUND_BEDS=['breeze','gust','rain','downpour','glass-rain','surf'];
export const SOUND_SPOTS=['thunder','thunder-far','tree','snap','metal','glass','cue'];
const smooth=(start,end,value)=>{
  const amount=clamp((value-start)/(end-start),0,1);
  return amount*amount*(3-2*amount);
};
const stamp=new URL(import.meta.url).search;
const firstSounds=['breeze','rain','gust','downpour','glass-rain','surf'];

export function soundscape(storm,view='overview'){
  const silent=!storm||storm.status==='dissipated';
  const wind=silent?0:storm.wind||0;
  const nearby=storm?.series||view==='follow'||view==='eye';
  const perspective=nearby?1:.34;
  const rain=silent?0:storm.series?storm.rain||0:Math.max(0,wind-12)*.36;
  const hardRain=smooth(5,29,rain);
  const indoors=Boolean(storm?.indoors),city=Boolean(storm?.city);
  const waves=storm?.series&&(!city||storm.coast)
    ?smooth(2,40,storm.swell||0)*(city?.36:.92)+.14*clamp(storm.splash||0,0,1):0;
  return {
    scene:indoors?'window':city?'street':storm?.series?'sea':'overview',
    cutoff:indoors?1180:18200,
    pan:clamp(storm?.pan||0,-1,1)*.66,
    beds:{
      breeze:silent?0:perspective*(.20+.22*smooth(4,26,wind))*(1-.87*smooth(19,48,wind)),
      gust:perspective*.78*smooth(13,57,wind),
      rain:perspective*.68*smooth(.2,10,rain)*(1-.80*hardRain)*(indoors?.45:1),
      downpour:perspective*.85*hardRain*(indoors?.38:1),
      'glass-rain':indoors?.56*smooth(.25,16,rain):0,
      surf:silent?0:waves
    }
  };
}

export class StormSound{
  constructor(){
    this.enabled=false;this.volume=.4;this.eventCount=0;
    this.buffers=new Map();this.channels={};this.spots=new Set();this.targets=new WeakMap();
  }
  setup(){
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)throw Error('此浏览器不支持声音');
    const c=this.ctx=new Audio();
    this.master=c.createGain();this.master.gain.value=0;
    this.weather=c.createGain();this.weather.gain.value=0;
    this.glass=c.createBiquadFilter();this.glass.type='lowpass';this.glass.frequency.value=18200;this.glass.Q.value=.4;
    this.windowTap=c.createGain();this.windowTap.gain.value=0;
    this.duck=c.createGain();
    this.glass.connect(this.weather);this.windowTap.connect(this.weather);this.weather.connect(this.duck);this.duck.connect(this.master);
    const limiter=c.createDynamicsCompressor();
    limiter.threshold.value=-13;limiter.knee.value=12;limiter.ratio.value=5;
    limiter.attack.value=.012;limiter.release.value=.25;
    this.analyser=c.createAnalyser();this.analyser.fftSize=256;this.samples=new Float32Array(256);
    this.master.connect(limiter);limiter.connect(this.analyser);this.analyser.connect(c.destination);
  }
  load(name){
    if(this.buffers.has(name))return Promise.resolve(this.buffers.get(name));
    const url=new URL(`../assets/sound/${name}.mp3${stamp}`,import.meta.url);
    return fetch(url,{signal:AbortSignal.timeout(18000)}).then(response=>{
      if(!response.ok)throw Error(`音效 ${name} 加载失败`);
      return response.arrayBuffer();
    }).then(bytes=>this.ctx.decodeAudioData(bytes)).then(buffer=>{
      this.buffers.set(name,buffer);
      if(SOUND_BEDS.includes(name))this.loop(name,buffer);
      return buffer;
    });
  }
  loadEnvironment(){
    const names=[...firstSounds,...SOUND_SPOTS];
    const worker=async()=>{
      while(names.length){
        const name=names.shift();
        try{await this.load(name);}catch{}
      }
    };
    return Promise.all(Array.from({length:4},worker));
  }
  loop(name,buffer){
    const c=this.ctx,source=c.createBufferSource(),gain=c.createGain();
    source.buffer=buffer;source.loop=true;gain.gain.value=0;
    source.connect(gain);
    const outdoors=name!=='glass-rain',destination=outdoors?this.glass:this.windowTap;
    const panner=outdoors&&['breeze','gust','surf'].includes(name)&&c.createStereoPanner?.();
    if(panner){gain.connect(panner);panner.connect(destination);}
    else gain.connect(destination);
    source.start(0,buffer.duration*Math.random());
    this.channels[name]={gain,panner};
    if(this.input)this.update(...this.input);
  }
  async enable(){
    if(!this.ctx)this.setup();
    const activation=this.activation=(this.activation||0)+1;
    await this.ctx.resume();
    if(this.activation!==activation)return;
    if(this.ctx.state!=='running')throw Error('音频设备未就绪');
    this.enabled=true;this.applyVolume();
    if(!this.job)this.job=this.loadEnvironment().finally(()=>{this.job=null;});
    await this.job;
    if(!this.enabled||this.activation!==activation)return;
    if(!this.channels.breeze&&!this.channels.gust&&!this.channels.rain&&!this.channels.downpour){
      this.disable();
      throw Error('环境录音未能加载，请重试');
    }
    if(this.input)this.update(...this.input);
  }
  disable(){
    this.activation=(this.activation||0)+1;
    this.enabled=false;this.active=false;this.previous=null;
    this.voiceClip?.stop();this.cancelSpots();this.applyVolume();this.ctx?.suspend().catch(()=>{});
  }
  narrationBuffer(name){
    this.voiceBuffers??=new Map();
    if(!this.voiceBuffers.has(name)){
      const url=new URL(`../assets/voice/${name}.mp3${stamp}`,import.meta.url);
      this.voiceBuffers.set(name,fetch(url,{signal:AbortSignal.timeout(12000)}).then(response=>{
        if(!response.ok)throw Error('Narration unavailable');
        return response.arrayBuffer();
      }).then(bytes=>this.ctx.decodeAudioData(bytes)).catch(error=>{
        this.voiceBuffers.delete(name);
        throw error;
      }));
    }
    return this.voiceBuffers.get(name);
  }
  speak(name,buffer,done){
    if(!this.enabled||this.ctx?.state!=='running'||!this.volume||document.hidden)return null;
    const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();
    source.buffer=buffer;gain.gain.value=.8;source.connect(gain);gain.connect(this.master);
    const clip={stop:()=>{source.onended=null;source.stop();finish(false);}};
    const finish=completed=>{
      source.disconnect();gain.disconnect();
      if(this.voiceClip===clip)this.voiceClip=null;
      done(completed);
    };
    this.voiceClip=clip;this.lastNarration=name;
    this.narrationCount=(this.narrationCount||0)+1;
    source.onended=()=>finish(true);source.start();
    return clip;
  }
  setVolume(value){this.volume=clamp(value,0,1);this.applyVolume();}
  target(parameter,value,lag){
    if(!parameter)return;
    const previous=this.targets.get(parameter);
    if(previous!==undefined&&(previous===value||value!==0&&previous!==0&&Math.abs(previous-value)<.002))return;
    this.targets.set(parameter,value);
    const now=this.ctx.currentTime;
    parameter.cancelScheduledValues(now);
    parameter.setTargetAtTime(value,now,lag);
  }
  applyVolume(){if(this.ctx)this.target(this.master.gain,this.enabled?this.volume:0,.09);}
  update(storm,view,playing){
    this.input=[storm,view,playing];
    if(!this.ctx)return;
    const active=Boolean(playing&&this.enabled&&!document.hidden);
    if(this.active&&!active)this.cancelSpots();
    this.active=active;
    this.mix=soundscape(storm,view);
    const {beds,cutoff,pan}=this.mix,now=this.ctx.currentTime;
    this.target(this.glass.frequency,cutoff,.18);
    this.target(this.weather.gain,active?1:0,active?.24:.15);
    this.target(this.duck.gain,storm?.narrating ? .36 : 1,storm?.narrating ? .13 : .45);
    this.target(this.windowTap.gain,storm?.indoors?1:0,.22);
    for(const [name,{gain,panner}] of Object.entries(this.channels)){
      this.target(gain.gain,beds[name],.48);
      const width=name==='gust'?1:name==='surf'?.37:.58;
      if(panner)this.target(panner.pan,pan*width,.28);
    }
    const old=this.previous;
    if(active&&storm?.series&&storm.city&&old?.city&&old.series===storm.series&&old.area===storm.area&&
      storm.hour>old.hour&&storm.hour-old.hour<1){
      const played=new Set();
      for(const event of [...(storm.impacts||[])].sort((first,second)=>first.distance-second.distance)){
        if(played.size>=2||played.has(event.kind)||now<(this.cooldown?.[event.kind]??0))continue;
        if(this.crash(event)){
          played.add(event.kind);
          (this.cooldown??={})[event.kind]=now+.24;
        }
      }
    }
    this.previous=active&&storm?.series?storm:null;
  }
  play(name,{level=1,pan=0,delay=0,cutoff=16000,rate=1,ui=false}={}){
    const c=this.ctx,buffer=this.buffers.get(name);
    if(!buffer||!this.enabled||document.hidden||(!ui&&!this.active))return false;
    const source=c.createBufferSource(),gain=c.createGain(),distance=c.createBiquadFilter();
    const panner=c.createStereoPanner?.();
    source.buffer=buffer;source.playbackRate.value=rate;
    distance.type='lowpass';distance.frequency.value=cutoff;
    gain.gain.value=level;
    source.connect(distance);distance.connect(gain);
    const destination=ui?this.master:this.glass;
    if(panner){panner.pan.value=clamp(pan,-1,1);gain.connect(panner);panner.connect(destination);}
    else gain.connect(destination);
    const spot={source,gain,ui};
    this.spots.add(spot);
    source.onended=()=>{
      this.spots.delete(spot);
      for(const node of [source,distance,gain,panner])node?.disconnect();
    };
    source.start(c.currentTime+delay);
    return true;
  }
  cancelSpots(){
    for(const {source,gain,ui} of this.spots){
      if(ui&&this.enabled)continue;
      this.target(gain.gain,0,.04);
      source.stop(this.ctx.currentTime+.16);
    }
  }
  crash({kind,distance,pan}){
    if(!this.play(kind,{level:.68/(1+distance*.037),pan,delay:Math.min(.2,distance/343),
      cutoff:Math.max(720,8800/(1+distance*.043)),rate:.92+.15*Math.random()}))return false;
    this.eventCount++;
    const counts=this.impacts??={};
    counts[kind]=(counts[kind]||0)+1;
    return true;
  }
  thunder(){
    const variant=this.thunderNext?'thunder-far':'thunder';
    if(this.spots.size>4||!this.play(variant,{level:variant==='thunder'?.56:.43,
      pan:(Math.random()-.5)*.55,rate:.96+.07*Math.random()}))return;
    this.thunderNext=!this.thunderNext;
  }
  cue(kind='select'){
    if(!this.enabled||!this.ctx||document.hidden)return;
    const now=this.ctx.currentTime;
    if(kind!=='preview'&&now-(this.lastCue??-10)<.35)return;
    const rate=kind==='named'?1.22:kind==='stage'?.83:1;
    if(!this.play('cue',{level:kind==='preview'?.58:.21,rate,ui:true}))return;
    this.lastCue=now;this.eventCount++;
  }
  async visibility(hidden){
    if(!this.ctx)return;
    this.previous=null;
    if(hidden){this.active=false;this.cancelSpots();await this.ctx.suspend();}
    else if(this.enabled){
      await this.ctx.resume();
      if(this.input)this.update(...this.input);
    }
  }
  get diagnostics(){
    let rms=0;
    if(this.analyser&&this.ctx.state==='running'){
      this.analyser.getFloatTimeDomainData(this.samples);
      rms=Math.sqrt(this.samples.reduce((sum,value)=>sum+value*value,0)/this.samples.length);
    }
    return {enabled:this.enabled,volume:this.volume,state:this.ctx?.state||'uninitialized',impacts:this.impacts,
      eventCount:this.eventCount,rms,recordings:[...this.buffers.keys()],scene:this.mix?.scene,
      cutoff:this.mix?.cutoff,beds:this.mix?.beds,narrationCount:this.narrationCount||0,
      narration:this.voiceClip?this.lastNarration:null,lastNarration:this.lastNarration};
  }
}
