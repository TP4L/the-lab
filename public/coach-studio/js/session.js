// Session planner and court clock.
import { h, put, btn, field, text, debounce, clone, toast, move } from './ui.js';
import { svgEl } from './gfx.js';
import { court, miniGrid } from './court.js';
import { sessionPage } from './pages.js';
import { pageHead, itemGrid, editorHead, go, saveSafe, exportPages, pickPlays, blockFromPlay } from './common.js';
import { playById, plays } from './content.js';

const mmss = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.ceil(Math.max(0, s)) % 60).padStart(2, '0')}`;
const today = () => new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
export function sessionList(root) {
  const make = async (name, blocks) => { const i = { type: 'session', name, data: { title: name, date: today(), blocks } }; await saveSafe(i); go('session', i.id); };
  const draw = () => put(root, pageHead('Sessions', 'Line up the blocks, print the plan, then run the clock on court.',
    btn('5 · 8 · 13 flights', async () => { const p = await pickPlays({ title: 'Pick up to three plays to train' }); if (!p) return; const f = p.slice(0, 3); make('Flight session', [{ name: 'Warm-up', mins: 6, note: 'Loosen up. Same prep, same contact, same finish.' }, ...[['Flight 1 · cooperative', 5], ['Flight 2 · live points', 8], ['Flight 3 · open test', 13]].map(([n, m], i) => { const q = f[Math.min(i, f.length - 1)]; return { ...blockFromPlay(q, m), name: `${n}: ${q.name}` }; }), { name: 'Debrief', mins: 4, note: 'One cue that worked. One problem for next time.' }]); }, { ic: 'plus', kind: 'hot' }),
    plays().some(p => p.id === 'ph-1-centre') && btn('Phase ladder', () => make('Phase ladder', [1, 2, 3, 4, 5].map(n => blockFromPlay(playById(`ph-${n}-centre`), 5))), { ic: 'plus' }), btn('Blank', () => make('New session', [{ name: 'Warm-up', mins: 5, note: '' }]), { ic: 'plus' })),
    itemGrid('session', draw, 'No sessions yet. Pick three plays and the 5 · 8 · 13 builder lays out the hour.'));
  draw();
}
export function sessionEdit(root, item) {
  item = clone(item); const d = item.data, soon = debounce(() => saveSafe(item), 400), list = h('div', { class: 'blocks' }), sum = h('output', { class: 'total' }); let ctl = null;
  const total = () => { sum.textContent = `${d.blocks.reduce((a, b) => a + (+b.mins || 0), 0)} min`; };
  const draw = () => { total(); put(list, d.blocks.map((b, i) => { const p = playById(b.play); return h('section', { class: 'blockrow' }, h('label', { class: 'mins' }, h('input', { type: 'number', min: 1, max: 120, value: String(b.mins), 'aria-label': `Minutes for ${b.name}`, oninput: e => { b.mins = Math.max(0, Math.min(180, +e.target.value || 0)); total(); soon(); } }), 'min'), h('div', { class: 'grow' }, h('input', { type: 'text', 'aria-label': 'Block name', value: b.name, oninput: e => { b.name = e.target.value; soon(); } }), h('textarea', { rows: 2, 'aria-label': 'Notes', placeholder: 'Notes', oninput: e => { b.note = e.target.value; soon(); } }, b.note || '')), p?.hits ? svgEl(miniGrid(100, { hits: p.hits, nums: false })) : null,
    h('div', { class: 'row' }, btn('', () => { if (move(d.blocks, i, -1)) { soon(); draw(); } }, { ic: 'up', title: 'Move up', kind: 'quiet', disabled: !i }), btn('', () => { if (move(d.blocks, i, 1)) { soon(); draw(); } }, { ic: 'down', title: 'Move down', kind: 'quiet', disabled: i === d.blocks.length - 1 }), btn('', () => { d.blocks.splice(i, 1); soon(); draw(); }, { ic: 'x', title: `Remove ${b.name}`, kind: 'quiet' }))); }),
    h('div', { class: 'row' }, btn('Add plays', async () => { const p = await pickPlays(); if (p) { d.blocks.push(...p.map(q => blockFromPlay(q))); soon(); draw(); } }, { ic: 'book' }), btn('Add a block', () => { d.blocks.push({ name: 'New block', mins: 5, note: '' }); soon(); draw(); }, { ic: 'plus' }))); };
  function plan() { ctl?.stop(); ctl = null;
    put(root, editorHead(item, 'session', soon, sum, btn('Start the clock', () => d.blocks.some(b => +b.mins) ? clock() : toast('Give a block some minutes first.'), { ic: 'play', kind: 'hot' }), btn('Export', () => exportPages(item.name, sessionPage(d)), { ic: 'save' })),
      h('div', { class: 'cols2' }, field('Title on the sheet', text(d.title, v => { d.title = v; soon(); }, { id: 'n-title' })), field('Who', text(d.who, v => { d.who = v; soon(); }, { id: 'n-who', placeholder: 'Group or player' })), field('When', text(d.date, v => { d.date = v; soon(); }, { id: 'n-date' })), field('Goal', text(d.goal, v => { d.goal = v; soon(); }, { id: 'n-goal', placeholder: 'What changes today?' })), field('Lock in', text(d.lock, v => { d.lock = v; soon(); }, { id: 'n-lock', placeholder: 'Name the day · play it' }))), list); draw(); }
  function clock() { soon.flush(); ctl = runClock(root, d.blocks.filter(b => +b.mins > 0), plan); }
  plan(); return () => { ctl?.stop(); soon.flush(); };
}
function runClock(root, blocks, done) {
  let i = 0, left = blocks[0].mins * 60, end = 0, on = false, timer, lock, ac;
  const beep = (n = 1) => { try { for (let k = 0; k < n; k++) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; g.gain.value = .25; o.connect(g).connect(ac.destination); o.start(ac.currentTime + k * .3); o.stop(ac.currentTime + k * .3 + .18); } } catch { /* no sound available */ } };
  const face = h('div', { class: 'face', role: 'timer' }), bar = h('i'), info = h('div', { class: 'now' }), ctrls = h('div', { class: 'row center ctrls' });
  const awake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* screen may sleep */ } }, vis = () => { if (on && document.visibilityState === 'visible') awake(); };
  const paint = () => { face.textContent = mmss(left); bar.style.width = 100 * (1 - left / (blocks[i].mins * 60)) + '%'; };
  const show = () => { const b = blocks[i], p = playById(b.play), pic = p?.hits ? miniGrid(300, { hits: p.hits, from: p.from || {}, both: !!p.from, side: p.side }) : p?.diagram ? court(p.diagram, 220) : null; put(info, h('h2', {}, b.name), b.note && h('p', {}, b.note), pic && svgEl(pic), (b.cue || p?.lock) && h('p', { class: 'lock' }, b.cue || p.lock), blocks[i + 1] && h('small', {}, `Next: ${blocks[i + 1].name}, ${blocks[i + 1].mins} min`)); paint(); buttons(); };
  const set = k => { i = k; left = blocks[i].mins * 60; end = Date.now() + left * 1000; show(); };
  const tick = () => { if (!on) return; const was = left; left = (end - Date.now()) / 1000; if (was > 10 && left <= 10) beep(1); if (left <= 0) { beep(3); if (i < blocks.length - 1) return set(i + 1); left = 0; paint(); toggle(false); return toast('Session done. Write down one cue that worked.'); } paint(); };
  const toggle = v => { on = v; if (on) { ac ||= new (window.AudioContext || window.webkitAudioContext || Object)(); ac.resume?.(); if (left <= 0) left = blocks[i].mins * 60; end = Date.now() + left * 1000; clearInterval(timer); timer = setInterval(tick, 200); awake(); } else { clearInterval(timer); lock?.release?.().catch(() => {}); lock = null; } buttons(); };
  const buttons = () => put(ctrls, btn('', () => set(i - 1), { ic: 'back', title: 'Previous block', kind: 'big', disabled: !i }), btn(on ? 'Pause' : 'Go', () => toggle(!on), { ic: on ? 'pause' : 'play', kind: 'hot big' }), btn('+1 min', () => { left += 60; end += 60000; paint(); }, { kind: 'big' }), btn('', () => set(i + 1), { ic: 'next', title: 'Next block', kind: 'big', disabled: i >= blocks.length - 1 }));
  const stop = () => { on = false; clearInterval(timer); lock?.release?.().catch(() => {}); lock = null; document.removeEventListener('visibilitychange', vis); };
  document.addEventListener('visibilitychange', vis);
  put(root, h('div', { class: 'clock' }, h('div', { class: 'row' }, btn('Back to the plan', () => { stop(); done(); }, { ic: 'back', kind: 'quiet' })), face, h('div', { class: 'bar' }, bar), ctrls, info)); show();
  return { stop };
}
