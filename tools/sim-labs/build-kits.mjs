// Builds the Sim course's art kits from the tree and rock labs (Dec 10 2026). The labs are where
// Brendan shapes the looks; the course build (SimScene) uses the very same generator code, so a
// change in a lab reaches the course after: node tools/sim-labs/build-kits.mjs
// Output: src/renderer/src/lib/sim/kit/treeGen.js and rockGen.js (generated, do not edit).
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const lab = (n) => readFileSync(join(root, `src/renderer/public/sim-labs/${n}/index.html`), 'utf8').replace(/\r\n/g, '\n')
const cut = (s, from, to) => {
  const a = s.indexOf(from)
  const b = s.indexOf(to, a + from.length)
  if (a < 0 || b < 0) throw new Error(`marker not found: ${from} … ${to}`)
  return s.slice(a, b)
}
const check = (name, code) => {
  for (const bad of ['$(', 'state.', 'SAS.', 'document.', 'renderer.', 'localStorage'])
    if (code.includes(bad)) throw new Error(`${name}: lab code uses "${bad}", which the kit can't have`)
  return code
}
const head = (n) => `// GENERATED from src/renderer/public/sim-labs/${n}/index.html by tools/sim-labs/build-kits.mjs.\n// Do not edit: change the lab, then rerun the script.\n/* eslint-disable */\nimport * as THREE from 'three'\n`

const t = lab('trees')
const tree = check('trees', [
  cut(t, 'const DEF=', 'const FOREST_ROWS='),
  cut(t, '// ---------- RNG ----------', '// ---------- three setup ----------'),
  cut(t, 'function recolor(', '// ---------- materials ----------'),
  cut(t, 'function patchLeaf(', 'const barkMat='),
].join('\n'))
writeFileSync(join(root, 'src/renderer/src/lib/sim/kit/treeGen.js'),
  head('trees') + 'const V3=THREE.Vector3, UP=new V3(0,1,0), D2R=Math.PI/180;\n' + tree +
  '\nexport { SPECIES, BIOMES, grow, buildBark, buildLeaves, recolor, patchLeaf, geom, rng, buildHero, heroUniforms, heroMoss, patchHeroLeaf, patchHeroBark, patchUltraLeaf, windUniforms, windPatch, windDepth }\n')

const r = lab('rocks')
let rock = [
  cut(r, 'const MAN=', 'const COURSE_ROWS='),
  cut(r, '// ---------- RNG + noise ----------', '// ---------- three setup ----------'),
].join('\n')
// The course build doesn't need collision hulls yet (rocks are ground in the ball physics).
rock = rock.replace(/ const hulls=raw\[2\]\.map\([\s\S]*?return g\}\);\n/, ' const hulls=[];\n')
check('rocks', rock)
writeFileSync(join(root, 'src/renderer/src/lib/sim/kit/rockGen.js'),
  head('rocks') + "import {mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';\nconst V3=THREE.Vector3, UP=new V3(0,1,0), D2R=Math.PI/180;\n" + rock +
  '\nexport { MAN, SPECIES, BIOMES, makeRock, rng, makeHeroRock, patchHeroRock, heroRockUniforms }\n')
const gl = lab('ground')
let ground = [
  cut(gl, '/* Slots:', 'const S={'),
  cut(gl, '/* ---------- texture arrays ---------- */', 'let bladeMesh=null'),
  cut(gl, 'function blur(', 'function buildHole(){'),
  cut(gl, 'function waterLevel(', 'function groundY('),
].join('\n')
if (!ground.includes('const AL=1024,NL=512;')) throw new Error('ground: texture size line moved')
ground = ground.replace('const AL=1024,NL=512;', '').replaceAll('`tex/${id}_', '`${TEX}${id}_')
for (const bad of ['$(', 'SAS.', 'renderer.', 'scene.', 'world.'])
  if (ground.includes(bad)) throw new Error(`ground: lab code uses "${bad}", which the kit can't have`)
if (/\bS\./.test(ground)) throw new Error('ground: lab code uses the page settings S')
writeFileSync(join(root, 'src/renderer/src/lib/sim/kit/groundGen.js'),
  head('ground') + '/** One ground kit per texture size (AL colour, NL normal) and texture folder. */\n' +
  'export function createGroundKit(AL, NL, TEX) {\nconst SUN=new THREE.Vector3(-.45,.62,-.35).normalize();\n' + ground +
  '\nreturn { SLOTS, NS, SURF2SLOT, APP, BIOMES, oldSlots, SUN, albTex, nrmTex, setLayer, groundMat, waterMat, bladeMat, blur, softField, waterLevel }\n}\n')
// The biomes' own textures per surface, on their own (no three.js), for the texture tiles.
const biomes = new Function(cut(gl, 'const B=(a)=>', 'const OLDDEEP=') + '\nreturn BIOMES')()
writeFileSync(join(root, 'src/renderer/src/lib/sim/kit/groundBiomes.ts'),
  '// GENERATED from src/renderer/public/sim-labs/ground/index.html by tools/sim-labs/build-kits.mjs. Do not edit.\n' +
  '/** Lab biome id → texture id per surface slot. */\nexport const BIOME_TEXTURES: Record<number, string[]> = {\n' +
  biomes.map((b) => `  ${b.id}: [${b.slots.map((s) => `'${s.t}'`).join(', ')}],\n`).join('') + '}\n')
console.log('kits written')
