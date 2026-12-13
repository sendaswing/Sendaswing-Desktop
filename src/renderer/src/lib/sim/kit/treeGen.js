// GENERATED from src/renderer/public/sim-labs/trees/index.html by tools/sim-labs/build-kits.mjs.
// Do not edit: change the lab, then rerun the script.
/* eslint-disable */
import * as THREE from 'three'
const V3=THREE.Vector3, UP=new V3(0,1,0), D2R=Math.PI/180;
const DEF={colHulls:2,lean:.03,gnarl:.3,crown:.25,leader:.8,branches:12,angle:50,length:.35,droop:.15,sub:5,shape:.5,density:1.4,leafSize:1.5,weep:0,hue:0,bright:1,autumn:0,barkB:1};
const SP=(o)=>({...DEF,...o});
const SPECIES={
 oak:   SP({name:'Oak',kind:'broad',leaf:'oak',bark:'bark012',height:14,girth:.42,lean:.05,gnarl:.5,crown:.28,leader:.55,branches:11,angle:62,length:.5,droop:.2,sub:5,shape:.62,density:1.6,leafSize:1.7}),
 maple: SP({name:'Maple',kind:'broad',leaf:'maple',bark:'bark001',height:15,girth:.34,crown:.25,leader:.75,branches:14,angle:48,length:.4,droop:.1,sub:5,shape:.5,density:1.5,leafSize:1.6}),
 linden:SP({name:'Linden',kind:'broad',leaf:'linden',bark:'bark009',height:16,girth:.32,lean:.02,gnarl:.2,crown:.2,leader:.9,branches:18,angle:58,length:.32,droop:.3,sub:4,shape:.35,density:1.5,leafSize:1.5}),
 birch: SP({name:'Birch',kind:'broad',leaf:'birch',bark:'birch',height:15,girth:.2,lean:.05,gnarl:.25,crown:.3,leader:.95,branches:22,angle:40,length:.25,droop:.4,sub:4,shape:.3,density:2.1,leafSize:1.3}),
 sycamore:SP({name:'Sycamore',kind:'broad',leaf:'sweetgum',bark:'bark_platanus',height:20,girth:.45,gnarl:.35,crown:.3,leader:.7,branches:14,angle:55,length:.4,droop:.15,sub:5,shape:.55,density:1.5,leafSize:1.7}),
 willow:SP({name:'Willow',kind:'broad',leaf:'willow',bark:'bark_willow',height:12,girth:.45,gnarl:.4,crown:.3,leader:.5,branches:12,angle:55,length:.45,droop:.2,sub:7,shape:.55,density:1.6,leafSize:1.8,weep:.85}),
 poplar:SP({name:'Poplar',kind:'broad',leaf:'poplar',bark:'bark004',height:22,girth:.3,lean:.02,gnarl:.15,crown:.1,leader:.95,branches:34,angle:26,length:.2,droop:0,sub:4,shape:.45,density:2.2,leafSize:1.6}),
 aspen: SP({name:'Aspen',kind:'broad',leaf:'aspen',bark:'birch',height:16,girth:.18,lean:.02,gnarl:.2,crown:.45,leader:.95,branches:18,angle:38,length:.2,droop:.1,sub:4,shape:.4,density:2.1,leafSize:1.3,barkB:.85}),
 acacia:SP({name:'Acacia',kind:'broad',leaf:'acacia',bark:'bark007',height:8,girth:.24,lean:.12,gnarl:.6,crown:.45,leader:.5,branches:7,angle:50,length:.62,droop:-.15,sub:6,shape:.95,density:1.3,leafSize:1.5,hue:.01}),
 mesquite:SP({name:'Mesquite',kind:'broad',leaf:'mesquite',bark:'bark006',height:5,girth:.18,lean:.2,gnarl:.8,crown:.15,leader:.35,branches:9,angle:60,length:.7,droop:.25,sub:6,shape:.8,density:1.4,leafSize:1.5}),
 olive: SP({name:'Olive',kind:'broad',leaf:'olive',bark:'bark015',height:6,girth:.32,lean:.15,gnarl:.85,crown:.35,leader:.5,branches:8,angle:55,length:.5,droop:.1,sub:6,shape:.6,density:1.6,leafSize:1.3,hue:-.02,bright:.95}),
 tropical:SP({name:'Tropical',kind:'broad',leaf:'tropical',bark:'bark009',height:10,girth:.3,gnarl:.4,crown:.35,leader:.6,branches:12,angle:55,length:.45,droop:.2,sub:5,shape:.65,density:1.5,leafSize:1.8}),
 island:SP({name:'Island tree',kind:'broad',leaf:'island',bark:'japanese_zelkova_bark',height:9,girth:.3,lean:.15,gnarl:.6,crown:.3,leader:.5,branches:9,angle:60,length:.55,droop:.1,sub:6,shape:.85,density:1.5,leafSize:1.7}),
 pine:  SP({name:'Pine',kind:'conifer',leaf:'longpine',bark:'pine_bark',height:20,girth:.3,lean:.04,gnarl:.35,crown:.5,leader:1,branches:16,angle:72,length:.27,droop:.1,sub:5,shape:.75,density:1.6,leafSize:1.8,bright:1.15}),
 spruce:SP({name:'Spruce',kind:'conifer',leaf:'needle',bark:'bark014',height:18,girth:.28,lean:0,gnarl:.1,crown:.05,leader:1,branches:20,angle:95,length:.24,droop:.45,sub:6,shape:.08,density:1.2,leafSize:1.3,hue:-.01,bright:1.1,barkB:.9}),
 fir:   SP({name:'Fir',kind:'conifer',leaf:'fir',bark:'bark014',height:22,girth:.3,lean:0,gnarl:.1,crown:.1,leader:1,branches:24,angle:88,length:.2,droop:.3,sub:6,shape:.05,density:1.4,leafSize:1.4,bright:1.1}),
 cypress:SP({name:'Cypress',kind:'conifer',leaf:'fir',bark:'chinese_cedar_bark',height:16,girth:.25,lean:.01,gnarl:.1,crown:.03,leader:1,branches:30,angle:28,length:.06,droop:0,sub:3,shape:.45,density:1.6,leafSize:1.3,bright:1.35}),
 palm:  SP({name:'Palm',kind:'palm',leaf:'frond',bark:'palm_tree_bark',height:11,girth:.17,lean:.2,gnarl:.3,crown:0,leader:1,branches:16,angle:55,length:.36,droop:.6,sub:0,shape:.5}),
 cactus:SP({name:'Cactus',kind:'cactus',leaf:'',bark:'cactus',height:7,girth:.3,lean:.02,gnarl:.1,crown:.3,leader:1,branches:3,angle:90,length:.3,droop:0,sub:0})
};
const LEAVES=[{"id": "oak", "name": "Oak", "group": "Green broadleaf"}, {"id": "maple", "name": "Maple", "group": "Green broadleaf"}, {"id": "round", "name": "Cottonwood", "group": "Green broadleaf"}, {"id": "poplar", "name": "Poplar", "group": "Green broadleaf"}, {"id": "acacia", "name": "Acacia", "group": "Green broadleaf"}, {"id": "birch", "name": "Birch", "group": "Green broadleaf"}, {"id": "linden", "name": "Linden", "group": "Green broadleaf"}, {"id": "hornbeam", "name": "Hornbeam", "group": "Green broadleaf"}, {"id": "elm", "name": "Elm", "group": "Green broadleaf"}, {"id": "aspen", "name": "Aspen", "group": "Green broadleaf"}, {"id": "magnolia", "name": "Magnolia", "group": "Green broadleaf"}, {"id": "lilac", "name": "Lilac", "group": "Green broadleaf"}, {"id": "sweetgum", "name": "Sweetgum", "group": "Green broadleaf"}, {"id": "olive", "name": "Olive", "group": "Green broadleaf"}, {"id": "willow", "name": "Willow strands", "group": "Green broadleaf"}, {"id": "ivy", "name": "Ivy", "group": "Green broadleaf"}, {"id": "maple_fall", "name": "Maple, autumn", "group": "Autumn"}, {"id": "maple_mix", "name": "Maple, autumn mix", "group": "Autumn"}, {"id": "maple_yellow", "name": "Maple, yellow", "group": "Autumn"}, {"id": "oak_fall", "name": "Oak, autumn", "group": "Autumn"}, {"id": "redoak_fall", "name": "Red oak, autumn", "group": "Autumn"}, {"id": "beech_yellow", "name": "Beech, yellow", "group": "Autumn"}, {"id": "beech_orange", "name": "Beech, orange", "group": "Autumn"}, {"id": "beech_brown", "name": "Beech, brown", "group": "Autumn"}, {"id": "copper_beech", "name": "Copper beech", "group": "Autumn"}, {"id": "elm_fall", "name": "Elm, autumn", "group": "Autumn"}, {"id": "needle", "name": "Spruce needles", "group": "Needles"}, {"id": "fir", "name": "Fir twigs", "group": "Needles"}, {"id": "longpine", "name": "Long-needle pine", "group": "Needles"}, {"id": "tropical", "name": "Tropical (pachira)", "group": "Tropical and desert"}, {"id": "island", "name": "Island tree", "group": "Tropical and desert"}, {"id": "mesquite", "name": "Mesquite (fern-leaf)", "group": "Tropical and desert"}, {"id": "frond", "name": "Palm frond (drawn)", "group": "Tropical and desert"}];
const BARKS=[{"id": "bark001", "name": "Forest brown", "group": "ambientCG"}, {"id": "bark002", "name": "Dark smooth", "group": "ambientCG"}, {"id": "bark003", "name": "Dark smooth 2", "group": "ambientCG"}, {"id": "bark004", "name": "Light smooth", "group": "ambientCG"}, {"id": "bark005", "name": "Pale smooth", "group": "ambientCG"}, {"id": "bark006", "name": "Dark brown", "group": "ambientCG"}, {"id": "bark007", "name": "Light rough", "group": "ambientCG"}, {"id": "bark008", "name": "Mossy brown", "group": "ambientCG"}, {"id": "bark009", "name": "Smooth grey", "group": "ambientCG"}, {"id": "bark010", "name": "Rough green", "group": "ambientCG"}, {"id": "bark011", "name": "Grey moss", "group": "ambientCG"}, {"id": "bark012", "name": "Oak", "group": "ambientCG"}, {"id": "bark013", "name": "Green moss", "group": "ambientCG"}, {"id": "bark014", "name": "Fir", "group": "ambientCG"}, {"id": "bark015", "name": "Layered old", "group": "ambientCG"}, {"id": "bark016", "name": "Mossy", "group": "ambientCG"}, {"id": "bark_bluegum", "name": "Bark bluegum", "group": "Poly Haven"}, {"id": "bark_brown_01", "name": "Bark brown 01", "group": "Poly Haven"}, {"id": "bark_brown_02", "name": "Bark brown 02", "group": "Poly Haven"}, {"id": "bark_platanus", "name": "Bark platanus", "group": "Poly Haven"}, {"id": "bark_willow_02", "name": "Bark willow 02", "group": "Poly Haven"}, {"id": "bark_willow", "name": "Bark willow", "group": "Poly Haven"}, {"id": "chinese_cedar_bark", "name": "Chinese cedar bark", "group": "Poly Haven"}, {"id": "chinese_hackberry_bark", "name": "Chinese hackberry bark", "group": "Poly Haven"}, {"id": "eucalyptus_bark", "name": "Eucalyptus bark", "group": "Poly Haven"}, {"id": "japanese_camphor_bark", "name": "Japanese camphor bark", "group": "Poly Haven"}, {"id": "japanese_cedar_bark", "name": "Japanese cedar bark", "group": "Poly Haven"}, {"id": "japanese_hackberry_bark", "name": "Japanese hackberry bark", "group": "Poly Haven"}, {"id": "japanese_sycamore", "name": "Japanese sycamore", "group": "Poly Haven"}, {"id": "japanese_zelkova_bark", "name": "Japanese zelkova bark", "group": "Poly Haven"}, {"id": "jolcham_oak_bark_01", "name": "Jolcham oak bark 01", "group": "Poly Haven"}, {"id": "knotted_pine_bark", "name": "Knotted pine bark", "group": "Poly Haven"}, {"id": "metasequoia_bark", "name": "Metasequoia bark", "group": "Poly Haven"}, {"id": "palm_bark", "name": "Palm bark", "group": "Poly Haven"}, {"id": "palm_tree_bark", "name": "Palm tree bark", "group": "Poly Haven"}, {"id": "pine_bark", "name": "Pine bark", "group": "Poly Haven"}, {"id": "sakura_bark", "name": "Sakura bark", "group": "Poly Haven"}, {"id": "tree_bark_03", "name": "Tree bark 03", "group": "Poly Haven"}, {"id": "trident_maple_bark", "name": "Trident maple bark", "group": "Poly Haven"}, {"id": "birch", "name": "Birch (white)", "group": "Generated"}, {"id": "cactus", "name": "Cactus skin", "group": "Generated"}, {"id": "palmrings", "name": "Palm rings (generated)", "group": "Generated"}];
const BIOMES={parkland:['oak','maple','linden','birch','sycamore','willow','cypress'],plains:['poplar','oak','aspen','willow','acacia'],mountain:['spruce','fir','pine','aspen','birch'],desert:['acacia','mesquite','olive','palm','cactus'],islands:['palm','tropical','island','cypress']};
const SHAPE=[['height','Height',3,35,.5,'m'],['girth','Trunk radius',.06,.9,.01,'m'],['lean','Lean',0,.6,.01],['gnarl','Gnarl',0,1,.01],['crown','Crown starts at',0,.8,.01,'%'],['leader','Trunk runs to',.3,1,.01,'%'],['branches','Branches',3,40,1],['angle','Branch angle',10,115,1,'°'],['length','Branch length',.06,.8,.01,'×H'],['droop','Droop',-.4,1,.01],['sub','Sub-branches',0,10,1],['shape','Canopy: cone → round → umbrella',0,1,.01],['density','Leaf density',.2,2.5,.05],['leafSize','Leaf card size',.4,3,.05,'m'],['weep','Weeping',0,1,.01]];
const COLOUR=[['hue','Leaf hue',-.15,.15,.005],['bright','Leaf brightness',.5,1.6,.01],['autumn','Autumn',0,1,.01],['barkB','Bark brightness',.4,1.6,.01]];
const LABELS={conifer:{branches:'Branch whorls',sub:'Branches per whorl',length:'Branch length'},palm:{branches:'Fronds',length:'Frond length',angle:'Frond spread'},cactus:{branches:'Arms',length:'Arm length',crown:'Arms start at'}};
const HIDE={conifer:['leader','weep'],palm:['leader','sub','crown','shape','density','leafSize','weep'],cactus:['leader','sub','shape','density','leafSize','weep','angle','droop','gnarl']};

// ---------- RNG ----------
function rng(seed){let a=(seed*2654435761)>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

// ---------- skeleton ----------
function sample(b,t){const n=b.pts.length-1,f=Math.min(n-1e-6,Math.max(0,t*n)),i=Math.floor(f),k=f-i;
 return{pos:b.pts[i].clone().lerp(b.pts[i+1],k),rad:b.rad[i]+(b.rad[i+1]-b.rad[i])*k,dir:b.pts[i+1].clone().sub(b.pts[i]).normalize()}}
function perp(d){return Math.abs(d.y)<.95?new V3().crossVectors(d,UP).normalize():new V3(1,0,0)}
function spin(d,az,ang){const p=perp(d).applyAxisAngle(d,az);return d.clone().multiplyScalar(Math.cos(ang)).addScaledVector(p,Math.sin(ang)).normalize()}
function envelope(s,t){const cone=1-.85*t,round=.3+.7*Math.sin(Math.PI*(.15+.85*t)),umb=.45+.55*Math.pow(t,.6);return s<.5?cone+(round-cone)*s*2:round+(umb-round)*(s-.5)*2}

function grow(p,seed){
 const R=rng(seed+1),r=(a,b)=>a+(b-a)*R(),H=p.height;
 const S={branches:[],cards:[],fronds:[],kind:p.kind};
 const la=r(0,6.283),lean=new V3(Math.cos(la),0,Math.sin(la)),wob=r(0,9);
 const limb=(start,dir,len,r0,level,segs,trop)=>{
  const pts=[start.clone()],rad=[r0];let d=dir.clone(),pos=start.clone();
  for(let i=1;i<=segs;i++){const t=i/segs;
   d.addScaledVector(UP,trop/segs);d.x+=r(-1,1)*p.gnarl*.35;d.y+=r(-1,1)*p.gnarl*.2;d.z+=r(-1,1)*p.gnarl*.35;d.normalize();
   pos=pos.clone().addScaledVector(d,len/segs);pts.push(pos);rad.push(Math.max(.006,r0*(1-.82*t)))}
  const b={pts,rad,level,len};S.branches.push(b);return b};
 // (par, at, br, t, root below say what hangs off what: only the Ultra trees read them)
 // trunk
 const tLen=H*(p.kind==='broad'?p.leader:p.kind==='conifer'?.97:1),tSegs=p.kind==='palm'||p.kind==='cactus'?16:12;
 {const pts=[],rad=[];let pos=new V3();
  for(let i=0;i<=tSegs;i++){const t=i/tSegs;pts.push(pos.clone());
   let rr=p.kind==='cactus'?p.girth*(1+.12*Math.exp(-t*10))*(t>.88?Math.max(.12,Math.sqrt(1-((t-.88)/.12)**2)):1):p.kind==='palm'?p.girth*(1+.55*Math.exp(-t*14))*(1-.15*t):p.girth*(1+.5*Math.exp(-t*12))*(p.kind==='conifer'?(1-.95*t):(1-.55*t));
   rad.push(Math.max(.02,rr));
   const d=UP.clone().addScaledVector(lean,p.kind==='palm'?p.lean*2.2*(1-t):p.lean);
   d.x+=Math.sin(t*5+wob)*p.gnarl*.18;d.z+=Math.cos(t*4.3+wob*1.7)*p.gnarl*.18;
   pos=pos.clone().addScaledVector(d.normalize(),tLen/tSegs)}
  S.branches.push({pts,rad,level:0,len:tLen})}
 const trunk=S.branches[0],top=trunk.pts[trunk.pts.length-1];
 if(p.kind==='broad'){
  const n=Math.round(p.branches),L1=[];
  for(let k=0;k<n;k++){const tc=n<2?.5:k/(n-1);
   const h=(p.crown+(p.leader-p.crown)*tc+r(-.03,.03))/p.leader;
   const root=Math.min(.97,Math.max(.04,h)),at=sample(trunk,root);
   const len=p.length*H*envelope(p.shape,tc)*r(.75,1.15);
   const d=spin(at.dir,k*2.39996+r(-.4,.4),p.angle*D2R*(1-.3*tc)*r(.85,1.15));
   const b=limb(at.pos,d,len,Math.min(at.rad*.85,at.rad*.4+len*.03),1,6,(.3-p.droop)*1.3);b.root=root;L1.push(b)}
  if(p.leader<.93){const m=3+Math.round(R()*2);
   for(let k=0;k<m;k++){const d=spin(trunk.pts[tSegs].clone().sub(trunk.pts[tSegs-1]).normalize(),k*6.283/m+r(-.3,.3),r(25,45)*D2R*(1+p.shape*.8));
    const len=p.length*H*r(.7,.95)*(.6+.5*p.shape);L1.push(limb(top,d,len,trunk.rad[tSegs]*.75,1,6,(.35-p.droop)*1.2))}}
  const term=[];
  for(const b of L1){term.push(b);const m=Math.round(p.sub*Math.min(1.5,Math.max(.4,b.len/(H*.25))));
   for(let j=0;j<m;j++){const t=r(.25,.95),at=sample(b,t);let d=spin(at.dir,r(0,6.283),r(30,55)*D2R);if(d.y<-.25)d.y=-d.y*.5,d.normalize();
    const q=limb(at.pos,d,b.len*((1-t)*r(.45,.8)+.18)*(1+p.weep*1.3),at.rad*.6,2,p.weep>.3?5:3,(.25-p.droop)-p.weep*4.5);q.par=b;q.at=t;term.push(q)}}
  const cc=new V3(0,H*(p.crown+1)/2,0);
  for(const b of term){const cnt=Math.round(p.density*b.len/(p.leafSize*.55))+1;
   for(let c=0;c<cnt;c++){const bt=r(b.level===1?.55:.3,1),at=sample(b,bt);
    const out=at.pos.clone().sub(cc).normalize();
    const up=at.dir.clone().multiplyScalar(.6).addScaledVector(out,.6).add(new V3(r(-.5,.5),r(-.2,.6),r(-.5,.5))).normalize().lerp(new V3(r(-.15,.15),-1,r(-.15,.15)),p.weep).normalize();
    const side=new V3(r(-1,1),r(-1,1),r(-1,1)).cross(up).normalize();
    S.cards.push({pos:at.pos,up,side,size:p.leafSize*r(.75,1.2),v:R(),br:b,t:bt})}}
 } else if(p.kind==='conifer'){
  const n=Math.round(p.branches),per=Math.max(2,Math.round(p.sub));
  for(let w=0;w<n;w++){const tc=n<2?.5:w/(n-1),h=p.crown+(.97-p.crown)*tc+r(-.01,.01);
   const at=sample(trunk,h);const env=envelope(p.shape*.9,tc)*(1-.75*Math.pow(tc,3));
   for(let k=0;k<per;k++){const len=(p.length*H*env+.25)*r(.8,1.1);
    const d=spin(UP,k*6.283/per+w*1.1+r(-.3,.3),p.angle*D2R*(1-.25*tc)*r(.9,1.1));
    const b=limb(at.pos,d,len,Math.max(.012,at.rad*.35),1,4,(.15-p.droop)*1.5);b.root=h;
    const cnt=Math.round(p.density*b.len/(p.leafSize*.45))+1;
    for(let c=0;c<cnt;c++){const t=.12+.88*(c+R()*.6)/cnt,a=sample(b,Math.min(1,t));
     const up=a.dir.clone().addScaledVector(UP,.12).normalize();
     const side=new V3().crossVectors(up,UP).normalize().applyAxisAngle(up,r(-.45,.45));
     const sz=Math.min(p.leafSize,b.len*.55+.45)*r(.8,1.1);
     S.cards.push({pos:a.pos.clone().addScaledVector(up,-sz*.15),up,side,size:sz,v:R(),br:b,t});
     if(R()<.5)S.cards.push({pos:a.pos.clone().addScaledVector(up,-sz*.15),up,side:side.clone().applyAxisAngle(up,1.1),size:sz*.85,v:R(),br:b,t})}}}
  for(let k=0;k<3;k++){const ang=k*Math.PI/3;S.cards.push({pos:trunk.pts[tSegs-2].clone(),up:UP.clone(),side:new V3(Math.cos(ang),0,Math.sin(ang)),size:p.leafSize*.9,v:R()})}
 } else if(p.kind==='cactus'){
  const n=Math.round(p.branches);
  for(let k=0;k<n;k++){const at=sample(trunk,Math.min(.8,p.crown+r(0,.3))),az=k*2.39996+r(-.5,.5),out=new V3(Math.cos(az),0,Math.sin(az));
   const r0=p.girth*r(.6,.8),rr=p.girth*r(1.3,1.9),st=at.pos.clone().addScaledVector(out,at.rad*.4),pts=[],rad=[];
   for(let i=0;i<=5;i++){const th=i/5*Math.PI/2;pts.push(st.clone().addScaledVector(UP,rr*(1-Math.cos(th))).addScaledVector(out,rr*Math.sin(th)));rad.push(r0)}
   const L=p.length*H*r(.6,1.1),top=pts[pts.length-1];
   for(let i=1;i<=6;i++){const t=i/6;pts.push(top.clone().addScaledVector(UP,L*t).addScaledVector(out,Math.sin(t*3+k)*p.gnarl*.2));rad.push(t>.75?r0*Math.max(.15,Math.sqrt(1-((t-.75)/.25)**2)):r0)}
   S.branches.push({pts,rad,level:1,len:L})}
 } else {
  const n=Math.round(p.branches);
  for(let k=0;k<n;k++){const f=k/(n-1||1),dead=f>.86;
   const el=(18+(p.angle+30)*Math.pow(f,.8)+r(-8,8))*D2R,az=k*2.39996+r(-.2,.2);
   let d=new V3(Math.sin(el)*Math.cos(az),Math.cos(el),Math.sin(el)*Math.sin(az));
   const len=p.length*H*r(.85,1.1)*(f<.12?.7:1),segs=8,pts=[top.clone()];let pos=top.clone();
   for(let i=1;i<=segs;i++){d.addScaledVector(UP,-p.droop*(dead?3.2:2.2)/segs).normalize();pos=pos.clone().addScaledVector(d,len/segs);pts.push(pos)}
   S.fronds.push({pts,width:len*.5,dead,v:R()})}
 }
 return S;
}

// ---------- geometry ----------
function tube(pts,rad,rs,A,tw){
 const base=A.P.length/3,T=new V3(),B=new V3();let nrm=null,v=0;
 const uRep=Math.max(1,Math.round(2*Math.PI*rad[0]/tw));
 for(let i=0;i<pts.length;i++){
  T.subVectors(pts[Math.min(pts.length-1,i+1)],pts[Math.max(0,i-1)]).normalize();
  if(!nrm)nrm=perp(T).clone();else nrm.addScaledVector(T,-nrm.dot(T)).normalize();
  B.crossVectors(T,nrm);if(i>0)v+=pts[i].distanceTo(pts[i-1])/tw;
  for(let j=0;j<=rs;j++){const a=j/rs*6.2832,c=Math.cos(a),s=Math.sin(a);
   const nx=nrm.x*c+B.x*s,ny=nrm.y*c+B.y*s,nz=nrm.z*c+B.z*s;
   A.P.push(pts[i].x+nx*rad[i],pts[i].y+ny*rad[i],pts[i].z+nz*rad[i]);A.N.push(nx,ny,nz);A.U.push(j/rs*uRep,v)}}
 for(let i=0;i<pts.length-1;i++)for(let j=0;j<rs;j++){const a=base+i*(rs+1)+j,b=a+rs+1;A.I.push(a,a+1,b,a+1,b+1,b)}
}
function geom(A,col){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(A.P,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(A.N,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(A.U,2));if(col)g.setAttribute('color',new THREE.Float32BufferAttribute(A.C,3));if(A.W)g.setAttribute('wind',windAttr(A.W));g.setIndex(A.I);g.computeBoundingSphere();return g}
// Wind: one layout for every tree, so full, lite and close-up trees move together (layout and shader
// adapted from ProcThreeTree, https://github.com/SamG-Coder/ProcThreeTree, src/wind.js + src/leaf-wind.js,
// Copyright (c) 2026 SamG-Coder and contributors, MIT, see THIRD_PARTY_NOTICES.md). Four bytes a vertex:
// how far out on its limb it sits (0 trunk, 1 tip), the limb's own rhythm, how loose it is (0 wood, 1 leaf
// tip), and the leaf's size in metres (1 at most).
function windAttr(W){const a=new Uint8Array(W.length);for(let i=0;i<W.length;i++)a[i]=Math.max(0,Math.min(255,Math.round(W[i]*255)));return new THREE.BufferAttribute(a,4,true)}
// (branch, how far along it) -> [swing, rhythm]. Numbered in skeleton order, so every build of a tree agrees.
function limbWind(S){const M=new Map();let nb=0;const at=(b,t)=>{if(b.level===0)return[0,0];let w=M.get(b);
  if(!w){const up=b.par?at(b.par,b.at||0):[0,(++nb*.37)%1];w=[up[0],up[1],b.level===1?.55:.3];M.set(b,w)}return[Math.min(1,w[0]+w[2]*t*t),w[1]]};
 for(const b of S.branches)at(b,0);return S.kind==='cactus'?(b,t)=>b.level?[t*.06,.3]:[0,0]:at}
function buildBark(S,lod,wind){
 const A={P:[],N:[],U:[],I:[]},W=wind&&limbWind(S),RS=S.kind==='cactus'?(lod?[8,6]:[14,10]):lod?[6,4,3]:[S.kind==='palm'?12:10,6,4];
 for(const b of S.branches){if(lod&&b.level>=2)continue;
  let pts=b.pts,rad=b.rad;if(lod&&pts.length>4){const k=pts.map((_,i)=>i).filter(i=>i%2===0||i===pts.length-1);pts=k.map(i=>b.pts[i]);rad=k.map(i=>b.rad[i])}
  tube(pts,rad,RS[b.level],A,S.kind==='palm'?.9:S.kind==='cactus'?.8:1.3);
  if(W){A.W||=[];for(let i=0;i<pts.length;i++){const w=W(b,i/(pts.length-1));for(let j=0;j<=RS[b.level];j++)A.W.push(w[0],w[1],0,0)}}}
 return geom(A)}
function leafColor(v,shade,p){const a=p.autumn*(.5+.5*Math.abs(Math.sin(v*40)));const c=new THREE.Color(1,1,1);
 if(a>0){const t=new THREE.Color().setRGB(1,v<.5?.62:.92,v<.5?.5:.55);c.lerp(t,a)}
 const k=shade*(.85+.3*((v*7.3)%1));return c.multiplyScalar(k)}
function buildLeaves(S,lod,p,wind){
 const A={P:[],N:[],U:[],I:[],C:[]},W=wind&&limbWind(S);if(wind)A.W=[];
 if(S.kind==='palm'){
  const cen=S.fronds.length?S.fronds[0].pts[0]:new V3();let fi=0;
  for(const f of S.fronds){const ph=(++fi*.37)%1,step=lod?2:1,base=A.P.length/3;let rows=0;
   for(let i=0;i<f.pts.length;i+=step){const a=f.pts[Math.max(0,i-1)],b=f.pts[Math.min(f.pts.length-1,i+1)];
    const t=b.clone().sub(a).normalize(),side=perp(t),nr=new V3().crossVectors(side,t).normalize(),w=f.width,fold=w*.16,P=f.pts[i];
    const out=P.clone().sub(cen).setY(0).normalize(),n=nr.clone().addScaledVector(out,.5).normalize(),vv=i/(f.pts.length-1);
    for(const [k,u] of [[-1,0],[0,.5],[1,1]]){const q=P.clone().addScaledVector(side,k*w/2).addScaledVector(nr,k?-fold:0);A.P.push(q.x,q.y,q.z);A.N.push(n.x,n.y,n.z);A.U.push(u,vv);
     const c=f.dead?new THREE.Color(.95,.7,.42):leafColor(f.v,1,p);A.C.push(c.r,c.g,c.b);if(wind)A.W.push(vv*vv*.9,ph,k?.8:0,.35)}rows++}
   for(let r=0;r<rows-1;r++){const L=base+r*3,C=L+1,Rr=L+2,L2=L+3,C2=L+4,R2=L+5;A.I.push(L,C,C2,L,C2,L2,C,Rr,R2,C,R2,C2)}}
  return geom(A,true)}
 if(!S.cards.length)return geom(A,true);
 const cards=lod?S.cards.filter((_,i)=>i%2===0):S.cards,grow=lod?1.38:1;
 const bb=new THREE.Box3();for(const c of S.cards)bb.expandByPoint(c.pos);const cen=bb.getCenter(new V3()),ext=bb.getSize(new V3()).multiplyScalar(.5).addScalar(.01);
 for(const c of cards){const s=c.size*grow,base=A.P.length/3;
  const rel=new V3((c.pos.x-cen.x)/ext.x,(c.pos.y-cen.y)/ext.y,(c.pos.z-cen.z)/ext.z);
  const depth=Math.min(1,rel.length()),out=(S.kind==='conifer'?new V3(c.pos.x-cen.x,Math.hypot(c.pos.x-cen.x,c.pos.z-cen.z)*.6+.15,c.pos.z-cen.z):c.pos.clone().sub(cen)).normalize();
  const fn=new V3().crossVectors(c.side,c.up).normalize(),n=out.clone().multiplyScalar(.85).addScaledVector(fn,fn.dot(out)>=0?.25:-.25).normalize();
  const shade=S.kind==='conifer'?(.85+.15*depth)*(.9+.1*(rel.y+1)/2):(.66+.34*depth)*(.86+.14*(rel.y+1)/2),col=leafColor(c.v,shade,p);
  const q=[[-.5,0,0,0],[.5,0,1,0],[.5,1,1,1],[-.5,1,0,1]],w=W&&(c.br?W(c.br,c.t||0):[.1,0]);
  for(const [x,y,u,v] of q){const P=c.pos.clone().addScaledVector(c.side,x*s).addScaledVector(c.up,y*s);A.P.push(P.x,P.y,P.z);A.N.push(n.x,n.y,n.z);A.U.push(u,v);A.C.push(col.r,col.g,col.b);if(w)A.W.push(Math.min(1,w[0]+.2*y),w[1],y,s)}
  A.I.push(base,base+1,base+2,base,base+2,base+3)}
 return geom(A,true)}

// ---------- Ultra ("hero") trees (Dec 12 2026, Brendan: "the eye draws quality from how the trees look") ----------
// The same skeleton as the normal tree, so the two swap without a jump: rounder limbs, a root flare, a
// shoot under every leaf card with many small leaf sprays on it, shade baked from the canopy's own
// density, and a wind weight per vertex. Only the Ultra tier builds these, for the trees up close.
// Vertex data is packed (8-bit) to keep a 40-60k triangle tree to about 3 MB. Colour is stored halved.
const HERO_LEAVES=6800;
const heroArr=()=>({P:[],N:[],U:[],C:[],W:[],I:[]});
function heroGeom(A){const g=new THREE.BufferGeometry(),b8=(a,s)=>{const o=new Int8Array(a.length);for(let i=0;i<a.length;i++)o[i]=Math.max(-127,Math.min(127,Math.round(a[i]*s)));return o},u8=(a,s)=>{const o=new Uint8Array(a.length);for(let i=0;i<a.length;i++)o[i]=Math.max(0,Math.min(255,Math.round(a[i]*s)));return o};
 g.setAttribute('position',new THREE.Float32BufferAttribute(A.P,3));g.setAttribute('normal',new THREE.BufferAttribute(b8(A.N,127),3,true));g.setAttribute('uv',new THREE.Float32BufferAttribute(A.U,2));
 g.setAttribute('color',new THREE.BufferAttribute(u8(A.C,127.5),3,true));g.setAttribute('wind',windAttr(A.W));g.setIndex(A.I);g.computeBoundingSphere();return g}
// Smooth curve through the limb's points (Catmull-Rom), k steps per piece.
function smoothLimb(pts,rad,k){const n=pts.length-1,P=[],R=[],at=i=>pts[Math.max(0,Math.min(n,i))];
 for(let i=0;i<n;i++)for(let j=0;j<k;j++){const t=j/k,t2=t*t,t3=t2*t,a=at(i-1),b=at(i),c=at(i+1),d=at(i+2),f=(x)=>.5*(2*b[x]+(c[x]-a[x])*t+(2*a[x]-5*b[x]+4*c[x]-d[x])*t2+(3*b[x]-a[x]-3*c[x]+d[x])*t3);
  P.push(new V3(f('x'),f('y'),f('z')));R.push(rad[i]+(rad[i+1]-rad[i])*t)}
 P.push(pts[n].clone());R.push(rad[n]);return{pts:P,rad:R}}
// A tube whose radius can change round the limb (roots, ribs, lumps), with real surface normals.
// `spare` = empty rows at its foot, for fitJoint to fill. Returns its first vertex.
function heroTube(pts,rad,rs,A,tw,shape,wind,shade,spare=0){const base=A.P.length/3,n=pts.length,T=new V3(),B=new V3(),G=[];let nrm=null,v=0;
 const uRep=Math.max(1,Math.round(2*Math.PI*rad[Math.min(n-1,shape?Math.floor(n*.3):0)]/tw)),V=[];
 for(let i=0;i<n;i++){T.subVectors(pts[Math.min(n-1,i+1)],pts[Math.max(0,i-1)]).normalize();
  if(!nrm)nrm=perp(T).clone();else nrm.addScaledVector(T,-nrm.dot(T)).normalize();B.crossVectors(T,nrm);if(i>0)v+=pts[i].distanceTo(pts[i-1])/tw;V.push(v);const row=[];
  for(let j=0;j<rs;j++){const a=j/rs*6.28318,c=Math.cos(a),s=Math.sin(a),r=rad[i]*(shape?shape(a,pts[i].y,i/(n-1),uRep):1);row.push(new V3(pts[i].x+(nrm.x*c+B.x*s)*r,pts[i].y+(nrm.y*c+B.y*s)*r,pts[i].z+(nrm.z*c+B.z*s)*r))}G.push(row)}
 const du=new V3(),dv=new V3(),N=new V3();
 for(let i=0;i<spare*(rs+1);i++){A.P.push(0,0,0);A.N.push(0,1,0);A.U.push(0,0);A.C.push(1,1,1);A.W.push(0,0,0,0)}
 for(let i=0;i<n;i++){const t=i/(n-1),w=wind(t),sh=shade?shade(pts[i],t):1;for(let j=0;j<=rs;j++){const q=G[i][j%rs];
  du.subVectors(G[i][(j+1)%rs],G[i][(j+rs-1)%rs]);dv.subVectors(G[Math.min(n-1,i+1)][j%rs],G[Math.max(0,i-1)][j%rs]);N.crossVectors(du,dv).normalize();if(!(N.lengthSq()>.5))N.copy(q).sub(pts[i]).normalize();
  if(N.dot(du.copy(q).sub(pts[i]))<0)N.negate();
  A.P.push(q.x,q.y,q.z);A.N.push(N.x,N.y,N.z);A.U.push(j/rs*uRep,V[i]);A.C.push(sh,sh,sh);A.W.push(w[0],w[1],0,0)}}
 for(let i=0;i<n-1+spare;i++)for(let j=0;j<rs;j++){const a=base+i*(rs+1)+j,b=a+rs+1;A.I.push(a,a+1,b,a+1,b+1,b)}
 return base}
// Joints (Dec 13 2026): a main limb grows out of the trunk's bark instead of poking through it. Its first
// rows are bent from the trunk's own surface into the limb. Adapted from ProcThreeTree
// (https://github.com/SamG-Coder/ProcThreeTree), src/junction.js and the collar in src/grow.js,
// Copyright (c) 2026 SamG-Coder and contributors, MIT, see THIRD_PARTY_NOTICES.md. Changed here: our trunk's
// rows and triangles, and wind weights; the bark picture isn't blended across the joint.
const JOINT_ROWS=5,smooth01=(t,a,b)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x)};
// Where the limb `pts` leaves the trunk `T` ({pts, rs, base, A}) at trunk row `row`; null = leave it as it is.
function findJoint(T,row,pts,radius){const{pts:path,rs,A,base}=T,i=Math.round(row);if(i<1||i>=path.length-1)return null;
 const tan=path[i+1].clone().sub(path[i-1]).normalize(),radial=s=>new V3().fromArray(A.P,3*(base+i*(rs+1)+s)).sub(path[i]);
 const x=radial(0),R=(x.length()+radial(rs/2).length()+radial(rs/4).length()+radial(rs*3/4).length())/4;if(radius>.95*R||radius<.06*R)return null;
 x.normalize();const y=tan.clone().cross(x).normalize();
 for(let k=1;k<=(pts.length-1)*.6;k++){const d=pts[k].clone().sub(pts[0]),out=d.clone().addScaledVector(tan,-d.dot(tan));if(out.length()<R+1.3*radius)continue;
  out.normalize();d.normalize();const sine=d.dot(out);if(sine<.27)return null;
  const rise=d.dot(tan)/sine,pitch=path[i+1].distanceTo(path[i-1])/2,centre=row+R*rise/pitch;if(centre+1.7*radius/(pitch*sine)>=path.length-1)return null;
  const angle=Math.atan2(out.dot(y),out.dot(x)),across=tan.clone().cross(out);
  // a point round the limb -> the trunk row and column it grows from
  return{k,d,foot:o=>{const up=o.dot(tan)-rise*o.dot(out),bend=Math.asin(Math.max(-.96,Math.min(.96,1.47*o.dot(across)/R)));
   return[Math.max(0,Math.min(path.length-1.001,centre+(up*(up<0?1.68:1.38)-rise*R*(1-Math.cos(bend)))/pitch)),(angle+bend)*rs/6.28318]}}}
 return null}
// The trunk's surface at a fractional row and column, on the very triangles heroTube draws.
function onTrunk({A,rs,base},row,col){col-=rs*Math.floor(col/rs);const a=base+Math.floor(row)*(rs+1)+Math.min(rs-1,Math.floor(col)),u=col%1,v=row%1,far=u+v>1;
 const c=far?a+rs+2:a,w=far?u+v-1:1-u-v,wu=far?1-v:u,wv=far?1-u:v,get=X=>new V3(...[0,1,2].map(i=>X[c*3+i]*w+X[(a+1)*3+i]*wu+X[(a+rs+1)*3+i]*wv));
 return{pos:get(A.P),normal:get(A.N).normalize(),tint:get(A.C)}}
function fitJoint(T,{k,d,foot},start,rs,pts,tw){const A=T.A,rows=k+JOINT_ROWS,P=new V3(),N=new V3();
 for(let s=0;s<=rs;s++){const end=start+rows*(rs+1)+s,tip=new V3().fromArray(A.P,3*end),o=tip.clone().sub(pts[k]),g=onTrunk(T,...foot(o)),nr=new V3().fromArray(A.N,3*end),tint=new V3().fromArray(A.C,3*end),wt=A.W[end*4],ph=A.W[end*4+1];
  // start just under the bark, leave along it, then turn into the limb; its ring k stays where it was
  const R=o.length(),root=g.pos.clone().addScaledVector(g.normal,-.09*R),a=g.pos.clone().lerp(tip,.57);a.addScaledVector(g.normal,-a.clone().sub(g.pos).dot(g.normal)+.09*R);
  const len=tip.distanceTo(root),b=tip.clone().addScaledVector(d,-Math.min(.38*len,1.22*R));
  for(let j=0;j<rows;j++){const id=start+j*(rs+1)+s,t=j/rows,f=1-t,w=smooth01(t,.12,.93);
   P.copy(root).multiplyScalar(f*f*f).addScaledVector(a,3*t*f*f).addScaledVector(b,3*t*t*f).addScaledVector(tip,t*t*t).toArray(A.P,id*3);
   N.copy(g.normal).lerp(nr,w).normalize().toArray(A.N,id*3);N.copy(g.tint).lerp(tint,w).toArray(A.C,id*3);
   A.U[id*2]=A.U[end*2];A.U[id*2+1]=A.U[end*2+1]-f*len/tw;A.W[id*4]=wt*t*t;A.W[id*4+1]=ph}}}
// How much leaf sits between a point and the open sky: leaf area in a coarse grid, walked outwards.
function canopyShade(S){const bb=new THREE.Box3();for(const c of S.cards)bb.expandByPoint(c.pos);bb.expandByScalar(.8);const sz=bb.getSize(new V3()),cell=Math.max(.5,Math.max(sz.x,sz.y,sz.z)/18),nx=Math.ceil(sz.x/cell)+1,ny=Math.ceil(sz.y/cell)+1,nz=Math.ceil(sz.z/cell)+1,F=new Float32Array(nx*ny*nz);
 const ix=p=>{const x=Math.floor((p.x-bb.min.x)/cell),y=Math.floor((p.y-bb.min.y)/cell),z=Math.floor((p.z-bb.min.z)/cell);return x<0||y<0||z<0||x>=nx||y>=ny||z>=nz?-1:(z*ny+y)*nx+x},q=new V3();
 for(const c of S.cards){q.copy(c.pos).addScaledVector(c.up,c.size*.5);const i=ix(q);if(i>=0)F[i]+=c.size*c.size*.45/(cell*cell)}
 const cen=bb.getCenter(new V3()),dirs=[new V3(0,1,0),new V3(),new V3()];
 return p=>{dirs[1].copy(p).sub(cen);dirs[1].y=Math.max(dirs[1].y,0)+.1;dirs[1].normalize();dirs[2].copy(dirs[1]).setY(0).normalize();let best=0;
  for(const d of dirs){let s=0;for(let k=1;k<=7;k++){const i=ix(q.copy(p).addScaledVector(d,k*cell*.9));if(i<0)break;s+=F[i]}best+=Math.exp(-s*.42)}return best/3}}
// Returns {bark,leaf}: one tree, drawn with heroBark and heroLeaf below.
function buildHero(S,p,seed){const R=rng(seed+4242),r=(a,b)=>a+(b-a)*R(),BA=heroArr(),LA=heroArr(),H=p.height,trunk=S.branches[0],nz=[r(0,6),r(0,6),r(0,6),r(0,6)];
 const roots=4+Math.floor(R()*3),girth=trunk.rad[Math.min(3,trunk.rad.length-1)],fl=S.kind==='broad'?1.15:.75,rp=Array.from({length:roots},(_,k)=>[k/roots*6.28318+r(-.35,.35),r(.55,1.1),r(5,9)]);
 const lump=(a,y)=>1+.045*Math.sin(a*3+y*1.3+nz[0])+.035*Math.sin(a*5-y*2.1+nz[1])+.02*Math.sin(a*9+y*4.7+nz[2]);
 const trunkShape=(a,y)=>{const k=Math.exp(-Math.max(0,y)/(girth*1.9));let s=0;if(k>.01)for(const [ra,h,w] of rp){const d=Math.cos(a-ra);if(d>0)s+=h*Math.pow(d,w)}return lump(a,y)*(1+fl*k*(.12+s))};
 const shade=S.cards.length?canopyShade(S):()=>1,barkSh=q=>.5+.5*shade(q);
 const windOf=limbWind(S);
 if(S.kind==='palm'){
  const s=smoothLimb(trunk.pts,trunk.rad,5);s.pts.unshift(s.pts[0].clone().setY(-.6));s.rad.unshift(s.rad[0]);
  heroTube(s.pts,s.rad,20,BA,.9,(a,y)=>1+.035*Math.abs(Math.sin(y*9.5))+.25*Math.exp(-Math.max(0,y)/.3),()=>[0,0],(q)=>.75+.25*Math.min(1,(H-q.y)/1.2+.2));
  const O=[.23,.5,.2];let fi=0;
  for(const f of S.fronds){fi++;const ph=(fi*.37)%1,c=smoothLimb(f.pts,f.pts.map((_,i)=>.045*(1-.85*i/(f.pts.length-1))+.006),3),n=c.pts.length-1,tint=leafColor(f.v,1,p);
   {const A0=LA.P.length/3;heroTube(c.pts,c.rad,4,LA,9,null,t=>[t*t*.9,ph]);for(let i=A0;i<LA.P.length/3;i++){LA.U[i*2]=.5;LA.U[i*2+1]=.5;const k=f.dead?1:.8;LA.C[i*3]=k;LA.C[i*3+1]=k*(f.dead?.85:1.05);LA.C[i*3+2]=k*.8}}
   const m=58,L0=f.width*.62;
   for(let k=0;k<m;k++)for(const sd of [-1,1]){const t=.1+.89*(k+R()*.5)/m,x=t*n,i=Math.min(n-1,Math.floor(x)),o=c.pts[i].clone().lerp(c.pts[i+1],x-i),T=c.pts[i+1].clone().sub(c.pts[i]).normalize(),sv=perp(T).multiplyScalar(sd),up=new V3().crossVectors(sv,T).multiplyScalar(sd).normalize();if(up.y<0&&!f.dead)up.negate();
    const len=L0*Math.pow(Math.sin(Math.PI*Math.min(1,.12+t*.86)),.6)*r(.85,1.1),sweep=.35+.75*t,d=sv.clone().multiplyScalar(Math.cos(sweep)).addScaledVector(T,Math.sin(sweep)).addScaledVector(up,f.dead?-.5:.28).normalize();
    const w=.03+.012*R(),b=LA.P.length/3,pos=o.clone(),dr=f.dead?1.6:.75,lum=r(.75,1.2)*(f.dead?1:1),across=T.clone().multiplyScalar(w);
    for(let j=0;j<=4;j++){const u=j/4,ww=(1-u)*(.55+1.3*Math.min(u*3,1))*.75,nn=up.clone().addScaledVector(d,.2).normalize(),q=[pos.clone().addScaledVector(across,-ww),pos.clone().addScaledVector(across,ww)];
     for(const v of (j<4?q:[pos.clone()])){LA.P.push(v.x,v.y,v.z);LA.N.push(nn.x,nn.y,nn.z);LA.U.push(.5,.5);const g=lum*(.75+.35*u);f.dead?LA.C.push(g*.8,g*.62,g*.55):LA.C.push(O[0]*g*tint.r*(1+u*.4),O[1]*g*tint.g,O[2]*g*tint.b);LA.W.push(Math.min(1,t*t*.9+.05*u),ph,u,.35)}
     d.addScaledVector(UP,-dr/4*(.5+u)).normalize();pos.addScaledVector(d,len/4)}
    for(let j=0;j<3;j++){const a=b+j*2;LA.I.push(a,a+1,a+2,a+1,a+3,a+2)}LA.I.push(b+6,b+7,b+8)}}
  return{bark:heroGeom(BA),leaf:heroGeom(LA)}}
 if(S.kind==='cactus'){for(const b of S.branches){const s=smoothLimb(b.pts,b.rad,4);if(!b.level){s.pts.unshift(s.pts[0].clone().setY(-.5));s.rad.unshift(s.rad[0])}
   heroTube(s.pts,s.rad,b.level?64:96,BA,.8,(a,y,t,u)=>1+.085*Math.cos(a*u*4)+.012*Math.sin(y*7+a*2),t=>windOf(b,t),null)}
  return{bark:heroGeom(BA),leaf:heroGeom(LA)}}
 // trunk and limbs
 // a weeping tree's crown: its own cards all hang, which leaves the top bare
 const cards=S.cards.slice();if((p.weep||0)>.3)for(const b of S.branches)if(b.level===1)for(let i=0;i<16;i++){const t=r(.12,1),at=sample(b,t);cards.push({pos:at.pos,up:new V3(r(-.8,.8),r(-.7,.3),r(-.8,.8)).normalize(),side:new V3(r(-1,1),r(-.3,.3),r(-1,1)).normalize(),size:p.leafSize*r(.35,.65),v:R(),br:b,t,arch:true})}
 const twigs=cards.length,RS=S.kind==='conifer'?[28,5]:[32,10,5];
 let T=null;
 for(const b of S.branches){const s=smoothLimb(b.pts,b.rad,b.level===0?4:b.level===1&&S.kind==='broad'?3:2);
  if(b.level===0){const f=s.pts.slice(0,3);s.pts.splice(0,1,f[0].clone().setY(-.6),f[0].clone(),f[0].clone().lerp(f[1],.35),f[0].clone().lerp(f[1],.7));s.rad.splice(0,1,s.rad[0],s.rad[0],s.rad[0],s.rad[0])}
  // a collar where a limb leaves its parent
  else{const m=s.rad.length-1;for(let i=0;i<=m;i++)s.rad[i]*=1+.28*Math.exp(-i/m*15);for(let i=2;i<s.pts.length-1;i++){const k=s.rad[i]*.5*p.gnarl+.01;s.pts[i].x+=r(-k,k);s.pts[i].y+=r(-k,k);s.pts[i].z+=r(-k,k)}}
  // main limbs are fitted to the trunk (drawn first; 3 extra rows at its root, 4 rows a piece)
  const join=T&&b.root>.05&&b.root<.97?findJoint(T,3+b.root*(trunk.pts.length-1)*4,s.pts,b.rad[0]):null,rs=RS[b.level]||6;
  const at=heroTube(s.pts,s.rad,rs,BA,1.3,b.level===0?trunkShape:b.level===1&&S.kind==='broad'?(a,y,t)=>1+.06*Math.sin(a*3+t*9+nz[3]):null,t=>windOf(b,t),barkSh,join?JOINT_ROWS:0);
  if(b.level===0)T={pts:s.pts,rs,base:at,A:BA};else if(join)fitJoint(T,join,at,rs,s.pts,1.3)}
 // leaves: one shoot per original card, small sprays along it
 const k=Math.max(3,Math.min(26,Math.round(HERO_LEAVES/Math.max(1,twigs)))),con=S.kind==='conifer',f=Math.max(.2,Math.sqrt((con?1.7:1.55)/k)*((p.weep||0)>.3?1.15:1)),tubes=Math.min(1,700/Math.max(1,twigs));
 const bb=new THREE.Box3();for(const c of S.cards)bb.expandByPoint(c.pos);const cen=bb.getCenter(new V3()),fn=new V3(),up=new V3(),side=new V3(),out=new V3(),n=new V3(),q=new V3();
 for(const c of cards){const s=c.size,weep=c.arch?.6:(p.weep||0),wi=c.br?windOf(c.br,c.t||0):[.1,0];
  const L=s*.95,bend=new V3(r(-.25,.25),con?-.18:r(-.2,.12)-weep*.3,r(-.25,.25)),spine=[];for(let i=0;i<=3;i++){const t=i/3;spine.push(c.pos.clone().addScaledVector(c.up,L*t).addScaledVector(bend,L*t*t))}
  if(R()<tubes)heroTube(spine,[.016,.012,.008,.004].map(x=>x*(.6+s*.5)),3,BA,1.3,null,t=>[Math.min(1,wi[0]+.15*t),wi[1]],barkSh);
  const fan=new V3().crossVectors(c.side,c.up).normalize();
  for(let j=0;j<k;j++){const t=j===k-1?.82:(j+R()*.7)/k*.9,x=t*3,i=Math.min(2,Math.floor(x)),o=q.copy(spine[i]).lerp(spine[i+1],x-i),sd=j%2?1:-1,tip=j===k-1;
   const sp=tip?0:(con?r(.7,1.05):r(.5,1.25))*(1-.35*t),az=con?r(-.45,.45):r(-1.5,1.5),lat=side.copy(c.side).multiplyScalar(sd*Math.cos(az)).addScaledVector(fan,Math.sin(az));
   up.copy(c.up).multiplyScalar(Math.cos(sp)).addScaledVector(lat,Math.sin(sp)).addScaledVector(UP,con?-.08:-.12).lerp(new V3(r(-.12,.12),-1,r(-.12,.12)),weep*.8).normalize();
   // sprays sit out from the shoot, so a shoot fills the space its old card covered
   const reach=con?.1:.28,px=o.x+up.x*s*reach*(tip?0:R()),py=o.y+up.y*s*reach*(tip?0:R()),pz=o.z+up.z*s*reach*(tip?0:R());
   fn.copy(con?UP:fan).addScaledVector(new V3(r(-1,1),r(-.4,1),r(-1,1)),con?.45:1).normalize();const sv=new V3().crossVectors(up,fn).normalize();fn.crossVectors(sv,up).normalize();
   const sz=s*f*r(.8,1.25)*(con?1-.3*t:1),P0=new V3(px,py,pz);
   out.copy(P0).sub(cen);if(con)out.y=Math.hypot(out.x,out.z)*.6+.15;out.normalize();if(fn.dot(out)<0)fn.negate();n.copy(out).multiplyScalar(.72).addScaledVector(fn,.5).normalize();
   const ao=shade(P0),v=R(),cl=leafColor(v,(con?.74:.72)+(con?.4:.46)*ao,p),warm=.94+.12*R(),base=LA.P.length/3;
   // two panels folded along the middle, tip bent down
   for(let a=0;a<=1;a++){const vv=a,curl=-.12*vv*sz;for(let b=-1;b<=1;b++){const fold=Math.abs(b)*-.13*sz;
     LA.P.push(P0.x+sv.x*b*.5*sz+up.x*vv*sz+fn.x*(fold+curl),P0.y+sv.y*b*.5*sz+up.y*vv*sz+fn.y*(fold+curl),P0.z+sv.z*b*.5*sz+up.z*vv*sz+fn.z*(fold+curl));
     const nx=n.x+sv.x*b*.3,ny=n.y+sv.y*b*.3,nzz=n.z+sv.z*b*.3,l=Math.hypot(nx,ny,nzz)||1;LA.N.push(nx/l,ny/l,nzz/l);LA.U.push(.5+b*.5,vv);LA.C.push(cl.r*warm,cl.g,cl.b*(2-warm));LA.W.push(Math.min(1,wi[0]+.2*t),wi[1],.35+.65*vv,sz)}}
   for(let b=0;b<2;b++){const m=base+b;LA.I.push(m,m+1,m+3,m+1,m+4,m+3)}}}
 return{bark:heroGeom(BA),leaf:heroGeom(LA)}}


function recolor(L,hue,bright,autumn){const key=[hue,bright,autumn].join();if(L.key===key)return;L.key=key;
 const th=(hue-autumn*.13)*Math.PI*2,c=Math.cos(th),s=Math.sin(th),b=bright*1.18;
 const m=[.299+.701*c+.168*s,.587-.587*c+.330*s,.114-.114*c-.497*s,.299-.299*c-.328*s,.587+.413*c+.035*s,.114-.114*c+.292*s,.299-.3*c+1.25*s,.587-.588*c-1.05*s,.114+.886*c-.203*s].map(x=>x*b);
 const S=L.src.data,o=new ImageData(L.src.width,L.src.height),D=o.data;
 for(let i=0;i<S.length;i+=4){const r=S[i],g=S[i+1],bb=S[i+2];D[i]=m[0]*r+m[1]*g+m[2]*bb;D[i+1]=m[3]*r+m[4]*g+m[5]*bb;D[i+2]=m[6]*r+m[7]*g+m[8]*bb;D[i+3]=S[i+3]}
 L.out.getContext('2d').putImageData(o,0,0);L.tex.needsUpdate=true}


function patchLeaf(m){m.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal = normalize( vNormal );')};return m}
// ---------- Ultra ("hero") materials ----------
// Shared uniforms: time, wind (1 = a 10 mph day) and its direction, tree height; and moss for close-ups.
function windUniforms(){return{uTime:{value:0},uWindK:{value:.6},uWindDir:{value:new THREE.Vector2(.94,.34)},uTreeH:{value:12}}}
function heroUniforms(){return{...windUniforms(),uMossMap:{value:null},uMoss:{value:0},uDepth:{value:1}}}
// The whole tree leans with the gusts, each limb swings on its own rhythm, leaves flutter on top of that.
// (Trunk sway, gusts and flutter from ProcThreeTree's wind.js, see windAttr above; the limb swing is ours.)
const WIND=`
 {
  vec2 wd=uWindDir;float off=0.;
  #ifdef USE_INSTANCING
   off=dot(instanceMatrix[3].xz,vec2(.21,.33));
   wd=vec2(dot(uWindDir,normalize(instanceMatrix[0].xz)),dot(uWindDir,normalize(instanceMatrix[2].xz)));
  #endif
  float hh=clamp(position.y/uTreeH,0.,1.),gust=sin(uTime*1.72+off+dot(position.xz,vec2(.35,.22)));
  transformed.xz+=wd*uWindK*hh*hh*min(1.,uTreeH*.55)*(.084+.112*gust+.047*sin(uTime*2.45+position.y+off));
  float ph=6.283185*wind.y+off,sw=uWindK*wind.x*.075*(.65+.35*sin(uTime*.37+off*.7)+.2*sin(uTime*.83+off));
  transformed+=(vec3(wd.x,0.,wd.y)*(.35+sin(uTime*1.5+ph))+vec3(0.,.6,0.)*sin(uTime*1.9+ph*1.7))*sw;
  float lt=uTime*(6.+wind.y*4.)+ph+dot(position,vec3(7.1,3.3,5.7)),tip=wind.z*wind.z*wind.w*uWindK*.06*(.78+.27*gust);
  transformed+=tip*(normal*(sin(lt)+.34*sin(lt*1.71+ph))+vec3(wd.x,.35,wd.y)*.48*cos(lt));
 }`;
function windVertex(sh,U){Object.assign(sh.uniforms,U);sh.vertexShader='attribute vec4 wind;uniform float uTime,uWindK,uTreeH;uniform vec2 uWindDir;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>'+WIND)}
// Adds the wind to any tree material, after whatever that material already changes.
function windPatch(m,U){const before=m.onBeforeCompile,key=m.customProgramCacheKey();m.onBeforeCompile=function(sh,r){before.call(this,sh,r);windVertex(sh,U)};m.customProgramCacheKey=()=>key+'-treewind';return m}
// What the sun's shadow map draws for a swaying tree, so its shade sways with it.
function windDepth(m,U){return windPatch(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:m.map,alphaTest:m.alphaTest,side:m.side}),U)}
function heroVertex(sh,U){windVertex(sh,U);sh.vertexShader=sh.vertexShader.replace('void main() {','varying float vTreeY;\nvoid main() {\nvTreeY=position.y;').replace('#include <color_vertex>','#include <color_vertex>\n vColor.rgb*=2.;')}
// Light shining through leaves with the sun behind them, full crowns at any distance, and no smeared
// texture on a spray seen edge-on (it fades out instead).
const LEAF_GLOW=`
 #if NUM_DIR_LIGHTS > 0
 {vec3 Ls=directionalLights[0].direction,Vs=normalize(vViewPosition);float back=max(0.,dot(-normal,Ls)),thru=pow(max(0.,dot(-Vs,Ls)),3.);
  outgoingLight+=pow(diffuseColor.rgb,vec3(.85))*vec3(1.15,1.25,.42)*directLight.color*(back*.3+thru*(.35+.5*back))*.55;
  outgoingLight+=diffuseColor.rgb*vec3(1.,1.1,.6)*directionalLights[0].color*.045;}
 #endif
 #include <opaque_fragment>`;
// The cut-out's empty parts are black, which would leave a dark line round every leaf: dividing by the
// coverage takes it out again.
function patchLight(sh){sh.fragmentShader=sh.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal = normalize( vNormal );')
 .replace('#include <map_fragment>','#include <map_fragment>\n#ifdef USE_MAP\n{diffuseColor.rgb/=clamp(sampledDiffuseColor.a,.4,1.);vec2 ts=vec2(textureSize(map,0))*vMapUv;float ml=.5*log2(max(dot(dFdx(ts),dFdx(ts)),dot(dFdy(ts),dFdy(ts))));diffuseColor.a*=1.+max(0.,ml)*.22;vec3 gn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));diffuseColor.a*=smoothstep(.02,.3,abs(dot(gn,normalize(vViewPosition))));}\n#endif')
 .replace('#include <opaque_fragment>',LEAF_GLOW)}
function patchHeroLeaf(m,U){m.onBeforeCompile=sh=>{heroVertex(sh,U);patchLight(sh)};m.customProgramCacheKey=()=>'heroLeaf';return m}
// The normal (full and lite) trees on Ultra: same light through the leaves.
function patchUltraLeaf(m){m.onBeforeCompile=patchLight;m.customProgramCacheKey=()=>'ultraLeaf';return m}
// Bark: the texture's own light and dark used as depth (it shifts as you move), a finer second layer up
// close so it stays sharp at the trunk, darker cracks, and moss creeping up from the roots.
function patchHeroBark(m,U){m.onBeforeCompile=sh=>{heroVertex(sh,U);
 sh.vertexShader=sh.vertexShader.replace('varying float vTreeY;','varying float vTreeY;varying vec3 vObjN;varying vec3 vObjP;').replace('vTreeY=position.y;','vTreeY=position.y;vObjN=normal;vObjP=position;');
 sh.fragmentShader=sh.fragmentShader.replace('void main() {',`uniform sampler2D uMossMap;uniform float uMoss,uDepth;varying float vTreeY;varying vec3 vObjN;varying vec3 vObjP;
  float lumB(vec3 c){return dot(c,vec3(.35,.5,.15));}
  void main() {`)
 .replace('#include <map_fragment>',`
  vec2 buv=vMapUv;float bd=length(vViewPosition),nearK=uDepth*(1.-smoothstep(6.,38.,bd));
  vec3 avgB=textureLod(map,buv,8.).rgb;float avgL=max(.02,lumB(avgB));
  {mat3 TB=getTangentFrame(-vViewPosition,normalize(vNormal),vMapUv);vec3 Vt=normalize(vViewPosition)*TB;vec2 st=Vt.xy/max(.35,abs(Vt.z))*.035*nearK;
   for(int i=0;i<3;i++){float h=clamp(lumB(texture2D(map,buv).rgb)/avgL*.5,0.,1.);buv=vMapUv+st*(h-.6);}}
  vec3 bc=texture2D(map,buv).rgb;vec2 duv=buv*vec2(4.,3.)+.31;
  float det=lumB(texture2D(map,duv).rgb)/avgL;bc*=mix(1.,clamp(det,.45,1.7),.55*nearK);
  float bl=lumB(bc)/avgL;bc*=mix(1.,mix(.55,1.12,smoothstep(.25,1.05,bl)),uDepth);
  float mossW=0.;
  if(uMoss>0.){float pat=.5+.28*sin(vObjP.x*2.3+vObjP.y*1.1)*sin(vObjP.z*2.7-vObjP.y*.7)+.22*sin(vObjP.y*3.1+vObjP.x*5.);
   float top=uMoss*2.6*(.45+.8*pat)*(1.+.5*normalize(vObjN).z);mossW=uMoss*smoothstep(top,top*.15,vTreeY)*smoothstep(.15,.75,pat+.55*(1.-bl)+.4*(1.-smoothstep(0.,top,vTreeY)));
   mossW=max(mossW,uMoss*.8*smoothstep(.55,.95,normalize(vObjN).y)*step(vTreeY,uMoss*9.)*pat);
   vec3 mc=texture2D(uMossMap,vMapUv*1.7).rgb;bc=mix(bc,mc*(.75+.5*bl),clamp(mossW,0.,.95));}
  diffuseColor.rgb*=bc;`)
 .replace('#include <normal_fragment_maps>',`
  {vec3 bn=texture2D(normalMap,buv).xyz*2.-1.;bn.xy+=(texture2D(normalMap,duv).xy*2.-1.)*.8*nearK;bn.xy*=normalScale*(1.-.5*mossW);normal=normalize(tbn*bn);}`)};
 m.customProgramCacheKey=()=>'heroBark';return m}
// How mossy each kind of tree gets at its foot (dry country and palms: none).
const heroMoss=(kind,bark)=>kind==='palm'||kind==='cactus'||/bark00[67]|bark015|birch/.test(bark||'')?0:kind==='conifer'?.55:.7;

export { SPECIES, BIOMES, grow, buildBark, buildLeaves, recolor, patchLeaf, geom, rng, buildHero, heroUniforms, heroMoss, patchHeroLeaf, patchHeroBark, patchUltraLeaf, windUniforms, windPatch, windDepth }
