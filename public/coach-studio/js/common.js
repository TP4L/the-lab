// Pieces shared by every tool: item lists, thumbnails, pickers, export.
import { h, put, btn, dialog, confirmBox, promptBox, choose, pickFile, toast, download, slug, icon, field, select, clone } from './ui.js';
import * as store from './store.js';
import { svgEl, pngOf, pdfOf } from './gfx.js';
import { court } from './court.js';
import { plays, playGroups, playById } from './content.js';
import { renderPage, cardFront, callSheet, sessionPage, pageFromPlay, FORMATS, THEMES } from './pages.js';
import { stillPage } from './marks.js';

export const TYPES = { board: ['Diagram', 'board'], still: ['Still', 'freeze'], sheet: ['Call sheet', 'calls'], deck: ['Card deck', 'cards'], guide: ['Design', 'studio'], session: ['Session', 'session'] };
export const go = (view, id) => { location.hash = id ? `${view}-${id}` : view; };
export const openItem = i => go(TYPES[i.type][1], i.id);

export function thumbPage(i) {
  const d = i.data;
  try {
    if (i.type === 'board') return court(d.diagram, 200);
    if (i.type === 'still') return stillPage(i, false);
    if (i.type === 'sheet') return callSheet(d)[0];
    if (i.type === 'deck') return d.cards[0] ? cardFront(d.cards[0]) : null;
    if (i.type === 'guide') return d.pages[0] ? renderPage(d.pages[0], d.format, d.theme, 1) : null;
    if (i.type === 'session') return sessionPage(d)[0];
  } catch (e) { console.error(e); }
  return null;
}
export const when = t => { const m = (Date.now() - t) / 6e4; return m < 1 ? 'just now' : m < 60 ? `${Math.round(m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
export function itemCard(i, redraw) {
  const pg = thumbPage(i);
  return h('article', { class: 'item' }, h('button', { type: 'button', class: 'thumb', 'aria-label': `Open ${i.name}`, onclick: () => openItem(i) }, pg ? svgEl(pg) : icon(TYPES[i.type][1], 40)),
    h('div', { class: 'item-meta' }, h('div', {}, h('b', {}, i.name), h('small', {}, `${TYPES[i.type][0]} · ${when(i.updated)}`)),
      btn('', async () => { const a = await choose(i.name, [['name', 'Rename'], ['copy', 'Duplicate'], ['del', 'Delete']]);
        if (a === 'name') { const n = await promptBox('Rename', 'Name', i.name); if (n) await store.save({ ...i, name: n }); }
        if (a === 'copy') await store.save({ ...clone(i), id: null, name: i.name + ' copy' });
        if (a === 'del' && await confirmBox('Delete this?', `"${i.name}" will be removed from your library.`)) await store.remove(i.id);
        redraw?.(); }, { ic: 'gear', title: `Options for ${i.name}`, kind: 'quiet' })));
}
export function itemGrid(type, redraw, empty) {
  const l = type ? store.list(type) : store.all();
  return l.length ? h('div', { class: 'items' }, l.map(i => itemCard(i, redraw))) : h('p', { class: 'empty' }, empty);
}
export const pageHead = (title, blurb, ...actions) => h('header', { class: 'page-head' }, h('div', {}, h('h1', {}, title), blurb && h('p', {}, blurb)), h('div', { class: 'row' }, actions));
export function editorHead(item, back, saveSoon, ...actions) {
  return h('header', { class: 'ed-head' }, btn('', () => go(back), { ic: 'back', title: 'Back to the list', kind: 'quiet' }),
    h('input', { class: 'name', id: 'item-name', 'aria-label': 'Name', value: item.name, oninput: e => { item.name = e.target.value || 'Untitled'; saveSoon(); } }), h('div', { class: 'row' }, actions));
}
export async function saveSafe(item) { try { await store.save(item); } catch (e) { toast('Could not save: ' + (e?.message || 'storage is full')); } }

/** Pick plays from the playbook. Resolves to an array of plays, or undefined when cancelled. */
export function pickPlays({ title = 'Add from the playbook', many = true, filter = () => true } = {}) {
  return dialog(title, close => {
    const on = new Set(), box = h('div', { class: 'picks' }), count = btn('Add', () => close([...on].map(playById)), { kind: 'hot', disabled: true });
    let q = '', g = '';
    const label = () => { count.lastChild.textContent = on.size ? `Add ${on.size}` : 'Add'; count.disabled = !on.size; };
    const draw = () => put(box, plays().filter(filter).filter(p => (!g || p.group === g) && (!q || (p.name + p.tag + p.code + p.group).toLowerCase().includes(q))).map(p =>
      h('button', { type: 'button', class: 'pick', 'aria-pressed': String(on.has(p.id)), onclick: e => { if (!many) return close([p]); on.has(p.id) ? on.delete(p.id) : on.add(p.id); e.currentTarget.setAttribute('aria-pressed', String(on.has(p.id))); label(); } },
        h('i', {}, p.code), h('span', {}, h('b', {}, p.name), h('small', {}, `${p.group} · ${p.tag}`)))));
    draw();
    return [h('div', { class: 'row' }, h('input', { type: 'search', id: 'pick-q', placeholder: 'Search', 'aria-label': 'Search plays', oninput: e => { q = e.target.value.toLowerCase(); draw(); } }),
      select('', [['', 'All groups'], ...playGroups().map(x => [x, x])], v => { g = v; draw(); }, { 'aria-label': 'Group' })), box,
      many && h('div', { class: 'row end' }, btn('Select all shown', () => { box.querySelectorAll('[aria-pressed=false]').forEach(b => b.click()); }), count)];
  }, { wide: true });
}
export async function shrinkImage(file, max = 1920) {
  const url = URL.createObjectURL(file), im = new Image(); im.src = url;
  try { await im.decode(); } catch { URL.revokeObjectURL(url); throw new Error('This browser cannot open that image. Try a JPEG or PNG.'); }
  const s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'), png = file.type === 'image/png';
  c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  const blob = await new Promise(r => c.toBlob(r, png ? 'image/png' : 'image/jpeg', .88)); return { blob, w: c.width, h: c.height };
}
/** Pick a picture: upload, court photo or frozen still. Resolves to { ref } or undefined. */
export function pickImage() {
  return dialog('Choose a picture', close => {
    const tile = (label, page, ref) => h('button', { type: 'button', class: 'imgpick', onclick: () => close({ ref }) }, page, h('span', {}, label));
    const pic = ref => svgEl({ w: 160, h: 120, nodes: [{ k: 'i', ref, x: 0, y: 0, w: 160, h: 120 }] });
    return [btn('Upload a picture', async () => { const f = await pickFile('image/*'); if (!f) return; try { const { blob } = await shrinkImage(f); close({ ref: await store.addImage(blob) }); } catch (e) { toast(e.message); } }, { ic: 'image', kind: 'hot' }),
      h('div', { class: 'imgpicks' }, store.list('still').map(s => tile(s.name, pic(s.data.img), s.data.img)), plays().filter(p => p.photo).map(p => tile(`Court ${p.code}`, pic(p.photo), p.photo)))];
  }, { wide: true });
}
export async function exportPages(name, pages, { inches = [8.5, 11], px = 1836, pdf = true, png = true } = {}) {
  if (!pages.length) return toast('Nothing to export yet.');
  let kind = pdf && png ? await choose('Export', [['pdf', pages.length > 1 ? `PDF · ${pages.length} pages` : 'PDF', 'Best for printing'], ['png', pages.length > 1 ? `PNG · ${pages.length} pictures` : 'PNG picture', 'Best for texting and posting']]) : pdf ? 'pdf' : 'png';
  if (!kind) return;
  try {
    if (kind === 'pdf') { toast('Making the PDF…'); await download(await pdfOf(pages, inches, 220, (i, n) => n > 3 && toast(`Page ${i} of ${n}…`)), slug(name) + '.pdf'); }
    else for (let i = 0; i < pages.length; i++) { await download(await pngOf(pages[i], px), slug(name) + (pages.length > 1 ? `-${i + 1}` : '') + '.png'); if (i < pages.length - 1) await new Promise(r => setTimeout(r, 350)); }
    toast('Export ready.');
  } catch (e) { console.error(e); toast('Export failed: ' + e.message); }
}

// ---- send a play into another tool
export const cardFromPlay = p => ({ front: p.name, tag: `${p.group} · ${p.tag}`.slice(0, 34), sub: p.group === 'Drills' ? p.caption : p.path && !p.from ? 'Path ' + p.path : p.caption && p.caption.length < 70 ? p.caption : '', play: p.id, lock: p.lock, back: (p.group === 'Drills' ? p.cues : p.steps.map(s => `${(s.h || 'Step').slice(0, 34)}${s.tag ? ' · ' + s.tag : ''}`.slice(0, 34) + ' | ' + s.t)).join('\n') });
export const rowFromPlay = p => ({ code: '', name: p.name, note: p.path || p.tag, play: p.id });
export const blockFromPlay = (p, mins = 8) => ({ name: p.name, mins, note: p.photo || p.hits ? p.steps.map(s => [s.h, s.tag].filter(Boolean).join(' ')).join(' → ') : p.caption, play: p.id, cue: p.lock });
export async function sendPlay(p) {
  const kind = await choose('Use this play', [['session', 'Add to a session', 'Timed practice plan'], ['sheet', 'Add to a call sheet', 'Coded calls and wristband'], ['deck', 'Make a cue card', 'Print or flip on your phone'], ['guide', 'Make a printed page', 'Design studio'], ['board', 'Edit the diagram', 'Opens a copy on the board']]);
  if (!kind) return;
  if (kind === 'board') { if (!p.diagram) return toast('This play has no court diagram.'); const b = await store.save({ type: 'board', name: p.name, data: { diagram: clone(p.diagram), note: p.caption, lock: p.lock } }); return go('board', b.id); }
  const have = store.list(kind), pickd = have.length ? await choose('Where to?', [['new', 'Start a new one'], ...have.map(i => [i.id, i.name, when(i.updated)])]) : 'new';
  if (!pickd) return;
  const it = pickd === 'new' ? { type: kind, name: { session: 'New session', sheet: 'New call sheet', deck: 'New deck', guide: p.name }[kind], data: { session: { title: 'Session', blocks: [] }, sheet: { title: 'Call sheet', sections: [], log: [] }, deck: { cards: [] }, guide: { format: 'letter', theme: 'cream', pages: [] } }[kind] } : clone(store.get(pickd));
  if (kind === 'session') it.data.blocks.push(blockFromPlay(p));
  if (kind === 'deck') it.data.cards.push(cardFromPlay(p));
  if (kind === 'guide') it.data.pages.push(pageFromPlay(p));
  if (kind === 'sheet') { let s = it.data.sections.at(-1); if (!s) it.data.sections.push(s = { title: p.group, color: '#c4361f', rows: [] }); s.rows.push(rowFromPlay(p)); numberCodes(it.data, true); }
  await saveSafe(it); toast(`Added to ${it.name}`); go(TYPES[kind][1], it.id);
}
export function numberCodes(d, onlyBlank) {
  const used = new Set(onlyBlank ? d.sections.flatMap(s => s.rows.map(r => r.code)).filter(Boolean) : []);
  d.sections.forEach((s, i) => { let n = s.rows.length > 9 ? (i + 1) * 100 : (i + 1) * 10; for (const r of s.rows) { if (onlyBlank && r.code) continue; do n++; while (used.has(String(n))); r.code = String(n); used.add(r.code); } });
}
export function shuffleCodes(d) {
  const rows = d.sections.flatMap(s => s.rows), lo = rows.length > 80 ? 100 : 10, pool = Array.from({ length: lo * 9 }, (_, i) => lo + i);
  for (const r of rows) r.code = String(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
}
export function svgPoint(svg, e, vbw) { const r = svg.getBoundingClientRect(); const s = vbw / r.width; return { x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * s }; }
export const themeField = (d, cb) => field('Look', select(d.theme || 'cream', Object.entries(THEMES).map(([k, v]) => [k, v.name]), v => { d.theme = v; cb(); }));
export const formatField = (d, cb) => field('Size', select(d.format || 'letter', Object.entries(FORMATS).map(([k, v]) => [k, v.name]), v => { d.format = v; cb(); }));
