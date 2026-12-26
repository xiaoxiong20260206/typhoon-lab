export const SOURCE_TYPES=Object.freeze({
  SYNTHETIC:'synthetic',
  OFFICIAL:'official_replay',
  FICTIONAL:'fictional_demo'
});

export function sourceLabel(storm){
  switch(storm?.sourceType){
    case SOURCE_TYPES.OFFICIAL:return '历史重放';
    case SOURCE_TYPES.FICTIONAL:return '虚构演示';
    default:return '教育模型';
  }
}

export function sourceNote(storm){
  switch(storm?.sourceType){
    case SOURCE_TYPES.OFFICIAL:return storm.official?.source?.agency==='CMA'?'中央气象台历史重放':'IBTrACS 历史重放';
    case SOURCE_TYPES.FICTIONAL:return '有限视听代理，不代表现实灾情';
    default:return '科普级简化模型，不是天气预报';
  }
}
