// GENERATED from src/renderer/public/sim-labs/rocks/index.html by tools/sim-labs/build-kits.mjs.
// Do not edit: change the lab, then rerun the script.
/* eslint-disable */
import * as THREE from 'three'
import {mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const V3=THREE.Vector3, UP=new V3(0,1,0), D2R=Math.PI/180;
const MAN={"rocks": [{"id": "rock001", "name": "Flat grey, moss flecks", "group": "Grey stone", "src": "ambientCG", "avg": "#74746c"}, {"id": "rock002", "name": "Flat grey", "group": "Grey stone", "src": "ambientCG", "avg": "#535554"}, {"id": "rock005", "name": "Rough grey", "group": "Grey stone", "src": "ambientCG", "avg": "#747370"}, {"id": "rock010", "name": "Grey cliff", "group": "Grey stone", "src": "ambientCG", "avg": "#4e4e4a"}, {"id": "rock013", "name": "Dark grey cliff", "group": "Grey stone", "src": "ambientCG", "avg": "#404145"}, {"id": "rock014", "name": "Grey cliff, moss", "group": "Grey stone", "src": "ambientCG", "avg": "#3b3b3a"}, {"id": "rock016", "name": "Slate grey", "group": "Grey stone", "src": "ambientCG", "avg": "#4b4a49"}, {"id": "rock022", "name": "Layered grey", "group": "Grey stone", "src": "ambientCG", "avg": "#636361"}, {"id": "rock023", "name": "Cracked grey", "group": "Grey stone", "src": "ambientCG", "avg": "#8c8b89"}, {"id": "rock024", "name": "Smooth grey", "group": "Grey stone", "src": "ambientCG", "avg": "#868681"}, {"id": "rock030", "name": "Granite cliff", "group": "Grey stone", "src": "ambientCG", "avg": "#4f4d46"}, {"id": "rock032", "name": "Fine grey", "group": "Grey stone", "src": "ambientCG", "avg": "#585854"}, {"id": "rock034", "name": "Weathered grey", "group": "Grey stone", "src": "ambientCG", "avg": "#505047"}, {"id": "rock043l", "name": "Speckled granite", "group": "Grey stone", "src": "ambientCG", "avg": "#8d8c83"}, {"id": "rock045", "name": "Jagged grey", "group": "Grey stone", "src": "ambientCG", "avg": "#8b8876"}, {"id": "rock048", "name": "Pitted grey", "group": "Grey stone", "src": "ambientCG", "avg": "#888883"}, {"id": "rock050", "name": "Slate", "group": "Grey stone", "src": "ambientCG", "avg": "#5a5956"}, {"id": "rock058", "name": "Blue slate", "group": "Grey stone", "src": "ambientCG", "avg": "#4e555b"}, {"id": "rock060", "name": "Veined grey", "group": "Grey stone", "src": "ambientCG", "avg": "#605b57"}, {"id": "rock062", "name": "Eroded grey", "group": "Grey stone", "src": "ambientCG", "avg": "#525045"}, {"id": "rock_01", "name": "Fine grey 2", "group": "Grey stone", "src": "Poly Haven", "avg": "#756a5d"}, {"id": "rock_surface", "name": "Grey surface", "group": "Grey stone", "src": "Poly Haven", "avg": "#6f6051"}, {"id": "marble_rock_01", "name": "Cracked marble", "group": "Grey stone", "src": "Poly Haven", "avg": "#978a79"}, {"id": "rock004", "name": "Pale limestone", "group": "Pale limestone", "src": "ambientCG", "avg": "#c0ba97"}, {"id": "rock017", "name": "White cliff", "group": "Pale limestone", "src": "ambientCG", "avg": "#babab6"}, {"id": "rock018", "name": "White cliff 2", "group": "Pale limestone", "src": "ambientCG", "avg": "#babbb7"}, {"id": "rock019", "name": "Chalk bands", "group": "Pale limestone", "src": "ambientCG", "avg": "#b5b6b3"}, {"id": "rock021", "name": "Wet pale", "group": "Pale limestone", "src": "ambientCG", "avg": "#aba996"}, {"id": "rock026", "name": "Limestone crag", "group": "Pale limestone", "src": "ambientCG", "avg": "#a0a09d"}, {"id": "rock027", "name": "Limestone shards", "group": "Pale limestone", "src": "ambientCG", "avg": "#848483"}, {"id": "rock042l", "name": "Beige smooth", "group": "Pale limestone", "src": "ambientCG", "avg": "#9d9380"}, {"id": "rock046l", "name": "Lichen granite", "group": "Pale limestone", "src": "ambientCG", "avg": "#908e7b"}, {"id": "marble_rock_02", "name": "Pale marble", "group": "Pale limestone", "src": "Poly Haven", "avg": "#c6b29a"}, {"id": "rock_boulder_dry", "name": "Dry boulder", "group": "Pale limestone", "src": "Poly Haven", "avg": "#a89b8c"}, {"id": "rock006", "name": "Basalt rough", "group": "Dark and volcanic", "src": "ambientCG", "avg": "#363838"}, {"id": "rock007", "name": "Basalt rough 2", "group": "Dark and volcanic", "src": "ambientCG", "avg": "#47494d"}, {"id": "rock008", "name": "Basalt rough 3", "group": "Dark and volcanic", "src": "ambientCG", "avg": "#44464e"}, {"id": "rock012", "name": "Black, moss", "group": "Dark and volcanic", "src": "ambientCG", "avg": "#222220"}, {"id": "rock020", "name": "Dark wet", "group": "Dark and volcanic", "src": "ambientCG", "avg": "#4f4e47"}, {"id": "rock031", "name": "Black cliff", "group": "Dark and volcanic", "src": "ambientCG", "avg": "#2e2e2b"}, {"id": "rock033", "name": "Black veined", "group": "Dark and volcanic", "src": "ambientCG", "avg": "#23201b"}, {"id": "rock035", "name": "Blue-black basalt", "group": "Dark and volcanic", "src": "ambientCG", "avg": "#101a1d"}, {"id": "rock037", "name": "Black gneiss", "group": "Dark and volcanic", "src": "ambientCG", "avg": "#1e211d"}, {"id": "rock041", "name": "Dark smooth", "group": "Dark and volcanic", "src": "ambientCG", "avg": "#6e685a"}, {"id": "rock047", "name": "Dark rough", "group": "Dark and volcanic", "src": "ambientCG", "avg": "#75715c"}, {"id": "dark_rock", "name": "Dark rock", "group": "Dark and volcanic", "src": "Poly Haven", "avg": "#211c17"}, {"id": "dark_rock_02", "name": "Dark rock 2", "group": "Dark and volcanic", "src": "Poly Haven", "avg": "#3a342c"}, {"id": "seaside_rock", "name": "Seaside rock", "group": "Dark and volcanic", "src": "Poly Haven", "avg": "#454037"}, {"id": "lichen_rock", "name": "Dark lichen", "group": "Dark and volcanic", "src": "Poly Haven", "avg": "#44392e"}, {"id": "rock_face_04", "name": "Dark rubble face", "group": "Dark and volcanic", "src": "Poly Haven", "avg": "#554738"}, {"id": "rock003", "name": "Beige rough", "group": "Warm and desert", "src": "ambientCG", "avg": "#8e886b"}, {"id": "rock009", "name": "Red desert", "group": "Warm and desert", "src": "ambientCG", "avg": "#534930"}, {"id": "rock029", "name": "Red sandstone", "group": "Warm and desert", "src": "ambientCG", "avg": "#7a5437"}, {"id": "rock039", "name": "Rust grey", "group": "Warm and desert", "src": "ambientCG", "avg": "#716955"}, {"id": "rock044", "name": "Tan cliff", "group": "Warm and desert", "src": "ambientCG", "avg": "#938a73"}, {"id": "rock049", "name": "Brown cliff", "group": "Warm and desert", "src": "ambientCG", "avg": "#665f4a"}, {"id": "rock052", "name": "Golden strata", "group": "Warm and desert", "src": "ambientCG", "avg": "#9e8f6b"}, {"id": "rock053", "name": "Ochre", "group": "Warm and desert", "src": "ambientCG", "avg": "#675c44"}, {"id": "rock055", "name": "Ochre cliff", "group": "Warm and desert", "src": "ambientCG", "avg": "#a07d34"}, {"id": "rock056", "name": "Golden ochre", "group": "Warm and desert", "src": "ambientCG", "avg": "#937133"}, {"id": "rock061", "name": "Brown strata", "group": "Warm and desert", "src": "ambientCG", "avg": "#5c5049"}, {"id": "cliff_side", "name": "Banded sandstone", "group": "Warm and desert", "src": "Poly Haven", "avg": "#7c5331"}, {"id": "mossy_sandstone", "name": "Sandstone", "group": "Warm and desert", "src": "Poly Haven", "avg": "#736447"}, {"id": "old_sandstone_02", "name": "Old sandstone", "group": "Warm and desert", "src": "Poly Haven", "avg": "#89683e"}, {"id": "quarry_wall", "name": "Quarry wall", "group": "Warm and desert", "src": "Poly Haven", "avg": "#564c3b"}, {"id": "quarry_wall_02", "name": "Quarry wall 2", "group": "Warm and desert", "src": "Poly Haven", "avg": "#564938"}, {"id": "rock_04", "name": "Tan pitted", "group": "Warm and desert", "src": "Poly Haven", "avg": "#8d775f"}, {"id": "rock_05", "name": "Pink granite", "group": "Warm and desert", "src": "Poly Haven", "avg": "#816b55"}, {"id": "rock_06", "name": "Orange desert", "group": "Warm and desert", "src": "Poly Haven", "avg": "#7e6146"}, {"id": "rock_08", "name": "Dusty tan", "group": "Warm and desert", "src": "Poly Haven", "avg": "#8e7c65"}, {"id": "rock_2", "name": "Pale tan", "group": "Warm and desert", "src": "Poly Haven", "avg": "#a9906f"}, {"id": "rock_3", "name": "Gritty brown", "group": "Warm and desert", "src": "Poly Haven", "avg": "#71604d"}, {"id": "rock_boulder_cracked", "name": "Cracked sandstone", "group": "Warm and desert", "src": "Poly Haven", "avg": "#bc9571"}, {"id": "rock_face", "name": "Red-brown face", "group": "Warm and desert", "src": "Poly Haven", "avg": "#614631"}, {"id": "rock_face_03", "name": "Brown face", "group": "Warm and desert", "src": "Poly Haven", "avg": "#836950"}, {"id": "rock_pitted_mossy", "name": "Pitted salmon", "group": "Warm and desert", "src": "Poly Haven", "avg": "#c39c76"}, {"id": "sandstone_cracks", "name": "Sandstone cracks", "group": "Warm and desert", "src": "Poly Haven", "avg": "#d1a174"}, {"id": "tiger_rock", "name": "Tiger rock", "group": "Warm and desert", "src": "Poly Haven", "avg": "#705341"}, {"id": "worn_rock_natural_01", "name": "Worn tan", "group": "Warm and desert", "src": "Poly Haven", "avg": "#a88f6a"}, {"id": "rock_wall_02", "name": "Mottled brown", "group": "Warm and desert", "src": "Poly Haven", "avg": "#594d36"}, {"id": "rock_wall_03", "name": "Pink weathered", "group": "Warm and desert", "src": "Poly Haven", "avg": "#907964"}, {"id": "rock_wall_05", "name": "Brown weathered", "group": "Warm and desert", "src": "Poly Haven", "avg": "#534634"}, {"id": "marble_rock_03", "name": "Fractured brown", "group": "Warm and desert", "src": "Poly Haven", "avg": "#65543f"}, {"id": "rock011", "name": "Grey-green", "group": "Mossy", "src": "ambientCG", "avg": "#4d4d45"}, {"id": "rock015", "name": "Teal moss", "group": "Mossy", "src": "ambientCG", "avg": "#49534d"}, {"id": "rock028", "name": "Green streaks", "group": "Mossy", "src": "ambientCG", "avg": "#4e4d43"}, {"id": "rock036", "name": "Moss streaks", "group": "Mossy", "src": "ambientCG", "avg": "#5c5c3e"}, {"id": "rock038", "name": "Mossy grey", "group": "Mossy", "src": "ambientCG", "avg": "#6e6959"}, {"id": "rock040", "name": "Yellow lichen", "group": "Mossy", "src": "ambientCG", "avg": "#b6b194"}, {"id": "rock051", "name": "Green layered", "group": "Mossy", "src": "ambientCG", "avg": "#767261"}, {"id": "rock057", "name": "Moss covered", "group": "Mossy", "src": "ambientCG", "avg": "#7b7b3a"}, {"id": "rock059", "name": "Green film", "group": "Mossy", "src": "ambientCG", "avg": "#555947"}, {"id": "rock063", "name": "Moss ledges", "group": "Mossy", "src": "ambientCG", "avg": "#817831"}, {"id": "mossy_rock", "name": "Lichen patches", "group": "Mossy", "src": "Poly Haven", "avg": "#6c6b57"}], "covers": [{"id": "moss001", "name": "Moss, short", "group": "Moss and grass", "src": "ambientCG", "avg": "#83825e"}, {"id": "moss002", "name": "Moss, lush", "group": "Moss and grass", "src": "ambientCG", "avg": "#4a6519"}, {"id": "moss003", "name": "Moss, fine", "group": "Moss and grass", "src": "ambientCG", "avg": "#39571a"}, {"id": "moss004", "name": "Moss, deep", "group": "Moss and grass", "src": "ambientCG", "avg": "#335017"}, {"id": "ground037", "name": "Grass and moss", "group": "Moss and grass", "src": "ambientCG", "avg": "#989358"}, {"id": "forest_ground_04", "name": "Forest litter", "group": "Moss and grass", "src": "Poly Haven", "avg": "#6a5a44"}, {"id": "ground054", "name": "Sand", "group": "Sand", "src": "ambientCG", "avg": "#9c8b6e"}, {"id": "ground080", "name": "Desert sand", "group": "Sand", "src": "ambientCG", "avg": "#b59e71"}, {"id": "ground093c", "name": "Pale sand", "group": "Sand", "src": "ambientCG", "avg": "#cbb893"}, {"id": "coast_sand_01", "name": "Beach sand", "group": "Sand", "src": "Poly Haven", "avg": "#82725b"}, {"id": "sand_01", "name": "Dune sand", "group": "Sand", "src": "Poly Haven", "avg": "#a5956f"}, {"id": "snow002", "name": "Snow", "group": "Snow", "src": "ambientCG", "avg": "#e4eff8"}, {"id": "snow006", "name": "Snow crust", "group": "Snow", "src": "ambientCG", "avg": "#c8c9c9"}, {"id": "snow010a", "name": "Fresh snow", "group": "Snow", "src": "ambientCG", "avg": "#dfeffc"}, {"id": "snow_02", "name": "Old snow", "group": "Snow", "src": "Poly Haven", "avg": "#a5a5a7"}]};
const ROCKTEX=MAN.rocks,COVTEX=[{id:'',name:'None',group:'None',avg:'#888888'},...MAN.covers];
const texInfo=id=>ROCKTEX.find(t=>t.id===id)||ROCKTEX[0],covInfo=id=>COVTEX.find(t=>t.id===id)||COVTEX[0];

const DEF={kind:'blob',length:2,height:.6,width:.75,round:.5,irreg:.5,facets:6,cut:.25,noise:.06,freq:1.2,ridge:.2,grain:.4,strata:0,bands:6,taper:0,undercut:0,flatTop:0,pits:0,erosion:.3,tilt:0,embed:.15,count:1,spread:1,sides:6,detail:14,tex:'rock030',cover:'moss001',coverAmt:0,texScale:1.6,bright:1,warm:0,ao:.6,rough:.9};
const SP=o=>({...DEF,...o});
const SPECIES={
 boulder:SP({name:'Granite boulder',length:2.2,height:.68,width:.8,round:.5,facets:7,cut:.3,noise:.06,ridge:.2,erosion:.35,tex:'rock043l',coverAmt:.12}),
 mossy:SP({name:'Mossy boulder',length:1.9,height:.62,width:.85,round:.7,facets:4,cut:.2,noise:.07,erosion:.6,tex:'rock038',cover:'moss002',coverAmt:.55,warm:.1}),
 field:SP({name:'Field stone',length:1.1,height:.45,width:.7,round:.8,facets:3,cut:.15,noise:.05,erosion:.8,embed:.3,tex:'rock024',coverAmt:.15,detail:12}),
 cluster:SP({name:'Rock cluster',kind:'cluster',count:6,spread:1,length:1.7,height:.62,round:.5,facets:6,cut:.3,erosion:.35,tex:'rock030',coverAmt:.15,detail:12}),
 ledge:SP({name:'Ledge',length:4.5,height:.32,width:.45,round:.2,facets:5,cut:.2,strata:.5,bands:4,tilt:10,embed:.35,erosion:.2,tex:'rock022',coverAmt:.25}),
 slab:SP({name:'Slab',length:2.6,height:.18,width:.8,round:.15,facets:6,cut:.2,strata:.2,bands:2,erosion:.25,embed:.25,tex:'rock050',coverAmt:.1,tilt:6}),
 alpine:SP({name:'Alpine boulder',length:2.8,height:.75,width:.8,round:.35,facets:9,cut:.35,ridge:.5,erosion:.15,tex:'rock030',cover:'snow002',coverAmt:.4,warm:-.15}),
 crag:SP({name:'Crag outcrop',kind:'outcrop',count:5,spread:1,length:3.8,height:.55,width:.7,round:.2,facets:7,cut:.3,strata:.35,bands:5,ridge:.4,erosion:.15,embed:.2,tex:'rock034',cover:'moss003',coverAmt:.15}),
 spire:SP({name:'Spire',length:1.6,height:2.6,width:.9,round:.3,taper:.55,facets:7,cut:.3,ridge:.6,strata:.3,bands:7,embed:.1,erosion:.1,tex:'rock010',coverAmt:.1}),
 scree:SP({name:'Scree pile',kind:'cluster',count:14,spread:1.3,length:.7,height:.55,round:.25,facets:8,cut:.4,erosion:.05,ridge:.4,tex:'rock045',detail:9}),
 desertB:SP({name:'Desert boulder',length:2,height:.65,width:.8,round:.65,facets:5,cut:.25,erosion:.55,strata:.15,bands:5,tex:'rock_06',cover:'ground080',coverAmt:.2,warm:.15}),
 butte:SP({name:'Sandstone block',length:4,height:.8,width:.8,round:.2,flatTop:.6,strata:.8,bands:6,facets:5,cut:.2,erosion:.3,tex:'cliff_side',cover:'ground080',coverAmt:.06,texScale:2.4}),
 hoodoo:SP({name:'Hoodoo',length:1.4,height:2.8,width:.9,round:.55,undercut:.7,strata:.7,bands:9,facets:4,cut:.2,erosion:.5,noise:.05,embed:.08,tex:'rock029',texScale:2}),
 sandLedge:SP({name:'Sandstone ledge',length:4.2,height:.35,width:.5,round:.25,facets:5,cut:.2,strata:.8,bands:4,tilt:8,embed:.35,erosion:.35,tex:'rock052',cover:'ground080',coverAmt:.3}),
 rubble:SP({name:'Desert rubble',kind:'cluster',count:9,spread:1.2,length:1.1,height:.55,round:.45,facets:6,cut:.3,erosion:.4,tex:'rock_08',cover:'ground080',coverAmt:.15,detail:10,warm:.1}),
 lava:SP({name:'Lava rock',length:1.8,height:.6,width:.8,round:.45,noise:.1,ridge:.7,pits:.7,facets:4,cut:.2,erosion:.1,tex:'rock006',texScale:1.2,bright:1.2}),
 columns:SP({name:'Basalt columns',kind:'columns',length:3.2,height:.8,count:19,spread:.6,sides:6,noise:.4,grain:.3,embed:.05,tex:'rock035',coverAmt:0,texScale:1.2,bright:1.35}),
 beach:SP({name:'Beach stones',kind:'cluster',count:9,spread:1.2,length:1,height:.42,round:.9,erosion:1,facets:2,cut:.1,noise:.03,embed:.25,tex:'seaside_rock',cover:'coast_sand_01',coverAmt:.08,detail:10}),
 coastal:SP({name:'Coastal boulder',length:2.4,height:.7,width:.8,round:.6,erosion:.7,pits:.35,facets:5,cut:.25,tex:'rock048',coverAmt:0,bright:1.1})
};
const BIOMES={parkland:['boulder','mossy','field','cluster','ledge'],plains:['field','slab','ledge','cluster','boulder'],mountain:['alpine','crag','spire','scree','slab'],desert:['desertB','butte','hoodoo','sandLedge','rubble'],islands:['lava','columns','beach','coastal']};
const SHAPE=[['length','Length',.3,12,.05,'m'],['height','Height',.1,4,.01,'×L'],['width','Width',.2,1.5,.01,'×L'],['round','Roundness',0,1,.01],['irreg','Irregularity',0,1,.01],['facets','Fracture planes',0,16,1],['cut','Fracture depth',0,.7,.01],['noise','Lumpiness',0,.25,.005],['freq','Lump scale',.3,4,.05],['ridge','Sharp ridges',0,1,.01],['grain','Surface grain',0,1,.01],['strata','Strata',0,1,.01],['bands','Strata bands',2,16,1],['taper','Taper',0,1,.01],['undercut','Undercut (hoodoo)',0,1,.01],['flatTop','Flat top',0,1,.01],['pits','Pitting',0,1,.01],['erosion','Weathering',0,1,.01],['tilt','Tilt',0,40,1,'°'],['embed','Buried',0,.6,.01,'%'],['count','Pieces',2,30,1],['spread','Spread',.3,2.5,.01],['sides','Column sides',4,8,1],['detail','Mesh detail',6,24,1]];
const COLOUR=[['texScale','Texture tile size',.4,5,.05,'m'],['coverAmt','Cover amount',0,1,.01],['bright','Brightness',.5,1.6,.01],['warm','Cool → warm',-1,1,.01],['ao','Crevice shading',0,1,.01],['rough','Roughness',.4,1,.01]];
const LABELS={cluster:{length:'Largest piece'},outcrop:{length:'Main block'},columns:{length:'Footprint',height:'Tallest column',count:'Columns',spread:'Edge drop-off',noise:'Broken tops'}};
const HIDE={blob:['count','spread','sides'],cluster:['sides'],outcrop:['sides'],columns:['width','round','irreg','facets','cut','freq','ridge','strata','bands','taper','undercut','flatTop','pits','erosion','detail']};

// ---------- RNG + noise ----------
function rng(seed){let a=(seed*2654435761)>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function perlin(seed){const R=rng(seed),p=new Uint8Array(512),q=[...Array(256).keys()];
 for(let i=255;i>0;i--){const j=Math.floor(R()*(i+1));[q[i],q[j]]=[q[j],q[i]]}for(let i=0;i<512;i++)p[i]=q[i&255];
 const fade=t=>t*t*t*(t*(t*6-15)+10),L=(a,b,t)=>a+t*(b-a),G=(h,x,y,z)=>{h&=15;const u=h<8?x:y,v=h<4?y:h===12||h===14?x:z;return((h&1)?-u:u)+((h&2)?-v:v)};
 return(x,y,z)=>{let X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z);x-=X;y-=Y;z-=Z;X&=255;Y&=255;Z&=255;const u=fade(x),v=fade(y),w=fade(z);
  const A=p[X]+Y,AA=p[A]+Z,AB=p[A+1]+Z,B=p[X+1]+Y,BA=p[B]+Z,BB=p[B+1]+Z;
  return L(L(L(G(p[AA],x,y,z),G(p[BA],x-1,y,z),u),L(G(p[AB],x,y-1,z),G(p[BB],x-1,y-1,z),u),v),L(L(G(p[AA+1],x,y,z-1),G(p[BA+1],x-1,y,z-1),u),L(G(p[AB+1],x,y-1,z-1),G(p[BB+1],x-1,y-1,z-1),u),v),w)}}
const fbm=(n,x,y,z,o)=>{let s=0,a=.5,f=1;for(let i=0;i<o;i++){s+=a*n(x*f,y*f,z*f);a*=.5;f*=2.03}return s};
const ridged=(n,x,y,z,o)=>{let s=0,a=.5,f=1;for(let i=0;i<o;i++){const r=1-Math.abs(n(x*f,y*f,z*f));s+=a*r*r;a*=.5;f*=2.1}return s};
function hash3(x,y,z,s){let h=Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791)^s;h=Math.imul(h^(h>>>16),0x45d9f3b);h^=h>>>16;return h>>>0}
function worley(x,y,z,s){const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z);let d1=9;
 for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){let h=hash3(X+i,Y+j,Z+k,s);const fx=X+i+(h&1023)/1023;h=Math.imul(h,1664525)+1013904223>>>0;const fy=Y+j+(h&1023)/1023;h=Math.imul(h,1664525)+1013904223>>>0;const fz=Z+k+(h&1023)/1023;
  const d=(fx-x)**2+(fy-y)**2+(fz-z)**2;if(d<d1)d1=d}return Math.sqrt(d1)}
const sstep=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};

// ---------- base spheres ----------
const sphCache={};
function sphere(d){if(sphCache[d])return sphCache[d];let g=new THREE.IcosahedronGeometry(1,d);g.deleteAttribute('normal');g.deleteAttribute('uv');g=mergeVertices(g,1e-5);
 const P=g.attributes.position.array.slice(),I=g.index.array.slice(),n=P.length/3,nb=Array.from({length:n},()=>new Set());
 for(let t=0;t<I.length;t+=3){const a=I[t],b=I[t+1],c=I[t+2];nb[a].add(b).add(c);nb[b].add(a).add(c);nb[c].add(a).add(b)}
 for(let i=0;i<n;i++){const l=Math.hypot(P[i*3],P[i*3+1],P[i*3+2]);P[i*3]/=l;P[i*3+1]/=l;P[i*3+2]/=l}
 return sphCache[d]={P,I,nb:nb.map(s=>Int32Array.from(s))}}

// ---------- rock plan (seeded, shared by every LOD) ----------
function plan(p,seed){
 const R=rng(seed+7),r=(a,b)=>a+(b-a)*R(),parts=[];
 const mk=(scale,x,z,stack,extraTilt)=>{const L=p.length*scale*r(.9,1.1);
  const az=r(0,6.283),ta=(p.tilt+(extraTilt||0))*D2R*r(.6,1.2);
  return{L,sx:L/2,sy:L*p.height*r(.88,1.12)/2,sz:L*p.width*r(.88,1.12)/2,rotY:r(0,6.283),tiltAxis:new V3(Math.cos(az),0,Math.sin(az)),tilt:ta,x,z,stack,ns:Math.floor(R()*1e6),scale,planes:null,yOff:null,clampY:null}};
 if(p.kind==='columns'){
  const n=Math.round(p.count),cw=p.length/(Math.sqrt(n)*1.05),rad=cw/2,cells=[];
  for(let q=-8;q<=8;q++)for(let s=-8;s<=8;s++){const x=(q+s/2)*cw*1.02,z=s*cw*.866*1.02;cells.push({x:x+r(-.04,.04)*cw,z:z+r(-.04,.04)*cw,d:Math.hypot(x,z)+r(0,cw*.6)})}
  cells.sort((a,b)=>a.d-b.d);const use=cells.slice(0,n),dmax=Math.max(...use.map(c=>c.d))||1,Hm=p.length*p.height;
  for(const c of use){const f=c.d/dmax,h=Math.max(.15,Hm*(1-p.spread*f*f*r(.6,1))*r(.72,1));
   parts.push({col:true,r:rad*r(.93,1),h,x:c.x,z:c.z,rotY:r(0,1)*Math.PI/3,a:r(-1,1)*p.noise*.35,b:r(-1,1)*p.noise*.35,ns:Math.floor(R()*1e6),scale:1})}
  return parts}
 parts.push(mk(1,0,0,false));
 const n=p.kind==='blob'?1:Math.round(p.count);
 for(let k=1;k<n;k++){const az=k*2.39996+r(-.5,.5);
  if(p.kind==='cluster'){const s=r(.3,.75)*(1-k/n*.3),d=p.spread*(p.length*.5+p.length*s*.5)*r(.75,1.35);parts.push(mk(s,Math.cos(az)*d,Math.sin(az)*d,false,r(0,15)))}
  else{const st=R()<.35,s=r(.4,.8),d=p.spread*p.length*(st?r(0,.25):r(.25,.65));parts.push(mk(s,Math.cos(az)*d,Math.sin(az)*d,st,r(5,25)))}}
 return parts}

// ---------- one piece ----------
function shapeVerts(p,sp,d){
 const S=sphere(d),n=S.P.length/3,P=new Float32Array(n*3),nz=perlin(sp.ns),nz2=perlin(sp.ns+11),L=sp.L,q=2+(1-p.round)*4.5,nz3=perlin(sp.ns+23);
 const fr=p.freq/L;
 for(let i=0;i<n;i++){const x=S.P[i*3],y=S.P[i*3+1],z=S.P[i*3+2];
  const rr=Math.pow(Math.abs(x)**q+Math.abs(y)**q+Math.abs(z)**q,-1/q)*Math.max(.35,1+p.irreg*.55*fbm(nz3,x*1.1+1.7,y*1.1,z*1.1,2));
  let px=x*rr*sp.sx,py=y*rr*sp.sy,pz=z*rr*sp.sz;const t=(py/sp.sy+1)/2;
  let k=(1-p.taper*t*.85);
  if(p.undercut>0){const u=p.undercut;k*=(1+u*.2*(1-sstep(0,.18,t)))*(1-u*.5*sstep(.08,.3,t)*(1-sstep(.74,.84,t)))*(1+u*.55*sstep(.8,.9,t))}
  px*=k;pz*=k;
  // lumps along an ellipsoid normal
  let ex=px/(sp.sx*sp.sx),ey=py/(sp.sy*sp.sy),ez=pz/(sp.sz*sp.sz);const el=Math.hypot(ex,ey,ez)||1;ex/=el;ey/=el;ez/=el;
  const f=fbm(nz,px*fr+3.1,py*fr,pz*fr,4),rg=ridged(nz2,px*fr*.8,py*fr*.8+5,pz*fr*.8,3);
  const disp=p.noise*L*(f*(1-p.ridge)*1.6+p.ridge*(rg-.45)*1.4);
  px+=ex*disp;py+=ey*disp;pz+=ez*disp;
  if(p.strata>0){const b=(py+sp.sy)/(2*sp.sy)*p.bands+fbm(nz,px*fr*.5,7,pz*fr*.5,2)*.6,lay=Math.floor(b),fb=b-lay;
   const h=hash3(lay,sp.ns&1023,3,9)/4294967296,inset=p.strata*(.11*h+.07*(1-sstep(0,.14,fb))+.03*(sstep(.86,1,fb)));px*=1-inset;pz*=1-inset}
  P[i*3]=px;P[i*3+1]=py;P[i*3+2]=pz}
 return{P,S}}
function piece(p,sp,d,wear=1){// wear: more smoothing steps for a finer mesh, so it weathers the same
 if(sp.col)return column(p,sp,d);
 if(!sp.planes){const c=shapeVerts(p,sp,4).P,R=rng(sp.ns+3),pl=[];
  const sup=n=>{let m=-1e9;for(let i=0;i<c.length;i+=3)m=Math.max(m,c[i]*n.x+c[i+1]*n.y+c[i+2]*n.z);return m};
  for(let k=0;k<Math.round(p.facets);k++){const az=R()*6.283,el=-.3+R()*1.25,n=new V3(Math.cos(az)*Math.cos(el),Math.sin(el),Math.sin(az)*Math.cos(el));pl.push({n,o:sup(n)*(1-p.cut*(.25+.75*R()))})}
  if(p.flatTop>0){const n=UP.clone();pl.push({n,o:sup(n)*(1-p.flatTop*.3)})}
  sp.planes=pl}
 const {P,S}=shapeVerts(p,sp,d),n=P.length/3,gz=perlin(sp.ns+5),L=sp.L,gf=9/L,wf=5/L;
 for(let i=0;i<n;i++){let x=P[i*3],y=P[i*3+1],z=P[i*3+2];
  for(const {n:nn,o} of sp.planes){const dd=x*nn.x+y*nn.y+z*nn.z-o;if(dd>0){x-=nn.x*dd;y-=nn.y*dd;z-=nn.z*dd}}
  const l=Math.hypot(x,y,z)||1,g=p.grain*.012*L*fbm(gz,x*gf,y*gf,z*gf,3)-(p.pits>0?p.pits*.035*L*(1-sstep(.05,.42,worley(x*wf,y*wf,z*wf,sp.ns))):0);
  P[i*3]=x+x/l*g;P[i*3+1]=y+y/l*g;P[i*3+2]=z+z/l*g}
 const it=Math.round(p.erosion*7*wear);if(it){const T=new Float32Array(P.length);
  for(let k=0;k<it*2;k++){const f=k%2?-.53:.5;for(let i=0;i<n;i++){const nb=S.nb[i];let ax=0,ay=0,az=0;for(const j of nb){ax+=P[j*3];ay+=P[j*3+1];az+=P[j*3+2]}const m=nb.length;
    T[i*3]=P[i*3]+f*(ax/m-P[i*3]);T[i*3+1]=P[i*3+1]+f*(ay/m-P[i*3+1]);T[i*3+2]=P[i*3+2]+f*(az/m-P[i*3+2])}P.set(T)}}
 // place
 const v=new V3(),Q=new THREE.Quaternion().setFromAxisAngle(sp.tiltAxis,sp.tilt).premultiply(new THREE.Quaternion().setFromAxisAngle(UP,sp.rotY));
 let lo=1e9,hi=-1e9;for(let i=0;i<n;i++){v.fromArray(P,i*3).applyQuaternion(Q);v.toArray(P,i*3);lo=Math.min(lo,v.y);hi=Math.max(hi,v.y)}
 if(sp.yOff===null){const h=hi-lo;sp.h=h;sp.yOff=sp.stack?(sp.base||0)-lo-h*.3:-lo-p.embed*h;sp.clampY=sp.stack?-1e9:-Math.max(.02,p.embed*h*.5)}
 for(let i=0;i<n;i++){P[i*3]+=sp.x;P[i*3+1]=Math.max(sp.clampY,P[i*3+1]+sp.yOff);P[i*3+2]+=sp.z}
 return{P,I:S.I}}
function column(p,sp,d){
 const segs=d>30?12:d>8?4:d>4?2:1,g=new THREE.CylinderGeometry(sp.r,sp.r*1.03,sp.h,Math.round(p.sides),segs).toNonIndexed(),P=g.attributes.position.array.slice(),nz=perlin(sp.ns);
 const top=sp.h/2-1e-4;
 for(let i=0;i<P.length;i+=3){let x=P[i],y=P[i+1],z=P[i+2];
  if(y>=top)y+=sp.a*x/sp.r*sp.r+sp.b*z/sp.r*sp.r;
  const g2=p.grain*.04*sp.r*nz(x*6+sp.x,y*3,z*6+sp.z);const l=Math.hypot(x,z)||1;if(y<top){x+=x/l*g2;z+=z/l*g2}
  const c=Math.cos(sp.rotY),s=Math.sin(sp.rotY);P[i]=x*c-z*s+sp.x;P[i+1]=Math.max(-.05,y+sp.h/2-p.embed*sp.h);P[i+2]=x*s+z*c+sp.z}
 g.dispose();return{P,I:null}}
function assemble(parts){let nv=0,ni=0;for(const q of parts){nv+=q.P.length/3;ni+=q.I?q.I.length:q.P.length/3}
 const P=new Float32Array(nv*3),I=new Uint32Array(ni);let ov=0,oi=0;
 for(const q of parts){P.set(q.P,ov*3);const m=q.P.length/3;if(q.I)for(let k=0;k<q.I.length;k++)I[oi++]=q.I[k]+ov;else for(let k=0;k<m;k++)I[oi++]=ov+k;ov+=m}
 return{P,I}}

// ---------- decorate: AO, cover, box UVs ----------
function decorate(raw,p,far){
 const {P,I}=raw,n=P.length/3,tmp=new THREE.BufferGeometry();tmp.setAttribute('position',new THREE.BufferAttribute(P,3));tmp.setIndex(new THREE.BufferAttribute(I,1));tmp.computeVertexNormals();
 const N=tmp.attributes.normal.array;tmp.dispose();
 const avg=new Float32Array(n*3),cnt=new Float32Array(n);let el=0;
 for(let t=0;t<I.length;t+=3)for(let e=0;e<3;e++){const a=I[t+e],b=I[t+(e+1)%3];for(let k=0;k<3;k++){avg[a*3+k]+=P[b*3+k];avg[b*3+k]+=P[a*3+k]}cnt[a]++;cnt[b]++;el+=Math.hypot(P[a*3]-P[b*3],P[a*3+1]-P[b*3+1],P[a*3+2]-P[b*3+2])}
 el=el/(I.length)||.1;
 let top=0;for(let i=1;i<P.length;i+=3)top=Math.max(top,P[i]);
 const tn=perlin(31),cn=perlin(57),rc=new THREE.Color(texInfo(p.tex).avg),cc=new THREE.Color(covInfo(p.cover).avg),hasCov=p.cover&&p.coverAmt>0;
 const cm=Math.max(cc.r,cc.g,cc.b)||1,ctint=[cc.r/cm,cc.g/cm,cc.b/cm],warm=[1+.12*p.warm,1+.02*p.warm,1-.12*p.warm];
 const col=new Float32Array(n*3),W=new Float32Array(n),rockC=new Float32Array(n*3);
 for(let i=0;i<n;i++){const x=P[i*3],y=P[i*3+1],z=P[i*3+2],nx=N[i*3],ny=N[i*3+1],nz=N[i*3+2],c=cnt[i]||1;
  const cav=(nx*(x-avg[i*3]/c)+ny*(y-avg[i*3+1]/c)+nz*(z-avg[i*3+2]/c))/el;
  let sh=1+p.ao*Math.max(-.55,Math.min(.2,cav*.9));
  sh*=1-p.ao*.45*(1-sstep(-.05,top*.25+.12,y));sh*=1+.12*tn(x*.6,y*.6,z*.6);sh*=p.bright;
  let w=0;if(hasCov&&y>.01){const thr=1-p.coverAmt*1.5,val=ny+fbm(cn,x*.9,y*.9,z*.9,3)*.9+.15*y/(top||1);w=sstep(thr-.12,thr+.12,val)}W[i]=w;
  for(let k=0;k<3;k++){rockC[i*3+k]=sh*warm[k]*(1+(ctint[k]-1)*w*.55);col[i*3+k]=sh*warm[k]}}
 if(far==='hero'){for(let i=0;i<n*3;i++)rockC[i]=col[i];const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(P,3));g.setAttribute('normal',new THREE.BufferAttribute(N,3));g.setAttribute('color',new THREE.BufferAttribute(col,3));g.setAttribute('aCov',new THREE.BufferAttribute(W,1));g.setIndex(new THREE.BufferAttribute(I,1));g.computeBoundingSphere();g.computeBoundingBox();return g}
 if(far){const C=new Float32Array(n*3);for(let i=0;i<n;i++){const w=W[i];C[i*3]=(rc.r*rockC[i*3]*(1-w)+cc.r*col[i*3]*w)*1.3;C[i*3+1]=(rc.g*rockC[i*3+1]*(1-w)+cc.g*col[i*3+1]*w)*1.3;C[i*3+2]=(rc.b*rockC[i*3+2]*(1-w)+cc.b*col[i*3+2]*w)*1.15}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(P.slice(),3));g.setAttribute('normal',new THREE.BufferAttribute(N.slice(),3));g.setAttribute('color',new THREE.BufferAttribute(C,3));g.setIndex(new THREE.BufferAttribute(I.slice(),1));g.computeBoundingSphere();g.computeBoundingBox();return g}
 const map=new Map(),OP=[],ON=[],OU=[],OC=[],L0=[],L1=[],ts=p.texScale,ax=[0,0,0];
 const A=new V3(),B=new V3(),Cc=new V3(),fn=new V3();
 for(let t=0;t<I.length;t+=3){const a=I[t],b=I[t+1],c=I[t+2];A.fromArray(P,a*3);B.fromArray(P,b*3);Cc.fromArray(P,c*3);fn.crossVectors(B.sub(A),Cc.sub(A));
  const fx=Math.abs(fn.x),fy=Math.abs(fn.y),fz=Math.abs(fn.z),axis=fx>fy&&fx>fz?0:fy>fz?1:2,mat=hasCov&&(W[a]+W[b]+W[c])/3>.5?1:0;ax[axis]++;
  for(const v of [a,b,c]){const key=v*6+axis*2+mat;let id=map.get(key);
   if(id===undefined){id=OP.length/3;map.set(key,id);const x=P[v*3],y=P[v*3+1],z=P[v*3+2];OP.push(x,y,z);ON.push(N[v*3],N[v*3+1],N[v*3+2]);
    const o=axis*.37;OU.push(((axis===0?z:x)/ts)+o,((axis===1?z:y)/ts)+o);const src=mat?col:rockC;OC.push(src[v*3],src[v*3+1],src[v*3+2])}
   (mat?L1:L0).push(id)}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(OP,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(ON,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(OU,2));g.setAttribute('color',new THREE.Float32BufferAttribute(OC,3));
 g.setIndex(L0.concat(L1));g.addGroup(0,L0.length,0);if(L1.length)g.addGroup(L0.length,L1.length,1);g.computeBoundingSphere();g.computeBoundingBox();return g}

// ---------- build all LODs + hulls for one seed ----------
function makeRock(p,seed){
 const parts=plan(p,seed),D=Math.round(p.detail),det=(sp,lod)=>{const s=Math.sqrt(sp.scale||1);return lod===0?Math.max(4,Math.round(D*s)):lod===1?Math.max(2,Math.round(D*.42*s)):(sp.scale<.5?1:2)};
 const raw=[[],[],[]];
 for(const sp of parts){if(sp.stack)sp.base=parts[0].h!==undefined?parts[0].h*(1-p.embed)*.75:0;raw[0].push(piece(p,sp,det(sp,0)))}
 for(const sp of parts){raw[1].push(piece(p,sp,det(sp,1)));raw[2].push(piece(p,sp,det(sp,2)))}
 const hulls=[];
 const g0=decorate(assemble(raw[0]),p),g1=decorate(assemble(raw[1]),p),g2=decorate(assemble(raw[2]),p,true);
 return{g:{l0:g0,l1:g1,l2:g2},hulls,parts:parts.length}}

// ---------- Ultra ("hero") rocks (Dec 12 2026) ----------
// The same rock as the normal one, cut much finer (about 4x the triangles), with small chips, cracks
// and bedding lines added, smooth moss or sand edges, and textures laid on from three sides (no seams).
const HERO_DETAIL=46;
function roughen(p,sp,q){if(!q.I)return;const P=q.P,n=P.length/3,L=sp.L||p.length,nz=perlin((sp.ns||1)+61),cz=perlin((sp.ns||1)+83),k=(1-.65*p.erosion)*L,g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.BufferAttribute(P,3));g.setIndex(new THREE.BufferAttribute(q.I,1));g.computeVertexNormals();const N=g.attributes.normal.array;g.dispose();
 const f1=7/L,f2=2.1/L;
 for(let i=0;i<n;i++){const x=P[i*3],y=P[i*3+1],z=P[i*3+2];let d=.010*k*ridged(nz,x*f1,y*f1,z*f1,4)-.006*k+.004*k*fbm(nz,x*f1*3.1,y*f1*3.1,z*f1*3.1,2);
  const c=Math.abs(cz(x*f2+3,y*f2*.7,z*f2)+.35*cz(x*f2*2.7,y*f2*2.7,z*f2*2.7));d-=.011*k*(1-sstep(0,.03,c));
  if(p.strata>0)d-=.010*k*p.strata*(1-sstep(0,.16,Math.abs(Math.sin(y*p.bands*5/L+2*cz(x*f2*.5,9,z*f2*.5)))));
  P[i*3]+=N[i*3]*d;P[i*3+1]+=N[i*3+1]*d;P[i*3+2]+=N[i*3+2]*d}}
// One rock with a cover weight per vertex (aCov); pair it with heroRockMat.
function makeHeroRock(p,seed){const parts=plan(p,seed),D=HERO_DETAIL,base=Math.round(p.detail),raw=[];
 for(const sp of parts){const s=Math.sqrt(sp.scale||1);if(sp.stack)sp.base=parts[0].h!==undefined?parts[0].h*(1-p.embed)*.75:0;
  if(!sp.col)piece(p,sp,Math.max(4,Math.round(base*s)));// same seat in the ground as the normal rock
  const d=Math.max(10,Math.round(D*s*(parts.length>6?.55:parts.length>1?.75:1))),q=piece(p,sp,sp.col?40:d,sp.col?1:Math.min(5,(d/Math.max(4,Math.round(base*s)))**2));roughen(p,sp,q);raw.push(q)}
 return decorate(assemble(raw),p,'hero')}
const TRI3=`
 vec3 tw=pow(abs(normalize(vRN)),vec3(5.));tw/=tw.x+tw.y+tw.z;float rd=length(vViewPosition),rNear=1.-smoothstep(5.,40.,rd);
 vec2 px=vRP.zy/uTile,py=vRP.xz/uTile+.37,pz=vRP.xy/uTile+.74;`;
/** Shared patch for a MeshStandardMaterial (map + normalMap = the rock, uCovMap / uCovN = moss, sand, snow). */
function patchHeroRock(m,U){m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,U);
 sh.vertexShader=sh.vertexShader.replace('void main() {','attribute float aCov;varying float vCov;varying vec3 vRP;varying vec3 vRN;\nvoid main() {\nvCov=aCov;vRP=position;vRN=normal;');
 sh.fragmentShader=sh.fragmentShader.replace('void main() {',`uniform sampler2D uCovMap,uCovN;uniform float uTile,uHasCov;varying float vCov;varying vec3 vRP;varying vec3 vRN;uniform mat3 normalMatrix;
  vec3 tri(sampler2D t,vec2 a,vec2 b,vec2 c,vec3 w){return texture2D(t,a).rgb*w.x+texture2D(t,b).rgb*w.y+texture2D(t,c).rgb*w.z;}
  vec3 triN(sampler2D t,vec2 a,vec2 b,vec2 c,vec3 w,vec3 n){vec3 x=texture2D(t,a).xyz*2.-1.,y=texture2D(t,b).xyz*2.-1.,z=texture2D(t,c).xyz*2.-1.;return vec3(0.,x.y,x.x)*w.x+vec3(y.x,0.,y.y)*w.y+vec3(z.x,z.y,0.)*w.z;}
  void main() {`)
 .replace('#include <map_fragment>',TRI3+`
  vec3 rAvg=textureLod(map,px,8.).rgb;float rL=max(.02,dot(rAvg,vec3(.35,.5,.15)));
  vec3 rc=tri(map,px,py,pz,tw);rc=mix(rc,tri(map,px*.31+.2,py*.31+.2,pz*.31+.2,tw),.3);
  float rdL=dot(tri(map,px*4.3,py*4.3,pz*4.3,tw),vec3(.35,.5,.15))/rL;rc*=mix(1.,clamp(rdL,.5,1.6),.6*rNear);
  float rl=dot(rc,vec3(.35,.5,.15))/rL;rc*=mix(.72,1.1,smoothstep(.3,1.05,rl));
  // moss and sand settle in the low, dark parts of the texture first
  float cw=uHasCov*smoothstep(.36,.64,vCov+(1.-clamp(rl,0.,1.6))*.28*(1.-abs(vCov*2.-1.)));
  if(cw>0.){vec3 cc=tri(uCovMap,px,py,pz,tw);cc=mix(cc,tri(uCovMap,px*5.1,py*5.1,pz*5.1,tw),.4*rNear);rc=mix(rc,cc,cw);}
  diffuseColor.rgb*=rc;`)
 .replace('#include <normal_fragment_maps>',`
  {vec3 on=normalize(vRN);vec3 dn=triN(normalMap,px,py,pz,tw,on)+triN(normalMap,px*4.3,py*4.3,pz*4.3,tw,on)*.7*rNear;
   if(cw>0.)dn=mix(dn,triN(uCovN,px,py,pz,tw,on)*1.2,cw);normal=normalize(normalMatrix*(on+dn*normalScale.x));}`)};
 m.customProgramCacheKey=()=>'heroRock';return m}
const heroRockUniforms=()=>({uCovMap:{value:null},uCovN:{value:null},uTile:{value:1.6},uHasCov:{value:0}});


export { MAN, SPECIES, BIOMES, makeRock, rng, makeHeroRock, patchHeroRock, heroRockUniforms }
