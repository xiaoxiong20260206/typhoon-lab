function canvas(width,height){
  const image=document.createElement('canvas');
  image.width=width;image.height=height;
  return image;
}

function texture(T,image){
  const map=new T.CanvasTexture(image);
  map.encoding=T.sRGBEncoding;map.anisotropy=4;
  return map;
}

function randomSequence(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}

export function streetSurface(T,city,mesh){
  const generic=new T.Group();
  city.add(generic);
  const image=canvas(512,1024),brush=image.getContext('2d'),rand=randomSequence(916);
  const pixels=brush.createImageData(image.width,image.height);
  for(let row=0;row<image.height;row++)for(let col=0;col<image.width;col++){
    const x=col/image.width,y=row/image.height;
    const ruts=Math.max(0,Math.cos((x-.09)*Math.PI*8))**9;
    const patch=Math.sin(x*21+y*12)*Math.cos(y*17-x*9);
    const value=68+10*patch-12*ruts+(rand()-.5)*32;
    const index=(row*image.width+col)*4;
    pixels.data[index]=value;pixels.data[index+1]=value+1;
    pixels.data[index+2]=value+2;pixels.data[index+3]=255;
  }
  brush.putImageData(pixels,0,0);
  brush.strokeStyle='#26292b';brush.lineWidth=1.5;
  for(let index=0;index<23;index++){
    const x=30+rand()*452,y=rand()*1010;
    brush.beginPath();brush.moveTo(x,y);
    brush.lineTo(x+7,y+rand()*20);brush.lineTo(x+2,y+27);brush.lineTo(x+19,y+33);brush.stroke();
  }
  const asphalt=texture(T,image);
  asphalt.wrapT=T.RepeatWrapping;asphalt.repeat.y=6;
  const deck=new T.Mesh(new T.PlaneGeometry(7.9,94),new T.MeshStandardMaterial({
    map:asphalt,bumpMap:asphalt,bumpScale:.023,roughness:.86
  }));
  deck.rotation.x=-Math.PI/2;deck.position.set(0,1.504,-43);deck.receiveShadow=true;generic.add(deck);

  const pavers=canvas(256,256),paving=pavers.getContext('2d');
  paving.fillStyle='#55585a';paving.fillRect(0,0,256,256);
  for(let row=0;row<8;row++)for(let col=-1;col<8;col++){
    const value=112+Math.floor(rand()*28);
    paving.fillStyle=`rgb(${value},${value-2},${value-8})`;
    paving.fillRect(col*32+row%2*16+1,row*32+1,30,30);
  }
  const blocks=texture(T,pavers);
  blocks.wrapT=blocks.wrapS=T.RepeatWrapping;blocks.repeat.set(1,27);
  const concrete=new T.MeshStandardMaterial({map:blocks,bumpMap:blocks,bumpScale:.019,roughness:.83});
  for(const side of [-1,1]){
    mesh(generic,0x9b9b91,side*4.01,1.565,-43,.18,.13,94);
    mesh(generic,0x696861,side*4.14,1.56,-43,.12,.12,94);
    const walk=new T.Mesh(new T.PlaneGeometry(3.05,94),concrete);
    walk.rotation.x=-Math.PI/2;walk.position.set(side*5.62,1.632,-43);walk.receiveShadow=true;generic.add(walk);
  }

  const paint=canvas(128,128),ink=paint.getContext('2d');
  ink.fillStyle='#fff';ink.fillRect(0,0,128,128);
  ink.globalCompositeOperation='destination-out';
  for(let index=0;index<520;index++){
    ink.globalAlpha=.2+rand()*.7;
    ink.fillRect(rand()*128,rand()*128,1+rand()*4,1+rand()*3);
  }
  const stencil=texture(T,paint);
  const stencilShape=new T.PlaneGeometry();
  const stripes=new Map();
  const stripe=(color,x,z,w,d)=>{
    if(!stripes.has(color))stripes.set(color,[]);
    stripes.get(color).push([x,z,w,d]);
  };
  for(let index=0;index<25;index++)if(index!==0)stripe(0xdfb75c,0,-index*3,.105,1.35);
  for(let index=0;index<11;index++)stripe(0xb5bab2,index*.62-3.1,-1,.29,1.65);
  for(const side of [-1,1])for(let index=0;index<8;index++){
    stripe(0xd0d0bd,side*1.65,-6.1-index*10.8,1.95,.08);
    stripe(0xd0d0bd,side*.68,-8.45-index*10.8,.08,4.7);
  }
  for(const [color,marks] of stripes){
    const marker=new T.InstancedMesh(stencilShape,new T.MeshStandardMaterial({
      color:new T.Color(color).convertSRGBToLinear(),map:stencil,alphaTest:.48,roughness:.74
    }),marks.length);
    const transform=new T.Object3D();
    transform.rotation.x=-Math.PI/2;
    marks.forEach(([x,z,w,d],index)=>{
      transform.position.set(x,1.509,z);transform.scale.set(w,d,1);transform.updateMatrix();
      marker.setMatrixAt(index,transform.matrix);
    });
    marker.receiveShadow=true;generic.add(marker);
  }

  const iron=canvas(96,48),grate=iron.getContext('2d');
  grate.fillStyle='#474b4d';grate.fillRect(0,0,96,48);
  grate.strokeStyle='#707478';grate.lineWidth=4;grate.strokeRect(2,2,92,44);
  for(let index=0;index<10;index++){
    grate.fillStyle='#191f23';grate.fillRect(7+index*8,7,4,34);
  }
  const grating=new T.MeshStandardMaterial({map:texture(T,iron),roughness:.48,metalness:.35});
  const drains=new T.InstancedMesh(stencilShape,grating,16),transform=new T.Object3D();
  transform.rotation.x=-Math.PI/2;transform.scale.set(.28,.52,1);
  for(let index=0;index<16;index++){
    transform.position.set(index%2?3.7:-3.7,1.509,-3-Math.floor(index/2)*10.8);
    transform.updateMatrix();drains.setMatrixAt(index,transform.matrix);
  }
  drains.receiveShadow=true;generic.add(drains);
  const sideMap=asphalt.clone();
  sideMap.wrapS=T.RepeatWrapping;sideMap.repeat.set(2.6,1.12);sideMap.needsUpdate=true;
  const crossAsphalt=deck.material.clone();
  crossAsphalt.map=crossAsphalt.bumpMap=sideMap;
  const tactileImage=canvas(64,64),dots=tactileImage.getContext('2d');
  dots.fillStyle='#aa8646';dots.fillRect(0,0,64,64);
  for(let row=0;row<7;row++)for(let col=0;col<6;col++){
    const x=5+10*col,y=5+9*row;
    dots.fillStyle='#7a622d';dots.beginPath();dots.arc(x+.8,y+.9,2.4,0,Math.PI*2);dots.fill();
    dots.fillStyle='#c5a661';dots.beginPath();dots.arc(x,y,2.1,0,Math.PI*2);dots.fill();
  }
  const tactileMap=texture(T,tactileImage);
  const kit={asphalt:deck.material,crossAsphalt,paving:concrete,
    curb:new T.MeshStandardMaterial({color:0x3c3c36,roughness:.84}),
    marking:new T.MeshStandardMaterial({color:0x969180,map:stencil,alphaTest:.48,roughness:.72}),
    tactile:new T.MeshStandardMaterial({map:tactileMap,bumpMap:tactileMap,bumpScale:.017,roughness:.78}),
    grate:grating};
  function update(wet,pilot){
    generic.visible=!pilot;
    deck.material.roughness=.86-.37*wet;
    deck.material.color.setScalar(1-.27*wet);
    crossAsphalt.roughness=deck.material.roughness;
    crossAsphalt.color.copy(deck.material.color);
    concrete.roughness=.83-.25*wet;
  }
  return {update,kit};
}

function hull(T,sections,ring,color,glass){
  const points=[],colors=[],vertices=[];
  const shape=sections.map(([z,width,base,height])=>ring.map(([x,y])=>[x*width,base+y*height,z]));
  const add=(point,tint,smooth)=>{
    points.push(...point);colors.push(tint.r,tint.g,tint.b);
    vertices.push(smooth?point:null);
  };
  const triangle=(first,second,third,tint,smooth=false)=>[first,second,third].forEach(point=>add(point,tint,smooth));
  const length=ring.length;
  for(let index=0;index<shape.length-1;index++){
    const rear=shape[index],front=shape[index+1];
    for(let edge=0;edge<length;edge++){
      const next=(edge+1)%length;
      const windshield=shape.length===4&&(index===0||index===2)&&edge>=4&&edge<=6;
      const tint=glass&&(windshield||[2,3,7,8].includes(edge))?glass:color.clone().multiplyScalar(edge===0?.48:edge===4?.97:.85+.04*(edge%4));
      triangle(rear[edge],rear[next],front[next],tint,!glass&&edge!==0);
      triangle(rear[edge],front[next],front[edge],tint,!glass&&edge!==0);
    }
  }
  const rear=shape[0],front=shape.at(-1);
  for(let edge=1;edge<length-1;edge++){
    triangle(rear[0],rear[edge+1],rear[edge],glass||color);
    triangle(front[0],front[edge],front[edge+1],glass||color);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const normals=geometry.attributes.normal,average=new Map();
  vertices.forEach((point,index)=>{
    if(!point)return;
    if(!average.has(point))average.set(point,new T.Vector3());
    const normal=average.get(point);
    normal.x+=normals.getX(index);normal.y+=normals.getY(index);normal.z+=normals.getZ(index);
  });
  for(const normal of average.values())normal.normalize();
  vertices.forEach((point,index)=>{
    const normal=average.get(point);
    if(normal)normals.setXYZ(index,normal.x,normal.y,normal.z);
  });
  return geometry;
}

function merge(T,pieces){
  const positions=[],normals=[],colors=[];
  for(const [source,x,y,z,w,h,d,tint,angle=0] of pieces){
    const geometry=source.index?source.toNonIndexed():source.clone();
    geometry.scale(w,h,d);geometry.rotateZ(angle);geometry.translate(x,y,z);
    positions.push(...geometry.attributes.position.array);
    normals.push(...geometry.attributes.normal.array);
    for(let index=0;index<geometry.attributes.position.count;index++)colors.push(tint.r,tint.g,tint.b);
    geometry.dispose();
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return geometry;
}

export function streetEnvironment(T){
  const image=canvas(256,128),brush=image.getContext('2d');
  const sky=brush.createLinearGradient(0,0,0,128);
  for(const [offset,color] of [[0,'#566b82'],[.28,'#8c9dac'],[.43,'#d7e0e5'],[.53,'#66717b'],[.59,'#41494e'],[1,'#232b2e']])
    sky.addColorStop(offset,color);
  brush.fillStyle=sky;brush.fillRect(0,0,256,128);
  const skyline=randomSequence(7281);
  for(let x=0;x<256;){
    const width=4+Math.floor(skyline()*12),height=3+skyline()*23;
    brush.fillStyle=['#4b5460','#5a636b','#687379','#465361'][Math.floor(skyline()*4)];
    brush.fillRect(x,65-height,width-1,height);
    x+=width;
  }
  const map=texture(T,image);
  map.mapping=T.EquirectangularReflectionMapping;
  return map;
}

export function barkMaterial(T){
  const image=canvas(128,256),brush=image.getContext('2d'),grain=randomSequence(6217);
  const pixels=brush.createImageData(image.width,image.height);
  for(let row=0;row<image.height;row++)for(let col=0;col<image.width;col++){
    const x=col/image.width*Math.PI*2,y=row/image.height;
    const grooves=Math.sin(x*19+Math.sin(y*17+x*3)*.7)+.45*Math.cos(x*39+y*6);
    const shade=73+17*grooves+8*Math.sin(x*3-y*5)+(grain()-.5)*24;
    const index=(row*image.width+col)*4;
    pixels.data[index]=shade*1.13;
    pixels.data[index+1]=shade*.93;
    pixels.data[index+2]=shade*.72;
    pixels.data[index+3]=255;
  }
  brush.putImageData(pixels,0,0);
  const bark=texture(T,image);
  bark.wrapT=bark.wrapS=T.RepeatWrapping;
  return new T.MeshStandardMaterial({map:bark,bumpMap:bark,bumpScale:.032,roughness:.92});
}

export function parkedVehicles(T,environment){
  const tint=hex=>new T.Color(hex).convertSRGBToLinear();
  const cube=new T.BoxGeometry(),wheel=new T.CylinderGeometry(1,1,1,18),rim=new T.CylinderGeometry(1,1,1,10);
  const paint=new T.MeshPhysicalMaterial({
    vertexColors:true,roughness:.37,metalness:.24,clearcoat:.68,clearcoatRoughness:.25,
    envMap:environment,envMapIntensity:.56
  });
  const trim=new T.MeshStandardMaterial({vertexColors:true,roughness:.52,metalness:.12});
  const lamp=new T.MeshStandardMaterial({vertexColors:true,roughness:.28,emissive:0xf7d7b0,emissiveIntensity:.13});
  const ring=[[-.78,0],[.78,0],[.96,.24],[1,.67],[.81,.94],[.63,1],[-.63,1],[-.81,.94],[-1,.67],[-.96,.24]];
  const cabinRing=[[-1,0],[1,0],[1,.1],[.82,.91],[.71,1],[.5,1],[-.5,1],[-.71,1],[-.82,.91],[-1,.1]];
  const models=[
    [0x7e392d,1,.98,.72,.5],[0x364b60,1.04,1.02,.79,.66],[0xc4c2b8,.95,.92,.69,.47],
    [0x5e6569,1.02,1.05,.77,.6],[0x565052,.99,1.01,.71,.53],[0xc7be9d,.96,.94,.71,.55]
  ].map(([hex,width,length,belt,roof],index)=>{
    const shell=tint(hex),glass=tint(0x2c4658),rubber=tint(0x171b1e),chrome=tint(0x919c9f),dark=tint(0x1d272f);
    const profile=[
      [-2.02,.78,.36,.26],[-1.87,.94,.27,belt-.2],[-1.63,1,.27,belt-.16],
      [-1.52,1,.51,belt-.39],[-1.29,1,.67,belt-.53],[-1.04,1,.51,belt-.37],
      [-.94,1,.27,belt-.12],[.94,1,.27,belt-.13],
      [1.04,1,.51,belt-.37],[1.29,1,.67,belt-.54],[1.53,.98,.51,belt-.43],[1.63,.98,.28,belt-.21],
      [1.84,.91,.32,belt-.26],[1.97,.72,.38,.19]
    ].map(([z,w,y,h])=>[z*length,w*.87*width,y,h]);
    const back=index%2?-1.68:-1.31;
    const top=[
      [back, .74, belt-.02,.06],[back+.4,.69,belt-.03,roof],
      [.34,.62,belt-.025,roof*.94],[.98,.72,belt-.045,.06]
    ].map(([z,w,y,h])=>[z*length,w*width,y,h]);
    const pieces=[],lights=[];
    const box=(output,x,y,z,w,h,d,color,angle)=>output.push([cube,x,y,z,w,h,d,color,angle]);
    for(const side of [-1,1]){
      for(const axle of [-1,1]){
        const z=axle*1.29*length,x=side*.755*width;
        pieces.push([wheel,x,.324,z,.32,.23,.32,rubber,Math.PI/2]);
        pieces.push([rim,x+side*.121,.324,z,.206,.025,.206,chrome,Math.PI/2]);
        pieces.push([rim,x+side*.137,.324,z,.105,.021,.105,dark,Math.PI/2]);
      }
      box(pieces,side*.9*width,belt+.21,.65*length,.22,.115,.17,shell);
      box(pieces,side*.94*width,belt+.15,.61*length,.12,.07,.025,chrome);
      const pillar=side*.67*width;
      box(pieces,pillar,belt+roof*.48,-.33*length,.052,roof*.96,.07,dark,-side*.16);
      for(const z of [-.65,.22])box(pieces,side*.868*width,belt-.045,z*length,.018,.035,.13,chrome);
      box(pieces,side*.855*width,.31,0,.045,.075,1.79*length,dark);
      box(lights,side*.52*width,.55,1.968*length,.275,.073,.044,tint(0xffedd6),side*.125);
      box(lights,side*.59*width,.575,-1.95*length,.35,.105,.044,tint(0xd73f2c),-side*.08);
    }
    box(pieces,0,.49,1.971*length,.62,.183,.035,dark);
    for(let row=0;row<3;row++)box(pieces,0,.44+row*.052,1.995*length,.53,.013,.014,chrome);
    for(const end of [-1,1]){
      const z=end*(end<0?2.037:2.0)*length;
      box(pieces,0,.43,z,.275,.118,.022,tint(index%3===0?0x436285:0xdbddd3));
      for(let col=-3;col<=3;col++)box(pieces,col*.031,.444,z+end*.014,.011,.047,.008,tint(index%3===0?0xd5dce1:0x374348));
    }
    const matte=merge(T,pieces),lighting=merge(T,lights);
    return [hull(T,profile,ring,shell),hull(T,top,cabinRing,shell,glass),matte,lighting];
  });
  cube.dispose();wheel.dispose();rim.dispose();
  function vehicle(variant){
    const group=new T.Group();
    models[variant%models.length].forEach((geometry,index)=>{
      const part=new T.Mesh(geometry,index<2?paint:index===2?trim:lamp);
      part.receiveShadow=true;part.castShadow=index!==3;
      group.add(part);
    });
    return group;
  }
  vehicle.setWet=(wet,day,cloud)=>{
    paint.roughness=.37-.09*wet;
    paint.clearcoat=.55+.36*wet;
    paint.clearcoatRoughness=.24-.11*wet;
    paint.envMapIntensity=(.16+.44*day)*(1-.3*cloud);
  };
  return vehicle;
}

export function shopfronts(T){
  const shape=new T.PlaneGeometry(),variants=[
    ['社区便利店','CONVENIENCE','#3a5350','#cfc4a7'],
    ['沿街咖啡','ROAST & COFFEE','#634a3a','#e1d4b7'],
    ['生活超市','DAILY MARKET','#77503d','#dcd0b5'],
    ['湾岸商店','BAY MARKET','#514e43','#d6cfac'],
    ['街角药局','PHARMACY','#3d555f','#d6dcc8'],
    ['商店街','CORNER STORE','#665045','#e1cfbf']
  ];
  const materials=variants.map(([title,subtitle,sign,wall],style)=>{
    const image=canvas(512,256),brush=image.getContext('2d'),rand=randomSequence(320+style);
    brush.fillStyle=wall;brush.fillRect(0,0,512,256);
    brush.fillStyle='#343940';brush.fillRect(10,10,492,229);
    brush.fillStyle=sign;brush.fillRect(14,13,484,66);
    brush.fillStyle='#e3ded1';brush.font='bold 32px sans-serif';brush.textAlign='center';
    brush.fillText(title,256,47);
    brush.font='14px sans-serif';brush.fillText(subtitle,256,68);
    for(let bay=0;bay<5;bay++){
      const x=17+bay*97;
      const window=brush.createLinearGradient(x,81,x+74,235);
      window.addColorStop(0,'#647887');window.addColorStop(.58,'#28343c');window.addColorStop(1,'#151d24');
      brush.fillStyle=window;brush.fillRect(x,86,92,151);
      for(let shelf=0;shelf<3;shelf++){
        const y=148+shelf*23;
        brush.fillStyle='#737062';brush.fillRect(x+8,y,74,3);
        for(let item=0;item<8;item++){
          brush.fillStyle=['#776b52','#90775d','#4d6465','#aea38c'][Math.floor(rand()*4)];
          const height=4+rand()*8;
          brush.fillRect(x+8+item*9,y-height,4+rand()*4,height);
        }
      }
      if((bay+style)%4===0){
        brush.fillStyle='#828378';brush.fillRect(x,86,92,151);
        for(let slat=91;slat<233;slat+=6){
          brush.fillStyle='#61635d';brush.fillRect(x,slat,92,2);
        }
      }else{
        brush.fillStyle='#dce9f027';
        brush.beginPath();brush.moveTo(x+3,89);brush.lineTo(x+86,89);brush.lineTo(x+3,170);brush.fill();
      }
      brush.fillStyle='#444948';brush.fillRect(x+86,86,4,151);
    }
    brush.fillStyle='#4b4c47';brush.fillRect(10,237,492,12);
    return new T.MeshStandardMaterial({map:texture(T,image),roughness:.54,metalness:.08,polygonOffset:true,polygonOffsetFactor:-1});
  });
  return (parent,style,floors,side,front)=>{
    const shop=new T.Mesh(shape,materials[style%materials.length]);
    shop.position.set(front?0:side*.503,-.5+.49/floors,front?.503:0);
    shop.scale.set(.91,.95/floors,1);shop.rotation.y=front?0:side*Math.PI/2;
    shop.receiveShadow=true;parent.add(shop);
  };
}
