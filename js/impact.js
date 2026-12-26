import {clamp} from './rules.js?v=b6f27a4de584';
import {model} from './world.js?v=b6f27a4de584';
import {barkMaterial,parkedVehicles,shopfronts,streetEnvironment,streetSurface} from './streets.js?v=b6f27a4de584';
import {cityDetail} from './city-detail.js?v=b6f27a4de584';
import {createCityCollapse} from './city-collapse.js?v=b6f27a4de584';
import {streetFailure} from './collapse.js?v=b6f27a4de584';
import {batchBuildingDetails} from './street-batches.js?v=b6f27a4de584';
import {PILOT_REGION,JUNCTION_Z,ROAD_LEVEL,gradeGLSL,junctionStreet,roadGrade} from './junction.js?v=b6f27a4de584';
// Match the displaced sea vertex in world coordinates (+Z points south).
export function waveHeight(x,z,t,s,dir,cross=0,heading=0){
  const ax=Math.cos(dir),ay=-Math.sin(dir);
  let u=x,v=-z,phase;
  for(let i=0;i<4;i++){
    phase=(ax*u+ay*v)*.16-t*1.32+.35*Math.sin(.3*v);
    const offset=.72*s*Math.cos(phase);
    u=x+ax*offset;v=-z+ay*offset;
  }
  const h=(.24+.65*s)*(Math.sin(u*.29+t*1.8)+.6*Math.sin(v*.45+u*.11-t*2.3));
  return h+s*(.22*Math.sin(u*.71+v*.57+t*2.7)+.14*Math.sin(-u*.94+v*1.2+t*3.2)
    +.18*h*h+.96*Math.sin(phase)+.18*Math.sin(2*phase))
    +cross*Math.sin(.33*(u*Math.cos(heading)-v*Math.sin(heading))-t*1.77);
}
export function districtPower(load,pond,bend,zone){
  const limit=26+(zone*11)%24;
  return 1-clamp((load+Math.min(7,pond/26)+bend*18-limit)/4,0,1);
}

export function buildScene(T,models){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.05,900);
  scene.background=new T.Color();scene.fog=new T.FogExp2(0x7893a0,.01);
  const ambient=new T.HemisphereLight(0xc8e1ff,0x42556a,.94);
  scene.add(ambient);
  const sun=new T.DirectionalLight(0xffe8be,1.6);
  sun.position.set(-45,70,18);sun.target.position.z=-24;scene.add(sun,sun.target);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-60,right:60,top:60,bottom:-60,far:200});
  sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.06;
  const water={gust:{value:0},flash:{value:0},day:{value:1},axis:{value:new T.Vector2()},shoreline:{value:0},origin:{value:new T.Vector2()},clock:{value:0},storm:{value:0}};
  const reflection=new T.WebGLRenderTarget(384,256);
  const mirror=camera.clone(),direction=new T.Vector3();
  let mirrorTime=-1,mirrorData,mirrorCam,mirrorStreet;
  const clip=[new T.Plane(new T.Vector3(0,1,0),0)];
  Object.assign(water,{reflectionMap:{value:reflection.texture},mirrorVP:{value:new T.Matrix4()},reflected:{value:0}});
  water.interference={value:new T.Vector3()};
  const sea=new T.Mesh(new T.PlaneGeometry(1300,1300,256,256),new T.ShaderMaterial({
    uniforms:water,
    vertexShader:`uniform vec2 origin,axis;uniform float clock,storm;uniform vec3 interference;
    varying vec3 p;
    void main(){
      vec2 q=position.xy/650.;
      p=vec3(origin+q*(26.+624.*q*q),0.);
      p.z=(.24+.65*storm)*(sin(p.x*.29+clock*1.8)+.6*sin(p.y*.45+p.x*.11-clock*2.3));
      float crest=sin(dot(p.xy,vec2(.71,.57))+clock*2.7);
      p.z+=storm*(.22*crest+.14*sin(dot(p.xy,vec2(-.94,1.2))+clock*3.2)+.18*p.z*p.z);
      float swell=dot(axis,p.xy)*.16-clock*1.32+.35*sin(.3*p.y);
      p.z+=storm*(.96*sin(swell)+.18*sin(2.*swell));
      p.z+=interference.z*sin(.33*dot(p.xy,interference.xy)-clock*1.77);
      p.xy-=axis*.72*storm*cos(swell);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`uniform float clock,storm,shoreline,day,gust,flash,bridge;
    uniform vec2 axis;
    uniform sampler2D reflectionMap;
    uniform mat4 mirrorVP;
    uniform float reflected;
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
      if(shoreline>.5 && p.y>-3.0 && abs(p.x)<115. && p.y<155.)discard;
      float d=distance(cameraPosition,vec3(p.x,p.z,-p.y));
      vec2 q=p.xy*.19;
      q+=.56*sin(q.yx*1.36+clock*.23)+.25*sin(q*2.1);
      float a=wave(q),b=wave(q+vec2(.14,.07));
      vec3 V=normalize(cameraPosition-vec3(p.x,p.z,-p.y));
      float slope=wave(q+vec2(-.06,.14))-a;
      vec3 surface=vec3(p.x,p.z,-p.y);
      vec3 geom=normalize(cross(dFdx(surface),dFdy(surface)));
      vec3 N=normalize(geom+vec3(a-b,0.,slope)*(.21+.43*storm));
      float fres=pow(1.-max(0.,dot(N,V)),4.);
      vec3 sky=mix(vec3(.66,.8,.88),vec3(.25,.33,.39),storm);
      vec3 c=mix(vec3(.015,.095,.14),vec3(.05,.31,.32),clamp(.36+.24*p.z+a*.22,0.,1.));
      c=mix(c,sky,.09+.42*fres);
      c+=vec3(.9,.9,.83)*pow(max(0.,dot(reflect(-V,N),normalize(vec3(-.3,.46,-.8)))),64.)*(1.-storm*.6);
      float spray=wave(q*2.6+vec2(clock*.4,.0));
      float surf=shoreline*(1.-smoothstep(0.,6.,abs(p.y+3.+a+sin(clock))));
      float foam=smoothstep(.39,.87,.36*p.z+.38*a+spray*.45+surf);
      float hull=length((p.xy-vec2(9.,-17.))/vec2(1.55,3.9));
      float pier=length(vec2(abs(p.x)-16.,abs(p.y+10.)-2.));
      float churn=max(1.-smoothstep(.85,1.8,hull+.42*spray),bridge*(1.-smoothstep(.5,2.6,pier+a)));
      foam=max(foam,churn*clamp(.7+spray+.25*sin(clock*3.+p.x),0.,1.));
      c*=.76+.24*smoothstep(.8,2.1,hull);
      vec2 flow=vec2(dot(axis,p.xy),dot(vec2(-axis.y,axis.x),p.xy));
      float streak=wave(flow*vec2(.036,.53)-vec2(clock*.56,0.));
      float spindrift=smoothstep(.28,.72,streak+.17*spray+.22*p.z)*gust;
      if(reflected>.5){
        vec4 hit=mirrorVP*vec4(surface,1.);
        vec2 uv=.5+.5*hit.xy/max(.001,hit.w)+N.xz*vec2(.055,.11);
        vec2 edge=min(uv,1.-uv);
        float fade=smoothstep(.0,.09,min(edge.x,edge.y));
        vec3 bounce=texture2D(reflectionMap,uv).rgb;
        c=mix(c,bounce*vec3(.74,.87,.96),fade*(.19+.48*fres)*(1.-storm*.42));
      }
      float phase=flow.x*.16-clock*1.32+.35*sin(.3*p.y);
      float wake=mod(phase-1.24+spray*.21,6.283);
      float broken=exp(-wake*1.65)*smoothstep(.12,.52,storm)*smoothstep(-.35,.21,spray+a*.45);
      foam=max(foam,broken);
      c=mix(c,vec3(.78,.87,.88),clamp(foam*(.17+.8*storm)+.54*spindrift,0.,1.));
      c+=vec3(.44,.59,.74)*flash*(.12+fres+.3*foam);
      float rim=pow(clamp(1.-abs(dot(N,V)),0.,1.),2.);
      c+=.08*rim;
      float crestLight=smoothstep(.3,1.75,p.z)*max(0.,-N.z)*storm;
      c+=vec3(.018,.16,.13)*crestLight*(1.-foam);
      float bank=shoreline*(1.-smoothstep(3.,38.,abs(p.y+3.)));
      float strip=abs(fract((p.x+N.x*4.+spray)*.1+.5)-.5);
      vec3 glow=vec3(1.,.65,.29)*bank*(1.-day)*(1.-smoothstep(.01,.13,strip))*(.18+.8*rim);
      c+=glow*2.3;
      gl_FragColor=vec4(mix(c,sky,smoothstep(15.,125.,d))*mix(vec3(.19,.27,.4),vec3(1.),day),1.);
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
  // Low scud beneath the upper deck, advected along the local flow.
  const scud=new T.Group();scene.add(scud);
  for(let i=0;i<72;i++){
    const puff=new T.Sprite(new T.SpriteMaterial({map:texture,depthWrite:false,fog:false}));
    puff.scale.set(95+i%7*12,21+i%9*4,1);
    scud.add(puff);
  }
  const sky={layers:{value:12},time:{value:0},eye:{value:0},cover:{value:0},day:{value:1},flash:{value:0},
    citySky:{value:0},axis:water.axis};
  const dome=new T.Mesh(new T.SphereGeometry(540,36,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:sky,
    vertexShader:`varying vec3 ray;
    void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 ray;
    uniform float time,eye,cover,day,flash,layers,citySky;
    uniform vec2 axis;
    float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float noiseField(vec2 p){
      vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
      return mix(mix(hash(a),hash(a+vec2(1.,0.)),b.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),b.x),b.y);
    }
    void main(){
      vec3 r=normalize(ray);
      vec2 p=r.xz/(.32+max(0.,r.y));
      float angle=time*.013+length(p)*.64;
      vec2 q=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p*3.;
      float f=0.,amp=.53;
      for(int i=0;i<5;i++){f+=amp*noiseField(q+time*.032);amp*=.51;q=q*2.13+3.7;}
      vec3 blue=mix(vec3(.77,.86,.92),vec3(.11,.46,.82),max(0.,r.y));
      vec3 cloud=vec3(.9,.93,.95)*(.44+f*.89-.45*cover);
      vec3 c=mix(blue,cloud,smoothstep(.16,.93,f+cover*.33));
      if(eye>.001&&r.y>.35){
        vec3 light=vec3(0.);
        float trans=1.;
        for(int i=0;i<12;i++){
          if(float(i)>=layers)break;
          float h=float(i)/(layers-1.);
          float a=h*1.6-time*.027;
          vec2 uv=mat2(cos(a),sin(a),-sin(a),cos(a))*p*(1.+h*2.);
          float detail=noiseField(uv*8.+h*2.)+.42*noiseField(uv*29.-h)+.21*noiseField(uv*64.);
          float edge=length(uv)-.24-.12*h+.125*(detail-.8);
          float density=.68*smoothstep(-.035,.068,edge);
          float sun=clamp(.5+.8*(uv.x-uv.y),0.,1.);
          vec3 shade=mix(vec3(.15,.21,.29),vec3(1.,.98,.92),clamp(.05+.47*h+.36*detail+.24*sun,0.,1.));
          light+=trans*density*shade;
          trans*=1.-density;
          if(trans<.025)break;
        }
        c=mix(c,light+trans*blue,eye*smoothstep(.35,.72,r.y));
      }
      float shelf=smoothstep(.24,.8,f+.15*noiseField(p*7.+time*.07));
      vec3 squall=mix(vec3(.095,.15,.21),vec3(.56,.64,.68),shelf);
      squall+=vec3(.19,.18,.15)*pow(max(0.,1.-abs(r.y)),6.);
      if(citySky>.5&&cover>.05){
        vec2 deck=r.xz/(.19+max(0.,r.y))-axis*time*.035;
        vec2 stretch=vec2(dot(deck,axis)*.66,dot(deck,vec2(-axis.y,axis.x))*1.8);
        float bank=noiseField(stretch*1.6)+.38*noiseField(stretch*4.3+8.)+.15*noiseField(stretch*11.);
        float underside=smoothstep(.33,.85,bank);
        float horizon=exp(-max(0.,r.y)*9.);
        squall=mix(vec3(.12,.17,.22),vec3(.46,.51,.56),underside);
        squall=mix(squall,vec3(.57,.62,.66),.68*horizon);
      }
      c=mix(c,squall,cover*.86*(1.-eye));
      c*=mix(vec3(.1,.16,.26),vec3(1.),day);
      gl_FragColor=vec4(c+flash*vec3(.55,.68,.88)*f,1.);
    }`
  }));
  dome.renderOrder=-100;scene.add(dome);
  const breakers=Array.from({length:54},()=>{
    const mist=new T.Sprite(new T.SpriteMaterial({map:texture,color:0xd9eff5,depthWrite:false}));
    scene.add(mist);return mist;
  });
  const sheets=Array.from({length:18},()=>{
    const sheet=new T.Sprite(new T.SpriteMaterial({map:texture,color:0xc3d6df,depthWrite:false}));
    scene.add(sheet);return sheet;
  });
  const drops=[];
  const lens=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,
    uniforms:{weather:{value:new T.Vector4()},room:{value:new T.Vector4()}},
    vertexShader:`void main(){gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform vec4 weather,room;
    void main(){
      vec2 uv=gl_FragCoord.xy/weather.xy;
      if(room.x>.5){
        float aspect=weather.x/weather.y;
        float side=min(uv.x,1.-uv.x)*aspect;
        float edge=min(side,min(uv.y-.052,1.-uv.y));
        if(aspect>1.)edge=min(edge,abs(uv.x-.205)*aspect);
        vec3 lamp=vec3(1.,.69,.39)*room.y;
        if(edge<.024){
          float trim=smoothstep(.013,.018,edge)*(1.-smoothstep(.018,.021,edge));
          vec3 frame=vec3(.047,.067,.084)+vec3(.14,.16,.17)*trim;
          if(uv.y<.063)frame=vec3(.08,.105,.126)+(.08+lamp*.17)*smoothstep(.012,.062,uv.y);
          gl_FragColor=vec4(frame+lamp*.05,1.);return;
        }
        vec2 q=vec2(uv.x*aspect,uv.y);
        float water=0.;
        for(int i=0;i<2;i++){
          float scale=i==0?27.:57.;
          float u=(q.x+q.y*room.z*.07)*scale;
          float id=floor(u);
          float seed=fract(sin(id*73.37+scale)*4312.);
          float x=fract(u)-.25-.5*seed+.06*sin(q.y*46.+id);
          float y=fract(q.y*1.7+weather.z*(.22+.58*seed)+seed*123.);
          float trail=(1.-smoothstep(.005,.047,abs(x)))*(1.-smoothstep(.06,.56,y));
          float bead=length(vec2(x,(y-.05)*scale*.32));
          water+=step(seed,weather.w)*(.2*trail+.54*(1.-smoothstep(.04,.09,bead)));
        }
        float glow=1.-smoothstep(.0,.2,length((uv-vec2(.72,.87))*vec2(aspect,.95)));
        float bar=1.-smoothstep(.006,.013,abs(uv.y-.865+.03*uv.x));
        float reflection=room.y*(glow*.28+bar*glow*.64);
        gl_FragColor=vec4(mix(vec3(.7,.83,.92),vec3(1.,.74,.48),min(1.,reflection*3.)),
          min(.74,.045+water+reflection+.14*(1.-smoothstep(.025,.09,edge))));
        return;
      }
      vec2 grid=gl_FragCoord.xy/(weather.y*.082);
      vec2 cell=floor(grid);
      float seed=fract(sin(dot(cell,vec2(17.1,81.7)))*4931.);
      float age=fract(seed*23.+weather.z*(.13+.29*seed));
      float edge=smoothstep(.17,.52,length(uv-.5));
      if(seed>weather.w*(.035+.39*edge))discard;
      vec2 p=fract(grid)-vec2(.19+.62*fract(seed*87.),.53+.31*fract(seed*93.)-.37*age*age);
      p.x+=p.y*.13;
      p.y*=.89-.34*age;
      p/=.018+.078*fract(seed*37.);
      float d=length(p);
      float light=smoothstep(-.54,.9,p.y)+.32*smoothstep(.65,1.,d);
      gl_FragColor=vec4(vec3(.81,.92,1.)*light,(1.-smoothstep(.66,1.15,d))*.29*sin(age*3.14159));
    }`
  }));
  lens.frustumCulled=false;lens.renderOrder=100;scene.add(lens);
  const wrap=(x,size)=>x-size*Math.floor(x/size);
  for(let i=0;i<650;i++){
    const x=Math.random()*32-16,y=Math.random()*20,z=-Math.random()*24+6;
    drops.push(x,y,z,x+.15,y-.64,z);
  }
  const rain=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xe5fbff,transparent:true}));
  rain.geometry.setAttribute('position',new T.Float32BufferAttribute(drops,3));scene.add(rain);

  const city=new T.Group();scene.add(city);
  let skylineModel,streetDebris,dustLayer,ashField;
  const cube=new T.BoxGeometry(),leaf=new T.IcosahedronGeometry(1,1);
  const materials=new Map();
  function mesh(parent,color,x,y,z,w,h,d,shape=cube){
    if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color:new T.Color(color).convertSRGBToLinear(),roughness:.6}));
    const obj=new T.Mesh(shape,materials.get(color));
    obj.castShadow=obj.receiveShadow=true;obj.position.set(x,y,z);obj.scale.set(w,h,d);parent.add(obj);return obj;
  }
  const debrisTransform=new T.Object3D();
  const debrisTint=0x73645b;
  function rubblePiece(index,centerX,centerZ,width,height,depth,heading,tilt){
    debrisTransform.position.set(centerX,1.59+height*.37,centerZ);
    debrisTransform.rotation.set(tilt,heading,-tilt*.78);
    debrisTransform.scale.set(width,height,depth);
    debrisTransform.updateMatrix();
    streetDebris.setMatrixAt(index,debrisTransform.matrix);
  }
  // Dust settles in bands along the curb and rubble field; keep the road center readable.
  const dustCanvas=document.createElement('canvas');dustCanvas.width=512;dustCanvas.height=1024;
  const dustBrush=dustCanvas.getContext('2d');
  dustBrush.clearRect(0,0,dustCanvas.width,dustCanvas.height);
  for(let row=0;row<96;row++){
    const y=row/95*dustCanvas.height;
    for(const side of [-1,1]){
      const edge=dustCanvas.width*(.5+side*.36),spread=18+row%7*8;
      const gradient=dustBrush.createRadialGradient(edge,y,0,edge,y,spread);
      gradient.addColorStop(0,'rgba(218,216,205,.72)');
      gradient.addColorStop(.48,'rgba(194,193,183,.38)');
      gradient.addColorStop(1,'rgba(174,171,159,0)');
      dustBrush.fillStyle=gradient;dustBrush.fillRect(edge-spread,y-spread,spread*2,spread*2);
    }
  }
  const dustTexture=new T.CanvasTexture(dustCanvas);dustTexture.encoding=T.sRGBEncoding;
  const dustMaterial=new T.MeshStandardMaterial({map:dustTexture,color:0xd2d0c5,transparent:true,opacity:0,
    depthWrite:false,roughness:1,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  dustLayer=new T.Mesh(new T.PlaneGeometry(7.72,94),dustMaterial);
  dustLayer.rotation.x=-Math.PI/2;dustLayer.position.set(0,1.512,-43);dustLayer.renderOrder=2;dustLayer.visible=false;
  city.add(dustLayer);
  const ashPositions=new Float32Array(180*3);
  for(let i=0;i<180;i++){
    const seed=i*12.9898+78.233,a=(seed-Math.floor(seed))*Math.PI*2;
    const radius=3+(Math.sin(seed*4.17)*.5+.5)*23;
    ashPositions[i*3]=Math.cos(a)*radius;ashPositions[i*3+1]=2+(Math.sin(seed*2.31)*.5+.5)*12;
    ashPositions[i*3+2]=-43+Math.sin(a)*38;
  }
  const ashGeometry=new T.BufferGeometry();ashGeometry.setAttribute('position',new T.BufferAttribute(ashPositions,3));
  const ashMaterial=new T.PointsMaterial({color:0xd7d5ca,size:.09,transparent:true,opacity:0,depthWrite:false,sizeAttenuation:true});
  ashField=new T.Points(ashGeometry,ashMaterial);ashField.frustumCulled=false;ashField.visible=false;city.add(ashField);
  let seed=497;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const foliage=document.createElement('canvas');foliage.width=foliage.height=256;
  const brush=foliage.getContext('2d');
  for(let n=0;n<2600;n++){
    const a=rand()*6.28,r=rand()**.58*(93+13*Math.sin(5*a)+12*Math.cos(9*a));
    brush.fillStyle=['#253829','#475639','#70834b','#254431'][n%4];
    const tilt=rand(),size=3+tilt*4;
    brush.beginPath();brush.ellipse(128+r*Math.cos(a),128+r*Math.sin(a),size,1.1+tilt*1.8,a+tilt,0,6.29);brush.fill();
  }
  const leaves=new T.CanvasTexture(foliage);leaves.encoding=T.sRGBEncoding;leaves.anisotropy=4;
  const crown=new T.MeshStandardMaterial({map:leaves,alphaTest:.48,side:T.DoubleSide,roughness:.76});
  const flatSpray=new T.PlaneGeometry(3.6,4);
  const spray=new T.BufferGeometry(),leafPositions=[],leafUVs=[];
  for(let layer=0;layer<3;layer++){
    const grid=new T.PlaneGeometry(3.4-layer*.24,3.85-layer*.28,3,3);
    const section=grid.toNonIndexed();
    grid.dispose();
    const positions=section.attributes.position;
    for(let index=0;index<positions.count;index++){
      const across=positions.getX(index),height=positions.getY(index);
      positions.setZ(index,.25-.13*across*across-.055*height*height);
    }
    section.rotateX((layer-1)*.42);section.rotateY(layer*Math.PI/3);
    section.translate(0,(layer-1)*.24,0);
    leafPositions.push(...positions.array);leafUVs.push(...section.attributes.uv.array);
    section.dispose();
  }
  spray.setAttribute('position',new T.Float32BufferAttribute(leafPositions,3));
  spray.setAttribute('uv',new T.Float32BufferAttribute(leafUVs,2));spray.computeVertexNormals();
  const roofs=[],trees=[],scraps=[];
  mesh(city,0x49545c,0,-1,-76,230,5,158);
  const inland=mesh(city,0x586b57,0,-1,83,230,5,160);
  const environment=streetEnvironment(T),streetSurfaceKit=streetSurface(T,city,mesh);
  const junction=junctionStreet(T,mesh,streetSurfaceKit.kit);
  city.add(junction.group);
  const vehicle=parkedVehicles(T,environment),shopfront=shopfronts(T);
  function facade(floors,style){
    const key=floors+':'+style;
    if(materials.has(key))return materials.get(key);
    const c=document.createElement('canvas');c.width=256;c.height=floors*64;
    const lights=c.cloneNode(false),windows=lights.getContext('2d');
    const relief=c.cloneNode(false),heights=relief.getContext('2d');
    heights.fillStyle='#747474';heights.fillRect(0,0,c.width,c.height);
    windows.fillStyle='#000';windows.fillRect(0,0,c.width,c.height);
    const g=c.getContext('2d');
    g.fillStyle=['#a7a498','#717d82','#ac8d77','#536774'][style];g.fillRect(0,0,c.width,c.height);
    for(let j=0;j<floors;j++){
      const y=64*j;
      if(style===2){
        for(let course=0;course<8;course++){
          g.fillStyle='#443c3728';g.fillRect(0,y+course*8,256,1);
          for(let col=-(course%2)*14;col<256;col+=28)g.fillRect(col,y+course*8,1,8);
        }
      }else if(style===0){
        g.fillStyle='#50494026';g.fillRect(0,y+3,256,2);
        g.fillStyle='#e2d8c258';g.fillRect(0,y+5,256,1);
      }
      for(let i=0;i<5;i++){
        const x=51*i+5,w=style===3?46:39;
        heights.fillStyle='#333';heights.fillRect(x,y+7,w,44);
        heights.fillStyle='#aaa';heights.fillRect(x,y+7,w,2);heights.fillRect(x,y+7,2,44);
        heights.fillStyle='#bcbcbc';heights.fillRect(x-1,y+51,w+2,3);
        g.fillStyle='#15202a';g.fillRect(x,y+7,w,44);
        const glass=g.createLinearGradient(x,y,x+4,y+43);
        const lit=rand()<.13;
        if(lit||(j*17+i*11+style)%7===0){
          windows.fillStyle=lit?['#cca578','#dab783','#9a8065'][(i+j*2)%3]:'#567287';
          windows.fillRect(x+2,y+10,w-4,38);
        }
        glass.addColorStop(0,lit?'#ad7044':'#142537');
        glass.addColorStop(1,lit?'#ffdf9f':rand()<.4?'#7593a3':'#40556a');
        g.fillStyle=glass;g.fillRect(x+2,y+10,w-4,38);
        g.fillStyle='#192637';g.fillRect(x+w/2,y+8,2,43);g.fillRect(x,y+19,w,2);
        if(style!==3){
          g.fillStyle=style===2?'#c5aa9366':'#d8dcd375';g.fillRect(x-2,y+51,w+4,3);
          if((i*3+j)%7===style&&j<floors-1){
            g.fillStyle='#566067';g.fillRect(x+w-13,y+43,14,12);
            g.fillStyle='#9ba1a0';g.fillRect(x+w-12,y+43,11,8);
            g.fillStyle='#555e62';
            for(let slat=0;slat<3;slat++)g.fillRect(x+w-11,y+45+slat*2,8,1);
          }
        }
        if(rand()<.3){g.fillStyle='#aeafa9aa';g.fillRect(x+2,y+10,w-4,rand()*29);}
      }
      g.fillStyle='#d8d5c9';g.fillRect(0,y+52,256,2);
      g.fillStyle='#121b2688';g.fillRect(0,y+54,256,5);
      for(let col=0;col<5;col++){
        const streakIndex=j*13+col*23+style*7;
        const drain=51*col+9+streakIndex%29;
        const streak=g.createLinearGradient(0,y+54,0,y+64);
        streak.addColorStop(0,'#1d201e5c');streak.addColorStop(1,'#20262700');
        g.fillStyle=streak;g.fillRect(drain,y+54,1+streakIndex%4,10);
      }
    }
    const shade=g.createLinearGradient(0,0,0,c.height);
    shade.addColorStop(0,'#c3e5ff22');shade.addColorStop(.65,'#13283822');shade.addColorStop(1,'#07121f99');
    g.fillStyle=shade;g.fillRect(0,0,256,c.height);
    for(let i=0;i<5;i++){
      g.fillStyle='#0c182850';g.fillRect(i*51,0,4,c.height);
      g.fillStyle='#d5e6ee88';g.fillRect(i*51+4,0,1,c.height);
    }
    for(let row=0;row<floors;row++){
      const y=row*64;
      const sheen=g.createLinearGradient(0,y,0,y+50);
      sheen.addColorStop(0,'#deefff57');sheen.addColorStop(.46,'#95c8df22');sheen.addColorStop(1,'#021c3090');
      for(let col=0;col<5;col++){
        const x=col*51+7;
        g.fillStyle=sheen;g.fillRect(x,y+10,35,38);
        g.fillStyle='#17243477';g.fillRect(x,y+10,35,4);
        g.fillStyle='#bed4e390';g.fillRect(x,y+48,36,1);
      }
    }
    const tex=new T.CanvasTexture(c);tex.encoding=T.sRGBEncoding;tex.anisotropy=4;
    const bumpMap=new T.CanvasTexture(relief);bumpMap.anisotropy=4;
    const mat=new T.MeshStandardMaterial({
      map:tex,bumpMap,bumpScale:style===3?.015:.037,emissiveMap:new T.CanvasTexture(lights),roughness:.49,metalness:.14
    });
    mat.userData.outage=24+(floors*7+style*13)%31;
    materials.set(key,mat);return mat;
  }
  // Transparent edges expose the original frame around each broken pane.
  const holes=Array.from({length:6},(_,variant)=>{
    const shard=document.createElement('canvas');shard.width=shard.height=128;
    const ink=shard.getContext('2d');
    ink.fillStyle='#0c151d';ink.fillRect(0,0,128,128);
    for(let edge=0;edge<4;edge++){
      ink.beginPath();ink.moveTo(0,0);
      for(let i=0;i<=12;i++){
        const jag=Math.sin(i*173+variant*91+edge*37);
        ink.lineTo(i*11,3+(jag+1)**2*(edge===variant%4?14:5));
      }
      ink.lineTo(128,0);ink.fillStyle=edge%2?'#405364':'#263748';ink.fill();
      ink.strokeStyle='#96adb8';ink.stroke();
      ink.translate(128,0);ink.rotate(Math.PI/2);
    }
    ink.fillStyle='#354556';ink.fillRect(62,0,4,128);ink.fillRect(0,32,128,4);
    const map=new T.CanvasTexture(shard);map.encoding=T.sRGBEncoding;
    return new T.MeshLambertMaterial({map});
  });
  const pane=new T.PlaneGeometry();
  const axis=new T.Vector3();
  const quay=mesh(city,0x62696b,0,.75,2.9,230,2,.48);
  for(let j=0;j<8;j++)for(let i=-7;i<=7;i++){
    if(!i)continue;
    const x=i*10,z=-5-11*j,floors=2+Math.floor(rand()*(3+j*2)),h=floors*2.4;
    const w=5.5+rand()*2.9;
    const foundation=mesh(city,0x787f84,x,1.52,z,9.1,.12,9);
    const base=mesh(city,0x364552,x,1.5+h/2,z,w,h,7);
    const style=Math.floor(rand()*4);
    base.material=facade(floors,style);
    const depth=5.2+(i*i+j*3)%4;
    base.scale.z=depth;
    const roof=mesh(city,rand()<.22?0x885444:0x424c53,x,h+1.6,z,w+.3,.25,7.3);
    roof.scale.z=depth+.3;
    if(style===3&&j>1){
      mesh(roof,0x354857,0,6,0,.64,11,.72);
      mesh(roof,0x94a5aa,.12,13,0,.02,6,.02);
    }
    mesh(roof,0x93948d,.17,2,-.15,.28,3,.29);
    mesh(roof,0x47535c,.17,3.6,-.15,.22,.25,.22);
    mesh(roof,0x91999a,-.25,1.4,.21,.14,2,.2);
    const panes=[];
    if(Math.abs(i)<=3&&j<5){
      for(let n=0;n<5;n++){
        const side=n%2,face=new T.Mesh(pane,holes[(j+n+Math.abs(i))%holes.length]);
        const column=((n*3+j+Math.abs(i))%5-2)*.2;
        face.position.set(side?-Math.sign(x)*.502:column,.5-((n+j)%floors+.45)/floors,side?column:.502);
        face.rotation.y=side?-Math.sign(x)*Math.PI/2:0;
        face.scale.set(.145,.6/floors,1);
        base.add(face);panes.push(face);
      }
    }
    const panel=mesh(city,style%2?0x99a7ac:0x997761,x,h+1.8,z,2.1,.08,1.1);
    let canopy;
    if(Math.abs(i)<=2&&j<5){
      canopy=new T.Group();city.add(canopy);
      canopy.position.set(x-Math.sign(x)*w/2,3.65,z-1.8);
      const side=-Math.sign(x);
      shopfront(base,style+j+Math.abs(i),floors,side,false);
      if(j<2)shopfront(base,style+j+Math.abs(i)+1,floors,side,true);
      if(style===2||style===0){
        mesh(base,0x646761,side*.506,0,-.37,.012,1,.014);
        mesh(base,0x82847b,side*.512,-.33,-.37,.022,.018,.022);
      }
      for(let floor=1;floor<Math.min(floors,5);floor++){
        if((j+floor+style)%3===0)continue;
        const ledge=mesh(base,0x878c8c,side*.54,floor/floors-.5,0,.086,.05/floors,.64);
        mesh(ledge,0x465158,side*.47,6,0,.065,12,.98);
        mesh(ledge,0xc1c6c3,side*.47,12,0,.09,.6,1);
        for(const end of [-1,1])mesh(ledge,0x596268,0,6,end*.49,1,12,.012);
      }
      mesh(canopy,style%2?0x8d4335:0x306466,side*.66,0,1.8,1.32,.09,3.6);
      mesh(canopy,0xbbb6a3,side*1.3,-.1,1.8,.05,.23,3.6);
      for(const at of [.08,1.8,3.52])mesh(canopy,0x494d50,side*.66,.055,at,1.32,.04,.05);
    }
    roofs.push({foundation,roof,base,panel,panes,canopy,x,h,z,depth,w,limit:23+rand()*33});
  }
  const updateBuildingDetails=batchBuildingDetails(T,city,roofs);
  const glowImage=document.createElement('canvas');glowImage.width=glowImage.height=64;
  const glowBrush=glowImage.getContext('2d'),falloff=glowBrush.createRadialGradient(32,32,0,32,32,32);
  falloff.addColorStop(0,'#ffffff');falloff.addColorStop(.34,'#ffffff83');falloff.addColorStop(1,'#fff0');
  glowBrush.fillStyle=falloff;glowBrush.fillRect(0,0,64,64);
  const glowTexture=new T.CanvasTexture(glowImage),poolShape=new T.PlaneGeometry(7.4,8.1);
  const zones=Array.from({length:8},()=>({
    bend:0,bulb:new T.MeshStandardMaterial({color:0x646970,emissive:0xffdfac}),
    pool:new T.MeshBasicMaterial({color:0xffc58d,map:glowTexture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}),
    halo:new T.SpriteMaterial({color:0xffe3b6,map:glowTexture,transparent:true,depthWrite:false,blending:T.AdditiveBlending})
  }));
  const zoneAt=(side,row)=>(side>0?4:0)+Math.floor(row/2);
  for(const {base,x,z} of roofs){
    if(z<-38)base.traverse(part=>{part.castShadow=false;});
    base.material=base.material.clone();
    base.userData.zone=zoneAt(x,(-z-5)/11);
  }
  const cars=[];
  for(const side of [-1,1]){
    for(let j=0;j<8;j++){
      const z=-j*11;
      const pole=new T.Group();city.add(pole);pole.position.set(side*4,1.5,z);
      const zone=zones[zoneAt(side,j)];
      mesh(pole,0x303f45,0,2.5,0,.1,5,.1);
      mesh(pole,0xcdd6ce,-side*.45,5,0,1,.12,.22).material=zone.bulb;
      mesh(pole,0x38484d,0,.38,0,.22,.76,.22);
      mesh(pole,0x326887,0,3.7,.09,.68,.58,.04);
      mesh(pole,0xe0e3de,0,3.7,.12,.42,.08,.02);
      const pool=new T.Mesh(poolShape,zone.pool),halo=new T.Sprite(zone.halo);
      pool.rotation.x=-Math.PI/2;pool.position.set(side*2.75,1.511,z);
      pool.renderOrder=-1;city.add(pool);
      halo.position.set(-side*.47,4.93,.025);halo.scale.set(1.5,1.3,1);pole.add(halo);
      const variant=j+(side>0?2:0),car=new T.Group(),simple=vehicle(variant);
      car.add(simple);
      city.add(car);
      car.position.set(side*(2.57+j%3*.13),1.507,z-(side>0?7.4:4.8)-(j%3)*.26);
      const parkedAngle=(side<0?Math.PI:0)+.026*Math.sin(j*1.8+side);
      cars.push({car,simple,variant,start:car.position.clone(),parkedAngle,side,j,pole,limit:33+(j*7+side*3+13)%17});
    }
  }
  const trunk=new T.CylinderGeometry(.105,.18,1,12),bark=barkMaterial(T);
  for(let i=0;i<62;i++){
    const pivot=new T.Group(),top=new T.Group();city.add(pivot);pivot.add(top);
    const x=i<32?(i%2?4.65:-4.65):i*4-182,z=i<32?-Math.floor(i/2)*4:1;
    pivot.position.set(x,1.5,z);
    top.position.y=1.65;
    mesh(pivot,0x604736,0,.825,0,1,1.65,1,trunk).material=bark;
    mesh(top,0x543d2e,0,1.22,0,.81,2.44,.81,trunk).material=bark;
    const sprays=[];
    for(let n=0;n<6;n++){
      const a=n*2.4+i,r=1.13-.1*n;
      const branch=new T.Mesh(i<18?spray:flatSpray,crown);
      branch.position.set(Math.cos(a)*r*(.89+.16*Math.sin(i*6.2+n)),2.05+n*.33+.23*Math.cos(i*2.6),Math.sin(a)*r);
      branch.rotation.set(.38*Math.sin(n),a,.45*Math.cos(n));branch.castShadow=true;
      top.add(branch);sprays.push(branch);
      if(n<4){
        const limb=mesh(top,0x58432e,0,0,0,.43,1,.43,trunk);
        limb.material=bark;
        limb.position.copy(branch.position);limb.position.y-=.8;
        limb.scale.y=limb.position.length();
        limb.quaternion.setFromUnitVectors(axis.set(0,1,0),limb.position.clone().normalize());
        limb.position.multiplyScalar(.5);limb.position.y+=.8;
      }
    }
    const root=mesh(pivot,0x49372a,0,.05,0,.73,.21,.59,leaf);
    const split=new T.Group();pivot.add(split);
    if(i%3===1)for(let s=0;s<5;s++){
      mesh(split,0xc69968,.08*Math.cos(s*2),1.65,.08*Math.sin(s*2),.04,.14+s*.065,.045).rotation.z=.15*s-.3;
    }
    trees.push({pivot,top,root,split,sprays,x,z,snap:i%3===1,limit:19+rand()*34});
  }
  const flyingLeaf=new T.BufferGeometry();
  flyingLeaf.setAttribute('position',new T.Float32BufferAttribute([
    -.57,0,0,-.23,-.22,-.40,.16,-.13,-.47,.57,.45,-.07,.10,-.18,.48,-.28,-.3,.36,
    0,.28,0,0,-.31,0
  ],3));
  flyingLeaf.setIndex([1,0,6,2,1,6,3,2,6,4,3,6,5,4,6,0,5,6,0,1,7,1,2,7,2,3,7,3,4,7,4,5,7,5,0,7]);
  flyingLeaf.computeVertexNormals();
  const scrapShape=new T.BoxGeometry(1,1,1,2,1,2);
  const scrapVertices=scrapShape.attributes.position;
  for(let index=0;index<scrapVertices.count;index++){
    const x=scrapVertices.getX(index),z=scrapVertices.getZ(index);
    scrapVertices.setXYZ(index,x*(.91+.18*z),scrapVertices.getY(index)+1.8*z*z+.32*x*z,z+.13*x);
  }
  scrapShape.computeVertexNormals();
  for(let i=0;i<115;i++){
    const light=i%4!==0;
    const piece=mesh(scene,light?[0x556238,0x374b34,0x707247][i%3]:i%8?0xb97754:0x94a29f,
      0,0,0,.4+rand(),.08,.4,light?flyingLeaf:scrapShape);
    piece.castShadow=false;
    scraps.push(piece);
  }
  const chips=Array.from({length:72},()=>mesh(city,0xbcd6df,0,0,0,.068,.12,.014));
  const streetWater={time:water.clock,daylight:water.day,depth:{value:0},rainfall:{value:0},windAxis:water.axis,
    fogDensity:{value:0},fogColor:{value:scene.fog.color},reflected:{value:0},
    pilot:{value:0},runoff:{value:new T.Vector3()},pavementOrigin:{value:-71},
    mirrorVP:water.mirrorVP,reflectionMap:water.reflectionMap};
  const openFlood=new T.PlaneGeometry(210,148),localFlood=new T.PlaneGeometry(55,96,56,96);
  const flood=new T.Mesh(openFlood,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:streetWater,
    vertexShader:`varying vec3 world;varying vec2 pavement;
      uniform float pilot,pavementOrigin;
      uniform vec3 runoff;
      ${gradeGLSL}
      void main(){pavement=vec2(position.x,-position.y+pavementOrigin);
        world=(modelMatrix*vec4(position,1.)).xyz;
        if(pilot>.5)world.y=${ROAD_LEVEL}+.005+max(streetGrade(pavement),streetHead(pavement,runoff));
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader:`varying vec3 world;varying vec2 pavement;
      uniform float time,daylight,depth,rainfall,fogDensity,pilot;
      uniform vec3 runoff;
      uniform vec3 fogColor;
      uniform vec2 windAxis;
      uniform sampler2D reflectionMap;
      uniform mat4 mirrorVP;
      uniform float reflected;
      ${gradeGLSL}
      vec2 hash(vec2 point){
        vec3 seed=fract(point.xyx*vec3(.1031,.1030,.0973));
        seed+=dot(seed,seed.yzx+33.33);
        return fract((seed.xx+seed.yz)*seed.zy);
      }
      float field(vec2 point){
        vec2 tile=floor(point),blend=smoothstep(0.,1.,fract(point));
        return mix(mix(hash(tile).x,hash(tile+vec2(1,0)).x,blend.x),
          mix(hash(tile+vec2(0,1)).x,hash(tile+1.).x,blend.x),blend.y);
      }
      void main(){
        vec2 p=pavement;
        float dist=length(cameraPosition-world);
        float pool=.68*field(p*vec2(.72,.39))+.24*field(p*vec2(2.5,1.4)+8.)+.08*field(p*8.);
        float gutter=smoothstep(1.8,3.82,abs(p.x))*(1.-smoothstep(3.9,4.13,abs(p.x)));
        float waterDepth=depth;
        float coverage=smoothstep(.54,.71,pool+.22*gutter+min(waterDepth*2.8,.75)+rainfall*.08);
        float curb=smoothstep(3.91,4.17,abs(p.x));
        if(pilot>.5){
          float crossRoad=(1.-smoothstep(3.52,3.70,abs(p.y-(${JUNCTION_Z}.))))*(1.-smoothstep(26.3,27.1,abs(p.x)));
          float carriageway=max(1.-curb,crossRoad);
          float head=streetHead(p,runoff);
          float localDepth=head-streetGrade(p)-.114*(1.-carriageway);
          waterDepth=max(0.,localDepth);
          float edge=smoothstep(-.016,.035,localDepth+(pool-.68)*.081);
          float damp=rainfall*.42*smoothstep(.52,.82,pool+.16*gutter)*carriageway;
          coverage=max(edge,damp)*mix(smoothstep(.115,.15,head-streetGrade(p)),1.,carriageway);
          coverage*=max(1.-smoothstep(6.4,8.8,abs(p.x)),
            (1.-smoothstep(4.8,7.2,abs(p.y-(${JUNCTION_Z}.))))*(1.-smoothstep(25.,27.3,abs(p.x))));
        }else coverage*=mix(1.,smoothstep(.11,.26,waterDepth),curb);
        if(coverage<.003)discard;
        vec2 cell=p*3.4,seed=hash(floor(cell));
        vec2 center=.24+.52*seed,offset=fract(cell)-center;
        float radius=length(offset),age=fract(time*(1.15+seed.x*.8)+seed.y*11.);
        float phase=radius-age*.225,band=1.-smoothstep(.018,.07,abs(phase));
        float detail=1.-smoothstep(8.,27.,dist);
        float impact=rainfall*band*(1.-age)*detail;
        vec2 ripple=offset/max(.015,radius)*cos(phase*69.)*impact;
        vec2 crosswind=vec2(-windAxis.y,windAxis.x);
        float chop=sin(dot(p,windAxis)*11.+sin(dot(p,crosswind)*3.)-time*4.);
        float chop2=sin(dot(p,windAxis)*21.+dot(p,crosswind)*8.-time*6.);
        vec2 slope=.023*ripple+(windAxis*chop+crosswind*.45*chop2)*rainfall*.025*detail;
        vec3 normal=normalize(vec3(slope.x,1.,slope.y));
        float cosine=max(0.,dot(normalize(cameraPosition-world),normal));
        float fresnel=.02+.98*pow(1.-cosine,5.);
        float fog=1.-exp(-fogDensity*fogDensity*dist*dist);
        vec3 surface=mix(vec3(.008,.012,.015),vec3(.044,.056,.062),daylight);
        surface=mix(surface,vec3(.064,.055,.043)*(.26+.74*daylight),smoothstep(.09,.58,waterDepth)*.66);
        surface=mix(surface,fogColor,fog*.78);
        vec3 bounce=mix(vec3(.009,.015,.027),vec3(.16,.20,.24),daylight);
        bounce=mix(bounce,fogColor,fog*.78);
        float reflectivity=.2+.65*fresnel;
        if(reflected>.5){
          vec4 hit=mirrorVP*vec4(world,1.);
          vec2 uv=hit.xy/max(.001,hit.w)*.5+.5+slope*.27;
          vec2 edge=min(uv,1.-uv);
          float valid=step(.001,hit.w)*smoothstep(0.,.04,min(edge.x,edge.y));
          vec2 spread=vec2(.0025,.007)*(.45+.8*rainfall);
          vec3 imageColor=texture2D(reflectionMap,uv).rgb*.6
            +.2*(texture2D(reflectionMap,uv+spread).rgb+texture2D(reflectionMap,uv-spread).rgb);
          bounce=mix(bounce,imageColor*.73,valid);
          reflectivity+=valid*.15;
        }
        vec3 color=mix(surface,bounce,reflectivity);
        color+=vec3(.15,.18,.20)*impact*(.2+.8*daylight);
        gl_FragColor=vec4(color,coverage*min(.94,.24+fresnel*.61+waterDepth*1.55));
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }`
  }));
  city.add(flood);flood.rotation.x=-Math.PI/2;flood.position.z=-71;
  const flotsam=Array.from({length:48},(_,i)=>mesh(city,i%4?0x777038:0x865338,
    0,0,0,i%4?.08:.13,.018,i%4?.18:.46));
  const sh=new T.Group(),tokyo=new T.Group();scene.add(sh,tokyo);
  const steel=0xe1e3df,red=0xdc432b;
  function beam(group,color,a,b,width){
    const start=new T.Vector3(...a),end=new T.Vector3(...b),mid=start.clone().lerp(end,.5);
    const bar=mesh(group,color,mid.x,mid.y,mid.z,width,start.distanceTo(end),width);
    bar.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.sub(start).normalize());
    bar.castShadow=false;
  }
  const orb=new T.SphereGeometry(1,28,16);
  for(const side of [-1,1]){
    beam(sh,steel,[-14+side*4,1,-5],[-14+side*.55,26,-5],.85);
    beam(tokyo,red,[14+side*4,1,-8],[14,29,-8],.65);
  }
  for(const [y,r] of [[10,3.7],[24,2.55],[30,.95]]){
    mesh(sh,0xb94c70,-14,y,-5,r,r,r,orb);
    mesh(sh,steel,-14,y,-5,r*1.04,.38,r*1.04,orb);
  }
  mesh(sh,steel,-14,19,-5,.55,38,.55);
  mesh(sh,0x576974,0,.7,112,200,1.7,23);
  for(let i=-10;i<=10;i++){
    const block=mesh(sh,steel,i*7,4,104,6.9,6,6);
    block.material=facade(4,2);
    mesh(sh,0x775045,i*7,7.3,104,7,.7,6.4);
  }
  for(let i=0;i<20;i++){
    const w=7-i*.15;
    const tier=mesh(sh,steel,15.3,2+i*2,-7.6,w,2.02,w);
    tier.rotation.y=i*.069;tier.material=facade(2,3);
  }
  for(let i=0;i<10;i++){
    const w=6-i*.4;
    mesh(sh,steel,-12.8,2+i*3,-24.4,w,3,w).material=facade(2,1);
  }
  for(let i=0;i<9;i++){
    const y=2+i*3,w=(29-y)/7;
    beam(tokyo,i%2?red:steel,[14-w,y,-8],[14+w,y,-8],.44);
    beam(tokyo,red,[14-w,y,-8],[14+w-.4,y+3,-8],.24);
  }
  mesh(tokyo,steel,14,18,-8,3.2,1,3.2);
  mesh(tokyo,red,14,30,-8,.35,9,.35);
  mesh(tokyo,0x788895,0,6,10,84,1,4);
  for(const x of [-16,16]){
    for(const z of [8,12])mesh(tokyo,steel,x,9,z,1,20,1);
    mesh(tokyo,steel,x,17,10,1,1,5);
  }
  for(const z of [8,12])for(let x=-32;x<32;x+=2){
    const height=x=>Math.abs(x)>16?18-(Math.abs(x)-16)*.67:8+10*(x/16)**2;
    beam(tokyo,steel,[x,height(x),z],[x+2,height(x+2),z],.15);
    beam(tokyo,steel,[x,6,z],[x,height(x),z],.08);
  }
  const boat=model(T,models.boat);scene.add(boat);
  boat.children.forEach(part=>{part.material.color.convertSRGBToLinear();part.material.roughness=.39;});
  for(const side of [-1,1]){
    mesh(boat,0x182933,side*1.39,1.06,0,.13,.18,4.2);
    mesh(boat,0x24323b,side*1.31,.24,0,.12,.19,3.9);
    for(let j=-2;j<=2;j++)mesh(boat,0x77858c,side*1.19,1.36,j,.045,.45,.045);
    for(const z of [-1.4,1.4]){
      const fender=mesh(boat,0x152127,side*1.47,.92,z,.29,.29,.13,new T.TorusGeometry(1,.32,6,16));
      fender.rotation.y=Math.PI/2;
    }
  }
  water.bridge={value:0};
  for(const sign of [-1,1]){
    for(let i=-1;i<=1;i++){
      mesh(boat,0x152f3f,i*.61,1.8,sign*1.51,.53,.46,.04);
      mesh(boat,0x1d4256,sign*1.01,1.8,i*.87,.04,.46,.73);
    }
    mesh(boat,0x354049,sign*1.19,1.54,0,.065,.08,4.3);
    const lamp=mesh(boat,sign>0?0x19ef94:0xff4329,sign*.94,2.45,0,.17,.22,.18);
    lamp.material.emissive.copy(lamp.material.color);
  }
  mesh(boat,0xcbd3cc,0,3.31,0,.09,1.9,.09);
  mesh(boat,0x334349,0,3.67,0,1.38,.085,.09);
  mesh(boat,0xe1dfd7,0,4.29,0,.48,.16,.22);
  const lamps=new T.MeshStandardMaterial({color:0xffefc8,emissive:0xffbd68});
  for(let x=-60;x<=60;x+=10){
    mesh(city,0x36444a,x,3,2.83,.12,2.8,.12);
    mesh(city,0xffedab,x,4.45,2.83,.42,.29,.42).material=lamps;
  }
  for(const z of [8,12]){
    for(const y of [6.95,7.32])mesh(tokyo,steel,0,y,z,84,.075,.08);
    for(let x=-42;x<=42;x+=3)mesh(tokyo,steel,x,6.91,z,.09,.88,.09);
  }
  const reservedRoof=(x,z,shanghai,tokyo)=>shanghai&&(
    Math.abs(x)<=10&&z>=-16||z===JUNCTION_Z&&Math.abs(x)<=30||
    z===-5&&x===20||z===-27&&x===-10)||tokyo&&x===10&&z===-5;
  const roofHeightScale=(shanghai,tokyo)=>tokyo?.62:shanghai?1.13:1;
  let detail,detailChecked=false,balconies,sidewalkDetails,planterDetails,balconyRegion,balconyPlacements,detailSet;
  function installDetail(){
    detailChecked=true;
    detail=cityDetail(T,models.city,environment);
    if(!detail)return;
    for(const item of cars){
      if(item.j>=3)continue;
      item.fine=detail.car(item.variant);
      item.car.add(item.fine);
    }
    const sidewalk=[],planters=[];
    for(const side of [-1,1]){
      const stagger=side>0?1.1:0;
      for(const z of [-2.1,-18.7,-31.9])sidewalk.push([side*5.56,1.632,z-stagger,-side*Math.PI/2]);
      for(const z of [-5.7,-10.4,-22.9,-37.7])planters.push([side*6.55,1.632,z+stagger,side*Math.PI/2]);
    }
    balconyPlacements=(shanghai,tokyo)=>{
      const fronts=[];
      const heightScale=roofHeightScale(shanghai,tokyo);
      for(const {x,z,w,h,depth} of roofs){
        if(Math.abs(x)>20||z<-27||reservedRoof(x,z,shanghai,tokyo))continue;
        const side=Math.sign(x);
        for(let level=1;level<=Math.min(3,Math.floor(h/2.4)-1);level++){
          if((Math.abs(x)/10+level)%4===0)continue;
          fronts.push([x-side*w*.25,1.64+2.4*level*heightScale,z+depth*.5,0]);
          if(z===-5)fronts.push([x+side*w*.21,1.64+2.4*level*heightScale,z+depth*.5,0]);
        }
      }
      return fronts;
    };
    balconies=detail.props('balcony',balconyPlacements(false,false));
    sidewalkDetails=detail.props('sidewalk',sidewalk);
    planterDetails=detail.props('planter',planters);
    city.add(sidewalkDetails,planterDetails,balconies);
    detailSet={sidewalk:sidewalk.length,planters:planters.length,balconies:0};
  }
  return (renderer,m,v,reduced)=>{
    const wholeCity=m.cam===7&&v.citywide;
    if(v.citywide&&!skylineModel){
      skylineModel=createCityCollapse(T);
      scene.add(skylineModel.group);
    }
    const citywide=v.citywide?skylineModel.update(v.cityDamage,wholeCity):null;
    if(skylineModel)skylineModel.group.visible=wholeCity;
    const t=reduced?0:m.motionTime;
    const gust=reduced?0:Math.max(0,.58*Math.sin(t*1.67)+.32*Math.sin(t*2.93)+.24*Math.sin(t*.71));
    const stress=clamp(v.wind/46*(.91+.36*gust),0,1);
    water.gust.value=stress*(.35+.65*gust);
    const dx=Math.cos(v.dir),dz=Math.sin(v.dir),waves=clamp(v.swell/46,0,1);
    const land=m.city,seaOnly=!land;
    if(land&&models.city&&!detailChecked)installDetail();
    const fineView=m.cam===1||m.cam===6;
    const lowDetail=m.theater.quality==='low';
    const collapseVisibility=clamp((v.cityDamage-.18)/.68,0,1);
    if(balconies){
      balconies.visible=fineView&&!lowDetail&&collapseVisibility<.62;
      if(balconyRegion!==m.region){
        balconyRegion=m.region;
        const placements=balconyPlacements(m.region==='上海 · 黄浦江',m.region==='东京湾');
        balconies.userData.place(placements);
        detailSet.balconies=placements.length;
      }
    }
    if(sidewalkDetails)sidewalkDetails.visible=fineView&&!lowDetail&&collapseVisibility<.82;
    if(planterDetails)planterDetails.visible=fineView&&!lowDetail&&collapseVisibility<.72;
    let fineCars=0;
    const pilot=land&&m.region===PILOT_REGION;
    sh.visible=pilot;tokyo.visible=m.region==='东京湾';
    const day=clamp(.5+1.35*Math.cos((m.hour-12)*Math.PI/12),0,1);
    const cityFailure=v.cityDamage;
    const dustProgress=clamp((cityFailure-.16)/.78,0,1);
    const dustSettled=dustProgress*dustProgress*(3-2*dustProgress);
    dustLayer.visible=land&&!pilot&&dustSettled>.015;
    dustMaterial.opacity=dustSettled*(.18+.34*(1-day))*(1-.22*clamp(v.rain/24,0,1));
    ashField.visible=land&&!reduced&&dustSettled>.24;
    ashMaterial.opacity=ashField.visible?dustSettled*(.045+.075*(1-day)):0;
    ashField.rotation.y=t*.006;
    ashField.position.y=1.4+.22*Math.sin(t*.37);
    const landmarkFailure=streetFailure(cityFailure,0,4,.8);
    sh.scale.y=Math.max(.025,1-landmarkFailure);
    tokyo.scale.y=Math.min(Math.max(.025,1-landmarkFailure),1-.86*v.collapse**2);
    if(cityFailure>0&&!streetDebris){
      streetDebris=new T.InstancedMesh(cube,new T.MeshStandardMaterial({color:debrisTint,roughness:.88}),roofs.length*4);
      streetDebris.instanceMatrix.setUsage(T.DynamicDrawUsage);
      streetDebris.frustumCulled=false;
      streetDebris.receiveShadow=true;
      city.add(streetDebris);
    }
    junction.group.visible=pilot;
    water.bridge.value=tokyo.visible?1:0;
    city.visible=land;inland.visible=!m.coast;
    sea.visible=boat.visible=seaOnly||m.coast;
    water.axis.value.set(Math.cos(v.dir),-Math.sin(v.dir));water.shoreline.value=m.coast?1:0;
    water.clock.value=t;water.storm.value=waves*(sh.visible?.34:1);
    sea.position.y=waves*1.3-.3;
    const depth=clamp((m.follow?v.total:v.pond)*.004,0,1.45);
    const approach=v.junction?.[0]??depth*.55,basin=v.junction?.[1]??depth,branch=v.junction?.[2]??depth*.65;
    streetWater.pilot.value=+pilot;
    streetWater.runoff.value.set(approach,basin,branch);
    streetWater.pavementOrigin.value=pilot?-43:-71;
    flood.geometry=pilot?localFlood:openFlood;
    streetWater.depth.value=depth;
    streetWater.rainfall.value=clamp(v.rain/24,0,1);
    flood.visible=(pilot?Math.max(approach,basin,branch)>.006:depth>.001)||v.rain>.5;
    flood.position.z=streetWater.pavementOrigin.value;
    flood.position.y=1.506+depth;
    flotsam.forEach((piece,i)=>{
      const pieceZ=-wrap(i*13.42+t*Math.min(1,depth*3)*(.45+.13*(i%5)),38);
      const available=pilot?basin*(1-clamp(Math.abs(pieceZ-JUNCTION_Z)/15,0,1)):depth;
      piece.visible=land&&m.cam===1&&available>.025+i*.002&&v.treeLoad>16+i*.32;
      if(!piece.visible)return;
      const phase=i*17+t*.9;
      piece.position.set(1.68*Math.sin(i*13)+.26*Math.sin(phase)+dx*.32,
        (pilot?ROAD_LEVEL+.019+available:flood.position.y)+.015+.009*Math.sin(phase*3),pieceZ);
      piece.rotation.set(.08*Math.sin(phase),phase*.35,.12*Math.cos(phase));
    });
    const heading=v.cross?.dir||0,cross=Math.min(.75,(v.cross?.wind||0)*.012*(1+.45*v.overlap));
    water.interference.value.set(Math.cos(heading),-Math.sin(heading),cross);
    const surface=(x,z)=>waveHeight(x,z,t,water.storm.value,v.dir,cross,heading);
    let vehiclesDamaged=0,vehiclesLost=0;
    for(const item of cars){
      const {car,simple,fine,start,parkedAngle,side,j}=item;
      const localResistance=.28+(j%5)*.085;
      const roadFailure=streetFailure(cityFailure,start.x,-start.z*.1-2,localResistance);
      const waterDamage=clamp((v.pond-70-j*5)/150,0,1);
      const wreck=clamp(Math.max(roadFailure,waterDamage*.72),0,1);
      item.wreck=wreck;
      vehiclesDamaged+=+(wreck>.14);
      vehiclesLost+=+(wreck>.86);
      if(fine){
        const visible=land&&fineView&&j<(lowDetail?1:3)&&wreck<.9;
        fine.visible=visible;
        simple.visible=land&&!visible&&wreck<.9;
        fineCars+=+visible;
      }else{
        simple.visible=land&&wreck<.9;
      }
      const float=m.follow?0:clamp((v.pond-95-j*6)/160,0,1);
      car.position.copy(start);
      if(pilot){
        if(Math.abs(start.z-JUNCTION_Z)<5.7)car.position.z=JUNCTION_Z-(side>0?7.3:6.3);
        car.position.y+=roadGrade(start.x,car.position.z);
      }
      car.position.y+=float*(.57+.05*Math.sin(t+j));
      car.position.x+=float*dx*1.3;
      car.position.z+=float*dz*3;
      const crushed=Math.max(0,wreck-.18)/.82;
      car.position.y-=crushed*.42;
      car.position.x+=crushed*dx*(.5+j%3*.18);
      car.position.z+=crushed*dz*(.35+j%2*.22);
      car.scale.set(1-crushed*.16,1-crushed*.48,1-crushed*.12);
      car.rotation.set(float*.055*Math.sin(t+j)+crushed*.38*Math.sin(j+1),
        parkedAngle+float*side*.43+crushed*(side?.18:-.14),
        float*.045*Math.cos(t+j)+crushed*(j%2?.62:-.48));
    }
    const port=surface(8,17),starboard=surface(10,17);
    const bow=surface(9,15),stern=surface(9,19);
    boat.position.set(9,sea.position.y+(port+starboard+bow+stern)*.25,17);
    boat.rotation.z=Math.atan2(starboard-port,2);
    boat.rotation.x=Math.atan2(bow-stern,4);

    if(m.damageSeries!==m.data){
      m.damageSeries=m.data;
      for(const item of [...trees,...roofs,...cars]){
        const key=item.pivot?'treeLoad':'roofLoad';
        item.damage=new Map();
        m.data.forEach((sample,i)=>{
          if(sample[key]<item.limit||item.damage.has(sample.area))return;
          const prev=m.data[i-1];
          const start=prev?.area===sample.area?i-1+(item.limit-prev[key])/(sample[key]-prev[key]):i;
          const breaks=item.panes?.map((_,n)=>{
            const exposure=n%2?Math.sign(item.x)*Math.cos(sample.dir):-Math.sin(sample.dir);
            const threshold=item.limit+3+n*2.3-4*exposure;
            for(let j=i;j<m.data.length;j++){
              const s=m.data[j],p=m.data[j-1];
              if(s.area!==sample.area||s.roofLoad<threshold)continue;
              const at=p?.area===s.area&&p.roofLoad<threshold?
                j-1+(threshold-p.roofLoad)/(s.roofLoad-p.roofLoad):j;
              return Math.max(start+.08*n,at);
            }
            return Infinity;
          });
          item.damage.set(sample.area,{start,direction:sample.dir,breaks});
        });
      }
    }
    let fallen=0,broken=0,windowsBroken=0,snapped=0,collapsed=0;
    let streetTotal=0,streetDamaged=0,debrisCount=0;
    for(const zone of zones)zone.bend=0;
    for(const {pole,damage,j,side,limit,wreck=0} of cars){
      const direction=damage.get(v.area)?.direction??v.dir;
      const strain=clamp((v.roofLoad-limit)/22,0,1);
      const zone=zones[zoneAt(side,j)];
      zone.bend=Math.max(zone.bend,strain*strain);
      const bend=strain*strain*(.58+.13*Math.sin(j+side))+stress*.023*Math.sin(t*4+j);
      pole.rotation.set(bend*Math.sin(direction),0,-bend*Math.cos(direction));
      pole.visible=(!pilot||Math.abs(pole.position.z-JUNCTION_Z)>5.1)&&wreck<.88;
    }
    const hits=[];
    let used=0;
    const hit=(kind,x,z)=>hits.push({kind,x,z});
    for(const {pivot,top,root,split,sprays,x,z,limit,damage,snap} of trees){
      const cornerTree=pilot&&Math.abs(x)<5&&Math.abs(z-JUNCTION_Z)<4.7;
      const plantX=cornerTree?Math.sign(x)*(5.9+Math.abs(z-JUNCTION_Z)*.26):x;
      const plantZ=cornerTree?JUNCTION_Z+(z<=JUNCTION_Z?-5.9:5.6)+(Math.sign(x)*.27):z;
      pivot.position.set(plantX,cornerTree?ROAD_LEVEL+roadGrade(plantX,plantZ)+.10:1.5,plantZ);
      const {start=Infinity,direction=v.dir}=damage.get(v.area)||{};
      const f=clamp((m.hour-start)/.68,0,1),k=f*f*(3-2*f);
      if(k>.5){fallen++;if(snap)snapped++;}
      split.visible=snap&&k>.28;
      if(k>.5&&!pivot.userData.down)hit(snap?'snap':'tree',plantX,plantZ);
      pivot.userData.down=k>.5;
      const phase=t*3.6+x*.36+z*.19;
      const bend=(1-k)*stress*(.34+.1*Math.sin(phase)+.13*gust);
      const turn=v.dir+k*Math.atan2(Math.sin(direction-v.dir),Math.cos(direction-v.dir));
      axis.set(Math.sin(turn),0,-Math.cos(turn));
      pivot.quaternion.setFromAxisAngle(axis,bend*.44+k*(snap?.08:1.39));
      top.quaternion.setFromAxisAngle(axis,bend*(.8+.22*Math.sin(phase-1))+k*(snap?1.83:-.06));
      root.visible=!snap&&k>.18;
      sprays.forEach((branch,n)=>{
        const strip=clamp((v.treeLoad-limit*.48-n*1.7)/24,0,1);
        branch.scale.setScalar((.72+.045*n)*(1-.76*strip));
        branch.rotation.z=.45*Math.cos(n)+bend*.62*Math.sin(phase*1.7+n);
      });
    }
    for(const {foundation,roof,base,panel,panes,canopy,x,h,z,limit,damage,w,depth} of roofs){
      const {start=Infinity,direction=v.dir}=damage.get(v.area)||{};
      const reserved=reservedRoof(x,z,sh.visible,tokyo.visible);
      base.visible=roof.visible=panel.visible=!reserved;
      foundation.visible=!pilot||z!==JUNCTION_Z||Math.abs(x)>30;
      if(canopy)canopy.visible=!reserved;
      if(reserved)continue;
      const resistance=z<-78&&Math.abs(x)>50?.99:(limit-23)/33;
      const structural=streetFailure(cityFailure,x,-z*.1-2,resistance);
      const legacy=cityFailure>0?0:clamp((v.collapse-(.25+(limit-23)*.012))/.34,0,1);
      const failure=Math.max(structural,legacy);
      const destroyed=structural>=.97;
      const height=h*roofHeightScale(sh.visible,tokyo.visible)*(1-.91*failure);
      streetTotal++;
      if(destroyed||legacy>.85)collapsed++;
      else if(structural>0)streetDamaged++;
      const tilt=structural*(structural<.8?.44:.58)*Math.sin(x+z);
      base.scale.y=height;
      base.position.y=1.5+height*.5;
      base.position.x=x+tilt*height*.26;
      base.rotation.z=tilt+legacy*.09*Math.sin(x+z);
      roof.position.y=1.6+height;
      roof.position.x=x+tilt*height*.53;
      roof.rotation.z=tilt+failure*.22*Math.cos(x-z);
      if(destroyed)base.visible=roof.visible=panel.visible=false;
      if(streetDebris&&structural>.29){
        const spread=clamp((structural-.29)/.71,0,1);
        for(let piece=0;piece<4;piece++){
          const angle=piece*1.57+x*.09+z*.11;
          const distance=spread*(1.4+piece*.77);
          rubblePiece(debrisCount++,x+Math.cos(angle)*distance,z+Math.sin(angle)*distance,
            w*(.18+.42*spread),spread*(.35+piece*.33),depth*(.25+spread*.39),angle,.33*spread);
        }
      }
      const age=m.hour-start;
      if(canopy){
        const sag=Math.max(failure,clamp(age/.27,0,1));
        canopy.visible=failure<.9;
        canopy.rotation.x=.09+sag*(.35+.32*Math.abs(Math.sin(x+z)));
        canopy.rotation.z=Math.sign(x)*(.09+.4*sag+stress*(.05+.19*sag)*Math.sin(t*8+z));
        if(sag>0&&!canopy.userData.loose)hit('metal',x,z);
        canopy.userData.loose=sag>0;
      }
      if(age>0||failure>0)broken++;
      panes.forEach((face,n)=>{
        const was=face.visible;
        const elapsed=m.hour-(damage.get(v.area)?.breaks[n]??Infinity);
        face.visible=elapsed>=0||structural>.18+n*.1;
        if(face.visible&&!was)hit('glass',x,z);
        if(!reduced&&elapsed>=0&&elapsed<.36)for(let j=0;j<9&&used<chips.length;j++){
          const chip=chips[used++],f=Math.min(1,elapsed*(3+j*.16));
          const p=face.position;
          chip.visible=f<1;
          chip.position.set(x+p.x*w+dx*f*2+Math.sin(j)*f,
            1.68+(.5+p.y)*height*(1-f*f),z+p.z*depth+dz*f*2+Math.cos(j)*f);
          chip.rotation.set(f*13,j+f*8,j);
        }
        if(face.visible)windowsBroken++;
      });
      // A loose edge flutters before the sheet tears away. Equipment stays anchored.
      const k=Math.max(failure,clamp((age-.23)/.62,0,1));
      if(k===1&&!panel.userData.landed)hit('metal',panel.position.x,panel.position.z);
      panel.userData.landed=k===1;
      const lift=clamp(age/.23,0,1)*(1-k)*(.46+.23*stress*Math.sin(9*t+x));
      const drift=k*(4+limit*.09);
      panel.position.set(x-Math.sign(x)*(w*.5-1)+drift*Math.cos(direction),
        1.57+(height+.21)*(1-k*k)+9*k*(1-k)+lift*.5,
        z+depth*.5-.5+drift*Math.sin(direction));
      panel.rotation.set(lift+k*Math.PI*2,direction*k,Math.PI*k);
      if(land&&!wholeCity){
        base.updateMatrix();roof.updateMatrix();canopy?.updateMatrix();
      }
    }
    if(land&&!wholeCity)updateBuildingDetails();
    if(streetDebris){
      streetDebris.count=debrisCount;
      streetDebris.visible=land&&debrisCount>0;
      if(debrisCount)streetDebris.instanceMatrix.needsUpdate=true;
    }
    for(;used<chips.length;used++)chips[used].visible=false;
    scraps.forEach((obj,i)=>{
      const light=i%4!==0;
      obj.visible=land&&v.wind>(light?12:26)+i*.15;
      if(!obj.visible)return;
      const f=wrap(i*.618+t*(light?.42:.26),1);
      const along=f*45-22,across=i%27-13+Math.sin(t*3+i);
      obj.scale.set(light?.09+.023*(i%5):.27+.063*(i%5),light?.031:.032,light?.10:.24);
      obj.position.set(along*dx-across*dz,1.65+(light?1+i%6:1.6)*Math.sin(f*Math.PI),along*dz+across*dx-12);
      obj.rotation.set(t*4+i,i+t,t*2);
    });
    scene.background.setHex(0xc1dfed).lerp(new T.Color(0x455569),stress);
    water.day.value=day+.22*(1-day)*v.overlap;
    const wet=clamp(v.rain/24,0,1);
    const cloud=clamp(.45*stress+v.rain/40,0,1);
    streetSurfaceKit.update(pilot?Math.max(wet,Math.min(.48,basin*1.7)):wet,pilot);
    vehicle.setWet(wet,day,cloud);detail?.setWet(wet,day,cloud);
    lamps.emissiveIntensity=2*(1-day)+cloud;
    zones.forEach((zone,i)=>{
      zone.power=districtPower(m.follow?v.peak:v.gridStress,v.pond,zone.bend,i);
      zone.bulb.emissiveIntensity=zone.power*(2.7*(1-day)+cloud);
      const glow=zone.power*Math.max(0,1-1.4*day);
      const lit=land&&glow>.025&&m.theater.quality!=='low';
      zone.pool.visible=lit;
      zone.halo.visible=lit;
      zone.pool.opacity=glow*(.21+.14*wet);
      zone.halo.opacity=glow*(.32+.20*wet);
    });
    if(pilot)junction.update((side,end)=>zones[zoneAt(side,end>0?1:2)].power,t,day,wet);
    for(const {base} of roofs){
      const power=zones[base.userData.zone].power;
      base.material.roughness=.49-.31*wet;
      base.material.emissive.setRGB(.9,.77,.64).multiplyScalar((1-day+.42*cloud*day)*power);
    }
    m.splash=0;
    breakers.forEach((mist,i)=>{
      const x=i%27*3-39,age=wrap(t*.84+i*.381,1);
      mist.visible=m.coast&&!reduced&&waves>.15&&(i<27||m.theater.quality!=='low');
      if(!mist.visible)return;
      const impact=clamp((surface(x,3.5)+sea.position.y-.55)*.76,0,1);
      const plume=impact*Math.sin(age*Math.PI);
      m.splash=Math.max(m.splash,plume);
      mist.position.set(x+dx*age*4,1.4+age*(2+impact*3),3.6+dz*age*2);
      mist.scale.set(3+age*(5+4*v.overlap),1+age*(4+5*v.overlap),1);
      mist.material.opacity=plume*(.14+.57*day+.24*v.overlap*(1-day));
    });
    const squall=wet*clamp((v.wind-12)/32,0,1)*(1-.85*v.eye);
    const surge=clamp(.38+.45*gust+.25*Math.sin(t*.84),0,1);
    const curtain=Math.max(v.overlap*wet,squall*(.6+.4*surge));
    sheets.forEach((sheet,i)=>{
      sheet.visible=!reduced&&curtain>.03&&(i<9||m.theater.quality!=='low');
      if(!sheet.visible)return;
      const age=wrap(i*.618+t*(.05+.003*v.wind),1);
      const along=age*90-45,side=wrap(i*17,59)-29;
      const lift=Math.sin(age*Math.PI);
      sheet.position.set(dx*along-dz*side,1.9+lift*(1+i%4),dz*along+dx*side-(pilot?18:10));
      sheet.scale.set(12+lift*14,2+lift*(3+i%5+(i%3===0?14:0)),1);
      sheet.material.opacity=curtain*lift*(.18+.19*day)*(pilot?.66+.64*lift:1);
    });
    ambient.intensity=.35+.59*day;
    scene.background.lerp(new T.Color(0x86bfea),v.eye*.65).lerp(new T.Color(0x14253e),1-day);
    scene.fog.color.copy(scene.background);scene.fog.density=.004+.009*stress;sun.intensity=(.1+.9*day)*(1.7-stress*.97+v.eye*.3);
    for(const material of materials.values()){
      if(material.map){
        
        material.roughness=.49-.31*wet;
        const power=1-clamp(((m.follow?v.peak:v.gridStress)-material.userData.outage)/3,0,1);
        material.emissive.setRGB(.9,.77,.64).multiplyScalar((1-day+.42*cloud*day)*power);
      }
    }
    sun.intensity*=1-.48*cloud;
    ambient.intensity*=1-.23*cloud;
    scene.fog.density+=cloud*.006+gust*clamp(v.rain/30,0,1)*.009;
    scene.fog.density+=squall*(.019+.048*surge);
    scud.children.forEach((p,i)=>{
      const distance=wrap(i*137+t*2,460)-230,side=i*79%440-220;
      p.position.set(dx*distance-dz*side,49+i%8*4-23*cloud,dz*distance+dx*side);
      p.material.color.setScalar((.88-cloud*.78+i%5*.023)*(.15+.85*day));
      p.material.opacity=(.09+.15*cloud)*(1-Math.pow(distance/230,6));
    });
    wall.scale.setScalar(210);wall.position.y=35;wall.rotation.y=t*.023;
    wall.children.forEach(p=>p.material.opacity=(.21+stress*.36)*(.16+.84*day)*(1-v.eye*.8));

    const skyline=m.region&&m.cam===0;
    const portrait=renderer.domElement.width<renderer.domElement.height;
    const views=[skyline?[4,14,portrait?58:49]:[32,24,42],[0,4.4,1],[-18,6,26],[0,22,45],[0,9,15],[0,33,55]];
    m.shotHour=m.heldShot??m.hour;
    const delta=m.shotHour-m.peakTime;
    const directing=m.auto&&m.cam===0&&!reduced;
    const sweep=directing?Math.tanh(delta/5):0;
    const indoors=m.cam===6;
    const [x,baseY,z]=wholeCity?[13,portrait?235:139,portrait?114:85]:indoors?[3,17,8]:views[m.cam]||views[0];
    const angle=m.angle+sweep*.32+(m.cam===3?v.dir:m.cam===5?.62*Math.sin(t*.048):0);
    const y=directing?8+25*sweep*sweep:baseY;
    const shore=Math.min(1,v.terrain*2);
    city.position.z=-165*(1-shore)**2;
    const targetZ=wholeCity?-43:14-26*shore;
    const offsetZ=Math.max(12,z)+shore*(z+12-Math.max(12,z));
    const closeup=directing?Math.exp(-((delta/2.8)**2)):0;
    camera.fov=62-10*closeup;
    camera.aspect=renderer.domElement.width/renderer.domElement.height;camera.updateProjectionMatrix();
    camera.position.set((x*Math.cos(angle)+offsetZ*Math.sin(angle))*m.zoom,y, targetZ+(offsetZ*Math.cos(angle)-x*Math.sin(angle))*m.zoom);
    water.origin.value.set(camera.position.x,-camera.position.z);
    m.pan=-.75*Math.cos(v.dir+angle+Math.atan2(x,offsetZ));
    camera.lookAt(0,wholeCity?2:skyline?(sh.visible?12:8):1+4*shore,targetZ);
    if(m.cam===4)camera.lookAt(camera.position.x,155,camera.position.z-5);
    if(indoors&&!reduced)camera.rotateZ(.0016*gust*stress*Math.sin(t*26));
    dome.position.copy(camera.position);
    sky.layers.value=m.theater.quality==='low'?6:12;
    sky.time.value=t;sky.day.value=day;
    sky.cover.value=cloud;sky.eye.value=v.eye;sky.citySky.value=+land;
    const now=performance.now()/1000;
    if(!reduced&&m.play&&v.rain>14&&now>(m.nextFlash??0)){
      m.nextFlash=now+8+Math.abs(Math.sin(t))*9;
      m.flashTime=now;
    }
    const pulse=m.play&&!reduced?Math.exp(-7*(now-(m.flashTime??-100))):0;
    water.flash.value=sky.flash.value=pulse;ambient.intensity+=pulse*.7;
    scene.fog.color.lerp(new T.Color(0xc4d9fa),pulse*.4);
    if(skyline||m.cam===5)scene.fog.density*=.53+.16*wet;
    if(indoors)scene.fog.density*=.47;
    if(land&&m.cam===1)scene.fog.density*=.68;
    if(pilot&&(m.cam===1||indoors))scene.fog.density*=.78;
    if(wholeCity){
      scene.fog.density=Math.min(.003,scene.fog.density*.34);
      city.visible=sh.visible=tokyo.visible=junction.group.visible=boat.visible=false;
    }
    const veil=wet*(.55+.25*Math.sin(t*.83)+.2*Math.sin(t*1.37));
    scene.fog.color.lerp(new T.Color(0x657683),veil*day*.6);
    streetWater.fogDensity.value=scene.fog.density;
    sun.intensity*=1-.34*veil;
    ambient.intensity*=1-.15*veil;
    rain.position.copy(camera.position);
    const pos=rain.geometry.attributes.position;
    rain.frustumCulled=false;
    m.driftX+=m.motionStep*stress*1.6*dx;
    m.driftZ+=m.motionStep*stress*1.6*dz;
    for(let j=0;j<drops.length;j+=6){
      const speed=8+j%11*.5;
      const x=wrap(drops[j]+speed*m.driftX,36)-18,z=wrap(drops[j+2]+speed*m.driftZ,36)-18;
      const y=wrap(drops[j+1]-t*speed,20)-10;
      pos.setXYZ(j/3,x,y,z);
      const streak=.52+speed*.052;
      pos.setXYZ(j/3+1,x+dx*stress*.76*streak,y-.47*streak,z+dz*stress*.76*streak);
    }
    pos.needsUpdate=true;
    rain.material.opacity=reduced?0:Math.min(.64,v.rain*.016*(.85+.5*gust)+squall*.24*surge)*(.48+.52*day);
    const shadow=renderer.shadowMap.enabled;
    renderer.shadowMap.enabled=land;
    lens.visible=!wholeCity&&(indoors||wet>.05&&!reduced&&m.theater.quality!=='low');
    lens.material.uniforms.room.value.set(+indoors,zones[4].power*(1-.68*day),m.pan*stress,0);
    lens.material.uniforms.weather.value.set(renderer.domElement.width,renderer.domElement.height,t,wet);
    const street=land&&flood.visible&&m.cam===1;
    const reflective=!wholeCity&&(street||m.coast&&sea.visible)&&m.theater.quality!=='low'&&m.cam!==4;
    water.reflected.value=reflective&&!street?1:0;
    streetWater.reflected.value=reflective&&street?1:0;
    if(reflective&&(!m.play||reduced||mirrorStreet!==street||mirrorData!==m.data||mirrorCam!==m.cam||Math.abs(t-mirrorTime)>=(m.theater.ratio<1.2?.18:.1))){
      mirrorData=m.data;mirrorCam=m.cam;mirrorTime=t;
      mirrorStreet=street;
      const level=street?(pilot?ROAD_LEVEL+.018+basin:flood.position.y):sea.position.y;
      mirror.copy(camera);
      mirror.position.y=2*level-camera.position.y;
      camera.getWorldDirection(direction);direction.y*=-1;
      mirror.lookAt(direction.add(mirror.position));mirror.updateMatrixWorld();
      water.mirrorVP.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
      const target=renderer.getRenderTarget(),planes=renderer.clippingPlanes,showLens=lens.visible;
      const showSea=sea.visible,showFlood=flood.visible;
      try{
        clip[0].constant=-level;
        renderer.clippingPlanes=clip;
        flood.visible=sea.visible=rain.visible=lens.visible=false;
        renderer.shadowMap.enabled=false;
        renderer.setRenderTarget(reflection);renderer.render(scene,mirror);
      }finally{
        renderer.setRenderTarget(target);renderer.clippingPlanes=planes;
        renderer.shadowMap.enabled=land;
        flood.visible=showFlood;sea.visible=showSea;rain.visible=true;lens.visible=showLens;
      }
    }
    renderer.render(scene,camera);
    m.impacts=hits.map(({kind,x,z})=>{
      const p=new T.Vector3(x,3,z+city.position.z).applyMatrix4(camera.matrixWorldInverse);
      const distance=p.length();
      return {kind,distance,pan:p.x/Math.max(1,distance)};
    });
    renderer.shadowMap.enabled=shadow;
    m.cityGeometry={fineCars,vehiclesDamaged,vehiclesLost,dust:land?dustSettled:0,ash:land&&ashField.visible?ashMaterial.opacity:0,
      sidewalk:land?detailSet?.sidewalk||0:0,planters:land?detailSet?.planters||0:0,
      balconies:land&&balconies?.visible?detailSet.balconies:0};
    return {trees:land?fallen:0,roofs:land?broken:0,windows:land?windowsBroken:0,snapped:land?snapped:0,
      collapsed:land?collapsed:0,citywide,
      street:{total:land?streetTotal:0,damaged:land?streetDamaged:0,collapsed:land?collapsed:0,debris:land?debrisCount:0},
      vehicles:{damaged:land?vehiclesDamaged:0,lost:land?vehiclesLost:0,total:land?cars.length:0}};
  };
}
