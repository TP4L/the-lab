// Home and playbook.
import { h, put, btn, select, check, toast, pickFile } from './ui.js';
import * as store from './store.js';
import { svgEl, show, forgetImages, rect, group } from './gfx.js';
import { court, miniGrid, cellAt, cellName, blankDiagram, stepsOf, frame } from './court.js';
import { plays, playGroups, playById, lefty, setLefty, build } from './content.js';
import { buildFix } from './fixit.js';
import { pageHead, itemGrid, go, sendPlay } from './common.js';

const playCard = p => h('button', { type: 'button', class: 'play', onclick: () => go('playbook', p.id) },
  p.hits ? svgEl(miniGrid(120, { hits: p.hits, from: p.from || {}, nums: false })) : p.diagram ? svgEl(court(p.diagram, 120)) : h('i', { class: 'bigcode' }, p.code),
  h('span', {}, h('b', {}, p.name), h('small', {}, `${p.group === 'My diagrams' ? '' : p.code + ' · '}${p.tag}`), p.isNew && h('em', { title: 'Marked NEW in your package: proposed, not confirmed by you' }, 'Unconfirmed')));

export async function importPack(redraw) {
  const f = await pickFile('.json,application/json'); if (!f) return;
  try { const j = JSON.parse(await f.text());
    if (j.kind === 'lab-pack' || (j.drills && j.right_handed)) { await store.setPack(j); build(j); buildFix(j); forgetImages(); toast('Content pack loaded.'); }
    else if (j.kind === 'lab-backup') { const n = await store.restore(j); toast(n ? `${n} saved item${n > 1 ? 's' : ''} restored.` : 'Nothing newer in that backup.'); }
    else return toast('That file is not a LAB content pack or backup.');
    redraw();
  } catch (e) { toast('Could not read that file: ' + e.message); }
}
export const needPack = redraw => plays().some(p => p.group === 'Drills') ? null : h('section', { class: 'notice' }, h('b', {}, 'Your drills are not loaded on this device.'), h('p', {}, 'The app ships without them because the code is public. Load your lab-pack.json file once and it stays here.'), btn('Load my content pack', () => importPack(redraw), { kind: 'hot' }));

let cell = 0;
export function home(root) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'homecourt'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Their kitchen, split into 15 cells');
  const out = h('div', { class: 'cellplays' }), title = h('h2', {});
  function drawCell() {
    const base = blankDiagram('theirs'), pg = court({ ...base, grid: true, items: cell ? [{ k: 'cell', n: cell }] : [] }, 560), top = pg.Y(13), nodes = [rect(0, 0, 560, 400, { fill: '#000' }), group(0, -top, pg.nodes)], b = pg.Y(22) - top;
    show(svg, { w: 560, h: b + 14, nodes }); svg._map = p => pg.inv(p.x, p.y + top);
    const l = cell ? plays().filter(p => p.cells?.includes(cell)) : [];
    title.textContent = cell ? `${cell} · ${cellName(cell)}` : 'Tap a cell';
    put(out, cell ? l.length ? l.map(playCard) : h('p', { class: 'empty' }, 'No play goes to this cell yet. Draw one on the board.') : h('p', { class: 'empty' }, 'See every play you have that sends the ball there.'));
  }
  svg.addEventListener('click', e => { const r = svg.getBoundingClientRect(), s = 560 / r.width, p = svg._map({ x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * s }), n = cellAt(p.x, p.y); cell = n === cell ? 0 : n; drawCell(); nums(); });
  const pad = h('div', { class: 'cells home-cells', role: 'group', 'aria-label': 'Choose a cell' }), nums = () => put(pad, Array.from({ length: 15 }, (_, i) => i + 1).map(n => h('button', { type: 'button', title: cellName(n), 'aria-pressed': String(n === cell), onclick: () => { cell = n === cell ? 0 : n; drawCell(); nums(); } }, n)));
  const redraw = () => home(root);
  put(root, h('div', { class: 'hero' }, h('div', {}, h('h1', {}, 'Where is the ball going?'), svg, pad), h('div', {}, title, out)), needPack(redraw),
    h('section', {}, h('h2', {}, 'Your work'), itemGrid(null, redraw, 'Everything you make lands here: diagrams, stills, call sheets, cards, designs and sessions.')));
  drawCell(); nums();
}

let q = '', g = '';
export function playbook(root) {
  const box = h('div', {});
  const draw = () => { const l = plays().filter(p => (!g || (g === '*new' ? p.isNew : p.group === g)) && (!q || [p.name, p.tag, p.code, p.caption, p.lock, p.path, p.group].join(' ').toLowerCase().includes(q)));
    put(box, l.length ? playGroups().map(x => { const m = l.filter(p => p.group === x); return m.length ? h('section', {}, h('h2', {}, x, h('small', {}, ` ${m.length}`)), h('div', { class: 'plays' }, m.map(playCard))) : null; }) : h('p', { class: 'empty' }, 'Nothing matches. Try a cell number, a stroke or a name.')); };
  const redraw = () => playbook(root);
  put(root, pageHead('Playbook', 'Every drill, pattern, phase and call. Open one to run it, print it or change it.'), needPack(redraw),
    h('div', { class: 'row filters' }, h('input', { type: 'search', id: 'pb-q', placeholder: 'Search plays, cells, cues', 'aria-label': 'Search the playbook', value: q, oninput: e => { q = e.target.value.toLowerCase(); draw(); } }), select(g, [['', 'Everything'], ...playGroups().map(x => [x, x]), ['*new', 'Unconfirmed']], v => { g = v; draw(); }, { 'aria-label': 'Group' }), check('Left-handed', lefty, async v => { setLefty(v); await store.setSetting('lefty', v); draw(); })), box);
  draw();
}
export function playView(root, id) {
  const p = playById(id); if (!p) { go('playbook'); return; }
  let raf = 0, on = false; const svg = p.diagram ? svgEl(court(p.diagram, 420), `Diagram of ${p.name}`) : null, b = btn('Play it', run, { ic: 'play', kind: 'hot' });
  function stop() { on = false; cancelAnimationFrame(raf); if (svg) show(svg, court(p.diagram, 420)); b.lastChild.textContent = 'Play it'; }
  function run() { if (on) return stop(); const st = stepsOf(p.diagram); on = true; b.lastChild.textContent = 'Stop'; let k = 0, t0 = performance.now(); const tick = now => { if (!on) return; let t = (now - t0) / 1000; if (t > 1.4) { k++; t0 = now; t = 0; if (k >= st.length) return stop(); } const f = frame(p.diagram, st, k, Math.min(1, t)); show(svg, court(f.d, 420, f)); raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick); }
  put(root, h('header', { class: 'ed-head' }, btn('', () => go('playbook'), { ic: 'back', title: 'Back to the playbook', kind: 'quiet' }), h('h1', { class: 'name' }, p.name), h('div', { class: 'row' }, btn('Use it', () => sendPlay(p), { ic: 'next', kind: 'hot' }))),
    p.isNew && h('p', { class: 'flag' }, 'Marked NEW in your package. It is a proposal you have not confirmed yet.'),
    h('div', { class: 'playview' }, h('div', { class: 'visual' }, p.photo && svgEl({ w: 400, h: 300, nodes: [{ k: 'i', ref: p.photo, x: 0, y: 0, w: 400, h: 300 }] }, `Court set-up for ${p.name}`), svg, svg && stepsOf(p.diagram).length > 0 && b, p.path && h('p', { class: 'mono' }, 'Path ' + p.path)),
      h('div', {}, p.caption && h('p', { class: 'lead' }, p.caption), h('ol', { class: 'steps' }, p.steps.map(s => h('li', {}, s.h && h('b', {}, s.h), s.tag && h('span', { class: 'tag' }, s.tag), s.sub && h('small', {}, s.sub), h('p', {}, s.t)))), p.sections.map(s => h('section', {}, h('h3', {}, s.h), s.lines.length > 1 ? h('ul', {}, s.lines.map(l => h('li', {}, l))) : h('p', {}, s.lines[0]))), p.lock && h('p', { class: 'lockin' }, h('span', {}, 'Lock in'), h('b', {}, p.lock)))));
  return stop;
}
