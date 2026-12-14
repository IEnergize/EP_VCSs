/* Curve evaluators + LaTeX for EnergyPlus Curve:* objects. UMD (window.Curves / require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Curves = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // each term: [latex builder, numeric evaluator over variable map]
  const TERMS = {
    Quadratic:   [['1'], ['x'], ['x^2']],
    Cubic:       [['1'], ['x'], ['x^2'], ['x^3']],
    Biquadratic: [['1'], ['x'], ['x^2'], ['y'], ['y^2'], ['x y']],
    Bicubic:     [['1'], ['x'], ['x^2'], ['y'], ['y^2'], ['x y'], ['x^3'], ['y^3'], ['x^2 y'], ['x y^2']],
    QuadLinear:  [['1'], ['w'], ['x'], ['y'], ['z']],
    QuintLinear: [['1'], ['v'], ['w'], ['x'], ['y'], ['z']],
  };
  // numeric evaluators (same order)
  const EVAL = {
    Quadratic:   (c, v) => c[0] + c[1] * v.x + c[2] * v.x * v.x,
    Cubic:       (c, v) => c[0] + c[1] * v.x + c[2] * v.x ** 2 + c[3] * v.x ** 3,
    Biquadratic: (c, v) => c[0] + c[1] * v.x + c[2] * v.x ** 2 + c[3] * v.y + c[4] * v.y ** 2 + c[5] * v.x * v.y,
    Bicubic:     (c, v) => c[0] + c[1] * v.x + c[2] * v.x ** 2 + c[3] * v.y + c[4] * v.y ** 2 + c[5] * v.x * v.y +
                           c[6] * v.x ** 3 + c[7] * v.y ** 3 + c[8] * v.x ** 2 * v.y + c[9] * v.x * v.y ** 2,
    QuadLinear:  (c, v) => c[0] + c[1] * v.w + c[2] * v.x + c[3] * v.y + c[4] * v.z,
    QuintLinear: (c, v) => c[0] + c[1] * v.v + c[2] * v.w + c[3] * v.x + c[4] * v.y + c[5] * v.z,
  };

  const clamp = (a, lo, hi) => Math.min(hi === null || hi === undefined ? Infinity : hi, Math.max(lo === null || lo === undefined ? -Infinity : lo, a));

  /** Evaluate a curve. vals = array in curve.vars order. opts.extrapolate: skip input clamp; opts.rawOut: skip output clamp.
   *  Returns {value, raw, outOfRange:[var...], outClamped}. */
  function evaluate(curve, vals, opts) {
    opts = opts || {};
    const v = {}; const oor = [];
    curve.vars.forEach((name, i) => {
      let a = vals[i];
      const lim = curve.limits[name] || [null, null];
      if ((lim[0] !== null && a < lim[0] - 1e-9) || (lim[1] !== null && a > lim[1] + 1e-9)) oor.push(name);
      v[name] = opts.extrapolate ? a : clamp(a, lim[0], lim[1]);
    });
    const raw = EVAL[curve.type](curve.coeffs, v);
    let value = raw, outClamped = false;
    if (!opts.rawOut && curve.outLimits) {
      value = clamp(raw, curve.outLimits[0], curve.outLimits[1]);
      outClamped = value !== raw;
    }
    return { value, raw, outOfRange: oor, outClamped };
  }
  const value = (curve, vals, opts) => evaluate(curve, vals, opts).value;

  /* ---------- LaTeX ---------- */
  function fmt(n) {
    if (n === null || n === undefined || isNaN(n)) return '?';
    if (n === 0) return '0';
    const a = Math.abs(n);
    if (a >= 1e-3 && a < 1e5) return String(parseFloat(n.toPrecision(5)));
    const [m, e] = n.toExponential(4).split('e');
    return parseFloat(m) + '\\!\\times\\!10^{' + parseInt(e, 10) + '}';
  }
  function termTex(base, sym) {
    if (base === '1') return '';
    // base like 'x^2', 'x y', 'x^2 y'
    return base.split(' ').map((part) => {
      const m = part.match(/^([vwxyz])(\^(\d))?$/);
      const s = sym ? (sym[m[1]] || m[1]) : m[1];
      const wrapped = sym && /[_\\ ]/.test(s) ? '\\left(' + s + '\\right)' : s;
      return m[3] ? wrapped + '^{' + m[3] + '}' : wrapped;
    }).join('\\,');
  }
  /** general form: c_1 + c_2 x + ... */
  function latexGeneral(curve, sym) {
    return TERMS[curve.type].map((t, i) => 'c_{' + (i + 1) + '}' + (t[0] === '1' ? '' : '\\,' + termTex(t[0], sym))).join(' + ');
  }
  /** substituted form with numeric coefficients (zero terms dropped) */
  function latexNumeric(curve, sym) {
    let out = '';
    TERMS[curve.type].forEach((t, i) => {
      const c = curve.coeffs[i];
      if (c === 0 || c === null) return;
      const neg = c < 0;
      const body = fmt(Math.abs(c)) + (t[0] === '1' ? '' : '\\,' + termTex(t[0], sym));
      out += out === '' ? (neg ? '-' : '') + body : (neg ? ' - ' : ' + ') + body;
    });
    return out || '0';
  }
  const termLabels = (curve) => TERMS[curve.type].map((t) => t[0]);

  return { evaluate, value, latexGeneral, latexNumeric, termLabels, fmt, TERMS, clamp };
});
