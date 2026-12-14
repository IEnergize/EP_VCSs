/* Equipment schematics with numbered sensor locations, per model family.
 * Schematics.build(model, measurementKeys) -> { svg, sensors:[{n, role, title, where, measures, why, notes}], calib:{...} }
 * Roles: input (needed to run the model) / load (needed to get the load or part-load ratio)
 *        verify (not an input; needed to calibrate or verify the model) / power (the model's output, measure it to calibrate / verify)
 */
(function (root) {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const R = (x, y, w, h, cls, rx) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx === undefined ? 6 : rx}" class="${cls}"/>`;
  const T = (x, y, txt, o) => { o = o || {}; return `<text x="${x}" y="${y}" font-size="${o.size || 12}" text-anchor="${o.anchor || 'middle'}" class="${o.cls || 'sc-t'}"${o.weight ? ` font-weight="${o.weight}"` : ''}${o.rot ? ` transform="rotate(${o.rot} ${x} ${y})"` : ''}>${esc(txt)}</text>`; };
  const P = (d, cls, mk) => `<path d="${d}" class="${cls}" fill="none"${mk ? ` marker-end="url(#${mk})"` : ''}/>`;
  const circ = (x, y, r, cls) => `<circle cx="${x}" cy="${y}" r="${r}" class="${cls}"/>`;
  const defs = () => `<defs>${[['ahG', 'var(--text-2)', 1, 9], ['ahB', 'var(--s1)', 1, 11], ['ahO', 'var(--s2)', 1, 11], ['ahE', 'var(--r-power)', 1, 9], ['ahA', 'var(--text-2)', 0.5, 18]].map(([id, c, o, z]) => `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerUnits="userSpaceOnUse" markerWidth="${z}" markerHeight="${z}" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${c}" fill-opacity="${o}"/></marker>`).join('')}</defs>`;
  const bowtie = (x, y) => `<path d="M${x - 9},${y - 9} L${x + 9},${y + 9} L${x + 9},${y - 9} L${x - 9},${y + 9} Z" class="sc-part"/>`;
  const fan = (x, y, r, label) => circ(x, y, r, 'sc-part') + `<path d="M${x - r * 0.7},${y} L${x + r * 0.7},${y} M${x},${y - r * 0.7} L${x},${y + r * 0.7}" class="sc-line"/>` + (label ? T(x, y + r + 14, label, { size: 10.5, cls: 'sc-t2' }) : '');
  const comp = (x, y) => circ(x, y, 24, 'sc-part') + T(x, y + 4, 'Comp.', { size: 10.5 });

  /* sensor badge: role colours via CSS classes; verify = dashed ring, load = square, power = diamond */
  function badge(s, role) {
    const { n, ax, ay, bx, by, label, side } = s;
    let g = `<g class="sc-sensor" data-sn="${n}" tabindex="0"><title>${esc(s.title)}</title>`;
    g += `<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" class="sc-leader r-${role}"/>` + circ(ax, ay, 4.5, 'sc-dot r-' + role);
    if (role === 'load') g += `<rect x="${bx - 11}" y="${by - 11}" width="22" height="22" rx="4" class="sc-bg r-${role}"/>`;
    else if (role === 'power') g += `<path d="M${bx},${by - 14} L${bx + 14},${by} L${bx},${by + 14} L${bx - 14},${by} Z" class="sc-bg r-${role}"/>`;
    else g += circ(bx, by, 11, 'sc-bg r-' + role) + (role === 'verify' ? circ(bx, by, 15, 'sc-ring r-verify') : '');
    g += `<text x="${bx}" y="${by + 4.5}" font-size="12.5" font-weight="700" text-anchor="middle" class="sc-num">${n}</text>`;
    const ly = side === 't' ? by - 22 : by + 30;
    (Array.isArray(label) ? label : [label]).forEach((ln, i, arr) => { g += T(bx, ly + (side === 't' ? -(arr.length - 1 - i) * 12 : i * 12), ln, { size: 11, cls: 'sc-lab' }); });
    return g + '</g>';
  }

  /* ---------------------------------------------------------------- scenes */
  function chillerScene(m, keys) {
    const air = /air/i.test(m.rated.condenserType), reform = m.family === 'chillerReformEIR';
    let s = defs();
    // shell + parts
    s += R(330, 76, 300, 262, 'sc-shell', 14) + T(480, 96, air ? 'Air-cooled chiller' : 'Water-cooled chiller', { size: 12.5, weight: 600, cls: 'sc-t2' });
    s += R(350, 106, 260, 72, 'sc-hot', 8) + T(480, 168, air ? 'Condenser coil + fans' : 'Condenser', { size: 11.5 });
    s += R(350, 240, 260, 80, 'sc-cold', 8) + T(480, 312, 'Evaporator', { size: 11.5 });
    s += comp(395, 209) + bowtie(565, 209) + T(565, 232, 'expansion', { size: 9.5, cls: 'sc-t2' });
    s += P('M395,240 L395,233', 'sc-refr', 'ahG') + P('M395,185 L395,178', 'sc-refr', 'ahG') + P('M565,178 L565,200', 'sc-refr', 'ahG') + P('M565,218 L565,240', 'sc-refr', 'ahG');
    // chilled-water loop
    s += R(20, 238, 150, 84, 'sc-ext', 10) + T(95, 276, 'Building', { weight: 600 }) + T(95, 292, 'cooling loads', { size: 11 });
    s += P('M350,262 L170,262', 'sc-pipe cold', 'ahB') + P('M170,306 L350,306', 'sc-pipe cold', 'ahB');
    // power meter + wire
    s += R(20, 108, 130, 46, 'sc-meter', 8) + T(85, 129, 'Power meter', { weight: 600 }) + T(85, 145, 'kW (3-phase)', { size: 10.5, cls: 'sc-t2' });
    s += P('M150,131 L310,131 L310,209 L371,209', 'sc-wire', 'ahE');
    const S = [];
    S.push({ n: 1, ax: 275, ay: 262, bx: 275, by: 232, side: 't', label: 'T chw,l', keys: ['Tchw_s'], role: 'input', title: 'Leaving (supply) chilled-water temperature',
      where: 'Evaporator outlet pipe: immersion well or strap-on RTD, at least 5 pipe diameters downstream of the evaporator nozzle.', measures: reform ? 'T_{chw,l}' : 'T_{chw,s}',
      why: reform ? 'Argument of CAPFT and EIRFT.' : 'The set-point T_chw,s (or the measured leaving temperature) is the argument of CAPFT and EIRFT.', notes: 'Matched RTD pair with sensor 2 for a good \u0394T (typical \u00B10.05\u20130.1 K).' });
    S.push({ n: 2, ax: 275, ay: 306, bx: 275, by: 336, side: 'b', label: 'T chw,e', keys: ['Tchw_in'], role: 'load', title: 'Entering (return) chilled-water temperature',
      where: 'Evaporator inlet pipe, same type of probe as sensor 1.', measures: 'T_{chw,e}',
      why: 'With sensor 3 gives the cooling load Q_evap = \u03C1 c_p V_chw (T_chw,e \u2212 T_chw,l), hence PLR = Q_evap / Q_avail.', notes: 'Use the same make and calibration as sensor 1.' });
    S.push({ n: 3, ax: 215, ay: 306, bx: 215, by: 336, side: 'b', label: 'V\u0307 chw', keys: ['Vchw'], role: 'load', title: 'Chilled-water flow',
      where: 'Evaporator inlet or outlet pipe with a straight run (about 10 D upstream, 5 D downstream); ultrasonic or magnetic meter.', measures: '\\dot V_{chw}',
      why: 'Cooling load (see sensor 2) and, for calibration, measured capacity.', notes: 'Typical \u00B11 % of reading.' });
    if (air) {
      for (const y of [126, 160]) s += P(`M770,${y} L612,${y}`, 'sc-air', 'ahG');
      s += T(740, 112, 'Outdoor air', { size: 11, cls: 'sc-t2' });
      s += fan(480, 44, 20, '') + P('M480,22 L480,6', 'sc-air', 'ahG') + T(530, 48, 'Condenser fans', { size: 10.5, cls: 'sc-t2', anchor: 'start' });
      S.push({ n: 4, ax: 690, ay: 143, bx: 690, by: 190, side: 'b', label: ['T o,db', '(shielded)'], keys: ['Tcond'], role: 'input', title: 'Outdoor air dry-bulb temperature',
        where: 'At the condenser air inlet, shaded and radiation-shielded, clear of the warm discharge air.', measures: 'T_{cond,e}',
        why: 'Argument of CAPFT and EIRFT for air-cooled chillers.', notes: 'Avoid recirculated discharge air; a single sensor is rarely enough on large units, average several.' });
      S.push({ n: 5, ax: 85, ay: 154, bx: 85, by: 200, side: 'b', label: 'kW', keys: [], role: 'power', title: 'Chiller electrical power',
        where: 'Main chiller feed (compressor motors or VFD, controls, and the condenser fans). True-RMS 3-phase meter with CTs.', measures: 'P',
        why: 'The model output; log it to calibrate the curves or verify the prediction.', notes: 'Average over the same interval as the temperatures; exclude chilled-water pumps.' });
    } else {
      s += P('M610,126 L800,126', 'sc-pipe hot', 'ahO') + P('M800,160 L610,160', 'sc-pipe hot', 'ahO');
      s += R(800, 100, 120, 84, 'sc-ext', 10) + T(860, 138, 'Cooling', { weight: 600 }) + T(860, 154, 'tower', { weight: 600 });
      S.push({ n: 4, ax: 735, ay: 160, bx: 735, by: 190, side: 'b', label: 'T cond,e', keys: ['Tcond'], role: 'input', title: 'Entering condenser-water temperature',
        where: 'Condenser inlet pipe (tower supply), immersion well or strap-on RTD.', measures: reform ? 'T_{cond,e}' : 'T_{cond,e}',
        why: reform ? 'Starting point of the iteration for the leaving condenser temperature.' : 'Argument of CAPFT and EIRFT.', notes: 'At least 5 pipe diameters after any valve or pump.' });
      S.push({ n: 5, ax: 665, ay: 160, bx: 665, by: 190, side: 'b', label: 'V\u0307 cond', keys: ['Vcond'], role: reform ? 'input' : 'verify', title: 'Condenser-water flow',
        where: 'Condenser inlet or outlet pipe with a straight run; ultrasonic or magnetic meter.', measures: '\\dot V_{cond}',
        why: reform ? 'Needed for T_cond,l = T_cond,e + Q_cond / (m_cond c_p) in the Reformulated model.' : 'Not used by the EIR curves; needed to verify heat rejection (Q_cond) and for calibration.', notes: 'Typical \u00B11 %.' });
      S.push({ n: 6, ax: 715, ay: 126, bx: 715, by: 98, side: 't', label: 'T cond,l', keys: [], role: 'verify', title: 'Leaving condenser-water temperature',
        where: 'Condenser outlet pipe (to the tower).', measures: 'T_{cond,l}',
        why: reform ? 'Predicted by the model; compare with the measurement to verify.' : 'Heat balance check: Q_cond = P + Q_evap; needed to calibrate Reformulated curves.', notes: 'Matched pair with sensor 4.' });
      S.push({ n: 7, ax: 85, ay: 154, bx: 85, by: 200, side: 'b', label: 'kW', keys: [], role: 'power', title: 'Chiller electrical power',
        where: 'Chiller starter / VFD main feed. True-RMS 3-phase meter with CTs.', measures: 'P',
        why: 'The model output; log it to calibrate the curves or verify the prediction.', notes: 'Exclude chilled/condenser-water pumps and tower fans unless you want a plant-level value.' });
    }
    return { s, S, vb: '0 0 940 380' };
  }

  function dxScene(m, keys) {
    const heat = m.family === 'dxHeat', two = m.curves.capft.vars.length === 2;
    let s = defs();
    s += R(170, 100, 520, 262, 'sc-shell', 12) + T(180, 94, heat ? 'Air-source heat pump (packaged)' : 'Packaged DX unit', { size: 12.5, weight: 600, cls: 'sc-t2', anchor: 'start' });
    // outdoor coil + fan
    s += R(240, 114, 300, 26, heat ? 'sc-cold' : 'sc-hot', 6) + T(390, 132, heat ? 'Outdoor coil (evaporator)' : 'Condenser coil', { size: 11 });
    s += fan(390, 62, 22, '') + T(430, 58, 'Outdoor fan', { size: 10.5, cls: 'sc-t2', anchor: 'start' }) + P('M390,38 L390,12', 'sc-air', 'ahG');
    s += P('M130,127 L238,127', 'sc-air', 'ahG') + P('M740,127 L542,127', 'sc-air', 'ahG') + T(100, 112, 'Outdoor air', { size: 11, cls: 'sc-t2', anchor: 'middle' });
    // indoor coil + fan
    s += R(260, 244, 30, 96, heat ? 'sc-hot' : 'sc-cold', 4) + T(275, 292, heat ? 'Heating coil' : 'Cooling coil', { size: 10.5, rot: -90 });
    s += fan(420, 292, 26, '') + T(420, 336, 'Supply fan', { size: 10.5, cls: 'sc-t2' });
    s += P('M20,292 L256,292', 'sc-air thick', 'ahA') + P('M292,292 L392,292', 'sc-air thick') + P('M448,292 L836,292', 'sc-air thick', 'ahA');
    s += T(90, 276, 'Return air', { size: 11, cls: 'sc-t2' }) + T(780, 276, 'Supply air', { size: 11, cls: 'sc-t2' });
    s += T(90, 310, '(from space)', { size: 10, cls: 'sc-t2' }) + T(780, 310, '(to space)', { size: 10, cls: 'sc-t2' });
    // compressor + refrigerant
    s += comp(610, 212) + bowtie(210, 200);
    s += P('M610,188 L610,127 L542,127', 'sc-refr', 'ahG') + P('M240,127 L210,127 L210,191', 'sc-refr', 'ahG') + P('M210,209 L210,236 L255,236 L255,242', 'sc-refr', 'ahG') + P('M295,242 L295,224 L560,224 L560,212 L584,212', 'sc-refr', 'ahG');
    // electrical
    s += R(740, 140, 150, 46, 'sc-meter', 8) + T(815, 161, 'Power meter', { weight: 600 }) + T(815, 177, 'compressor + outdoor fan', { size: 10, cls: 'sc-t2' });
    s += P('M740,163 L670,163 L670,212 L636,212', 'sc-wire', 'ahE');
    s += R(740, 214, 150, 46, 'sc-meter dashed', 8) + T(815, 235, 'Fan meter (optional)', { weight: 600, size: 11 }) + T(815, 251, 'supply-fan kW', { size: 10, cls: 'sc-t2' });
    s += P('M740,246 L420,246 L420,264', 'sc-wire dashedw', 'ahE');
    const S = [];
    S.push({ n: 1, ax: 215, ay: 292, bx: 215, by: 328, side: 'b', label: heat ? ['T db', 'return air'] : ['T, RH', 'return air'], keys: heat ? ['Tedb'] : ['Twb'], role: 'input', title: heat ? 'Return (entering) air dry-bulb temperature' : 'Return / mixed air temperature and humidity',
      where: 'Upstream of the coil, in the return duct or mixed-air section; use an averaging grid of sensors to beat stratification.',
      measures: heat ? (two ? 'T_{db,i}' : 'T_{db,i}') : 'T_{wb,i}', why: heat ? (two ? 'Argument of CAPFT and EIRFT.' : 'Not used by this unit\u2019s curves (they depend on outdoor T only), but needed for the capacity check.') : 'Wet-bulb is computed from dry-bulb and RH; argument of CAPFT and EIRFT.',
      notes: heat ? 'Typical \u00B10.1 K.' : 'RH sensor \u00B12 % RH is the limiting accuracy for wet-bulb.' });
    S.push({ n: 2, ax: 340, ay: 292, bx: 340, by: 328, side: 'b', label: heat ? ['T db', 'supply air'] : ['T, RH', 'coil leaving'], keys: [], role: 'verify', title: heat ? 'Supply air temperature' : 'Leaving-coil air temperature and humidity',
      where: heat ? 'Downstream of the indoor coil/fan, averaging grid, clear of the electric strip heaters.' : 'Immediately downstream of the coil (before the fan), averaging grid.', measures: heat ? 'T_{sup}' : 'T_{sup},\\ RH_{sup}',
      why: heat ? 'With airflow gives the measured heating capacity Q = m_air c_p (T_sup \u2212 T_ret) (at full load Q_full).' : 'With airflow gives the measured capacity Q = m_air (h_ret \u2212 h_sup) (at full load Q_full); needed to fit CAPFT and the sensible/latent split.', notes: 'Capacity accuracy is dominated by \u0394T or \u0394h and airflow.' });
    S.push({ n: 3, ax: 540, ay: 292, bx: 540, by: 328, side: 'b', label: 'V\u0307 air', keys: ['ff'], role: 'input', title: 'Supply air flow',
      where: 'Supply duct: airflow measuring station / traverse, or fan speed and a fan curve, or pressure drop across the coil.', measures: '\\mathit{ff} = \\dot V_{a} / \\dot V_{a,rated}',
      why: 'Flow fraction for CAPFFF and EIRFFF; also converts air \u0394T / \u0394h into capacity.', notes: 'If the unit is constant volume, a one-off commissioning measurement is enough (ff = 1).' });
    S.push({ n: 4, ax: 150, ay: 127, bx: 150, by: 168, side: 'b', label: heat ? ['T o,db', '(shielded)'] : ['T o,db', '(shielded)'], keys: ['Todb'], role: 'input', title: 'Outdoor air dry-bulb temperature',
      where: 'At the outdoor coil air inlet: shaded, radiation-shielded, clear of the warm discharge air.', measures: 'T_{o,db}',
      why: 'Argument of CAPFT and EIRFT (condenser or evaporator entering air).', notes: heat ? 'Also log outdoor RH if you want to study frosting/defrost: these datasets do not model it.' : 'Avoid solar gain and recirculated discharge air.' });
    S.push({ n: 5, ax: 700, ay: 163, bx: 700, by: 118, side: 't', label: 'kW', keys: [], role: 'power', title: 'Compressor + outdoor-fan electrical power',
      where: 'Compressor contactor/feed and outdoor-fan feed (sum of the two), true-RMS kW meter.', measures: 'P',
      why: 'The model output (gross: excludes the indoor supply fan); log it to calibrate or verify.', notes: heat ? 'Include or separately log the defrost and crankcase heater energy: the model leaves them out.' : 'Exclude the supply fan (see sensor 7) and any crankcase heater.' });
    S.push({ n: 6, ax: 588, ay: 196, bx: 556, by: 176, side: 't', label: 'run status', keys: ['plr', 'plrIn'], role: 'load', title: 'Compressor run status / part-load ratio',
      where: 'Compressor contactor auxiliary contact or current switch (on/off), or the thermostat load signal.', measures: 'PLR = t_{on} / t_{total}',
      why: 'Part-load ratio and run-time fraction (PLF curve); also needed to calibrate the PLF curve from cycling tests.', notes: 'Log at 1 s to 10 s resolution; cycling tests need the on/off times.' });
    S.push({ n: 7, ax: 700, ay: 246, bx: 700, by: 206, side: 't', label: 'fan kW', keys: [], role: 'verify', title: 'Supply-fan electrical power (optional)',
      where: 'Supply-fan motor feed (or VFD).', measures: 'P_{fan}',
      why: 'The coefficients are "gross": the fan power and heat must be subtracted from the net measured values when calibrating.', notes: 'Use a separate meter so that it can be removed from sensor 5.' });
    return { s, S, vb: '0 0 940 380' };
  }

  function w2aScene(m, keys) {
    const cool = m.mode === 'cooling';
    let s = defs();
    s += R(170, 100, 520, 262, 'sc-shell', 12) + T(180, 94, 'Water-source heat pump (' + (cool ? 'cooling' : 'heating') + ' mode)', { size: 12.5, weight: 600, cls: 'sc-t2', anchor: 'start' });
    s += R(450, 114, 140, 46, cool ? 'sc-hot' : 'sc-cold', 6) + T(520, 142, 'Water-refrigerant HX', { size: 11 });
    s += R(260, 244, 30, 96, cool ? 'sc-cold' : 'sc-hot', 4) + T(275, 292, cool ? 'Cooling coil' : 'Heating coil', { size: 10.5, rot: -90 });
    s += fan(420, 292, 26, '') + T(420, 336, 'Supply fan', { size: 10.5, cls: 'sc-t2' });
    s += P('M20,292 L256,292', 'sc-air thick', 'ahA') + P('M292,292 L392,292', 'sc-air thick') + P('M448,292 L836,292', 'sc-air thick', 'ahA');
    s += T(90, 276, 'Return air', { size: 11, cls: 'sc-t2' }) + T(780, 276, 'Supply air', { size: 11, cls: 'sc-t2' });
    s += T(90, 310, '(from space)', { size: 10, cls: 'sc-t2' }) + T(780, 310, '(to space)', { size: 10, cls: 'sc-t2' });
    s += comp(520, 212) + bowtie(210, 200);
    s += P('M520,188 L520,162', 'sc-refr', 'ahG') + P('M450,137 L210,137 L210,191', 'sc-refr', 'ahG') + P('M210,209 L210,236 L255,236 L255,242', 'sc-refr', 'ahG') + P('M295,242 L295,226 L470,226 L470,212 L494,212', 'sc-refr', 'ahG');
    // water loop
    const lv = cool ? ['hot', 'ahO'] : ['cold', 'ahB'], en = cool ? ['cold', 'ahB'] : ['hot', 'ahO'];
    s += P('M590,126 L790,126', 'sc-pipe ' + lv[0], lv[1]) + P('M790,150 L590,150', 'sc-pipe ' + en[0], en[1]);
    s += T(640, 116, 'leaving', { size: 10, cls: 'sc-t2' }) + T(640, 170, 'entering', { size: 10, cls: 'sc-t2' });
    s += R(790, 100, 130, 76, 'sc-ext', 10) + T(855, 134, 'Water / ground', { weight: 600, size: 11.5 }) + T(855, 150, 'loop', { weight: 600, size: 11.5 });
    // electrical
    s += R(730, 236, 150, 46, 'sc-meter', 8) + T(805, 257, 'Power meter', { weight: 600 }) + T(805, 273, 'compressor (kW)', { size: 10, cls: 'sc-t2' });
    s += P('M730,259 L580,259 L580,212 L546,212', 'sc-wire', 'ahE');
    const S = [];
    S.push({ n: 1, ax: 215, ay: 292, bx: 215, by: 328, side: 'b', label: cool ? ['T, RH', 'return air'] : ['T db', 'return air'], keys: cool ? ['Twb', 'Tdb'] : ['Tdb'], role: 'input', title: cool ? 'Entering air dry-bulb and humidity' : 'Entering air dry-bulb temperature',
      where: 'Return duct upstream of the coil, averaging grid of sensors.', measures: cool ? 'T_{db},\\ T_{wb}' : 'T_{db}', why: cool ? 'Wet-bulb (from T and RH) and dry-bulb enter the capacity, power and sensible curves.' : 'Argument of the heating capacity and power curves.', notes: cool ? 'RH accuracy limits the wet-bulb accuracy (\u00B12 % RH typical).' : 'Typical \u00B10.1 K.' });
    S.push({ n: 2, ax: 340, ay: 292, bx: 340, by: 328, side: 'b', label: cool ? ['T, RH', 'coil leaving'] : ['T db', 'supply air'], keys: [], role: 'verify', title: 'Leaving air temperature' + (cool ? ' and humidity' : ''),
      where: 'Immediately after the coil, averaging grid.', measures: cool ? 'T_{sup},\\ RH_{sup}' : 'T_{sup}', why: 'Air-side capacity (total and sensible) for calibration: ' + (cool ? 'Q_full = m_air (h_ret \u2212 h_sup), Q_sens = m_air c_p \u0394T.' : 'Q_full = m_air c_p \u0394T.'), notes: 'Needed to fit the capacity' + (cool ? ' and sensible-capacity' : '') + ' curves.' });
    S.push({ n: 3, ax: 560, ay: 292, bx: 560, by: 328, side: 'b', label: 'V\u0307 air', keys: ['Vair'], role: 'input', title: 'Supply air flow',
      where: 'Supply duct: airflow station / traverse, or fan speed with a fan curve.', measures: '\\dot V_{a} / \\dot V_{a,ref}', why: 'Normalised air-flow input of every curve.', notes: 'The dataset does not list the rated flow; take it from the catalogue.' });
    S.push({ n: 4, ax: 710, ay: 150, bx: 710, by: 186, side: 'b', label: 'T w,in', keys: ['Tw'], role: 'input', title: 'Entering source-water temperature',
      where: 'Water inlet pipe to the unit, immersion well or strap-on RTD.', measures: 'T_{w,in}', why: 'Normalised water-temperature input of every curve.', notes: 'For ground loops record the antifreeze concentration (the curves here assume 15 % methanol).' });
    S.push({ n: 5, ax: 760, ay: 150, bx: 760, by: 186, side: 'b', label: 'V\u0307 w', keys: ['Vw'], role: 'input', title: 'Source-water flow',
      where: 'Water pipe with a straight run; magnetic or ultrasonic meter.', measures: '\\dot V_{w} / \\dot V_{w,ref}', why: 'Normalised water-flow input of every curve; also the water-side heat balance.', notes: 'Typical \u00B11 %.' });
    S.push({ n: 6, ax: 710, ay: 126, bx: 710, by: 94, side: 't', label: 'T w,out', keys: [], role: 'verify', title: 'Leaving source-water temperature',
      where: 'Water outlet pipe from the unit.', measures: 'T_{w,out}', why: 'Water-side heat balance Q_source = \u03C1 c_p V_w (T_w,out \u2212 T_w,in), cross-checks the air-side capacity.', notes: 'Matched pair with sensor 4.' });
    S.push({ n: 7, ax: 650, ay: 259, bx: 650, by: 232, side: 't', label: 'kW', keys: [], role: 'power', title: 'Compressor electrical power',
      where: 'Compressor feed, true-RMS kW meter.', measures: 'P', why: 'The model output; log it to calibrate or verify the prediction.', notes: 'Exclude the supply fan and the source-loop pump (or log them separately).' });
    S.push({ n: 8, ax: 498, ay: 203, bx: 452, by: 190, side: 't', label: 'run status', keys: ['plr'], role: 'load', title: 'Compressor run status', where: 'Compressor contactor auxiliary contact.', measures: 'PLR', why: 'Duty cycle for average power at part load.', notes: 'These datasets have no part-load curve, so average power is scaled by the duty cycle.' });
    return { s, S, vb: '0 0 940 380' };
  }

  /* ---------------------------------------------------------------- calibration recipe */
  function calibration(m) {
    const f = m.family;
    if (f === 'chillerEIR' || f === 'chillerReformEIR') return {
      steps: [
        'Run at steady state and log all sensors (averaged over 5\u201315 min per point).',
        'Full-load temperature sweep: vary the leaving chilled-water temperature and the ' + (f === 'chillerReformEIR' ? 'leaving' : (/air/i.test(m.rated.condenserType) ? 'outdoor air' : 'entering condenser water')) + ' temperature over the valid ranges (Measurements table). CAPFT = Q_evap / Q_ref and EIRFT = (P / Q_evap) \u00B7 COP_ref at full load.',
        'Part-load sweep: at fixed temperatures vary the load from the minimum to 100 %. EIRFPLR = (P / Q_evap) / (P / Q_evap at PLR = 1).',
        'Fit each curve by least squares and check the residuals (EnergyPlus CurveFitTool does this).'],
      eq: ['Q_{evap} = \\rho\\,c_p\\,\\dot V_{chw}\\,(T_{chw,e}-T_{chw,l})', 'CAPFT = \\dfrac{Q_{evap}}{Q_{ref}},\\qquad EIRFT = \\dfrac{P/Q_{evap}}{1/COP_{ref}}\\bigg|_{PLR=1},\\qquad EIRFPLR = \\dfrac{P/Q_{evap}}{(P/Q_{evap})_{PLR=1}}'] };
    if (f === 'dxCool' || f === 'dxHeat') return {
      steps: [
        'Run at steady state (compressor on continuously) and log all sensors; subtract the supply-fan power from the measured electrical power to get "gross" values.',
        'Temperature sweep at rated air flow: ' + (f === 'dxCool' ? 'vary return-air wet-bulb and outdoor dry-bulb' : 'vary return-air dry-bulb and outdoor dry-bulb') + ' over the valid ranges. Ratios are relative to the value at the rating point.',
        'Air-flow sweep at rated temperatures for CAPFFF and EIRFFF (about 75\u2013125 % of rated flow).',
        'Cycling test: log the compressor on/off times and power to get PLF vs. PLR.',
        'Fit the curves by least squares.'],
      eq: [f === 'dxCool' ? 'Q_{full} = \\dot m_{air}\\,(h_{ret}-h_{sup})' : 'Q_{full} = \\dot m_{air}\\,c_p\\,(T_{sup}-T_{ret})', 'CAPFT\\cdot CAPFFF = \\dfrac{Q_{full}}{Q_{rated}},\\qquad EIRFT\\cdot EIRFFF = \\dfrac{P_{full}}{Q_{full}}\\,COP_{rated},\\qquad PLF = \\dfrac{PLR}{RTF}'] };
    return {
      steps: [
        'Run at steady state and log all sensors; the curves are linear so a designed experiment (e.g. a factorial over the four inputs) is enough.',
        'Vary entering air temperature(s), entering water temperature, air flow and water flow over the valid ranges.',
        'Check the air-side and water-side capacities agree (heat balance) before fitting.',
        'Fit the linear coefficients by multiple linear regression on the normalised variables.'],
      eq: ['Q_{full} = \\dot m_{air}\\,(h_{ret}-h_{sup}),\\qquad Q_{source} = \\rho\\,c_p\\,\\dot V_w\\,(T_{w,out}-T_{w,in}) = Q_{full}' + (m.mode === 'cooling' ? ' + P_{full}' : ' - P_{full}'),
        'f_Q = \\dfrac{Q_{full}}{Q_{ref}},\\qquad f_P = \\dfrac{P_{full}}{P_{ref}},\\qquad \\text{inputs: } T/283.15,\\ \\dot V/\\dot V_{ref}'] };
  }

  function build(m, keys) {
    const sc = (m.kind === 'chiller' ? chillerScene : m.family === 'w2a' ? w2aScene : dxScene)(m, keys);
    const kset = new Set(keys);
    sc.S.forEach((s) => { if (s.role === 'input' && s.keys.length && !s.keys.some((k) => kset.has(k))) { s.role = 'verify'; s.demoted = true; } });
    let svg = `<svg class="schematic" viewBox="${sc.vb}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Schematic with sensor locations">` + sc.s;
    sc.S.forEach((s) => { svg += badge(s, s.role); });
    svg += '</svg>';
    return { svg, sensors: sc.S, calib: calibration(m) };
  }
  root.Schematics = { build };
})(typeof self !== 'undefined' ? self : this);
