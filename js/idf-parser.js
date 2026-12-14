/* IDF parser + model builder for the EnergyPlus chiller / heat-pump datasets.
 * UMD: works with classic <script> (window.IDFParser) and with Node (require).
 * Output: a list of "models" (see buildModels) that the UI consumes.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IDFParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------- 1. tokenizer: IDF text -> objects ---------------- */
  function parseIDF(text) {
    const lines = text.split(/\r?\n/);
    const objects = [];
    let pre = [];          // comment-only lines since the last object ended
    let cur = null;        // object being built
    for (let ln = 0; ln < lines.length; ln++) {
      const raw = lines[ln];
      const bang = raw.indexOf('!');
      const data = bang >= 0 ? raw.slice(0, bang) : raw;
      const comment = bang >= 0 ? raw.slice(bang + 1) : '';
      if (!data.trim()) {
        if (!cur && comment.trim()) pre.push(comment.replace(/^[-\s]*/, '').trimEnd());
        else if (!cur && !comment.trim() && !raw.trim()) { /* blank line */ }
        continue;
      }
      // split data on , and ;
      let start = 0;
      const toks = [];
      for (let i = 0; i < data.length; i++) {
        const ch = data[i];
        if (ch === ',' || ch === ';') { toks.push({ v: data.slice(start, i).trim(), term: ch }); start = i + 1; }
      }
      const tail = data.slice(start).trim();
      if (tail) toks.push({ v: tail, term: '' });
      const label = comment.startsWith('-') ? comment.slice(1).trim() : '';
      for (const t of toks) {
        if (!cur) {
          cur = { type: t.v, fields: [], line: ln + 1, pre };
          pre = [];
        } else {
          cur.fields.push({ v: t.v, label: toks.length === 1 ? label : '', line: ln + 1 });
        }
        if (t.term === ';') { objects.push(cur); cur = null; }
      }
    }
    return objects;
  }

  /* ---------------- 2. curve objects ---------------- */
  const CURVE_SPEC = {
    'curve:quadratic':   { ncoef: 3,  vars: ['x'] },
    'curve:cubic':       { ncoef: 4,  vars: ['x'] },
    'curve:biquadratic': { ncoef: 6,  vars: ['x', 'y'] },
    'curve:bicubic':     { ncoef: 10, vars: ['x', 'y'] },
    'curve:quadlinear':  { ncoef: 5,  vars: ['w', 'x', 'y', 'z'] },
    'curve:quintlinear': { ncoef: 6,  vars: ['v', 'w', 'x', 'y', 'z'] },
  };
  const num = (s) => (s === undefined || s === '' || s === null || isNaN(Number(s))) ? null : Number(s);

  function toCurve(o) {
    const spec = CURVE_SPEC[o.type.toLowerCase()];
    if (!spec) return null;
    const f = o.fields.map((x) => x.v);
    const c = { name: f[0], type: o.type.split(':')[1], vars: spec.vars.slice(), coeffs: [], limits: {}, outLimits: null, units: {}, line: o.line };
    for (let i = 0; i < spec.ncoef; i++) c.coeffs.push(num(f[1 + i]));
    let p = 1 + spec.ncoef;
    for (const v of spec.vars) { c.limits[v] = [num(f[p]), num(f[p + 1])]; p += 2; }
    const mn = num(f[p]), mx = num(f[p + 1]);
    c.outLimits = (mn === null && mx === null) ? null : [mn, mx];
    p += 2;
    spec.vars.forEach((v, i) => { if (f[p + i]) c.units[v] = f[p + i]; });
    // axis description comes from the comment block preceding the curve
    const d = o.pre.filter((s) => s.trim());
    c.desc = d.slice(-4).filter((s) => /\b[xyvwz]\s*=|Function of|Curve/i.test(s)).join(' | ');
    return c;
  }

  /* ---------------- 3. helpers ---------------- */
  function kvFromComments(pre) {
    const meta = {};
    for (const line of pre) {
      if (!/ = /.test(line)) continue;
      if (/^\s*(x|y|v|w|z)\s*=/.test(line)) continue;
      for (const part of line.split(/,\s+(?=[A-Z][A-Za-z &()\/-]* = )/)) {
        const m = part.match(/^\s*([^=]+?)\s*=\s*(.+?)\s*$/);
        if (m) meta[m[1].trim()] = m[2].trim();
      }
    }
    return meta;
  }
  const fieldMap = (o) => { const m = {}; o.fields.forEach((f, i) => { m[i] = f; }); return m; };
  const getF = (o, i) => (o.fields[i] ? o.fields[i].v : '');
  const rawFields = (o) => [{ label: 'Object type', v: o.type }].concat(o.fields.map((f) => ({ label: f.label.replace(/^[-\s]*/, ''), v: f.v })));

  /* ---------------- 4. model builders ---------------- */
  function buildModels(objects, dataset) {
    const curves = new Map();
    for (const o of objects) {
      const c = toCurve(o);
      if (c) curves.set(c.name.toLowerCase(), Object.assign(c, { pre: o.pre }));
    }
    const getCurve = (name) => (name ? curves.get(name.toLowerCase()) || null : null);
    const models = [];
    const used = new Set();
    const attach = (model, role, name) => {
      let c = getCurve(name);
      if (!c && name) {
        // dataset quirk: e.g. coil refers to "Carrier 50TFQ006 Cooling CapFFF" but curve is "Carrier 50TFQ Cooling CAPFFF"
        const alt = name.replace(/\b(\w*?[A-Za-z])\d{3}\b/, '$1');
        const c2 = alt !== name ? getCurve(alt) : null;
        if (c2) { c = c2; model.notes = (model.notes || []).concat('Curve "' + name + '" is not defined in the IDF; the curve "' + c2.name + '" was used instead (name mismatch in the dataset).'); }
      }
      if (c) { model.curves[role] = c; used.add(c.name.toLowerCase()); }
      else if (name) model.warnings.push('Curve not found: ' + name);
    };
    const base = (o, name, family, extra) => Object.assign({
      id: dataset + '::' + family + '::' + name, name, dataset, family, curves: {}, rated: {}, meta: {}, warnings: [],
      src: { file: dataset, line: o ? o.line : null }, fields: o ? rawFields(o) : [],
    }, extra || {});

    for (const o of objects) {
      const t = o.type.toLowerCase();
      /* ---- chillers ---- */
      if (t === 'chiller:electric:eir' || t === 'chiller:electric:reformulatedeir') {
        const reform = t.endsWith('reformulatedeir');
        const m = base(o, getF(o, 0), reform ? 'chillerReformEIR' : 'chillerEIR');
        m.meta = kvFromComments(o.pre);
        const r = m.rated;
        r.capacity = num(getF(o, 1));            // W
        r.cop = num(getF(o, 2));
        r.chwLeaveT = num(getF(o, 3));           // C
        r.condT = num(getF(o, 4));               // C: entering (EIR) or leaving (Reform)
        r.chwFlow = num(getF(o, 5));             // m3/s
        r.condFlow = num(getF(o, 6));
        attach(m, 'capft', getF(o, 7));
        attach(m, 'eirft', getF(o, 8));
        let i = 9;
        if (reform) { r.eirfplrType = getF(o, 9); i = 10; }
        attach(m, 'eirfplr', getF(o, i));
        r.minPLR = num(getF(o, i + 1)); r.maxPLR = num(getF(o, i + 2)); r.optPLR = num(getF(o, i + 3)); r.minUnloading = num(getF(o, i + 4));
        // 4 node names
        let j = i + 9;
        if (!reform) { r.condenserType = getF(o, j); j++; r.fanPowerRatio = num(getF(o, j)); j++; }
        else { r.condenserType = 'WaterCooled'; r.fanPowerRatio = null; }
        r.fracRejected = num(getF(o, j)); r.chwLowerLimit = num(getF(o, j + 1)); r.flowMode = getF(o, j + 2);
        m.kind = 'chiller';
        models.push(m);
        continue;
      }
      /* ---- DX coils ---- */
      if (t === 'coil:cooling:dx:singlespeed') {
        const m = base(o, getF(o, 0), 'dxCool');
        m.meta = kvFromComments(o.pre);
        m.rated = { capacity: num(getF(o, 2)), shr: num(getF(o, 3)), cop: num(getF(o, 4)), airflow: num(getF(o, 5)) };
        attach(m, 'capft', getF(o, 10)); attach(m, 'capfff', getF(o, 11)); attach(m, 'eirft', getF(o, 12)); attach(m, 'eirfff', getF(o, 13)); attach(m, 'plf', getF(o, 14));
        if (m.rated.cop > 20 && m.rated.cop / 100 >= 1 && m.rated.cop / 100 <= 10) {   // dataset typo: COP 385 instead of 3.85
          m.notes = (m.notes || []).concat('The IDF lists Gross Rated Cooling COP = ' + m.rated.cop + ', which is evidently a typo for ' + (m.rated.cop / 100) + ' (the file header table says 3.85). The app uses ' + (m.rated.cop / 100) + '.');
          m.rated.cop = m.rated.cop / 100;
        }
        m.stage = 'single speed'; m.kind = 'coil';
        models.push(m); continue;
      }
      if (t === 'coilperformance:dx:cooling') {
        const m = base(o, getF(o, 0), 'dxCool');
        m.rated = { capacity: num(getF(o, 1)), shr: num(getF(o, 2)), cop: num(getF(o, 3)), airflow: num(getF(o, 4)), bypass: num(getF(o, 5)) };
        m.meta = kvFromComments(o.pre);
        m.meta['Stage note'] = o.pre.filter((s) => /stage/i.test(s)).slice(-1)[0] || '';
        attach(m, 'capft', getF(o, 6)); attach(m, 'capfff', getF(o, 7)); attach(m, 'eirft', getF(o, 8)); attach(m, 'eirfff', getF(o, 9)); attach(m, 'plf', getF(o, 10));
        m.stage = /1&2/.test(m.name) ? 'stages 1+2' : 'stage 1'; m.kind = 'coil';
        models.push(m); continue;
      }
      if (t === 'coil:heating:dx:singlespeed') {
        const m = base(o, getF(o, 0), 'dxHeat');
        m.meta = kvFromComments(o.pre);
        m.rated = { capacity: num(getF(o, 2)), cop: num(getF(o, 3)), airflow: num(getF(o, 4)) };
        attach(m, 'capft', getF(o, 9)); attach(m, 'capfff', getF(o, 10)); attach(m, 'eirft', getF(o, 11)); attach(m, 'eirfff', getF(o, 12)); attach(m, 'plf', getF(o, 13));
        if (getF(o, 14)) attach(m, 'defrosteirft', getF(o, 14));
        if (!/heating/i.test(m.name)) {   // dataset quirk: heating coil re-uses the cooling coil's name
          m.notes = (m.notes || []).concat('In the IDF this Coil:Heating:DX:SingleSpeed object is named "' + m.name + '" (same name as the cooling coil); shown here as a heating coil.');
          m.name = m.name.replace(/\s*Cooling$/i, '') + ' Heating'; m.id = dataset + '::dxHeat::' + m.name;
        }
        m.stage = 'single speed'; m.kind = 'coil';
        models.push(m); continue;
      }
    }
    // coil metadata blocks apply to cooling+heating coils of the same model line: share by name prefix
    const metaByPrefix = {};
    for (const m of models) if (m.kind === 'coil' && m.meta && Object.keys(m.meta).length > 2) {
      const pfx = m.name.replace(/\s+(Cooling|Heating|Stage.*)$/i, '');
      metaByPrefix[pfx] = Object.assign(metaByPrefix[pfx] || {}, m.meta);
    }
    for (const m of models) if (m.kind === 'coil') {
      const pfx = m.name.replace(/\s+(Cooling|Heating|Stage.*)$/i, '');
      if (metaByPrefix[pfx]) m.meta = Object.assign({}, metaByPrefix[pfx], m.meta);
    }

    /* ---- curve-only files: grouped by curve-name patterns ---- */
    const unused = [...curves.values()].filter((c) => !used.has(c.name.toLowerCase()));
    const get = (n) => curves.get(n.toLowerCase()) || null;
    const addGroup = (id, name, family, roles, extra) => {
      const m = base(null, name, family, extra);
      m.id = dataset + '::' + family + '::' + id; m.kind = 'coil';
      let any = false;
      for (const [role, cname] of Object.entries(roles)) {
        const c = get(cname);
        if (c) { m.curves[role] = c; used.add(c.name.toLowerCase()); any = true; } else m.warnings.push('Curve not found: ' + cname);
      }
      if (any) { m.src.line = Math.min(...Object.values(m.curves).map((c) => c.line)); models.push(m); }
    };
    // Residential NREL
    if (unused.some((c) => /^(AC|HP)/.test(c.name))) {
      const grp = (pre, mode, stage, plf, label, fam) => addGroup('res-' + pre + mode + stage, label, fam, {
        capft: pre + stage + mode + 'CAPFTemp', eirft: pre + stage + mode + 'EIRFTemp',
        capfff: pre + stage + mode + 'CAPFFF', eirfff: pre + stage + mode + 'EIRFFF', plf,
      }, { stage: stage ? stage.replace('Stage', ' stage').toLowerCase().trim() : 'single speed', rated: { capacity: null, cop: null, airflow: null }, meta: { Source: 'NREL/TP-5500-56354 (Cutler et al., 2013)', Note: 'Curve-only dataset: no rated capacity or COP is provided.' } });
      grp('AC', 'Cooling', '', 'ACCoolingPLFFPLR', 'Residential AC - single speed cooling', 'dxCool');
      grp('AC', 'Cooling', 'LowStage', 'AC2StageCoolingPLFFPLR', 'Residential AC - 2-stage cooling, low stage', 'dxCool');
      grp('AC', 'Cooling', 'HighStage', 'AC2StageCoolingPLFFPLR', 'Residential AC - 2-stage cooling, high stage', 'dxCool');
      grp('HP', 'Cooling', '', 'HPCOOLPLFFPLR', 'Residential heat pump - single speed cooling', 'dxCool');
      grp('HP', 'Heating', '', 'HPHeatPLFFPLR', 'Residential heat pump - single speed heating', 'dxHeat');
      grp('HP', 'Cooling', 'LowStage', 'HP2StageCoolingPLFFPLR', 'Residential heat pump - 2-stage cooling, low stage', 'dxCool');
      grp('HP', 'Cooling', 'HighStage', 'HP2StageCoolingPLFFPLR', 'Residential heat pump - 2-stage cooling, high stage', 'dxCool');
      grp('HP', 'Heating', 'LowStage', 'HP2StageHeatingPLFFPLR', 'Residential heat pump - 2-stage heating, low stage', 'dxHeat');
      grp('HP', 'Heating', 'HighStage', 'HP2StageHeatingPLFFPLR', 'Residential heat pump - 2-stage heating, high stage', 'dxHeat');
    }
    // Variable-speed DX cooling (PerfCurves.idf)
    if (get('VarSpeedCoolCapFT')) {
      const common = { capfff: 'PackagedRatedCoolCapFFlow', eirfff: 'PackagedRatedCoolEIRFFlow', plf: 'VarSpeedCyclingPLFFPLR' };
      const ex = { stage: 'variable speed', rated: { capacity: null, cop: null, airflow: null }, meta: { Source: 'EnergyPlus PerfCurves.idf (small variable-speed DX cooling)', Note: 'For Coil:Cooling:DX:MultiSpeed. Curve-only: no rated capacity or COP.' } };
      addGroup('varspeed-rated', 'Variable-speed DX cooling - rated speed', 'dxCool', Object.assign({ capft: 'VarSpeedCoolCapFT', eirft: 'VarSpeedCoolEIRFT' }, common), ex);
      addGroup('varspeed-low', 'Variable-speed DX cooling - low speed', 'dxCool', Object.assign({ capft: 'VarSpeedCoolCapLSFT', eirft: 'VarSpeedCoolEIRLSFT' }, common), JSON.parse(JSON.stringify(ex)));
    }
    // Water-to-air equation-fit (ClimateMaster TCH072)
    const w2a = unused.filter((c) => /^TCH07\d?_(WLHP|GSHP|GLHP)_(CLG|HTG)_/i.test(c.name));
    if (w2a.length) {
      const srcName = { WLHP: 'Water-loop heat pump', GSHP: 'Ground-source / groundwater heat pump (15% methanol)', GLHP: 'Ground-loop heat pump (15% methanol)' };
      // rated characteristics from comment blocks
      const rated = {};
      for (const c of w2a) {
        const src = c.name.match(/(WLHP|GSHP|GLHP)/i)[1].toUpperCase();
        const txt = (c.pre || []).join('\n');
        const g = (re) => { const m = txt.match(re); return m ? m : null; };
        const cc = g(/Cooling capacity:\s*([\d.]+)\s*kBtu\/h at\s*([\d.]+)F entering water.*?([\d.]+)F\/([\d.]+)F/);
        const ce = g(/Cooling efficiency:\s*([\d.]+)\s*EER/);
        const hc = g(/Heating capacity:\s*([\d.]+)\s*kBtu\/h at\s*([\d.]+)F entering water.*?([\d.]+)F\/([\d.]+)F/);
        const he = g(/Heating efficiency:\s*([\d.]+)\s*COP/);
        if (cc) rated[src] = Object.assign(rated[src] || {}, { clgKBtuh: +cc[1], clgEWT_F: +cc[2], clgEDB_F: +cc[3], clgEWB_F: +cc[4], clgEER: ce ? +ce[1] : null });
        if (hc) rated[src] = Object.assign(rated[src] || {}, { htgKBtuh: +hc[1], htgEWT_F: +hc[2], htgEDB_F: +hc[3], htgEWB_F: +hc[4], htgCOP: he ? +he[1] : null });
      }
      for (const src of ['WLHP', 'GSHP', 'GLHP']) for (const mode of ['CLG', 'HTG']) {
        const pick = (suffix) => w2a.find((c) => new RegExp('^TCH07\\d?_' + src + '_' + mode + '_' + suffix + '$', 'i').test(c.name));
        const cap = pick('CAPFT'), pwr = pick('PWRFT'), sens = pick('SENSCAPFT');
        if (!cap) continue;
        const r = rated[src] || {};
        const cooling = mode === 'CLG';
        const capW = (cooling ? r.clgKBtuh : r.htgKBtuh) * 293.071;
        const cop = cooling ? (r.clgEER ? r.clgEER / 3.412 : null) : r.htgCOP;
        const m = base(null, 'ClimateMaster TCH072 - ' + srcName[src] + ' - ' + (cooling ? 'cooling' : 'heating'), 'w2a', {
          mode: cooling ? 'cooling' : 'heating', source: src, kind: 'coil', stage: 'single speed',
          rated: { capacity: isFinite(capW) ? capW : null, cop: cop || null, rawRated: r },
          meta: { Manufacturer: 'ClimateMaster', 'Model Line': 'TCH072 (6-ton)', 'Source type': srcName[src], 'Reference temperature': '283.15 K', Dataset: 'Coil:' + (cooling ? 'Cooling' : 'Heating') + ':WaterToAirHeatPump:EquationFit' },
        });
        m.id = dataset + '::w2a::TCH072-' + src + '-' + mode;
        for (const [role, c] of [['cap', cap], ['pwr', pwr], ['sens', sens]]) if (c) { m.curves[role] = c; used.add(c.name.toLowerCase()); }
        m.src.line = cap.line;
        models.push(m);
      }
    }
    const leftovers = [...curves.values()].filter((c) => !used.has(c.name.toLowerCase())).map((c) => c.name);
    return { models, leftovers, curveCount: curves.size };
  }

  /* other (non-modelled) objects, for the dataset page */
  function outOfScope(objects) {
    return objects.filter((o) => /^(CoolingTowerPerformance|HeatExchanger:Desiccant)/i.test(o.type)).map((o) => ({ type: o.type, name: getF(o, 0), line: o.line }));
  }

  return { parseIDF, buildModels, toCurve, outOfScope, kvFromComments };
});
