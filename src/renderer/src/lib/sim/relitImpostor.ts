/**
 * Far-off trees that take the course's own light (Dec 13 2026, Brendan: borrow from ProcThreeTree).
 *
 * Each tree shape is photographed from a grid of directions over the top half of a sphere. The
 * pictures hold its plain colour and, beside it, which way every bit faces and how deep it sits, not
 * finished lighting. Drawn as one flat square per tree turned to the camera, the shader blends the
 * nearest pictures and lights them with the scene's sun and sky, so a far tree matches the real ones
 * next to it from any side, overhead included. High, Medium and Ultra use this; Low and Potato keep
 * the three crossed cards (courseArt.ts bakeImpostor).
 *
 * Adapted from ProcThreeTree (https://github.com/SamG-Coder/ProcThreeTree): src/impostor.js,
 * src/shaders.js and src/impostor-settings.js. Copyright (c) 2026 SamG-Coder and contributors, MIT
 * licence, full text in THIRD_PARTY_NOTICES.md. Changed here: only the half-sphere "depth" system,
 * three r171 (packed shadow depth), our tree materials, smaller pictures (mipmaps) for trees that are
 * a few pixels tall, the same light formula as our leaves, and sun shade on the far trees.
 */
import * as THREE from 'three'

export interface RelitAtlas {
  target: THREE.WebGLRenderTarget
  center: THREE.Vector3
  radius: number
  /** Half width and half height, so the square drawn is no bigger than the tree. */
  half: THREE.Vector2
  grid: number
  tile: number
}

/** What a tree is made of, for the pictures. */
export interface RelitPart {
  geometry: THREE.BufferGeometry
  material: THREE.MeshStandardMaterial
  leaf: boolean
}

const SS = 2 // each picture is drawn this many times bigger, then averaged down
const PADDING = 2
const CUTOUT = 0.45 // the leaf cut-off our tree materials use
const UP = new THREE.Vector3(0, 1, 0)

const ENCODE = /* glsl */ `
vec2 oct(vec3 n){n/=dot(abs(n),vec3(1.));if(n.z<0.)n.xy=(1.-abs(n.yx))*mix(vec2(-1.),vec2(1.),step(vec2(0.),n.xy));return n.xy*.5+.5;}
`
const DECODE = /* glsl */ `
vec3 unfold(vec2 p){p=p*2.-1.;vec3 n=vec3(p,1.-abs(p.x)-abs(p.y));n.xy-=sign(n.xy)*max(0.,-n.z);return normalize(n);}
`

const CAPTURE_VERTEX = /* glsl */ `
attribute vec3 color;
uniform bool uTinted;
out vec2 tex;out vec3 N,tint,point;
void main(){tex=uv;N=normal;tint=uTinted?color:vec3(1.);point=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`
const CAPTURE_FRAGMENT = /* glsl */ `
uniform sampler2D uMap,uNormal;uniform vec3 uColor;uniform bool uLeaf,uHasMap,uHasNormal,uUltra;
in vec2 tex;in vec3 N,tint,point;
layout(location=0) out vec4 baseOut;
layout(location=1) out vec4 dataOut;
${ENCODE}
void main(){
 vec4 c=uHasMap?texture(uMap,tex):vec4(1.);
 vec3 n=normalize(N);
 if(uHasNormal){
  vec3 m=texture(uNormal,tex).xyz*2.-1.,dx=dFdx(point),dy=dFdy(point);
  vec2 u=dFdx(tex),v=dFdy(tex);
  vec3 tx=cross(dy,n),ty=cross(n,dx),t=tx*u.x+ty*v.x,b=tx*u.y+ty*v.y;
  float inv=inversesqrt(max(1e-9,max(dot(t,t),dot(b,b))));
  n=normalize(n*max(m.z,.01)+(t*m.x+b*m.y)*inv);
 }
 if(uLeaf){
  // Same full crowns and clean leaf edges as patchLight in the tree lab.
  if(uUltra){vec2 ts=vec2(textureSize(uMap,0))*tex;float ml=.5*log2(max(dot(dFdx(ts),dFdx(ts)),dot(dFdy(ts),dFdy(ts))));c.rgb/=clamp(c.a,.4,1.);c.a*=1.+max(0.,ml)*.22;}
  if(c.a<${CUTOUT})discard;
 }
 baseOut=vec4(sqrt(clamp(c.rgb*tint*uColor,0.,1.)),1.);
 dataOut=vec4(oct(n),gl_FragCoord.z,uLeaf?1.:0.);
}
`
const RESOLVE_VERTEX = 'out vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}'
// Averages SS x SS samples; colour and data stay multiplied by coverage, so they blend and shrink cleanly.
const RESOLVE_FRAGMENT = /* glsl */ `
${ENCODE}${DECODE}
in vec2 tex;uniform sampler2D uBase,uData;
layout(location=0) out vec4 a;
layout(location=1) out vec4 b;
void main(){
 ivec2 px=ivec2(tex*vec2(textureSize(uBase,0))/float(SS))*SS;
 a=vec4(0.);b=vec4(0.);vec3 n=vec3(0.);
 for(int i=0;i<SS;i++)for(int j=0;j<SS;j++){
  vec4 c=texelFetch(uBase,px+ivec2(i,j),0),s=texelFetch(uData,px+ivec2(i,j),0);
  a+=c;b+=s;n+=unfold(s.xy)*c.a;
 }
 if(dot(n,n)>.00001)b.xy=oct(n)*a.a;
 a/=float(SS*SS);b/=float(SS*SS);
}
`

/** Picture (i, j) of the grid is taken from this direction: a square folded onto the top half of a sphere. */
export function captureDirection(i: number, j: number, grid: number): THREE.Vector3 {
  const x = (i + j) / (grid - 1) - 1
  const z = (i - j) / (grid - 1)
  return new THREE.Vector3(x, Math.max(0, 1 - Math.abs(x) - Math.abs(z)), z).normalize()
}

/** Renderers that already hold the picture shaders. The first set is never thrown away, or every shape would compile them again. */
const warmed = new WeakSet<THREE.WebGLRenderer>()

/** Takes every picture of one tree shape. The renderer is left as it was found. */
export function bakeRelit(r: THREE.WebGLRenderer, parts: RelitPart[], grid: number, tile: number, ultra: boolean): RelitAtlas {
  const used = parts.filter((p) => p.geometry.attributes.position.count > 0)
  const box = new THREE.Box3()
  for (const p of used) box.union(new THREE.Box3().setFromBufferAttribute(p.geometry.attributes.position as THREE.BufferAttribute))
  const center = box.getCenter(new THREE.Vector3())
  let far = 0
  let wide = 0
  const at = new THREE.Vector3()
  const scene = new THREE.Scene()
  const mats: THREE.ShaderMaterial[] = []
  for (const { geometry, material, leaf } of used) {
    const pos = geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      far = Math.max(far, center.distanceToSquared(at.fromBufferAttribute(pos, i)))
      wide = Math.max(wide, Math.hypot(at.x - center.x, at.z - center.z))
    }
    const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: material.map }, uNormal: { value: material.normalMap }, uColor: { value: material.color },
        uHasMap: { value: !!material.map }, uHasNormal: { value: !!material.normalMap },
        uLeaf: { value: leaf }, uTinted: { value: !!geometry.attributes.color }, uUltra: { value: ultra && !!material.map },
      },
      vertexShader: CAPTURE_VERTEX,
      fragmentShader: CAPTURE_FRAGMENT,
    })
    mats.push(m)
    const mesh = new THREE.Mesh(geometry, m)
    mesh.frustumCulled = false
    scene.add(mesh)
  }
  const radius = (Math.sqrt(far) * tile) / (tile - 2 * PADDING)
  const cam = new THREE.OrthographicCamera(-radius, radius, radius, -radius, radius, 3 * radius)
  const big = new THREE.WebGLRenderTarget(tile * SS, tile * SS, { count: 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  const target = new THREE.WebGLRenderTarget(grid * tile, grid * tile, { count: 2, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })
  const resolve = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, defines: { SS }, depthTest: false, depthWrite: false,
      uniforms: { uBase: { value: big.textures[0] }, uData: { value: big.textures[1] } },
      vertexShader: RESOLVE_VERTEX, fragmentShader: RESOLVE_FRAGMENT,
    }),
  )
  resolve.frustumCulled = false
  const old = r.getRenderTarget()
  const auto = r.autoClear
  const clear = r.getClearColor(new THREE.Color())
  const alpha = r.getClearAlpha()
  try {
    r.autoClear = false
    r.setClearColor(0, 0)
    for (let k = 0; k < grid * grid; k++) {
      const i = k % grid
      const j = Math.floor(k / grid)
      const d = captureDirection(i, j, grid)
      cam.position.copy(center).addScaledVector(d, 2 * radius)
      cam.up.copy(d.y > 0.99999 ? new THREE.Vector3(0, 0, -1) : UP)
      cam.lookAt(center)
      r.setRenderTarget(big)
      r.clear()
      r.render(scene, cam)
      // The smaller copies are made once, after the last picture.
      if (k === grid * grid - 1) target.textures.forEach((t) => (t.generateMipmaps = true))
      target.viewport.set(i * tile, j * tile, tile, tile)
      r.setRenderTarget(target)
      r.render(resolve, cam)
    }
  } finally {
    r.setRenderTarget(old)
    r.autoClear = auto
    r.setClearColor(clear, alpha)
    if (warmed.has(r)) {
      mats.forEach((m) => m.dispose())
      resolve.material.dispose()
    }
    warmed.add(r)
    resolve.geometry.dispose()
    big.dispose()
  }
  const half = new THREE.Vector2(wide, (box.max.y - box.min.y) / 2)
  return { target, center, radius, half, grid, tile }
}

const COMMON = /* glsl */ `
uniform float grid,tile,radius;
varying vec3 point;
flat varying vec3 towardEye,localEye,eyeCenter;
flat varying float detail,extent;
flat varying mat3 rotation;
mat3 basis(vec3 d){vec3 right=abs(d.y)>.99999?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),d));return mat3(right,cross(d,right),d);}
`
const VIEW_VERTEX = /* glsl */ `
${COMMON}
uniform vec3 center;uniform vec2 halfSize;
#include <fog_pars_vertex>
void main(){
 mat4 mv=modelViewMatrix;
 #ifdef USE_INSTANCING
 mv=mv*instanceMatrix;
 #endif
 eyeCenter=(mv*vec4(center,1.)).xyz;
 float scale=length(mv[0].xyz);
 extent=scale*radius;
 rotation=mat3(mv)/scale;
 #ifdef USE_FOG
 vFogDepth=-eyeCenter.z;
 #endif
 // The eye as this tree sees it, its own turn included. The sun's shadow camera has parallel rays.
 localEye=transpose(rotation)*(isOrthographic?vec3(0.,0.,1.):-eyeCenter);
 towardEye=normalize(localEye);
 // Small on screen: the nearest picture alone will do.
 detail=isOrthographic?0.:smoothstep(.05,.11,extent*projectionMatrix[1][1]/max(.001,length(eyeCenter)));
 float zoom=isOrthographic?1.:inversesqrt(max(.5,1.-extent*extent/dot(eyeCenter,eyeCenter)));
 // The square hugs the tree as seen from here: its full height from the side, its width from above.
 vec2 fit=min(vec2(1.),vec2(halfSize.x,halfSize.y*sqrt(max(0.,1.-towardEye.y*towardEye.y))+halfSize.x*abs(towardEye.y))/radius*1.04);
 point=basis(towardEye)*vec3(position.xy*fit*zoom,0.);
 gl_Position=projectionMatrix*vec4(eyeCenter+rotation*point*extent,1.);
}
`
const VIEW_FRAGMENT = /* glsl */ `
#include <common>
#include <packing>
#include <fog_pars_fragment>
#ifndef DEPTH_ONLY
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
#endif
#endif
${COMMON}
uniform sampler2D pigment,details;
uniform mat4 projectionMatrix;
${DECODE}
vec3 normalSum=vec3(0.),colorSum=vec3(0.);
float depthSum=0.,coverage=0.,leafSum=0.,lod=0.;
vec2 coord(vec2 id,vec2 xy){float e=.5*exp2(lod)/tile;return (id+clamp(xy*.5+.5,vec2(e),vec2(1.-e)))/grid;}
void tap(vec2 id,float weight,vec3 ray){
 if(weight<.001)return;
 vec2 k=id/(grid-1.),h=vec2(k.x+k.y-1.,k.x-k.y);
 mat3 frame=transpose(basis(normalize(vec3(h.x,max(0.,1.-abs(h.x)-abs(h.y)),h.y))));
 vec3 q=frame*point,v=frame*ray;
 vec2 uv=coord(id,q.xy);
 vec4 c=textureLod(pigment,uv,lod),s=textureLod(details,uv,lod);
 float denom=max(.35,v.z);
 if(detail>0.){
  // Slide along the eye ray to the depth this picture recorded, so blended pictures line up.
  float z=c.a>.06?1.-2.*s.b/c.a:0.;
  uv=coord(id,q.xy+v.xy*((z-q.z)/denom));
  vec4 cc=textureLod(pigment,uv,lod),ss=textureLod(details,uv,lod);
  if(cc.a<=.05)weight*=1.-.28*detail;
  else{c=mix(c,cc,detail);s=mix(s,ss,detail);}
 }
 if(c.a<.004)return;
 s/=c.a;
 float w=c.a*weight;
 normalSum+=unfold(s.rg)*w;
 depthSum+=clamp((1.-2.*s.b-q.z)/denom,-1.,1.)*w;
 vec3 albedo=c.rgb/c.a;
 colorSum+=albedo*albedo*w;
 leafSum+=s.a*w;coverage+=w;
}
void main(){
 float px=max(length(dFdx(point)),length(dFdy(point)))*tile*.5;
 lod=clamp(log2(max(px,.001)),0.,2.5);
 vec3 d=normalize(vec3(towardEye.x,max(0.,towardEye.y),towardEye.z)+vec3(0.,.00001,0.));
 d/=dot(abs(d),vec3(1.));
 vec2 p=(.5+.5*vec2(d.x+d.z,d.x-d.z))*(grid-1.);
 vec3 ray=isOrthographic?towardEye:normalize(localEye-point*extent);
 if(detail<=0.)tap(floor(p+.5),1.,ray);
 else{
  vec2 a=min(floor(p),vec2(grid-2.)),f=clamp(p-a,0.,1.);
  f=mix(floor(f+.5),f,detail);
  tap(a,1.-max(f.x,f.y),ray);
  tap(a+(f.x>f.y?vec2(1.,0.):vec2(0.,1.)),abs(f.x-f.y),ray);
  tap(a+1.,min(f.x,f.y),ray);
 }
 if(coverage<mix(.39,.3,lod*.4))discard;
 vec3 hit=eyeCenter+extent*rotation*(point+ray*(depthSum/coverage));
 #if defined( DEPTH_ONLY ) || defined( TRUE_DEPTH )
 vec4 clip=projectionMatrix*vec4(hit,1.);
 gl_FragDepth=clamp(.5+.5*clip.z/clip.w,0.,1.);
 #endif
 #ifdef DEPTH_ONLY
 gl_FragColor=packDepthToRGBA(gl_FragDepth);
 #else
 vec3 n=normalize(rotation*normalSum),base=colorSum/coverage,light=ambientLightColor,glow=vec3(0.);
 float leaf=leafSum/coverage;
 #if NUM_HEMI_LIGHTS > 0
 for(int i=0;i<NUM_HEMI_LIGHTS;i++)light+=getHemisphereLightIrradiance(hemisphereLights[i],n);
 #endif
 #if NUM_DIR_LIGHTS > 0
 {
  vec3 sun=directionalLights[0].color,L=directionalLights[0].direction;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  // Read the sun's shade a little towards the sun, so a tree's own rough depth doesn't speckle it.
  DirectionalLightShadow s=directionalLightShadows[0];
  vec4 w=inverse(viewMatrix)*vec4(hit+L*extent*.12,1.);
  sun*=getShadow(directionalShadowMap[0],s.shadowMapSize,s.shadowIntensity,s.shadowBias,s.shadowRadius,directionalShadowMatrix[0]*w);
  #endif
  float nl=max(0.,dot(n,L));
  light+=sun*nl;
  vec3 V=normalize(-hit);
  // The pale sheen our leaf and bark materials get from the sun (GGX, rough surface).
  {vec3 H=normalize(V+L);float al=mix(.9,.61,leaf),a2=al*al,nh=max(0.,dot(n,H)),nv=max(.001,dot(n,V)),dn=nh*nh*(a2-1.)+1.;
   float vis=.5/max(1e-4,nl*sqrt(a2+(1.-a2)*nv*nv)+nv*sqrt(a2+(1.-a2)*nl*nl));
   glow=sun*nl*(.04+.96*pow(1.-max(0.,dot(V,H)),5.))*vis*a2*RECIPROCAL_PI/(dn*dn);}
  #ifdef LEAF_GLOW
  // Sun through the leaves, the same as LEAF_GLOW in the tree lab.
  float back=max(0.,dot(-n,L)),thru=pow(max(0.,dot(-V,L)),3.);
  glow+=(pow(base,vec3(.85))*vec3(1.15,1.25,.42)*sun*(back*.3+thru*(.35+.5*back))*.55+base*vec3(1.,1.1,.6)*directionalLights[0].color*.045)*leaf;
  #endif
 }
 #endif
 gl_FragColor=vec4(base*light*RECIPROCAL_PI+glow,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 #include <fog_fragment>
 #endif
}
`

export interface RelitLook {
  geometry: THREE.BufferGeometry
  material: THREE.ShaderMaterial
  /** What the sun's shadow map draws (Ultra). */
  depth: THREE.ShaderMaterial
}

/** The square and the two materials that draw one tree shape far off, as instances. */
export function relitLook(atlas: RelitAtlas, opts: { glow: boolean; trueDepth: boolean }): RelitLook {
  const geometry = new THREE.PlaneGeometry(2, 2)
  const own = {
    pigment: { value: atlas.target.textures[0] }, details: { value: atlas.target.textures[1] },
    center: { value: atlas.center }, radius: { value: atlas.radius }, halfSize: { value: atlas.half }, grid: { value: atlas.grid }, tile: { value: atlas.tile },
  }
  const material = new THREE.ShaderMaterial({
    lights: true,
    fog: true,
    defines: { ...(opts.glow && { LEAF_GLOW: 1 }), ...(opts.trueDepth && { TRUE_DEPTH: 1 }) },
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...own },
    vertexShader: VIEW_VERTEX,
    fragmentShader: VIEW_FRAGMENT,
  })
  material.shadowSide = THREE.DoubleSide
  const depth = new THREE.ShaderMaterial({ defines: { DEPTH_ONLY: 1 }, uniforms: own, vertexShader: VIEW_VERTEX, fragmentShader: VIEW_FRAGMENT })
  return { geometry, material, depth }
}
