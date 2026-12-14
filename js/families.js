/* Model families: measurements, physics (compute), equations (LaTeX), flowchart layout.
 * UMD. All values SI: temperatures degC, flows m3/s, power W.  */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./curves.js'));
  else root.Families = factory(root.Curves);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  const RHO = 998, CP = 4186;           // water, W s / (m3 K) = rho*cp
  const TREF_W2A = 283.15;              // K (checked against rated points in validate.mjs)
  const cv = (curve, args, o) => C.evaluate(curve, args, o);
  const lim = (curve, v) => (curve && curve.limits[v]) || [null, null];
  const mid = (a) => (a[0] + a[1]) / 2;
  const f = C.fmt;
  const kw = (w) => f(w / 1000);

  /* ---------- measurement helpers ---------- */
  const M = (key, sym, name, type, range, def, kind, source, usedIn) => ({ key, sym, name, type, min: range[0], max: range[1], def, kind, source, usedIn });
  function ratedDefaults(m, fallbackQ, fallbackCOP) {
    const q = m.rated.capacity, c = m.rated.cop;
    return { Qref: q || fallbackQ, COPref: c || fallbackCOP, userRated: !(q && c) };
  }
  function curveBlock(m, role, title, sym, outSym) {
    const c = m.curves[role];
    if (!c) return null;
    const rng = c.vars.map((v) => {
      const l = c.limits[v];
      return '$' + (sym[v] || v) + '\\in[' + f(l[0]) + ',\\,' + f(l[1]) + ']$';
    }).join(', ');
    return {
      kind: 'curve', title, curve: c, role,
      general: outSym + ' = ' + C.latexGeneral(c, sym),
      numeric: outSym + ' = ' + C.latexNumeric(c, sym),
      note: 'IDF curve: ' + c.name + ' (' + c.type + '). Valid input range: ' + rng +
        (c.outLimits ? '; output limited to [' + f(c.outLimits[0]) + ', ' + f(c.outLimits[1]) + ']' : '') + '.',
    };
  }
  const E = (title, tex, note, texNum) => ({ kind: 'eq', title, general: tex, numeric: texNum || null, note: note || '' });


  /* ---- shared equation builders, so every family uses one symbol set (see symbols()) ---- */

  const num5 = (x) => String(+(+x).toPrecision(5));
  const rangeTxt = (l) => (l && l[0] !== null && l[1] !== null ? num5(l[0]) + ' \u2026 ' + num5(l[1]) : 'none');
  const chillerSymbols = (m, reform) => [
    ['Q_{ref},\\ COP_{ref}', 'Reference capacity and COP of the chiller (catalogue values)'],
    ['T_{chw,s}', 'Leaving chilled-water temperature setpoint'], ['T_{chw,l},\\ T_{chw,e}', 'Leaving and entering (return) chilled-water temperature'],
    [reform ? 'T_{cond,e},\\ T_{cond,l}' : 'T_{cond,e}', reform ? 'Entering and leaving condenser-water temperature (T_cond,l is calculated)' : (/air/i.test(m.rated.condenserType) ? 'Entering condenser air temperature (outdoor dry-bulb)' : 'Entering condenser-water temperature')],
    ['Q_{avail}', 'Capacity available at the current temperatures'], ['Q_{evap}', 'Cooling load = cooling delivered to the chilled-water loop'],
    ['PLR', 'Part-load ratio = Q_evap / Q_avail'], ['CR', 'Cycling ratio (1 = running continuously)'],
    ['P_0', 'Unloaded power: electric power at full part-load curve value (EIRFPLR = 1, CR = 1)'], ['P', 'Electric power'], ['COP', 'Coefficient of performance = Q_evap / P'], ['Q_{cond}', 'Heat rejected at the condenser'],
  ];
  const dxSymbols = (m) => {
    const heat = m.family === 'dxHeat';
    return [
      ['Q_{rated},\\ COP_{rated}', 'Rated (gross) capacity and COP of the coil'], ...((!heat || m.curves.capft.vars.length === 2) ? [[heat ? 'T_{db,i}' : 'T_{wb,i}', heat ? 'Entering (indoor) air dry-bulb temperature' : 'Entering (indoor) air wet-bulb temperature']] : []),
      ['T_{o,db}', 'Outdoor air dry-bulb temperature'], ['\\mathit{ff}', 'Air flow fraction = actual / rated air flow'], ['\\dot V_{a},\\ \\dot V_{a,rated}', 'Actual and rated air flow through the coil'],
      ['Q_{full}', 'Full-load (gross) capacity at the current conditions'], ['EIR', 'Energy input ratio = electric power / capacity at full load'], ['P_{full}', 'Full-load electric power = Q_full x EIR'], ['COP_{full}', 'Full-load COP = Q_full / P_full = 1 / EIR'],
      ['PLR', 'Part-load ratio = Q / Q_full'], ['PLF,\\ RTF', 'Part-load fraction (curve) and run-time fraction = PLR / PLF'],
      ['Q', heat ? 'Heating delivered = Q_full x PLR' : 'Cooling delivered = Q_full x PLR'], ['P', 'Electric power = P_full x RTF'], ['COP', 'COP = Q / P'],
    ];
  };
  function dxEquations(m) {
    const heat = m.family === 'dxHeat', r = m.rated, two = m.curves.capft.vars.length === 2;
    const sx = heat ? (two ? { x: 'T_{db,i}', y: 'T_{o,db}' } : { x: 'T_{o,db}' }) : { x: 'T_{wb,i}', y: 'T_{o,db}' };
    const sig = heat ? (two ? 'T_{db,i},T_{o,db}' : 'T_{o,db}') : 'T_{wb,i},T_{o,db}';
    const q = r.capacity ? kw(r.capacity) + ' kW' : 'user-supplied';
    const out = [];
    out.push(E(heat ? 'Full-load (gross) heating capacity' : 'Full-load (gross) cooling capacity', 'Q_{full} = Q_{rated}\\,\\cdot\\,CAPFT(' + sig + ')\\,\\cdot\\,CAPFFF(\\mathit{ff})',
      'Q_rated = ' + q + '. "Gross" means the indoor fan heat is not included. ' + (heat ? 'T_db,i = entering (indoor) air dry-bulb, T_o,db = outdoor dry-bulb.' : 'T_wb,i = entering air wet-bulb, T_o,db = condenser entering (outdoor) dry-bulb.')));
    out.push(curveBlock(m, 'capft', 'Capacity function of temperature (CAPFT)', sx, 'CAPFT'));
    {
      const cf = m.curves.capfff, ce = m.curves.eirfff, Vr = r.airflow;
      const vr = (l) => (Vr && l && l[0] !== null ? '  (V_a = ' + (l[0] * Vr * 1000).toFixed(0) + ' \u2026 ' + (l[1] * Vr * 1000).toFixed(0) + ' L/s)' : '');
      out.push(Object.assign(E('Air flow fraction (ff)', '\\mathit{ff} = \\dfrac{\\dot V_{a}}{\\dot V_{a,rated}}',
        'ff is the actual air flow through the coil divided by its rated air flow (sensor 3). It is the input of CAPFFF and EIRFFF. In EnergyPlus the ratio is of mass flow rates; at constant air density it equals the volumetric ratio.',
        Vr ? '\\mathit{ff} = \\dfrac{\\dot V_{a}}{' + num5(Vr * 1000) + '\\ \\text{L/s}}' : null), {
        rows: [
          ['Rated air flow V_a,rated', Vr ? (Vr * 1000).toFixed(0) + ' L/s  (' + num5(Vr) + ' m\u00B3/s, ' + (Vr * 2118.88).toFixed(0) + ' cfm)' : 'not given in this dataset: use the rated air flow of the equipment'],
          ['Valid ff range, CAPFFF input', rangeTxt(cf && cf.limits.x) + vr(cf && cf.limits.x)],
          ['Valid ff range, EIRFFF input', rangeTxt(ce && ce.limits.x) + vr(ce && ce.limits.x)],
          ['CAPFFF output range (clamped to)', rangeTxt(cf && cf.outLimits)],
          ['EIRFFF output range (clamped to)', rangeTxt(ce && ce.outLimits)],
        ],
      }));
    }
    out.push(curveBlock(m, 'capfff', 'Capacity function of air flow fraction (CAPFFF)', { x: '\\mathit{ff}' }, 'CAPFFF'));
    out.push(E('Energy input ratio', 'EIR = \\dfrac{EIRFT(' + sig + ')\\,\\cdot\\,EIRFFF(\\mathit{ff})}{COP_{rated}}', 'COP_rated = ' + (r.cop || 'user-supplied') + ' (gross; excludes the indoor supply fan).'));
    out.push(curveBlock(m, 'eirft', 'EIR function of temperature (EIRFT)', sx, 'EIRFT'));
    out.push(curveBlock(m, 'eirfff', 'EIR function of air flow fraction (EIRFFF)', { x: '\\mathit{ff}' }, 'EIRFFF'));
    out.push(E('Full-load electric power', 'P_{full} = Q_{full}\\,\\cdot\\,EIR,\\qquad COP_{full} = \\dfrac{Q_{full}}{P_{full}} = \\dfrac{1}{EIR}', 'Electric power while the compressor runs continuously.'));
    out.push(E('Part-load ratio (PLR)', 'PLR = \\dfrac{Q}{Q_{full}}', 'Q is the ' + (heat ? 'heating' : 'cooling') + ' actually delivered to the air (the load) and Q_full the full-load capacity above, so 0 \u2264 PLR \u2264 1. PLR is an input of the model. Get it from sensors as Q = \u1E41_air (' + (heat ? 'c_p (T_sup \u2212 T_ret)' : 'h_ret \u2212 h_sup') + ') divided by Q_full, or from the compressor run-time fraction.'));
    out.push(curveBlock(m, 'plf', 'Part-load fraction (PLF)', { x: 'PLR' }, 'PLF'));
    out.push(E('Run-time fraction (RTF)', 'RTF = \\min\\!\\left(\\dfrac{PLR}{\\max(PLF,\\,0.7)},\\,1\\right)', 'PLF is floored at 0.7 as in EnergyPlus.'));
    out.push(E('Electric power', 'P = P_{full}\\,\\cdot\\,RTF', heat ? 'NOT included: defrost energy and the frost capacity penalty (the defrost curve is blank in the datasets), crankcase heater, supply fan and supplemental heat. Below roughly 5 \u00B0C outdoor air real units use more energy than shown.' : 'Covers the compressor(s) and outdoor fan. NOT included: indoor supply fan, crankcase heater, and the sensible / latent split.'));
    out.push(E('Delivered capacity and COP', 'Q = Q_{full}\\,\\cdot\\,PLR,\\qquad COP = \\dfrac{Q}{P}' + (heat ? ',\\qquad Q_{out} = Q - P' : ',\\qquad Q_{cond} = Q + P'), heat ? 'Q_out = heat taken from the outdoor air.' : 'Q_cond = heat rejected to the outdoor air.'));
    return out.filter(Boolean);
  }

  /* ================= 1. Chiller:Electric:EIR ================= */
  const chillerEIR = {
    id: 'chillerEIR', title: 'Electric EIR chiller (condenser entering temperature)', unitKind: 'chiller',
    cooling: true,
    measurements(m) {
      const r = m.rated, cap = m.curves.capft, pl = m.curves.eirfplr;
      const air = /air/i.test(r.condenserType);
      const d = ratedDefaults(m, 1e5, 3);
      const dT = r.chwFlow ? r.capacity / (RHO * CP * r.chwFlow) : 5.5;
      return [
        M('Tchw_s', 'T_{chw,s}', 'Leaving chilled-water temperature (setpoint)', 'temp', lim(cap, 'x'), r.chwLeaveT, 'measured', 'Supply-water temperature sensor / controller setpoint', 'CAPFT, EIRFT'),
        M('Tcond', 'T_{cond,e}', air ? 'Outdoor air dry-bulb temperature' : 'Entering condenser-water temperature', 'temp', lim(cap, 'y'), r.condT, 'measured', air ? 'Outdoor dry-bulb temperature sensor' : 'Condenser-water supply temperature sensor (tower basin)', 'CAPFT, EIRFT'),
        M('plrIn', 'Q_{evap}/Q_{ref}', 'Load as fraction of reference capacity', 'ratio', [0, r.maxPLR || 1.15], 0.75, 'derived', 'Cooling load; equals Q_evap / Q_ref (otherwise use the two sensors below). Held constant when temperatures change', 'PLR'),
        M('Tchw_in', 'T_{chw,e}', 'Entering (return) chilled-water temperature', 'temp', [r.chwLeaveT, r.chwLeaveT + 12], r.chwLeaveT + dT * 0.75, 'measured', 'Return-water temperature sensor (used when load is computed from sensors)', 'Q_evap'),
        M('Vchw', '\\dot V_{chw}', 'Chilled-water flow', 'flow', [0, (r.chwFlow || 0.01) * 1.3], r.chwFlow || 0.01, 'measured', 'Chilled-water flow meter (used when load is computed from sensors)', 'Q_evap'),
      ].map((x) => Object.assign(x, { Qref: d.Qref }));
    },
    defaults(m) { const o = {}; this.measurements(m).forEach((x) => { o[x.key] = x.def; }); o.loadMode = 'plr'; Object.assign(o, ratedDefaults(m, 1e5, 3)); return o; },
    compute(m, op) {
      const r = m.rated, cur = m.curves, v = {};
      const air = /air/i.test(r.condenserType);
      v.Tchw_s = op.Tchw_s; v.Tcond = op.Tcond; v.Tchw_in = op.Tchw_in; v.Vchw = op.Vchw;
      const Qref = op.Qref, COPref = op.COPref;
      const a = cv(cur.capft, [op.Tchw_s, op.Tcond]); v.capft = a.value;
      const e = cv(cur.eirft, [op.Tchw_s, op.Tcond]); v.eirft = e.value;
      v.Qavail = Qref * v.capft;
      v.Qdemand = op.loadMode === 'plr' ? op.plrIn * Qref : Math.max(0, RHO * CP * op.Vchw * (op.Tchw_in - op.Tchw_s));
      v.Qevap = Math.min(v.Qdemand, v.Qavail * (r.maxPLR || 1.15));   // load beyond max PLR is not met
      const plr0 = Math.max(0, Math.min(v.Qevap / v.Qavail, r.maxPLR || 1.15));
      v.plr0 = plr0;
      v.cr = Math.min(plr0 / (r.minPLR || 0.1), 1);
      v.plr = Math.max(plr0, r.minUnloading || 0);
      const pl = cv(cur.eirfplr, [v.plr]); v.eirfplr = pl.value;
      v.Qfalse = Math.max(0, v.Qavail * v.plr * v.cr - v.Qevap);
      v.P0 = v.Qavail / COPref * v.eirft;
      v.Pcomp = v.P0 * v.eirfplr * v.cr;
      v.Pfan = (air && r.fanPowerRatio) ? Qref * r.fanPowerRatio * v.cr : 0;
      v.P = v.Pcomp + v.Pfan;
      v.Q = v.Qevap;
      v.COP = v.P > 0 ? v.Q / v.P : null;
      v.Qcond = v.Pcomp * (r.fracRejected ?? 1) + v.Qevap + v.Qfalse;
      v.flags = { capft: a.outOfRange.length || a.outClamped, eirft: e.outOfRange.length || e.outClamped, eirfplr: pl.outOfRange.length || pl.outClamped };
      return v;
    },
    outputs: [['P', 'Electric power', 'W', 'P'], ['Q', 'Cooling delivered', 'W', 'Q_{evap}'], ['COP', 'COP', 'cop', 'COP'], ['Qavail', 'Available capacity', 'W', 'Q_{avail}'], ['plr', 'Part-load ratio (after unloading limit)', 'r', 'PLR'], ['Qcond', 'Condenser heat', 'W', 'Q_{cond}']],
    symbols(m) { return chillerSymbols(m, false); },
    equations(m) {
      const r = m.rated, air = /air/i.test(r.condenserType);
      const sx = { x: 'T_{chw,s}', y: 'T_{cond,e}' };
      const out = [];
      out.push(E('Available capacity', 'Q_{avail} = Q_{ref}\\,\\cdot\\,CAPFT(T_{chw,s},\\,T_{cond,e})', 'Q_ref = ' + kw(r.capacity) + ' kW. T_chw,s is the chilled-water setpoint; T_cond,e is the entering condenser ' + (air ? 'air (outdoor dry-bulb)' : 'water') + ' temperature.', 'Q_{avail} = ' + kw(r.capacity) + '\\,\\text{kW}\\cdot CAPFT(T_{chw,s},\\,T_{cond,e})'));
      out.push(curveBlock(m, 'capft', 'Capacity function of temperature (CAPFT)', sx, 'CAPFT'));
      out.push(curveBlock(m, 'eirft', 'EIR function of temperature (EIRFT)', sx, 'EIRFT'));
      out.push(curveBlock(m, 'eirfplr', 'EIR function of part-load ratio (EIRFPLR)', { x: 'PLR' }, 'EIRFPLR'));
      out.push(E('Cooling load', 'Q_{evap} = \\rho\\,c_p\\,\\dot V_{chw}\\,(T_{chw,e} - T_{chw,l})', 'Measured on the chilled-water loop (sensors 1 to 3), or specified directly as a fraction of Q_ref. It is also the cooling delivered by the chiller. The chiller cannot deliver more than Q_avail x PLR_max.'));
      out.push(E('Part-load ratio (PLR)', 'PLR_0 = \\min\\!\\left(\\dfrac{Q_{evap}}{Q_{avail}},\\,PLR_{max}\\right),\\qquad PLR = \\max\\!\\left(PLR_0,\\,PLR_{unload}\\right)', 'PLR is the cooling load divided by the capacity available at the current temperatures. PLR_max = ' + r.maxPLR + ' and the minimum unloading ratio PLR_unload = ' + r.minUnloading + '. Below PLR_unload the chiller is "false loaded" (it produces more cooling than needed).'));
      out.push(E('Cycling ratio (CR)', 'CR = \\min\\!\\left(\\dfrac{PLR_0}{PLR_{min}},\\,1\\right),\\qquad Q_{false} = Q_{avail}\\,PLR\\,CR - Q_{evap}', 'PLR_min = ' + r.minPLR + '. Below PLR_min the chiller cycles on and off (CR < 1). Q_false is the false-load cooling.'));
      out.push(E('Unloaded power', 'P_0 = \\dfrac{Q_{avail}}{COP_{ref}}\\,\\cdot\\,EIRFT(T_{chw,s},\\,T_{cond,e})', 'COP_ref = ' + r.cop + '. P_0 is the power at the current temperatures before the part-load effect is applied.', 'P_0 = \\dfrac{Q_{avail}}{' + r.cop + '}\\,\\cdot\\,EIRFT(T_{chw,s},\\,T_{cond,e})'));
      out.push(E('Electric power', 'P_{comp} = P_0\\,\\cdot\\,EIRFPLR(PLR)\\,\\cdot\\,CR', 'Compressor (and motor) electric input.'));
      if (air) out.push(E('Condenser fan (air-cooled)', 'P_{fan} = Q_{ref}\\,\\cdot\\,r_{fan}\\,\\cdot\\,CR', 'Condenser Fan Power Ratio r_fan is ' + (r.fanPowerRatio ? r.fanPowerRatio + ' W/W' : 'blank in this dataset, so fan power is NOT included (it is assumed inside the EIR curves or ignored)') + '.'));
      out.push(E('Outputs', 'P = P_{comp}' + (air ? ' + P_{fan}' : '') + ',\\qquad COP = \\dfrac{Q_{evap}}{P},\\qquad Q_{cond} = f_{rej}\\,P_{comp} + Q_{evap} + Q_{false}', 'f_rej (fraction of compressor power rejected to the condenser) = ' + r.fracRejected + '.'));
      return out.filter(Boolean);
    },
    flow(m) {
      const air = /air/i.test(m.rated.condenserType);
      const N = (id, t, c, r, label, key, u, extra) => Object.assign({ id, t, c, r, label, key, u }, extra || {});
      return {
        cols: ['Measurements', 'Curves & load', 'Capacity', 'Part load', 'Part-load effects', 'Power & heat', 'Efficiency'],
        nodes: [
          N('Tchw_s', 'in', 0, 0, 'Leaving chilled-water T (setpoint)', 'Tchw_s', 'T'),
          N('Tcond', 'in', 0, 1, air ? 'Outdoor air dry-bulb T' : 'Entering condenser water T', 'Tcond', 'T'),
          N('Tin', 'in', 0, 2.6, 'Entering (return) chilled-water T', 'Tchw_in', 'T'),
          N('Vchw', 'in', 0, 3.6, 'Chilled-water flow', 'Vchw', 'Ls'),
          N('capft', 'curve', 1, 0, 'CAPFT(Tchw, Tcond)', 'capft', 'r', { curve: 'capft' }),
          N('eirft', 'curve', 1, 1, 'EIRFT(Tchw, Tcond)', 'eirft', 'r', { curve: 'eirft' }),
          N('Qevap', 'calc', 1, 3.1, 'Cooling load Q_evap', 'Qevap', 'W', { full: 'Cooling load: load fraction x Qref, or rho*cp*V*(Tin - Tsetpoint) from sensors; limited to the maximum PLR' }),
          N('Qavail', 'calc', 2, 0, 'Q_avail = Q_ref x CAPFT', 'Qavail', 'W'),
          N('par', 'par', 2, 1.5, 'Rated Q_ref, COP_ref', null, null, { text: (m2) => kw(m2.rated.capacity) + ' kW, COP ' + m2.rated.cop }),
          N('P0', 'calc', 3, 0.8, 'P_0 = Q_avail / COP_ref x EIRFT', 'P0', 'W'),
          N('plr', 'calc', 3, 2.6, 'PLR = Q_evap / Q_avail', 'plr', 'r', { full: 'Part-load ratio (limited to [minimum unloading ratio, max PLR])' }),
          N('eirfplr', 'curve', 4, 2.0, 'EIRFPLR(PLR)', 'eirfplr', 'r', { curve: 'eirfplr' }),
          N('cr', 'calc', 4, 3.4, 'Cycling ratio CR', 'cr', 'r', { full: 'Cycling ratio = min(PLR / minimum PLR, 1)' }),
          N('P', 'out', 5, 1.1, 'Electric power P = P_0 x EIRFPLR x CR', 'P', 'W'),
          N('Q', 'out', 5, 2.4, 'Cooling delivered (= Q_evap)', 'Q', 'W'),
          N('Qcond', 'out', 5, 3.7, 'Condenser heat Q_cond', 'Qcond', 'W'),
          N('COP', 'out', 6, 1.7, 'COP = Q_evap / P', 'COP', 'cop'),
        ],
        edges: [['Tchw_s', 'capft'], ['Tcond', 'capft'], ['Tchw_s', 'eirft'], ['Tcond', 'eirft'], ['Tchw_s', 'Qevap'], ['Tin', 'Qevap'], ['Vchw', 'Qevap'],
          ['capft', 'Qavail'], ['par', 'Qavail'], ['Qavail', 'P0'], ['par', 'P0'], ['eirft', 'P0'], ['Qavail', 'plr'], ['Qevap', 'plr'], ['plr', 'eirfplr'], ['plr', 'cr'],
          ['P0', 'P'], ['eirfplr', 'P'], ['cr', 'P'], ['Qevap', 'Q'], ['P', 'COP'], ['Q', 'COP'], ['P', 'Qcond'], ['Qevap', 'Qcond']],
      };
    },
  };

  /* ================= 2. Chiller:Electric:ReformulatedEIR ================= */
  const chillerReformEIR = Object.assign({}, chillerEIR, {
    id: 'chillerReformEIR', title: 'Reformulated EIR chiller (condenser leaving temperature)',
    measurements(m) {
      const r = m.rated, cap = m.curves.capft, pl = m.curves.eirfplr;
      const dTc = r.condFlow ? r.capacity * (1 + 1 / r.cop) / (RHO * CP * r.condFlow) : 5;
      const dT = r.chwFlow ? r.capacity / (RHO * CP * r.chwFlow) : 5.5;
      return [
        M('Tchw_s', 'T_{chw,l}', 'Leaving chilled-water temperature (setpoint)', 'temp', lim(cap, 'x'), r.chwLeaveT, 'measured', 'Supply-water temperature sensor / controller setpoint', 'CAPFT, EIRFT'),
        M('Tcond', 'T_{cond,e}', 'Entering condenser-water temperature', 'temp', [lim(cap, 'y')[0] - dTc, lim(cap, 'y')[1] - dTc], Math.max(lim(cap, 'y')[0] - dTc, r.condT - dTc), 'measured', 'Condenser-water supply temperature sensor. The model iterates to find T_cond,l.', 'T_cond,l'),
        M('Vcond', '\\dot V_{cond}', 'Condenser-water flow', 'flow', [0.3 * (r.condFlow || 0.02), 1.3 * (r.condFlow || 0.02)], r.condFlow || 0.02, 'measured', 'Condenser-water flow meter', 'T_cond,l'),
        M('plrIn', 'Q_{evap}/Q_{ref}', 'Load as fraction of reference capacity', 'ratio', [0, r.maxPLR || 1.08], 0.75, 'derived', 'Cooling load; equals Q_evap / Q_ref (otherwise use the two sensors below). Held constant when temperatures change', 'PLR'),
        M('Tchw_in', 'T_{chw,e}', 'Entering (return) chilled-water temperature', 'temp', [r.chwLeaveT, r.chwLeaveT + 12], r.chwLeaveT + dT * 0.75, 'measured', 'Return-water temperature sensor (used when load is computed from sensors)', 'Q_evap'),
        M('Vchw', '\\dot V_{chw}', 'Chilled-water flow', 'flow', [0, (r.chwFlow || 0.01) * 1.3], r.chwFlow || 0.01, 'measured', 'Chilled-water flow meter (used when load is computed from sensors)', 'Q_evap'),
      ];
    },
    compute(m, op) {
      const r = m.rated, cur = m.curves, v = {};
      const Qref = op.Qref, COPref = op.COPref;
      v.Tchw_s = op.Tchw_s; v.Tcond = op.Tcond; v.Tchw_in = op.Tchw_in; v.Vchw = op.Vchw; v.Vcond = op.Vcond;
      let Tcl = op.Tcond, it = 0, res;
      const mcp = RHO * CP * op.Vcond;
      for (; it < 100; it++) {
        const capft = cv(cur.capft, [op.Tchw_s, Tcl]).value;
        const Qavail = Qref * capft;
        const Qdemand = op.loadMode === 'plr' ? op.plrIn * Qref : Math.max(0, RHO * CP * op.Vchw * (op.Tchw_in - op.Tchw_s));
        const Qevap = Math.min(Qdemand, Qavail * (r.maxPLR || 1.08));
        const plr0 = Math.max(0, Math.min(Qevap / Qavail, r.maxPLR || 1.08));
        const cr = Math.min(plr0 / (r.minPLR || 0.1), 1);
        const plr = Math.max(plr0, r.minUnloading || 0);
        const eirft = cv(cur.eirft, [op.Tchw_s, Tcl]);
        const pl = cv(cur.eirfplr, [Tcl, plr]);
        const P = Qavail / COPref * eirft.value * pl.value * cr;
        const Qfalse = Math.max(0, Qavail * plr * cr - Qevap);
        const Qcond = P * (r.fracRejected ?? 1) + Qevap + Qfalse;
        const Tnew = op.Tcond + Qcond / mcp;
        res = { P0: Qavail / COPref * eirft.value, capft, Qavail, Qevap, plr0, cr, plr, eirft: eirft.value, eirfplr: pl.value, P, Qfalse, Qcond, Tcl: Tnew, flags: { capft: false, eirft: eirft.outOfRange.length > 0, eirfplr: pl.outOfRange.length > 0 } };
        if (Math.abs(Tnew - Tcl) < 1e-4) { Tcl = Tnew; break; }
        Tcl = Tnew;
      }
      Object.assign(v, res); v.iter = it + 1; v.Tcl = Tcl;
      v.flags.capft = cv(cur.capft, [op.Tchw_s, Tcl]).outOfRange.length > 0;
      v.Pcomp = v.P; v.Pfan = 0; v.Q = v.Qevap; v.COP = v.P > 0 ? v.Q / v.P : null;
      return v;
    },
    outputs: chillerEIR.outputs.concat([['Tcl', 'Leaving condenser-water temperature', 'T', 'T_{cond,l}']]),
    symbols(m) { return chillerSymbols(m, true); },
    equations(m) {
      const r = m.rated;
      const sx = { x: 'T_{chw,l}', y: 'T_{cond,l}' };
      const out = [];
      out.push(E('Available capacity', 'Q_{avail} = Q_{ref}\\,\\cdot\\,CAPFT(T_{chw,l},\\,T_{cond,l})', 'Q_ref = ' + kw(r.capacity) + ' kW. Unlike the standard EIR chiller, the curves use the LEAVING condenser-water temperature T_cond,l. Here T_chw,l is the leaving chilled-water temperature (setpoint).', 'Q_{avail} = ' + kw(r.capacity) + '\\,\\text{kW}\\cdot CAPFT(T_{chw,l},\\,T_{cond,l})'));
      out.push(curveBlock(m, 'capft', 'Capacity function of temperature (CAPFT)', sx, 'CAPFT'));
      out.push(curveBlock(m, 'eirft', 'EIR function of temperature (EIRFT)', sx, 'EIRFT'));
      out.push(curveBlock(m, 'eirfplr', 'EIR function of leaving condenser temperature and PLR (EIRFPLR)', { x: 'T_{cond,l}', y: 'PLR' }, 'EIRFPLR'));
      out.push(E('Cooling load', 'Q_{evap} = \\rho\\,c_p\\,\\dot V_{chw}\\,(T_{chw,e} - T_{chw,l})', 'Measured on the chilled-water loop (sensors 1 to 3), or specified directly as a fraction of Q_ref. It is also the cooling delivered by the chiller.'));
      out.push(E('Part-load ratio (PLR)', 'PLR_0 = \\min\\!\\left(\\dfrac{Q_{evap}}{Q_{avail}},\\,PLR_{max}\\right),\\qquad PLR = \\max\\!\\left(PLR_0,\\,PLR_{unload}\\right)', 'PLR is the cooling load divided by the capacity available at the current temperatures. PLR_max = ' + r.maxPLR + ', minimum unloading ratio PLR_unload = ' + r.minUnloading + '.'));
      out.push(E('Cycling ratio (CR)', 'CR = \\min\\!\\left(\\dfrac{PLR_0}{PLR_{min}},\\,1\\right),\\qquad Q_{false} = Q_{avail}\\,PLR\\,CR - Q_{evap}', 'PLR_min = ' + r.minPLR + '.'));
      out.push(E('Unloaded power', 'P_0 = \\dfrac{Q_{avail}}{COP_{ref}}\\,\\cdot\\,EIRFT(T_{chw,l},\\,T_{cond,l})', 'COP_ref = ' + r.cop + '.', 'P_0 = \\dfrac{Q_{avail}}{' + r.cop + '}\\,\\cdot\\,EIRFT(T_{chw,l},\\,T_{cond,l})'));
      out.push(E('Electric power', 'P = P_0\\,\\cdot\\,EIRFPLR(T_{cond,l},\\,PLR)\\,\\cdot\\,CR', 'Compressor (and motor) electric input.'));
      out.push(E('Condenser heat and leaving condenser temperature (iterated)', 'Q_{cond} = f_{rej}\\,P + Q_{evap} + Q_{false},\\qquad T_{cond,l} = T_{cond,e} + \\dfrac{Q_{cond}}{\\dot m_{cond}\\,c_p}', 'T_cond,l depends on P, and P depends on T_cond,l, so the model iterates (fixed point) until the change is below 0.0001 \u00B0C. f_rej = ' + r.fracRejected + '.'));
      out.push(E('COP', 'COP = \\dfrac{Q_{evap}}{P}', ''));
      return out.filter(Boolean);
    },
    flow(m) {
      const N = (id, t, c, r, label, key, u, extra) => Object.assign({ id, t, c, r, label, key, u }, extra || {});
      return {
        cols: ['Measurements', 'Condenser T & load', 'Curve look-up', 'Capacity & load', 'Part load', 'Power & heat', 'Efficiency'],
        nodes: [
          N('Tchw_s', 'in', 0, 0, 'Leaving chilled-water T (setpoint)', 'Tchw_s', 'T'),
          N('Tcond', 'in', 0, 1.2, 'Entering condenser water T', 'Tcond', 'T'),
          N('Vcond', 'in', 0, 2.3, 'Condenser water flow', 'Vcond', 'Ls'),
          N('Tin', 'in', 0, 3.5, 'Entering (return) chilled-water T', 'Tchw_in', 'T'),
          N('Vchw', 'in', 0, 4.5, 'Chilled-water flow', 'Vchw', 'Ls'),
          N('Tcl', 'calc', 1, 1.7, 'Leaving condenser water T (iterated)', 'Tcl', 'T', { full: 'Tcond,l = Tcond,e + Qcond / (mdot cp); solved iteratively because Qcond depends on the curves, which depend on Tcond,l' }),
          N('Qevap', 'calc', 1, 4.0, 'Cooling load Q_evap', 'Qevap', 'W', { full: 'Cooling load: load fraction x Qref, or rho*cp*V*(Tin - Tsetpoint) from sensors; limited to the maximum PLR' }),
          N('capft', 'curve', 2, 0, 'CAPFT(Tchw, Tcond,l)', 'capft', 'r', { curve: 'capft' }),
          N('eirft', 'curve', 2, 1.2, 'EIRFT(Tchw, Tcond,l)', 'eirft', 'r', { curve: 'eirft' }),
          N('Qavail', 'calc', 3, 0, 'Q_avail = Q_ref x CAPFT', 'Qavail', 'W'),
          N('par', 'par', 3, 1.7, 'Rated Q_ref, COP_ref', null, null, { text: (m2) => kw(m2.rated.capacity) + ' kW, COP ' + m2.rated.cop }),
          N('plr', 'calc', 3, 3.2, 'PLR = Q_evap / Q_avail', 'plr', 'r'),
          N('eirfplr', 'curve', 4, 2.2, 'EIRFPLR(Tcond,l, PLR)', 'eirfplr', 'r', { curve: 'eirfplr' }),
          N('cr', 'calc', 4, 3.6, 'Cycling ratio CR', 'cr', 'r'),
          N('P0', 'calc', 4, 0.6, 'P_0 = Q_avail / COP_ref x EIRFT', 'P0', 'W'),
          N('P', 'out', 5, 1.2, 'Electric power P = P_0 x EIRFPLR x CR', 'P', 'W'),
          N('Q', 'out', 5, 2.5, 'Cooling delivered (= Q_evap)', 'Q', 'W'),
          N('Qcond', 'out', 5, 4.4, 'Condenser heat Q_cond', 'Qcond', 'W'),
          N('COP', 'out', 6, 1.8, 'COP = Q_evap / P', 'COP', 'cop'),
        ],
        edges: [['Tchw_s', 'capft'], ['Tcl', 'capft'], ['Tchw_s', 'eirft'], ['Tcl', 'eirft'], ['Tcond', 'Tcl'], ['Vcond', 'Tcl'], ['Qcond', 'Tcl', 'loop'],
          ['Tchw_s', 'Qevap'], ['Tin', 'Qevap'], ['Vchw', 'Qevap'], ['capft', 'Qavail'], ['par', 'Qavail'], ['Qavail', 'plr'], ['Qevap', 'plr'], ['plr', 'eirfplr'], ['Tcl', 'eirfplr'], ['plr', 'cr'],
          ['Qavail', 'P0'], ['par', 'P0'], ['eirft', 'P0'], ['P0', 'P'], ['eirfplr', 'P'], ['cr', 'P'], ['P', 'Qcond'], ['Qevap', 'Qcond'], ['Qevap', 'Q'], ['P', 'COP'], ['Q', 'COP']],
      };
    },
  });

  /* ================= 3. DX cooling coil (single speed / stage) ================= */
  const dxCool = {
    id: 'dxCool', title: 'DX cooling coil (air-cooled, EIR form)', cooling: true,
    measurements(m) {
      const cap = m.curves.capft, ff = m.curves.capfff;
      const two = cap && cap.vars.length === 2;
      const xr = lim(cap, 'x'), yr = lim(cap, 'y');
      const r = m.rated;
      const ref = (/Reference point \(Cooling\)/.test(JSON.stringify(m.meta)) ? null : null);
      return [
        M('Twb', 'T_{wb,i}', 'Entering air wet-bulb temperature', 'temp', xr, Math.min(xr[1], Math.max(xr[0], 19.44)), 'measured', 'Return/mixed-air dry-bulb + RH sensor (wet-bulb derived psychrometrically)', 'CAPFT, EIRFT'),
        M('Todb', 'T_{o,db}', 'Outdoor air dry-bulb temperature', 'temp', yr, Math.min(yr[1], Math.max(yr[0], 35)), 'measured', 'Outdoor dry-bulb temperature sensor', 'CAPFT, EIRFT'),
        M('ff', '\\mathit{ff}', 'Air flow fraction', 'ratio', lim(ff, 'x'), 1, 'measured', 'Supply-fan airflow (airflow station, fan speed or design assumption = 1)', 'CAPFFF, EIRFFF'),
        M('plr', 'PLR', 'Part-load ratio', 'ratio', [0, 1], 0.6, 'derived', 'Sensible cooling load (airflow x temperature drop) divided by steady-state capacity; or compressor run-time fraction', 'PLFFPLR'),
      ];
    },
    defaults(m) { const o = {}; this.measurements(m).forEach((x) => { o[x.key] = x.def; }); Object.assign(o, ratedDefaults(m, 10000, 3.5)); return o; },
    compute(m, op) {
      const cur = m.curves, v = {};
      const Tx = (curve, a, b) => (curve.vars.length === 2 ? [a, b] : [b]);
      const a = cv(cur.capft, Tx(cur.capft, op.Twb, op.Todb)); v.capft = a.value;
      const b = cv(cur.eirft, Tx(cur.eirft, op.Twb, op.Todb)); v.eirft = b.value;
      const c = cv(cur.capfff, [op.ff]); v.capfff = c.value;
      const d = cv(cur.eirfff, [op.ff]); v.eirfff = d.value;
      v.Twb = op.Twb; v.Todb = op.Todb; v.ff = op.ff; v.plrIn = op.plr;
      v.Qfull = op.Qref * v.capft * v.capfff;
      v.EIR = (1 / op.COPref) * v.eirft * v.eirfff;
      v.Pfull = v.Qfull * v.EIR;
      const pl = cv(cur.plf, [op.plr]);
      v.plfRaw = pl.value; v.plf = Math.max(pl.value, 0.7);
      v.rtf = op.plr > 0 ? Math.min(op.plr / v.plf, 1) : 0;
      v.P = v.Pfull * v.rtf;
      v.Q = v.Qfull * op.plr;
      v.COP = v.P > 0 ? v.Q / v.P : null;
      v.COPfull = v.EIR > 0 ? 1 / v.EIR : null;
      v.Qcond = v.Q + v.P;
      v.flags = { capft: a.outOfRange.length > 0, eirft: b.outOfRange.length > 0, capfff: c.outOfRange.length > 0, eirfff: d.outOfRange.length > 0, plf: pl.outOfRange.length > 0 };
      return v;
    },
    outputs: [['P', 'Electric power', 'W', 'P'], ['Q', 'Cooling delivered', 'W', 'Q'], ['COP', 'COP', 'cop', 'COP'], ['Qfull', 'Full-load capacity', 'W', 'Q_{full}'], ['COPfull', 'Full-load COP', 'cop', 'COP_{full}'], ['rtf', 'Run-time fraction', 'r', 'RTF']],
    symbols(m) { return dxSymbols(m); },
    equations(m) { return dxEquations(m); },
    flow(m) {
      const heat = m.family === 'dxHeat', two = m.curves.capft.vars.length === 2;
      const N = (id, t, c, r, label, key, u, extra) => Object.assign({ id, t, c, r, label, key, u }, extra || {});
      const nodes = [], edges = [];
      const air = heat ? (two ? 'T db,i' : '') : 'T wb,i';
      nodes.push(N('Todb', 'in', 0, 1, 'Outdoor air dry-bulb T', 'Todb', 'T'));
      if (!heat || two) nodes.push(N('Tin', 'in', 0, 0, heat ? 'Entering air dry-bulb T' : 'Entering air wet-bulb T', heat ? 'Tedb' : 'Twb', 'T'));
      nodes.push(
        N('par', 'par', 0, 2.2, 'Rated Q_rated, COP_rated', null, null, { text: (m2) => (m2.rated.capacity ? kw(m2.rated.capacity) + ' kW' : 'user') + ', ' + (m2.rated.cop ? 'COP ' + m2.rated.cop : 'COP user') }),
        N('ff', 'in', 0, 3.4, 'Air flow fraction', 'ff', 'r'),
        N('plrIn', 'in', 0, 4.6, 'Part-load ratio PLR = Q / Q_full', 'plrIn', 'r'),
        N('capft', 'curve', 1, 0, 'CAPFT' + (two ? '(' + (heat ? 'Tdb,i' : 'Twb,i') + ', Todb)' : '(Todb)'), 'capft', 'r', { curve: 'capft' }),
        N('eirft', 'curve', 1, 1, 'EIRFT' + (two ? '(' + (heat ? 'Tdb,i' : 'Twb,i') + ', Todb)' : '(Todb)'), 'eirft', 'r', { curve: 'eirft' }),
        N('capfff', 'curve', 1, 3, 'CAPFFF(flow fraction)', 'capfff', 'r', { curve: 'capfff' }),
        N('eirfff', 'curve', 1, 4, 'EIRFFF(flow fraction)', 'eirfff', 'r', { curve: 'eirfff' }),
        N('plf', 'curve', 1, 5.1, 'PLF(PLR), floor 0.7', 'plf', 'r', { curve: 'plf' }),
        N('Qfull', 'calc', 2, 0.5, 'Q_full = Q_rated x CAPFT x CAPFFF', 'Qfull', 'W'),
        N('EIR', 'calc', 2, 2.1, 'EIR = EIRFT x EIRFFF / COP_rated', 'EIR', 'r'),
        N('rtf', 'calc', 2, 4.6, 'RTF = PLR / PLF', 'rtf', 'r'),
        N('Pfull', 'calc', 3, 1.3, 'P_full = Q_full x EIR', 'Pfull', 'W'),
        N('Q', 'out', 4, 0, heat ? 'Heating delivered Q = Q_full x PLR' : 'Cooling delivered Q = Q_full x PLR', 'Q', 'W'),
        N('P', 'out', 4, 2.5, 'Electric power P = P_full x RTF', 'P', 'W'),
        N('COP', 'out', 5, 1.2, 'COP = Q / P', 'COP', 'cop'));
      const tin = nodes.some((n) => n.id === 'Tin');
      if (tin) edges.push(['Tin', 'capft'], ['Tin', 'eirft']);
      edges.push(['Todb', 'capft'], ['Todb', 'eirft'], ['ff', 'capfff'], ['ff', 'eirfff'], ['plrIn', 'plf'], ['plrIn', 'rtf'], ['plf', 'rtf'],
        ['capft', 'Qfull'], ['capfff', 'Qfull'], ['par', 'Qfull'], ['eirft', 'EIR'], ['eirfff', 'EIR'], ['par', 'EIR'], ['Qfull', 'Pfull'], ['EIR', 'Pfull'],
        ['Qfull', 'Q'], ['plrIn', 'Q'], ['Pfull', 'P'], ['rtf', 'P'], ['Q', 'COP'], ['P', 'COP']);
      return { cols: ['Measurements', 'Curve look-up', 'Corrections', 'Full-load power', 'Results', 'Efficiency'], nodes, edges };
    },
  };

  /* ================= 4. DX heating coil ================= */
  const dxHeat = Object.assign({}, dxCool, {
    id: 'dxHeat', title: 'DX heating coil (air-source heat pump, EIR form)', cooling: false,
    measurements(m) {
      const cap = m.curves.capft, ff = m.curves.capfff;
      const two = cap.vars.length === 2;
      const xr = two ? lim(cap, 'x') : [15, 25], yr = lim(cap, two ? 'y' : 'x');
      const list = [];
      if (two) list.push(M('Tedb', 'T_{db,i}', 'Entering air dry-bulb temperature', 'temp', xr, Math.min(xr[1], Math.max(xr[0], 21.11)), 'measured', 'Return/mixed-air temperature sensor', 'CAPFT, EIRFT'));
      list.push(M('Todb', 'T_{o,db}', 'Outdoor air dry-bulb temperature', 'temp', yr, Math.min(yr[1], Math.max(yr[0], 8.33)), 'measured', 'Outdoor dry-bulb temperature sensor', 'CAPFT, EIRFT'));
      list.push(M('ff', '\\mathit{ff}', 'Air flow fraction', 'ratio', lim(ff, 'x'), 1, 'measured', 'Supply-fan airflow (airflow station, fan speed or design assumption = 1)', 'CAPFFF, EIRFFF'));
      list.push(M('plr', 'PLR', 'Part-load ratio', 'ratio', [0, 1], 0.6, 'derived', 'Sensible heating load divided by steady-state capacity; or compressor run-time fraction', 'PLFFPLR'));
      return list;
    },
    compute(m, op) {
      const cur = m.curves, v = {};
      const Tx = (curve) => (curve.vars.length === 2 ? [op.Tedb, op.Todb] : [op.Todb]);
      const a = cv(cur.capft, Tx(cur.capft)); v.capft = a.value;
      const b = cv(cur.eirft, Tx(cur.eirft)); v.eirft = b.value;
      const c = cv(cur.capfff, [op.ff]); v.capfff = c.value;
      const d = cv(cur.eirfff, [op.ff]); v.eirfff = d.value;
      v.Tedb = op.Tedb; v.Todb = op.Todb; v.ff = op.ff; v.plrIn = op.plr;
      v.Qfull = op.Qref * v.capft * v.capfff;
      v.EIR = (1 / op.COPref) * v.eirft * v.eirfff;
      v.Pfull = v.Qfull * v.EIR;
      const pl = cv(cur.plf, [op.plr]);
      v.plfRaw = pl.value; v.plf = Math.max(pl.value, 0.7);
      v.rtf = op.plr > 0 ? Math.min(op.plr / v.plf, 1) : 0;
      v.P = v.Pfull * v.rtf; v.Q = v.Qfull * op.plr;
      v.COP = v.P > 0 ? v.Q / v.P : null; v.COPfull = v.EIR > 0 ? 1 / v.EIR : null;
      v.Qcond = v.Q - v.P;
      v.flags = { capft: a.outOfRange.length > 0, eirft: b.outOfRange.length > 0, capfff: c.outOfRange.length > 0, eirfff: d.outOfRange.length > 0, plf: pl.outOfRange.length > 0 };
      return v;
    },
    outputs: [['P', 'Electric power', 'W', 'P'], ['Q', 'Heating delivered', 'W', 'Q'], ['COP', 'COP', 'cop', 'COP'], ['Qfull', 'Full-load capacity', 'W', 'Q_{full}'], ['COPfull', 'Full-load COP', 'cop', 'COP_{full}'], ['rtf', 'Run-time fraction', 'r', 'RTF']],
    symbols(m) { return dxSymbols(m); },
    equations(m) { return dxEquations(m); },
    flow(m) { return dxCool.flow(m); },
  });

  /* ================= 5. Water-to-air equation-fit ================= */
  const w2a = {
    id: 'w2a', title: 'Water-to-air heat pump (equation-fit, linear in normalised variables)',
    measurements(m) {
      const cool = m.mode === 'cooling';
      const cap = m.curves.cap;
      const T = (c) => TREF_W2A;
      const rngK = (curve, v) => lim(curve, v).map((x) => x === null ? null : x * TREF_W2A - 273.15);
      const list = [];
      if (cool) {
        list.push(M('Twb', 'T_{wb}', 'Entering air wet-bulb temperature', 'temp', rngK(cap, 'w'), 19, 'measured', 'Return-air dry-bulb and RH sensors', 'Q_tot, P'));
        list.push(M('Tdb', 'T_{db}', 'Entering air dry-bulb temperature', 'temp', m.curves.sens ? rngK(m.curves.sens, 'v') : [20, 30], 27, 'measured', 'Return-air dry-bulb sensor', 'Q_sens'));
        list.push(M('Tw', 'T_{w,in}', 'Entering source-water temperature', 'temp', rngK(cap, 'x'), 30, 'measured', 'Source-loop supply temperature sensor', 'Q_tot, Q_sens, P'));
      } else {
        list.push(M('Tdb', 'T_{db}', 'Entering air dry-bulb temperature', 'temp', rngK(cap, 'w'), 20, 'measured', 'Return-air dry-bulb sensor', 'Q_h, P_h'));
        list.push(M('Tw', 'T_{w,in}', 'Entering source-water temperature', 'temp', rngK(cap, 'x'), 20, 'measured', 'Source-loop supply temperature sensor', 'Q_h, P_h'));
      }
      list.push(M('Vair', '\\dot V_{a}/\\dot V_{a,ref}', 'Air flow ratio', 'ratio', lim(cap, 'y'), 1, 'measured', 'Supply-fan airflow or fan speed', 'all curves'));
      list.push(M('Vw', '\\dot V_{w}/\\dot V_{w,ref}', 'Water flow ratio', 'ratio', lim(cap, 'z'), 1, 'measured', 'Source-loop flow meter or pump speed', 'all curves'));
      list.push(M('plr', 'PLR', 'Part-load ratio', 'ratio', [0, 1], 1, 'derived', 'Load / full-load capacity; or compressor duty cycle', 'P average'));
      return list;
    },
    defaults(m) {
      const o = {}; this.measurements(m).forEach((x) => { o[x.key] = x.def; });
      const rr = m.rated.rawRated || {}, cool = m.mode === 'cooling';
      const F = (x) => (x - 32) / 1.8;
      if (cool) { o.Twb = F(rr.clgEWB_F); o.Tdb = F(rr.clgEDB_F); o.Tw = F(rr.clgEWT_F); } else { o.Tdb = F(rr.htgEDB_F); o.Tw = F(rr.htgEWT_F); }
      o.Qref = m.rated.capacity; o.COPref = m.rated.cop; o.userRated = false;
      return o;
    },
    compute(m, op) {
      const cool = m.mode === 'cooling', cur = m.curves, v = {};
      const K = (t) => (t + 273.15) / TREF_W2A;
      let a, b, s = null;
      v.Vair = op.Vair; v.Vw = op.Vw; v.Tw = op.Tw; v.Tdb = op.Tdb; v.Twb = op.Twb;
      if (cool) {
        a = cv(cur.cap, [K(op.Twb), K(op.Tw), op.Vair, op.Vw]);
        b = cv(cur.pwr, [K(op.Twb), K(op.Tw), op.Vair, op.Vw]);
        if (cur.sens) s = cv(cur.sens, [K(op.Tdb), K(op.Twb), K(op.Tw), op.Vair, op.Vw]);
      } else {
        a = cv(cur.cap, [K(op.Tdb), K(op.Tw), op.Vair, op.Vw]);
        b = cv(cur.pwr, [K(op.Tdb), K(op.Tw), op.Vair, op.Vw]);
      }
      v.capf = a.value; v.pwrf = b.value; v.sensf = s ? s.value : null;
      v.Qfull = op.Qref * v.capf;
      v.Pref = op.Qref / op.COPref;
      v.Pfull = v.Pref * v.pwrf;
      v.Qsens = s ? op.Qref * v.sensf : null;
      v.Qlat = s ? v.Qfull - v.Qsens : null;
      v.Q = v.Qfull * op.plr; v.P = v.Pfull * op.plr;
      v.COP = v.Pfull > 0 ? v.Qfull / v.Pfull : null;
      v.COPfull = v.COP;
      v.Qsrc = cool ? v.Qfull + v.Pfull : v.Qfull - v.Pfull;
      v.plr = op.plr;
      v.flags = { cap: a.outOfRange.length > 0 || a.outClamped, pwr: b.outOfRange.length > 0 || b.outClamped, sens: s ? s.outOfRange.length > 0 : false };
      return v;
    },
    outputs: [['P', 'Electric power', 'W', 'P'], ['Q', 'Capacity delivered', 'W', 'Q'], ['COP', 'COP', 'cop', 'COP'], ['Qfull', 'Full-load capacity', 'W', 'Q_{full}'], ['Qsens', 'Full-load sensible capacity', 'W', 'Q_{sens}'], ['Qsrc', 'Source-water heat exchange', 'W', 'Q_{source}']],
    symbols(m) {
      const cool = m.mode === 'cooling';
      return [
        ['Q_{ref},\\ COP_{ref},\\ P_{ref}', 'Rated capacity, COP and power (P_ref = Q_ref / COP_ref)'],
        [cool ? 'T_{wb},\\ T_{db}' : 'T_{db}', cool ? 'Entering air wet-bulb and dry-bulb temperature' : 'Entering air dry-bulb temperature'], ['T_{w,in}', 'Entering source-water temperature'],
        ['\\dot V_a/\\dot V_{a,ref},\\ \\dot V_w/\\dot V_{w,ref}', 'Air and water flow ratios (actual / rated)'], ['f_Q,\\ f_P' + (cool ? ',\\ f_S' : ''), 'Capacity, power' + (cool ? ' and sensible-capacity' : '') + ' ratios from the curves (1 = rated)'],
        ['Q_{full},\\ P_{full}', 'Full-load capacity and electric power'], ...(cool ? [['Q_{sens}', 'Full-load sensible capacity']] : []),
        ['PLR', 'Part-load ratio = Q / Q_full (compressor duty cycle)'], ['Q,\\ P', 'Capacity delivered and electric power'], ['COP', 'COP = Q / P'], ['Q_{source}', 'Heat exchanged with the source water = Q + P (cooling) or Q - P (heating)'],
      ];
    },
    equations(m) {
      const cool = m.mode === 'cooling', r = m.rated;
      const out = [];
      const sym = cool ? { w: 'T_{wb}/T_{ref}', x: 'T_{w,in}/T_{ref}', y: '\\dot V_{a}/\\dot V_{a,ref}', z: '\\dot V_{w}/\\dot V_{w,ref}' } : { w: 'T_{db}/T_{ref}', x: 'T_{w,in}/T_{ref}', y: '\\dot V_{a}/\\dot V_{a,ref}', z: '\\dot V_{w}/\\dot V_{w,ref}' };
      const sym5 = { v: 'T_{db}/T_{ref}', w: 'T_{wb}/T_{ref}', x: 'T_{w,in}/T_{ref}', y: '\\dot V_{a}/\\dot V_{a,ref}', z: '\\dot V_{w}/\\dot V_{w,ref}' };
      out.push(E('Normalised variables', 'T_{ref}=283.15\\ \\text{K},\\qquad \\dot V/\\dot V_{ref} = \\text{flow ratio}', 'Temperatures (in K) are divided by a reference temperature; flows by their rated values. Curves return a ratio to the rated value. (The EnergyPlus Engineering Reference states 283 K for the unitary equation-fit coil, whereas 283.15 K reproduces the rated points of this dataset more closely; the difference is small.)'));
      out.push(E('Full-load capacity and power', 'Q_{full} = Q_{ref}\\,f_Q,\\qquad P_{full} = P_{ref}\\,f_P,\\qquad P_{ref}=\\dfrac{Q_{ref}}{COP_{ref}}', 'Q_ref = ' + (r.capacity ? kw(r.capacity) + ' kW' : 'n/a') + ', COP_ref = ' + (r.cop ? f(r.cop) : 'n/a') + ' (' + (cool ? 'from catalogue EER' : 'catalogue COP') + ' at the rated point listed in the IDF header).'));
      {
        const cp = m.curves.cap, pw = m.curves.pwr, se = m.curves.sens;
        out.push(Object.assign(E('Flow ratios', '\\dfrac{\\dot V_{a}}{\\dot V_{a,ref}},\\qquad \\dfrac{\\dot V_{w}}{\\dot V_{w,ref}}',
          'Actual air and source-water flow divided by the rated flows (sensors 3 and 5), inputs of every curve. The rated flows are not given in this dataset: take them from the catalogue.'), {
          rows: [
            ['Valid air flow ratio V_a / V_a,ref', rangeTxt(cp && cp.limits.y)],
            ['Valid water flow ratio V_w / V_w,ref', rangeTxt(cp && cp.limits.z)],
            ['f_Q output range (clamped to)', rangeTxt(cp && cp.outLimits)],
            ['f_P output range (clamped to)', rangeTxt(pw && pw.outLimits)],
            ...(cool && se ? [['f_S output range (clamped to)', rangeTxt(se.outLimits)]] : []),
          ],
        }));
      }
      out.push(curveBlock(m, 'cap', cool ? 'Total cooling capacity ratio f_Q' : 'Heating capacity ratio f_Q', sym, 'f_Q'));
      out.push(curveBlock(m, 'pwr', cool ? 'Cooling power ratio f_P' : 'Heating power ratio f_P', sym, 'f_P'));
      if (cool && m.curves.sens) {
        out.push(E('Full-load sensible capacity', 'Q_{sens} = Q_{ref}\\,f_S', 'The latent part is Q_full \u2212 Q_sens.'));
        out.push(curveBlock(m, 'sens', 'Sensible cooling capacity ratio f_S', sym5, 'f_S'));
      }
      out.push(E('Part-load ratio (PLR)', 'PLR = \\dfrac{Q}{Q_{full}}', 'Fraction of the full-load capacity the unit has to deliver; since the dataset has no part-load-fraction curve, it equals the compressor duty cycle (assumption). PLR is an input of the model.'));
      out.push(E('Delivered capacity, power and COP', 'Q = Q_{full}\\,PLR,\\qquad P = P_{full}\\,PLR,\\qquad COP = \\dfrac{Q}{P},\\qquad Q_{source} = ' + (cool ? 'Q + P' : 'Q - P'), 'Power covers the compressor only (no fan or pump). Q_source is the heat exchanged with the source water.'));
      return out.filter(Boolean);
    },
    flow(m) {
      const cool = m.mode === 'cooling', hasSens = cool && !!m.curves.sens;
      const N = (id, t, c, r, label, key, u, extra) => Object.assign({ id, t, c, r, label, key, u }, extra || {});
      const nodes = [], edges = [];
      let r = 0;
      const inN = (id, label, key, u) => { nodes.push(N(id, 'in', 0, r, label, key, u)); r += 1; };
      if (cool) inN('Twb', 'Entering air wet-bulb T', 'Twb', 'T');
      inN('Tdb', 'Entering air dry-bulb T', 'Tdb', 'T');
      inN('Tw', 'Entering source-water T', 'Tw', 'T');
      inN('Vair', 'Air flow ratio', 'Vair', 'r');
      inN('Vw', 'Water flow ratio', 'Vw', 'r');
      inN('plr', 'Part-load ratio PLR = Q / Q_full', 'plr', 'r');
      nodes.push(
        N('norm', 'calc', 1, cool ? 1 : 0.5, 'Normalise temperatures: T[K] / 283.15', null, null, { text: () => 'T / 283.15 K' }),
        N('par', 'par', 1, cool ? 4.3 : 3.5, 'Rated Q_ref, COP_ref', null, null, { text: (m2) => kw(m2.rated.capacity || 0) + ' kW, COP ' + f(m2.rated.cop || 0) }),
        N('cap', 'curve', 2, 0, 'Capacity ratio f_Q (4 inputs)', 'capf', 'r', { curve: 'cap' }),
        N('pwr', 'curve', 2, 1.3, 'Power ratio f_P (4 inputs)', 'pwrf', 'r', { curve: 'pwr' }),
        N('Qfull', 'calc', 3, 0, 'Q_full = Q_ref x f_Q', 'Qfull', 'W'),
        N('Pfull', 'calc', 3, 1.3, 'P_full = P_ref x f_P', 'Pfull', 'W'),
        N('Q', 'out', 4, 0, 'Capacity Q = Q_full x PLR', 'Q', 'W'),
        N('P', 'out', 4, 1.3, 'Electric power P = P_full x PLR', 'P', 'W'),
        N('COP', 'out', 5, 0.65, 'COP = Q / P', 'COP', 'cop'));
      if (hasSens) nodes.push(N('sens', 'curve', 2, 2.6, 'Sensible ratio f_S (5 inputs)', 'sensf', 'r', { curve: 'sens' }), N('Qsens', 'calc', 3, 2.6, 'Q_sens = Q_ref x f_S', 'Qsens', 'W'));
      edges.push(['Tdb', 'norm'], ['Tw', 'norm'], ['norm', 'cap'], ['norm', 'pwr'], ['Vair', 'cap'], ['Vw', 'cap'], ['Vair', 'pwr'], ['Vw', 'pwr'],
        ['cap', 'Qfull'], ['par', 'Qfull'], ['pwr', 'Pfull'], ['par', 'Pfull'], ['Qfull', 'Q'], ['plr', 'Q'], ['Pfull', 'P'], ['plr', 'P'], ['Q', 'COP'], ['P', 'COP']);
      if (cool) edges.push(['Twb', 'norm']);
      if (hasSens) edges.push(['norm', 'sens'], ['Vair', 'sens'], ['Vw', 'sens'], ['sens', 'Qsens'], ['par', 'Qsens']);
      return { cols: ['Measurements', 'Normalise & rated', 'Curve look-up', 'Scale to rated', 'Results', 'Efficiency'], nodes, edges };
    },
  };

  const FAMILIES = { chillerEIR, chillerReformEIR, dxCool, dxHeat, w2a };

  /* Input boxes in every flowchart take name and symbol from measurements(), so Measurements, Equations and Flowchart agree. */
  const plainSym = (tex) => tex.replace(/\\mathit/g, '').replace(/\\dot V/g, 'V\u0307').replace(/\\dot m/g, 'm\u0307').replace(/\\ |\\,/g, ' ').replace(/_\{([^}]*)\}/g, '_$1').replace(/[{}\\]/g, '');
  for (const fam of Object.values(FAMILIES)) {
    const raw = fam.flow;
    fam.flow = function (m) {
      const fl = raw.call(this, m);
      const ms = FAMILIES[m.family].measurements(m);
      for (const n of fl.nodes) {
        if (n.t !== 'in') continue;
        const mm = ms.find((x) => x.key === (n.key === 'plrIn' ? 'plr' : n.key));
        if (!mm) continue;
        if (!/=/.test(n.label)) n.label = mm.name;
        const ps = plainSym(mm.sym);
        if (!n.label.includes(ps)) n.sym = ps;
      }
      return fl;
    };
  }
  const FAMILY_LABEL = { chillerEIR: 'Chiller - EIR', chillerReformEIR: 'Chiller - Reformulated EIR', dxCool: 'DX cooling coil', dxHeat: 'DX heating coil', w2a: 'Water-to-air heat pump' };

  /** Default operating point (including rated overrides) for a model */
  function defaultOp(m) {
    const fam = FAMILIES[m.family];
    return fam.defaults ? fam.defaults(m) : {};
  }
  return { FAMILIES, FAMILY_LABEL, defaultOp, RHO, CP, TREF_W2A };
});
