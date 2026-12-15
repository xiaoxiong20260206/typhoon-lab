import {model} from './world.js?v=88c985405392';
import {sky,cockpit} from './sky.js?v=88c985405392';
// Reuse the globe's WebGL context, not its exaggerated globe-scale clouds.
export function flightView(T,models){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.05,900);
  scene.background=new T.Color();scene.fog=new T.FogExp2(0x7893a0,.01);
  scene.add(new T.HemisphereLight(0xfff6e3,0x47748b,1.3));
  const sun=new T.DirectionalLight(0xffe8be,1.6);
  sun.position.set(-8,14,-5);scene.add(sun);
  const plane=new T.Group();scene.add(plane);
  function part(color,x,y,z,w,h,d,round=false){
    const mesh=new T.Mesh(round?new T.SphereGeometry(.5,16,12):new T.BoxGeometry(),new T.MeshStandardMaterial({color}));
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);plane.add(mesh);return mesh;
  }
  const white=0xe8ece4,red=0xf84b16;
  part(white,0,0,0,.67,.71,4.6,true);
  part(0x153145,0,.23,-.85,.56,.45,1.45,true);
  part(red,0,.55,1.65,.11,1,.6).rotation.x=.32;
  part(white,0,.22,1.7,2.1,.09,.48);
  for(const i of [-1,1]){
    part(white,i*1.49,0,0,3,.13,.87).rotation.y=-i*.18;
    part(red,i*2.95,0,.26,.38,.14,.86).rotation.y=-i*.18;
    part(red,i*1.12,-.16,-.25,.45,.46,1.52,true);
    part(0x152f40,i*1.12,-.17,.34,.3,.31,.32,true);
  }
  if(models.plane){plane.clear();plane.add(model(T,models.plane));}
  const atmosphere=sky(T,scene,models);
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
  const gate=new T.Mesh(new T.TorusGeometry(5,.14,8,64),new T.MeshBasicMaterial({color:0xffc451,fog:false,depthTest:false,transparent:true}));
  gate.renderOrder=5;scene.add(gate);
  return (renderer,m,reduced)=>{
    const scale=1/m.storm.size,x=m.x*scale,z=m.z*scale,t=reduced?0:m.time;
    const stress=Math.min(1,m.wind/55+m.rain/90);
    scene.background.setHex(m.zone==='风眼'?0x84cfee:0xb7d9e6).lerp(new T.Color(0x354559),stress);
    scene.fog.color.copy(scene.background);scene.fog.density=.003+stress*.008;
    wall.scale.setScalar(m.radius*scale);wall.rotation.y=t*.025;
    wall.children.forEach((p,i)=>p.visible=m.eye||i%4===0);
    water.origin.value.set(x,-z);water.clock.value=t;water.storm.value=stress;
    plane.rotation.y=m.yaw;gate.rotation.y=m.yaw;
    rain.rotation.y=m.yaw;rain.rotation.z=-m.drift;
    const fog=m.zone==='眼墙'?1:.17;
    scene.fog.density+=stress*fog*.05;
    wall.children.forEach(p=>p.material.opacity=.68);
    plane.position.set(x,m.alt+Math.sin(t*11)*stress*.17,z);
    plane.rotation.z=-m.bank*.29+Math.sin(t*8)*stress*.09;
    gate.position.set(0,7,m.sample?180:m.targetZ*scale);gate.visible=!m.free&&!m.done;
    rain.position.set(x,m.alt-7-(t*16%5),z);rain.material.opacity=reduced?0:Math.min(.65,m.rain*.024);
    camera.aspect=renderer.domElement.width/renderer.domElement.height;camera.updateProjectionMatrix();
    const d=10/Math.min(1,camera.aspect*1.32);
    const heading=m.free?m.yaw:0;
    camera.position.set(x+Math.sin(heading)*d,m.alt+d*.29,z+Math.cos(heading)*d);camera.lookAt(x,m.alt+d*.09,z);
    plane.visible=!m.cockpit;
    if(m.cockpit){
      camera.position.set(x,m.alt,z);
      camera.lookAt(x-Math.sin(m.yaw),m.alt-.13,z-Math.cos(m.yaw));
      camera.rotateZ(-m.bank*.17);
    }
    atmosphere(m,t);cockpit(m,t);
    renderer.render(scene,camera);
  };
}
