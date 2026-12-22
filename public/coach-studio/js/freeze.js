// Freeze-frame coaching: open a clip, stop it on the moment, mark it up, send it.
import { h, put, btn, field, text, area, select, check, seg, debounce, clone, toast, dialog, pickFile, choose } from './ui.js';
import * as store from './store.js';
import { show, circ, img, rect, group, C, svgEl } from './gfx.js';
import { drawMarks, stillPage, comparePage, INKS } from './marks.js';
import { pageHead, itemGrid, editorHead, go, saveSafe, shrinkImage, exportPages, pickPlays, svgPoint } from './common.js';
import { cellName } from './court.js';
import { plays } from './content.js';

let clip = null; // the open video stays loaded while you mark up its stills
const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
async function newStill(blob, w, hh, name, extra = {}) { const ref = await store.addImage(blob); return store.save({ type: 'still', name, data: { img: ref, W: w, H: hh, marks: [], caption: '', lock: '', framed: true, ...extra } }); }

export function freezeList(root) {
  const draw = () => put(root, pageHead('Freeze', 'Stop the clip on the moment that matters, draw on it, send it. Clips never leave your device.',
    btn('Open a clip', async () => { const f = await pickFile('video/*'); if (f) openClip(f); }, { ic: 'play', kind: 'hot' }),
    btn('Mark up a photo', async () => { const f = await pickFile('image/*'); if (!f) return; try { const s = await shrinkImage(f); const i = await newStill(s.blob, s.w, s.h, f.name.replace(/\.\w+$/, '') || 'Photo'); go('freeze', i.id); } catch (e) { toast(e.message); } }, { ic: 'image' }),
    plays().some(p => p.photo) && btn('Use a court photo', async () => { const p = (await pickPlays({ many: false, title: 'Choose a court photo', filter: q => q.photo }))?.[0]; if (!p) return; const b = await fetch(await store.imageFor(p.photo)).then(r => r.blob()), s = await shrinkImage(new File([b], 'c.jpg', { type: 'image/jpeg' })); const i = await newStill(s.blob, s.w, s.h, p.name, { caption: p.caption, lock: p.lock }); go('freeze', i.id); }, { ic: 'board' })),
    clip && h('button', { type: 'button', class: 'resume', onclick: () => go('freeze', 'clip') }, h('b', {}, 'Back to your clip'), h('span', {}, clip.name)),
    store.list('still').length > 1 && h('div', { class: 'row' }, btn('Compare two', compare), btn('Print a set', printSet)),
    itemGrid('still', draw, 'No stills yet. Open a clip from your phone, step to the frame you want and press Freeze.'));
  draw();
}
function openClip(file) { if (clip) URL.revokeObjectURL(clip.url); clip = { url: URL.createObjectURL(file), name: file.name.replace(/\.\w+$/, ''), t: 0, ids: [] }; location.hash === '#freeze-clip' ? dispatchEvent(new HashChangeEvent('hashchange')) : go('freeze', 'clip'); }

export function clipView(root) {
  if (!clip) { go('freeze'); return; }
  const v = h('video', { src: clip.url, playsinline: '', preload: 'auto', 'aria-label': 'Your clip' }); v.muted = true; v.playsInline = true;
  const time = h('output', { class: 'time' }, '0:00.00'), bar = h('input', { type: 'range', min: 0, max: 1, step: .001, value: 0, 'aria-label': 'Position in the clip', class: 'scrub' }), strip = h('div', { class: 'strip' });
  const playB = btn('Play', () => v.paused ? v.play().catch(() => toast('Press play once more.')) : v.pause(), { ic: 'play' });
  const sync = () => { time.textContent = `${stamp(v.currentTime)} / ${stamp(v.duration || 0)}`; if (v.duration) bar.value = v.currentTime / v.duration; clip.t = v.currentTime; };
  const jump = s => { v.pause(); v.currentTime = Math.max(0, Math.min((v.duration || 0) - .001, v.currentTime + s)); };
  v.addEventListener('loadedmetadata', () => { v.currentTime = clip.t || .001; sync(); }); v.addEventListener('timeupdate', sync); v.addEventListener('seeked', sync);
  for (const e of ['play', 'pause']) v.addEventListener(e, () => { put(playB, v.paused ? 'Play' : 'Pause'); });
  v.addEventListener('error', () => { if (v.isConnected) put(root, pageHead('Freeze', 'This browser cannot play that clip. iPhone clips open in Safari; or re-save the clip as MP4 (H.264).', btn('Open another clip', () => go('freeze'), { kind: 'hot' }))); });
  bar.addEventListener('input', () => { v.pause(); v.currentTime = bar.value * (v.duration || 0); });
  const freeze = async () => { v.pause(); if (!v.videoWidth || v.seeking) return toast('Wait for the frame to load, then press Freeze.'); const s = Math.min(1, 1920 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); if (!b) return toast('That frame could not be captured.'); try { const i = await newStill(b, c.width, c.height, `${clip.name} ${stamp(v.currentTime)}`, { time: v.currentTime }); clip.ids.push(i.id); drawStrip(); toast('Frozen. Tap it below to draw on it.'); } catch (e) { toast('Could not save the still: ' + e.message); } };
  const drawStrip = () => put(strip, clip.ids.map(store.get).filter(Boolean).map(i => h('button', { type: 'button', onclick: () => go('freeze', i.id), 'aria-label': `Mark up the still at ${stamp(i.data.time)}` }, svgEl(stillPage(i, false)), h('span', {}, stamp(i.data.time)))));
  put(root, h('header', { class: 'ed-head' }, btn('', () => go('freeze'), { ic: 'back', title: 'Back to stills', kind: 'quiet' }), h('h1', { class: 'name' }, clip.name)),
    h('div', { class: 'clip' }, v, bar, h('div', { class: 'row center' }, time, seg('1', [['0.25', '¼×'], ['0.5', '½×'], ['1', '1×']], s => { v.playbackRate = +s; }, 'Speed')),
      h('div', { class: 'row center steps' }, btn('1 s', () => jump(-1), { ic: 'back', title: 'Back one second' }), btn('Frame', () => jump(-1 / 30), { ic: 'back', title: 'Back one frame' }), playB, btn('Frame', () => jump(1 / 30), { ic: 'next', title: 'Forward one frame' }), btn('1 s', () => jump(1), { ic: 'next', title: 'Forward one second' })),
      h('div', { class: 'row center' }, btn('Freeze this frame', freeze, { ic: 'freeze', kind: 'hot big' })), strip));
  const keys = e => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target !== bar) return; const m = { ' ': () => playB.click(), ArrowLeft: () => jump(-1 / 30), ArrowRight: () => jump(1 / 30), f: freeze }[e.key]; if (m && !(e.key === ' ' && e.target.tagName === 'BUTTON')) { e.preventDefault(); m(); } };
  addEventListener('keydown', keys); drawStrip();
  return () => { v.pause(); removeEventListener('keydown', keys); v.removeAttribute('src'); v.load(); };
}

const TOOLS = [['select', 'Move'], ['arrow', 'Arrow'], ['line', 'Line'], ['pen', 'Pen'], ['ring', 'Circle'], ['spot', 'Spotlight'], ['angle', 'Angle'], ['num', 'Number'], ['text', 'Label'], ['read', 'H·T·B read'], ['grid', '15-cell grid']];
const NAMES = Object.fromEntries(TOOLS);
export function stillEdit(root, item) {
  item = clone(item); const d = item.data, W = 1000, H = Math.round(1000 * d.H / d.W); d.marks ||= [];
  let tool = 'arrow', ink = 'rust', wide = 7, sel = -1, drag = null, raf = 0; const undo = [], redo = [], soon = debounce(() => saveSafe(item), 500);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'stage'); svg.setAttribute('tabindex', '0'); svg.setAttribute('role', 'application'); svg.setAttribute('aria-label', 'Still. Drag to draw. Delete removes the selected mark.');
  const tools = h('div', { class: 'tools', role: 'toolbar', 'aria-label': 'Drawing tools' }), side = h('div', { class: 'inspect' }), hist = h('div', { class: 'row' }), inks = h('div', { class: 'row inks' });
  const mark = () => { undo.push(JSON.stringify(d.marks)); if (undo.length > 80) undo.shift(); redo.length = 0; };
  const travel = (a, b) => { if (!a.length) return; b.push(JSON.stringify(d.marks)); d.marks = JSON.parse(a.pop()); sel = -1; changed(); inspect(); };
  const changed = () => { soon(); draw(); };
  const handles = m => m.k === 'grid' ? m.p.map((p, i) => ['p' + i, p]) : m.k === 'angle' ? [['a', m.a], ['v', m.v], ['b', m.b]] : m.a ? [['a', m.a], ['b', m.b], ['q', m.q || { x: (m.a.x + m.b.x) / 2, y: (m.a.y + m.b.y) / 2 }]] : m.rx ? [['r', { x: m.x + m.rx * .7071, y: m.y + m.ry * .7071 }]] : [];
  function draw() { const m = d.marks[sel], ex = []; if (m) { for (const [, p] of handles(m)) ex.push(circ(p.x, p.y, 15, { fill: '#fff', stroke: '#0b6bcb', sw: 5 })); if (!handles(m).length) { const b = bounds(m); ex.push(rect(b.x, b.y, b.w, b.h, { stroke: '#38a3ff', sw: 4, dash: [12, 9] })); } }
    show(svg, { w: W, h: H, nodes: [img(d.img, 0, 0, W, H), ...drawMarks(d.marks, W, H), ...ex] }); hist.children[0].disabled = !undo.length; hist.children[1].disabled = !redo.length; }
  const bounds = m => m.k === 'read' ? { x: m.x - 6, y: m.y - 6, w: 238, h: 144 } : m.k === 'pen' ? (() => { const xs = m.pts.map(p => p.x), ys = m.pts.map(p => p.y), x = Math.min(...xs) - 12, y = Math.min(...ys) - 12; return { x, y, w: Math.max(...xs) - x + 12, h: Math.max(...ys) - y + 12 }; })() : m.k === 'text' ? { x: m.x - (m.s || '').length * (m.z || 34) * .24 - 16, y: m.y - (m.z || 34), w: (m.s || '').length * (m.z || 34) * .48 + 32, h: (m.z || 34) * 1.9 } : { x: m.x - 34, y: m.y - 34, w: 68, h: 68 };
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y), seg2 = (p, a, b) => { const l = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l)); return dist(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }); };
  const poly = (p, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i].y > p.y) !== (q[j].y > p.y) && p.x < (q[j].x - q[i].x) * (p.y - q[i].y) / (q[j].y - q[i].y) + q[i].x) c = !c; return c; };
  const on = (p, m) => { if (m.k === 'grid') return poly(p, m.p); if (m.k === 'angle') return Math.min(seg2(p, m.a, m.v), seg2(p, m.v, m.b)) < 26; if (m.a) { const q = m.q || { x: (m.a.x + m.b.x) / 2, y: (m.a.y + m.b.y) / 2 }, c = { x: (m.a.x + 2 * q.x + m.b.x) / 4, y: (m.a.y + 2 * q.y + m.b.y) / 4 }; return Math.min(seg2(p, m.a, c), seg2(p, c, m.b)) < 28; } if (m.rx) { const v = Math.hypot((p.x - m.x) / m.rx, (p.y - m.y) / m.ry); return m.k === 'spot' ? v < 1.1 : Math.abs(v - 1) < .35 || v < .4; } if (m.k === 'pen') return m.pts.some(q => dist(p, q) < 26); const b = bounds(m); return p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h; };
  const at = e => { const p = svgPoint(svg, e, W); return { x: Math.round(Math.max(0, Math.min(W, p.x))), y: Math.round(Math.max(0, Math.min(H, p.y))) }; };
  svg.addEventListener('pointerdown', e => { const p = at(e); e.preventDefault(); svg.focus({ preventScroll: true }); try { svg.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    const cur = d.marks[sel], hd = cur && handles(cur).find(([, q]) => dist(p, q) < 34);
    if (hd) { mark(); drag = { part: hd[0] }; return; }
    if (tool === 'select') { sel = -1; for (let i = d.marks.length - 1; i >= 0; i--) if (on(p, d.marks[i])) { if (sel < 0 || d.marks[sel].k === 'grid') sel = i; if (d.marks[sel].k !== 'grid') break; } if (sel >= 0) { mark(); drag = { p, was: clone(d.marks[sel]) }; } draw(); return inspect(); }
    mark(); const base = { c: ink, w: wide }; let m;
    if (tool === 'arrow' || tool === 'line') m = { k: tool, a: p, b: { ...p }, ...base }; if (tool === 'pen') m = { k: 'pen', pts: [p], ...base };
    if (tool === 'ring' || tool === 'spot') m = { k: tool, ...p, rx: 4, ry: 4, ...base }; if (tool === 'angle') m = { k: 'angle', v: p, a: { ...p }, b: { ...p }, ...base };
    if (tool === 'num') m = { k: 'num', ...p, s: String(d.marks.filter(q => q.k === 'num').length + 1), ...base }; if (tool === 'text') m = { k: 'text', ...p, s: 'Label', ...base };
    if (tool === 'read') m = { k: 'read', x: Math.min(p.x, W - 230), y: Math.min(p.y, H - 136), h: 'high', t: 'low', b: 'high' };
    d.marks.push(m); sel = d.marks.length - 1; drag = ['num', 'text', 'read'].includes(tool) ? { p, was: clone(m), stay: true } : { fresh: true, p }; if (tool === 'text' || tool === 'read') pick('select'); changed(); inspect(); if (m.k === 'text') setTimeout(() => side.querySelector('input')?.select(), 60); });
  svg.addEventListener('pointermove', e => { if (!drag) return; const p = at(e), m = d.marks[sel]; if (!m) return; drag.moved = true;
    if (drag.fresh) { if (m.k === 'pen') { if (dist(p, m.pts.at(-1)) > 5) m.pts.push(p); } else if (m.rx) { m.rx = Math.max(4, Math.abs(p.x - m.x)); m.ry = Math.max(4, Math.abs(p.y - m.y)); } else if (m.k === 'angle') { m.a = p; const dx = p.x - m.v.x, dy = p.y - m.v.y; m.b = { x: Math.round(m.v.x - dy), y: Math.round(m.v.y + dx) }; } else m.b = p; }
    else if (drag.part) { if (drag.part[0] === 'p') m.p[+drag.part[1]] = p; else if (drag.part === 'r') { m.rx = Math.max(8, Math.abs(p.x - m.x) / .7071); m.ry = Math.max(8, Math.abs(p.y - m.y) / .7071); } else m[drag.part] = p; }
    else { const dx = p.x - drag.p.x, dy = p.y - drag.p.y, sh = q => ({ x: q.x + dx, y: q.y + dy }), w = drag.was; if (m.p) m.p = w.p.map(sh); else if (m.pts) m.pts = w.pts.map(sh); else for (const k of ['a', 'b', 'q', 'v']) if (w[k] && typeof w[k] === 'object') m[k] = sh(w[k]); if (w.x != null) Object.assign(m, sh(w)); }
    cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); });
  const up = () => { if (!drag) return; const m = d.marks[sel]; if (drag.fresh && ((m.a && dist(m.a, m.b) < 14) || (m.rx && m.rx < 12) || (m.pts && m.pts.length < 3))) { d.marks.splice(sel, 1); sel = -1; undo.pop(); toast('Press and drag to draw.'); } else if (!drag.moved && !drag.fresh && !drag.stay) undo.pop();
    if (drag.fresh && m.k === 'pen') sel = -1; drag = null; cancelAnimationFrame(raf); changed(); inspect(); };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  const kill = () => { if (sel < 0) return; mark(); d.marks.splice(sel, 1); sel = -1; changed(); inspect(); };
  svg.addEventListener('keydown', e => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); kill(); } if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? travel(redo, undo) : travel(undo, redo); } });
  function inspect() { const m = d.marks[sel], lv = [['zero', 'Zero'], ['low', 'Low'], ['high', 'High']], set = (k, v) => { mark(); m[k] = v; changed(); };
    put(side, m ? [h('h2', {}, NAMES[m.k]), (m.k === 'text' || m.k === 'num') && field(m.k === 'num' ? 'Number' : 'Text', text(m.s, v => { m.s = v; changed(); }, { id: 'm-text', maxlength: 40 })), m.k === 'text' && field('Size', h('input', { type: 'range', id: 'm-size', min: 18, max: 90, value: m.z || 34, oninput: e => { m.z = +e.target.value; changed(); } })),
      m.k === 'arrow' && check('Dashed', m.dash, v => set('dash', v)), m.k === 'read' && [['h', 'Height'], ['t', 'Time'], ['b', 'Balance']].map(([k, l]) => field(l, seg(m[k], lv, v => set(k, v), l))),
      m.k === 'grid' && h('div', { class: 'cells', role: 'group', 'aria-label': 'Cells to light up' }, Array.from({ length: 15 }, (_, i) => i + 1).map(n => h('button', { type: 'button', title: cellName(n), 'aria-pressed': String(m.on?.[n] != null), onclick: () => { mark(); m.on ||= {}; if (m.on[n] != null) delete m.on[n]; else m.on[n] = String(n); changed(); inspect(); } }, n))),
      m.k === 'grid' && btn('Light up a play', async () => { const p = (await pickPlays({ many: false, title: 'Light up a play', filter: q => q.hits }))?.[0]; if (p) { mark(); m.on = clone(p.hits); for (const k in m.on) m.on[k] ||= k; d.caption ||= p.caption; d.lock ||= p.lock; changed(); inspect(); } }, { ic: 'book' }), btn('Delete', kill, { ic: 'trash' })]
      : [h('h2', {}, 'Caption'), field('What they should see', area(d.caption, v => { d.caption = v; changed(); }, { id: 's-cap', rows: 3 })), field('Lock in', text(d.lock, v => { d.lock = v; changed(); }, { id: 's-lock' })), check('Add the LAB caption bar when I export', d.framed !== false, v => { d.framed = v; soon(); }),
        d.marks.length > 0 && btn('Clear all marks', () => { mark(); d.marks = []; sel = -1; changed(); }, { ic: 'trash' })]); }
  const addGrid = () => { sel = d.marks.findIndex(q => q.k === 'grid'); if (sel < 0) { mark(); d.marks.push({ k: 'grid', on: {}, p: [[300, .5], [700, .5], [830, .72], [170, .72]].map(([x, y]) => ({ x, y: Math.round(H * y) })) }); sel = d.marks.length - 1; toast('Drag the four dots onto the corners of their kitchen.'); } pick('select'); changed(); inspect(); };
  const pick = t => { tool = t; put(tools, TOOLS.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === t), onclick: () => { if (k === 'grid') return addGrid(); sel = -1; pick(k); draw(); inspect(); } }, l))); };
  const drawInks = () => put(inks, Object.entries(INKS).map(([k, c]) => h('button', { type: 'button', class: 'ink', title: k, 'aria-label': `${k} ink`, 'aria-pressed': String(k === ink), style: { background: c }, onclick: () => { ink = k; if (d.marks[sel]) { mark(); d.marks[sel].c = k; changed(); } drawInks(); } })), seg(String(wide), [['4', 'Thin'], ['7', 'Medium'], ['12', 'Thick']], v => { wide = +v; if (d.marks[sel]) { mark(); d.marks[sel].w = wide; changed(); } }, 'Line weight'));
  put(hist, btn('', () => travel(undo, redo), { ic: 'undo', title: 'Undo', kind: 'quiet' }), btn('', () => travel(redo, undo), { ic: 'redo', title: 'Redo', kind: 'quiet' }));
  const use = async () => { soon.flush(); const k = await choose('Use this still', [['card', 'Turn it into a printed page', 'Design studio'], ['deck', 'Show it full screen', 'For the player in front of you']]); if (k === 'card') { const flat = await flatten(item); const g = await store.save({ type: 'guide', name: item.name, data: { format: 'letter', theme: 'cream', pages: [{ kind: 'drill', label: 'Freeze', title: item.name.replace(/ \d+:\d\d\.\d\d$/, ''), image: flat, caption: d.lock, note: d.caption, steps: d.marks.filter(m => m.k === 'num').map(m => `Point ${m.s} | `).join('\n'), stepsTitle: 'Look at', lock: d.lock || 'See it · fix it' }] } }); go('studio', g.id); } if (k === 'deck') present(item); };
  put(root, editorHead(item, clip?.ids.includes(item.id) ? 'freeze-clip' : 'freeze', soon, hist, btn('Use it', use, { ic: 'next' }), btn('Export', () => exportPages(item.name, [stillPage(item)], { px: 1600, inches: [10, 10 * stillPage(item).h / 1000] }), { ic: 'save', kind: 'hot' })),
    h('div', { class: 'editor' }, h('div', { class: 'stage-col' }, tools, inks, h('div', { class: 'stage-wrap still' }, svg)), side));
  pick(tool); drawInks(); draw(); inspect();
  return () => soon.flush();
}
async function flatten(item) { const { pngOf } = await import('./gfx.js'); const b = await pngOf(stillPage(item, false), Math.min(1600, item.data.W)); const s = await shrinkImage(new File([b], 'a.jpg', { type: 'image/jpeg' }), 1600); return store.addImage(s.blob); }
function present(item) { dialog(item.name, () => h('div', { class: 'present' }, svgEl(stillPage(item, true), item.data.caption || item.name)), { wide: true }); }
const stillPicker = (n, title) => dialog(title, close => { const on = [], go2 = btn('Continue', () => close(on.map(store.get)), { kind: 'hot', disabled: true }); return [h('div', { class: 'imgpicks' }, store.list('still').map(s => h('button', { type: 'button', class: 'imgpick', 'aria-pressed': 'false', onclick: e => { const j = on.indexOf(s.id); if (j >= 0) on.splice(j, 1); else if (n === 2 && on.length === 2) return toast('Two at a time.'); else on.push(s.id); e.currentTarget.setAttribute('aria-pressed', String(on.includes(s.id))); go2.disabled = n === 2 ? on.length !== 2 : !on.length; } }, svgEl({ w: 160, h: 120, nodes: [img(s.data.img, 0, 0, 160, 120)] }), h('span', {}, s.name)))), h('div', { class: 'row end' }, go2)]; }, { wide: true });
async function compare() { const p = await stillPicker(2, 'Pick the before, then the after'); if (!p) return; let la = 'Now', lb = 'Next'; dialog('Side by side', () => { const box = h('div', { class: 'present' }), draw = () => put(box, svgEl(comparePage(p[0], p[1], la, lb), 'Two stills side by side')); draw(); return [box, h('div', { class: 'row' }, field('Left label', text(la, v => { la = v; draw(); }, { id: 'c-l' })), field('Right label', text(lb, v => { lb = v; draw(); }, { id: 'c-r' }))), h('div', { class: 'row end' }, btn('Swap', () => { p.reverse(); draw(); }), btn('Export', () => { const g = comparePage(p[0], p[1], la, lb); exportPages('compare', [g], { px: 2000, inches: [10, g.h / 100] }); }, { ic: 'save', kind: 'hot' }))]; }, { wide: true }); }
async function printSet() { const l = await stillPicker(0, 'Pick the stills to print'); if (!l) return; const pages = []; for (let i = 0; i < l.length; i += 2) { const n = [rect(0, 0, 612, 792, { fill: C.white })]; l.slice(i, i + 2).forEach((s, j) => { const p = stillPage(s, true), k = Math.min(548 / p.w, 360 / p.h); n.push(group((612 - p.w * k) / 2, 24 + j * 380, p.nodes, { sc: k })); }); pages.push({ w: 612, h: 792, nodes: n }); } exportPages('freeze-set', pages, { png: false }); }
