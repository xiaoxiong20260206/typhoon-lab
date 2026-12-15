// Reuse the globe's WebGL context, not its exaggerated globe-scale clouds.
export function flightView(T){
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
  const waves={clock:{value:0},force:{value:0},haze:{value:new T.Color()}};
  const sea=new T.Mesh(new T.PlaneGeometry(1200,1200,300,300),new T.ShaderMaterial({
    uniforms:waves,
    vertexShader:`
      uniform float clock,force;
      varying vec3 world;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        world.y+=(.18+force*.6)*(sin(world.x*.38+world.z*.24-clock*2.)+.48*sin(world.z*.66+clock*3.));
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      uniform float clock,force;
      uniform vec3 haze;
      varying vec3 world;
      void main(){
        vec2 p=world.xz;
        float a=cos(dot(p,vec2(.38,.24))-clock*2.);
        float b=cos(p.y*.66+clock*3.);
        float ripple=sin(p.y*4.+3.*a+sin(p.x*2.)+clock*6.)*.12;
        vec3 n=normalize(vec3(-.38*a+ripple,1.,-.24*a-.32*b+ripple));
        vec3 v=normalize(cameraPosition-world);
        float shine=pow(max(dot(reflect(-v,n),normalize(vec3(-.45,.6,-1.))),0.),46.);
        float foam=smoothstep(.65,1.2,world.y+ripple*2.)*force;
        vec3 c=mix(vec3(.016,.115,.17),haze*.77,pow(1.-max(0.,dot(n,v)),3.));
        c+=vec3(.6,.82,.88)*(shine+foam*.72);
        gl_FragColor=vec4(mix(c,haze,smoothstep(30.,230.-force*130.,length(cameraPosition-world))),1.);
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
  for(let i=0;i<160;i++){
    const a=i*2.4,h=Math.random(),r=1+h*.44+Math.random()*.25;
    const puff=new T.Sprite(new T.SpriteMaterial({fog:true,map:texture,depthWrite:false,color:new T.Color().setScalar(.18+h*.71)}));
    puff.position.set(Math.cos(a)*r,h*1.8,Math.sin(a)*r);puff.scale.setScalar(1.05);wall.add(puff);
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
    scene.fog.color.copy(scene.background);scene.fog.density=.002+stress*.006;
    wall.scale.setScalar(m.radius*scale);wall.rotation.y=t*.025;
    wall.children.forEach((p,i)=>p.visible=m.eye||i%4===0);
    waves.clock.value=t;waves.force.value=stress;waves.haze.value.copy(scene.background);
    const sin=Math.sin(m.heading),cos=Math.cos(m.heading);
    plane.rotation.order='YXZ';plane.rotation.y=m.heading;
    plane.rotation.x=Math.sin(t*5)*stress*.035;
    plane.position.set(x,7+Math.sin(t*11)*stress*.17,z);
    plane.rotation.z=-m.bank*.29+Math.sin(t*8)*stress*.09;
    gate.position.set(0,7,m.sample?180:0);gate.visible=!m.done;
    rain.position.set(x,-(t*16%5),z);rain.rotation.y=m.heading;rain.material.opacity=reduced?0:Math.min(.65,m.rain*.024);
    camera.aspect=renderer.domElement.width/renderer.domElement.height;camera.updateProjectionMatrix();
    const d=10/Math.min(1,camera.aspect*1.32);
    camera.position.set(x,7+d*.29,z+d*cos);camera.position.x+=d*sin;camera.lookAt(x,7+d*.09,z);
    renderer.render(scene,camera);
  };
}
