/* Interactive views: Flowchart, Curves, Compare. */
(function () {
  'use strict';
  const App = window.App, S = App.state, FAMS = Families.FAMILIES, TREF = Families.TREF_W2A;
  const { $, $$, esc } = App;
  const lin = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
  const safe = (fn, dflt) => { try { return fn(); } catch (e) { console.error(e); return dflt; } };

  /* ---------- operating-point panel ---------- */
  function activeMeasurements(m, op) {
    const ms = FAMS[m.family].measurements(m);
    if (m.kind !== 'chiller') return ms;
    return ms.filter((x) => (op.loadMode === 'plr' ? !['Tchw_in', 'Vchw'].includes(x.key) : x.key !== 'plrIn'));
  }
  const toD = (x, val) => (x.type === 'temp' ? App.dispT(val) : x.type === 'flow' ? val * 1000 : val);
  const fromD = (x, val) => (x.type === 'temp' ? App.fromDispT(val) : x.type === 'flow' ? val / 1000 : val);
  const unitOf = (x) => (x.type === 'temp' ? App.tUnit() : x.type === 'flow' ? 'L/s' : '');
  const dp = (x) => (x.type === 'temp' ? 1 : x.type === 'flow' ? 2 : 3);

  function opPanel(host, m, onChange) {
    const op = App.getOp(m), fam = FAMS[m.family], ms = fam.measurements(m);
    let h = '';
    if (m.kind === 'chiller') {
      h += `<div class="ctl" style="grid-column:1/-1"><label>Load input</label><div class="seg"><button data-lm="plr" class="${op.loadMode === 'plr' ? 'on' : ''}">Load fraction (of reference capacity)</button><button data-lm="sensors" class="${op.loadMode !== 'plr' ? 'on' : ''}">From sensors (return T and flow)</button></div></div>`;
    }
    for (const x of ms) {
      const dis = m.kind === 'chiller' && ((op.loadMode === 'plr' && ['Tchw_in', 'Vchw'].includes(x.key)) || (op.loadMode !== 'plr' && x.key === 'plrIn'));
      const lo = toD(x, x.min), hi = toD(x, x.max), val = toD(x, op[x.key]);
      const oor = op[x.key] < x.min - 1e-9 || op[x.key] > x.max + 1e-9;
      h += `<div class="ctl ${oor ? 'oor' : ''}" data-k="${x.key}" ${dis ? 'style="opacity:.4"' : ''}><label><span>${App.tex(x.sym)} <span title="${esc(x.source)}">${esc(x.name)}</span></span><em>${val.toFixed(dp(x))} ${unitOf(x)}</em></label>
        <div class="sl"><input type="range" min="${Math.min(lo, hi)}" max="${Math.max(lo, hi)}" step="${(Math.abs(hi - lo) / 400) || 0.01}" value="${val}" ${dis ? 'disabled' : ''}><input type="number" step="any" value="${val.toFixed(dp(x) + 1)}" ${dis ? 'disabled' : ''}></div></div>`;
    }
    if (op.userRated) {
      h += `<div class="ctl" data-r="Qref"><label><span>Rated capacity Q<sub>rated</sub> (user-supplied)</span><em>${(op.Qref / 1000).toFixed(2)} kW</em></label><input type="number" step="any" value="${(op.Qref / 1000).toFixed(3)}"></div>
            <div class="ctl" data-r="COPref"><label><span>Rated COP (user-supplied)</span><em>${(+op.COPref).toFixed(2)}</em></label><input type="number" step="any" value="${op.COPref}"></div>`;
    }
    h += `<div class="ctl" style="align-self:end"><button class="btn" id="resetOp">Reset to rated conditions</button></div>`;
    host.innerHTML = `<div class="oppanel">${h}</div>`;
    $$('[data-lm]', host).forEach((b) => b.addEventListener('click', () => { op.loadMode = b.dataset.lm; opPanel(host, m, onChange); onChange(); }));
    $$('.ctl[data-k]', host).forEach((c) => {
      const x = ms.find((q) => q.key === c.dataset.k), rng = $('input[type=range]', c), num = $('input[type=number]', c), em = $('em', c);
      const set = (dv, fromRange) => {
        if (isNaN(dv)) return;
        op[x.key] = fromD(x, dv);
        em.textContent = dv.toFixed(dp(x)) + ' ' + unitOf(x);
        if (fromRange) num.value = dv.toFixed(dp(x) + 1); else rng.value = dv;
        c.classList.toggle('oor', op[x.key] < x.min - 1e-9 || op[x.key] > x.max + 1e-9);
        onChange();
      };
      rng.addEventListener('input', () => set(parseFloat(rng.value), true));
      num.addEventListener('input', () => set(parseFloat(num.value), false));
    });
    $$('.ctl[data-r]', host).forEach((c) => {
      const inp = $('input', c), k = c.dataset.r;
      inp.addEventListener('input', () => { const v = parseFloat(inp.value); if (!(v > 0)) return; op[k] = k === 'Qref' ? v * 1000 : v; $('em', c).textContent = k === 'Qref' ? v.toFixed(2) + ' kW' : v.toFixed(2); onChange(); });
    });
    $('#resetOp', host).addEventListener('click', () => { delete S.ops[m.id]; App.render(); });
  }
  function bindToggle(host) {
    const card = host.querySelector('#opcard'), btn = host.querySelector('[data-toggle-op]');
    if (!card || !btn) return;
    const apply = () => { card.classList.toggle('collapsed', !!S.ui.opCollapsed); btn.textContent = S.ui.opCollapsed ? 'Show' : 'Hide'; };
    btn.addEventListener('click', () => { S.ui.opCollapsed = !S.ui.opCollapsed; apply(); });
    apply();
  }
  function kpis(m, v) {
    const fam = FAMS[m.family];
    const cells = fam.outputs.map(([k, l, u, sym]) => `<div class="kpi ${k === 'P' ? 'main-kpi' : ''}"><div class="v">${esc(App.fmtU(u, v[k]))}</div><div class="l">${esc(l)}${App.texPlain(sym) === l ? '' : ' ' + App.tex(sym)}</div></div>`);
    const bad = (v.P !== undefined && v.P <= 0 && (v.Q || 0) > 0) || (v.eirfplr !== undefined && v.eirfplr <= 0);
    return (bad ? '<div class="note warn" style="width:100%;margin:0 0 4px"><b>Non-physical result:</b> the fitted curve returns a value \u2264 0 at this operating point (typical for the Reformulated EIR PLR curve at low part-load and high condenser temperature). EnergyPlus would produce the same value; treat the result as outside the usable range of this fit.</div>' : '') + cells.join('');
  }

  /* ================= Flowchart ================= */
  App.views.flowchart = function (host, m) {
    host.innerHTML = `<div class="card" id="opcard"><h3 class="optitle"><span>Operating point <span class="muted small">(sliders are limited to the fitted range of the curves)</span></span><button class="link" data-toggle-op>Hide</button></h3><div id="op"></div></div>
      <div id="kp" class="kpis"></div>
      <div class="legend"><span><i style="background:var(--n-in);border-color:var(--n-in-b)"></i>Measurement</span><span><i style="background:var(--n-curve);border-color:var(--n-curve-b)"></i>Curve (from IDF)</span><span><i style="background:var(--n-calc);border-color:var(--n-calc-b)"></i>Calculation</span><span><i style="background:var(--n-par);border-color:var(--n-par-b)"></i>Rated parameter</span><span><i style="background:var(--n-out);border-color:var(--n-out-b)"></i>Output</span><span><i style="background:transparent;border-color:var(--warn)"></i>Outside fitted range</span><label style="margin-left:auto"><input type="checkbox" id="fitFlow"> Actual size (scroll)</label></div>
      <div id="fw" class="flowwrap"></div>
      <div class="small muted" style="margin-top:8px">Hover a box for its full name. Values update live. The flowchart shows the EnergyPlus calculation order; &rho;c<sub>p</sub> of water is taken as 4.177 MJ/(m&sup3;&middot;K).</div>`;
    const ms = FAMS[m.family].measurements(m), ranges = {};
    ms.forEach((x) => { ranges[x.key] = [x.min, x.max]; });
    const update = () => {
      const op = App.getOp(m);
      const v = safe(() => App.compute(m, op), null);
      if (!v) { $('#fw', host).innerHTML = '<div class="empty">This model has a missing curve and cannot be evaluated.</div>'; return; }
      $('#kp', host).innerHTML = kpis(m, v);
      $('#fw', host).innerHTML = Flowchart.render(FAMS[m.family].flow(m), m, v, op, App.fmtU, ranges);
      Flowchart.bind($('#fw', host));
    };
    $('#fitFlow', host).addEventListener('change', (e) => $('#fw', host).classList.toggle('actual', e.target.checked));
    opPanel($('#op', host), m, update);
    bindToggle(host);
    update();
  };

  /* ================= Curves ================= */
  /** "rated" value of a model variable (what the catalogue rating point uses), in the variable's own units */
  function ratedValue(m, key) {
    if (key === 'plr' || key === 'plrIn' || key === 'ff' || key === 'Vair' || key === 'Vw') return 1;      // full load, rated flows
    const r = m.rated;
    if (key === 'Tcl') return r.condT;
    if (key === 'Tchw_in' && r.chwFlow && r.capacity) return r.chwLeaveT + r.capacity / (Families.RHO * Families.CP * r.chwFlow);
    return Families.defaultOp(m)[key];
  }
  const ratedArg = (m, a) => { const val = ratedValue(m, a.key); return val === undefined || val === null ? null : (a.kind === 'Tn' ? (val + 273.15) / TREF : val); };
  const TAG_ORDER = ['min', 'rated', 'max', 'current'];
  /** The only series shown for a second axis: minimum, rated, maximum and the current operating value (levels that coincide are merged). */
  function levelSet(lo, hi, rated, cur) {
    const tol = 0.005 * (hi - lo), cl = (x) => Math.min(hi, Math.max(lo, x));
    const items = [[lo, 'min']];
    if (rated !== null && rated !== undefined && isFinite(rated)) items.push([cl(rated), 'rated']);
    items.push([hi, 'max']);
    if (cur !== null && cur !== undefined && isFinite(cur) && cur >= lo - 1e-9 && cur <= hi + 1e-9) items.push([cur, 'current']);
    items.sort((p, q) => p[0] - q[0]);
    const out = [];
    for (const [val, tag] of items) { const last = out[out.length - 1]; if (last && Math.abs(last.v - val) <= tol) last.tags.push(tag); else out.push({ v: val, tags: [tag] }); }
    out.forEach((o) => o.tags.sort((p, q) => TAG_ORDER.indexOf(p) - TAG_ORDER.indexOf(q)));
    return out;
  }
  function levelStyle(tags) {
    if (tags.includes('rated')) return { color: Charts.css('--s1'), dash: 'solid', width: 3 };
    if (tags.includes('min')) return { color: Charts.css('--s2'), dash: 'dash', width: 2.2 };
    if (tags.includes('max')) return { color: Charts.css('--s3'), dash: 'dot', width: 2.4 };
    return { color: Charts.theme().text, dash: 'dashdot', width: 2 };
  }
  const outDef = (m, key) => FAMS[m.family].outputs.find((o) => o[0] === key) || FAMS[m.family].outputs[0];
  const yConv = (u, val) => (val === null || val === undefined || !isFinite(val) ? null : u === 'W' ? val / 1000 : u === 'T' ? App.dispT(val) : val);
  const yLab = (o) => o[1] + ' ' + App.texHtml(o[3]) + (o[2] === 'W' ? ' (kW)' : o[2] === 'T' ? ' (' + App.tUnit() + ')' : '');
  const axT = (x) => x.name + ' ' + App.texHtml(x.sym) + (unitOf(x) ? ' (' + unitOf(x) + ')' : '');

  App.views.curves = function (host, m) {
    host.innerHTML = `<div class="card" id="opcard"><h3 class="optitle"><span>Operating point <span class="muted small">(held fixed for variables that are not swept)</span></span><button class="link" data-toggle-op>Hide</button></h3><div id="op"></div></div>
      <div id="kp" class="kpis sticky"></div>
      <div class="card"><h3>Model response: power, capacity and COP</h3><div class="toolbar" id="rctl"></div><div id="resp" class="chart tall"></div></div>
      <h3 style="margin:18px 0 8px">Individual performance curves</h3><div id="ccards" class="grid2"></div>`;
    const ui = (S.ui['resp:' + m.id] = S.ui['resp:' + m.id] || {});
    const op0 = App.getOp(m);
    const ms0 = activeMeasurements(m, op0);
    const dflt = { chillerEIR: 'Tcond', chillerReformEIR: 'Tcond', dxCool: 'Todb', dxHeat: 'Todb', w2a: 'Tw' }[m.family];
    ui.x = ui.x || dflt; ui.y = ui.y || 'P'; if (ui.s === undefined) ui.s = (ms0.find((x) => x.type === 'ratio' && x.key !== ui.x) || {}).key || ''; ui.view = ui.view || 'lines';
    const resp = () => {
      const op = App.getOp(m), fam = FAMS[m.family], ms = activeMeasurements(m, op);
      if (!ms.some((q) => q.key === ui.x)) ui.x = dflt;
      if (ui.s && !ms.some((q) => q.key === ui.s)) ui.s = '';
      const xm = ms.find((q) => q.key === ui.x), sm = ms.find((q) => q.key === ui.s), od = outDef(m, ui.y);
      const ctl = $('#rctl', host);
      if (!ctl.dataset.built || ctl.dataset.loadmode !== op.loadMode) {
        const opt = (arr, cur, none) => (none ? `<option value="">${none}</option>` : '') + arr.map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');
        ctl.innerHTML = `<div class="ctl"><label>X axis</label><select id="rx">${opt(ms.map((q) => [q.key, q.name + ' (' + App.texPlain(q.sym) + ')']), ui.x)}</select></div>
          <div class="ctl"><label>Y axis</label><select id="ry">${opt(fam.outputs.map((o) => [o[0], o[1] + ' (' + App.texPlain(o[3]) + ')']), ui.y)}</select></div>
          <div class="ctl"><label>Series / second axis</label><select id="rs">${opt(ms.filter((q) => q.key !== ui.x).map((q) => [q.key, q.name + ' (' + App.texPlain(q.sym) + ')']), ui.s, '(none)')}</select></div>
          <div class="ctl"><label>View</label><select id="rv"><option value="lines" ${ui.view === 'lines' ? 'selected' : ''}>Lines</option><option value="heat" ${ui.view === 'heat' ? 'selected' : ''}>Contour map (X × series)</option></select></div>`;
        ctl.dataset.built = '1'; ctl.dataset.loadmode = op.loadMode;
        $('#rx', ctl).onchange = (e) => { ui.x = e.target.value; ctl.dataset.built = ''; resp(); };
        $('#ry', ctl).onchange = (e) => { ui.y = e.target.value; resp(); };
        $('#rs', ctl).onchange = (e) => { ui.s = e.target.value; resp(); };
        $('#rv', ctl).onchange = (e) => { ui.view = e.target.value; resp(); };
      }
      const calc = (o) => { const v = App.compute(m, o); return yConv(od[2], v[ui.y]); };
      const xs = lin(xm.min, xm.max, ui.view === 'heat' ? 36 : 70), th = Charts.theme();
      const xD = (x) => toD(xm, x);
      const mark = (xo, yo, name) => ({ x: [xD(xo)], y: [yo], mode: 'markers', marker: { size: 11, symbol: 'diamond', color: th.text, line: { color: Charts.css('--surface'), width: 2 } }, name: name || 'Current operating point', hovertemplate: '%{y:.3f} at %{x:.2f}<extra>operating point</extra>' });
      let data = [], lay;
      if (ui.view === 'heat' && sm) {
        const ys = lin(sm.min, sm.max, 36);
        const z = ys.map((yv) => xs.map((xv) => calc(Object.assign({}, op, { [xm.key]: xv, [sm.key]: yv }))));
        data = [{ type: 'contour', x: xs.map(xD), y: ys.map((q) => toD(sm, q)), z, colorscale: 'Viridis', contours: { showlabels: true, labelfont: { size: 10, color: '#fff' } }, colorbar: { title: { text: yLab(od), side: 'right' } }, hovertemplate: '%{z:.3f}<extra></extra>' },
          { x: [xD(op[xm.key])], y: [toD(sm, op[sm.key])], mode: 'markers', marker: { size: 11, symbol: 'diamond', color: '#fff', line: { color: '#000', width: 2 } }, name: 'Current', showlegend: false }];
        lay = Charts.layout({ x: axT(xm), y: axT(sm), legend: false, extra: { hovermode: 'closest' } });
      } else {
        const levels = sm ? levelSet(sm.min, sm.max, ratedValue(m, sm.key), op[sm.key]) : [null];
        levels.forEach((lv) => {
          const o2 = Object.assign({}, op); if (sm) o2[sm.key] = lv.v;
          const st = lv ? levelStyle(lv.tags) : { color: Charts.seriesColor(0), dash: 'solid', width: 2.4 };
          data.push({ x: xs.map(xD), y: xs.map((xv) => calc(Object.assign({}, o2, { [xm.key]: xv }))), mode: 'lines', line: { width: st.width, color: st.color, dash: st.dash }, name: sm ? `${App.texHtml(sm.sym)} = ${toD(sm, lv.v).toFixed(dp(sm))} ${unitOf(sm)} (${lv.tags.join(', ')})` : od[1], hovertemplate: '%{y:.3f}' });
        });
        data.push(mark(op[xm.key], calc(op)));
        lay = Charts.layout({ x: axT(xm), y: yLab(od), extra: { hovermode: 'x unified' } });
      }
      Charts.plot($('#resp', host), data, lay);
    };
    const update = () => { const v = safe(() => App.compute(m, App.getOp(m)), null); if (v) $('#kp', host).innerHTML = kpis(m, v); safe(resp); };
    opPanel($('#op', host), m, update);
    bindToggle(host);
    update();
    // individual curves
    const cc = $('#ccards', host);
    Object.keys(m.curves).forEach((role) => {
      const card = document.createElement('div'); card.className = 'card';
      cc.appendChild(card); curveCard(card, m, role);
    });
  };

  function curveCard(card, m, role) {
    const c = m.curves[role], amap = App.argMap(m, role), n = c.vars.length;
    const key = 'cc:' + m.id + ':' + role;
    const ui = (S.ui[key] = S.ui[key] || { x: 0, s: n > 1 ? 1 : -1, view: 'lines' });
    card.innerHTML = `<h3>${App.symHtml(App.ROLE_TITLE[role] || role)} <span class="muted small">IDF curve ${esc(c.name)} (${esc(c.type)})</span></h3>
      <div class="toolbar"><div class="ctl"><label>X axis</label><select class="cx">${amap.map((a, i) => `<option value="${i}" ${ui.x === i ? 'selected' : ''}>${esc(App.axisName(a))}</option>`).join('')}</select></div>
      ${n > 1 ? `<div class="ctl"><label>Series / second axis</label><select class="cs"><option value="-1" ${ui.s < 0 ? 'selected' : ''}>(none)</option>${amap.map((a, i) => `<option value="${i}" ${ui.s === i ? 'selected' : ''}>${esc(App.axisName(a))}</option>`).join('')}</select></div>
      <div class="ctl"><label>View</label><select class="cv"><option value="lines">Lines</option><option value="heat">Contour map</option><option value="surf">3-D surface</option></select></div>` : ''}</div>
      <div class="chart"></div><div class="small muted ch-note"></div>`;
    const draw = () => {
      let v = {}; try { v = App.compute(m, App.getOp(m)); } catch (e) { /* fall back to mid */ }
      const lims = c.vars.map((nm) => c.limits[nm]);
      const base = amap.map((a, i) => { const lv = v[a.key]; const l = lims[i]; return lv === undefined || lv === null || isNaN(lv) ? (l[0] + l[1]) / 2 : Math.min(l[1], Math.max(l[0], a.kind === 'Tn' ? (lv + 273.15) / TREF : lv)); });
      // NOTE: v holds temperatures in degC, so convert for normalised ('Tn') variables above
      const ev = (arg, o) => Curves.evaluate(c, arg, o).value;
      const D = (i, x) => App.toDisp(amap[i].kind, x);
      const th = Charts.theme(), el = $('.chart', card);
      let data = [], lay;
      const xi = ui.x, si = n > 1 ? (ui.s === xi ? -1 : ui.s) : -1;
      const [xlo, xhi] = lims[xi], ext = (xhi - xlo) * 0.2;
      const xsIn = lin(xlo, xhi, 80);
      const xsL = lin(xlo - ext, xlo, 12), xsR = lin(xhi, xhi + ext, 12);
      const noteEl = $('.ch-note', card);
      const outTxt = c.outLimits ? ` Output limited to [${Curves.fmt(c.outLimits[0])}, ${Curves.fmt(c.outLimits[1])}].` : '';
      if (ui.view === 'lines' || n === 1 || si < 0) {
        const levels = si >= 0 ? levelSet(lims[si][0], lims[si][1], ratedArg(m, amap[si]), base[si]) : [null];
        levels.forEach((lv) => {
          const mk = (xs, o) => xs.map((xv) => { const a = base.slice(); a[xi] = xv; if (si >= 0) a[si] = lv.v; return ev(a, o); });
          const st = lv ? levelStyle(lv.tags) : { color: Charts.seriesColor(App.colorIdx(m)), dash: 'solid', width: 2.2 };
          const col = st.color;
          const nm = si >= 0 ? `${App.texHtml(amap[si].sym)} = ${D(si, lv.v).toFixed(amap[si].kind === 'r' ? 2 : 1)} (${lv.tags.join(', ')})` : c.name;
          const ext_ = { extrapolate: true, rawOut: true };
          data.push({ x: xsL.map((q) => D(xi, q)), y: mk(xsL, ext_), mode: 'lines', line: { dash: 'dot', color: col, width: 1.5 }, opacity: 0.55, showlegend: false, hoverinfo: 'skip' });
          data.push({ x: xsR.map((q) => D(xi, q)), y: mk(xsR, ext_), mode: 'lines', line: { dash: 'dot', color: col, width: 1.5 }, opacity: 0.55, showlegend: false, hoverinfo: 'skip' });
          data.push({ x: xsIn.map((q) => D(xi, q)), y: mk(xsIn), mode: 'lines', line: { color: col, width: st.width, dash: st.dash }, name: nm, hovertemplate: '%{y:.4f}' });
        });
        lay = Charts.layout({ x: App.axisLabel(amap[xi]), y: App.symHtml(App.ROLE_ABBR[role] || role), legend: si >= 0, shapes: [Charts.rangeShape(D(xi, xlo), D(xi, xhi))] });
        noteEl.innerHTML = 'Shaded band = fitted input range; dotted = extrapolation beyond it (EnergyPlus clamps inputs there).' + outTxt + (n > 2 ? ' Other inputs held at the operating point.' : '');
      } else {
        const [ylo, yhi] = lims[si];
        const xs = lin(xlo, xhi, 40), ys = lin(ylo, yhi, 40);
        const z = ys.map((yv) => xs.map((xv) => { const a = base.slice(); a[xi] = xv; a[si] = yv; return ev(a); }));
        const X = xs.map((q) => D(xi, q)), Y = ys.map((q) => D(si, q));
        if (ui.view === 'surf') {
          data = [{ type: 'surface', x: X, y: Y, z, colorscale: 'Viridis', showscale: false, hovertemplate: 'x=%{x:.2f}<br>y=%{y:.2f}<br>value=%{z:.4f}<extra></extra>' }];
          lay = Charts.layout({ legend: false, extra: { margin: { l: 0, r: 0, t: 0, b: 0 }, scene: { xaxis: { title: App.axisLabel(amap[xi]) }, yaxis: { title: App.axisLabel(amap[si]) }, zaxis: { title: App.symHtml(App.ROLE_ABBR[role] || role) } } } });
        } else {
          data = [{ type: 'contour', x: X, y: Y, z, colorscale: 'Viridis', contours: { showlabels: true, labelfont: { size: 10, color: '#fff' } }, colorbar: { thickness: 12 }, hovertemplate: '%{z:.4f}<extra></extra>' }];
          lay = Charts.layout({ x: App.axisLabel(amap[xi]), y: App.axisLabel(amap[si]), legend: false, extra: { hovermode: 'closest' } });
        }
        noteEl.innerHTML = 'Plotted over the fitted input range.' + outTxt + (n > 2 ? ' Other inputs held at the operating point.' : '');
      }
      Charts.plot(el, data, lay);
    };
    $('.cx', card).onchange = (e) => { ui.x = +e.target.value; if (ui.s === ui.x) ui.s = n > 1 ? (ui.x === 0 ? 1 : 0) : -1; draw(); };
    const cs = $('.cs', card); if (cs) cs.onchange = (e) => { ui.s = +e.target.value; draw(); };
    const cvv = $('.cv', card); if (cvv) { cvv.value = ui.view; cvv.onchange = (e) => { ui.view = e.target.value; if (ui.view !== 'lines' && ui.s < 0) ui.s = ui.x === 0 ? 1 : 0; draw(); }; }
    safe(draw);
  }

  /* ================= Compare ================= */
  const SEM = {
    src: ['Heat-rejection / source-side temperature (condenser water, outdoor air or source water)', (m) => (m.kind === 'chiller' ? 'Tcond' : m.family === 'w2a' ? 'Tw' : 'Todb')],
    load: ['Load-side temperature (chilled-water setpoint or entering air)', (m) => (m.kind === 'chiller' ? 'Tchw_s' : m.family === 'dxCool' ? 'Twb' : m.family === 'dxHeat' ? (m.curves.capft.vars.length === 2 ? 'Tedb' : 'Todb') : m.mode === 'cooling' ? 'Twb' : 'Tdb')],
    plr: ['Part-load ratio', (m) => (m.kind === 'chiller' ? 'plrIn' : 'plr')],
    flow: ['Air flow fraction (coils / heat pumps)', (m) => (m.family === 'dxCool' || m.family === 'dxHeat' ? 'ff' : m.family === 'w2a' ? 'Vair' : null)],
  };
  const YOPTS = [['P', 'Electric power P (kW)'], ['Pn', 'Power per rated capacity P / Q_rated (kW/kW)'], ['Q', 'Capacity delivered Q (kW)'], ['COP', 'COP']];

  App.views.compare = function (host) {
    const models = S.sel.map(App.getModel);
    const ui = (S.ui.compare = S.ui.compare || { sem: 'src', y: 'P', role: '', xi: 0 });
    const roleCount = {}; models.forEach((m) => Object.keys(m.curves).forEach((r) => { roleCount[r] = (roleCount[r] || 0) + 1; }));
    const roles = Object.keys(roleCount).filter((r) => roleCount[r] >= 2);
    if (!roles.includes(ui.role)) ui.role = roles[0] || '';
    const fams = new Set(models.map((m) => m.family)), cools = new Set(models.map((m) => (m.family === 'dxHeat' || m.mode === 'heating' ? 'heat' : 'cool')));
    const metaVal = (m, ks) => { for (const k of ks) if (m.meta[k]) return m.meta[k]; return ''; };
    host.innerHTML = `
      ${fams.size > 1 || cools.size > 1 ? '<div class="note warn">The selected models use <b>different model forms</b>' + (cools.size > 1 ? ' and include both cooling and heating units' : '') + '. Compare them through the common axes below (temperature on the heat-rejection / load side, part-load ratio) and through COP or power per kW of rated capacity, not absolute curve values.</div>' : ''}
      <div class="subnav"><button data-jump="cmp-models">Models</button><button data-jump="cmp-resp">Response</button><button data-jump="cmp-curves">Curves</button><button data-jump="cmp-flows">Flowcharts</button></div>
      <div class="card" id="cmp-models"><h3>Selected models</h3><div class="scroll-x"><table class="data"><tr><th>Model</th><th>Type</th><th>Dataset</th><th class="num">Rated capacity<br>Q<sub>ref</sub> / Q<sub>rated</sub></th><th class="num">Rated COP<br>COP<sub>ref</sub> / COP<sub>rated</sub></th><th>Compressor</th><th>Refrigerant</th><th>Unloading</th><th class="num">P at operating point</th><th class="num">COP at operating point</th></tr>
      ${models.map((m, i) => { const v = safe(() => App.compute(m), {}); return `<tr><td><i class="swatch" style="background:${Charts.seriesColor(i)}"></i>${esc(m.name)}</td><td>${esc(Families.FAMILY_LABEL[m.family])}${m.stage && m.stage !== 'single speed' ? ' (' + esc(m.stage) + ')' : ''}</td><td>${esc(m.dataset.replace('.idf', ''))}</td><td class="num">${m.rated.capacity ? App.kw(m.rated.capacity) : '–'}</td><td class="num">${m.rated.cop ? (+m.rated.cop).toFixed(2) : '–'}</td><td>${esc(metaVal(m, ['Compressor Type']))}</td><td>${esc(metaVal(m, ['Refrigerant']))}</td><td>${esc(metaVal(m, ['Unloading Mechanism']))}</td><td class="num">${App.fmtU('W', v.P)}</td><td class="num">${App.fmtU('cop', v.COP)}</td></tr>`; }).join('')}</table></div></div>
      <div class="card" id="cmp-resp"><h3>Response comparison</h3>
        <div class="toolbar"><div class="ctl" style="min-width:260px"><label>X axis (same quantity for every model)</label><select id="csem">${Object.entries(SEM).map(([k, [l]]) => `<option value="${k}" ${ui.sem === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div class="ctl"><label>Y axis</label><select id="cy">${YOPTS.map(([k, l]) => `<option value="${k}" ${ui.y === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div class="ctl"><button class="btn" id="cReset">Reset all models to rated conditions</button></div></div>
        <div id="cresp" class="chart tall"></div><div id="cnote" class="small muted"></div></div>
      <div class="card" id="cmp-curves"><h3>Curve comparison</h3>${roles.length ? `<div class="toolbar"><div class="ctl"><label>Curve</label><select id="crole">${roles.map((r) => `<option value="${r}" ${ui.role === r ? 'selected' : ''}>${esc(App.ROLE_TITLE[r] || r)} (${roleCount[r]} of ${models.length} models)</option>`).join('')}</select></div>
        <div class="ctl"><label>X input</label><select id="cxi"><option value="0" ${ui.xi === 0 ? 'selected' : ''}>First input</option><option value="1" ${ui.xi === 1 ? 'selected' : ''}>Second input (if any)</option></select></div></div>
        <div id="ccurve" class="chart"></div><div id="ccnote" class="small muted"></div>
        <h4>Coefficients and limits</h4><div id="ctable" class="scroll-x"></div>` : '<span class="muted">The selected models have no curve role in common.</span>'}</div>
      <div class="card" id="cmp-flows"><h3>Flowcharts</h3>${models.map((m, i) => `<details ${i === 0 ? 'open' : ''}><summary><i class="swatch" style="background:${Charts.seriesColor(i)}"></i>${esc(m.name)}</summary><div class="flowwrap" data-fc="${esc(m.id)}"></div></details>`).join('')}</div>`;
    $$('[data-jump]', host).forEach((b) => b.addEventListener('click', () => { const t = $('#' + b.dataset.jump, host); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
    $('#csem', host).onchange = (e) => { ui.sem = e.target.value; drawResp(); };
    $('#cy', host).onchange = (e) => { ui.y = e.target.value; drawResp(); };
    $('#cReset', host).onclick = () => { models.forEach((m) => { delete S.ops[m.id]; }); App.render(); };
    if (roles.length) {
      $('#crole', host).onchange = (e) => { ui.role = e.target.value; drawCurve(); };
      $('#cxi', host).onchange = (e) => { ui.xi = +e.target.value; drawCurve(); };
    }
    function drawResp() {
      const data = [], skipped = [], th = Charts.theme();
      const yo = YOPTS.find((q) => q[0] === ui.y);
      models.forEach((m, i) => {
        const key = SEM[ui.sem][1](m);
        const ms = FAMS[m.family].measurements(m), xm = ms.find((q) => q.key === key);
        if (!key || !xm) { skipped.push(m.name); return; }
        const op = Object.assign({}, App.getOp(m)); if (m.kind === 'chiller') op.loadMode = 'plr';
        const xs = lin(xm.min, xm.max, 60);
        const ys = xs.map((xv) => { const v = App.compute(m, Object.assign({}, op, { [key]: xv })); const y = ui.y === 'Pn' ? v.P / op.Qref : ui.y === 'P' || ui.y === 'Q' ? v[ui.y] / 1000 : v[ui.y]; return y === null || !isFinite(y) ? null : y; });
        data.push({ x: xs.map((q) => toD(xm, q)), y: ys, mode: 'lines', name: m.name, line: { color: Charts.seriesColor(i), width: 2.4, dash: Charts.seriesDash(i) }, hovertemplate: '%{y:.3f}' });
        const xo = op[key], vo = App.compute(m, op), yoV = ui.y === 'Pn' ? vo.P / op.Qref : ui.y === 'P' || ui.y === 'Q' ? vo[ui.y] / 1000 : vo[ui.y];
        data.push({ x: [toD(xm, xo)], y: [yoV], mode: 'markers', marker: { size: 10, symbol: 'diamond', color: Charts.seriesColor(i), line: { color: Charts.css('--surface'), width: 2 } }, showlegend: false, hovertemplate: 'operating point: %{y:.3f}<extra></extra>' });
      });
      const sample = models.find((m) => SEM[ui.sem][1](m));
      const xm0 = sample ? FAMS[sample.family].measurements(sample).find((q) => q.key === SEM[ui.sem][1](sample)) : null;
      const unitTxt = xm0 ? (xm0.type === 'temp' ? ' (' + App.tUnit() + ')' : '') : '';
      Charts.plot($('#cresp', host), data, Charts.layout({ x: SEM[ui.sem][0].split(' (')[0] + unitTxt, y: App.symHtml(yo[1]), extra: { hovermode: 'x unified' } }));
      $('#cnote', host).innerHTML = 'Each model is swept over its own fitted range; all other variables stay at that model\'s operating point (default: rated conditions; edit via the Flowchart or Curves tab). Chillers use the load-fraction input.' +
        (ui.y === 'Pn' ? ' Normalised power = electric power / rated capacity (a unit-size-independent view; lower is better).' : '') +
        (ui.sem === 'src' ? ' Note the temperature meaning differs: water temperature for water-cooled chillers and water-source units, outdoor air for air-cooled equipment.' : '') + (skipped.length ? ' <b>Not shown (no such input):</b> ' + esc(skipped.join(', ')) + '.' : '');
    }
    function drawCurve() {
      const rm = models.filter((m) => m.curves[ui.role]);
      const data = [], names = new Set(); let lab = '';
      rm.forEach((m) => {
        const i = S.sel.indexOf(m.id), c = m.curves[ui.role], amap = App.argMap(m, ui.role), xi = Math.min(ui.xi, c.vars.length - 1);
        const v = safe(() => App.compute(m), {});
        const lims = c.vars.map((nm) => c.limits[nm]);
        const base = amap.map((a, k) => { const lv = v[a.key]; const l = lims[k]; return lv === undefined || lv === null ? (l[0] + l[1]) / 2 : Math.min(l[1], Math.max(l[0], a.kind === 'Tn' ? (lv + 273.15) / TREF : lv)); });
        const xs = lin(lims[xi][0], lims[xi][1], 70);
        data.push({ x: xs.map((q) => App.toDisp(amap[xi].kind, q)), y: xs.map((xv) => { const a = base.slice(); a[xi] = xv; return Curves.value(c, a); }), mode: 'lines', name: m.name, line: { color: Charts.seriesColor(i), width: 2.4, dash: Charts.seriesDash(i) }, hovertemplate: '%{y:.4f}' });
        names.add(App.axisLabel(amap[xi])); if (!lab) lab = App.axisLabel(amap[xi]);
      });
      Charts.plot($('#ccurve', host), data, Charts.layout({ x: names.size > 1 ? 'X input (meaning differs by model, see note)' : lab, y: App.symHtml(App.ROLE_ABBR[ui.role] || ui.role), extra: { hovermode: 'x unified' } }));
      $('#ccnote', host).innerHTML = (names.size > 1 ? '<b>X-axis meaning differs:</b> ' + esc([...names].join(' / ')) + '. ' : '') + 'Other inputs of each curve are held at that model\'s operating point; each line spans the model\'s own fitted range. Curves are ratios (1.0 = rated).';
      // coefficient table
      const maxN = Math.max(...rm.map((m) => m.curves[ui.role].coeffs.length));
      const lab0 = Curves.termLabels(rm[0].curves[ui.role]);
      const types = new Set(rm.map((m) => m.curves[ui.role].type));
      let t = `<table class="data"><tr><th>Term</th>${rm.map((m) => `<th class="num"><i class="swatch" style="background:${Charts.seriesColor(S.sel.indexOf(m.id))}"></i>${esc(m.name.length > 34 ? m.name.slice(0, 33) + '…' : m.name)}</th>`).join('')}</tr>`;
      for (let k = 0; k < maxN; k++) {
        const vals = rm.map((m) => m.curves[ui.role].coeffs[k]);
        const lo = Math.min(...vals.filter((x) => x !== undefined)), hi = Math.max(...vals.filter((x) => x !== undefined));
        t += `<tr><td>c${k + 1} (${esc(lab0[k] === '1' ? 'const' : lab0[k] || '')})</td>${vals.map((x) => `<td class="num ${x !== undefined && lo !== hi && (x === lo || x === hi) ? 'diff' : ''}">${x === undefined ? '–' : x}</td>`).join('')}</tr>`;
      }
      const maxV = Math.max(...rm.map((m) => m.curves[ui.role].vars.length));
      for (let k = 0; k < maxV; k++) t += `<tr><td>Valid range, input ${k + 1}</td>${rm.map((m) => { const c = m.curves[ui.role], l = c.limits[c.vars[k]]; return `<td class="num">${l ? l.join(' … ') : '–'}</td>`; }).join('')}</tr>`;
      t += `<tr><td>Output limits</td>${rm.map((m) => `<td class="num">${m.curves[ui.role].outLimits ? m.curves[ui.role].outLimits.join(' … ') : 'none'}</td>`).join('')}</tr></table>`;
      if (types.size > 1) t = '<div class="note warn">The curves have different forms (' + esc([...types].join(', ')) + '): coefficient positions are not directly comparable.</div>' + t;
      $('#ctable', host).innerHTML = t + '<div class="small muted">Highlighted = lowest / highest value in the row.</div>';
    }
    safe(drawResp); if (roles.length) safe(drawCurve);
    $$('[data-fc]', host).forEach((el) => {
      const m = App.getModel(el.dataset.fc), op = App.getOp(m), ms = FAMS[m.family].measurements(m), ranges = {};
      ms.forEach((x) => { ranges[x.key] = [x.min, x.max]; });
      const v = safe(() => App.compute(m, op), null);
      el.innerHTML = v ? Flowchart.render(FAMS[m.family].flow(m), m, v, op, App.fmtU, ranges) : '<div class="empty">Cannot evaluate</div>';
      Flowchart.bind(el);
    });
  };

  App.boot();
})();
