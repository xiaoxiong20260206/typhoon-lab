const models=['sedan','suv','hatch','sidewalk','planter','balcony'];
const palette={
  paint:[0x526d81,.33,.24],glass:[0x324752,.24,.29],rubber:[0x202427,.84,0],
  trim:[0x2e383d,.62,.16],metal:[0xa3a9a9,.37,.48],headlamp:[0xe4eef2,.25,.1],
  taillamp:[0x9e2531,.3,.06],plate:[0xd1d8d2,.6,.04],concrete:[0x8a8b83,.86,0],
  wood:[0x735d47,.72,0],green:[0x4a6351,.76,.03],darkgreen:[0x33473d,.81,0]
};

function bytes(encoded,max){
  if(typeof encoded!=='string'||encoded.length>max)throw Error('Invalid city detail buffer');
  return Uint8Array.from(atob(encoded),character=>character.charCodeAt(0));
}

export function cityBuffers(asset){
  if(asset?.version!==1||!asset.models)throw Error('Invalid city detail pack');
  return Object.fromEntries(models.map(name=>{
    const parts=asset.models[name];
    if(!parts||!Object.keys(parts).length)throw Error(`Missing city mesh: ${name}`);
    const meshes=Object.entries(parts).map(([tag,packed])=>{
      if(!Object.hasOwn(palette,tag)||!Array.isArray(packed)||packed.length!==3)throw Error('Invalid city material');
      const coordinates=bytes(packed[0],80000),normalBytes=bytes(packed[1],40000),faces=bytes(packed[2],100000);
      if(!coordinates.length||coordinates.length%6||normalBytes.length!==coordinates.length/2||
        !faces.length||faces.length%6)throw Error('Invalid city mesh layout');
      const positions=new Float32Array(normalBytes.length),normals=new Float32Array(normalBytes.length);
      const indices=new Uint16Array(faces.length/2),positionView=new DataView(coordinates.buffer),faceView=new DataView(faces.buffer);
      const signed=new Int8Array(normalBytes.buffer);
      for(let index=0;index<positions.length;index++){
        positions[index]=positionView.getInt16(index*2,true)/4096;
        normals[index]=signed[index]/127;
      }
      for(let index=0;index<indices.length;index++){
        indices[index]=faceView.getUint16(index*2,true);
        if(indices[index]>=positions.length/3)throw Error('Invalid city mesh index');
      }
      return {tag,positions,normals,indices};
    });
    return [name,meshes];
  }));
}

export function cityDetail(T,asset,environment){
  if(!asset)return null;
  let decoded;
  try{decoded=cityBuffers(asset);}catch{return null;}
  const geometries=Object.fromEntries(models.map(name=>[name,decoded[name].map(({tag,positions,normals,indices})=>{
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(positions,3));
    geometry.setAttribute('normal',new T.BufferAttribute(normals,3));
    geometry.setIndex(new T.BufferAttribute(indices,1));
    geometry.computeBoundingSphere();
    return {tag,geometry};
  })]));
  const materials=Object.fromEntries(Object.entries(palette).map(([tag,[color,roughness,metalness]])=>{
    const material=new T.MeshStandardMaterial({color:new T.Color(color).convertSRGBToLinear(),roughness,metalness});
    if(tag==='glass'||tag==='metal'){
      material.envMap=environment;
      material.envMapIntensity=tag==='glass'?.55:.33;
    }
    if(tag==='green'||tag==='darkgreen')material.side=T.DoubleSide;
    if(tag==='headlamp'||tag==='taillamp'){
      material.emissive.setHex(color).convertSRGBToLinear();
      material.emissiveIntensity=tag==='headlamp'?.12:.08;
    }
    return [tag,material];
  }));
  const paintColors=[0x7c3f34,0x466274,0xc4c5c0,0x52585e,0x52504e,0xb8ac8d];
  const paints=paintColors.map(color=>new T.MeshPhysicalMaterial({
    color:new T.Color(color).convertSRGBToLinear(),roughness:.33,metalness:.24,clearcoat:.68,clearcoatRoughness:.25,
    envMap:environment,envMapIntensity:.56
  }));
  return {
    car(variant){
      const group=new T.Group();
      for(const {tag,geometry} of geometries[models[variant%3]]){
        const part=new T.Mesh(geometry,tag==='paint'?paints[variant%paints.length]:materials[tag]);
        part.receiveShadow=true;
        part.castShadow=tag==='paint'||tag==='rubber';
        group.add(part);
      }
      return group;
    },
    props(name,placements){
      const group=new T.Group(),transform=new T.Object3D();
      for(const {tag,geometry} of geometries[name]){
        const batch=new T.InstancedMesh(geometry,materials[tag],placements.length);
        batch.frustumCulled=false;
        batch.receiveShadow=true;
        group.add(batch);
      }
      group.userData.place=positions=>{
        positions.forEach(([x,y,z,yaw],index)=>{
          transform.position.set(x,y,z);
          transform.rotation.y=yaw;
          transform.updateMatrix();
          for(const batch of group.children)batch.setMatrixAt(index,transform.matrix);
        });
        for(const batch of group.children){
          batch.count=positions.length;
          batch.instanceMatrix.needsUpdate=true;
        }
      };
      group.userData.place(placements);
      return group;
    },
    setWet(wet,day,cloud){
      for(const paint of paints){
        paint.roughness=.33-.10*wet;
        paint.clearcoat=.56+.36*wet;
        paint.clearcoatRoughness=.24-.11*wet;
        paint.envMapIntensity=(.18+.43*day)*(1-.29*cloud);
      }
      materials.glass.envMapIntensity=.08+.4*day;
    }
  };
}
