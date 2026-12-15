import {model} from './world.js?v=e87dc013d9c6';

export function sky(T,scene,models){
 const island=model(T,models.island),boat=model(T,models.boat);
 island.position.set(-30,0,124);boat.position.set(0,0,85);
 const bolt=new T.Line(new T.BufferGeometry().setFromPoints(Array.from({length:26},(_,i)=>new T.Vector3(15+Math.random()*3,50-i*2,60+i*.4))),new T.LineBasicMaterial({color:0xffffff,fog:false}));
 const flash=new T.HemisphereLight(0xeafaff,0xcbe3ff,0);
 const u={clock:{value:0},radius:{value:0},lightning:{value:0},power:{value:0}};
 const clouds=new T.Mesh(new T.BoxGeometry(520,78,520),new T.ShaderMaterial({
 uniforms:u,transparent:true,depthWrite:false,side:T.BackSide,
 vertexShader:`varying vec3 world;
 void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
 fragmentShader:`varying vec3 world;uniform float clock,radius,lightning,power;
 void main(){
 vec3 dir=normalize(world-cameraPosition);
 vec4 sum=vec4(0.);
 for(int i=0;i<24;i++){
   vec3 p=cameraPosition+dir*(float(i)*2.+.5);
   float r=length(p.xz);
   float n=sin(.22*p.x+clock+cos(.16*p.z))+sin(.38*p.y+.25*p.z)+cos(dot(p,vec3(.55,.25,-.17))+clock);
   float density=smoothstep(radius*.65,radius*1.3,r)*smoothstep(5.,18.,p.y+3.*n)*(1.-smoothstep(34.,57.,p.y+3.*n));
   float a=density*.14*power;
   sum+=(1.-sum.a)*vec4(vec3(.32,.39,.47)+p.y*.008+lightning,a)*vec4(a,a,a,1.);
 }
 gl_FragColor=vec4(sum.rgb/max(sum.a,.001),sum.a);
 }`
 }));
 clouds.position.y=30;clouds.renderOrder=3;scene.add(clouds,island,boat,bolt,flash);
 const raft=new T.Mesh(new T.TorusGeometry(1,.29,8,24),new T.MeshBasicMaterial({color:0xff7621}));
 raft.rotation.x=1.57;raft.position.set(3,.9,85);scene.add(raft);
 return (m,t)=>{
   raft.visible=m.mode==='rescue'&&!!m.sample;
   boat.rotation.z=.12*Math.sin(t*2);
   u.clock.value=t*.6;u.radius.value=m.eye?m.radius/m.storm.size:3;
   u.power.value=Math.min(1,m.storm.wind/45);
   bolt.visible=t>0&&m.rain>6&&t%9>8.6;
   m.flash=bolt.visible?Math.floor(t/9)+1:0;
   flash.intensity=bolt.visible?2:0;u.lightning.value=flash.intensity*.25;
 };
}
export function cockpit(m,t){
 const c=document.getElementById('glass');c.hidden=!m.cockpit;if(c.hidden)return;
 const w=c.clientWidth,h=c.clientHeight;
 if(c.width!==w||c.height!==h){c.width=w;c.height=h;}
 const g=c.getContext('2d');
 g.clearRect(0,0,w,h);g.strokeStyle='#cefaff77';g.lineWidth=2;
 for(let i=0;i<m.rain*6;i++){
   const x=i*91.7%w,y=(i*89+t*62)%h;
   g.beginPath();g.arc(x,y,1+i%4,0,4);g.stroke();
 }
 g.strokeStyle='#16232b';g.lineWidth=18;
 for(const x of [0,w]){
   g.beginPath();g.moveTo(x,h);g.lineTo(.2*w+.6*x,0);g.stroke();
 }
 g.fillStyle='#07171f';g.fillRect(0,h*.76,w,h*.24);
 if(m.rain>1){
   g.save();g.translate(w*.5,h*.76);g.rotate(Math.sin(t*4));g.fillRect(-3,-h*.45,6,h*.45);g.restore();
 }
 g.fillStyle='#7fffd2';g.textAlign='center';g.font='bold 15px monospace';
 g.fillText('HDG '+Math.round((360-m.yaw*180/Math.PI%360)%360)+'°   ALT '+Math.round(m.alt*300)+' m',w/2,h*.74);
}
