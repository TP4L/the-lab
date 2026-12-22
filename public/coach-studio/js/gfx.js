// One display list, two painters: SVG for the screen, canvas for PNG and PDF.
import { imageFor } from './store.js';

export const C = { ink: '#1d1b16', rust: '#c4361f', cream: '#ece4d2', pink: '#e3c5b3', khaki: '#d9cdb0', stone: '#857c69',
  wash: '#e8d5c0', black: '#000000', white: '#ffffff', bone: '#f1e3c6' };
const FONT = { anton: ['Anton', 400], black: ['Archivo Black', 400], body: ['Inter', 400], bold: ['Inter', 600],
  serif: ['Crimson Text', 400, 'italic'], mono: ['LAB Mono', 400], monob: ['LAB Mono', 700] };
const css = (f, s) => { const [n, w, st] = FONT[f]; return `${st || 'normal'} ${w} ${s}px "${n}", "LAB Mono", sans-serif`; };
export const loadFonts = () => Promise.all(Object.keys(FONT).map(f => document.fonts.load(css(f, 20), 'LAB → 1').catch(() => {})));

// ---- nodes
export const rect = (x, y, w, h, o = {}) => ({ k: 'r', x, y, w, h, ...o });
export const path = (d, o = {}) => ({ k: 'p', d, ...o });
export const line = (x1, y1, x2, y2, o = {}) => path(`M${x1} ${y1}L${x2} ${y2}`, { stroke: C.ink, sw: 1, ...o });
export const circ = (x, y, r, o = {}) => ({ k: 'c', x, y, r, ...o });
export const txt = (x, y, s, o = {}) => ({ k: 't', x, y, s: String(s), f: 'body', z: 12, fill: C.ink, ...o });
export const img = (ref, x, y, w, h, o = {}) => ({ k: 'i', ref, x, y, w, h, ...o });
export const group = (x, y, kids, o = {}) => ({ k: 'g', x, y, kids, ...o });

// ---- text
const mc = document.createElement('canvas').getContext('2d');
export function measure(s, f, z, ls = 0) {
  mc.font = css(f, 100);
  return mc.measureText(s).width * z / 100 + ls * s.length;
}
const startX = n => n.a === 'm' ? n.x - (measure(n.s, n.f, n.z, n.ls) - (n.ls || 0)) / 2 : n.a === 'e' ? n.x - measure(n.s, n.f, n.z, n.ls) + (n.ls || 0) : n.x;
export function wrap(s, w, f, z, ls = 0) {
  const out = [];
  for (const para of String(s ?? '').split('\n')) {
    let cur = '';
    for (const word of para.split(/\s+/)) {
      const t = cur ? cur + ' ' + word : word;
      if (cur && measure(t, f, z, ls) > w) { out.push(cur); cur = word; } else cur = t;
    }
    out.push(cur);
  }
  return out;
}
/** Largest size at which one line fits. */
export const fit = (s, w, f, max, min = 6, ls = 0) => Math.max(min, Math.min(max, max * w / Math.max(1, measure(s, f, max, ls))));
export const plain = s => String(s ?? '').replace(/\*/g, '');
/** Block of wrapped text. *Stars* switch to the accent colour. Returns { nodes, h, lines }. */
export function block(x, y, w, s, o = {}) {
  const { f = 'body', z = 12, lh = 1.35, fill = C.ink, accent = C.rust, a = 's', ls = 0, max = 99, cap = f === 'anton' ? .86 : .8 } = o;
  const nodes = [];
  let hot = false, n = 0;
  const src = String(s ?? '');
  // wrap on the plain text, then walk the starred source alongside it
  const flags = []; for (const ch of src) { if (ch === '*') hot = !hot; else flags.push(hot); }
  const bare = src.replace(/\*/g, ''); let pos = 0;
  let lines = wrap(bare, w, f, z, ls);
  if (lines.length > max) { lines = lines.slice(0, max); let l = lines[max - 1].replace(/\W*$/, ''); while (l.length > 1 && measure(l + '…', f, z, ls) > w) l = l.slice(0, -1).trimEnd(); lines[max - 1] = l + '…'; }
  for (const ln of lines) {
    const width = measure(ln, f, z, ls);
    let cx = a === 'm' ? x + (w - width) / 2 : a === 'e' ? x + w - width : x;
    const by = y + z * cap + n * z * lh;
    let run = '', rh = null;
    const flush = () => { if (run) { nodes.push(txt(cx, by, run, { f, z, fill: rh ? accent : fill, ls })); cx += measure(run, f, z, ls); run = ''; } };
    for (const ch of ln) {
      while (/\s/.test(bare[pos]) && !/\s/.test(ch)) pos++;
      const hf = !!flags[pos];
      if (hf !== rh && ch !== ' ') { flush(); rh = hf; }
      run += ch; if (bare[pos] === ch || /\s/.test(ch)) pos++;
    }
    flush(); n++;
  }
  return { nodes, h: n * z * lh, lines: n };
}
/** Headline that shrinks until it fits in `max` lines. */
export function headline(x, y, w, s, o = {}) {
  let z = o.z || 40; const max = o.max || 1, f = o.f || 'anton';
  const longest = Math.max(...plain(s).split(/\s+/).map(t => measure(t, f, 100, 0))) / 100;
  z = Math.min(z, w / Math.max(.01, longest));
  while (z > 8 && wrap(plain(s), w, f, z).length > max) z *= .95;
  return { ...block(x, y, w, s, { lh: 1.12, ...o, f, z, max: 99 }), z };
}

// ---- images
const pics = new Map();
export async function loadImages(nodes) {
  const refs = new Set();
  (function walk(l) { for (const n of l) { if (n.k === 'i' && n.ref) refs.add(n.ref); if (n.kids) walk(n.kids); } })(nodes);
  await Promise.all([...refs].map(loadImage));
}
export function loadImage(ref) {
  if (!pics.has(ref)) pics.set(ref, (async () => {
    const url = await imageFor(ref);
    if (!url) return null;
    const el = new Image(); el.src = url;
    try { await el.decode(); } catch { return null; }
    const rec = { url, el, w: el.naturalWidth, h: el.naturalHeight };
    pics.set(ref, rec); return rec;
  })().then(r => { if (!r) pics.delete(ref); return r; }));
  return Promise.resolve(pics.get(ref));
}
export const forgetImages = () => pics.clear();
const picNow = ref => { const p = pics.get(ref); return p && p.url ? p : null; };
function place(n, p) {
  const s = (n.fit === 'contain' ? Math.min : Math.max)(n.w / p.w, n.h / p.h) * (n.zoom || 1);
  const w = p.w * s, h = p.h * s;
  return { x: n.x + (n.w - w) * (n.fx ?? .5), y: n.y + (n.h - h) * (n.fy ?? .5), w, h };
}

// ---- painter 1: SVG
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = n => Math.round(n * 100) / 100;
let clipId = 0;
const paint = n => ` fill="${esc(n.fill || 'none')}"` + (n.stroke ? ` stroke="${esc(n.stroke)}" stroke-width="${r2(n.sw ?? 1)}"` : '') +
  (n.dash ? ` stroke-dasharray="${n.dash.map(r2).join(' ')}"` : '') + (n.cap ? ` stroke-linecap="${n.cap}" stroke-linejoin="round"` : '') +
  (n.op != null ? ` opacity="${n.op}"` : '') + (n.rule ? ` fill-rule="${n.rule}"` : '');
export function svgOf(nodes) {
  return nodes.map(n => {
    if (n.k === 'r') return `<rect x="${r2(n.x)}" y="${r2(n.y)}" width="${r2(Math.max(0, n.w))}" height="${r2(Math.max(0, n.h))}"${n.rx ? ` rx="${n.rx}"` : ''}${paint(n)}/>`;
    if (n.k === 'p') return `<path d="${esc(n.d)}"${paint(n)}/>`;
    if (n.k === 'c') return `<circle cx="${r2(n.x)}" cy="${r2(n.y)}" r="${r2(n.r)}"${paint(n)}/>`;
    if (n.k === 't') { const [fam, w, st] = FONT[n.f];
      return `<text x="${r2(startX(n))}" y="${r2(n.y)}" xml:space="preserve" font-family="'${fam}','LAB Mono',sans-serif" font-weight="${w}"${st ? ` font-style="${st}"` : ''} font-size="${r2(n.z)}"${n.ls ? ` letter-spacing="${r2(n.ls)}"` : ''} fill="${esc(n.fill)}"${n.op != null ? ` opacity="${n.op}"` : ''}>${esc(n.s)}</text>`; }
    if (n.k === 'g') return `<g transform="translate(${r2(n.x)} ${r2(n.y)}) rotate(${n.rot || 0}) scale(${n.sc || 1})"${n.op != null ? ` opacity="${n.op}"` : ''}>${svgOf(n.kids)}</g>`;
    if (n.k === 'i') { const p = picNow(n.ref); if (!p) return `<rect x="${r2(n.x)}" y="${r2(n.y)}" width="${r2(n.w)}" height="${r2(n.h)}" fill="#857c69" opacity=".25"/>`;
      const b = place(n, p), id = 'cl' + ++clipId;
      return `<clipPath id="${id}"><rect x="${r2(n.x)}" y="${r2(n.y)}" width="${r2(n.w)}" height="${r2(n.h)}"/></clipPath><g clip-path="url(#${id})"><image href="${esc(p.url)}" x="${r2(b.x)}" y="${r2(b.y)}" width="${r2(b.w)}" height="${r2(b.h)}" preserveAspectRatio="none"${n.op != null ? ` opacity="${n.op}"` : ''}/></g>`; }
    return '';
  }).join('');
}
/** Paint a page ({ w, h, nodes }) into an <svg> element. Images fill in when they arrive. */
export function show(svg, page) {
  svg.setAttribute('viewBox', `0 0 ${r2(page.w)} ${r2(page.h)}`);
  svg.innerHTML = svgOf(page.nodes);
  const stamp = svg._stamp = {};
  loadImages(page.nodes).then(() => { if (svg._stamp === stamp) svg.innerHTML = svgOf(page.nodes); });
  return svg;
}
export function svgEl(page, label) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  if (label) { s.setAttribute('role', 'img'); s.setAttribute('aria-label', label); } else s.setAttribute('aria-hidden', 'true');
  return show(s, page);
}

// ---- painter 2: canvas
function draw(ctx, nodes) {
  for (const n of nodes) {
    ctx.save();
    if (n.op != null) ctx.globalAlpha *= n.op;
    const ink = p => { if (n.fill && n.fill !== 'none') { ctx.fillStyle = n.fill; ctx.fill(p, n.rule || 'nonzero'); }
      if (n.stroke) { ctx.strokeStyle = n.stroke; ctx.lineWidth = n.sw ?? 1; ctx.setLineDash(n.dash || []); if (n.cap) { ctx.lineCap = n.cap; ctx.lineJoin = 'round'; } ctx.stroke(p); } };
    if (n.k === 'r') { const p = new Path2D(); n.rx && p.roundRect ? p.roundRect(n.x, n.y, n.w, n.h, n.rx) : p.rect(n.x, n.y, Math.max(0, n.w), Math.max(0, n.h)); ink(p); }
    else if (n.k === 'p') ink(new Path2D(n.d));
    else if (n.k === 'c') { const p = new Path2D(); p.arc(n.x, n.y, n.r, 0, 7); ink(p); }
    else if (n.k === 't') { ctx.font = css(n.f, n.z); ctx.fillStyle = n.fill; let x = startX(n);
      if (!n.ls) ctx.fillText(n.s, x, n.y); else for (const ch of n.s) { ctx.fillText(ch, x, n.y); x += measure(ch, n.f, n.z) + n.ls; } }
    else if (n.k === 'g') { ctx.translate(n.x, n.y); ctx.rotate((n.rot || 0) * Math.PI / 180); ctx.scale(n.sc || 1, n.sc || 1); draw(ctx, n.kids); }
    else if (n.k === 'i') { const p = picNow(n.ref); if (p) { ctx.beginPath(); ctx.rect(n.x, n.y, n.w, n.h); ctx.clip(); const b = place(n, p); ctx.drawImage(p.el, b.x, b.y, b.w, b.h); } }
    ctx.restore();
  }
}
export async function rasterise(page, pxWide) {
  await loadFonts(); await loadImages(page.nodes);
  const c = document.createElement('canvas'), s = pxWide / page.w;
  c.width = Math.round(pxWide); c.height = Math.round(page.h * s);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.scale(s, s); draw(ctx, page.nodes);
  return c;
}
const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('This image is too large for the browser to export.')), type, q));
export const pngOf = async (page, pxWide) => toBlob(await rasterise(page, pxWide), 'image/png');

/** Print-ready PDF. pages: [{ w, h, nodes }]; `inches` gives each page's printed size. */
export async function pdfOf(pages, inches = [8.5, 11], dpi = 220, onpage) {
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const push = b => { b = typeof b === 'string' ? enc.encode(b) : b; parts.push(b); len += b.length; };
  const obj = (id, head, body) => { offs[id] = len; push(`${id} 0 obj\n${head}`); if (body) { push('\nstream\n'); push(body); push('\nendstream'); } push('\nendobj\n'); };
  const W = inches[0] * 72, H = inches[1] * 72, n = pages.length;
  push('%PDF-1.4\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, `<</Type/Pages/Count ${n}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  for (let i = 0; i < n; i++) {
    onpage?.(i + 1, n);
    const c = await rasterise(pages[i], inches[0] * dpi);
    const jpg = new Uint8Array(await (await toBlob(c, 'image/jpeg', .9)).arrayBuffer());
    const id = 3 + i * 3, cmd = enc.encode(`q ${W} 0 0 ${H} 0 0 cm /I Do Q`);
    obj(id, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</I ${id + 1} 0 R>>>>/Contents ${id + 2} 0 R>>`);
    obj(id + 1, `<</Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>`, jpg);
    obj(id + 2, `<</Length ${cmd.length}>>`, cmd);
    c.width = c.height = 0;
  }
  const at = len, total = 3 + n * 3;
  push(`xref\n0 ${total}\n0000000000 65535 f \n` + Array.from({ length: total - 1 }, (_, i) => String(offs[i + 1]).padStart(10, '0') + ' 00000 n \n').join(''));
  push(`trailer\n<</Size ${total}/Root 1 0 R>>\nstartxref\n${at}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
