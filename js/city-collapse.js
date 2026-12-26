import {buildingFailure,CITY_SECTORS} from './collapse.js?v=486b3802cd79';

export function createCityCollapse(T){
  const group=new T.Group(),geometry=new T.BoxGeometry();
  const color=value=>new T.Color(value).convertSRGBToLinear();
  const material=value=>new T.MeshStandardMaterial({color:color(value),roughness:.85});
  const placement=new T.Object3D();
  const boxes=(hex,centerX,centerZ,width,depth)=>{
    const block=new T.Mesh(geometry,material(hex));
    block.position.set(centerX,.75,centerZ);
    block.scale.set(width,1.4,depth);
    group.add(block);
    return block;
  };
  boxes(0x333c43,0,-41,167,120);
  boxes(0x29343a,0,21,166,5);
  const buildings=[];
  const palettes=[0x748d99,0x879ca1,0x8a8d86,0x97a99e,0x627c88,0x6e868c];
  const debrisTints=[0x5d5a55,0x817d75,0xa9a69c];
  const random=seed=>{
    const value=Math.sin(seed*78.233+13.113)*43758.5453;
    return value-Math.floor(value);
  };
  const platforms=CITY_SECTORS.map((_,sector)=>{
    const centerX=(sector%3-1)*54,centerZ=sector<3?-11:-70;
    const ground=boxes(0x4b5456,centerX,centerZ,49,53);
    ground.position.y=1;
    for(let row=0;row<4;row++)for(let column=0;column<5;column++){
      const seed=buildings.length+1,centerLot=sector===4&&row>0&&row<3;
      buildings.push({sector,seed,centerX:centerX+(column-2)*9,centerZ:centerZ+(row-1.5)*12,
        height:5+random(seed*3)*(centerLot?39:26),width:4+random(seed*2)*3,depth:5+random(seed)*4,
        resistance:column===4&&row===3?.99:random(seed*5)});
    }
    return ground.material.color;
  });
  const facade=document.createElement('canvas');
  facade.width=facade.height=128;
  const brush=facade.getContext('2d');
  brush.fillStyle='#e3e8e6';brush.fillRect(0,0,128,128);
  for(let floor=0;floor<10;floor++){
    const floorY=5+floor*12;
    brush.fillStyle='#afbfbe';brush.fillRect(0,floorY+8,128,2);
    for(let column=0;column<6;column++){
      const windowX=5+column*21;
      brush.fillStyle=(floor*3+column)%7===0?'#9eaaa2':'#5f747c';
      brush.fillRect(windowX,floorY,13,7);
      brush.fillStyle='#bfd0d0';brush.fillRect(windowX+6,floorY,1,7);
    }
  }
  const towerMaterial=material(0xffffff);
  towerMaterial.map=new T.CanvasTexture(facade);
  towerMaterial.map.encoding=T.sRGBEncoding;
  const towers=new T.InstancedMesh(geometry,towerMaterial,buildings.length);
  const roofs=new T.InstancedMesh(geometry,material(0xffffff),buildings.length);
  const rubble=new T.InstancedMesh(geometry,material(0xffffff),buildings.length*3);
  for(const batch of [towers,roofs,rubble]){
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.frustumCulled=false;
    group.add(batch);
  }
  const tint=new T.Color(),roofTint=new T.Color(),ruin=color(0x77736c),groundNormal=color(0x4b5456),groundRuin=color(0x625d56);
  const facadeTints=palettes.map(color),debrisColors=debrisTints.map(color);
  const set=(batch,index,centerX,height,centerZ,width,extent,depth,tilt=0,heading=0)=>{
    placement.position.set(centerX,height,centerZ);
    placement.rotation.set(tilt*.68,heading,tilt);
    placement.scale.set(width,extent,depth);
    placement.updateMatrix();
    batch.setMatrixAt(index,placement.matrix);
  };
  let last=-1,lastVisual=-1,result;
  function update(progress,visual=true){
    if(last===progress&&(!visual||lastVisual===progress))return result;
    last=progress;
    if(visual)lastVisual=progress;
    const sectors=CITY_SECTORS.map(()=>({standing:0,damaged:0,collapsed:0}));
    let standing=0,pieces=0;
    buildings.forEach(({sector,seed,centerX,centerZ,height,width,depth,resistance})=>{
      const failure=buildingFailure(progress,sector,resistance);
      const state=failure>=.97?'collapsed':failure>0?'damaged':'standing';
      sectors[sector][state]++;
      if(!visual)return;
      if(state!=='collapsed'){
        const remaining=height*(1-failure),tilt=failure*(seed%2?1:-1)*.67;
        set(towers,standing,centerX+tilt*remaining*.16,1.71+remaining*.5,centerZ,width,remaining,depth,tilt);
        set(roofs,standing,centerX+tilt*remaining*.25,1.71+remaining,centerZ,width*1.04,Math.min(.85,remaining*.1),depth*1.04,tilt);
        tint.copy(facadeTints[sector]).lerp(ruin,failure*.84);
        towers.setColorAt(standing,tint);
        roofs.setColorAt(standing++,roofTint.copy(tint).multiplyScalar(.7));
      }
      const fragments=(failure-.12)/.88;
      if(fragments>0)for(let part=0;part<3;part++){
        const offset=random(seed*11+part);
        set(rubble,pieces,centerX+(part-1)*width*.62,1.71+fragments*(.3+offset*.78),
          centerZ+(offset-.5)*depth,width*fragments*(.55+offset*.46),fragments*(.45+offset*1.3),
          depth*fragments*.63,fragments*(offset-.5)*.58,part*.72+offset);
        rubble.setColorAt(pieces++,debrisColors[(seed-1+part)%3]);
      }
    });
    if(visual)platforms.forEach((surface,sector)=>{
      const part=sectors[sector];
      surface.copy(groundNormal).lerp(groundRuin,(part.collapsed+part.damaged*.42)/20);
    });
    if(visual){
      towers.count=roofs.count=standing;rubble.count=pieces;
      for(const batch of [towers,roofs,rubble]){
        batch.instanceMatrix.needsUpdate=true;
        if(batch.instanceColor)batch.instanceColor.needsUpdate=true;
      }
    }
    const collapsed=sectors.reduce((total,sector)=>total+sector.collapsed,0);
    result={total:buildings.length,collapsed,sectors};
    return result;
  }
  group.visible=false;
  return {group,update};
}
