import {clamp,describe} from './rules.js?v=90a9a7769273';
import {DEFAULT_NAMES} from './names.js?v=90a9a7769273';
import {cleanCustomName} from './naming.js?v=90a9a7769273';

export const DEFAULT_ENV=Object.freeze({sst:29.5,shear:9,cold:65,size:1.2});
export const SCENARIOS=Object.freeze({
  recurve:{title:'北上变性',subtitle:'暖海增强 → 转向北上 → 温带变性',lon:143,lat:16},
  landfall:{title:'西行登陆',subtitle:'西行增强 → 登陆减弱 → 残余消散',lon:137,lat:17},
  ocean:{title:'海上生命周期',subtitle:'远海生成 → 成熟台风 → 海上消散',lon:151,lat:14}
});
function officialPointInterpolate(storm,relativeHour){
  const points=storm.official.points;let index=Math.max(0,storm.officialCursor||0);
  while(index+1<points.length&&points[index+1][0]/10<=relativeHour)index++;
  storm.officialCursor=index;
  const a=points[index],b=points[index+1]||a,span=(b[0]-a[0])/10;
  const ratio=span>0?clamp((relativeHour-a[0]/10)/span,0,1):0;
  return {
    lon:clamp((a[1]+(b[1]-a[1])*ratio)/10,100,180),
    lat:clamp((a[2]+(b[2]-a[2])*ratio)/10,0,60),
    wind:Math.round(clamp((a[3]+(b[3]-a[3])*ratio)/10,0,110)*10)/10,
    pressure:Math.round(a[4]&&b[4]?a[4]+(b[4]-a[4])*ratio:(a[4]||b[4]||0)),
    nature:ratio<.5?a[5]:b[5]
  };
}
function replayOfficial(s,hour,events){
  const relativeHour=hour-s.bornAt;
  const endHour=s.official.points.at(-1)[0]/10;
  if(s.status==='dissipated'){s.cloudOpacity=Math.max(0,1-(hour-s.dissipatedAt)/12);return;}
  if(relativeHour>=endHour){
    if(!s.officialEnded){
      s.officialEnded=true;s.dissipatedAt=hour;
      if(s.official.points.at(-1)[5]===4){s.status='extratropical';s.retired=true;s.exAt=s.exAt||hour;}
      event(events,hour,s,s.status==='extratropical'?'历史路径结束，温带气旋继续减弱':'历史路径结束，环流消散');
    }
    s.cloudOpacity=Math.max(0,1-(relativeHour-endHour)/12);
    if(s.status!=='extratropical'){s.status='dissipated';s.wind=0;s.pressure=1010;}
    else{s.wind=Math.max(0,s.wind-.35);s.pressure=Math.min(1010,s.pressure+.5);}
    s.cause='历史路径结束：'+(s.status==='extratropical'?'温带气旋继续减弱，云系逐渐消散。':'环流消散，残余云系逐渐散去。');
    return;
  }
  const point=officialPointInterpolate(s,relativeHour);
  s.lon=point.lon;s.lat=point.lat;s.wind=point.wind;s.peak=Math.max(s.peak,s.wind);
  s.onLand=false;s.landHours=0;s.age=Math.max(0,relativeHour);
  const wasExtratropical=s.status==='extratropical';
  s.status=point.nature===4?'extratropical':'tropical';
  s.retired=s.status==='extratropical';
  if(s.status==='extratropical'&&!wasExtratropical){
    s.exAt=hour;event(events,hour,s,'历史路径显示变性为温带气旋，台风停编');
  }else if(s.status==='tropical'&&wasExtratropical){s.exAt=null;event(events,hour,s,'历史路径回到热带气旋阶段');}
  s.pressure=point.pressure||Math.round(1010-0.031*s.wind*s.wind-(s.size-1)*4-(s.status==='extratropical'?7:0));
  s.cause='按 IBTrACS 最佳路径重放：真实历史位置与强度，不随当前环境参数重新推演。';
}
function event(events,hour,s,text){events.push({hour,id:s.id,text});}
function identify(s,counters,names,hour,events){
  if(s.wind>=10.8&&!s.number){s.number=`${String(++counters.number).padStart(2,'0')}W`;event(events,hour,s,`升格热带低压，编为 ${s.number}`);}
  if(s.wind>=17.2&&!s.name&&s.status==='tropical'){
    s.name=names[counters.name++%names.length];s.namedAt=hour;
    event(events,hour,s,`达到热带风暴，正式命名「${s.name.cn||s.name.en}」`);
  }
}
function movement(s,scenario,hour){
  let dx,dy;
  if(s.status==='extratropical'){dx=0.20;dy=0.045;}
  else if(scenario==='landfall'){dx=-0.21;dy=0.055+0.015*Math.sin(hour/18);}
  else if(scenario==='ocean'){dx=0.06*Math.sin(hour/24)-0.025;dy=0.10;}
  else{
    const turn=clamp((hour-62)/34,0,1);
    dx=-0.18*(1-turn)+0.14*turn;dy=0.075*(1-turn)+0.235*turn;
  }
  // Gentle inward steering before the hard simulation envelope. Not an actual weather boundary.
  if(s.lon<108)dx+=((108-s.lon)/6)*0.38;
  if(s.lon>166)dx-=((s.lon-166)/6)*0.38;
  if(s.lat>47)dy-=((s.lat-47)/6)*0.28;
  if(s.lat<7)dy+=((7-s.lat)/4)*0.15;
  s.lon=clamp(s.lon+dx,102,172);s.lat=clamp(s.lat+dy,3,53);
}
export function simulate(options={}){
  const scenario=options.scenario||'recurve',preset=SCENARIOS[scenario]||SCENARIOS.recurve;
  const env={...DEFAULT_ENV,...options.env},names=options.names?.length?options.names:DEFAULT_NAMES;
  const seeds=options.seeds||[{lon:preset.lon,lat:preset.lat}];
  const isLand=options.isLand||(()=>false),hours=Math.max(1,Math.floor(options.hours??Math.max(288,...seeds.map(seed=>(seed.bornAt||0)+(seed.kind==='official'?seed.official.points.at(-1)[0]/10:288)))));
  const counters={number:0,name:0},events=[],frames=[];
  const storms=seeds.map((seed,i)=>{
    const bornAt=Math.max(0,Math.floor(seed.bornAt||0)),customName=cleanCustomName(seed.customName),official=seed.kind==='official'?seed.official:null;
    const infinite=!!seed.infinite;
    return {
      id:i+1,sourceId:typeof seed.sourceId==='string'?seed.sourceId:null,
      invest:official?null:`${90+i%10}W`,number:official?.number||null,
      name:official?{cn:official.nameZh||official.name,en:official.name}:customName?{cn:customName,en:customName}:null,
      custom:!!customName&&!official,namedAt:official||customName?bornAt:null,
      bornAt,scenario:seed.scenario||scenario,
      lon:official?official.points[0][1]/10:clamp(seed.lon,102,172),lat:official?official.points[0][2]/10:clamp(seed.lat,3,53),
      wind:official?official.points[0][3]/10:(infinite?75:(seed.wind??9)),infinite,size:seed.size??env.size,
      sst:official?null:(seed.sst??env.sst),shear:official?null:(seed.shear??env.shear),
      pressure:official?official.points[0][4]:infinite?870:Math.round(1010-0.031*(seed.wind??9)**2-((seed.size??env.size)-1)*4),
      status:'tropical',retired:false,officialCursor:0,
      onLand:false,landHours:0,exAt:null,dissipatedAt:null,peak:official?official.points[0][3]/10:(seed.wind??9),age:0,
      cloudOpacity:1,cause:official?'官方历史台风：按 IBTrACS 最佳路径重放。':infinite?'虚构无限级风暴：使用 75 m/s 有限视听代理。':'暖海上的对流正在组织，尚未达到命名标准。',
      official:official?{...official,points:official.points}:null
    };
  });
  for(let hour=0;hour<=hours;hour++){
    for(const s of storms){
      if(hour<s.bornAt)continue;
      if(hour===s.bornAt){
        s.onLand=isLand(s.lon,s.lat);
        if(s.official){replayOfficial(s,hour,events);event(events,hour,s,'官方台风 '+s.name.cn+' / '+s.name.en+'（'+(s.official.season||'')+(s.number?' · '+s.number:'')+'）加入实验，按真实历史路径重放');continue;}
        event(events,hour,s,'系统 #'+s.id+' 生成，监测编号 '+s.invest);
        if(s.custom)event(events,hour,s,`使用自定义名称「${s.name.cn}」；不占用官方命名表`);
        identify(s,counters,names,hour,events);continue;
      }
      s.age=hour-s.bornAt;
      if(s.status==='dissipated'){s.cloudOpacity=Math.max(0,1-(hour-s.dissipatedAt)/12);continue;}
      if(s.official){replayOfficial(s,hour,events);continue;}
      const before=describe(s).name,hadName=!!s.name,hadNumber=!!s.number;
      movement(s,s.scenario,s.age);
      const land=isLand(s.lon,s.lat);
      if(land&&!s.onLand)event(events,hour,s,`中心登陆（${s.lat.toFixed(1)}°N，${s.lon.toFixed(1)}°E），开始受陆地影响`);
      if(!land&&s.onLand)event(events,hour,s,'中心重新入海，重新评估海温与风切变');
      s.onLand=land;s.landHours=land?s.landHours+1:0;
      if(s.infinite){
        s.status='tropical';s.wind=75;s.peak=75;s.pressure=870;
        s.cause='虚构无限级风暴：界面显示 ∞，画面使用 75 m/s 有限视听代理。';
        identify(s,counters,names,hour,events);continue;
      }
      const coldFront=40-env.cold*0.075;
      if(s.status==='tropical'&&s.lat>=coldFront&&env.cold>=20&&s.wind>=10.8){
        s.status='extratropical';s.retired=true;s.exAt=hour;
        event(events,hour,s,'与北部冷空气结合，变性为温带气旋，台风停编');
      }
      const localSST=(s.sst??env.sst)-Math.max(0,s.lat-23)*0.30;
      const localShear=s.shear??env.shear;
      const potential=clamp(30+(localSST-26)*8-localShear*0.65,6,72);
      if(land){s.wind-=Math.max(0.45,s.wind*0.045);s.cause='中心位于陆地：水汽供应减弱、地表摩擦增强，风暴正在衰减。';}
      else if(s.status==='extratropical'){
        s.wind-=0.24+Math.max(0,hour-s.exAt-24)*0.013;
        s.cause='已变性并停编：锋面云雨仍在，温带气旋正逐渐减弱。';
      }else{
        const growth=clamp((potential-s.wind)*0.037,-0.72,0.65);
        s.wind+=growth;
        s.cause=growth>=0?'暖海持续提供能量，云系逐渐组织；环流规模与强度独立。':'海温降低或风切变偏强，对流组织受到抑制，强度下降。';
      }
      // Finite educational experiment: gradually dry out the background, not instant removal.
      if(s.age>168){s.wind-=0.20+(s.age-168)*0.016;s.cause='环境逐步干燥、能量供给衰减，系统进入消散阶段。';}
      s.wind=Math.round(clamp(s.wind,0,75)*10)/10;
      s.peak=Math.max(s.peak,s.wind);
      s.pressure=Math.round(1010-0.031*s.wind*s.wind-(s.size-1)*4+Math.sin(s.age/17)*1.8-(s.status==='extratropical'?7:0));
      identify(s,counters,names,hour,events);
      const after=describe(s).name,identityChanged=(!hadName&&s.name)||(!hadNumber&&s.number);
      if(before!==after&&s.status==='tropical'&&!identityChanged)event(events,hour,s,`强度变化：${after}，${s.wind.toFixed(1)} m/s`);
      if(s.wind<5&&s.age>12){
        s.wind=0;s.status='dissipated';s.dissipatedAt=hour;s.pressure=1010;
        s.cause='环流已消散，残余云系逐渐散去。可以回放或开始新实验。';
        event(events,hour,s,'环流消散，风雨影响结束');
      }
    }
    // Educational two-vortex approximation, never move historical tracks.
    if(options.pair){
      const live=storms.filter(s=>!s.official&&s.bornAt<hour&&s.status==='tropical'&&s.wind>=10.8);
      const used=new Set();
      for(const a of live)for(const b of live){
        if(a.id>=b.id||used.has(a)||used.has(b))continue;
        const cos=Math.cos((a.lat+b.lat)*Math.PI/360);
        const x=(b.lon-a.lon)*cos,y=b.lat-a.lat,d=Math.hypot(x,y)*111.2;
        if(d>1100)continue;
        used.add(a);used.add(b);
        if(d<90){
          const [keep,lost]=a.wind>=b.wind?[a,b]:[b,a];
          keep.size=Math.min(2,Math.hypot(keep.size,lost.size*.6));
          Object.assign(lost,{status:'dissipated',dissipatedAt:hour,mergedInto:keep.id,wind:0,pressure:1010,cause:'合并到 #'+keep.id});
          event(events,hour,keep,'双台风合并：吸收 #'+lost.id);continue;
        }
        const k=(1-d/1100)*.045;
        for(const [s,f] of [[a,1],[b,-1]]){
          s.lon=clamp(s.lon+f*k*(y+x*.32)/cos,102,172);
          s.lat=clamp(s.lat+f*k*(-x+y*.32),3,53);
          s.onLand=isLand(s.lon,s.lat);
        }
      }
    }
    frames.push({hour,storms:structuredClone(storms.filter(s=>s.bornAt<=hour))});
  }
  return {frames,events,env,scenario};
}
