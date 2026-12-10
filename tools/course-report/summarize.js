const rows=JSON.parse(require('fs').readFileSync(process.argv[2],'utf8'))
const pct=(a,b)=>b?(100*a/b).toFixed(0)+'%':'-'
const avg=(r,k)=>(r.reduce((s,x)=>s+x[k],0)/(r.length||1))
for(const gen of [5,6]){const r=rows.filter(x=>x.gen===gen)
 console.log('GEN',gen,'holes',r.length,'not passing',r.filter(x=>!x.ok).length,'fallback',r.filter(x=>x.fallback).length,'avg tries',avg(r,'attempts').toFixed(2),'avg ms',avg(r,'ms').toFixed(0))}
const biomeIds=[...new Set(rows.map(r=>r.biome))].sort()
for(const bi of biomeIds) for(const gen of [5,6]){const r=rows.filter(x=>x.gen===gen&&x.biome===bi)
 const f=p=>{const q=r.filter(x=>x.par===p);return pct(q.filter(x=>x.doglegs>0).length,q.length)+' / dbl '+pct(q.filter(x=>x.doglegs>1).length,q.length)}
 const p4l=r.filter(x=>x.par===4&&x.yards>=420)
 console.log('biome',bi,'gen',gen,'| par4 dogleg',f(4),'| long par4 dbl',pct(p4l.filter(x=>x.doglegs>1).length,p4l.length),'| par5 dogleg',f(5),'| trees/hole',avg(r,'trees').toFixed(0),'punch-room',pct(r.reduce((s,x)=>s+x.base,0),r.reduce((s,x)=>s+x.trees,0)),'| tries',avg(r,'attempts').toFixed(2),'fb',r.filter(x=>x.fallback).length)}
