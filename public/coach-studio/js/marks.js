// Freeze-frame marks. Coordinates run 0-1000 across the picture; height follows its shape.
import { C, rect, path, line, circ, txt, img, block, measure, fit, plain } from './gfx.js';
import { accentLock } from './content.js';

export const INKS = { rust: '#ff4a2b', yellow: '#ffd23f', white: '#ffffff', black: '#111111', blue: '#38a3ff' };
const ell = (x, y, rx, ry) => `M${x - rx} ${y}A${rx} ${ry} 0 1 0 ${x + rx} ${y}A${rx} ${ry} 0 1 0 ${x - rx} ${y}Z`;
const onInk = c => c === INKS.yellow || c === INKS.white ? '#111' : '#fff';
/** Maps the unit square onto four corners (top-left, top-right, bottom-right, bottom-left). */
export function warp([a, b, c, d]) {
  const sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y, dx1 = b.x - c.x, dx2 = d.x - c.x, dy1 = b.y - c.y, dy2 = d.y - c.y, det = dx1 * dy2 - dx2 * dy1 || 1e-6;
  const g = (sx * dy2 - dx2 * sy) / det, k = (dx1 * sy - sx * dy1) / det;
  return (u, v) => { const w = g * u + k * v + 1; return { x: ((b.x - a.x + g * b.x) * u + (d.x - a.x + k * d.x) * v + a.x) / w, y: ((b.y - a.y + g * b.y) * u + (d.y - a.y + k * d.y) * v + a.y) / w }; };
}
export const angleOf = (a, v, b) => { let d = Math.abs(Math.atan2(a.y - v.y, a.x - v.x) - Math.atan2(b.y - v.y, b.x - v.x)) * 180 / Math.PI; return Math.round(d > 180 ? 360 - d : d); };
export function drawMarks(marks, W, H, t = 1) {
  const out = [], spots = marks.filter(m => m.k === 'spot');
  if (spots.length) out.push(path(`M0 0H${W}V${H}H0Z` + spots.map(m => ell(m.x, m.y, m.rx, m.ry)).join(''), { fill: '#000', op: .62, rule: 'evenodd' }));
  for (const m of marks) if (m.k === 'grid') {
    const f = warp(m.p), P = (u, v) => { const q = f(u, v); return `${q.x.toFixed(1)} ${q.y.toFixed(1)}`; }, on = m.on || {};
    for (let n = 1; n <= 15; n++) { const c = (n - 1) % 5, r = Math.floor((n - 1) / 5), d = `M${P(c / 5, r / 3)}L${P((c + 1) / 5, r / 3)}L${P((c + 1) / 5, (r + 1) / 3)}L${P(c / 5, (r + 1) / 3)}Z`, hit = on[n] != null;
      out.push(path(d, { fill: hit ? INKS.rust : '#fff', op: hit ? .62 : .1 }), path(d, { stroke: '#fff', sw: 2.4 }));
      const q = f((c + .5) / 5, (r + .5) / 3), a = f(c / 5, (r + .5) / 3), b = f((c + 1) / 5, (r + .5) / 3), e = f((c + .5) / 5, r / 3), g = f((c + .5) / 5, (r + 1) / 3), z = Math.max(9, Math.min(Math.hypot(a.x - b.x, a.y - b.y) * .5, Math.abs(e.y - g.y) * .8, 46));
      out.push(txt(q.x, q.y + z * .38, on[n] || n, { f: 'anton', z, fill: '#fff', a: 'm', op: hit ? 1 : .85 })); }
  }
  for (const m of marks) {
    const c = INKS[m.c] || INKS.rust, w = (m.w || 7) * t;
    if (m.k === 'arrow' || m.k === 'line') { const q = m.q || { x: (m.a.x + m.b.x) / 2, y: (m.a.y + m.b.y) / 2 }, ang = Math.atan2(m.b.y - q.y, m.b.x - q.x), hd = m.k === 'arrow' ? w * 3.6 : 0, bx = m.b.x - Math.cos(ang) * hd * .8, by = m.b.y - Math.sin(ang) * hd * .8, d = `M${m.a.x} ${m.a.y}Q${q.x} ${q.y} ${bx} ${by}`;
      out.push(path(d, { stroke: '#000', sw: w + 4, cap: 'round', op: .35 }), path(d, { stroke: c, sw: w, cap: 'round', dash: m.dash ? [w * 2, w * 1.8] : null }));
      if (hd) out.push(path(`M${m.b.x} ${m.b.y}L${m.b.x - Math.cos(ang + .45) * hd} ${m.b.y - Math.sin(ang + .45) * hd}L${m.b.x - Math.cos(ang - .45) * hd} ${m.b.y - Math.sin(ang - .45) * hd}Z`, { fill: c })); }
    if (m.k === 'pen') { const d = m.pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(''); out.push(path(d, { stroke: '#000', sw: w + 4, cap: 'round', op: .35 }), path(d, { stroke: c, sw: w, cap: 'round' })); }
    if (m.k === 'ring') out.push(path(ell(m.x, m.y, m.rx, m.ry), { stroke: '#000', sw: w + 4, op: .35 }), path(ell(m.x, m.y, m.rx, m.ry), { stroke: c, sw: w }));
    if (m.k === 'spot') out.push(path(ell(m.x, m.y, m.rx, m.ry), { stroke: '#fff', sw: 3, op: .9 }));
    if (m.k === 'num') out.push(circ(m.x, m.y, 25, { fill: c, stroke: '#fff', sw: 3 }), txt(m.x, m.y + 12, m.s, { f: 'anton', z: 31, fill: onInk(c), a: 'm' }));
    if (m.k === 'text') { const z = m.z || 34, s = (m.s || 'Label').toUpperCase(), tw = measure(s, 'anton', z); out.push(rect(m.x - tw / 2 - 11, m.y - z * .8, tw + 22, z * 1.5, { fill: c }), txt(m.x, m.y + z * .37, s, { f: 'anton', z, fill: onInk(c), a: 'm' })); }
    if (m.k === 'angle') { const r = 46, a1 = Math.atan2(m.a.y - m.v.y, m.a.x - m.v.x), a2 = Math.atan2(m.b.y - m.v.y, m.b.x - m.v.x), P = a => `${m.v.x + Math.cos(a) * r} ${m.v.y + Math.sin(a) * r}`; let dl = a2 - a1; while (dl > Math.PI) dl -= 2 * Math.PI; while (dl < -Math.PI) dl += 2 * Math.PI;
      const d = `M${m.a.x} ${m.a.y}L${m.v.x} ${m.v.y}L${m.b.x} ${m.b.y}`, mid = a1 + dl / 2, tx = m.v.x + Math.cos(mid) * 92, ty = m.v.y + Math.sin(mid) * 92;
      out.push(path(d, { stroke: '#000', sw: w + 4, cap: 'round', op: .35 }), path(d, { stroke: c, sw: w * .8, cap: 'round' }), path(`M${P(a1)}A${r} ${r} 0 0 ${dl > 0 ? 1 : 0} ${P(a2)}`, { stroke: c, sw: 4 }), rect(tx - 36, ty - 21, 72, 42, { fill: '#111' }), txt(tx, ty + 11, angleOf(m.a, m.v, m.b) + '°', { f: 'anton', z: 30, fill: c === INKS.black ? '#fff' : c, a: 'm' })); }
    if (m.k === 'read') { out.push(rect(m.x, m.y, 226, 132, { fill: '#000', op: .86 }), rect(m.x, m.y, 7, 132, { fill: INKS.rust })); [['HEIGHT', m.h], ['TIME', m.t], ['BALANCE', m.b]].forEach(([l, v], i) => out.push(txt(m.x + 20, m.y + 32 + i * 40, l, { f: 'monob', z: 15, ls: 2, fill: '#d8ccb0' }), txt(m.x + 212, m.y + 37 + i * 40, String(v || 'low').toUpperCase(), { f: 'anton', z: 28, fill: v === 'high' ? '#7bd88f' : v === 'zero' ? INKS.rust : INKS.yellow, a: 'e' }))); }
  }
  return out;
}
/** A still as a page 1000 wide; `framed` adds the LAB caption bar. */
export function stillPage(item, framed = item.data.framed !== false) {
  const d = item.data, W = 1000, H = Math.round(1000 * d.H / d.W), pic = [img(d.img, 0, 0, W, H), ...drawMarks(d.marks || [], W, H)];
  if (!framed) return { w: W, h: H, nodes: pic };
  const cap = d.caption ? block(118, H + 22, 846, d.caption, { f: 'bold', z: 27, fill: C.white, lh: 1.3, max: 3 }) : { nodes: [], h: 0 }, lock = accentLock(d.lock || '').toUpperCase(), lz = lock ? fit(plain(lock), 846, 'anton', 38) : 0, bh = Math.max(104, 40 + cap.h + (lz ? lz * 1.25 : 0));
  return { w: W, h: H + bh, nodes: [...pic, rect(0, H, W, bh, { fill: C.black }), rect(0, H, W, 5, { fill: C.rust }), img('brand:ring.webp', 22, H + 16, 78, 78), ...cap.nodes, ...(lock ? block(118, H + 20 + cap.h + (d.caption ? 4 : lz * .3), 846, lock, { f: 'anton', z: lz, fill: C.cream, accent: '#ff5a3c', max: 1 }).nodes : []), ...(!lock && !d.caption ? [txt(118, H + 66, 'THE LAB', { f: 'anton', z: 40, fill: C.cream })] : [])] };
}
export function comparePage(a, b, la = 'Now', lb = 'Next') {
  const h = Math.min(760, Math.max(500 * a.data.H / a.data.W, 500 * b.data.H / b.data.W)), one = (it, x, label) => { const p = stillPage(it, false), s = Math.min(494 / p.w, h / p.h); return [rect(x, 0, 497, h + 56, { fill: '#111' }), { k: 'g', x: x + (497 - p.w * s) / 2, y: 56 + (h - p.h * s) / 2, sc: s, kids: p.nodes }, txt(x + 16, 41, label.toUpperCase(), { f: 'anton', z: 34, fill: C.white }), ...(it.data.caption ? [] : [])]; };
  return { w: 1000, h: h + 56, nodes: [rect(0, 0, 1000, h + 56, { fill: C.rust }), ...one(a, 0, la), ...one(b, 503, lb)] };
}
