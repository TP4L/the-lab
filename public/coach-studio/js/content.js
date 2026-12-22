// Turns the content pack into one list of plays that every tool shares.
import { cellMid, mirrorCell, mirrorDiagram, LANES, cellName } from './court.js';
import { list, get } from './store.js';

// The decision engine's exact calls. "legal" follows .claude/skills/lab-coach/reference/vocabulary.md.
const ENGINE = [
  ['Respect the X', 'Defensive or Neutral', 'Stabilize and up', 'Threat'],
  ['The Triangle', 'Offensive', 'Build or Pressure', 'Tempo · Initiative', 'speedup → counter → exit'],
  ['Own space not lines', 'Any state', 'Any rung', 'Cost · Threat'],
  ['Go Stay Go', 'Defensive or Neutral', 'Stabilize or Pressure', 'Tempo'],
  ['Hip Pocket Over', 'Defensive', 'Pressure', 'Initiative · Pressure'],
  ['Cover Cover Sit', 'Defensive', 'Survive, Recover or Stabilize', 'Cost · Recovery Debt'],
  ['Oh Slide Go', 'Defensive', 'Survive or Stabilize', 'Threat · Initiative'],
];
const swapWords = s => String(s).replace(/\b(left|right)\b/gi, m => { const o = m.toLowerCase() === 'left' ? 'right' : 'left'; return m[0] === m[0].toUpperCase() ? o[0].toUpperCase() + o.slice(1) : o; }).replace(/\b(Wide|Mid)-([LR])\b/g, (_, a, b) => `${a}-${b === 'L' ? 'R' : 'L'}`);
const pt = (x, y) => ({ x, y });
const player = (p, label, tone = 'ink') => ({ k: 'player', ...p, label, tone });
const ball = (a, b, n, o = {}) => ({ k: 'ball', a, b, n, tone: 'rust', ...o });

let base = [], groups = [];
export function build(pack) {
  base = []; const P = p => base.push({ steps: [], sections: [], ...p });
  if (pack) {
    for (const d of pack.right_handed?.drills || []) {
      const me = pt(d.side === 'L' ? 4 : 16, 30.2), hits = {}, items = [player(me, 'YOU')];
      for (const b of d.balls) b.cells.forEach((c, j) => { hits[c] = hits[c] ? hits[c] + '·' + b.ball : String(b.ball); const m = cellMid(c), off = (b.ball - (d.balls.length + 1) / 2) * .7;
        items.push({ ...ball(pt(me.x + off, me.y - 1.2), m, b.ball, { alt: j > 0 }), at: .3 + b.ball * .13 }); });
      P({ id: 'rh-' + d.id, group: 'Patterns', code: d.id, name: d.name, tag: d.side === 'L' ? 'Left side' : 'Right side', side: d.side, caption: d.caption, lock: d.lock, photo: 'pack:rh-' + d.id,
        path: d.balls.map(b => b.cells.join('/')).join(' → '), hits, cells: d.balls.flatMap(b => b.cells), handed: true,
        steps: d.balls.map(b => ({ h: b.stroke, tag: 'Cell ' + b.cells.join('/'), sub: b.cells.map(cellName).join(' / '), t: b.text })), diagram: { view: 'kitchen', grid: true, items } });
    }
    for (const d of pack.drills || []) P({ id: 'dr-' + d.id, group: 'Drills', code: d.id, name: d.name.replace('- ', '-'), tag: 'Core drill', caption: d.tagline, lock: d.lock, mantra: d.mantra, cues: d.cues,
      steps: d.build.map(b => ({ h: b.title, t: b.text })),
      sections: [['What it trains', [d.trains]], ['Why it matters', [d.whyItMatters]], ['Setup', d.setup], [d.nonNegotiablesTitle, d.nonNegotiables], ['Cue stack', d.cues], ["When it's working", [d.whenItsWorking]]].map(([h, l]) => ({ h, lines: l })),
      diagram: d.gridView ? { view: 'kitchen', grid: true, items: [player(pt(10, 30.2), 'YOU'), player(pt(10, 13.9), 'X', 'khaki')] } : null });
    const lane = { small: { T: 3, Mid: 4, Wide: 5 }, cross: { T: 3, Mid: 2, Wide: 1 } };
    for (const [key, pre, kind] of [['smallBox', 'sb', 'small'], ['crossCourt', 'xc', 'cross']]) { const g = pack.patterns?.[key]; if (!g) continue;
      g.patterns.forEach((p, i) => { const f = lane.small[p.from], t = lane[kind][p.to], me = pt((f - 1) * 4 + 2, 30.2), to = cellMid(t + 10);
        P({ id: `${pre}-${i + 1}`, group: g.name, code: `${pre.toUpperCase()}${i + 1}`, name: `${p.from} → ${p.to}`, tag: kind === 'small' ? 'Same half' : 'Diagonal', caption: g.rule, lock: g.lock, isNew: !!p.new, side: 'R', handed: true,
          path: `${LANES[f - 1]} → ${LANES[t - 1]}`, hits: { [t + 10]: '' }, from: { [f + 10]: '' }, cells: [t, t + 5, t + 10],
          steps: [{ h: 'Shallow row first', t: '10 clean reps. Then Mid, then Deep.' }, { h: 'Any miss', t: 'Reset the count for that pattern.' }, { h: 'Swap diagonals', t: 'The mirror always feels different.' }],
          diagram: { view: 'kitchen', grid: true, items: [player(me, 'YOU'), { k: 'cell', n: t + 10 }, ball(pt(me.x, me.y - 1.2), to, 1)] } }); }); }
    const cols = Object.fromEntries((pack.grid?.locks || []).map(l => [l.name, l.columns]));
    (pack.patterns?.dualOptions?.games || []).forEach((g, i) => { const c = cols[g.lock]?.[0] || [];
      P({ id: 'du-' + (i + 1), group: 'Dual Options', code: 'D' + (i + 1), name: g.lock, tag: g.name, caption: `You: ${g.you}. Them: ${g.them}.`, lock: 'Constraint is the teacher', handed: true, cells: c, hits: Object.fromEntries(c.map(n => [n, ''])), path: 'Cells ' + c.join(' · '),
        steps: [{ h: 'You', t: g.you }, { h: 'Them', t: g.them }, { h: 'Hip in line', t: pack.patterns.dualOptions.hipRule.hipInLine }, { h: 'Hip drops back', t: pack.patterns.dualOptions.hipRule.hipDropsBack }],
        diagram: { view: 'kitchen', grid: true, items: [...c.map(n => ({ k: 'cell', n })), player(pt(10, 30.2), 'YOU'), player(pt(10, 13.9), 'X', 'khaki')] } }); });
    for (const [i, e] of (pack.partner_options?.examples || []).entries()) P({ id: 'po-' + (i + 1), group: 'Force & carpet', code: 'F' + (i + 1), name: e.name, tag: 'Three-ball path', caption: e.text, lock: pack.partner_options.rule, isNew: true, handed: true, cells: e.path, path: e.path.join(' → '),
      hits: e.path.reduce((o, c, j) => ({ ...o, [c]: o[c] ? o[c] + '·' + (j + 1) : String(j + 1) }), {}), steps: e.path.map(c => ({ h: 'Cell ' + c, t: cellName(c) })),
      diagram: { view: 'kitchen', grid: true, items: [player(pt(10, 30.2), 'YOU'), ...e.path.map((c, j) => ({ ...ball(pt(10 + (j - 1) * .7, 29), cellMid(c), j + 1), at: .35 + j * .15 }))] } });
    for (const p of pack.phases?.phases || []) for (const [m, label] of [['centre', 'Centre'], ['downTheLine', 'Down the line'], ['crossCourt', 'Cross court']]) { const f = ([x, y]) => pt(x / 5, y / 5), W = f(p.positions[m].W), U = f(p.positions[m].U), z = p.zone;
      P({ id: `ph-${p.id}-${m.toLowerCase()}`, group: 'Phases', code: `P${p.id}`, name: p.name, tag: label, caption: p.intro, lock: p.lock, mantra: p.cue, isNew: m !== 'centre', handed: m !== 'centre', cues: p.cue.split(' · '), variant: m !== 'centre',
        steps: [{ h: 'W · the worker', t: p.workerJob.join(' ') }, { h: 'U · the up player', t: p.upJob.join(' ') }], sections: [{ h: 'Two non-negotiables', lines: p.nonNegotiables }, { h: 'Cue', lines: [p.cue] }],
        diagram: { view: 'full', grid: false, items: [{ k: 'zone', x: z.x / 5, y: z.y / 5, w: z.w / 5, h: z.h / 5 }, player(W, 'W'), player(U, 'U', 'rust'), ball(pt(W.x, W.y - 1.4), pt(U.x, U.y + 1.5), 1)] } }); }
    const pc = pack.pitch_catch; if (pc) { const f = ([x, y]) => pt(x / 10, y / 10), D = pc.positions.doubles, Pp = f(D.P), Cc = f(D.C), X = f(D.X), set = [player(Pp, 'P'), player(Cc, 'C', 'open'), player(X, 'X', 'khaki')];
      const pitch = ball(pt(Pp.x, Pp.y - 1.3), cellMid(pc.pitchCell.cell), 1), speed = ball(pt(X.x, X.y + 1.3), pt(Cc.x, Cc.y - 1.4), 2, { tone: 'khaki' }), G = 'Pitch & catch';
      P({ id: 'pc-set', group: G, code: 'PC', name: 'The set', tag: 'Doubles', caption: pc.doubles.setup, lock: pc.doubles.lock, handed: true, cells: [pc.pitchCell.cell], steps: pc.doubles.runIt.map((t, i) => ({ h: ['Pitch', 'Speed-up', 'Catch', 'Swap'][i] || 'Next', t })), diagram: { view: 'full', grid: false, items: [...set, { k: 'target', ...cellMid(pc.pitchCell.cell) }, pitch, speed] } });
      const spot = { Reset: c => cellMid(c), Counter: c => cellMid(c), Deep: () => pt(16.8, 3.7) };
      pc.catchChoices.forEach(c => { const to = (spot[c.name] || spot.Deep)(c.cell); P({ id: 'pc-' + c.name.toLowerCase(), group: G, code: 'C' + c.name[0], name: 'Catch: ' + c.name, tag: 'C decides', caption: c.text, lock: 'Catch · decide · play', handed: true, cells: c.cell ? [c.cell] : [], hits: c.cell ? { [c.cell]: '3' } : null, path: c.cell ? 'Cell ' + c.cell : 'Off the grid',
        steps: [{ h: 'Pitch', t: 'P hits one ball from the kitchen line.' }, { h: 'Speed-up', t: 'Their next ball goes at C.' }, { h: c.name, t: c.text }], diagram: { view: 'full', grid: false, items: [...set, pitch, speed, { k: 'target', ...to, tone: 'ink' }, ball(pt(Cc.x, Cc.y - 1.4), to, 3, { tone: 'ink' })] } }); });
      const v = pc.oneVone; if (v) { const a = f(v.positions.pitchSpot), b = f(v.positions.catchSpot), o = f(v.positions.opponent);
        P({ id: 'pc-1v1', group: G, code: '1V1', name: '1v1 pitch and catch', tag: 'Singles', caption: v.idea, lock: pc.doubles.lock, isNew: true, handed: true, cells: [pc.pitchCell.cell], steps: v.beats.map(t => { const [h, ...r] = t.split(': '); return { h, t: r.join(': ') }; }), sections: [{ h: 'Swap', lines: v.swap }],
          diagram: { view: 'full', grid: false, items: [player(a, 'YOU'), player(o, 'X', 'khaki'), ball(pt(a.x, a.y - 1.3), cellMid(pc.pitchCell.cell), 1), { k: 'move', a: pt(a.x, a.y), b: pt(b.x, b.y), n: 2, tone: 'ink' }, ball(pt(o.x, o.y + 1.3), pt(b.x, b.y - 1), 2, { tone: 'khaki' })] } }); }
      const oc = pc.openClose; if (oc) P({ id: 'pc-open', group: G, code: 'OC', name: 'Open and close', tag: 'Footwork', caption: oc.rule, lock: 'Never rest on the line', steps: oc.beats.map(b => ({ h: b.name, t: b.text })), sections: [{ h: 'Read the ball', lines: oc.readTheBall.map(r => `${r.see}: ${r.do}`) }], read: oc.readTheBall }); }
    const dd = pack.depth_drill; if (dd) { const cs = dd.ladder.map(l => l.cell); P({ id: 'dd-1', group: 'Cross-Court', code: 'DD', name: 'Depth ladder', tag: 'Both start at 15', caption: dd.idea, lock: cs.join(' → '), isNew: true, cells: cs, path: cs.join(' → '), hits: Object.fromEntries(cs.map((c, i) => [c, String(i + 1)])), steps: dd.ladder.map(l => ({ h: 'Cell ' + l.cell, t: l.text })), sections: [{ h: 'Run it', lines: dd.run }, { h: 'Level up', lines: dd.levelUp }, { h: 'Checkpoints', lines: dd.checkpoints }],
      diagram: { view: 'kitchen', grid: true, items: [...cs.map((c, i) => ({ k: 'cell', n: c, label: String(i + 1) })), player(pt(18, 30.2), 'N', 'open')] } }); }
  }
  ENGINE.forEach(([name, state, need, lens, beats], i) => base.push({ id: 'en-' + (i + 1), group: 'The calls', code: 'L' + (i + 1), name, tag: 'Decision engine', caption: beats || '', lock: name, sections: [], cells: [],
    steps: [{ h: 'Legal from', t: state }, { h: 'Need', t: need }, { h: 'Lens', t: lens }] }));
  groups = [...new Set(base.map(p => p.group))];
}
export let lefty = false;
export const setLefty = v => { lefty = v; };
const flipHits = o => o && Object.fromEntries(Object.entries(o).map(([n, v]) => [mirrorCell(+n), v]));
function flip(p) {
  if (!p.handed) return p;
  const nums = s => String(s).replace(/\b(1[0-5]|[1-9])\b/g, n => mirrorCell(+n));
  return { ...p, name: swapWords(p.name), tag: swapWords(p.tag), caption: swapWords(p.caption || ''), lock: swapWords(p.lock || ''), side: p.side && (p.side === 'L' ? 'R' : 'L'), photo: null, path: p.path && nums(swapWords(p.path)), hits: flipHits(p.hits), from: flipHits(p.from), cells: p.cells?.map(mirrorCell),
    steps: p.steps.map(s => ({ ...s, h: /^Cell /.test(s.h) ? nums(s.h) : s.h, tag: s.tag && nums(s.tag), sub: s.sub && swapWords(s.sub), t: swapWords(s.t || '') })), diagram: p.diagram && mirrorDiagram(p.diagram) };
}
const fromBoard = b => ({ id: 'bd-' + b.id, group: 'My diagrams', code: b.data.code || 'MY', name: b.name, tag: 'My diagram', caption: b.data.note || '', lock: b.data.lock || '', steps: (b.data.steps || []).map(t => ({ h: '', t })), sections: [], cells: b.data.diagram.items.filter(i => i.k === 'cell').map(i => i.n), diagram: b.data.diagram });
export const plays = () => [...list('board').map(fromBoard), ...base.map(p => lefty ? flip(p) : p)];
export const playGroups = () => [...(list('board').length ? ['My diagrams'] : []), ...groups];
export function playById(id) {
  if (!id) return null;
  if (id.startsWith('bd-')) { const b = get(id.slice(3)); return b ? fromBoard(b) : null; }
  const p = base.find(q => q.id === id); return p ? (lefty ? flip(p) : p) : null;
}
/** Put the accent on the back half of a name, the way the printed guides do. */
export function accent(s) {
  if (/\*/.test(s)) return s;
  const w = String(s).split(' '); if (w.length < 2) return `*${s}*`;
  const k = Math.ceil(w.length / 2); return w.slice(0, k).join(' ') + ' *' + w.slice(k).join(' ') + '*';
}
/** Lock lines are written "a · b · c": the last part gets the accent. */
export function accentLock(s) { if (!s || /\*/.test(s)) return s || ''; const p = s.split(' · '); if (p.length < 2) return accent(s); return p.slice(0, -1).join(' · ') + ' · *' + p.at(-1) + '*'; }
