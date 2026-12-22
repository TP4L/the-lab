// Print layouts. Every function returns { w, h, nodes } in points (612 wide = US Letter).
import { C, rect, line, circ, txt, img, group, block, headline, fit, measure, path, plain } from './gfx.js';
import { court, miniGrid, VIEWS } from './court.js';
import { accent, accentLock, playById } from './content.js';
import { get, setting, packByline } from './store.js';

export const FORMATS = { letter: { name: 'Letter page', w: 612, h: 792, inches: [8.5, 11], px: 1836 }, wide: { name: 'Letter, sideways', w: 792, h: 612, inches: [11, 8.5], px: 2376 },
  square: { name: 'Square post', w: 612, h: 612, inches: [8, 8], px: 1080 }, portrait: { name: 'Portrait post 4:5', w: 612, h: 765, inches: [8, 10], px: 1080 }, story: { name: 'Story 9:16', w: 612, h: 1088, inches: [6, 10.667], px: 1080 } };
export const THEMES = {
  cream: { name: 'Cream', bg: C.cream, ink: C.ink, soft: '#6b6353', panel: C.wash, bar: C.ink, barText: C.white, dots: true },
  black: { name: 'Black', bg: C.black, ink: C.bone, soft: '#a79f8b', panel: '#241c17', bar: C.rust, barText: C.white, barAccent: C.black, dark: true },
  white: { name: 'Ink saver', bg: C.white, ink: C.ink, soft: '#5d574b', panel: '#f1ece2', bar: C.ink, barText: C.white },
};
const M = 40;
export const byline = () => setting('byline', packByline());
function ground(W, H, t) {
  const out = [rect(0, 0, W, H, { fill: t.bg })];
  if (t.dots) { let d = ''; for (let y = 14; y < H; y += 14) for (let x = 14; x < W; x += 14) d += `M${x - .45} ${y}h.9v.9h-.9z`; out.push(path(d, { fill: C.ink, op: .13 })); }
  return out;
}
const mono = (x, y, s, z, fill, o = {}) => txt(x, y, String(s).toUpperCase(), { f: 'mono', z, fill, ls: z * .22, ...o });
export function badge(x, y, r) { return [circ(x, y, r, { fill: C.black }), img('brand:ring.webp', x - r, y - r, r * 2, r * 2)]; }

function header(W, t, right, pg) {
  return [...(t.dark ? [img('brand:ring.webp', M, 34, 36, 36)] : badge(M + 18, 52, 17)), txt(M + 46, 47, 'THE LAB', { f: 'monob', z: 11, ls: 3, fill: t.ink }), mono(M + 46, 62, byline(), 7.6, t.soft),
    mono(W - M, 45, right || '', 7.8, t.soft, { a: 'e' }), pg ? txt(W - M, 57, `PG ${String(pg).padStart(2, '0')}`, { f: 'monob', z: 8, ls: 1.6, fill: C.rust, a: 'e' }) : txt(0, 0, ''), line(M, 80, W - M, 80, { stroke: t.ink, sw: 1.6 })];
}
export function lockbar(W, y, t, lock, label = 'LOCK IN') {
  const s = accentLock(lock), z = fit(plain(s).toUpperCase(), W - 2 * M - 130, 'anton', 21, 9);
  return [rect(M, y, W - 2 * M, 46, { fill: t.bar }), mono(M + 14, y + 26.5, label, 7.8, t.dark ? C.bone : '#9a917d'),
    ...block(M + 100, y + 23 - z * .5, W - 2 * M - 114, s.toUpperCase(), { f: 'anton', z, fill: t.barText, accent: t.barAccent || '#e0523a', a: 'e', max: 1, cap: 1 }).nodes];
}
const footer = (W, H, t, l, r) => [mono(M, H - 17, l || '', 7, t.soft), mono(W - M, H - 17, r || '', 7, t.soft, { a: 'e' })];
const heading = (x, y, w, s, t) => [txt(x, y + 8, String(s).toUpperCase(), { f: 'monob', z: 8.4, ls: 2.2, fill: C.rust }), line(x, y + 14, x + w, y + 14, { stroke: C.rust, sw: 1.1 })];
function title(W, t, p) {
  const nw = p.num ? measure(p.num, 'anton', 50) + 9 : 0, out = [];
  const hd = headline(M + nw, 97, W - 2 * M - nw, accent(p.title || 'Untitled').toUpperCase(), { z: 37, max: 2, fill: t.ink });
  if (p.num) out.push(txt(M, 97 + 44, p.num, { f: 'anton', z: 50, fill: C.rust }));
  let y = 97 + Math.max(p.num ? 50 : 0, hd.h) + 3; out.push(...hd.nodes);
  if (p.sub) { const b = block(M, y, W - 2 * M, p.sub, { f: 'serif', z: 14.5, fill: t.soft, max: 2 }); out.push(...b.nodes); y += b.h; }
  return { nodes: out, y: y + 10 };
}
export const parseSteps = s => String(s || '').split('\n').filter(l => l.trim()).map(l => { const p = l.split('|').map(q => q.trim()); return p.length > 2 ? { h: p[0], tag: p[1], t: p.slice(2).join(' | ') } : p.length > 1 ? { h: p[0], t: p[1] } : { h: '', t: p[0] }; });
export const parseSections = s => { const out = []; for (const l of String(s || '').split('\n')) { if (/^\s*#/.test(l)) out.push({ h: l.replace(/^\s*#+\s*/, ''), lines: [] }); else if (l.trim()) { if (!out.length) out.push({ h: '', lines: [] }); out.at(-1).lines.push(l.trim()); } } return out; };
function steps(x, y, w, list, t, k = 1) {
  const out = []; let cy = y;
  list.forEach((s, i) => {
    out.push(txt(x, cy + 24 * k, i + 1, { f: 'anton', z: 25 * k, fill: C.rust }));
    const ix = x + 32 * k, iw = w - 32 * k; let yy = cy;
    if (s.h) { const b = block(ix, yy + 1, iw, s.h.toUpperCase(), { f: 'black', z: 12 * k, fill: t.ink, lh: 1.2 }); out.push(...b.nodes); yy += b.h + 3 * k; }
    if (s.tag) { const tw = measure(s.tag.toUpperCase(), 'monob', 8.6 * k, .3) + 11 * k; out.push(rect(ix, yy, tw, 14 * k, { fill: C.rust }), txt(ix + 5.5 * k, yy + 10 * k, s.tag.toUpperCase(), { f: 'monob', z: 8.6 * k, ls: .3, fill: C.white }));
      if (s.sub) out.push(...block(ix + tw + 5 * k, yy + 2.6 * k, iw - tw - 5 * k, s.sub, { f: 'mono', z: 8.6 * k, fill: t.ink, max: 1 }).nodes); yy += 18 * k; }
    if (s.t) { const b = block(ix, yy, iw, s.t, { z: 10 * k, fill: t.soft, lh: 1.4 }); out.push(...b.nodes); yy += b.h; }
    cy = Math.max(yy, cy + 28 * k) + 9 * k;
  });
  return { nodes: out, y: cy };
}
/** Shrink a stack until it fits in `room`. */
function shrink(room, make) { let k = 1.25, r = make(k); while (r.y > room && k > .55) { k *= .94; r = make(k); } return r; }
const gridFor = (play, w) => play?.hits ? miniGrid(w, { hits: play.hits, from: play.from || {}, side: play.side, both: !!play.from }) : null;
export function diagramOf(p) { if (p.board) { const b = get(p.board); if (b) return b.data.diagram; } if (p.still) return null; return playById(p.play)?.diagram || null; }
const move = (g, x, y) => group(x, y, g.nodes);

// ---- page kinds
const KINDS = {
  cover(p, W, H, t) {
    const out = [rect(0, 0, W, H, { fill: C.black })], r = Math.min(W * .55, H * .44), top = H * .07, dark = THEMES.black;
    if (p.image) out.push(img(p.image, 0, 0, W, H, { fx: p.fx, fy: p.fy, op: .5 }));
    out.push(img('brand:ring.webp', (W - r) / 2, top, r, r));
    const room = H - top - r, y0 = top + r + room * .1;
    out.push(mono(M + 5, y0, p.kicker || 'The Lab · Pickleball', 8.6, C.rust));
    const hd = headline(M + 5, y0 + 10, W - 2 * M, accent(p.title || 'Untitled').toUpperCase(), { z: Math.min(64, room * .2), max: 3, fill: C.cream, lh: 1.05 });
    out.push(...hd.nodes, ...block(M + 5, y0 + 16 + hd.h, W - 2 * M, p.sub || '', { f: 'serif', z: 17, fill: dark.soft, max: 2 }).nodes);
    out.push(mono(M + 5, H - 34, 'The Lab · Transcending Performance', 7.6, dark.soft), mono(W - M - 5, H - 34, p.foot || 'Drill guide', 7.6, dark.soft, { a: 'e' }));
    return out;
  },
  back(p, W, H, t) {
    const s = Math.min(W * 1.02, (H - 90) * .98); const out = [...ground(W, H, THEMES.cream.bg === t.bg || t.dark ? THEMES.cream : t), img('brand:snake.webp', (W - s) / 2, (H - 70 - s) / 2 + 12, s, s, { fit: 'contain' })];
    return [...out, ...lockbar(W, H - 72, THEMES.cream, p.lock || 'Cell first · shot second', 'THE LAB')];
  },
  drill(p, W, H, t, pg) {
    const out = [...ground(W, H, t), ...header(W, t, p.label, pg)], hd = title(W, t, p), play = playById(p.play), end = H - 92; out.push(...hd.nodes);
    const d = p.image ? null : diagramOf(p), list = parseSteps(p.steps); let y = hd.y; const g = p.grid === false ? null : gridFor(play, p.image ? 204 : 140), wide = W - 2 * M;
    const tall = d && VIEWS[d.view].h > VIEWS[d.view].w * 1.2, side = tall || (W > H && (p.image || d));
    const colW = side ? Math.min(wide * .46, (end - y) * (d ? VIEWS[d.view].w / VIEWS[d.view].h : 1.2)) : wide;
    let sx = M, sw = wide, sy = y;
    if (p.image) { const w = side ? colW : g ? 306 : wide, hh = Math.min(w * .75, (end - y) * (side ? .8 : .42)); out.push(img(p.image, M, y, w, hh, { fx: p.fx, fy: p.fy }), rect(M, y, w, hh, { stroke: t.ink, sw: 1 }), rect(M - .5, y + hh, w + 1, 17, { fill: C.ink }), ...block(M + 6, y + hh + 5, w - 12, (p.caption || '').toUpperCase(), { f: 'monob', z: 7.6, fill: C.white, accent: C.white, max: 1 }).nodes);
      if (g && !side) { out.push(move(g, M + w + 16, y)); if (play.path) out.push(...block(M + w + 16, y + g.h + 10, wide - w - 16, 'Path ' + play.path, { f: 'mono', z: 9.2, fill: C.rust }).nodes); }
      sy = y + hh + 30; }
    else if (d) { const dw = side ? colW : Math.min(wide, (end - y) * .5 * VIEWS[d.view].w / VIEWS[d.view].h), c = court(d, dw); out.push(move(c, M + (side ? 0 : (wide - dw) / 2), y)); sy = y + c.h + 10; }
    else if (g) { out.push(move(g, M, y)); sy = y + g.h + 14; }
    if (side) { sx = M + colW + 22; sw = W - M - sx; sy = y; }
    if (p.note) { const b = block(sx, sy, sw, p.note, { z: 11, fill: t.ink, lh: 1.42 }); out.push(...b.nodes); sy += b.h + 10; }
    if (list.length) { out.push(...heading(sx, sy, sw, p.stepsTitle || 'The pattern', t)); sy += 22; const r = shrink(end, k => steps(sx, sy, sw, list, t, k)); out.push(...r.nodes); }
    return [...out, ...lockbar(W, H - 78, t, p.lock), ...footer(W, H, t, p.footL, p.footR || 'Cell first · shot second')];
  },
  text(p, W, H, t, pg) {
    const out = [...ground(W, H, t), ...header(W, t, p.label, pg)], hd = title(W, t, p); out.push(...hd.nodes);
    const secs = parseSections(p.body), list = parseSteps(p.steps), end = H - 92, cols = secs.length + (list.length ? 1 : 0) > 2 ? 2 : 1, gap = 26, cw = (W - 2 * M - gap * (cols - 1)) / cols;
    const r = shrink(end, k => { const n = [], ys = Array(cols).fill(hd.y); let c = 0;
      const place = (h, make) => { c = cols > 1 && ys[1] < ys[0] ? 1 : 0; const x = M + c * (cw + gap); let y = ys[c]; if (h) { n.push(...heading(x, y, cw, h, t)); y += 21; } ys[c] = make(x, y) + 9 * k; };
      if (list.length) place(p.stepsTitle || 'The build', (x, y) => { const s = steps(x, y, cw, list, t, k); n.push(...s.nodes); return s.y; });
      for (const s of secs) place(s.h, (x, y) => { for (const l of s.lines) { const many = s.lines.length > 1; if (many) n.push(rect(x, y + 4 * k, 4.5 * k, 4.5 * k, { fill: C.rust })); const b = block(x + (many ? 12 * k : 0), y, cw - (many ? 12 * k : 0), l, { z: 10.4 * k, fill: t.ink, lh: 1.42 }); n.push(...b.nodes); y += b.h + 4 * k; } return y; });
      return { nodes: n, y: Math.max(...ys) }; });
    return [...out, ...r.nodes, ...lockbar(W, H - 78, t, p.lock), ...footer(W, H, t, p.footL, p.footR)];
  },
  table(p, W, H, t, pg) {
    const out = [...ground(W, H, t), ...header(W, t, p.label, pg)], hd = title(W, t, p), w = W - 2 * M; out.push(...hd.nodes);
    const rows = String(p.rows || '').split('\n').filter(l => l.trim()).map(l => l.split('|').map(c => c.trim())), n = Math.max(1, ...rows.map(r => r.length)), room = H - 92 - hd.y;
    const rh = Math.min(24, room / Math.max(1, rows.length)), z = Math.min(9.4, rh * .5), need = Array.from({ length: n }, (_, c) => Math.max(...rows.map(r => measure(r[c] || '', 'mono', z))) + 14), sum = need.reduce((a, b) => a + b, 0);
    const cw = need.map(v => v * w / sum); let y = hd.y;
    rows.forEach((r, i) => { let x = M; r.concat(Array(n - r.length).fill('')).forEach((c, j) => { out.push(rect(x, y, cw[j], rh, { stroke: t.soft, sw: .7, ...(i ? {} : { fill: t.panel }) }), ...block(x + 6, y + (rh - z) / 2, cw[j] - 9, c, { f: i ? 'mono' : 'monob', z, fill: t.ink, max: 1 }).nodes); x += cw[j]; }); y += rh; });
    return [...out, ...lockbar(W, H - 78, t, p.lock), ...footer(W, H, t, p.footL, p.footR)];
  },
  poster(p, W, H, t) {
    const out = p.image ? [rect(0, 0, W, H, { fill: C.black }), img(p.image, 0, 0, W, H, { fx: p.fx, fy: p.fy, op: t.dark ? .5 : .62 })] : ground(W, H, t), ink = p.image ? C.white : t.ink, soft = p.image ? C.bone : t.soft;
    const d = p.image ? null : diagramOf(p), play = playById(p.play), barH = 56;
    if (p.image) out.push(img('brand:ring.webp', M - 6, 22, 58, 58)); else out.push(...(t.dark ? [img('brand:ring.webp', M - 6, 22, 58, 58)] : badge(M + 22, 51, 25)));
    out.push(mono(W - M, 55, p.kicker || 'The Lab · Pickleball', 9.4, p.image ? C.bone : C.rust, { a: 'e' }));
    const hd = headline(M, 0, W - 2 * M, accent(p.title || 'Untitled').toUpperCase(), { z: 88, max: d ? 2 : 4, fill: ink, accent: p.image ? '#ff5a3c' : C.rust, lh: 1.06 }), sb = block(M, 0, W - 2 * M, p.sub || '', { f: 'serif', z: 22, fill: soft, max: 3, lh: 1.25 });
    const stack = hd.h + sb.h + 10;
    if (d) { const room = H - 100 - stack - barH - 44, v = VIEWS[d.view], dw = Math.min(W - 2 * M, room * v.w / v.h); out.push(group(0, 96, hd.nodes), group(0, 102 + hd.h, sb.nodes)); if (dw > 60) { const c = court(d, dw); out.push(move(c, (W - dw) / 2, 100 + stack + 6)); } }
    else { const y = H - barH - 40 - stack; out.push(group(0, y, hd.nodes), group(0, y + hd.h + 6, sb.nodes)); const g = p.grid === false ? null : gridFor(play, Math.min(240, (y - 130) * 1.6)); if (g && y > 220) out.push(move(g, M, 108)); }
    return [...out, ...lockbar(W, H - barH - 22, p.image ? THEMES.cream : t, p.lock, 'LOCK IN')];
  },
};
export const KIND_NAMES = { cover: 'Cover', drill: 'Drill page', text: 'Text page', table: 'Table', poster: 'Poster / post', back: 'Back cover' };
export const FIELDS = { cover: ['kicker', 'title', 'sub', 'foot', 'image'], drill: ['label', 'num', 'title', 'sub', 'play', 'board', 'image', 'caption', 'note', 'stepsTitle', 'steps', 'lock', 'footL', 'footR'],
  text: ['label', 'num', 'title', 'sub', 'stepsTitle', 'steps', 'body', 'lock', 'footL', 'footR'], table: ['label', 'num', 'title', 'sub', 'rows', 'lock', 'footL', 'footR'], poster: ['kicker', 'title', 'sub', 'play', 'board', 'image', 'lock'], back: ['lock'] };
export function renderPage(p, format = 'letter', theme = 'cream', pg) {
  const f = FORMATS[format] || FORMATS.letter, t = THEMES[p.theme || theme] || THEMES.cream;
  return { w: f.w, h: f.h, nodes: (KINDS[p.kind] || KINDS.text)(p, f.w, f.h, t, pg) };
}
const stepLines = l => l.map(s => [s.h, ...(s.tag ? [s.tag] : []), s.t].map(v => String(v || '').replace(/\n/g, ' ')).join(' | ')).join('\n');
export function pageFromPlay(p) {
  if (p.sections?.length && !p.photo && p.group === 'Drills') return { kind: 'text', label: 'Drill ' + p.code, num: p.code, title: p.name, sub: p.caption, steps: stepLines(p.steps), stepsTitle: 'The build', body: p.sections.map(s => `# ${s.h}\n${s.lines.join('\n')}`).join('\n'), lock: p.lock, footL: 'Drill ' + p.code, footR: p.mantra };
  return { kind: 'drill', label: p.group + (p.isNew ? ' · NEW' : ''), num: p.group === 'My diagrams' ? '' : p.code, title: p.name, sub: p.tag, play: p.id, image: p.photo || null, caption: p.caption, note: p.photo ? '' : p.caption, stepsTitle: p.group === 'Patterns' ? 'The pattern' : 'Run it', steps: stepLines(p.steps), lock: p.lock, footL: `${p.group} · ${p.tag}`, footR: 'Cell first · shot second' };
}

// ---- cue cards
export const CARD = { w: 250, h: 350 };
export function cardFront(c, w = CARD.w, h = CARD.h) {
  const W = 250, H = 250 * h / w, p = playById(c.play), out = [rect(0, 0, W, H, { fill: C.cream }), rect(0, 0, W, 30, { fill: C.ink })];
  out.push(...badge(19, 15, 10.5), mono(35, 18.5, (c.tag || 'The Lab') + (p?.isNew ? ' · NEW' : ''), 7.4, C.bone)); const code = p?.code || c.code; if (code) out.push(txt(W - 13, 20, code, { f: 'anton', z: 14, fill: '#e0523a', a: 'e' }));
  const d = c.quiz ? null : c.diagram !== false && p?.diagram && !p.hits ? p.diagram : null, g = c.quiz ? miniGrid(214, { hits: { [c.quiz]: '?' }, nums: false }) : gridFor(p, p?.from ? 150 : 200);
  const hd = headline(18, 0, W - 36, accent(c.front || '').toUpperCase(), { z: g || d ? 33 : 52, max: g || d ? 2 : 4, lh: 1.08 }), sub = block(18, 0, W - 36, c.sub || '', { f: 'serif', z: 14, fill: '#6b6353', max: 3, lh: 1.2 });
  let y = 44; if (!g && !d) y = Math.max(44, (H - 40 - hd.h - sub.h) / 2);
  out.push(group(0, y, hd.nodes), group(0, y + hd.h + 3, sub.nodes)); y += hd.h + sub.h + 12;
  const room = H - y - 12; if (g) { const s = Math.min(1, room / g.h); out.push(group((W - g.w * s) / 2, y + Math.max(0, (room - g.h * s) / 2), g.nodes, { sc: s })); }
  else if (d) { const v = VIEWS[d.view], dw = Math.min(W - 36, room * v.w / v.h); if (room > 40) out.push(move(court(d, dw), (W - dw) / 2, y)); }
  out.push(rect(.5, .5, W - 1, H - 1, { stroke: C.ink, sw: 1 }));
  return { w: W, h: H, nodes: out };
}
export function cardBack(c, w = CARD.w, h = CARD.h) {
  const W = 250, H = 250 * h / w, out = [rect(0, 0, W, H, { fill: C.black }), rect(0, 0, W, 30, { fill: C.rust }), txt(16, 20, plain(c.front).toUpperCase(), { f: 'anton', z: fit(plain(c.front).toUpperCase(), W - 32, 'anton', 14, 7), fill: C.white })];
  const lines = String(c.back || '').split('\n').filter(l => l.trim()), foot = c.lock ? 40 : 14;
  const r = shrink(H - foot - 8, k => { const n = []; let y = 46; for (const l of lines) { const m = l.match(/^([^:|]{1,34})\|\s*(.*)$/); if (m) { n.push(txt(16, y + 9 * k, m[1].trim().toUpperCase(), { f: 'monob', z: 9.4 * k, ls: .8, fill: '#ff6a4d' })); y += 14 * k; } const b = block(16, y, W - 32, m ? m[2] : l, { z: 13 * k, fill: C.bone, lh: 1.35 }); n.push(...b.nodes); y += b.h + 8 * k; } return { nodes: n, y }; });
  out.push(...r.nodes); if (c.lock) out.push(line(16, H - 36, W - 16, H - 36, { stroke: C.rust }), ...block(16, H - 27, W - 32, accentLock(c.lock).toUpperCase(), { f: 'anton', z: fit(plain(c.lock).toUpperCase(), W - 32, 'anton', 15, 7), fill: C.cream, accent: '#ff6a4d', a: 'm', max: 1 }).nodes);
  return { w: W, h: H, nodes: out };
}
export const CARD_SIZES = { '4': { name: '4 per page · big', c: 2, r: 2, w: 270, h: 378 }, '9': { name: '9 per page · playing-card size', c: 3, r: 3, w: 180, h: 252 } };
export function cardPages(cards, size = '4', backs = true) {
  const S = CARD_SIZES[size], per = S.c * S.r, out = [], mx = (612 - S.c * S.w) / 2, my = (792 - S.r * S.h) / 2;
  const cut = () => { const l = []; for (let c = 0; c <= S.c; c++) for (const [a, b] of [[my - 14, my - 4], [792 - my + 4, 792 - my + 14]]) l.push(line(mx + c * S.w, a, mx + c * S.w, b, { sw: .5 })); for (let r = 0; r <= S.r; r++) for (const [a, b] of [[mx - 14, mx - 4], [612 - mx + 4, 612 - mx + 14]]) l.push(line(a, my + r * S.h, b, my + r * S.h, { sw: .5 })); return l; };
  for (let i = 0; i < cards.length; i += per) { const set = cards.slice(i, i + per);
    const sheet = back => ({ w: 612, h: 792, nodes: [rect(0, 0, 612, 792, { fill: C.white }), ...set.map((c, j) => { const col = j % S.c, x = mx + (back ? S.c - 1 - col : col) * S.w, y = my + Math.floor(j / S.c) * S.h, f = back ? cardBack(c, S.w, S.h) : cardFront(c, S.w, S.h); return group(x, y, f.nodes, { sc: S.w / 250 }); }), ...cut()] });
    out.push(sheet(false)); if (backs) out.push(sheet(true)); }
  return out;
}

// ---- play-calling sheets
export const SECTION_COLORS = [C.rust, C.ink, '#2f5d8a', '#3d7048', '#8a5a1c', '#6a3d78'];
export function callSheet(sheet) {
  const W = 792, H = 612, m = 24, top = 62, foot = 34, cols = +(sheet.cols || 3), gap = 10, cw = (W - 2 * m - gap * (cols - 1)) / cols, pages = [];
  const rows = []; for (const s of sheet.sections) { rows.push({ head: s }); s.rows.forEach((r, i) => rows.push({ r, s, i })); }
  const rh = sheet.grids === false ? 22 : 40, hh = 21;
  let nodes, c, y; const begin = () => { nodes = [rect(0, 0, W, H, { fill: C.white }), rect(0, 0, W, 48, { fill: C.black }), img('brand:ring.webp', m, 4, 40, 40), txt(m + 50, 34, plain(sheet.title || 'Call sheet').toUpperCase(), { f: 'anton', z: fit(plain(sheet.title || 'Call sheet').toUpperCase(), 440, 'anton', 27), fill: C.cream }), mono(W - m, 22, byline(), 7, '#a79f8b', { a: 'e' }), mono(W - m, 36, sheet.sub || '', 7, '#e0523a', { a: 'e' }),
      ...block(m, H - 25, W - 2 * m, accentLock(sheet.lock || 'Cell first · shot second').toUpperCase(), { f: 'anton', z: 14, a: 'm', max: 1 }).nodes]; c = 0; y = top; pages.push({ w: W, h: H, nodes }); };
  begin();
  const need = q => { if (y + q > H - foot) { c++; y = top; if (c >= cols) begin(); return true; } return false; };
  const head = (s, more) => { const x = m + c * (cw + gap); nodes.push(rect(x, y, cw, hh - 3, { fill: s.color || C.rust }), ...block(x + 7, y + 3.4, cw - 14, plain(s.title).toUpperCase() + (more ? ' (CONT.)' : ''), { f: 'monob', z: 9.6, fill: C.white, max: 1 }).nodes); y += hh; };
  for (const q of rows) {
    if (q.head) { const all = hh + rh * q.head.rows.length; need(c < cols - 1 && all <= H - foot - top ? all : hh + rh); head(q.head); continue; }
    if (need(rh)) head(q.s, true);
    const x = m + c * (cw + gap), p = playById(q.r.play), g = sheet.grids === false || !p?.hits || p.from ? null : miniGrid(50, { hits: p.hits, nums: false }), dg = !g && sheet.grids !== false && (p?.from ? miniGrid(29, { hits: p.hits, from: p.from, nums: false, both: true }) : null);
    if (q.i % 2 === 0) nodes.push(rect(x, y, cw, rh, { fill: '#f3ede1' }));
    const bw = 28; nodes.push(rect(x + 3, y + (rh - 17) / 2, bw, 17, { fill: q.s.color || C.rust }), txt(x + 3 + bw / 2, y + rh / 2 + 5, q.r.code, { f: 'anton', z: fit(q.r.code, bw - 5, 'anton', 13), fill: C.white, a: 'm' }));
    const tx = x + bw + 9, tw = cw - bw - 13 - (g ? 56 : dg ? 34 : 0), small = rh < 30;
    nodes.push(...block(tx, y + (small ? 6 : q.r.note ? 5 : 10), tw, q.r.name, { f: 'bold', z: 9.4, max: small || q.r.note ? 1 : 2, lh: 1.2 }).nodes); if (!small && q.r.note) nodes.push(...block(tx, y + 18, tw, q.r.note, { f: 'mono', z: 7, fill: '#6b6353', max: 2, lh: 1.25 }).nodes);
    if (g) nodes.push(group(x + cw - 54, y + (rh - g.h) / 2, g.nodes)); else if (dg) nodes.push(group(x + cw - 33, y + (rh - Math.min(dg.h, rh - 2)) / 2, dg.nodes, { sc: Math.min(1, (rh - 2) / dg.h) }));
    y += rh;
  }
  return pages;
}
/** Wristband inserts, 4.75 x 2.5 inches, three to a Letter page with crop lines. */
// one line if it fits at a readable size, otherwise two smaller lines, never a cut-off name
function bandName(s, x, y, w, rh) {
  const one = fit(s, w, 'bold', 7.4, 1); if (one >= 6.6) return [txt(x, y + rh / 2 + one * .36, s, { f: 'bold', z: one })];
  const b = block(x, y + rh / 2 - 6.4, w, s, { f: 'bold', z: 6.1, lh: 1.12, max: 2 }); return b.h > 8 ? b.nodes : [group(0, 3.4, b.nodes)];
}
export function wristbands(sheet) {
  const bw = 342, bh = 180, cols = 3, perCol = 10, rows = sheet.sections.flatMap(s => s.rows.map(r => ({ ...r, color: s.color || C.rust }))), per = cols * perCol, cards = [];
  for (let i = 0; i < Math.max(1, rows.length); i += per) { const set = rows.slice(i, i + per), n = [rect(0, 0, bw, bh, { fill: C.white }), rect(0, 0, bw, 15, { fill: C.black }), txt(7, 11, plain(sheet.title).toUpperCase(), { f: 'anton', z: fit(plain(sheet.title).toUpperCase(), 230, 'anton', 10), fill: C.white }), txt(bw - 7, 10.6, `BAND ${cards.length + 1}`, { f: 'monob', z: 7, fill: '#e0523a', a: 'e' })];
    const cw = bw / cols, rh = (bh - 17) / perCol;
    set.forEach((r, j) => { const x = Math.floor(j / perCol) * cw, y = 16 + (j % perCol) * rh; if (j % 2) n.push(rect(x, y, cw, rh, { fill: '#efe8da' })); n.push(rect(x + 2, y + 2, 20, rh - 4, { fill: r.color }), txt(x + 12, y + rh / 2 + 3.7, r.code, { f: 'anton', z: fit(r.code, 17, 'anton', 10), fill: C.white, a: 'm' }), ...bandName(r.name, x + 25, y, cw - 28, rh)); });
    for (let c = 1; c < cols; c++) n.push(line(c * cw, 15, c * cw, bh, { sw: .6 })); n.push(rect(0, 0, bw, bh, { stroke: C.ink, sw: .8 })); cards.push({ w: bw, h: bh, nodes: n }); }
  const pages = []; for (let i = 0; i < cards.length; i += 3) pages.push({ w: 612, h: 792, nodes: [rect(0, 0, 612, 792, { fill: C.white }), mono(306, 40, 'Print at 100% · cut on the border · 4.75 × 2.5 in', 8, C.stone, { a: 'm' }), ...cards.slice(i, i + 3).map((c, j) => group(135, 70 + j * 220, c.nodes))] });
  return { cards, pages };
}

// ---- session sheet
export function sessionPage(s) {
  const t = THEMES.cream, W = 612, H = 792, total = s.blocks.reduce((a, b) => a + (+b.mins || 0), 0), hd = title(W, t, { title: s.title || 'Session', sub: [s.who, s.date, total + ' min'].filter(Boolean).join(' · ') });
  const pages = []; let out, y; const begin = () => { out = [...ground(W, H, t), ...header(W, t, 'Session', pages.length + 1), ...lockbar(W, H - 78, t, s.lock || 'Name the day · play it'), ...footer(W, H, t, 'Session plan', 'Every ball has a job')]; y = 96; pages.push({ w: W, h: H, nodes: out }); };
  begin(); out.push(...hd.nodes); y = hd.y; if (s.goal) { const b = block(M, y, W - 2 * M, 'Goal: ' + s.goal, { f: 'bold', z: 11 }); out.push(...b.nodes); y += b.h + 8; }
  let clock = 0; s.blocks.forEach(b => { const p = playById(b.play), g = p?.hits ? miniGrid(84, { hits: p.hits, from: p.from || {}, both: false, nums: false }) : null, tw = W - 2 * M - 62 - (g ? 96 : 0), nm = block(0, 0, tw, b.name.toUpperCase(), { f: 'black', z: 12, lh: 1.2, max: 2 }), nt = block(0, 0, tw, b.note || '', { z: 9.6, fill: t.soft, lh: 1.4, max: 6 }), rh = Math.max(46, g ? g.h + 10 : 0, nm.h + nt.h + 14);
    if (y + rh > H - 90) begin(); out.push(line(M, y, W - M, y, { stroke: t.soft, sw: .7 }), txt(M, y + 29, b.mins, { f: 'anton', z: 27, fill: C.rust }), mono(M, y + 41, `from ${clock}`, 6.4, t.soft), group(M + 62, y + 7, nm.nodes), group(M + 62, y + 9 + nm.h, nt.nodes)); if (g) out.push(group(W - M - 84, y + 5, g.nodes)); y += rh; clock += +b.mins || 0; });
  return pages;
}
