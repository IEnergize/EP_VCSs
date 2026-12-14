/* App core: state, sidebar, shared helpers, Overview / Equations / Measurements / Datasets views. */
(function () {
  'use strict';
  const FAMS = Families.FAMILIES, FLABEL = Families.FAMILY_LABEL, TREF = Families.TREF_W2A;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MAXSEL = 6;

  const App = window.App = {
    state: { sel: [], active: null, tab: 'overview', unit: 'C', ops: {}, ui: {}, filter: { q: '', ds: '', fam: '', mfr: '', comp: '' } },
    views: {}, MODELS: window.MODELS.slice(), byId: new Map(),
  };
  const S = App.state;

  /* ---------- helpers ---------- */
  App.toast = function (msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(App._tt); App._tt = setTimeout(() => { t.hidden = true; }, 3500);
  };
  App.esc = esc; App.$ = $; App.$$ = $$;
  App.dispT = (c) => (S.unit === 'F' ? c * 1.8 + 32 : c);
  App.fromDispT = (d) => (S.unit === 'F' ? (d - 32) / 1.8 : d);
  App.tUnit = () => (S.unit === 'F' ? '°F' : '°C');
  App.fmtU = (u, val) => {
    if (val === null || val === undefined || (typeof val === 'number' && !isFinite(val))) return 'n/a';
    switch (u) {
      case 'T': return App.dispT(val).toFixed(1) + ' ' + App.tUnit();
      case 'W': return (val / 1000).toFixed(Math.abs(val) < 1e4 ? 2 : 1) + ' kW';
      case 'r': return val.toFixed(3);
      case 'cop': return val.toFixed(2);
      case 'Ls': return (val * 1000).toFixed(2) + ' L/s';
      default: return String(val);
    }
  };
  App.tex = (s, display) => { try { return katex.renderToString(s, { displayMode: !!display, throwOnError: false, strict: false }); } catch (e) { return esc(s); } };
  App.note = (text) => esc(text).split(/(\$[^$]+\$)/).map((seg) => {
    if (/^\$[^$]+\$$/.test(seg)) return App.tex(seg.slice(1, -1).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'), false);
    // plain-text symbols such as Q_full, T_chw,s, PLR_max -> subscripts
    return seg.replace(/\b([A-Za-z]{1,4})_([A-Za-z0-9]+(?:,[A-Za-z0-9]+)?)\b/g, (m, base, sub) => App.tex(base + '_{' + sub + '}', false));
  }).join('');
  App.getModel = (id) => App.byId.get(id);
  App.active = () => App.getModel(S.active);
  App.getOp = (m) => (S.ops[m.id] = S.ops[m.id] || Families.defaultOp(m));
  App.compute = (m, op) => FAMS[m.family].compute(m, op || App.getOp(m));
  App.color = (m) => { const i = S.sel.indexOf(m.id); return Charts.seriesColor(i < 0 ? 0 : i); };
  App.colorIdx = (m) => Math.max(0, S.sel.indexOf(m.id));
  App.kw = (w) => (w === null || w === undefined ? 'n/a' : (w / 1000).toFixed(w < 1e4 ? 2 : 1) + ' kW');
  const rebuildIndex = () => { App.byId = new Map(App.MODELS.map((m) => [m.id, m])); };

  /* axis descriptors per curve role (also used for markers / fixed values) */
  const argMap0 = function (m, role) {
    const c = m.curves[role], f = m.family;
    const T = (key, name) => ({ key, kind: 'T', name }), R = (key, name) => ({ key, kind: 'r', name }), Tn = (key, name) => ({ key, kind: 'Tn', name });
    if (f === 'chillerEIR') return role === 'eirfplr' ? [R('plr', 'Part-load ratio')] : [T('Tchw_s', 'Leaving chilled-water T'), T('Tcond', /air/i.test(m.rated.condenserType) ? 'Entering condenser air T' : 'Entering condenser water T')];
    if (f === 'chillerReformEIR') return role === 'eirfplr' ? [T('Tcl', 'Leaving condenser water T'), R('plr', 'Part-load ratio')] : [T('Tchw_s', 'Leaving chilled-water T'), T('Tcl', 'Leaving condenser water T')];
    if (f === 'dxCool' || f === 'dxHeat') {
      if (role === 'capft' || role === 'eirft') {
        const heat = f === 'dxHeat';
        return c.vars.length === 1 ? [T('Todb', 'Outdoor dry-bulb T')] : [heat ? T('Tedb', 'Entering air dry-bulb T') : T('Twb', 'Entering air wet-bulb T'), T('Todb', 'Outdoor dry-bulb T')];
      }
      if (role === 'plf') return [R('plrIn', 'Part-load ratio')];
      return [R('ff', 'Air flow fraction')];
    }
    if (f === 'w2a') {
      const cool = m.mode === 'cooling';
      if (role === 'sens') return [Tn('Tdb', 'Entering air dry-bulb T'), Tn('Twb', 'Entering air wet-bulb T'), Tn('Tw', 'Entering source-water T'), R('Vair', 'Air flow ratio'), R('Vw', 'Water flow ratio')];
      return [cool ? Tn('Twb', 'Entering air wet-bulb T') : Tn('Tdb', 'Entering air dry-bulb T'), Tn('Tw', 'Entering source-water T'), R('Vair', 'Air flow ratio'), R('Vw', 'Water flow ratio')];
    }
    return c.vars.map((v) => R(v, v));
  };
  App.argMap = (m, role) => argMap0(m, role).map((x) => Object.assign(x, { sym: App.keySym(m, x.key) }));
  App.toDisp = (kind, a) => (kind === 'T' ? App.dispT(a) : kind === 'Tn' ? App.dispT(a * TREF - 273.15) : a);
  App.fromDisp = (kind, d) => (kind === 'T' ? App.fromDispT(d) : kind === 'Tn' ? (App.fromDispT(d) + 273.15) / TREF : d);
  App.axisLabel = (a) => a.name + (a.sym ? ' ' + App.texHtml(a.sym) : '') + (a.kind === 'r' ? '' : ' (' + App.tUnit() + ')');
  App.axisName = (a) => a.name + (a.sym ? ' (' + App.texPlain(a.sym) + ')' : '');
  App.ROLE_TITLE = { capft: 'CAPFT: capacity vs. temperature', eirft: 'EIRFT: EIR vs. temperature', eirfplr: 'EIRFPLR: EIR vs. part-load ratio', capfff: 'CAPFFF: capacity vs. air flow', eirfff: 'EIRFFF: EIR vs. air flow', plf: 'PLF: part-load fraction vs. PLR', cap: 'f_Q: capacity ratio', pwr: 'f_P: power ratio', sens: 'f_S: sensible capacity ratio', defrosteirft: 'Defrost EIR vs. temperature' };
  App.ROLE_ABBR = { capft: 'CAPFT', eirft: 'EIRFT', eirfplr: 'EIRFPLR', capfff: 'CAPFFF', eirfff: 'EIRFFF', plf: 'PLF', cap: 'f_Q', pwr: 'f_P', sens: 'f_S', defrosteirft: 'Defrost EIRFT' };
  /* symbols: LaTeX -> plain 'T_chw,s' -> HTML with <sub> (used by tables, KPIs, Plotly titles) */
  App.texPlain = (tex) => String(tex || '').replace(/\\mathit/g, '').replace(/\\dot V/g, 'V\u0307').replace(/\\dot m/g, 'm\u0307').replace(/\\ |\\,/g, ' ').replace(/_\{([^}]*)\}/g, '_$1').replace(/[{}\\]/g, '');
  App.symHtml = (text) => esc(text).replace(/\b([A-Za-z]{1,4}\u0307?)_([A-Za-z0-9]+(?:,[A-Za-z0-9]+)?)\b/g, '$1<sub>$2</sub>');
  App.texHtml = (tex) => App.symHtml(App.texPlain(tex));
  App.keySym = (m, key) => {
    const ms = FAMS[m.family].measurements(m), mm = ms.find((x) => x.key === (key === 'plrIn' ? 'plr' : key));
    if (mm) return mm.sym;
    return { Tcl: 'T_{cond,l}', plr: 'PLR', plrIn: 'PLR' }[key] || '';
  };

  /* ---------- model metadata for filters ---------- */
  const mfrOf = (m) => (m.meta.Manufacturer || (m.dataset.startsWith('Resid') ? 'NREL (generic)' : m.dataset.startsWith('PerfC') ? 'EnergyPlus (generic)' : '—')).replace(/\/.*$/, '').trim();
  const compOf = (m) => m.meta['Compressor Type'] || (m.family === 'w2a' ? 'Water-source HP' : m.dataset.startsWith('Resid') ? 'Residential split' : 'Variable speed');
  const capOf = (m) => m.rated.capacity;
  const dsLabel = (f) => f.replace('.idf', '');
  function modelSub(m) {
    const bits = [FLABEL[m.family]];
    if (m.stage && m.stage !== 'single speed') bits.push(m.stage);
    return bits.join(' · ');
  }

  /* ---------- sidebar ---------- */
  function fillSelect(sel, label, values) {
    const cur = sel.value;
    sel.innerHTML = `<option value="">${label}</option>` + values.map((v) => `<option value="${esc(v[0])}">${esc(v[1])}</option>`).join('');
    sel.value = cur;
  }
  function buildFilters() {
    const uniq = (fn) => [...new Set(App.MODELS.map(fn))].sort();
    fillSelect($('#fDataset'), 'All datasets', uniq((m) => m.dataset).map((d) => [d, dsLabel(d)]));
    fillSelect($('#fFamily'), 'All model types', Object.keys(FLABEL).map((k) => [k, FLABEL[k]]));
    fillSelect($('#fMfr'), 'All manufacturers', uniq(mfrOf).map((d) => [d, d]));
    fillSelect($('#fComp'), 'All compressor types', uniq(compOf).map((d) => [d, d]));
  }
  function filtered() {
    const f = S.filter, q = f.q.toLowerCase();
    return App.MODELS.filter((m) => (!f.ds || m.dataset === f.ds) && (!f.fam || m.family === f.fam) && (!f.mfr || mfrOf(m) === f.mfr) && (!f.comp || compOf(m) === f.comp) &&
      (!q || (m.name + ' ' + JSON.stringify(m.meta)).toLowerCase().includes(q)));
  }
  function renderList() {
    const list = filtered();
    $('#count').textContent = list.length + ' of ' + App.MODELS.length + ' models';
    $('#modelList').innerHTML = list.map((m) => {
      const checked = S.sel.includes(m.id), act = S.active === m.id;
      const cap = capOf(m);
      const dot = checked ? `<i class="swatch" style="background:${Charts.seriesColor(S.sel.indexOf(m.id))}"></i>` : '';
      return `<li data-id="${esc(m.id)}" class="${act ? 'active' : ''}" role="option" tabindex="0" aria-selected="${checked}"><input type="checkbox" aria-label="Compare ${esc(m.name)}" ${checked ? 'checked' : ''}><div><div class="mi-name">${dot}${esc(m.name)}</div><div class="mi-sub">${esc(modelSub(m))}${cap ? ' · ' + (cap / 1000).toFixed(cap < 1e5 ? 1 : 0) + ' kW' : ''}${m.rated.cop ? ' · COP ' + (+m.rated.cop).toFixed(2) : ''}</div></div></li>`;
    }).join('');
  }
  function leaveDatasets() {
    if (S.tab !== 'datasets') return;
    S.tab = S.prevTab && S.prevTab !== 'datasets' ? S.prevTab : 'overview';
    if ((S.tab === 'compare' && S.sel.length < 2) || !S.active) S.tab = 'overview';
  }
  function openDatasets() { if (S.tab !== 'datasets') S.prevTab = S.tab; S.tab = 'datasets'; render(); }
  App.openDatasets = openDatasets;
  function toggleSel(id, on) {
    const i = S.sel.indexOf(id);
    if (on && i < 0) { if (S.sel.length >= MAXSEL) { App.toast('At most ' + MAXSEL + ' models can be compared.'); renderList(); return; } S.sel.push(id); S.active = id; if (S.sel.length === 2) S.tab = 'compare'; }
    if (!on && i >= 0) { S.sel.splice(i, 1); if (S.active === id) S.active = S.sel[0] || null; if (S.sel.length < 2 && S.tab === 'compare') S.tab = 'overview'; }
    leaveDatasets();
    render();
  }
  function pick(id) {
    if (!S.sel.includes(id)) { S.sel = [id]; if (S.tab === 'compare' || S.tab === 'datasets') S.tab = 'overview'; }
    S.active = id; leaveDatasets(); render();
  }

  /* ---------- hash persistence ---------- */
  function saveHash() {
    const h = 'm=' + S.sel.map(encodeURIComponent).join('|') + '&a=' + encodeURIComponent(S.active || '') + '&t=' + S.tab + '&u=' + S.unit;
    history.replaceState(null, '', '#' + h);
  }
  function loadHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (p.get('u')) S.unit = p.get('u') === 'F' ? 'F' : 'C';
    const ids = (p.get('m') || '').split('|').map(decodeURIComponent).filter((id) => App.byId.has(id));
    if (ids.length) { S.sel = ids.slice(0, MAXSEL); S.active = App.byId.has(p.get('a')) ? p.get('a') : ids[0]; }
    if (p.get('t')) S.tab = p.get('t');
  }

  /* ---------- tabs / chips ---------- */
  const TABS = [['overview', 'Overview'], ['equations', 'Equations'], ['measurements', 'Measurements'], ['flowchart', 'Flowchart'], ['curves', 'Curves'], ['compare', 'Compare']];
  function renderChips() {
    $('#chips').innerHTML = S.sel.map((id, i) => {
      const m = App.getModel(id);
      return `<div class="chip ${id === S.active ? 'active' : ''}" data-id="${esc(id)}" title="${esc(m.name)}"><i style="background:${Charts.seriesColor(i)}"></i><span>${esc(m.name)}</span><b data-rm="${esc(id)}" title="Remove" aria-label="Remove">×</b></div>`;
    }).join('');
  }
  function renderTabs() {
    const closeBtn = '<button class="on" data-close title="Close the datasets page">Datasets <span class="x" aria-hidden="true">\u00D7</span><span class="sr">close</span></button>';
    if (S.tab === 'datasets') {
      $('#tabs').innerHTML = (S.active ? TABS.map(([k, l]) => `<button data-tab="${k}" ${k === 'compare' && S.sel.length < 2 ? 'disabled' : ''}>${l}</button>`).join('') : '') + closeBtn;
      return;
    }
    if (!S.active) { $('#tabs').innerHTML = ''; return; }
    $('#tabs').innerHTML = TABS.map(([k, l]) => {
      const dis = k === 'compare' && S.sel.length < 2;
      return `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}" ${dis ? 'disabled title="Tick two or more models in the list to compare"' : ''}>${l}</button>`;
    }).join('');
  }

  const LEAD = {
    overview: 'What this model is, what its power estimate covers, and how well its curves normalise at the reference point.',
    equations: 'The mathematics with this model\'s own coefficients substituted.',
    measurements: 'Which sensors you need to run, calibrate or verify the model, and where to put them.',
    flowchart: 'How measurements are turned into power: hover a box to trace what feeds it and what it feeds.',
    curves: 'How the model behaves over its fitted range: overall response first, then each individual curve.',
    compare: 'Side-by-side behaviour, coefficients and flowcharts of the selected models.',
    datasets: 'The six EnergyPlus dataset files this tool reads and how they differ.',
  };
  function render() {
    renderChips(); renderTabs(); renderList(); saveHash();
    const host = $('#content');
    $$('.chart', host).forEach((el) => { try { Plotly.purge(el); } catch (e) { /* ignore */ } });
    host.scrollTop = 0;
    $('#lead').textContent = (S.active || S.tab === 'datasets') ? (LEAD[S.tab] || '') : '';
    if (S.tab === 'datasets') { host.innerHTML = datasetsView(); $('#closeDatasets', host).addEventListener('click', () => { leaveDatasets(); render(); }); return; }
    const m = App.active();
    if (!m) { host.innerHTML = emptyView(); bindEmpty(host); return; }
    const view = App.views[S.tab] || App.views.overview;
    host.innerHTML = '';
    view(host, m);
  }
  App.render = render;

  function emptyView() {
    const ex = [['chillerEIR', 'Water-cooled chiller', 'EIR chiller from the CoolTools data (centrifugal)'], ['air', 'Air-cooled chiller', 'Scroll / screw chiller, outdoor-air condenser'], ['dxCool', 'Rooftop DX cooling coil', 'Packaged unit, capacity and EIR curves'], ['dxHeat', 'Heat-pump heating coil', 'Air-source heating, outdoor-temperature curves'], ['w2a', 'Water-to-air heat pump', 'Water-source unit, linear equation-fit']];
    return `<div class="empty"><h2>Explore EnergyPlus chiller and heat-pump models</h2><p>See the equations, the sensors you need, how measurements become electric power, and how each model behaves. Start with an example, or pick any of the 480 models in the list.</p>
      <div class="examples">${ex.map(([k, t, d]) => `<button class="example" data-ex="${k}"><b>${t}</b><span>${d}</span></button>`).join('')}</div>
      <p class="small muted">Tick two or more models in the list to compare them. <button class="link" id="goDatasets">What are the datasets?</button> &middot; <button class="link" id="goHelp">How to use this tool</button></p></div>`;
  }
  function bindEmpty(host) {
    $$('[data-ex]', host).forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.ex;
      const m = k === 'air' ? App.MODELS.find((x) => x.dataset === 'AirCooledChiller.idf') : App.MODELS.find((x) => x.family === k && (k !== 'dxCool' || x.dataset.startsWith('Rooftop')) && (k !== 'chillerEIR' || x.dataset === 'Chillers.idf'));
      if (m) pick(m.id);
    }));
    const g = $('#goDatasets', host); if (g) g.addEventListener('click', () => openDatasets());
    const hp = $('#goHelp', host); if (hp) hp.addEventListener('click', () => $('#help').showModal());
  }

  /* ---------- Overview ---------- */
  const SCOPE = {
    chillerEIR: ['Compressor (and motor) electric input of the chiller.', 'Condenser-fan power only if a fan-power ratio is given (blank in these datasets). Chilled / condenser water pumps and cooling-tower fans are NOT included.'],
    chillerReformEIR: ['Compressor (and motor) electric input of the chiller.', 'Condenser-water pump and cooling-tower fan power are NOT included; chilled-water pump is NOT included.'],
    dxCool: ['Compressor(s) plus outdoor (condenser) fan, i.e. "gross" power at the given conditions and part-load ratio.', 'Indoor supply fan, crankcase heater and sensible/latent split are NOT included.'],
    dxHeat: ['Compressor(s) plus outdoor fan in heating mode ("gross" power).', 'Defrost energy and the frost capacity penalty (defrost curve is blank in the datasets), crankcase heater, supply fan and supplemental heat are NOT included.'],
    w2a: ['Compressor power of the water-to-air unit from the power-ratio curve.', 'Indoor fan and source-loop pump power are NOT included.'],
  };
  const RATED_LABELS = {
    capacity: ['Reference / rated capacity', (v) => App.kw(v)], cop: ['Reference / rated COP', (v) => (+v).toFixed(2)], chwLeaveT: ['Reference leaving chilled-water T', (v) => App.fmtU('T', v)],
    condT: ['Reference condenser T (entering or leaving, see model)', (v) => App.fmtU('T', v)], chwFlow: ['Reference chilled-water flow', (v) => App.fmtU('Ls', v)], condFlow: ['Reference condenser flow', (v) => App.fmtU('Ls', v)],
    minPLR: ['Minimum part-load ratio', (v) => v], maxPLR: ['Maximum part-load ratio', (v) => v], optPLR: ['Optimum part-load ratio', (v) => v], minUnloading: ['Minimum unloading ratio', (v) => v],
    condenserType: ['Condenser type', (v) => v], fanPowerRatio: ['Condenser fan power ratio (W/W)', (v) => v], fracRejected: ['Fraction of compressor power rejected to condenser', (v) => v], chwLowerLimit: ['Leaving chilled-water lower limit', (v) => App.fmtU('T', v)], flowMode: ['Chiller flow mode', (v) => v], eirfplrType: ['EIRFPLR curve type', (v) => v],
    shr: ['Gross rated sensible heat ratio', (v) => v], airflow: ['Rated air flow', (v) => (v * 1000).toFixed(0) + ' L/s'], bypass: ['Fraction of air bypassed around coil', (v) => v],
  };
  function ratedLabel(m, k) {
    const sfx = (m.kind === 'chiller' || m.family === 'w2a') ? 'ref' : 'rated';
    const map = {
      capacity: (sfx === 'ref' ? 'Reference capacity' : 'Rated capacity') + ' Q_' + sfx, cop: (sfx === 'ref' ? 'Reference COP' : 'Rated COP') + ' COP_' + sfx,
      chwLeaveT: 'Reference leaving chilled-water temperature', condT: 'Reference condenser temperature (' + (m.family === 'chillerReformEIR' ? 'leaving' : 'entering') + ')',
      chwFlow: 'Reference chilled-water flow', condFlow: 'Reference condenser-water flow', minPLR: 'Minimum part-load ratio PLR_min', maxPLR: 'Maximum part-load ratio PLR_max', optPLR: 'Optimum part-load ratio',
      minUnloading: 'Minimum unloading ratio PLR_unload', condenserType: 'Condenser type', fanPowerRatio: 'Condenser fan power ratio r_fan (W/W)', fracRejected: 'Fraction of compressor power rejected to condenser f_rej',
      chwLowerLimit: 'Leaving chilled-water lower limit', flowMode: 'Chiller flow mode', eirfplrType: 'EIRFPLR curve type', shr: 'Gross rated sensible heat ratio', airflow: 'Rated air flow', bypass: 'Fraction of air bypassed around coil',
    };
    return map[k] || RATED_LABELS[k][0];
  }
  function normCheck(m) {
    const r = m.rated, out = [];
    const ev = (c, a) => Curves.value(c, a);
    if (m.family === 'chillerEIR') { out.push(['CAPFT at reference conditions', ev(m.curves.capft, [r.chwLeaveT, r.condT])], ['EIRFT at reference conditions', ev(m.curves.eirft, [r.chwLeaveT, r.condT])], ['EIRFPLR at PLR = 1', ev(m.curves.eirfplr, [1])]); }
    else if (m.family === 'chillerReformEIR') { out.push(['CAPFT at reference conditions', ev(m.curves.capft, [r.chwLeaveT, r.condT])], ['EIRFT at reference conditions', ev(m.curves.eirft, [r.chwLeaveT, r.condT])], ['EIRFPLR at reference T_cond,l and PLR = 1', ev(m.curves.eirfplr, [r.condT, 1])]); }
    else if (m.family === 'w2a') { const op = Object.assign({}, Families.defaultOp(m), { Vair: 1, Vw: 1 }); const v = FAMS.w2a.compute(m, op); out.push(['Capacity ratio at rated point', v.capf], ['Power ratio at rated point', v.pwrf]); }
    else { out.push(['CAPFFF at flow fraction 1', ev(m.curves.capfff, [1])], ['EIRFFF at flow fraction 1', ev(m.curves.eirfff, [1])], ['PLF at PLR = 1', ev(m.curves.plf, [1])]); }
    return out;
  }
  App.views.overview = function (host, m) {
    const sc = SCOPE[m.family];
    const meta = Object.entries(m.meta).filter(([k, v]) => v && v !== 'N/A');
    const rated = Object.entries(m.rated).filter(([k, v]) => v !== null && v !== undefined && RATED_LABELS[k]);
    const nc = normCheck(m);
    const warn = [].concat(m.notes || [], m.warnings || []);
    host.innerHTML = `
      <div class="card"><h2 style="font-size:17px">${esc(m.name)}</h2>
        <div style="margin:6px 0"><span class="badge">${esc(FLABEL[m.family])}</span><span class="badge">${esc(dsLabel(m.dataset))}</span>${m.stage ? `<span class="badge">${esc(m.stage)}</span>` : ''}${m.mode ? `<span class="badge">${esc(m.mode)}</span>` : ''}<span class="badge">IDF line ${m.src.line || '?'}</span></div>
        <div class="muted">${esc(FAMS[m.family].title)}</div>
        ${warn.map((w) => `<div class="note warn">${esc(w)}</div>`).join('')}
      </div>
      <div class="card"><h3>What the power estimate covers</h3>
        <p style="margin:0 0 4px"><b>Included:</b> ${esc(sc[0])}</p><p style="margin:0"><b>Not included:</b> ${esc(sc[1])}</p>
        ${Families.defaultOp(m).userRated ? '<div class="note warn">This dataset has no rated capacity / COP for this model. The Flowchart and Curves tabs use editable placeholder values (10 kW, COP 3.5); per-unit curve shapes are unaffected.</div>' : ''}
      </div>
      <div class="grid2">
        <div class="card"><h3>Catalogue / rated values</h3>${rated.length ? `<table class="kv">${rated.map(([k, v]) => `<tr><td>${App.symHtml(ratedLabel(m, k))}</td><td>${esc(RATED_LABELS[k][1](v))}</td></tr>`).join('')}</table>` : '<span class="muted">None in the dataset (curve-only).</span>'}
          ${m.rated.rawRated ? `<h4>Rated conditions (from IDF header)</h4><div class="small muted">${rawRated(m)}</div>` : ''}</div>
        <div class="card"><h3>Metadata (IDF comments)</h3>${meta.length ? `<table class="kv">${meta.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>` : '<span class="muted">No metadata.</span>'}</div>
      </div>
      <div class="card"><h3>Curve normalisation check</h3><div class="small muted" style="margin-bottom:6px">Curves are normally 1.0 at the reference point. Values far from 1 mean the curve fit has residual error there.</div>
        <table class="kv">${nc.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.toFixed(3)} ${Math.abs(v - 1) > 0.05 ? '<span class="badge warn">&gt;5% off 1.0</span>' : '<span class="badge ok">ok</span>'}</td></tr>`).join('')}</table></div>
      <div class="card"><h3>Curves in this model</h3><table class="data"><tr><th>Role</th><th>IDF curve name</th><th>Type</th><th>Inputs and valid ranges</th><th>Output limits</th></tr>
        ${Object.entries(m.curves).map(([role, c]) => `<tr><td>${App.symHtml(App.ROLE_TITLE[role] || role)}</td><td>${esc(c.name)}</td><td>${esc(c.type)}</td><td>${c.vars.map((v) => esc(v) + ': ' + c.limits[v].map((x) => (x === null ? '–' : +(+x).toFixed(4))).join(' … ')).join('<br>')}</td><td>${c.outLimits ? c.outLimits.map((x) => (x === null ? '–' : x)).join(' … ') : 'none'}</td></tr>`).join('')}</table></div>
      ${m.fields.length ? `<div class="card"><details><summary>IDF object fields</summary><table class="data"><tr><th>Field</th><th>Value</th></tr>${m.fields.map((f) => `<tr><td>${esc(f.label)}</td><td>${esc(f.v)}</td></tr>`).join('')}</table></details></div>` : ''}`;
  };
  function rawRated(m) {
    const r = m.rated.rawRated, F = (x) => ((x - 32) / 1.8).toFixed(1);
    const parts = [];
    if (m.mode === 'cooling' && r.clgKBtuh) parts.push(`Cooling: ${r.clgKBtuh} kBtu/h, EER ${r.clgEER}; entering water ${r.clgEWT_F} °F (${F(r.clgEWT_F)} °C); air ${r.clgEDB_F}/${r.clgEWB_F} °F DB/WB.`);
    if (m.mode === 'heating' && r.htgKBtuh) parts.push(`Heating: ${r.htgKBtuh} kBtu/h, COP ${r.htgCOP}; entering water ${r.htgEWT_F} °F (${F(r.htgEWT_F)} °C); air ${r.htgEDB_F} °F DB.`);
    return parts.join('<br>');
  }

  /* ---------- Equations ---------- */
  App.views.equations = function (host, m) {
    const blocks = FAMS[m.family].equations(m);
    const syms = FAMS[m.family].symbols ? FAMS[m.family].symbols(m) : [];
    host.innerHTML = `<div class="card"><h3>Mathematical form &amp; coefficients</h3><div class="muted small">${esc(FAMS[m.family].title)}. Each block shows the general form, then the same equation with <b>${esc(m.name)}</b>'s coefficients substituted. Temperatures in the curves are in &deg;C unless stated; the app display unit does not change the coefficients.</div></div>` +
      (syms.length ? `<div class="card"><h3>Symbols used</h3><div class="scroll-x"><table class="data"><tr><th>Symbol</th><th>Meaning</th></tr>${syms.map(([t, d]) => `<tr><td>${App.tex(t)}</td><td>${esc(d)}</td></tr>`).join('')}</table></div><div class="small muted" style="margin-top:6px">The same names are used in every Flowchart box.</div></div>` : '') +
      blocks.map((b) => {
        let h = `<div class="eqblock"><div class="eqlabel">${esc(b.title)}<button class="link copy" data-tex="${esc(b.numeric || b.general)}" title="Copy the equation as LaTeX">Copy LaTeX</button></div><div class="eq">${App.tex(b.general, true)}</div>`;
        if (b.numeric) h += `<div class="small muted">With this model's values:</div><div class="eq">${App.tex(b.numeric, true)}</div>`;
        if (b.rows) h += '<table class="kv" style="margin-top:8px">' + b.rows.map(([k, val]) => `<tr><td>${App.symHtml(k)}</td><td>${App.symHtml(val)}</td></tr>`).join('') + '</table>';
        if (b.kind === 'curve') {
          const labels = Curves.termLabels(b.curve);
          h += `<div class="coef">${b.curve.coeffs.map((c, i) => `<span><b>c${i + 1} (${esc(labels[i] === '1' ? 'const' : labels[i])})</b>${esc(c)}</span>`).join('')}</div>`;
        }
        if (b.note) h += `<div class="small muted" style="margin-top:6px">${App.note(b.note)}</div>`;
        return h + '</div>';
      }).map((x) => `<div class="card">${x}</div>`).join('');
  };

  /* ---------- Measurements ---------- */
  const ROLE_LABEL = { input: 'Model input', load: 'Load / part-load', verify: 'Calibration / verification', power: 'Power (model output)' };
  const roleChip = (r) => `<span class="role-chip r-${r} ${r}"><i></i>${ROLE_LABEL[r]}</span>`;
  App.views.measurements = function (host, m) {
    const fam = FAMS[m.family], ms = fam.measurements(m), op = App.getOp(m);
    const keys = ms.map((x) => x.key);
    const sch = Schematics.build(m, keys);
    const sensorOf = {};
    sch.sensors.forEach((s) => (s.keys || []).forEach((k) => { (sensorOf[k] = sensorOf[k] || []).push(s.n); }));
    const rngTxt = (x) => {
      if (x.type === 'temp') return App.dispT(x.min).toFixed(1) + ' … ' + App.dispT(x.max).toFixed(1) + ' ' + App.tUnit();
      if (x.type === 'flow') return (x.min * 1000).toFixed(2) + ' … ' + (x.max * 1000).toFixed(2) + ' L/s';
      return (+x.min).toFixed(2) + ' … ' + (+x.max).toFixed(2);
    };
    const rated = Object.entries(m.rated).filter(([k, v]) => v !== null && v !== undefined && RATED_LABELS[k]);
    const curveInfo = Object.entries(m.curves).map(([role, c]) => ({ role, n: c.coeffs.length, vars: c.vars.length, type: c.type }));
    const cal = sch.calib;
    const roleOfSensor = (n) => (sch.sensors.find((q) => q.n === n) || {}).role;
    host.innerHTML = `
      <div class="card"><h3>Sensor locations <span class="muted small">(schematic, not to scale; hover a badge or a table row to link them)</span></h3>
        <div class="legend" style="margin-top:0">${['input', 'load', 'verify', 'power'].map(roleChip).join('')}</div>
        ${sch.svg}
        <div class="small muted" style="margin-top:4px">${m.kind === 'chiller' ? 'Temperatures: immersion wells or strap-on RTDs. Flows: ultrasonic or magnetic meters with straight pipe runs.' : 'Air temperatures and humidities: use averaging grids of sensors, since air streams stratify.'} Accuracies mentioned are typical values, not requirements of the model.</div>
      </div>
      <div class="card"><h3>Sensor list</h3><div class="scroll-x"><table class="data" id="senTable"><tr><th>#</th><th>Sensor and location</th><th>Quantity</th><th>Role</th><th>Used for</th><th>Installation note</th></tr>
        ${sch.sensors.map((s) => `<tr data-sn="${s.n}"><td><span class="snum r-${s.role}"><b>${s.n}</b></span></td><td><b>${esc(s.title)}</b><div class="small muted">${esc(s.where)}</div></td><td>${App.tex(s.measures)}</td><td>${roleChip(s.role)}${s.demoted ? '<div class="small muted">not an input of this unit’s curves</div>' : ''}</td><td class="small">${App.symHtml(s.why)}</td><td class="small">${App.symHtml(s.notes)}</td></tr>`).join('')}</table></div></div>
      <div class="card"><h3>Model inputs and their valid ranges</h3>
        <div class="muted small" style="margin-bottom:8px">Ranges are the fitted range of the curves that use the variable. Outside the range EnergyPlus clamps the input; this app flags it in amber.</div>
        <div class="scroll-x"><table class="data"><tr><th>Symbol</th><th>Measurement</th><th>Type</th><th>Valid range</th><th>Sensor #</th><th>Used in</th></tr>
        ${ms.map((x) => `<tr><td>${App.tex(x.sym)}</td><td>${esc(x.name)}<div class="small muted">${esc(x.source)}</div></td><td>${x.kind === 'measured' ? '<span class="badge ok">measured</span>' : '<span class="badge">derived</span>'}</td><td>${rngTxt(x)}</td><td>${(sensorOf[x.key] || []).map((n) => `<span class="snum r-${roleOfSensor(n)}" data-sn="${n}"><b>${n}</b></span>`).join(' ') || '–'}</td><td>${esc(x.usedIn)}</td></tr>`).join('')}</table></div>
        ${m.kind === 'chiller' ? '<div class="note">Load can be supplied either as a fraction of reference capacity (Q<sub>evap</sub>/Q<sub>ref</sub>) or, equivalently, from sensors 2 and 3: Q<sub>evap</sub> = &rho; c<sub>p</sub> V&#775; (T<sub>chw,e</sub> &minus; T<sub>chw,l</sub>).</div>' : ''}
        ${m.family === 'w2a' ? '<div class="note">Temperatures are normalised internally (T[K]/283.15). Flow ratios are actual flow divided by the rated flow, which the dataset does not state; use 1.0 for rated flow.</div>' : ''}
      </div>
      <div class="grid2">
        <div class="card"><h3>Calibration recipe</h3>
          <div class="small muted">How to derive or re-fit the curve coefficients from field or lab data using the sensors above.</div>
          <ol class="steps">${cal.steps.map((x) => `<li>${App.symHtml(x)}</li>`).join('')}</ol>
          ${cal.eq.map((e) => `<div class="eq">${App.tex(e, true)}</div>`).join('')}
          <h4>Minimum data points</h4>
          <table class="data"><tr><th>Curve</th><th>Form</th><th class="num">Coefficients</th><th class="num">Minimum points</th><th class="num">Suggested</th></tr>
          ${curveInfo.map((c) => `<tr><td>${App.symHtml(App.ROLE_TITLE[c.role] || c.role)}</td><td>${esc(c.type)}</td><td class="num">${c.n}</td><td class="num">${c.n}</td><td class="num">${Math.max(c.n * 3, 8)}</td></tr>`).join('')}</table>
          <div class="small muted" style="margin-top:4px">Points must spread over the whole valid range of every input; a fit is only trustworthy inside the range it was fitted on.</div></div>
        <div class="card"><h3>Catalogue parameters <span class="muted small">(fixed per model, not measured)</span></h3>
          ${rated.length ? `<table class="kv">${rated.map(([k, v]) => `<tr><td>${App.symHtml(ratedLabel(m, k))}</td><td>${esc(RATED_LABELS[k][1](v))}</td></tr>`).join('')}</table>` : '<span class="muted">The dataset provides none.</span>'}
          ${op.userRated ? '<div class="note warn">Rated capacity and COP are not in the dataset. Supply them in the Flowchart / Curves operating-point panel to get absolute power.</div>' : ''}
          <h4>Outputs</h4><table class="kv">${fam.outputs.map(([k, l, u, sym]) => `<tr><td>${esc(l)}</td><td>${App.tex(sym)}</td></tr>`).join('')}</table>
          <div class="small muted" style="margin-top:6px"><b>Not included in power:</b> ${esc(SCOPE[m.family][1])}</div></div>
      </div>`;
    const setHot = (n, on) => $$(`[data-sn="${n}"]`, host).forEach((el) => el.classList.toggle('hot', on));
    $$('[data-sn]', host).forEach((el) => {
      el.addEventListener('mouseenter', () => setHot(el.dataset.sn, true)); el.addEventListener('mouseleave', () => setHot(el.dataset.sn, false));
      el.addEventListener('focus', () => setHot(el.dataset.sn, true)); el.addEventListener('blur', () => setHot(el.dataset.sn, false));
    });
  };

  /* ---------- Datasets page ---------- */
  function datasetsView() {
    const info = [
      ['Chillers.idf', 'Water-cooled large chillers (CoolTools project data, 1991–2001)', 'The same physical machines in two model forms: Chiller:Electric:EIR (162; curves vs. entering condenser water temperature, PLR-only quadratic) and Chiller:Electric:ReformulatedEIR (161; curves vs. leaving condenser water temperature and a bicubic EIRFPLR). Centrifugal (most), screw, scroll, reciprocating; inlet vanes, VSD or slide-valve unloading.'],
      ['AirCooledChiller.idf', 'Air-cooled packaged chillers (manufacturer catalogue data)', '111 Chiller:Electric:EIR scroll and screw chillers, 34 kW to 1.6 MW, COP 2.6–3.2; curves versus outdoor dry-bulb temperature.'],
      ['RooftopPackagedHeatPump.idf', 'Air-source rooftop packaged heat pumps (5–20 ton)', 'Cooling coils (single-speed and two-stage CoilPerformance), heating coils, with curves for capacity and EIR versus temperature and air flow, plus a generic part-load fraction. JCI, Lennox, Carrier.'],
      ['ResidentialACsAndHPsPerfCurves.idf', 'Residential split AC / heat pump curves (NREL/TP-5500-56354)', 'Curves only, no rated capacity or COP. Single- and two-stage AC and heat pumps. Axis meanings are inferred from EnergyPlus conventions.'],
      ['WaterToAirHeatPumps.idf', 'Water-source heat pump (ClimateMaster TCH072)', 'Linear equation-fit curves in normalised temperatures and flow ratios for water-loop, ground-source and ground-loop operation, cooling and heating.'],
      ['PerfCurves.idf', 'Variable-speed DX cooling curves (+ tower and desiccant objects)', 'Curves for Coil:Cooling:DX:MultiSpeed (modelled here). The cooling-tower (YorkCalc, CoolTools) and desiccant heat-exchanger objects are not vapor-compression equipment and are listed but not modelled.'],
    ];
    const counts = {}; App.MODELS.forEach((m) => { counts[m.dataset] = counts[m.dataset] || {}; counts[m.dataset][m.family] = (counts[m.dataset][m.family] || 0) + 1; });
    const oos = window.OUT_OF_SCOPE || {};
    return `<div class="toolbar"><button class="btn" id="closeDatasets">\u2715 Close datasets</button></div><div class="card"><h3>The six datasets</h3><div class="scroll-x"><table class="data"><tr><th>File</th><th>Represents</th><th>Models in this app</th><th>Details</th></tr>
      ${info.map(([f, t, d]) => `<tr><td><b>${esc(f)}</b></td><td>${esc(t)}</td><td>${Object.entries(counts[f] || {}).map(([k, n]) => `${n} × ${esc(FLABEL[k])}`).join('<br>')}${(oos[f] || []).length ? `<br><span class="muted">+ ${oos[f].length} out-of-scope objects (${[...new Set(oos[f].map((o) => o.type))].join(', ')})</span>` : ''}</td><td>${esc(d)}</td></tr>`).join('')}</table></div></div>
      <div class="card"><h3>Model forms in short</h3><ul>
        <li><b>Chillers</b> model a whole machine: reference capacity and COP, then three curves (capacity and EIR versus water temperatures, EIR versus part-load ratio).</li>
        <li><b>EIR vs. Reformulated EIR</b>: EIR uses the <i>entering</i> condenser temperature and a PLR-only quadratic. Reformulated uses the <i>leaving</i> condenser temperature (needs an iteration) and a bicubic EIRFPLR(T<sub>cond,l</sub>, PLR).</li>
        <li><b>DX coils / air-source heat pumps</b>: capacity and EIR versus air temperatures and an air-flow-fraction correction, then part-load fraction; power = capacity &times; EIR &times; run-time fraction.</li>
        <li><b>Water-to-air</b>: capacity and power ratios are <i>linear</i> in normalised temperatures and flow ratios.</li></ul></div>
      <div class="card"><h3>Quirks found in the data</h3><ul>
        <li>Carrier 50TFQ006 cooling coil refers to curves named "Carrier 50TFQ006 Cooling CapFFF/EIRFFF" but the IDF defines "Carrier 50TFQ Cooling CAPFFF/EIRFFF". The app uses the latter.</li>
        <li>Lennox THA060S2 and KHA060S4 heating coils are named "&hellip; Cooling" (duplicating the cooling coil name). Shown here as "&hellip; Heating".</li>
        <li>Chiller curves are not exactly 1.0 at the stated reference point (median error about 0.5%, worst ~20%); see each model's Overview.</li>
        <li>Reformulated EIR part-load curves (bicubic) return values &le; 0 or implausible COP at some low-PLR / high-condenser-temperature corners inside their stated fitted range for roughly a fifth of the chillers (35 of 161 in a coarse grid test). The app flags these results.</li>
        <li>Lennox KHA060S4 cooling coil lists a rated COP of 385 (clearly 3.85, as in the file's own header table); the app corrects it and says so.</li>
        <li>Residential curves have placeholder limits (inputs 0&ndash;50, output 0&ndash;5).</li>
        <li>Defrost EIR curves are blank for all heat-pump coils, so defrost energy cannot be estimated.</li></ul></div>`;
  }

  /* ---------- wiring ---------- */
  App.boot = function () {
    rebuildIndex(); loadHash(); buildFilters();
    $('#search').addEventListener('input', (e) => { S.filter.q = e.target.value; renderList(); });
    [['#fDataset', 'ds'], ['#fFamily', 'fam'], ['#fMfr', 'mfr'], ['#fComp', 'comp']].forEach(([id, k]) => $(id).addEventListener('change', (e) => { S.filter[k] = e.target.value; renderList(); }));
    $('#clearSel').addEventListener('click', () => { S.sel = []; S.active = null; S.tab = 'overview'; render(); });
    $('#modelList').addEventListener('click', (e) => {
      const li = e.target.closest('li'); if (!li) return;
      const id = li.dataset.id;
      if (e.target.matches('input[type=checkbox]')) { toggleSel(id, e.target.checked); return; }
      pick(id);
    });
    $('#chips').addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm]'); if (rm) { toggleSel(rm.dataset.rm, false); return; }
      const c = e.target.closest('.chip'); if (c) { S.active = c.dataset.id; leaveDatasets(); render(); }
    });
    $('#tabs').addEventListener('click', (e) => {
      if (e.target.closest('button[data-close]')) { leaveDatasets(); render(); return; }
      const b = e.target.closest('button[data-tab]'); if (b && !b.disabled) { S.tab = b.dataset.tab; render(); }
    });
    $$('.seg button').forEach((b) => b.addEventListener('click', () => { S.unit = b.dataset.unit; $$('.seg button').forEach((x) => x.classList.toggle('on', x === b)); render(); }));
    $$('.seg button').forEach((x) => x.classList.toggle('on', x.dataset.unit === S.unit));
    const isDark = () => { const r = document.documentElement; return r.dataset.theme ? r.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
    const syncTheme = () => { const b = $('#themeBtn'), t = isDark() ? 'Switch to light mode' : 'Switch to dark mode'; b.title = t; b.setAttribute('aria-label', t); };
    syncTheme();
    try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { syncTheme(); render(); }); } catch (err) { /* ignore */ }
    $('#themeBtn').addEventListener('click', () => {
      const root = document.documentElement;
      root.dataset.theme = isDark() ? 'light' : 'dark';
      try { localStorage.setItem('theme', root.dataset.theme); } catch (err) { /* ignore */ }
      syncTheme(); render();
    });
    $('#datasetsBtn').addEventListener('click', () => { if (S.tab === 'datasets') { leaveDatasets(); render(); } else openDatasets(); });
    $('#content').addEventListener('click', (e) => {
      const b = e.target.closest('button.copy'); if (!b) return;
      const txt = b.dataset.tex.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => App.toast('LaTeX copied'), () => { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); App.toast('LaTeX copied'); } catch (err) { App.toast('Copy failed'); } ta.remove(); });
    });
    $('#helpBtn').addEventListener('click', () => $('#help').showModal());
    const lay = $('.layout'), mb = $('#menuBtn');
    const setSide = (open) => { lay.classList.toggle('nosidebar', !open); mb.setAttribute('aria-expanded', String(open)); try { localStorage.setItem('side', open ? '1' : '0'); } catch (err) { /* ignore */ } setTimeout(() => window.dispatchEvent(new Event('resize')), 50); };
    mb.addEventListener('click', () => setSide(lay.classList.contains('nosidebar')));
    try { if (localStorage.getItem('side') === '0') setSide(false); } catch (err) { /* ignore */ }
    $('#modelList').addEventListener('keydown', (e) => {
      const li = e.target.closest('li'); if (!li) return;
      if (e.key === 'Enter') { e.preventDefault(); pick(li.dataset.id); }
      else if (e.key === ' ') { e.preventDefault(); toggleSel(li.dataset.id, !S.sel.includes(li.dataset.id)); }
      else if (e.key === 'ArrowDown' && li.nextElementSibling) { e.preventDefault(); li.nextElementSibling.focus(); }
      else if (e.key === 'ArrowUp' && li.previousElementSibling) { e.preventDefault(); li.previousElementSibling.focus(); }
    });
    $('#idfFile').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const text = await f.text();
      const { models } = IDFParser.buildModels(IDFParser.parseIDF(text), f.name);
      models.forEach((mm) => Object.values(mm.curves).forEach((c) => delete c.pre));
      const have = new Set(App.MODELS.map((x) => x.id));
      const add = models.filter((x) => !have.has(x.id));
      App.MODELS.push(...add); rebuildIndex(); buildFilters(); renderList();
      App.toast(`Parsed ${f.name}: ${models.length} models found, ${add.length} added to the list.`);
    });
    render();
  };
})();
