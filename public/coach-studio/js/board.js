// The diagram board: drag players, draw ball paths, play it back.
import { h, put, btn, field, text, area, select, check, seg, debounce, clone, toast, choose } from './ui.js';
import * as store from './store.js';
import { show, circ, path as P, C } from './gfx.js';
import { court, blankDiagram, VIEWS, cellAt, cellMid, mirrorDiagram, stepsOf, frame, cellName } from './court.js';
import { pageHead, itemGrid, editorHead, go, saveSafe, pickPlays, exportPages, sendPlay, svgPoint } from './common.js';
import { playById } from './content.js';

const TOOLS = [['select', 'Move'], ['ball', 'Ball path'], ['move', 'Run'], ['me', 'You'], ['mate', 'Partner'], ['opp', 'Opponent'], ['cell', 'Cell'], ['zone', 'Zone'], ['wall', 'Partition'], ['target', 'Target'], ['cone', 'Cone'], ['text', 'Label']];
const PLAYER = { me: ['YOU', 'ink'], mate: ['P', 'open'], opp: ['X', 'khaki'] };
const TONE_NAMES = [['rust', 'Red'], ['ink', 'Black'], ['khaki', 'Grey'], ['open', 'Cream']];
const KIND = { ball: 'Ball path', move: 'Run', player: 'Player', cell: 'Cell', zone: 'Zone', wall: 'Partition', target: 'Target', cone: 'Cone', text: 'Label' };

export function boardList(root) {
  const make = async (name, diagram, extra = {}) => { const i = { type: 'board', name, data: { diagram, ...extra } }; await saveSafe(i); go('board', i.id); };
  const draw = () => put(root, pageHead('Diagram board', 'Drag players, draw the ball, press play. Every diagram can go on a sheet, a card or a page.',
    btn('Full court', () => make('New diagram', { ...blankDiagram('full'), items: [{ k: 'player', x: 14, y: 30.5, label: 'YOU', tone: 'ink' }, { k: 'player', x: 6, y: 30.5, label: 'P', tone: 'open' }, { k: 'player', x: 6, y: 13.5, label: 'X', tone: 'khaki' }, { k: 'player', x: 14, y: 13.5, label: 'X', tone: 'khaki' }] }), { ic: 'plus', kind: 'hot' }),
    btn('Kitchen grid', () => make('New pattern', { ...blankDiagram('kitchen'), items: [{ k: 'player', x: 16, y: 30.2, label: 'YOU', tone: 'ink' }] }), { ic: 'plus' }),
    btn('From a play', async () => { const p = (await pickPlays({ many: false, title: 'Start from a play', filter: q => q.diagram }))?.[0]; if (p) make(p.name, clone(p.diagram), { note: p.caption, lock: p.lock }); }, { ic: 'book' })),
    itemGrid('board', draw, 'No diagrams yet. Start one above, or open any play in the playbook and choose "Edit the diagram".'));
  draw();
}

export function boardEdit(root, item) {
  item = clone(item); const d = item.data; let dg = d.diagram, tool = 'select', sel = -1, drag = null, raf = 0, page, playing = null;
  const undo = [], redo = [], soon = debounce(() => saveSafe(item), 500);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'stage'); svg.setAttribute('tabindex', '0'); svg.setAttribute('role', 'application'); svg.setAttribute('aria-label', 'Court. Drag to move or draw. Arrow keys nudge the selected piece; Delete removes it.');
  const tools = h('div', { class: 'tools', role: 'toolbar', 'aria-label': 'Board tools' }), side = h('div', { class: 'inspect' }), hist = h('div', { class: 'row' }), trans = h('div', { class: 'row transport' });
  const mark = () => { undo.push(JSON.stringify(dg)); if (undo.length > 80) undo.shift(); redo.length = 0; };
  const changed = () => { d.diagram = dg; soon(); draw(); };
  const travel = (a, b) => { if (!a.length) return; b.push(JSON.stringify(dg)); dg = JSON.parse(a.pop()); sel = -1; changed(); inspect(); };

  function draw(state) {
    page = court(state?.d || dg, 560, state || {}); const extra = [], i = dg.items[sel];
    if (i && !state) { const X = page.X, Y = page.Y, dot = (x, y, f = C.white) => extra.push(circ(X(x), Y(y), 8, { fill: f, stroke: '#0b6bcb', sw: 3 }));
      if (i.a) { dot(i.a.x, i.a.y); dot(i.b.x, i.b.y); const m = i.c || mid(i); dot(i.c ? m.x : m.x, m.y, '#0b6bcb'); }
      else if (i.k === 'zone') { extra.push(P(`M${X(i.x)} ${Y(i.y)}H${X(i.x + i.w)}V${Y(i.y + i.h)}H${X(i.x)}Z`, { stroke: '#0b6bcb', sw: 3 })); dot(i.x + i.w, i.y + i.h); }
      else if (i.k === 'cell') { const m = cellMid(i.n); extra.push(circ(X(m.x), Y(m.y), 34, { stroke: '#0b6bcb', sw: 3 })); }
      else extra.push(circ(X(i.x), Y(i.y), i.k === 'wall' ? 40 : 30, { stroke: '#0b6bcb', sw: 3, dash: [6, 5] })); }
    show(svg, { w: page.w, h: page.h, nodes: [...page.nodes, ...extra] });
    const [ub, rb] = hist.children; ub.disabled = !undo.length; rb.disabled = !redo.length;
  }
  const mid = i => ({ x: (i.a.x + i.b.x) / 2, y: (i.a.y + i.b.y) / 2 });
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  function hit(p) {
    const s = dg.items[sel];
    if (s?.a) { if (dist(p, s.b) < 1.3) return { i: sel, part: 'b' }; if (dist(p, s.a) < 1.3) return { i: sel, part: 'a' }; if (dist(p, s.c || mid(s)) < 1.3) return { i: sel, part: 'c' }; }
    if (s?.k === 'zone' && dist(p, { x: s.x + s.w, y: s.y + s.h }) < 1.4) return { i: sel, part: 'size' };
    const rank = i => i.k === 'player' ? 0 : i.k === 'cell' ? 3 : i.k === 'zone' ? 4 : i.a ? 2 : 1;
    let best = null; dg.items.forEach((i, n) => { let q = 99; if (i.a) { for (let t = 0; t <= 1; t += .1) { const c = i.c || mid(i), u = 1 - t; q = Math.min(q, dist(p, { x: u * u * i.a.x + 2 * u * t * c.x + t * t * i.b.x, y: u * u * i.a.y + 2 * u * t * c.y + t * t * i.b.y })); } q = q < .9 ? q : 99; }
      else if (i.k === 'cell') q = cellAt(p.x, p.y) === i.n ? 0 : 99; else if (i.k === 'zone') q = p.x > i.x && p.x < i.x + i.w && p.y > i.y && p.y < i.y + i.h ? 0 : 99; else q = dist(p, i) < (i.k === 'wall' ? 1.8 : 1.6) ? dist(p, i) : 99;
      if (q < 99) { const score = rank(i) * 10 + q; if (!best || score <= best.score) best = { i: n, score }; } });
    return best;
  }
  const at = e => { const q = svgPoint(svg, e, page.w), p = page.inv(q.x, q.y), v = VIEWS[dg.view]; return { x: Math.round(Math.max(v.x + .5, Math.min(v.x + v.w - .5, p.x)) * 10) / 10, y: Math.round(Math.max(v.y + .5, Math.min(v.y + v.h - .5, p.y)) * 10) / 10 }; };
  const nextN = () => Math.max(0, ...dg.items.filter(i => i.a).map(i => i.n || 0)) + 1;
  svg.addEventListener('pointerdown', e => {
    stop(); const p = at(e); e.preventDefault(); svg.focus({ preventScroll: true }); try { svg.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    if (tool === 'select') { const t = hit(p); sel = t ? t.i : -1; if (t) { mark(); drag = { ...t, p, was: clone(dg.items[t.i]), moved: false }; } draw(); inspect(); return; }
    mark(); let n;
    if (PLAYER[tool]) n = { k: 'player', ...p, label: PLAYER[tool][0], tone: PLAYER[tool][1] };
    else if (tool === 'ball' || tool === 'move') { n = { k: tool, a: p, b: { ...p }, n: nextN(), tone: tool === 'move' ? 'ink' : 'rust' }; }
    else if (tool === 'cell') { const c = cellAt(p.x, p.y); if (!c) { undo.pop(); return toast('Tap inside their kitchen, on the far side of the net.'); } const j = dg.items.findIndex(i => i.k === 'cell' && i.n === c); if (j >= 0) { dg.items.splice(j, 1); sel = -1; changed(); return inspect(); } n = { k: 'cell', n: c, tone: 'rust' }; }
    else if (tool === 'zone') n = { k: 'zone', ...p, w: .5, h: .5, tone: 'rust' };
    else if (tool === 'wall') n = { k: 'wall', ...p, w: 4, rot: 0 }; else if (tool === 'text') n = { k: 'text', ...p, label: 'Label', tone: 'ink' }; else n = { k: tool, ...p, tone: 'rust' };
    dg.items.push(n); sel = dg.items.length - 1;
    if (n.a) drag = { i: sel, part: 'b', fresh: true }; else if (n.k === 'zone') drag = { i: sel, part: 'size', fresh: true }; else if (n.k !== 'cell') drag = { i: sel, p, was: clone(n), keep: true };
    changed(); inspect();
  });
  svg.addEventListener('pointermove', e => { if (!drag) return; const p = at(e), i = dg.items[drag.i]; drag.moved = true;
    if (drag.part === 'size') { i.w = Math.max(.5, p.x - i.x); i.h = Math.max(.5, p.y - i.y); } else if (drag.part) i[drag.part] = p;
    else if (i.k === 'cell') { const c = cellAt(p.x, p.y); if (c) i.n = c; }
    else { const dx = p.x - drag.p.x, dy = p.y - drag.p.y, w = drag.was, r = v => Math.round(v * 10) / 10; if (i.a) for (const k of ['a', 'b', 'c']) { if (w[k]) i[k] = { x: r(w[k].x + dx), y: r(w[k].y + dy) }; } else { i.x = r(w.x + dx); i.y = r(w.y + dy); } }
    d.diagram = dg; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => draw()); });
  const up = () => { if (!drag) return; const i = dg.items[drag.i];
    if (drag.fresh && ((i.a && dist(i.a, i.b) < .8) || (i.k === 'zone' && i.w < 1))) { dg.items.splice(drag.i, 1); sel = -1; undo.pop(); toast('Press and drag to draw it.'); }
    else if (!drag.moved && !drag.fresh && !drag.keep) undo.pop();
    drag = null; cancelAnimationFrame(raf); changed(); inspect(); };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  const kill = () => { if (sel < 0) return; mark(); dg.items.splice(sel, 1); sel = -1; changed(); inspect(); };
  svg.addEventListener('keydown', e => { const m = { ArrowLeft: [-.5, 0], ArrowRight: [.5, 0], ArrowUp: [0, -.5], ArrowDown: [0, .5] }[e.key], i = dg.items[sel];
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? travel(redo, undo) : travel(undo, redo); }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); kill(); }
    if (m && i && i.k !== 'cell') { e.preventDefault(); mark(); for (const q of i.a ? [i.a, i.b, i.c].filter(Boolean) : [i]) { q.x += m[0]; q.y += m[1]; } changed(); } });

  function inspect() {
    const i = dg.items[sel], set = (k, v) => { mark(); i[k] = v; changed(); };
    put(side, i ? [h('h2', {}, KIND[i.k], i.k === 'cell' ? ` ${i.n} · ${cellName(i.n)}` : ''),
      'label' in i || ['zone', 'cell', 'ball', 'move', 'player', 'text'].includes(i.k) ? field(i.k === 'cell' ? 'Number shown' : 'Label', text(i.label, v => { i.label = v; changed(); }, { id: 'b-label', maxlength: 28 })) : null,
      i.a && field('Step', select(i.n || 1, Array.from({ length: 12 }, (_, n) => n + 1), v => set('n', +v)), 'Same step number = same time'),
      i.a && h('div', { class: 'row' }, check('Second option (faded)', i.alt, v => set('alt', v)), i.c && btn('Straighten', () => { mark(); delete i.c; changed(); })),
      i.k === 'wall' && field('Turn', h('input', { type: 'range', id: 'b-rot', min: -90, max: 90, step: 5, value: i.rot || 0, oninput: e => { i.rot = +e.target.value; changed(); } })),
      i.k === 'wall' && field('Length', h('input', { type: 'range', id: 'b-len', min: 2, max: 10, step: .5, value: i.w || 4, oninput: e => { i.w = +e.target.value; changed(); } })),
      !['wall', 'cone'].includes(i.k) && field('Color', seg(i.tone || 'rust', TONE_NAMES, v => set('tone', v), 'Color')),
      h('div', { class: 'row' }, i.k !== 'cell' && btn('Duplicate', () => { mark(); const c = clone(i); for (const q of c.a ? [c.a, c.b, c.c].filter(Boolean) : [c]) { q.x += 1.5; q.y += 1; } dg.items.push(c); sel = dg.items.length - 1; changed(); inspect(); }, { ic: 'copy' }), btn('Delete', kill, { ic: 'trash' }))]
      : [h('h2', {}, 'Diagram'), field('View', select(dg.view, Object.entries(VIEWS).map(([k, v]) => [k, v.name]), v => { mark(); dg.view = v; changed(); })), check('Show the 15 cells', dg.grid, v => { mark(); dg.grid = v; changed(); }),
        field('What to say about it', area(d.note, v => { d.note = v; soon(); }, { id: 'b-note', rows: 3 })), field('Steps, one per line', area((d.steps || []).join('\n'), v => { d.steps = v.split('\n').filter(s => s.trim()); soon(); }, { id: 'b-steps', rows: 4 })),
        field('Lock in', text(d.lock, v => { d.lock = v; soon(); }, { id: 'b-lock' })), field('Call code', text(d.code, v => { d.code = v; soon(); }, { id: 'b-code', maxlength: 5 }))]);
  }
  function pick(t) { tool = t; put(tools, TOOLS.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === t), onclick: () => { sel = -1; pick(k); draw(); inspect(); } }, l))); }

  // playback
  function stop() { if (!playing) return; cancelAnimationFrame(playing.raf); playing = null; draw(); transport(); }
  function run() {
    if (playing) return stop(); const st = stepsOf(dg); if (!st.length) return toast('Draw a ball path or a run first.');
    sel = -1; inspect(); playing = { k: 0, t0: performance.now() }; const speed = +(d.speed || 1);
    const tick = now => { if (!playing) return; let t = (now - playing.t0) / (900 / speed); if (t > 1.35) { playing.k++; playing.t0 = now; t = 0; if (playing.k >= st.length) { playing = null; draw(); return transport(); } } draw(frame(dg, st, playing.k, Math.min(1, t))); playing.raf = requestAnimationFrame(tick); };
    playing.raf = requestAnimationFrame(tick); transport();
  }
  function transport() { put(trans, btn(playing ? 'Stop' : 'Play', run, { ic: playing ? 'pause' : 'play', kind: 'hot' }), seg(String(d.speed || 1), [['0.5', 'Slow'], ['1', 'Normal'], ['2', 'Fast']], v => { d.speed = v; soon(); }, 'Speed'), btn('Flip sides', () => { mark(); dg = mirrorDiagram(dg); sel = -1; changed(); inspect(); toast('Mirrored left and right.'); }, { ic: 'shuffle' })); }
  put(hist, btn('', () => travel(undo, redo), { ic: 'undo', title: 'Undo', kind: 'quiet' }), btn('', () => travel(redo, undo), { ic: 'redo', title: 'Redo', kind: 'quiet' }));
  put(root, editorHead(item, 'board', soon, hist, btn('Use it', () => { soon.flush(); sendPlay(playById('bd-' + item.id)); }, { ic: 'next' }),
    btn('Export', async () => { const c = court(dg, 612), st = stepsOf(dg); const k = st.length > 1 ? await choose('Export', [['one', 'One picture', 'Every step on one court'], ['steps', 'Step by step', `${st.length} pictures, one step at a time`]]) : 'one'; if (k === 'one') exportPages(item.name, [c], { pdf: false, px: 1600 }); if (k === 'steps') exportPages(item.name, st.map((s, n) => { const f = frame(dg, st, n, 1); return court(f.d, 612, { only: f.only }); }), { pdf: false, px: 1600 }); }, { ic: 'save', kind: 'hot' })),
    h('div', { class: 'editor board' }, h('div', { class: 'stage-col' }, tools, h('div', { class: 'stage-wrap' }, svg), trans), side));
  pick('select'); draw(); inspect(); transport();
  return () => { stop(); soon.flush(); };
}
