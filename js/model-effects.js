export function combineWind(hits,previous=0){
  let x=0,z=0,total=0,max=0;
  for(const hit of hits){
    const weight=hit.wind*hit.wind;
    x+=weight*Math.cos(hit.dir);z+=weight*Math.sin(hit.dir);
    total+=weight;max=Math.max(max,hit.wind);
  }
  if(!total||Math.hypot(x,z)<1e-8)return {wind:0,dir:previous};
  if(hits.length===1)return {wind:max,dir:hits[0].dir};
  return {wind:Math.min(max*1.25,Math.sqrt(total))*Math.hypot(x,z)/total,dir:Math.atan2(z,x)};
}

export function overlap(hits,wind,rain){
  const sources=hits.filter(hit=>hit.wind>=10||hit.rain>=5);
  if(sources.length<2)return {score:0,load:0,count:sources.length};
  const weights=sources.map(hit=>Math.hypot(hit.wind/30,hit.rain/25)).sort((left,right)=>right-left);
  const extra=weights.slice(1).reduce((sum,weight)=>sum+weight,0);
  const support=weights[1]+.4*extra;
  return {count:sources.length,load:Math.min(1,support/2.5),
    score:Math.sqrt(support*(wind/30+Math.log1p(rain/25)))};
}

export function structuralGust(hits,wind){
  let energy=0,strongest=0,count=0;
  for(const hit of hits){
    if(hit.wind<17)continue;
    energy+=hit.wind**2;
    strongest=Math.max(strongest,hit.wind);
    count++;
  }
  if(count<2)return wind;
  const extra=Math.max(0,energy-strongest**2);
  return Math.max(wind,Math.min(strongest*1.4,Math.sqrt(strongest**2+.55*extra)));
}

export function impactIndex(sample){
  const load=(value,min,span)=>Math.max(0,Math.min(1,(value-min)/span));
  return Math.round(35*load(sample.treeLoad,19,34)+40*load(sample.roofLoad,23,33)+25*load(sample.pond,0,160));
}
