// Court geometry in feet, seen from your baseline: x 0-20 left to right, y 0 = their baseline, 44 = yours, net at 22.
import { C, rect, path, line, circ, txt, group, measure } from './gfx.js';

export const VIEWS = { full: { x: -4, y: -2, w: 28, h: 48, name: 'Full court' }, kitchen: { x: -1.5, y: 13, w: 23, h: 19.5, name: 'Kitchen' },
  yours: { x: -4, y: 20, w: 28, h: 26, name: 'Your side' }, theirs: { x: -4, y: -2, w: 28, h: 26, name: 'Their side' } };
export const LANES = ['Wide-L', 'Mid-L', 'T', 'Mid-R', 'Wide-R'], DEPTHS = ['Deep', 'Mid', 'Shallow'];
export const cellName = n => `${DEPTHS[Math.floor((n - 1) / 5)]} ${LANES[(n - 1) % 5]}`;
export const mirrorCell = n => n + 4 - 2 * ((n - 1) % 5);
export const cellBox = n => ({ x: ((n - 1) % 5) * 4, y: 15 + Math.floor((n - 1) / 5) * 7 / 3, w: 4, h: 7 / 3 });
export const cellMid = n => { const b = cellBox(n); return { x: b.x + 2, y: b.y + b.h / 2 }; };
export const cellAt = (x, y) => x >= 0 && x < 20 && y >= 15 && y < 22 ? Math.floor(x / 4) + 1 + 5 * Math.floor((y - 15) / (7 / 3)) : 0;
export const TONES = { ink: C.ink, rust: C.rust, open: C.cream, khaki: C.stone };

export const blankDiagram = (view = 'full') => ({ view, grid: view === 'kitchen', items: [] });
export function mirrorDiagram(d) {
  const p = q => q && { ...q, x: 20 - q.x };
  return { ...d, items: d.items.map(i => {
    if (i.k === 'cell') return { ...i, n: mirrorCell(i.n) };
    if (i.a) return { ...i, a: p(i.a), b: p(i.b), c: p(i.c) };
    if (i.k === 'zone') return { ...i, x: 20 - i.x - i.w };
    return { ...i, x: 20 - i.x, ...(i.rot ? { rot: -i.rot } : {}) };
  }) };
}
export const curvePt = (i, t) => { const c = i.c || { x: (i.a.x + i.b.x) / 2, y: (i.a.y + i.b.y) / 2 }, u = 1 - t;
  return { x: u * u * i.a.x + 2 * u * t * c.x + t * t * i.b.x, y: u * u * i.a.y + 2 * u * t * c.y + t * t * i.b.y }; };

/** Draw a diagram `w` units wide. opts: { sel, only (step shown up to), ball } */
export function court(d, w, opts = {}) {
  const v = d.crop || VIEWS[d.view] || VIEWS.full, s = w / v.w, X = x => (x - v.x) * s, Y = y => (y - v.y) * s, out = [];
  const box = (x, y, bw, bh, o) => {
    const y0 = Math.max(y, v.y), y1 = Math.min(y + bh, v.y + v.h);
    if (y1 > y0) out.push(rect(X(x), Y(y0), bw * s, (y1 - y0) * s, o));
  };
  const lw = .13 * s;
  box(0, 0, 20, 44, { fill: C.khaki });
  box(0, 15, 20, 14, { fill: C.pink });
  if (d.grid) for (let n = 1; n <= 15; n++) for (const mine of [0, 1]) {
    const b = cellBox(n), y = mine ? 44 - b.y - b.h : b.y;
    if (y < v.y || y + b.h > v.y + v.h) continue;
    out.push(rect(X(b.x), Y(y), b.w * s, b.h * s, { stroke: C.ink, sw: lw * .55, dash: [lw * 2.5, lw * 2], ...(mine ? { op: .4 } : {}) }));
    if (!mine) out.push(txt(X(b.x) + .22 * s, Y(y) + .8 * s, n, { f: 'mono', z: .72 * s, fill: C.rust }));
  }
  const L = (x1, y1, x2, y2) => { const a = Math.max(Math.min(y1, y2), v.y), b = Math.min(Math.max(y1, y2), v.y + v.h); if (y1 === y2 ? y1 >= v.y && y1 <= v.y + v.h : b > a) out.push(line(X(x1), Y(y1 === y2 ? y1 : a), X(x2), Y(y1 === y2 ? y1 : b), { sw: lw })); };
  L(0, 0, 20, 0); L(0, 44, 20, 44); L(0, 0, 0, 44); L(20, 0, 20, 44); L(0, 15, 20, 15); L(0, 29, 20, 29); L(10, 0, 10, 15); L(10, 29, 10, 44);

  const items = d.items, step = opts.only ?? Infinity;
  const vis = i => !(i.n && i.a && i.n > step);
  for (const i of items) if (i.k === 'cell') { const b = cellBox(i.n);
    out.push(rect(X(b.x), Y(b.y), b.w * s, b.h * s, { fill: TONES[i.tone] || C.rust, op: i.soft ? .35 : .92 }));
    out.push(txt(X(b.x + 2), Y(b.y + b.h / 2) + .5 * s, i.label || i.n, { f: 'anton', z: 1.5 * s, fill: C.white, a: 'm' })); }
  for (const i of items) if (i.k === 'zone') { const t = TONES[i.tone] || C.rust;
    out.push(rect(X(i.x), Y(i.y), i.w * s, i.h * s, { fill: t, op: .2 }), rect(X(i.x), Y(i.y), i.w * s, i.h * s, { stroke: t, sw: lw, dash: [lw * 3, lw * 2] }));
    if (i.label) out.push(txt(X(i.x + i.w / 2), Y(i.y + i.h / 2) + .35 * s, i.label.toUpperCase(), { f: 'monob', z: .95 * s, fill: t, a: 'm' })); }
  if (22 >= v.y && 22 <= v.y + v.h) { out.push(rect(X(-.7), Y(22) - .28 * s, 21.4 * s, .56 * s, { fill: C.ink })); }
  for (const i of items) if (i.k === 'wall') out.push(group(X(i.x), Y(i.y), [rect(-(i.w || 4) / 2 * s, -.2 * s, (i.w || 4) * s, .4 * s, { fill: C.black }),
    rect(-(i.w || 4) / 2 * s, -.45 * s, .25 * s, .9 * s, { fill: C.black }), rect((i.w || 4) / 2 * s - .25 * s, -.45 * s, .25 * s, .9 * s, { fill: C.black })], { rot: i.rot || 0 }));
  for (const i of items) if (i.a && vis(i)) {
    const t = TONES[i.tone] || C.rust, c = i.c || { x: (i.a.x + i.b.x) / 2, y: (i.a.y + i.b.y) / 2 };
    const ang = Math.atan2(i.b.y - c.y, i.b.x - c.x), hd = .95, bx = i.b.x - Math.cos(ang) * hd * .8, by = i.b.y - Math.sin(ang) * hd * .8;
    const faded = i.alt ? .55 : null;
    out.push(path(`M${X(i.a.x)} ${Y(i.a.y)}Q${X(c.x)} ${Y(c.y)} ${X(bx)} ${Y(by)}`, { stroke: t, sw: (i.k === 'move' ? .2 : .26) * s, dash: i.k === 'move' || i.alt ? [.55 * s, .4 * s] : null, op: faded }));
    const wing = a => `${X(i.b.x - Math.cos(ang + a) * hd)} ${Y(i.b.y - Math.sin(ang + a) * hd)}`;
    out.push(path(`M${X(i.b.x)} ${Y(i.b.y)}L${wing(.45)}L${wing(-.45)}Z`, { fill: t, op: faded }));
    if (i.n && !i.alt) { const m = curvePt(i, i.at || .5); out.push(circ(X(m.x), Y(m.y), .72 * s, { fill: C.cream, stroke: t, sw: lw }), txt(X(m.x), Y(m.y) + .36 * s, i.n, { f: 'monob', z: 1.02 * s, fill: t, a: 'm' })); }
    if (i.label) { const e = i.b, up = i.b.y < c.y; out.push(txt(X(e.x), Y(e.y + (up ? -.5 : 1.3)), i.label.toUpperCase(), { f: 'monob', z: .85 * s, fill: C.ink, a: 'm' })); }
  }
  for (const i of items) {
    if (i.k === 'target') { const t = TONES[i.tone] || C.rust; out.push(circ(X(i.x), Y(i.y), .85 * s, { stroke: t, sw: .24 * s }), circ(X(i.x), Y(i.y), .25 * s, { fill: t })); }
    if (i.k === 'cone') out.push(path(`M${X(i.x)} ${Y(i.y - .7)}L${X(i.x + .6)} ${Y(i.y + .5)}L${X(i.x - .6)} ${Y(i.y + .5)}Z`, { fill: C.rust, stroke: C.ink, sw: lw * .7 }));
    if (i.k === 'player') { const open = i.tone === 'open', r = 1.12, lab = String(i.label || '');
      out.push(circ(X(i.x), Y(i.y), r * s, { fill: TONES[i.tone] || C.ink, stroke: open ? C.ink : null, sw: .22 * s }));
      const z = Math.min(1.25, 1.7 / Math.max(.01, measure(lab, 'monob', 1))); out.push(txt(X(i.x), Y(i.y) + z * .36 * s, lab, { f: 'monob', z: z * s, fill: open ? C.ink : C.white, a: 'm' })); }
    if (i.k === 'text') out.push(txt(X(i.x), Y(i.y), i.label || 'Text', { f: 'monob', z: (i.z || 1.1) * s, fill: TONES[i.tone] || C.ink, a: 'm' }));
  }
  if (opts.ball) out.push(circ(X(opts.ball.x), Y(opts.ball.y), .5 * s, { fill: '#f4d03f', stroke: C.ink, sw: lw }));
  return { w, h: v.h * s, nodes: out, s, X, Y, inv: (px, py) => ({ x: px / s + v.x, y: py / s + v.y }) };
}

/** Steps for playback: groups of arrows that share a number, in order. */
export function stepsOf(d) {
  const by = new Map();
  for (const i of d.items) if (i.a && !i.alt) { const n = i.n || 1; if (!by.has(n)) by.set(n, []); by.get(n).push(i); }
  return [...by.entries()].sort((a, b) => a[0] - b[0]);
}
/** Diagram state at step index `k` (0-based), progress t. Move arrows carry the player that starts nearest to them. */
export function frame(d, steps, k, t) {
  const items = d.items.map(i => ({ ...i })), ease = t * t * (3 - 2 * t); let ball = null;
  steps.forEach(([, arrows], si) => { if (si > k) return; const p = si < k ? 1 : ease;
    for (const a of arrows) {
      if (a.k === 'move') { let best = null, bd = 2.2; for (const q of items) if (q.k === 'player') { const dd = Math.hypot(q.x - a.a.x, q.y - a.a.y); if (dd < bd) { bd = dd; best = q; } }
        if (best) { const m = curvePt(a, p); best.x = m.x; best.y = m.y; } }
      else if (si === k) ball = curvePt(a, p);
    } });
  return { d: { ...d, items }, ball, only: steps[k]?.[0] };
}

/** The 5 x 3 release grid on its own. hits: { cell: label }. Returns { w, h, nodes }. */
export function miniGrid(w, { hits = {}, from = {}, side, nums = true, both } = {}) {
  const cw = w / 5, ch = cw * .75, out = [], bar = Math.max(2, ch * .24);
  const cells = (y0, mine) => { for (let n = 1; n <= 15; n++) { const c = (n - 1) % 5, r0 = Math.floor((n - 1) / 5), r = mine ? 2 - r0 : r0, x = c * cw, y = y0 + r * ch, hit = (mine ? from : hits)[n];
    out.push(rect(x, y, cw, ch, { fill: hit != null ? (mine ? C.ink : C.rust) : mine ? C.khaki : C.pink, stroke: C.ink, sw: Math.max(.35, w / 380), dash: [w / 90, w / 110] }));
    if (nums && hit == null) out.push(txt(x + cw * .08, y + ch * .36, n, { f: 'mono', z: ch * .34, fill: mine ? C.stone : C.rust }));
    if (hit != null && hit !== '') out.push(txt(x + cw / 2, y + ch * .78, hit, { f: 'anton', z: ch * .74, fill: C.white, a: 'm' })); } };
  cells(0, false);
  let h = ch * 3; out.push(rect(0, h, w, bar, { fill: C.ink })); h += bar;
  if (both) { cells(h, true); h += ch * 3; }
  if (side) { const r = ch * .32; out.push(circ(side === 'L' ? w * .2 : w * .8, h + r * 1.5, r, { fill: C.ink }), txt(side === 'L' ? w * .2 : w * .8, h + r * 1.5 + r * .3, 'YOU', { f: 'monob', z: r * .85, fill: C.white, a: 'm' })); h += r * 2.7; }
  return { w, h, nodes: out };
}
