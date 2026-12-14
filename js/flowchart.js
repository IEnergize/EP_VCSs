/* Data-driven SVG flowchart with orthogonal edge routing.
 *  - nodes are placed on a column/row grid (flow.nodes[].c / .r), column titles in flow.cols
 *  - every edge gets its own port on the node side, and is routed with A* on an 8px grid that treats
 *    nodes as obstacles, penalises bends, overlaps and crossings (so edges never run through boxes)
 *  - hovering a node highlights everything upstream (what feeds it) and downstream (what it feeds)
 */
(function (root) {
  'use strict';
  const G = 8, NW = 168, NH = 64, COLW = 224, ROWH = 96, PADX = 24, PADY = 48;
  const TURN = 6, SHARE = 3, CROSS = 1.5;
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];          // 0=right 1=down 2=left 3=up
  const SIDE_DIR = { R: 0, B: 1, L: 2, T: 3 };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const sub = (t) => esc(t).replace(/_([A-Za-z0-9,]+)/g, '<tspan dy="3" font-size="9">$1</tspan><tspan dy="-3">\u200b</tspan>');
  function wrapLabel(label, max) {
    const lines = [''];
    for (const w of label.split(' ')) {
      const cur = lines[lines.length - 1];
      if ((cur + ' ' + w).trim().length <= max) lines[lines.length - 1] = (cur + ' ' + w).trim();
      else if (lines.length < 2) lines.push(w);
      else lines[1] += ' ' + w;
    }
    if (lines[1] && lines[1].length > max + 1) lines[1] = lines[1].slice(0, max - 1) + '…';
    return lines;
  }

  class Heap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(n) { const a = this.a; a.push(n); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= a[i].f) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
    pop() {
      const a = this.a, top = a[0], last = a.pop();
      if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l].f < a[m].f) m = l; if (r < a.length && a[r].f < a[m].f) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
      return top;
    }
  }

  /** A* orthogonal route between two grid cells. Returns array of [cx,cy] or null. */
  function route(ctx, s, sdir, e, edir, owner) {
    const { nx, ny, blocked, usedH, usedV } = ctx;
    const idx = (cx, cy) => cy * nx + cx;
    const dist = new Float32Array(nx * ny * 4).fill(Infinity), prev = new Int32Array(nx * ny * 4).fill(-1);
    const heap = new Heap();
    const h = (cx, cy) => Math.abs(cx - e[0]) + Math.abs(cy - e[1]);
    const s0 = idx(s[0], s[1]) * 4 + sdir;
    dist[s0] = 0; heap.push({ f: h(s[0], s[1]), s: s0 });
    let bestEnd = -1, bestCost = Infinity;
    while (heap.size) {
      const { f, s: st } = heap.pop();
      if (f >= bestCost) break;
      const d = st & 3, cell = st >> 2, cx = cell % nx, cy = (cell / nx) | 0, g = dist[st];
      if (f - h(cx, cy) > g + 1e-6) continue;
      if (cx === e[0] && cy === e[1]) {
        const tot = g + (d === edir ? 0 : TURN);
        if (tot < bestCost) { bestCost = tot; bestEnd = st; }
      }
      for (let nd = 0; nd < 4; nd++) {
        if (nd === ((d + 2) & 3)) continue;
        const ncx = cx + DX[nd], ncy = cy + DY[nd];
        if (ncx < 1 || ncy < 1 || ncx >= nx - 1 || ncy >= ny - 1) continue;
        const nc = idx(ncx, ncy);
        if (blocked[nc] && !(ncx === e[0] && ncy === e[1])) continue;
        let c = 1 + (nd !== d ? TURN : 0);
        const horiz = nd === 0 || nd === 2;
        const same = horiz ? usedH[nc] : usedV[nc], other = horiz ? usedV[nc] : usedH[nc];
        if (same !== -1 && same !== owner) c += SHARE;
        if (other !== -1 && other !== owner) c += CROSS;
        const ns = nc * 4 + nd, ng = g + c;
        if (ng < dist[ns]) { dist[ns] = ng; prev[ns] = st; heap.push({ f: ng + h(ncx, ncy), s: ns }); }
      }
    }
    if (bestEnd < 0) return null;
    const out = [];
    for (let st = bestEnd; st !== -1; st = prev[st]) { const cell = st >> 2; out.push([cell % nx, (cell / nx) | 0]); }
    return out.reverse();
  }

  function simplify(pts) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
      if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) continue;
      out.push(b);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function roundedPath(pts, r) {
    let d = 'M' + pts[0][0] + ',' + pts[0][1];
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], a = pts[i - 1], b = pts[i + 1];
      const l1 = Math.abs(p[0] - a[0]) + Math.abs(p[1] - a[1]), l2 = Math.abs(b[0] - p[0]) + Math.abs(b[1] - p[1]);
      const rr = Math.min(r, l1 / 2, l2 / 2);
      const ux = Math.sign(p[0] - a[0]), uy = Math.sign(p[1] - a[1]), vx = Math.sign(b[0] - p[0]), vy = Math.sign(b[1] - p[1]);
      d += ` L${p[0] - ux * rr},${p[1] - uy * rr} Q${p[0]},${p[1]} ${p[0] + vx * rr},${p[1] + vy * rr}`;
    }
    const z = pts[pts.length - 1];
    return d + ` L${z[0]},${z[1]}`;
  }

  /** layout + route. Returns {W,H,nodes,edges:[{from,to,pts,loop}]} */
  function layout(flow) {
    const nodes = flow.nodes, byId = {};
    nodes.forEach((n) => { byId[n.id] = n; n.x = PADX + n.c * COLW; n.y = PADY + Math.round(n.r * ROWH / G) * G; });
    const maxX = Math.max(...nodes.map((n) => n.x + NW)), maxY = Math.max(...nodes.map((n) => n.y + NH));
    const W = maxX + PADX + 16, H = maxY + 56;
    const nx = Math.ceil(W / G) + 2, ny = Math.ceil(H / G) + 2;
    const blocked = new Uint8Array(nx * ny);
    for (const n of nodes) {
      for (let cy = Math.floor((n.y - G) / G); cy <= Math.ceil((n.y + NH + G) / G); cy++) for (let cx = Math.floor((n.x - G) / G); cx <= Math.ceil((n.x + NW + G) / G); cx++) {
        const px = cx * G, py = cy * G;
        if (px > n.x - G && px < n.x + NW + G && py > n.y - G && py < n.y + NH + G && cx >= 0 && cy >= 0 && cx < nx && cy < ny) blocked[cy * nx + cx] = 1;
      }
    }
    const ctx = { nx, ny, blocked, usedH: new Int16Array(nx * ny).fill(-1), usedV: new Int16Array(nx * ny).fill(-1) };
    const edges = flow.edges.map((e, i) => {
      const a = byId[e[0]], b = byId[e[1]];
      if (!a || !b) return null;
      const loop = e[2] === 'loop';
      let fs = 'R', ts = 'L';
      if (loop || b.c < a.c) { fs = 'T'; ts = 'B'; }
      else if (b.c === a.c) { if (b.y >= a.y) { fs = 'B'; ts = 'T'; } else { fs = 'T'; ts = 'B'; } }
      return { i, from: e[0], to: e[1], a, b, fs, ts, loop };
    }).filter(Boolean);
    const slots = (n, side) => (side === 'L' || side === 'R'
      ? [1, 2, 3, 4, 5, 6, 7].map((k) => ({ x: side === 'R' ? n.x + NW : n.x, y: n.y + k * G }))
      : Array.from({ length: 18 }, (_, k) => ({ x: n.x + (k + 2) * G, y: side === 'B' ? n.y + NH : n.y })));
    const groups = {};
    for (const e of edges) {
      (groups[e.from + '|' + e.fs] = groups[e.from + '|' + e.fs] || []).push({ e, end: 'f' });
      (groups[e.to + '|' + e.ts] = groups[e.to + '|' + e.ts] || []).push({ e, end: 't' });
    }
    for (const [k, list] of Object.entries(groups)) {
      const [id, side] = k.split('|'), n = byId[id], sl = slots(n, side);
      const key = (it) => { const o = it.end === 'f' ? it.e.b : it.e.a; return side === 'L' || side === 'R' ? o.y + NH / 2 : o.x + NW / 2; };
      list.sort((p, q) => key(p) - key(q));
      list.forEach((it, i) => { const pos = Math.min(sl.length - 1, Math.max(0, Math.round((i + 1) * (sl.length + 1) / (list.length + 1)) - 1)); it.e[it.end === 'f' ? 'pf' : 'pt'] = sl[pos]; });
    }
    const order = edges.slice().sort((p, q) => (Math.abs(p.pf.x - p.pt.x) + Math.abs(p.pf.y - p.pt.y)) - (Math.abs(q.pf.x - q.pt.x) + Math.abs(q.pf.y - q.pt.y)));
    const ownerOf = {}; let oc = 0;
    for (const e of order) {
      if (!(e.from in ownerOf)) ownerOf[e.from] = oc++;
      const owner = ownerOf[e.from], sd = SIDE_DIR[e.fs], td = SIDE_DIR[e.ts];
      const s = [(e.pf.x + DX[sd] * G) / G, (e.pf.y + DY[sd] * G) / G], t = [(e.pt.x + DX[td] * G) / G, (e.pt.y + DY[td] * G) / G];
      let cells = route(ctx, s, sd, t, (td + 2) & 3, owner);
      if (!cells) cells = [s, t];
      for (let i = 0; i < cells.length; i++) {
        const [cx, cy] = cells[i], nxt = cells[i + 1], prv = cells[i - 1];
        const mark = (o) => { if (o[1] === cy) ctx.usedH[cy * nx + cx] = owner; if (o[0] === cx) ctx.usedV[cy * nx + cx] = owner; };
        if (nxt) mark(nxt);
        if (prv) mark(prv);
      }
      e.pts = simplify([[e.pf.x, e.pf.y]].concat(cells.map(([cx, cy]) => [cx * G, cy * G]), [[e.pt.x, e.pt.y]]));
    }
    return { W, H, nodes, byId, edges };
  }

  /** flow = {nodes, edges, cols}; v = computed values; fmt(unit, value) -> string; ranges keyed by measurement key */
  function render(flow, m, v, op, fmt, ranges) {
    const L = layout(flow);
    const { W, H, nodes, edges } = L;
    let s = `<svg class="flow" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Flowchart from measurements to power">`;
    s += `<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="var(--text-2)"/></marker>
      <marker id="arrL" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="var(--s2)"/></marker></defs>`;
    const cols = flow.cols || [];
    const ncol = Math.max(...nodes.map((n) => n.c)) + 1;
    for (let c = 0; c < ncol; c++) {
      const x0 = PADX + c * COLW - (COLW - NW) / 2;
      if (c % 2 === 0) s += `<rect x="${x0}" y="0" width="${COLW}" height="${H}" fill="var(--surface-2)" opacity=".55"/>`;
      if (cols[c]) s += `<text x="${PADX + c * COLW}" y="22" font-size="11" font-weight="600" letter-spacing=".05em" style="fill:var(--text-2)">${esc(cols[c].toUpperCase())}</text>`;
    }
    for (const e of edges) {
      const col = e.loop ? 'var(--s2)' : 'var(--text-2)';
      s += `<path class="e" data-from="${e.from}" data-to="${e.to}" d="${roundedPath(e.pts, 6)}" fill="none" stroke="${col}" stroke-opacity="${e.loop ? 1 : 0.7}" stroke-width="${e.loop ? 1.8 : 1.5}"${e.loop ? ' stroke-dasharray="6 4"' : ''} marker-end="url(#${e.loop ? 'arrL' : 'arr'})"/>`;
      if (e.loop) {
        let best = [e.pts[0], e.pts[1]], bl = 0;
        for (let i = 0; i < e.pts.length - 1; i++) { const l = Math.abs(e.pts[i + 1][0] - e.pts[i][0]) + Math.abs(e.pts[i + 1][1] - e.pts[i][1]); if (l > bl) { bl = l; best = [e.pts[i], e.pts[i + 1]]; } }
        s += `<text x="${(best[0][0] + best[1][0]) / 2}" y="${(best[0][1] + best[1][1]) / 2 - 5}" font-size="11" text-anchor="middle" style="fill:var(--s2);paint-order:stroke;stroke:var(--surface);stroke-width:4px">iterate until converged</text>`;
      }
    }
    for (const n of nodes) {
      const flagged = (n.curve && v.flags && v.flags[n.curve]) || (n.t === 'in' && ranges && ranges[n.key] && v[n.key] !== undefined && (v[n.key] < ranges[n.key][0] - 1e-9 || v[n.key] > ranges[n.key][1] + 1e-9));
      const cls = { in: 'n-in', calc: 'n-calc', curve: 'n-curve', out: 'n-out', par: 'n-par' }[n.t];
      const stroke = flagged ? 'var(--warn)' : `var(--${cls}-b)`;
      const lines = wrapLabel(n.label, 24);
      let val = '';
      if (n.text) val = n.text(m);
      else if (n.key && v[n.key] !== undefined && v[n.key] !== null) val = fmt(n.u, v[n.key]);
      else if (n.key) val = 'n/a';
      const tt = esc((n.full || n.label) + (val ? ' = ' + val : '') + (flagged ? ' (outside the curve fitting range: input clamped)' : ''));
      s += `<g class="n" data-id="${n.id}" tabindex="0"><title>${tt}</title><rect x="${n.x}" y="${n.y}" width="${NW}" height="${NH}" rx="9" fill="var(--${cls})" stroke="${stroke}" stroke-width="${flagged ? 2.4 : 1.4}"${n.t === 'par' ? ' stroke-dasharray="4 3"' : ''}/>`;
      lines.forEach((ln, i) => { s += `<text x="${n.x + 10}" y="${n.y + 18 + i * 13}" font-size="12" style="fill:var(--text-2)">${sub(ln)}</text>`; });
      s += `<text x="${n.x + 10}" y="${n.y + NH - 9}" font-size="${n.t === 'out' ? 16 : 14.5}" font-weight="600">${esc(val)}</text>`;
      if (n.sym) s += `<text x="${n.x + NW - 10}" y="${n.y + NH - 9}" font-size="12.5" text-anchor="end" style="fill:var(--text-2)">${sub(n.sym)}</text>`;
      if (flagged) s += `<text x="${n.x + NW - 10}" y="${n.y + NH - (n.sym ? 25 : 9)}" font-size="11" text-anchor="end" style="fill:var(--warn)">out of range</text>`;
      s += '</g>';
    }
    return s + '</svg>';
  }

  /** hover highlighting of upstream / downstream chain */
  function bind(container) {
    const svg = container.querySelector('svg.flow');
    if (!svg) return;
    const edges = Array.from(svg.querySelectorAll('path.e')).map((p) => ({ el: p, from: p.dataset.from, to: p.dataset.to }));
    const chain = (id, dir) => {
      const seen = new Set([id]), q = [id];
      while (q.length) { const c = q.pop(); for (const e of edges) { const [a, b] = dir === 'up' ? [e.to, e.from] : [e.from, e.to]; if (a === c && !seen.has(b)) { seen.add(b); q.push(b); } } }
      return seen;
    };
    const on = (id) => {
      const up = chain(id, 'up'), dn = chain(id, 'down'), all = new Set([...up, ...dn]);
      svg.classList.add('hl');
      svg.querySelectorAll('g.n').forEach((g) => g.classList.toggle('on', all.has(g.dataset.id)));
      edges.forEach((e) => e.el.classList.toggle('on', (up.has(e.from) && up.has(e.to)) || (dn.has(e.from) && dn.has(e.to))));
    };
    const off = () => { svg.classList.remove('hl'); svg.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); };
    svg.querySelectorAll('g.n').forEach((g) => {
      g.addEventListener('mouseenter', () => on(g.dataset.id)); g.addEventListener('mouseleave', off);
      g.addEventListener('focus', () => on(g.dataset.id)); g.addEventListener('blur', off);
    });
  }
  root.Flowchart = { render, bind, layout };
})(typeof self !== 'undefined' ? self : this);
