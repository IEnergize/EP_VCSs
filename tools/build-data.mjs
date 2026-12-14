// Parses the six EnergyPlus IDF datasets and writes app/data/models.js
// Usage: node tools/build-data.mjs [folderWithIDFs]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const P = require('../js/idf-parser.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const idfDir = path.resolve(process.argv[2] || path.join(here, '..', '..'));
const FILES = ['Chillers.idf', 'AirCooledChiller.idf', 'RooftopPackagedHeatPump.idf', 'ResidentialACsAndHPsPerfCurves.idf', 'WaterToAirHeatPumps.idf', 'PerfCurves.idf'];

const all = [];
const report = [];
const outOfScope = {};
for (const f of FILES) {
  const text = fs.readFileSync(path.join(idfDir, f), 'utf8');
  const objs = P.parseIDF(text);
  const { models, leftovers, curveCount } = P.buildModels(objs, f);
  const oos = P.outOfScope(objs);
  if (oos.length) outOfScope[f] = oos;
  const fam = {};
  for (const m of models) fam[m.family] = (fam[m.family] || 0) + 1;
  report.push({ file: f, objects: objs.length, curves: curveCount, models: models.length, families: fam, unusedCurves: leftovers.length, outOfScope: oos.length });
  const warn = models.flatMap((m) => m.warnings.map((w) => m.name + ': ' + w));
  if (warn.length) console.warn('WARNINGS in', f, warn.slice(0, 5), warn.length > 5 ? '... +' + (warn.length - 5) : '');
  if (leftovers.length) console.warn(f, 'curves not attached to any model:', leftovers.join(', '));
  // strip bulky per-curve 'pre' arrays
  for (const m of models) for (const c of Object.values(m.curves)) delete c.pre;
  all.push(...models);
}
console.table(report.map((r) => ({ ...r, families: JSON.stringify(r.families) })));
fs.mkdirSync(path.join(here, '..', 'data'), { recursive: true });
const out = 'window.MODELS = ' + JSON.stringify(all) + ';\nwindow.OUT_OF_SCOPE = ' + JSON.stringify(outOfScope) + ';\n';
fs.writeFileSync(path.join(here, '..', 'data', 'models.js'), out);
console.log('wrote data/models.js', (out.length / 1024).toFixed(0) + ' KB,', all.length, 'models');
