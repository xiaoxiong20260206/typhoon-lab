import {clamp} from './rules.js?v=486b3802cd79';

export function replayOfficial(storm,hour,record){
  const elapsed=hour-storm.bornAt,points=storm.official.points;
  const end=points.at(-1)[0]/10;
  storm.age=elapsed;
  if(elapsed>end){
    if(!storm.officialEnded)record('历史路径结束；此后无档案风雨数据');
    storm.officialEnded=true;
    storm.dissipatedAt??=hour;
    storm.status='dissipated';
    storm.wind=0;storm.pressure=null;
    storm.cloudOpacity=Math.max(0,1-(elapsed-end)/12);
    storm.cause='历史路径结束；此后的风雨未作推算。';
    return;
  }
  let index=storm.officialCursor;
  while(index+1<points.length&&points[index+1][0]/10<=elapsed)index++;
  storm.officialCursor=index;
  const [left,right]=[points[index],points[index+1]||points[index]];
  const span=right[0]-left[0],ratio=span?clamp((elapsed*10-left[0])/span,0,1):0;
  const interpolate=field=>left[field]+(right[field]-left[field])*ratio;
  storm.lon=interpolate(1)/10;storm.lat=interpolate(2)/10;
  storm.wind=Math.round(interpolate(3))/10;
  storm.pressure=left[4]&&(ratio===0||right[4])?Math.round(interpolate(4)):null;
  storm.peak=Math.max(storm.peak,storm.wind);
  const wasExtratropical=storm.status==='extratropical';
  const nature=ratio<.5?left[5]:right[5];
  storm.status=nature===4?'extratropical':'tropical';
  storm.retired=storm.status==='extratropical';
  if(storm.retired&&!wasExtratropical){
    storm.exAt=hour;record('历史路径显示变性为温带气旋，台风停编');
  }else if(!storm.retired&&wasExtratropical){
    storm.exAt=null;record('历史路径回到热带气旋阶段');
  }
  const agency=storm.official.source?.agency==='CMA'?'中央气象台':'IBTrACS';
  storm.cause=`按${agency}最佳路径重放；观测时刻之间使用插值，局地风雨为模型估算。`;
}
