// GENERATED from src/renderer/public/sim-labs/ground/index.html by tools/sim-labs/build-kits.mjs.
// Do not edit: change the lab, then rerun the script.
/* eslint-disable */
import * as THREE from 'three'
/** One ground kit per texture size (AL colour, NL normal) and texture folder. */
export function createGroundKit(AL, NL, TEX) {
const SUN=new THREE.Vector3(-.45,.62,-.35).normalize();
/* Slots: one per generator surface. Mask channel = slot index (A: 0-3, B: 4-7, C: 8-10). */
const SLOTS=[['fairway','Fairway',2],['green','Green',4],['fringe','Fringe (collar)',3],['tee','Tee',1],['rough','Rough (first cut)',5],['deep','Deep rough / native',6],['bunker','Bunker sand',7],['woods','Under trees',9],['rock','Rock',10],['ob','Out of bounds',0],['bed','Lake bed',8]];
const NS=SLOTS.length;
const SURF2SLOT=[];SLOTS.forEach((s,i)=>SURF2SLOT[s[2]]=i);
// App-today colours (drawHole.ts SURFACE_RGB) per slot.
const APP=[[92,154,70],[146,208,106],[122,186,92],[112,170,86],[62,118,52],[50,94,43],[228,214,164],[42,82,38],[138,136,126],[70,48,44],[58,122,176]];
// Biome presets: per slot [texture, tint, repeat yards, blade height yards, blade share].
const B=(a)=>a.map(([t,c,r,h=0,d=0])=>({t,c,r,h,d}));
const BIOMES=[
 {key:'parkland',id:0,name:'Parkland',sky:[0x7fb0de,0xcfe2ee],water:[0x1d4a5c,0x4f8a7c],slots:B([['grass006','#eef3e2',3.5],['grass008','#e3f0dd',1.6],['grass005','#e8efd8',2.2,.012,.5],['grass008','#e8f0dc',1.8],['grass001','#ffffff',3,.05,1],['grass002','#f4f4ee',3.5,.14,1],['ground093c','#fbf8ef',2.5],['forest_leaves_02','#e6e6e0',4,.04,.25],['ground085','#ffffff',4],['grass001','#f0f0e8',3.5,.14,1],['coast_sand_05','#ffffff',4]])},
 {key:'mountain',id:1,name:'Mountains',sky:[0x6fa4dc,0xd6e6f2],water:[0x173f52,0x3f7d86],slots:B([['grass005','#e4eedc',3.5],['grass008','#dcecdc',1.6],['grass006','#e6eed8',2.2,.012,.5],['grass008','#e8f0dc',1.8],['grass003','#ffffff',3,.05,1],['rocky_terrain_02','#f2f2ea',4,.1,.8],['ground054','#ffffff',2.5],['forest_ground_04','#ffffff',4,.03,.2],['rocky_trail','#ffffff',4],['forest_ground_04','#e8e8e0',4,.03,.3],['coast_sand_05','#ffffff',4]])},
 {key:'plains',id:2,name:'Plains',sky:[0x86b6e2,0xe4e8de],water:[0x2a5260,0x5a8c80],slots:B([['grass007','#f4f0d6',3.5],['grass008','#e6eed6',1.6],['grass006','#eeedd2',2.2,.012,.5],['grass008','#eceed6',1.8],['grass_ground','#ffffff',3.5,.07,1],['withered_grass','#f6eedc',4,.34,.9],['ground054','#ffffff',2.5],['grass004','#ffffff',3.5,.06,.6],['ground085','#ffffff',4],['withered_grass','#eee6d4',4,.34,.9],['coast_sand_05','#ffffff',4]])},
 {key:'islands',id:4,name:'Islands',sky:[0x5fa8e6,0xd8ecf4],water:[0x0f5a78,0x3fb8b0],slots:B([['grass005','#f2f8d8',3.5],['grass008','#e6f2d6',1.6],['grass006','#eef4d6',2.2,.012,.5],['grass008','#ecf2d8',1.8],['grass007','#ffffff',3,.05,1],['leafy_grass','#ffffff',3,.08,.8],['ground093c','#ffffff',2.5],['brown_mud_leaves_01','#ffffff',4,.03,.2],['ground085','#ffffff',4],['coast_sand_01','#ffffff',4],['damp_beach_sand','#ffffff',4]])},
 {key:'desert',id:5,name:'Desert',sky:[0x7fb2e0,0xeadcc4],water:[0x1f4f5e,0x4f9a90],slots:B([['grass006','#eef3e0',3.5],['grass008','#e3f0dd',1.6],['grass005','#e8efd8',2.2,.012,.5],['grass008','#e8f0dc',1.8],['grass004','#ffffff',3,.04,.8],['dry_ground_rocks','#ffffff',4,.12,.06],['sand_01','#ffffff',2.5],['gravelly_sand','#ffffff',4],['rocky_trail','#ffffff',4],['dry_ground_rocks','#ffffff',4,.12,.06],['dry_ground_01','#ffffff',4]])},
];
const OLDDEEP={parkland:'old_native_fescue',mountain:'old_mountains_alpine_meadow',plains:'old_plains_dry_links_fescue',islands:'old_florida_bermuda',desert:'old_florida_sandy_waste'};
function oldSlots(b){const d=OLDDEEP[b.key];const w=b.key==='mountain'?'old_pine_needle_floor':'old_forest_floor';
  return B([['old_fairway','#ffffff',8],['old_green','#ffffff',6],['old_collar_fringe','#ffffff',6,.012,.5],['old_tee_box','#ffffff',6],['old_first_cut','#ffffff',8,.05,1],[d,'#ffffff',10,b.key==='plains'?.34:.14,b.key==='desert'?.06:1],[b.key==='islands'?'old_florida_sandy_waste':'old_bunker_sand','#ffffff',6],[w,'#ffffff',10,.03,.2],['rocky_trail','#ffffff',4],[d,'#e8e8e8',10,.14,1],['coast_sand_05','#ffffff',4]])}


/* ---------- texture arrays ---------- */

const albData=new Uint8Array(AL*AL*4*NS),nrmData=new Uint8Array(NL*NL*4*NS);
const albTex=new THREE.DataArrayTexture(albData,AL,AL,NS);
const nrmTex=new THREE.DataArrayTexture(nrmData,NL,NL,NS);
for(const t of [albTex,nrmTex]){t.format=THREE.RGBAFormat;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8}
const imgCache=new Map();
const cv=document.createElement('canvas'),cx=cv.getContext('2d',{willReadFrequently:true});
function loadImg(src){if(!imgCache.has(src))imgCache.set(src,new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(new Error('missing '+src));i.src=src}));return imgCache.get(src)}
async function pixels(src,size){const i=await loadImg(src);cv.width=cv.height=size;cx.drawImage(i,0,0,size,size);return cx.getImageData(0,0,size,size).data}
const layerOf=new Array(NS).fill(null);
async function setLayer(i,id){
  if(layerOf[i]===id)return;layerOf[i]=id;
  const [a,n]=await Promise.all([pixels(`${TEX}${id}_c.jpg`,AL),pixels(`${TEX}${id}_n.jpg`,NL)]);
  if(layerOf[i]!==id)return;
  albData.set(a,i*AL*AL*4);nrmData.set(n,i*NL*NL*4);
  albTex.needsUpdate=true;nrmTex.needsUpdate=true;
}

/* ---------- shaders ---------- */
const NOISE=`
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.5+vn(p*2.03+7.1)*.3+vn(p*4.1+3.3)*.2;}`;
const MASKS=`
uniform sampler2D uMA,uMB,uMC;uniform vec2 uGrid;uniform float uSharp,uWarp;
void weights(vec2 p,out float w[${NS}]){
  vec2 q=p+(vec2(vn(p*.45),vn(p*.45+17.3))-.5)*uWarp;
  vec2 uv=(q+.5)/uGrid;vec4 a=texture(uMA,uv),b=texture(uMB,uv),c=texture(uMC,uv);
  float m[${NS}];m[0]=a.r;m[1]=a.g;m[2]=a.b;m[3]=a.a;m[4]=b.r;m[5]=b.g;m[6]=b.b;m[7]=b.a;m[8]=c.r;m[9]=c.g;m[10]=c.b;
  float s=0.;for(int i=0;i<${NS};i++){w[i]=pow(max(m[i],0.),uSharp);s+=w[i];}
  s=max(s,1e-5);for(int i=0;i<${NS};i++)w[i]/=s;
}`;
const groundMat=new THREE.ShaderMaterial({
  uniforms:{uMA:{value:null},uMB:{value:null},uMC:{value:null},uMow:{value:new THREE.Vector2(0,1)},uTeeDir:{value:new THREE.Vector2(0,1)},uGrid:{value:new THREE.Vector2(1,1)},uAlb:{value:albTex},uNrm:{value:nrmTex},
    uRep:{value:new Array(NS).fill(3)},uTint:{value:Array.from({length:NS},()=>new THREE.Color(1,1,1))},uFlat:{value:Array.from({length:NS},()=>new THREE.Color())},
    uSun:{value:SUN},uSunCol:{value:new THREE.Color(1.9,1.8,1.6)},uSky:{value:new THREE.Color(.55,.65,.8)},uGnd:{value:new THREE.Color(.25,.24,.18)},
    uFog:{value:new THREE.Color()},uFogR:{value:new THREE.Vector2(500,2400)},uSharp:{value:5},uWarp:{value:.6},uStripeW:{value:6},uStripeK:{value:.16},uGreenW:{value:1.2},uGreenK:{value:.16},uRoughPattern:{value:0},uRoughW:{value:3},uRoughK:{value:.056},
    uPattern:{value:0},uMode:{value:0},uNormK:{value:1},uTime:{value:0}},
  vertexShader:`varying vec3 vW;varying vec3 vN;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=normal;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader:`precision highp float;precision highp sampler2DArray;
  uniform sampler2DArray uAlb,uNrm;uniform vec2 uMow,uTeeDir;uniform float uRep[${NS}];uniform vec3 uTint[${NS}],uFlat[${NS}];
  uniform vec3 uSun,uSunCol,uSky,uGnd,uFog;uniform vec2 uFogR;uniform float uStripeW,uStripeK,uGreenW,uGreenK,uPattern,uRoughPattern,uRoughW,uRoughK,uMode,uNormK;
  varying vec3 vW;varying vec3 vN;
  ${NOISE}${MASKS}
  float band(float x){return clamp((abs(fract(x)-.5)*4.-1.)*6.,-1.,1.);}
  float stripe(vec2 p,vec2 d,float w,vec2 v){vec2 n=vec2(-d.y,d.x);return band(dot(p,n)/w)*-dot(v,d);}
  // Mowing pattern: 0 straight, 1 diamonds, 2 checkerboard, 3 none.
  float mow(vec2 p,vec2 md,vec2 mp,float pat,float w,vec2 v){
    if(pat<.5)return stripe(p,md,w,v);
    if(pat<1.5)return .5*(stripe(p,normalize(md+mp),w,v)+stripe(p,normalize(md-mp),w,v));
    if(pat<2.5)return .5*(stripe(p,md,w,v)+stripe(p,mp,w,v));
    return 0.;}
  void main(){
    vec2 p=vW.xz;float w[${NS}];weights(p,w);
    vec3 V=normalize(cameraPosition-vW);vec3 N0=normalize(vN);
    vec2 v2=V.xz+uSun.xz*.4;v2=normalize(v2+vec2(1e-4));
    vec2 md=normalize(uMow);vec2 mp=vec2(-md.y,md.x);
    vec2 dx=dFdx(p),dy=dFdy(p);
    vec3 alb=vec3(0),nt=vec3(0,0,1);
    float dist=length(cameraPosition-vW);
    if(uMode>.5){for(int i=0;i<${NS};i++)alb+=uFlat[i]*w[i];}
    else{
      // three strongest surfaces only
      int k0=0,k1=0,k2=0;float b0=-1.,b1=-1.,b2=-1.;
      for(int i=0;i<${NS};i++){float x=w[i];if(x>b0){b2=b1;k2=k1;b1=b0;k1=k0;b0=x;k0=i;}else if(x>b1){b2=b1;k2=k1;b1=x;k1=i;}else if(x>b2){b2=x;k2=i;}}
      float tot=b0+max(b1,0.)+max(b2,0.);
      for(int j=0;j<3;j++){
        int k=j==0?k0:j==1?k1:k2;float wk=(j==0?b0:j==1?b1:b2)/tot;if(wk<.01)continue;
        float r=uRep[k];vec2 uv=p/r;
        mat2 R=mat2(.8,-.6,.6,.8);vec2 uv2=R*p/(r*3.7)+.37;
        vec3 c1=textureGrad(uAlb,vec3(uv,float(k)),dx/r,dy/r).rgb,c2=textureGrad(uAlb,vec3(uv2,float(k)),R*dx/(r*3.7),R*dy/(r*3.7)).rgb;
        vec3 c=pow(mix(c1,c2,mix(.12,.42,smoothstep(8.,60.,dist))),vec3(2.2))*pow(uTint[k],vec3(2.2));
        vec3 n=textureGrad(uNrm,vec3(uv,float(k)),dx/r,dy/r).rgb*2.-1.;
        float e=0.;
        if(k==0)e=uStripeK*mow(p,md,mp,uPattern,uStripeW,v2);
        else if(k==1)e=uGreenK*mow(p,md,mp,2.,uGreenW,v2);
        else if(k==3)e=uGreenK*stripe(p,vec2(-uTeeDir.y,uTeeDir.x),1.6,v2);
        else if(k==4)e=uRoughK*mow(p,md,mp,uRoughPattern,uRoughW,v2);
        else if(k==6){float rk=sin(dot(p,mp)*25.+vn(p*.6)*5.);n.xy+=vec2(mp.x,mp.y)*rk*.35;c*=1.+.05*rk;}
        c*=1.+e;
        alb+=c*wk;nt+=(n-vec3(0,0,1))*wk;
      }
      // bunker lip: damp, shaded edge where sand meets grass
      float lip=smoothstep(.15,.5,w[6])*(1.-smoothstep(.55,.95,w[6]));alb*=1.-.28*lip;
      // slow colour drift kills tiling at distance
      float g=fbm(p*.018),g2=fbm(p*.06+11.);
      alb*=.86+.22*g+.08*(g2-.5);
      alb=mix(alb,alb*vec3(1.06,1.,.86),smoothstep(.45,.8,fbm(p*.009+3.))*.5);
    }
    vec3 T=normalize(vec3(1,0,0)-N0*N0.x),Bt=cross(T,N0);
    vec3 N=normalize(T*nt.x*uNormK+Bt*nt.y*uNormK+N0*max(nt.z,.3));
    float grass=1.-w[6]-w[8]-w[10];
    float dif=max(dot(N,uSun),0.);
    vec3 amb=mix(uGnd,uSky,N.y*.5+.5);
    vec3 col=alb*(dif*uSunCol+amb);
    float fr=pow(1.-max(dot(N0,V),0.),5.);
    col+=grass*fr*vec3(.10,.13,.08)*(.6+dif);
    vec3 H=normalize(uSun+V);col+=pow(max(dot(N,H),0.),24.)*.035*uSunCol*(w[0]+w[1]+w[2]);
    col=mix(col,uFog,smoothstep(uFogR.x,uFogR.y,dist));
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`});

const waterMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
  uniforms:{uMC:{value:null},uGrid:groundMat.uniforms.uGrid,uTime:groundMat.uniforms.uTime,uSun:{value:SUN},uDeep:{value:new THREE.Color()},uShal:{value:new THREE.Color()},uTop:{value:new THREE.Color()},uHor:{value:new THREE.Color()},uFog:groundMat.uniforms.uFog,uFogR:groundMat.uniforms.uFogR},
  vertexShader:`varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader:`precision highp float;uniform sampler2D uMC;uniform vec2 uGrid;uniform float uTime;uniform vec3 uSun,uDeep,uShal,uTop,uHor,uFog;uniform vec2 uFogR;varying vec3 vW;
  ${NOISE}
  void main(){vec2 p=vW.xz;float t=uTime;
    float e=.15;vec2 q1=p*.35+vec2(t*.25,t*.1),q2=p*1.1-vec2(t*.15,-t*.32);
    float h0=fbm(q1)+.4*fbm(q2);
    float hx=fbm(q1+vec2(e*.35,0))+.4*fbm(q2+vec2(e*1.1,0)),hz=fbm(q1+vec2(0,e*.35))+.4*fbm(q2+vec2(0,e*1.1));
    vec3 N=normalize(vec3((h0-hx)*2.2,1.,(h0-hz)*2.2));
    vec3 V=normalize(cameraPosition-vW);
    float m=texture(uMC,(p+.5)/uGrid).b;float shore=1.-smoothstep(.35,.95,m);
    vec3 r=reflect(-V,N);vec3 skyc=mix(uHor,uTop,pow(clamp(r.y,0.,1.),.5));
    float fr=.03+.97*pow(1.-max(dot(N,V),0.),5.);
    vec3 base=mix(uDeep,uShal,shore*.85);
    vec3 col=mix(base,skyc,fr)+pow(max(dot(r,uSun),0.),180.)*vec3(2.5,2.3,2.);
    float a=mix(.93,.55,shore*(1.-fr));
    col=mix(col,uFog,smoothstep(uFogR.x,uFogR.y,length(cameraPosition-vW)));
    gl_FragColor=vec4(col,a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`});

/* Blades: one instanced draw. Each instance sits on a world lattice cell near the camera, so blades
   stay put as the camera moves; the masks decide which surface it is on and how tall it grows. */
const bladeMat=new THREE.ShaderMaterial({side:THREE.DoubleSide,
  uniforms:{uMA:groundMat.uniforms.uMA,uMB:groundMat.uniforms.uMB,uMC:groundMat.uniforms.uMC,uGrid:groundMat.uniforms.uGrid,uSharp:groundMat.uniforms.uSharp,uWarp:groundMat.uniforms.uWarp,
    uElev:{value:null},uAlb:{value:albTex},uRep:groundMat.uniforms.uRep,uTint:groundMat.uniforms.uTint,uH:{value:new Array(NS).fill(0)},uD:{value:new Array(NS).fill(0)},
    uCell:{value:.2},uCam:{value:new THREE.Vector2()},uRad:{value:26},uTime:groundMat.uniforms.uTime,uWind:{value:.6},uScale:{value:1},
    uSun:{value:SUN},uSunCol:groundMat.uniforms.uSunCol,uSky:groundMat.uniforms.uSky,uGnd:groundMat.uniforms.uGnd,uFog:groundMat.uniforms.uFog,uFogR:groundMat.uniforms.uFogR},
  vertexShader:`precision highp float;precision highp sampler2DArray;
  uniform sampler2D uElev;uniform sampler2DArray uAlb;uniform float uRep[${NS}];uniform vec3 uTint[${NS}];uniform float uH[${NS}],uD[${NS}];
  uniform float uCell,uRad,uTime,uWind,uScale;uniform vec2 uCam;
  attribute vec2 aLat;varying vec3 vC;varying float vY;varying vec3 vW;
  ${NOISE}${MASKS}
  float elev(vec2 p){vec2 q=clamp(p,vec2(0),uGrid-1.001);ivec2 i=ivec2(floor(q));vec2 f=fract(q);
    float a=texelFetch(uElev,i,0).r,b=texelFetch(uElev,i+ivec2(1,0),0).r,c=texelFetch(uElev,i+ivec2(0,1),0).r,d=texelFetch(uElev,i+ivec2(1,1),0).r;return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
  void main(){
    vec2 cell=floor(uCam/uCell)+aLat;
    float r1=h21(cell),r2=h21(cell+31.7),r3=h21(cell-11.3);
    vec2 base=(cell+vec2(r1,r2))*uCell;
    float d=length(base-uCam);
    float w[${NS}];weights(base,w);
    float h=0.,dens=0.;int top=0;float tb=-1.;
    for(int i=0;i<${NS};i++){h+=w[i]*uH[i];dens+=w[i]*uD[i];if(w[i]>tb){tb=w[i];top=i;}}
    h*=uScale*(.55+.9*r3)*smoothstep(uRad,uRad*.72,d)*(.75+.5*vn(base*.25));
    if(r3>dens||h<.004||base.x<0.||base.y<0.||base.x>uGrid.x-1.||base.y>uGrid.y-1.){gl_Position=vec4(2,2,2,1);return;}
    float a=r1*6.283;vec2 dir=vec2(cos(a),sin(a));vec2 side=vec2(-dir.y,dir.x);
    float y=position.y;float wid=(.006+.005*r2)*(1.+h*1.5);
    float sway=uWind*(sin(uTime*1.7+base.x*.35+base.y*.21)*.5+.55+.25*sin(uTime*3.1+r1*20.));
    vec2 lean=(dir*(.25+.3*r2)+vec2(.8,.3)*sway)*h*y*y;
    vec2 xz=base+side*position.x*wid+lean;
    float g=elev(base);
    vec3 wp=vec3(xz.x,g+y*h*(1.-.25*sway*y),xz.y);
    vW=wp;vY=y;
    float r=uRep[top];vec3 c=textureLod(uAlb,vec3(base/r,float(top)),3.).rgb;
    vC=pow(c,vec3(2.2))*pow(uTint[top],vec3(2.2))*mix(vec3(.95,1.05,.85),vec3(1.15,1.12,.8),r2);
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }`,
  fragmentShader:`precision highp float;uniform vec3 uSun,uSunCol,uSky,uGnd,uFog;uniform vec2 uFogR;varying vec3 vC;varying float vY;varying vec3 vW;
  void main(){float ao=mix(.6,1.25,vY);vec3 col=vC*ao*(uSunCol*.55*max(uSun.y,0.)+mix(uGnd,uSky,.6)*.9);
    col=mix(col,uFog,smoothstep(uFogR.x,uFogR.y,length(cameraPosition-vW)));gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`});

function blur(src,W,Hh,ch){// separable [1,4,6,4,1]/16 over one channel of an RGBA byte array, in place
  const tmp=new Float32Array(W*Hh),k=[1,4,6,4,1];
  for(let y=0;y<Hh;y++)for(let x=0;x<W;x++){let s=0;for(let i=-2;i<=2;i++){const xx=Math.min(W-1,Math.max(0,x+i));s+=src[(y*W+xx)*4+ch]*k[i+2]}tmp[y*W+x]=s/16}
  for(let y=0;y<Hh;y++)for(let x=0;x<W;x++){let s=0;for(let i=-2;i<=2;i++){const yy=Math.min(Hh-1,Math.max(0,y+i));s+=tmp[yy*W+x]*k[i+2]}src[(y*W+x)*4+ch]=Math.round(s/16)}
}
function softField(surf,W,Hh,want,r){// box-blurred 0..1 field of one surface, radius r (cells), for carving
  const f=new Float32Array(W*Hh),t=new Float32Array(W*Hh);
  for(let i=0;i<W*Hh;i++)f[i]=surf[i]===want?1:0;
  for(let pass=0;pass<2;pass++){
    for(let y=0;y<Hh;y++){let s=0;for(let x=-r;x<W+r;x++){const a=x+r<W?f[y*W+x+r]:0,b=x-r-1>=0?f[y*W+x-r-1]:0;s+=a-b;if(x>=0)t[y*W+x]=s/(2*r+1)}}
    for(let x=0;x<W;x++){let s=0;for(let y=-r;y<Hh+r;y++){const a=y+r<Hh?t[(y+r)*W+x]:0,b=y-r-1>=0?t[(y-r-1)*W+x]:0;s+=a-b;if(y>=0)f[y*W+x]=s/(2*r+1)}}
  }return f}


function waterLevel(x,y,W,Hh,surf,el){for(let r=0;r<4;r++)for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const xx=x+dx,yy=y+dy;if(xx>=0&&yy>=0&&xx<W&&yy<Hh&&surf[yy*W+xx]===8)return el[yy*W+xx]/3-.12}return el[Math.min(Hh-1,y)*W+Math.min(W-1,x)]/3-.12}

return { SLOTS, NS, SURF2SLOT, APP, BIOMES, oldSlots, SUN, albTex, nrmTex, setLayer, groundMat, waterMat, bladeMat, blur, softField, waterLevel }
}
