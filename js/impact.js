import {clamp} from './rules.js?v=56dd5a71ce70';
import {model} from './world.js?v=56dd5a71ce70';
export function buildScene(T,models){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.05,900);
  scene.background=new T.Color();scene.fog=new T.FogExp2(0x7893a0,.01);
  scene.add(new T.HemisphereLight(0xfff6e3,0x47748b,1.3));
  const sun=new T.DirectionalLight(0xffe8be,1.6);
  sun.position.set(-8,14,-5);scene.add(sun);
  const water={origin:{value:new T.Vector2()},clock:{value:0},storm:{value:0}};
  const sea=new T.Mesh(new T.PlaneGeometry(1300,1300,256,256),new T.ShaderMaterial({
    uniforms:water,
    vertexShader:`uniform vec2 origin;uniform float clock,storm;
    varying vec3 p;
    void main(){
      vec2 q=position.xy/650.;
      p=vec3(origin+q*(26.+624.*q*q),0.);
      p.z=(.24+.65*storm)*(sin(p.x*.29+clock*1.8)+.6*sin(p.y*.45+p.x*.11-clock*2.3));
      float crest=sin(dot(p.xy,vec2(.71,.57))+clock*2.7);
      p.z+=storm*(.22*crest+.14*sin(dot(p.xy,vec2(-.94,1.2))+clock*3.2)+.18*p.z*p.z);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`uniform float clock,storm;
    varying vec3 p;
    float wave(vec2 q){
      float h=0.;
      for(int i=0;i<5;i++){
        q=mat2(1.55,-1.14,1.14,1.55)*q;
        h+=sin(q.x+clock*(1.+float(i)*.46)+sin(q.y))*.19;
      }
      return h;
    }
    void main(){
      float d=distance(cameraPosition,vec3(p.x,p.z,-p.y));
      vec2 q=p.xy*.19;
      q+=.56*sin(q.yx*1.36+clock*.23)+.25*sin(q*2.1);
      float a=wave(q),b=wave(q+vec2(.14,.07));
      vec3 V=normalize(cameraPosition-vec3(p.x,p.z,-p.y));
      float slope=wave(q+vec2(-.06,.14))-a;
      vec3 N=normalize(vec3(.22*cos(p.x*.29+clock*1.8),1.,.24*cos(p.y*.45+p.x*.11-clock*2.3))*vec3(-storm,1.,storm)+vec3(a-b,0.,slope)*(.16+.36*storm));
      float fres=pow(1.-max(0.,dot(N,V)),4.);
      vec3 sky=mix(vec3(.66,.8,.88),vec3(.25,.33,.39),storm);
      vec3 c=mix(vec3(.015,.095,.14),vec3(.05,.31,.32),clamp(.36+.24*p.z+a*.22,0.,1.));
      c=mix(c,sky,.12+.63*fres);
      c+=vec3(.9,.9,.83)*pow(max(0.,dot(reflect(-V,N),normalize(vec3(-.3,.46,-.8)))),64.)*(1.-storm*.6);
      c=mix(c,vec3(.72,.82,.86),smoothstep(.45,.85,a*.6+.48*p.z)*storm);
      gl_FragColor=vec4(mix(c,sky,smoothstep(15.,125.,d)),1.);
    }`
  }));
  sea.rotation.x=-Math.PI/2;scene.add(sea);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  for(let i=0;i<120;i++){
    const a=Math.random()*6.28,r=Math.random()*41,x=64+r*Math.cos(a),y=64+r*Math.sin(a);
    const g=ctx.createRadialGradient(x,y,0,x,y,22);
    g.addColorStop(0,'rgba(255,255,255,.35)');g.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=g;ctx.fillRect(x-22,y-22,44,44);
  }
  const texture=new T.CanvasTexture(canvas),wall=new T.Group();scene.add(wall);
  for(let i=0;i<220;i++){
    const a=i*2.4,h=Math.random(),r=i<160?1+h*.44+Math.random()*.25:2.3+(i%20)*.19;
    const puff=new T.Sprite(new T.SpriteMaterial({fog:false,map:texture,depthWrite:false,color:new T.Color().setScalar(.18+h*.71)}));
    puff.position.set(Math.cos(a)*r,i<160?h*1.8:1.3+h,Math.sin(a)*r);puff.scale.setScalar(i<160?1.05:2.4);wall.add(puff);
  }
  const drops=[];
  for(let i=0;i<650;i++){
    const x=Math.random()*32-16,y=Math.random()*20,z=-Math.random()*24+6;
    drops.push(x,y,z,x+.15,y-.64,z);
  }
  const rain=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xe5fbff,transparent:true}));
  rain.geometry.setAttribute('position',new T.Float32BufferAttribute(drops,3));scene.add(rain);

  const city=new T.Group();scene.add(city);
  const cube=new T.BoxGeometry(),leaf=new T.IcosahedronGeometry(1,1);
  const materials=new Map();
  function mesh(parent,color,x,y,z,w,h,d,shape=cube){
    if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.68}));
    const obj=new T.Mesh(shape,materials.get(color));
    obj.position.set(x,y,z);obj.scale.set(w,h,d);parent.add(obj);return obj;
  }
  let seed=497;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const roofs=[],trees=[],scraps=[];
  mesh(city,0x49545c,0,-1,-76,230,5,158);
  const inland=mesh(city,0x586b57,0,-1,83,230,5,160);
  for(let j=0;j<6;j++)for(let i=-6;i<=6;i++){
    if(!i)continue;
    const x=i*10,z=-5-11*j,h=3+rand()*(5+j*5);
    const base=mesh(city,[0xb7bcc0,0x9a8b7d,0x697984][i*i%3],x,1.5+h/2,z,7,h,7);
    for(let k=2;k<h;k+=3)mesh(base,rand()<.65?0x244357:0xffc678,0,k/h-.5,.51,.8,.86/h,.015);
    const roof=mesh(city,rand()<.5?0xd05f38:0x384b56,x,h+1.6,z,7.6,.35,7.6);
    roofs.push({roof,base,x,h,z,limit:23+rand()*33});
  }

  for(let i=0;i<62;i++){
    const pivot=new T.Group();city.add(pivot);
    const x=i<32?(i%2?5:-5):i*4-182,z=i<32?-Math.floor(i/2)*4:1;
    pivot.position.set(x,1.5,z);
    mesh(pivot,0x634233,0,2,0,.32,4,.32);
    mesh(pivot,rand()<.5?0x275645:0x53784c,0,4,0,1.4,1.9,1.3,leaf);
    trees.push({pivot,x,z,limit:16+rand()*25});
  }
  for(let j=0;j<25;j++)mesh(city,0xf6cc84,0,1.52,-j*3,.15,.03,1.6);
  for(let i=0;i<115;i++){
    scraps.push(mesh(scene,i%2?0xb97754:0x94a29f,0,0,0,.4+rand(),.08,.4));
  }
  const flood=new T.Mesh(new T.PlaneGeometry(210,148),new T.MeshPhongMaterial({color:0x477e8d,transparent:true,opacity:.73,shininess:90}));
  city.add(flood);flood.rotation.x=-Math.PI/2;flood.position.z=-71;
  const boat=model(T,models.boat);scene.add(boat);
  return (renderer,m,v,reduced)=>{
    const t=reduced?0:m.hour*3,stress=clamp(v.wind/46,0,1);
    const land=m.city,seaOnly=!land;
    city.visible=land;inland.visible=!m.coast;
    sea.visible=boat.visible=seaOnly||m.coast;
    water.clock.value=t;water.storm.value=stress;
    sea.position.y=stress*1.3-.3;
    flood.position.y=1.1+v.total*.004+stress*.48;
    boat.position.set(9,sea.position.y+Math.sin(t)*stress,17);
    boat.rotation.z=Math.sin(t*2)*stress*.6;

    if(m.damageSeries!==m.data){
      m.damageSeries=m.data;
      for(const item of [...trees,...roofs]){
        const i=m.data.findIndex(v=>v.peak>=item.limit);
        item.start=i<=0?(i<0?Infinity:0):i-1+(item.limit-m.data[i-1].peak)/(m.data[i].peak-m.data[i-1].peak);
      }
    }
    let fallen=0,broken=0;
    for(const {pivot,x,z,start} of trees){
      const k=clamp((m.hour-start)/1.2,0,1);
      if(k>0)fallen++;
      pivot.rotation.z=-1.53*k-(1-k)*stress*(.32+.13*Math.sin(5*t+z));
      pivot.position.set(x+k*3,1.5+Math.sin(k*Math.PI)*3,z);
    }
    for(const {roof,base,x,h,z,limit,start} of roofs){
      const k=clamp((m.hour-start)/1.8,0,1);
      if(k>0)broken++;
      roof.rotation.set(k*6.28,k*2,k*3.14);
      roof.position.set(x+18*k,1.7+h*(1-k)+15*Math.sin(k*Math.PI),z+8*k);
      const collapse=clamp((v.peak-limit-13)/13,0,1);
      base.scale.y=h*(1-collapse*.7);
      base.position.y=1.5+base.scale.y*.5;
      base.rotation.z=-collapse*.26;
    }
    scraps.forEach((obj,i)=>{
      obj.visible=land&&v.wind>17+i*.23;
      const f=(i*.618+t*.34)%1;
      obj.position.set(f*95-50,2+(i%16)*Math.sin(f*Math.PI),i%39-27);
      obj.rotation.set(t*4+i,i+t,t*2);
    });
    scene.background.setHex(0xc1dfed).lerp(new T.Color(0x455569),stress);
    scene.fog.color.copy(scene.background);scene.fog.density=.0018+.0036*stress;
    wall.scale.setScalar(210);wall.position.y=65;wall.rotation.y=t*.023;
    wall.children.forEach(p=>p.material.opacity=.12+stress*.19);

    const views=[[32,24,42],[0,4,1],[-18,6,26],[0,22,45]];
    const [x,y,z]=views[m.cam],angle=m.angle+(m.cam===3?v.dir:0);
    const targetZ=land?-12:14;
    const dz=seaOnly?Math.max(12,z):z-targetZ;
    camera.aspect=renderer.domElement.width/renderer.domElement.height;camera.updateProjectionMatrix();
    camera.position.set((x*Math.cos(angle)+dz*Math.sin(angle))*m.zoom,y, targetZ+(dz*Math.cos(angle)-x*Math.sin(angle))*m.zoom);
    camera.lookAt(0,land?5:1,targetZ);
    rain.position.copy(camera.position);rain.rotation.order='YXZ';rain.rotation.y=angle;rain.rotation.z=-stress*.62;
    rain.position.y-=5+t*9%4;
    rain.material.opacity=reduced?0:Math.min(.44,v.rain*.018);
    renderer.render(scene,camera);
    return {trees:land?fallen:0,roofs:land?broken:0};
  };
}
