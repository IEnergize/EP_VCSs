/* Thin Plotly wrappers that follow the page theme. */
(function (root) {
  'use strict';
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const SERIES = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6'];
  const DASH = ['solid', 'solid', 'solid', 'dash', 'dot', 'dashdot'];
  const seriesColor = (i) => css(SERIES[i % SERIES.length]);
  const seriesDash = (i) => DASH[i % DASH.length];

  function layout(o) {
    const text = css('--text'), muted = css('--text-2'), grid = css('--grid');
    const ax = (title, extra) => Object.assign({ title: { text: title || '', font: { size: 12, color: muted } }, gridcolor: grid, zerolinecolor: grid, linecolor: grid, tickfont: { size: 11, color: muted }, automargin: true }, extra || {});
    return Object.assign({
      paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: text, family: 'system-ui, sans-serif' },
      margin: { l: 56, r: 16, t: o.title ? 34 : 12, b: 44 },
      title: o.title ? { text: o.title, font: { size: 13, color: text }, x: 0.01, xanchor: 'left' } : undefined,
      xaxis: ax(o.x, o.xaxis), yaxis: ax(o.y, o.yaxis),
      legend: { orientation: 'h', y: -0.22, font: { size: 11, color: text } },
      hovermode: 'x unified', showlegend: o.legend !== false,
      shapes: o.shapes || [],
    }, o.extra || {});
  }
  function plot(el, data, lay) {
    return Plotly.react(el, data, lay, { responsive: true, displaylogo: false, modeBarButtonsToRemove: ['lasso2d', 'select2d'] });
  }
  /** shaded valid-range rectangles on x (and y if given) */
  function rangeShape(x0, x1) {
    return { type: 'rect', xref: 'x', yref: 'paper', x0, x1, y0: 0, y1: 1, fillcolor: css('--accent'), opacity: 0.07, line: { width: 0 }, layer: 'below' };
  }
  function theme() { return { text: css('--text'), muted: css('--text-2'), accent: css('--accent'), warn: css('--warn') }; }
  root.Charts = { layout, plot, seriesColor, seriesDash, rangeShape, theme, css };
})(typeof self !== 'undefined' ? self : this);
