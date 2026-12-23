export const narrationLines={
  eye:'突然安静了。不是音响坏了，是我们进了模拟风眼。台风还没过去。',
  'eye-out':'刚才是间奏，不是片尾。看雨丝，风重新起来了，方向也可能和刚才不同。',
  'eye-out-plain':'模拟风眼已经过去，风雨正在回来。留意雨丝的方向。',
  window:'同一场雨，换个听法。街上听见一整片雨，隔着玻璃，近处的雨点反倒清楚了。',
  'window-dry':'换到窗边，先听听街上的风。隔着玻璃，尖一些的风声软了下来。',
  runoff:'这条街最先留住雨的，不是最宽的地方，是最低的地方。看斑马线旁边，低处先有了反光。',
  flooded:'路口已经留不住这么多水了。看斑马线和侧街，积水正往外漫。',
  draining:'雨下班了，排水还在加班。斑马线边上的白条会先露出来，低处还泡着。',
  'draining-street':'雨下班了，排水还在加班。雨势已弱，街上的积水还需要时间退下去。',
  'rain-slant':'刚才雨是往下掉的。现在它有了横向业务。看路灯下面，最容易看出雨往哪边偏。',
  'rain-slant-sea':'雨不只往下落，也被风推着走。看海面上方，雨线已经斜了。',
  'light-rain':'雨刚密起来。看看近处，原来分得开的雨点，慢慢连成了一片。',
  rain:'远处那排轮廓不是被关掉了。雨滴散射光线，能见度正在下降。',
  squall:'先看远处的街口。雨幕压过来时，远处先看不清，近处的车和路灯还在。',
  swell:'风收工了，浪还没收到通知。海面还在起伏，浪通常比风晚一点平息。',
  surf:'看浪尖。泡沫被风拖成长条，给下风方向画了个箭头。',
  gust:'风速翻倍，风压大约变四倍。风没有只加一档，迎风的物件也不是只多受一点力。',
  street:'留意楼角。强风绕过楼群，窄街和转角的风不一定一样。',
  follow:'镜头现在追的是最大风速带，不是台风中心。最强的风通常在眼墙附近。',
  calm:'台风地图上已经很热闹了。我们这儿还没收到。中心有多强，和这里现在有多强，是两回事。',
  'after-storm':'本站这一阵风雨已经弱了。再看一眼路面，天气转好和街区恢复不是一回事。',
  'opposing-wind':'风得看方向，雨得看总量。这一段，不同方向的风抵消了一部分，雨却还在叠加。',
  overlap:'这儿不止一场台风。风不能简单相加，得看方向；雨量就不一样了，还会叠加。',
  upcoming:'下一场台风还在路上。想知道本站什么时候风最大，可以看时间轴上的标记。'
};
const lines=narrationLines;

const cue=(id,text=lines[id])=>({id,text});

export function commentaryCue(v,previous,{follow=false,city=false,water=false,hits=[],overlapCount=0,upcoming,windowNote=false}={}){
  if(v.eye>.5)return cue('eye');
  if(previous.eye&&v.wind>2&&!follow)return cue('eye-out');
  if(windowNote)return cue(v.rain>1?'window':'window-dry');
  if(!follow&&hits.length>1){
    const lead=overlapCount>1?`${overlapCount} 场风雨叠加。`:`现在有 ${hits.length} 场台风影响这里。`;
    if(v.wind<hits[0].wind*.8&&hits.filter(hit=>hit.wind>0).length>1)return cue('opposing-wind',lead+lines['opposing-wind']);
    return cue('overlap',lead+'风不能简单相加，得看方向；雨量则会叠加。');
  }
  if(v.junctionStage==='雨后排水')return cue('draining');
  if(!follow&&city&&v.pond>30&&v.rain<8&&!v.junction)return cue('draining-street');
  if(v.junctionStage==='阵风雨墙')return cue('squall');
  if(v.junctionStage==='路口积水')return cue('flooded');
  if(v.junctionStage==='初雨汇流'&&v.junction?.[1]>.015)return cue('runoff');
  if(water&&v.swell>v.wind+6)return cue('swell');
  if(v.wind-previous.wind>5)return cue('gust');
  if(v.rain>18)return cue('rain');
  if(city&&v.rain>2&&v.wind>=6)return cue('rain-slant');
  if(water&&v.wind>17)return cue('surf');
  if(v.rain>2)return cue(!city&&v.wind>=6?'rain-slant-sea':'light-rain');
  if(city&&v.wind>17)return cue('street');
  if(upcoming)return cue('upcoming',`${upcoming.name}还在路上。约 ${upcoming.hours} 个模拟小时后，它在本站的风力将到峰值。`);
  return cue(follow?'follow':v.peak>10?'after-storm':'calm');
}

export class CommentaryPlayback{
  constructor(){this.reset();}
  reset(){
    this.seen=new Set();this.skip=null;this.seekPending=false;this.quietUntil=0;
  }
  skipAtNextFrame(){this.seekPending=true;}
  observe(id){
    if(this.seekPending){this.skip=id;this.seekPending=false;}
    else if(this.skip!==id)this.skip=null;
  }
  defer(until){this.quietUntil=Math.max(this.quietUntil,until);}
  subtitle(current){
    return current.id==='eye-out'&&!this.seen.has('eye')?lines['eye-out-plain']:current.text;
  }
  recording(current){
    return current.id==='eye-out'&&!this.seen.has('eye')?'eye-out-plain':current.id;
  }
  next(current,now){
    if(!current||current.id===this.skip||this.seen.has(current.id)||now<this.quietUntil)return null;
    return cue(current.id,this.subtitle(current));
  }
  started(id){this.seen.add(id);}
}
