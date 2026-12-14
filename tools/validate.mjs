// Numeric sanity checks: curves should be ~1.0 at the model's rated conditions; computed COP should recover rated COP.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
global.window = {};
require('../data/models.js');
const C = require('../js/curves.js');
const F = require('../js/families.js');
const M = window.MODELS;
const bad = [];
const stats = {};
const note = (fam, msg, m) => { (stats[fam] = stats[fam] || { n: 0, bad: 0 }).bad++; bad.push([fam, m.name, msg]); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

for (const m of M) {
  const fam = m.family; (stats[fam] = stats[fam] || { n: 0, bad: 0 }).n++;
  const FM = F.FAMILIES[fam];
  const op = F.defaultOp(m);
  // 1. finite outputs at defaults
  const v = FM.compute(m, op);
  for (const [k, , ] of FM.outputs) if (v[k] !== null && !isFinite(v[k])) note(fam, 'non-finite ' + k, m);
  for (const c of Object.values(m.curves)) if (c.coeffs.some((x) => x === null || isNaN(x))) note(fam, 'bad coeff in ' + c.name, m);
  const r = m.rated;
  if (fam === 'chillerEIR') {
    const a = C.value(m.curves.capft, [r.chwLeaveT, r.condT]), e = C.value(m.curves.eirft, [r.chwLeaveT, r.condT]), p = C.value(m.curves.eirfplr, [1]);
    if (!near(a, 1, 0.03)) note(fam, 'CAPFT(ref)=' + a.toFixed(3), m);
    if (!near(e, 1, 0.03)) note(fam, 'EIRFT(ref)=' + e.toFixed(3), m);
    if (!near(p, 1, 0.03)) note(fam, 'EIRFPLR(1)=' + p.toFixed(3), m);
    const o = Object.assign({}, op, { Tchw_s: r.chwLeaveT, Tcond: r.condT, plrIn: 1, loadMode: 'plr' });
    const vv = FM.compute(m, o);
    if (!near(vv.COP, r.cop, 0.04 * r.cop)) note(fam, 'COP@ref=' + vv.COP.toFixed(2) + ' vs ' + r.cop, m);
  } else if (fam === 'chillerReformEIR') {
    const a = C.value(m.curves.capft, [r.chwLeaveT, r.condT]), e = C.value(m.curves.eirft, [r.chwLeaveT, r.condT]), p = C.value(m.curves.eirfplr, [r.condT, 1]);
    if (!near(a, 1, 0.03)) note(fam, 'CAPFT(ref)=' + a.toFixed(3), m);
    if (!near(e, 1, 0.03)) note(fam, 'EIRFT(ref)=' + e.toFixed(3), m);
    if (!near(p, 1, 0.03)) note(fam, 'EIRFPLR(ref,1)=' + p.toFixed(3), m);
    if (!v.iter || v.iter > 60) note(fam, 'iteration count ' + v.iter, m);
  } else if (fam === 'dxCool') {
    if (r.capacity && m.dataset.startsWith('Rooftop')) {
      const a = C.value(m.curves.capft, [19.44, 35]), e = C.value(m.curves.eirft, [19.44, 35]);
      if (!near(a, 1, 0.05)) note(fam, 'CAPFT(19.44,35)=' + a.toFixed(3), m);
      if (!near(e, 1, 0.05)) note(fam, 'EIRFT(19.44,35)=' + e.toFixed(3), m);
      const ff = C.value(m.curves.capfff, [1]), ef = C.value(m.curves.eirfff, [1]), pf = C.value(m.curves.plf, [1]);
      if (!near(ff, 1, 0.03) || !near(ef, 1, 0.03) || !near(pf, 1, 0.03)) note(fam, `FFF/PLF(1)= ${ff.toFixed(3)},${ef.toFixed(3)},${pf.toFixed(3)}`, m);
    }
  } else if (fam === 'dxHeat') {
    if (m.dataset.startsWith('Rooftop')) {
      const two = m.curves.capft.vars.length === 2;
      const args = two ? [21.11, 8.33] : [8.33];
      const a = C.value(m.curves.capft, args), e = C.value(m.curves.eirft, args);
      if (!near(a, 1, 0.05)) note(fam, 'CAPFT(rated)=' + a.toFixed(3), m);
      if (!near(e, 1, 0.05)) note(fam, 'EIRFT(rated)=' + e.toFixed(3), m);
    }
  } else if (fam === 'w2a') {
    const rr = r.rawRated, cool = m.mode === 'cooling', Fc = (x) => (x - 32) / 1.8;
    for (const Tref of [283, 283.15]) {
      const K = (t) => (t + 273.15) / Tref;
      const args = cool ? [K(Fc(rr.clgEWB_F)), K(Fc(rr.clgEWT_F)), 1, 1] : [K(Fc(rr.htgEDB_F)), K(Fc(rr.htgEWT_F)), 1, 1];
      const fq = C.evaluate(m.curves.cap, args, { rawOut: true }).raw, fp = C.evaluate(m.curves.pwr, args, { rawOut: true }).raw;
      console.log('  w2a', m.name.replace('ClimateMaster TCH072 - ', ''), 'Tref', Tref, 'fQ', fq.toFixed(4), 'fP', fp.toFixed(4));
    }
  }
}
console.table(stats);
const soft = bad.filter((b) => /^(CAPFT|EIRFT|EIRFPLR|COP@|FFF|CAPFFF)/.test(b[2]));
const hard = bad.filter((b) => !soft.includes(b));
console.log('\nHARD failures:', hard.length); hard.slice(0, 20).forEach((b) => console.log('  ', b.join(' | ')));
const bySoft = {};
for (const [fam, , msg] of soft) { const k = fam + ' ' + msg.split('=')[0]; bySoft[k] = (bySoft[k] || 0) + 1; }
console.log('SOFT (curve value differs >3-5% from 1.0 at the stated reference point; fit residual, informational):'); console.table(bySoft);
// non-physical scan on chillers (coarse grid over fitted ranges)
let np = { chillerEIR: 0, chillerReformEIR: 0 };
for (const m of M.filter((x) => x.kind === 'chiller')) {
  const fam = F.FAMILIES[m.family], ms = fam.measurements(m), op0 = F.defaultOp(m), kx = ms.find((q) => q.key === 'Tcond');
  let bad2 = false;
  for (const x of [kx.min, (kx.min + kx.max) / 2, kx.max]) for (const p of [0.1, 0.3, 0.6, 1]) { const v = fam.compute(m, Object.assign({}, op0, { Tcond: x, plrIn: p, loadMode: 'plr' })); if (!(v.P > 0) || v.COP < 0.5 || v.COP > 30) bad2 = true; }
  if (bad2) np[m.family]++;
}
console.log('chillers with non-physical power/COP somewhere on a coarse grid:', np);
process.exit(hard.length ? 1 : 0);
