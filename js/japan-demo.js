import {clamp} from './rules.js?v=b55dcb9a169f';
import {makeLandTest} from './geo.js?v=b55dcb9a169f';

export const DEMO_END=48;
export const DEMO_ROUTE=[
  [0,126,20.7],[8,127.7,26.2],[16,130.6,31.3],[21,135.5,33.4],
  [25,139.6,35.2],[30,141.3,39],[35,142.6,43],[42,147,47],[DEMO_END,152,50]
];
export const JAPAN_SITES=[
  ['那霸',127.68,26.21],['鹿儿岛',130.56,31.6],['大阪',135.50,34.69],
  ['东京湾',139.75,35.62],['仙台',140.87,38.27],['札幌',141.35,43.06],
  ['父岛',142.19,27.09],['南鸟岛',153.98,24.29],['冲之鸟岛',136.08,20.42]
];
const japanLandIds=new Set([
  108,109,110,111,345,704,705,706,707,708,709,710,711,712,713,714,715,716,717,718,719,
  720,721,722,723,724,725,726,727,728,729,730,1186,1377,1382
]);
const duration=8,originLon=127,originLat=26;
const arrivalEast=.32,arrivalNorth=1.19;
const arrivalOffset=(lon,lat)=>(lat-originLat)*arrivalNorth+(lon-originLon)*arrivalEast;

export function japanStorm(hour){
  const time=clamp(hour,0,DEMO_END);
  const next=Math.max(1,DEMO_ROUTE.findIndex(([key])=>key>=time));
  const [start,west,south]=DEMO_ROUTE[next-1], [end,east,north]=DEMO_ROUTE[next];
  const fraction=(time-start)/(end-start);
  return {
    sourceId:'demo:japan',name:{cn:'杰拉华 · 极限风暴'},status:time>=DEMO_END?'dissipated':'tropical',size:3.2,
    lon:west+(east-west)*fraction,lat:south+(north-south)*fraction,
    intensity:'infinite',wind:time<DEMO_END?Infinity:0,heading:Math.atan2(east-west,north-south)
  };
}

export function japanRenderStorm(hour){
  const {intensity,wind,...track}=japanStorm(hour);
  return {...track,wind:120*clamp((DEMO_END-hour)/6,0,1)};
}

function findLandfall(stormAt,isJapanLand){
  const onLand=hour=>{
    const storm=stormAt(hour);
    return isJapanLand(storm.lon,storm.lat);
  };
  if(onLand(0))return null;
  for(let step=1;step<=DEMO_END*20;step++){
    let after=step/20;
    if(!onLand(after))continue;
    let before=(step-1)/20;
    for(let refinement=0;refinement<16;refinement++){
      const middle=(before+after)/2;
      if(onLand(middle))after=middle;else before=middle;
    }
    const {sourceId,intensity,wind,lon,lat}=stormAt(after);
    if(intensity==='infinite'&&wind===Infinity)return {sourceId,hour:after,lon,lat};
    return null;
  }
  return null;
}

export function makeJapanDemo(polygons,stormAt=japanStorm,sourceIds){
  const isJapan=index=>japanLandIds.has(sourceIds?.[index]??index);
  const land=polygons.filter((_,index)=>isJapan(index));
  const landfall=findLandfall(stormAt,makeLandTest(land));
  let firstOffset=Math.min(...JAPAN_SITES.map(([,lon,lat])=>arrivalOffset(lon,lat)));
  for(const rings of land)for(const ring of rings)for(const point of ring)
    firstOffset=Math.min(firstOffset,arrivalOffset(...point));
  const arrivalHour=landfall?landfall.hour-firstOffset:Infinity;
  const damageAt=(hour,lon,lat)=>{
    if(!landfall||hour<=landfall.hour)return 0;
    const progress=clamp((hour-arrivalHour-arrivalOffset(lon,lat))/duration,0,1);
    return progress*progress*(3-2*progress);
  };
  return {landfall,arrivalHour,damageAt,isJapan};
}

function mapRenderer(canvas,polygons,{landfall,arrivalHour,damageAt,isJapan}){
  const ctx=canvas.getContext('2d'),{width,height}=canvas;
  const left=32,top=28,west=119,north=49,scaleLon=16.2,scaleLat=14.4;
  const project=(lon,lat)=>[left+(lon-west)*scaleLon,top+(north-lat)*scaleLat];
  const paths={all:new Path2D(),japan:new Path2D()};
  const append=(path,rings)=>{
    for(const ring of rings){
      path.moveTo(...project(...ring[0]));
      for(const vertex of ring.slice(1))path.lineTo(...project(...vertex));
      path.closePath();
    }
  };
  polygons.forEach((rings,index)=>{
    if(!rings[0].some(([lon,lat])=>lon>113&&lon<160&&lat>15&&lat<53))return;
    append(paths.all,rings);
    if(isJapan(index))append(paths.japan,rings);
  });
  const dot=(plotX,plotY,radius)=>{ctx.beginPath();ctx.arc(plotX,plotY,radius,0,Math.PI*2);};
  const sea=ctx.createLinearGradient(0,0,width,height);
  sea.addColorStop(0,'#071822');sea.addColorStop(1,'#103544');
  const texture=Array.from({length:1300},(_,index)=>[
    (index*143.127)%width,(index*77.817)%height,index%4===0?2:1
  ]);
  const gradientEast=arrivalEast/scaleLon,gradientNorth=arrivalNorth/scaleLat;
  const square=gradientEast**2+gradientNorth**2;
  const [originX,originY]=project(originLon,originLat);
  const gradientPoint=time=>[originX+(time-arrivalHour)*gradientEast/square,originY-(time-arrivalHour)*gradientNorth/square];
  return hour=>{
    ctx.fillStyle=sea;ctx.fillRect(0,0,width,height);
    ctx.strokeStyle='#44718444';ctx.lineWidth=1;
    for(let lon=120;lon<=155;lon+=5){
      const [plotX]=project(lon,0);
      ctx.beginPath();ctx.moveTo(plotX,12);ctx.lineTo(plotX,height-20);ctx.stroke();
    }
    for(let lat=20;lat<=45;lat+=5){
      const [,plotY]=project(0,lat);
      ctx.beginPath();ctx.moveTo(14,plotY);ctx.lineTo(width-14,plotY);ctx.stroke();
    }
    ctx.fillStyle='#20343c';ctx.fill(paths.all,'evenodd');
    ctx.strokeStyle='#57716d';ctx.stroke(paths.all);
    let scar='#37534e';
    if(landfall&&hour>landfall.hour){
      scar=ctx.createLinearGradient(...gradientPoint(hour-duration),...gradientPoint(hour));
      scar.addColorStop(0,'#66385e');scar.addColorStop(.45,'#a25d86');scar.addColorStop(.8,'#ad776b');
      scar.addColorStop(1,'#37534e');
    }
    ctx.fillStyle=scar;ctx.fill(paths.japan,'evenodd');
    ctx.save();
    ctx.clip(paths.japan,'evenodd');
    for(const [plotX,plotY,size] of texture){
      const damage=damageAt(hour,west+(plotX-left)/scaleLon,north-(plotY-top)/scaleLat);
      ctx.fillStyle=damage>.6?'#200f19a0':'#cad5b734';
      ctx.fillRect(plotX,plotY,size*(1+damage*3),size);
    }
    ctx.restore();
    ctx.strokeStyle='#a4b1a172';ctx.stroke(paths.japan);

    const storm=japanStorm(hour), [cx,cy]=project(storm.lon,storm.lat);
    ctx.beginPath();ctx.moveTo(...project(...DEMO_ROUTE[0].slice(1)));
    for(const [time,lon,lat] of DEMO_ROUTE.slice(1)){
      if(time>hour)break;
      ctx.lineTo(...project(lon,lat));
    }
    ctx.lineTo(cx,cy);ctx.setLineDash([5,5]);ctx.strokeStyle='#ffd39e';ctx.stroke();ctx.setLineDash([]);
    if(landfall&&hour>=landfall.hour){
      dot(...project(landfall.lon,landfall.lat),7);
      ctx.fillStyle='#ffae70';ctx.fill();
    }
    const opacity=clamp((44-hour)/5,0,1);
    if(opacity>0){
      ctx.save();
      ctx.globalAlpha=opacity;
      const glow=ctx.createRadialGradient(cx,cy,8,cx,cy,152);
      glow.addColorStop(0,'#e7d5bc00');glow.addColorStop(.14,'#d1e9ea43');glow.addColorStop(1,'#c3e1e800');
      dot(cx,cy,152);ctx.fillStyle=glow;ctx.fill();
      for(let arm=0;arm<6;arm++){
        ctx.beginPath();
        for(let step=0;step<=60;step++){
          const radius=13+step*2.35,angle=arm*Math.PI/3+step*.048-hour*.19;
          const plotX=cx+Math.cos(angle)*radius,plotY=cy+Math.sin(angle)*radius*.88;
          if(step===0)ctx.moveTo(plotX,plotY);else ctx.lineTo(plotX,plotY);
        }
        ctx.strokeStyle=arm%2?'#cbe5ec37':'#d6e6ea63';ctx.lineWidth=arm%2?4:7;ctx.stroke();
      }
      ctx.lineWidth=2;ctx.strokeStyle='#ffe0a9';dot(cx,cy,9);ctx.stroke();
      ctx.restore();
    }

    ctx.font='bold 14px sans-serif';ctx.textBaseline='middle';ctx.lineWidth=3;
    for(const [name,lon,lat] of JAPAN_SITES){
      const [plotX,plotY]=project(lon,lat),damage=damageAt(hour,lon,lat);
      dot(plotX,plotY,4.5);ctx.fillStyle=damage>=1?'#ff927e':damage>0?'#ffd394':'#b1e4de';ctx.fill();
      ctx.textAlign=lon>150?'right':'left';const textX=plotX+(lon>150?-9:9);
      ctx.strokeStyle='#101c25';ctx.strokeText(name,textX,plotY);
      ctx.fillStyle='#f9e9db';ctx.fillText(name,textX,plotY);
    }
  };
}

export function bindJapanDemo(polygons,{onOpen,onTokyo,sourceIds}){
  const scenario=makeJapanDemo(polygons,japanStorm,sourceIds);
  const element=id=>document.getElementById(id);
  const dialog=element('japanDemo'),slider=element('japanDemoHour'),play=element('japanDemoPlay');
  const note=element('japanDemoPhase'),clock=element('japanDemoTime'),tokyo=element('japanDemoTokyo');
  const notice=element('japanDemoNotice'),description=notice.textContent;
  let draw;
  const rows=JAPAN_SITES.map(([name])=>{
    const row=document.createElement('li'), value=document.createElement('strong');
    row.append(Object.assign(document.createElement('span'),{textContent:name}),value);
    return {row,value};
  });
  element('japanDemoSites').replaceChildren(...rows.map(({row})=>row));
  let hour=0,frame=0,previous=null;
  const render=()=>{
    draw(hour);
    slider.value=hour;
    clock.value='+'+hour.toFixed(1)+' h';
    play.textContent=frame?'暂停':hour>=DEMO_END?'重播':'播放';
    const {landfall}=scenario;
    const phase=!landfall?'无登陆事件 · 灾损未启动':hour<landfall.hour?'海上逼近 · 尚未登陆':
      `冲绳登陆 +${landfall.hour.toFixed(2)} h · `+(hour>=DEMO_END?'全域终局':hour<18?'南西诸岛受袭':
        hour<35?'灾损向北扩展':'风暴远离 · 灾损持续累积');
    if(note.textContent!==phase)note.textContent=phase;
    rows.forEach(({row,value},index)=>{
      const [,lon,lat]=JAPAN_SITES[index],damage=scenario.damageAt(hour,lon,lat);
      const level=damage>=1?'destroyed':damage>0?'damaging':'clear';
      if(row.dataset.level!==level)row.dataset.level=level;
      const label=damage>=1?'毁灭':damage>0?'受损 '+Math.round(damage*100)+'%':'未受损';
      if(value.textContent!==label)value.textContent=label;
    });
  };
  const pause=()=>{cancelAnimationFrame(frame);frame=0;previous=null;};
  const tick=now=>{
    if(previous!==null)hour=Math.min(DEMO_END,hour+Math.min(now-previous,100)*.002);
    previous=now;
    if(hour<DEMO_END)frame=requestAnimationFrame(tick);else pause();
    render();
  };
  const open=(time=0)=>{
    onOpen();
    notice.textContent=description;
    pause();hour=clamp(time,0,DEMO_END);
    draw??=mapRenderer(element('japanDemoMap'),polygons,scenario);
    if(!dialog.open)dialog.showModal();
    render();
  };
  element('japanDemoButton').onclick=()=>open();
  dialog.addEventListener('close',()=>{if(!dialog.open)pause();});
  play.onclick=()=>{
    if(frame)pause();
    else{
      if(hour>=DEMO_END)hour=0;
      frame=requestAnimationFrame(tick);
    }
    render();
  };
  slider.oninput=()=>{pause();hour=Number(slider.value);render();};
  tokyo.onclick=async()=>{
    pause();render();tokyo.disabled=true;
    notice.textContent='正在准备东京湾 3D 近景…';
    try{
      if(await onTokyo(hour,()=>dialog.close(),scenario)){notice.textContent=description;return;}
      if(dialog.open)notice.textContent='3D 近景未能加载，可再点一次重试，或继续观看二维全域演示。';
    }finally{tokyo.disabled=false;}
  };
  return {open};
}
