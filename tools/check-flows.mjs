// Regression check: no routed flowchart edge may pass through a node box (except at its own endpoints).
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
global.window = {};
require('../data/models.js');
const F = require('../js/families.js');
const FC = require('../js/flowchart.js');   // UMD attaches to module.exports in Node
const Flow = FC.Flowchart || FC;
const NW = 168, NH = 64;
let bad = 0, checked = 0; const seen = new Set();
for (const m of window.MODELS) {
  const fam = F.FAMILIES[m.family];
  let flow; try { flow = fam.flow(m); } catch (e) { console.log('flow() failed', m.name, e.message); bad++; continue; }
  const sig = m.family + ':' + (m.curves.capft ? m.curves.capft.vars.length : 0) + ':' + (m.curves.sens ? 's' : '') + ':' + (/air/i.test(m.rated.condenserType || '') ? 'air' : '') + m.mode;
  if (seen.has(sig)) continue; seen.add(sig);
  const L = Flow.layout(flow);
  for (const e of L.edges) {
    checked++;
    for (let i = 0; i < e.pts.length - 1; i++) {
      const [x1, y1] = e.pts[i], [x2, y2] = e.pts[i + 1];
      for (const n of L.nodes) {
        const rx0 = n.x + 1, rx1 = n.x + NW - 1, ry0 = n.y + 1, ry1 = n.y + NH - 1;
        const sx0 = Math.min(x1, x2), sx1 = Math.max(x1, x2), sy0 = Math.min(y1, y2), sy1 = Math.max(y1, y2);
        if (sx1 > rx0 && sx0 < rx1 && sy1 > ry0 && sy0 < ry1) { bad++; console.log('CROSSES NODE', sig, e.from, '->', e.to, 'through', n.id); }
      }
    }
    if (e.pts.length < 3 && Math.abs(e.pts[0][0] - e.pts[1][0]) > 24 && Math.abs(e.pts[0][1] - e.pts[1][1]) > 24) console.log('suspicious fallback', sig, e.from, e.to);
  }
}
console.log('families/variants checked:', seen.size, 'edges:', checked, 'violations:', bad);
process.exit(bad ? 1 : 0);
