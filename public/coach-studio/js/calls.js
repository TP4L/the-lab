// Play-calling sheets: build, print, wear, and call live.
import { h, put, btn, field, text, select, check, seg, debounce, clone, toast, dialog, confirmBox, move } from './ui.js';
import { svgEl } from './gfx.js';
import { court, miniGrid } from './court.js';
import { callSheet, wristbands, SECTION_COLORS } from './pages.js';
import { pageHead, itemGrid, editorHead, go, saveSafe, exportPages, pickPlays, rowFromPlay, numberCodes, shuffleCodes } from './common.js';
import { plays, playById } from './content.js';

export function sheetList(root) {
  const make = async (name, data) => { const i = { type: 'sheet', name, data: { title: name, cols: 3, log: [], sections: [], ...data } }; numberCodes(i.data); await saveSafe(i); go('calls', i.id); };
  const sec = (title, f, n) => ({ title, color: SECTION_COLORS[n % SECTION_COLORS.length], rows: plays().filter(p => f(p) && !p.isNew).map(rowFromPlay) });
  const draw = () => put(root, pageHead('Call sheets', 'Give every play a number. Print the sheet, wear the wristband, or call it from your phone and count what works.',
    btn('Match-day sheet', () => make('Match day', { sections: [sec('Right side', p => p.group === 'Patterns' && p.side === 'R', 0), sec('Left side', p => p.group === 'Patterns' && p.side === 'L', 1), sec('Pitch & catch', p => p.group === 'Pitch & catch' && p.hits, 2), sec('Force & carpet', p => p.group === 'Force & carpet', 3), sec('Locks', p => p.group === 'Dual Options', 4), sec('Decision calls', p => p.group === 'The calls', 5)].filter(s => s.rows.length) }), { ic: 'plus', kind: 'hot' }),
    btn('Kitchen routes', () => make('Kitchen routes', { cols: 2, sections: [sec('Small box', p => p.group === 'Small Box', 0), sec('Cross-court', p => p.group === 'Cross-Court', 1)].filter(s => s.rows.length) }), { ic: 'plus' }),
    btn('Blank', () => make('New call sheet', { sections: [{ title: 'Section one', color: SECTION_COLORS[0], rows: [] }] }), { ic: 'plus' })),
    itemGrid('sheet', draw, 'No call sheets yet. The match-day sheet fills itself from your playbook, then you cut it down.'));
  draw();
}
const tally = (d, k) => { const l = d.log.filter(x => x.k === k); return [l.filter(x => x.ok).length, l.length]; };
export function sheetEdit(root, item) {
  item = clone(item); const d = item.data; d.log ||= []; d.sections.forEach(s => s.rows.forEach(r => { r.id ||= Math.random().toString(36).slice(2, 9); }));
  let mode = d.sections.some(s => s.rows.length) ? 'sheet' : 'edit'; const soon = debounce(() => saveSafe(item), 400), body = h('div', { class: 'sheet-body' });
  const save = again => { soon(); if (again) draw(); };
  const ids = () => d.sections.forEach(s => s.rows.forEach(r => { r.id ||= Math.random().toString(36).slice(2, 9); }));
  function edit() {
    const dup = new Map(); d.sections.forEach(s => s.rows.forEach(r => dup.set(r.code, (dup.get(r.code) || 0) + 1)));
    put(body, h('div', { class: 'cols2' }, field('Sheet title', text(d.title, v => { d.title = v; save(); }, { id: 'c-title' })), field('Small line under your name', text(d.sub, v => { d.sub = v; save(); }, { id: 'c-sub', placeholder: 'Opponent, court, date' })), field('Lock in', text(d.lock, v => { d.lock = v; save(); }, { id: 'c-lock', placeholder: 'Cell first · shot second' })), field('Columns', select(d.cols || 3, [2, 3, 4], v => { d.cols = +v; save(); }))),
      h('div', { class: 'row' }, check('Print the cell grids', d.grids !== false, v => { d.grids = v; save(); }), btn('Number in order', () => { numberCodes(d); save(true); }), btn('Scramble the numbers', () => { shuffleCodes(d); save(true); toast('New numbers. Print fresh wristbands.'); }, { ic: 'shuffle' })),
      d.sections.map((s, si) => h('section', { class: 'sec', style: { borderColor: s.color } }, h('div', { class: 'sec-head' }, h('input', { type: 'text', 'aria-label': 'Section name', value: s.title, oninput: e => { s.title = e.target.value; save(); } }),
        h('div', { class: 'row' }, SECTION_COLORS.map((c, i) => h('button', { type: 'button', class: 'ink', 'aria-label': `Color ${i + 1}`, 'aria-pressed': String(s.color === c), style: { background: c }, onclick: () => { s.color = c; save(true); } })), btn('', () => { if (move(d.sections, si, -1)) save(true); }, { ic: 'up', title: 'Move section up', kind: 'quiet', disabled: !si }), btn('', async () => { if (!s.rows.length || await confirmBox('Delete this section?', `"${s.title}" and its ${s.rows.length} calls will go.`)) { d.sections.splice(si, 1); save(true); } }, { ic: 'trash', title: 'Delete section', kind: 'quiet' }))),
        s.rows.map((r, ri) => h('div', { class: 'callrow' }, h('input', { type: 'text', class: 'code' + (dup.get(r.code) > 1 ? ' bad' : ''), 'aria-label': 'Call code', title: dup.get(r.code) > 1 ? 'Another call has this number' : null, maxlength: 5, value: r.code, oninput: e => { r.code = e.target.value; save(); }, onchange: () => draw() }), h('input', { type: 'text', 'aria-label': 'Call name', value: r.name, oninput: e => { r.name = e.target.value; save(); } }), h('input', { type: 'text', class: 'note', 'aria-label': 'Detail', placeholder: 'Detail', value: r.note || '', oninput: e => { r.note = e.target.value; save(); } }),
          btn('', () => { if (move(s.rows, ri, -1)) save(true); }, { ic: 'up', title: 'Move up', kind: 'quiet', disabled: !ri }), btn('', () => { s.rows.splice(ri, 1); save(true); }, { ic: 'x', title: `Remove ${r.name}`, kind: 'quiet' }))),
        h('div', { class: 'row' }, btn('From the playbook', async () => { const p = await pickPlays(); if (p) { s.rows.push(...p.map(rowFromPlay)); ids(); numberCodes(d, true); save(true); } }, { ic: 'book' }), btn('Write one', () => { s.rows.push({ code: '', name: 'New call', note: '' }); ids(); numberCodes(d, true); save(true); }, { ic: 'plus' })))),
      btn('Add a section', () => { d.sections.push({ title: 'New section', color: SECTION_COLORS[d.sections.length % SECTION_COLORS.length], rows: [] }); save(true); }, { ic: 'plus' }));
  }
  function call() {
    const total = d.log.length;
    put(body, d.sections.map(s => s.rows.length ? h('section', {}, h('h2', { class: 'calls-h', style: { color: s.color } }, s.title), h('div', { class: 'callgrid' }, s.rows.map(r => { const [a, n] = tally(d, r.id); return h('button', { type: 'button', style: { background: s.color }, onclick: () => big(r, s) }, h('i', {}, r.code), h('span', {}, r.name), n ? h('small', {}, `${a} of ${n}`) : null); }))) : null),
      total ? h('section', { class: 'tally' }, h('h2', {}, `${d.log.filter(l => l.ok).length} of ${total} calls worked`), h('div', { class: 'bars' }, d.sections.flatMap(s => s.rows.map(r => ({ r, s, t: tally(d, r.id) }))).filter(x => x.t[1]).sort((x, y) => y.t[1] - x.t[1]).map(({ r, s, t }) => h('div', { class: 'barrow' }, h('span', {}, `${r.code} ${r.name}`), h('div', { class: 'bar' }, h('i', { style: { width: t[0] / t[1] * 100 + '%', background: s.color } })), h('b', {}, `${t[0]}/${t[1]}`)))),
        h('div', { class: 'row' }, btn('Undo last', () => { d.log.pop(); save(true); }, { ic: 'undo' }), btn('Clear the count', async () => { if (await confirmBox('Clear the count?', `${total} logged calls will be removed from this sheet.`, 'Clear')) { d.log = []; save(true); } }))) : h('p', { class: 'empty' }, 'Tap a number to show it full screen, then mark whether it worked.'));
  }
  function big(r, s) {
    const p = playById(r.play), pic = p?.hits && !p.from ? miniGrid(300, { hits: p.hits, side: p.side }) : p?.diagram ? court(p.diagram, 300) : null;
    dialog(s.title, close => { const log = ok => { d.log.push({ k: r.id, ok, t: Date.now() }); save(true); close(); }; return h('div', { class: 'bigcall' }, h('strong', { style: { color: s.color } }, r.code), h('h3', {}, r.name), r.note && h('p', {}, r.note), pic && svgEl(pic, r.name), p?.lock && h('p', { class: 'lock' }, p.lock), h('div', { class: 'row' }, btn('Worked', () => log(true), { ic: 'check', kind: 'good big' }), btn("Didn't", () => log(false), { ic: 'x', kind: 'big' }))); });
  }
  function draw() {
    if (mode === 'edit') edit(); if (mode === 'call') call();
    if (mode === 'sheet') put(body, h('div', { class: 'papers' }, callSheet(d).map((p, i) => svgEl(p, `Call sheet page ${i + 1}`))));
    if (mode === 'band') { const w = wristbands(d); put(body, h('p', {}, 'Cut size 4.75 × 2.5 inches. Print at 100%, not "fit to page". If your sleeve is smaller, print at a lower percentage.'), h('div', { class: 'papers bands' }, w.cards.map((c, i) => svgEl(c, `Wristband ${i + 1}`)))); }
  }
  put(root, editorHead(item, 'calls', soon, btn('Export', () => mode === 'band' ? exportPages(item.name + ' wristbands', wristbands(d).pages) : exportPages(item.name, callSheet(d), { inches: [11, 8.5], px: 2376 }), { ic: 'save', kind: 'hot' })),
    seg(mode, [['sheet', 'Sheet'], ['call', 'Call it'], ['band', 'Wristband'], ['edit', 'Edit']], m => { mode = m; draw(); }, 'View'), body);
  draw(); return () => soon.flush();
}
