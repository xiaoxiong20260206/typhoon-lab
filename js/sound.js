import {soundMix} from './scene-math.js?v=28ff2b8d54f7';

export class StormSound{
  constructor(){this.enabled=false;this.volume=.4;this.eventCount=0;}
  async enable(){
    if(!this.ctx){
      const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error('此浏览器不支持声音');
      this.ctx=new Audio();const c=this.ctx;
      this.master=c.createGain();this.master.gain.value=0;
      this.limiter=c.createDynamicsCompressor();this.limiter.threshold.value=-18;this.limiter.ratio.value=8;
      this.analyser=c.createAnalyser();this.analyser.fftSize=256;
      this.glass=c.createBiquadFilter();this.glass.type='lowpass';this.glass.frequency.value=22000;
      this.master.connect(this.glass);this.glass.connect(this.limiter);this.limiter.connect(this.analyser);this.analyser.connect(c.destination);
      this.channels={};
      this.weatherBus=c.createGain();this.weatherBus.gain.value=0;this.weatherBus.connect(this.master);
      for(const [name,type,freq] of [['wind','lowpass',900],['rain','highpass',1600],['surf','lowpass',360],['street','bandpass',650]]){
        const buffer=c.createBuffer(1,c.sampleRate*4,c.sampleRate),data=buffer.getChannelData(0);
        let smooth=0;for(let i=0;i<data.length;i++){const white=Math.random()*2-1;smooth=(smooth+.025*white)/1.025;data[i]=name==='wind'?smooth*4:white*.5;}
        const source=c.createBufferSource();source.buffer=buffer;source.loop=true;
        const filter=c.createBiquadFilter();filter.type=type;filter.frequency.value=freq;
        const gain=c.createGain();gain.gain.value=0;source.connect(filter);filter.connect(gain);if(name==='wind'&&c.createStereoPanner){
          this.pan=c.createStereoPanner();gain.connect(this.pan);this.pan.connect(this.master);
        }else gain.connect(this.master);
        source.start();
        this.channels[name]={gain,filter,source};
      }
      const osc=c.createOscillator(),gain=c.createGain();osc.frequency.value=58;gain.gain.value=0;osc.connect(gain);gain.connect(this.master);osc.start();this.channels.bass={gain,source:osc};
    }
    await this.ctx.resume();
    if(this.ctx.state!=='running')throw Error('音频设备未就绪');
    this.enabled=true;this.applyVolume();
  }
  disable(){this.enabled=false;this.applyVolume();this.ctx?.suspend();}
  setVolume(value){this.volume=Math.max(0,Math.min(1,value));this.applyVolume();}
  applyVolume(){if(this.ctx)this.master.gain.setTargetAtTime(this.enabled?this.volume:0,this.ctx.currentTime,.12);}
  update(storm,view,playing){
    if(!this.ctx)return;
    const mix=soundMix(storm,view),now=this.ctx.currentTime;
    this.pan?.pan.setTargetAtTime(storm?.pan||0,now,.15);
    const active=playing&&this.enabled&&!document.hidden;
    const local=storm?.series,wind=Math.min(1,(storm?.wind||0)/45);
    this.glass.frequency.setTargetAtTime(local&&storm.indoors?1450:22000,now,.08);
    const levels={...mix,wind:mix.wind*3.2,surf:0,street:0};
    this.weatherBus.gain.setTargetAtTime(active&&local?1:0,now,.08);
    if(local){
      levels.rain=Math.min(.36,storm.rain*.011);
      if(storm.city)levels.street=.5*wind;
      if(!storm.city||storm.coast){
        const roll=.5+.33*Math.sin(now*1.32)+.17*Math.sin(now*2.77);
        levels.surf=(.15+.58*roll+.36*(storm.splash||0))*Math.min(1,(storm.swell||0)/38);
        this.channels.surf.filter.frequency.setTargetAtTime(190+roll*760,now,.22);
      }
      if(active&&storm.rain>1&&now>=(this.nextTap??0)){
        this.nextTap=now+(.45+Math.random())/Math.min(19,storm.rain*.8);
        this.burst(now,storm.city?1100+Math.random()*2100:660+Math.random()*900,.025+Math.random()*.07,.12+Math.random()*.24);
      }
      this.channels.street.filter.frequency.setTargetAtTime(330+wind*615+65*Math.sin(now*2),now,.18);
      const old=this.previous;
      if(active&&storm.city&&old?.city&&old.series===local&&old.area===storm.area&&
         storm.hour>old.hour&&storm.hour-old.hour<1){
        const played=new Set();
        for(const event of (storm.impacts||[]).slice().sort((a,b)=>a.distance-b.distance)){
          if(played.size>=2||played.has(event.kind)||now<(this.cooldown?.[event.kind]??0))continue;
          this.crash(event);
          played.add(event.kind);
          (this.cooldown??={})[event.kind]=now+.24;
        }
      }
    }
    this.previous=active&&local?storm:null;
    for(const key of ['wind','rain','bass','surf','street'])this.channels[key].gain.gain.setTargetAtTime(active?levels[key]:0,now,.35);
    this.channels.wind.filter.frequency.setTargetAtTime(450+(storm?.wind||0)*22,now,.5);
  }
  crash({kind,distance,pan}){
    const c=this.ctx,t=c.currentTime+Math.min(.18,distance/343);
    this.eventCount++;
    const counts=this.impacts??={};
    counts[kind]=(counts[kind]||0)+1;
    const out=c.createGain();
    out.gain.value=1/(1+distance*.045);
    if(c.createStereoPanner){
      const p=c.createStereoPanner();p.pan.value=pan;out.connect(p);p.connect(this.weatherBus);
    }else out.connect(this.weatherBus);
    const noise=(delay,hz,len,vol)=>this.burst(t+delay,hz,len,vol,out);
    const ring=(delay,hz,length,volume)=>{
      const o=c.createOscillator(),g=c.createGain(),at=t+delay;
      o.frequency.value=hz*(.96+.08*Math.random());
      g.gain.setValueAtTime(volume,at);g.gain.exponentialRampToValueAtTime(.0001,at+length);
      o.connect(g);g.connect(out);o.start(at);o.stop(at+length);
    };
    if(kind==='glass'){
      noise(0,5100,.13,1.25);
      for(let i=0;i<6;i++)ring(i*.047,2350+Math.random()*3700,.14,.068/(1+i*.4));
    }else if(kind==='metal'){
      noise(0,840,.23,1.1);
      ring(0,271,.53,.14);ring(.013,703,.36,.084);ring(.17,442,.25,.053);
    }else{
      if(kind==='snap')for(let i=0;i<4;i++)noise(i*.028,2150-i*390,.07,1.3);
      noise(.12,185,.36,1.8);noise(.15,940,.42,.65);ring(.12,77,.27,.21);
    }
  }
  burst(t,hz,duration,level,bus=this.weatherBus){
    const c=this.ctx,s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();
    s.buffer=this.channels.rain.source.buffer;
    f.type='bandpass';f.frequency.value=hz;f.Q.value=hz>500?3:.76;
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(level,t+.006);
    g.gain.exponentialRampToValueAtTime(.001,t+duration);
    s.connect(f);f.connect(g);g.connect(bus);
    s.start(t,Math.random()*(4-duration),duration);
    s.onended=()=>{s.disconnect();f.disconnect();g.disconnect();};
  }
  thunder(){
    if(!this.enabled||document.hidden)return;
    const c=this.ctx,o=c.createOscillator(),g=c.createGain(),t=c.currentTime;
    o.frequency.value=92;o.frequency.exponentialRampToValueAtTime(29,t+1.6);
    g.gain.value=.32;g.gain.exponentialRampToValueAtTime(.001,t+1.7);
    this.burst(t,420,.43,1.3);
    for(let i=0;i<5;i++)this.burst(t+i*.29,155-i*18,1.8,1.6-i*.23);
    o.connect(g);g.connect(this.weatherBus);o.start();o.stop(t+1.8);
  }
  cue(kind='select'){
    if(!this.enabled||!this.ctx||document.hidden)return;
    const c=this.ctx,now=c.currentTime;
    if(kind!=='preview'&&now-(this.lastCue??-10)<.35)return;this.lastCue=now;this.eventCount++;
    const o=c.createOscillator(),g=c.createGain();o.type='sine';
    o.frequency.setValueAtTime(kind==='named'?440:kind==='stage'?220:660,now);o.frequency.exponentialRampToValueAtTime(kind==='named'?660:330,now+.24);
    g.gain.setValueAtTime(0,now);g.gain.linearRampToValueAtTime(kind==='preview'?.22:.065,now+.04);g.gain.exponentialRampToValueAtTime(.001,now+(kind==='preview'?.34:.32));
    o.connect(g);g.connect(this.master);o.start();o.stop(now+.35);o.onended=()=>{o.disconnect();g.disconnect();};
  }
  async visibility(hidden){if(!this.ctx)return;if(hidden)await this.ctx.suspend();else if(this.enabled)await this.ctx.resume();}
  get diagnostics(){let rms=0;if(this.analyser&&this.ctx.state==='running'){const samples=new Float32Array(256);this.analyser.getFloatTimeDomainData(samples);rms=Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length);}return {enabled:this.enabled,volume:this.volume,state:this.ctx?.state||'uninitialized',impacts:this.impacts,eventCount:this.eventCount,rms};}
}
