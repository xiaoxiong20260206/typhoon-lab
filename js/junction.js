import {clamp} from './rules.js?v=b4f52a82c66a';

export const PILOT_REGION='上海 · 黄浦江';
export const JUNCTION_Z=-16;
export const ROAD_LEVEL=1.504;

export function roadGrade(x,z){
  const dip=Math.pow(Math.min(1,Math.abs(z-JUNCTION_Z)/16),2);
  const crown=1-Math.min(1,Math.abs(x)/3.9);
  return .106*dip+.038*crown*(.3+.7*dip);
}

export function junctionRunoff(previous,interval,wind){
  const rain=Math.max(0,interval);
  let [approach,basin,branch,blockage]=previous;
  blockage=clamp(blockage+(Math.max(0,wind-18)*.008+rain*.0018)*(1-blockage)-(rain<1&&wind<12?.017:0),0,1);
  approach=clamp(approach+rain*.0026-(.009-.005*blockage),0,.45);
  branch=clamp(branch+rain*.0018-(.008-.003*blockage),0,.39);
  const approachSpill=Math.max(0,approach-.085)*.24,branchSpill=Math.max(0,branch-.06)*.22;
  approach-=approachSpill;
  branch-=branchSpill;
  basin=clamp(basin+rain*.0045+approachSpill+branchSpill-(.017-.012*blockage),0,.65);
  const overflow=Math.min(.39-branch,Math.max(0,basin-.18-branch)*.18);
  basin-=overflow;
  branch+=overflow;
  return [approach,basin,branch,blockage];
}

export function junctionStage([approach,basin,branch],rain,wind){
  if(wind>=24&&rain>=9)return '阵风雨墙';
  if(basin>.10&&rain<2)return '雨后排水';
  if(basin>.10||approach>.08||branch>.075)return '路口积水';
  if(rain>=1)return '初雨汇流';
  return '雨前干路';
}

export const gradeGLSL=`
  float streetGrade(vec2 p){
    float dip=pow(min(1.,abs(p.y-(${JUNCTION_Z}.))/16.),2.);
    float crown=1.-min(1.,abs(p.x)/3.9);
    return .106*dip+.038*crown*(.3+.7*dip);
  }
  float streetHead(vec2 p,vec3 runoff){
    float basin=1.-smoothstep(3.,15.,length((p-vec2(0.,${JUNCTION_Z}.))*vec2(.6,1.)));
    float branch=smoothstep(3.,13.,abs(p.x));
    return mix(mix(runoff.x+.09,runoff.z+.085,branch),runoff.y+.018,basin);
  }`;

export function junctionStreet(T,mesh,materials){
  const group=new T.Group(),surface=new T.Group(),approach=new T.Group();
  group.add(surface,approach);
  const curb=0x92939a,stone=0x777d7d,road=0x41484d;
  const center=JUNCTION_Z,half=3.55,signs=[],storefronts=[];
  const height=(x,z)=>ROAD_LEVEL+roadGrade(x,z);
  function patch(x,z,width,length,cellsX,cellsZ,material,offset=0){
    const geometry=new T.PlaneGeometry(width,length,cellsX,cellsZ).rotateX(-Math.PI/2);
    const positions=geometry.attributes.position;
    const uv=geometry.attributes.uv;
    for(let index=0;index<positions.count;index++){
      const px=x+positions.getX(index),pz=z+positions.getZ(index);
      positions.setXYZ(index,px,height(px,pz)+offset,pz);
      if(material===materials.paving)uv.setY(index,(4-pz)/94);
    }
    geometry.computeVertexNormals();
    const panel=new T.Mesh(geometry,material);
    panel.receiveShadow=true;
    surface.add(panel);
  }
  patch(0,-43,7.96,94,10,94,materials.asphalt);
  for(const side of [-1,1]){
    patch(side*15.48,center,23,half*2,20,10,materials.crossAsphalt);
    for(const [from,to] of [[-90,center-half],[center+half,4]]){
      const middle=(from+to)/2,length=to-from;
      patch(side*5.55,middle,3.02,length,4,Math.ceil(length),materials.paving,.114);
      patch(side*4.04,middle,.18,length,1,Math.ceil(length),materials.curb,.116);
    }
    for(const end of [-1,1]){
      const z=center+end*(half+.29),x=side*4.49;
      mesh(approach,curb,side*15.4,height(side*15,z)+.07,z,21,.12,.24).castShadow=false;
      mesh(approach,stone,side*15.4,height(side*15,z)+.061,z+end*.65,21,.1,1.25).castShadow=false;
      const tactile=new T.Mesh(new T.PlaneGeometry(.72,.85),materials.tactile);
      tactile.rotation.x=-Math.PI/2;tactile.position.set(x,height(x,z)+.125,z+end*.45);
      approach.add(tactile);
      const poleZ=z+end*.54,top=height(x,z)+3.1;
      mesh(approach,0x464f53,x,top-1.5,poleZ,.115,3,.115);
      mesh(approach,0x4c5455,x-side*.53,top-.08,poleZ,1.18,.08,.08);
      mesh(approach,0x303639,x-side*1.06,top-.21,poleZ,.275,.57,.23);
      for(let row=0;row<3;row++){
        const lamp=mesh(approach,[0xc94735,0xc3a34c,0x3d9f7c][row],x-side*1.06,top-.049-.162*row,poleZ+end*.121,.13,.102,.026);
        lamp.material=lamp.material.clone();
        lamp.material.emissive.copy(lamp.material.color);
        signs.push({lamp,row,side,end});
      }
    }
  }
  const marks=[],cross=(x,z,w,d)=>marks.push([x,z,w,d]);
  for(const end of [-1,1]){
    for(let lane=-5;lane<=5;lane++)cross(lane*.61,center+end*4.42,.31,1.16);
    cross(end*1.88,center+end*5.49,3.37,.16);
    for(let lane=-4;lane<=4;lane++)cross(end*4.99,center+lane*.65,1.18,.32);
    cross(end*5.93,center+end*1.65,.15,3.22);
    for(let dash=0;dash<7;dash++)cross(end*(7.4+dash*2.7),center,.89,.092);
  }
  for(let index=0;index<29;index++){
    const z=2-index*3.15;
    if(Math.abs(z-center)<6.8)continue;
    cross(0,z,.085,1.34);
  }
  const markings=new T.InstancedMesh(new T.PlaneGeometry(),materials.marking,marks.length),object=new T.Object3D();
  object.rotation.x=-Math.PI/2;
  marks.forEach(([x,z,width,length],index)=>{
    object.position.set(x,height(x,z)+.007,z);object.scale.set(width,length,1);object.updateMatrix();
    markings.setMatrixAt(index,object.matrix);
  });
  markings.receiveShadow=true;approach.add(markings);
  for(const [x,z] of [[-2.74,-13.1],[2.79,-19.1],[-9.1,-14],[8,-17.8]]){
    const cover=mesh(approach,road,x,height(x,z)+.008,z,1,.013,1,new T.CylinderGeometry(.29,.29,1,16));
    cover.castShadow=false;
  }
  for(const [x,z,angle] of [[-3.71,-15.5,0],[3.71,-17,0],[-8.3,-14,Math.PI/2],[10.9,-19.28,Math.PI/2]]){
    const grate=new T.Mesh(new T.PlaneGeometry(.31,.63),materials.grate);
    grate.rotation.set(-Math.PI/2,0,angle);
    grate.position.set(x,height(x,z)+.008,z);
    grate.receiveShadow=true;approach.add(grate);
  }
  for(const [x,z,ink,wall,title,subtitle] of [
    [9.2,-8.6,'#53443a',0x9b8274,'弄口面馆','NOODLE SHOP'],
    [-9.1,-24.6,'#34524c',0xc2af8d,'街坊修伞','UMBRELLA REPAIR']
  ]){
    const side=Math.sign(x),frontX=x-side*2.05;
    const sign=document.createElement('canvas');
    sign.width=384;sign.height=96;
    const inkpad=sign.getContext('2d');
    inkpad.fillStyle=ink;inkpad.fillRect(0,0,384,96);
    inkpad.strokeStyle='#dcb98d';inkpad.lineWidth=2;inkpad.strokeRect(9,9,366,78);
    inkpad.fillStyle='#f0dec0';inkpad.textAlign='center';inkpad.font='bold 35px sans-serif';
    inkpad.fillText(title,192,54);
    inkpad.font='12px sans-serif';inkpad.fillText(subtitle,192,73);
    const map=new T.CanvasTexture(sign);map.encoding=T.sRGBEncoding;map.anisotropy=4;
    const fascia=new T.Mesh(new T.PlaneGeometry(3.35,.63),new T.MeshStandardMaterial({
      map,emissiveMap:map,emissive:0xffdfa8,roughness:.72
    }));
    fascia.position.set(frontX-side*.023,4.18,z);
    fascia.rotation.y=-side*Math.PI/2;
    approach.add(fascia);storefronts.push({fascia,side,end:Math.sign(z-center)});
    mesh(approach,wall,x,3.29,z,4.08,3.32,4.6);
    mesh(approach,0x5e5952,x,5.02,z,4.31,.23,4.88);
    mesh(approach,0x74716a,x+side*.4,5.28,z-.9,1.34,.29,1.03);
    mesh(approach,side>0?0x782e2a:0x486760,frontX-side*.53,3.81,z,1.18,.105,3.96).rotation.z=side*.09;
    mesh(approach,0x1f2d31,frontX,2.72,z,.092,2,3.66);
    for(const offset of [-1.2,-.43,.47,1.19]){
      mesh(approach,0x5c7278,frontX-side*.051,2.69,z+offset,.039,1.77,.63);
      mesh(approach,0x7b8079,frontX-side*.088,2.64,z+offset,.041,.032,.64);
    }
    mesh(approach,0xb2a087,frontX-side*.33,1.67,z,.67,.17,3.9);
    if(side<0){
      for(let index=0;index<4;index++){
        mesh(approach,0x9d8b6e,-10.8-index*.71,1.71,z+2.99,.52,.32,.58);
        mesh(approach,0x585d4d,-10.8-index*.71,1.92,z+2.99,.41,.21,.44);
      }
    }
  }
  return {
    group,
    update(power,clock,day,rain){
      const cycle=Math.floor(clock)%20;
      for(const {lamp,row,side,end} of signs){
        const turn=(cycle+(side*end>0?10:0))%20;
        const on=row===(turn<9?2:turn<10?1:0);
        const current=power(side,end)*(on?1:0);
        lamp.material.color.copy(lamp.material.emissive).multiplyScalar(.10+.90*current);
        lamp.material.emissiveIntensity=1.7*current;
      }
      for(const {fascia,side,end} of storefronts)
        fascia.material.emissiveIntensity=power(side,end)*(.05+.52*(1-day)+.16*rain);
    }
  };
}
