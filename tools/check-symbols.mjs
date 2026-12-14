// Consistency check: every symbol (X_sub) used in a flowchart box label must be defined in the model's
// "Symbols used" table and appear in its equations (general form), so names are identical everywhere.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
global.window = {};
require('../data/models.js');
const F = require('../js/families.js');
const norm = (t) => t.replace(/\\,|\\ |\\!|\\quad|\\qquad|\\cdot|\\text\{[^}]*\}/g, ' ').replace(/[{}]/g, '').replace(/\\dot /g, '');
const tokens = (t) => new Set((t.match(/[A-Za-z]+_[A-Za-z0-9]+(?:,[A-Za-z0-9]+)?/g) || []));
let bad = 0; const seen = new Set();
for (const m of window.MODELS) {
  const fam = F.FAMILIES[m.family];
  const sig = m.family + ':' + (m.curves.capft ? m.curves.capft.vars.length : 0) + (m.curves.sens ? 's' : '') + (/air/i.test(m.rated.condenserType || '') ? 'air' : '') + (m.mode || '');
  if (seen.has(sig)) continue; seen.add(sig);
  const flow = fam.flow(m);
  const symText = norm((fam.symbols(m) || []).map((s) => s[0]).join(' '));
  const eqText = norm(fam.equations(m).map((e) => e.general + ' ' + (e.numeric || '')).join(' '));
  const labels = new Set();
  for (const n of flow.nodes) for (const tk of tokens(n.label)) labels.add(tk);
  for (const tk of labels) {
    const base = tk.replace(/,.*/, '');            // Q_full -> Q_full ; T_wb,i -> T_wb
    const inSym = symText.includes(base), inEq = eqText.includes(base);
    if (!inSym || !inEq) { bad++; console.log('MISMATCH', sig, tk, inSym ? '' : '(not in symbols)', inEq ? '' : '(not in equations)'); }
  }
  // each symbol-table entry should be used in the equations too
  for (const tk of tokens(symText)) if (!eqText.includes(tk.replace(/,.*/, ''))) { bad++; console.log('UNUSED SYMBOL', sig, tk); }
}
console.log('variants:', seen.size, 'problems:', bad);

// --- second pass: every flowchart box with a key must have a computed value; input boxes must carry the Measurements names/symbols
let bad2 = 0; const seen2 = new Set();
for (const m of window.MODELS) {
  const fam = F.FAMILIES[m.family];
  const sig = m.family + ':' + (m.curves.capft ? m.curves.capft.vars.length : 0) + (m.curves.sens ? 's' : '') + (/air/i.test(m.rated.condenserType || '') ? 'air' : '') + (m.mode || '');
  if (seen2.has(sig)) continue; seen2.add(sig);
  const op = F.defaultOp(m), v = fam.compute(m, op), flow = fam.flow(m), ms = fam.measurements(m);
  for (const n of flow.nodes) {
    if (n.key && (v[n.key] === undefined || v[n.key] === null || Number.isNaN(v[n.key]))) { bad2++; console.log('NO VALUE', sig, n.id, n.key); }
    if (n.t === 'in') {
      const mm = ms.find((x) => x.key === (n.key === 'plrIn' ? 'plr' : n.key));
      if (!mm) { bad2++; console.log('INPUT BOX WITHOUT MEASUREMENT', sig, n.id, n.key); continue; }
      const ps = mm.sym.replace(/\\mathit/g, '').replace(/\\dot V/g, 'V\u0307').replace(/\\ |\\,/g, ' ').replace(/_\{([^}]*)\}/g, '_$1').replace(/[{}\\]/g, '');
      if (!n.sym && !n.label.includes(ps)) { bad2++; console.log('INPUT BOX WITHOUT SYMBOL', sig, n.id); }
      if (n.sym && n.sym !== ps) { bad2++; console.log('SYMBOL DIFFERS', sig, n.id, n.sym, ps); }
      if (!/=/.test(n.label) && n.label !== mm.name) { bad2++; console.log('NAME DIFFERS', sig, n.label, '|', mm.name); }
    }
  }
  for (const o of fam.outputs) if (!o[3]) { bad2++; console.log('OUTPUT WITHOUT SYMBOL', sig, o[0]); }
}
console.log('second pass problems:', bad2);
process.exit(bad || bad2 ? 1 : 0);
