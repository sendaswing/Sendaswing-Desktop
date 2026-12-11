// Bundles the course generator for the Ground lab (Sim tab → Ground), so the lab always shows
// holes from the generator in this repo. Run after generator changes:
//   node tools/sim-labs/build-gen.mjs
import { build } from 'esbuild'
await build({
  entryPoints: ['tools/sim-labs/gen-entry.ts'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  outfile: 'src/renderer/public/sim-labs/ground/gen.js',
  logLevel: 'info',
})
