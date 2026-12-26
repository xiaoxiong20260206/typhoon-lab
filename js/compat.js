export function lastIndexMatching(items,predicate){
  for(let index=items.length-1;index>=0;index--)if(predicate(items[index]))return index;
  return -1;
}

export function roundRect(context,x,y,width,height,radius){
  if(context.roundRect){context.roundRect(x,y,width,height,radius);return;}
  const corner=Math.min(radius,width/2,height/2);
  context.moveTo(x+corner,y);
  context.arcTo(x+width,y,x+width,y+height,corner);
  context.arcTo(x+width,y+height,x,y+height,corner);
  context.arcTo(x,y+height,x,y,corner);
  context.arcTo(x,y,x+width,y,corner);
  context.closePath();
}

export async function fetchWithin(url,timeout,read){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{return await read(await fetch(url,{signal:controller.signal}));}
  finally{clearTimeout(timer);}
}
