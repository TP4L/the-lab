// Cue cards: build decks, print both sides, or flip them courtside.
import { h, put, btn, field, text, area, debounce, clone, toast, dialog, choose, move } from './ui.js';
import { svgEl } from './gfx.js';
import { cellName } from './court.js';
import { cardFront, cardBack, cardPages, CARD_SIZES } from './pages.js';
import { pageHead, itemGrid, editorHead, go, saveSafe, exportPages, pickPlays, cardFromPlay } from './common.js';
import { plays, playGroups } from './content.js';

export function deckList(root) {
  const make = async (name, cards) => { const i = { type: 'deck', name, data: { cards } }; await saveSafe(i); go('cards', i.id); };
  const draw = () => put(root, pageHead('Cue cards', 'One cue a card. Print them double-sided, or flip through them on court.',
    btn('Make a deck', async () => { const read = plays().find(p => p.read)?.read, k = await choose('Make a deck from', [...playGroups().map(g => [g, g, `${plays().filter(p => p.group === g && !p.variant).length} cards`]), ...(read ? [['*read', 'Read the ball', `${read.length} cards · what you see, what you do`]] : []), ['*quiz', 'Cell quiz', '15 cards · name the cell'], ['*blank', 'Blank deck', 'Write your own']]);
      if (!k) return; if (k === '*blank') make('New deck', [{ front: 'Your cue', back: 'What it means', tag: 'The LAB' }]); else if (k === '*quiz') make('Cell quiz', Array.from({ length: 15 }, (_, i) => ({ front: 'Name the cell', tag: 'The Grid', quiz: i + 1, back: `Number | ${i + 1}\nName | ${cellName(i + 1)}`, lock: 'Cell first · shot second' }))); else if (k === '*read') make('Read the ball', read.map(r => ({ front: r.see, tag: 'Read the ball', back: `Do | ${r.do}\nFeet | ${r.feet}`, lock: 'Never rest on the line' }))); else make(k, plays().filter(p => p.group === k && !p.variant).map(cardFromPlay)); }, { ic: 'plus', kind: 'hot' }),
    btn('Pick the plays', async () => { const p = await pickPlays(); if (p) make('My deck', p.map(cardFromPlay)); }, { ic: 'book' })),
    itemGrid('deck', draw, 'No decks yet. Make one from any part of the playbook in one tap.'));
  draw();
}
export function deckEdit(root, item) {
  item = clone(item); const d = item.data; let at = 0, back = false, size = d.size || '4'; const soon = debounce(() => saveSafe(item), 400);
  const strip = h('div', { class: 'strip cards' }), stage = h('div', { class: 'cardstage' }), side = h('div', { class: 'inspect' });
  const refresh = debounce(() => { drawStrip(); }, 350);
  const drawStrip = () => put(strip, d.cards.map((c, i) => h('button', { type: 'button', 'aria-pressed': String(i === at), 'aria-label': `Card ${i + 1}: ${c.front}`, onclick: () => { at = i; draw(); } }, svgEl(cardFront(c)))), btn('Add', () => { d.cards.splice(at + 1, 0, { front: 'Your cue', back: 'What it means', tag: 'The LAB' }); at = Math.min(at + 1, d.cards.length - 1); soon(); draw(); }, { ic: 'plus' }));
  const face = () => { const c = d.cards[at]; put(stage, c ? h('button', { type: 'button', class: 'flip', 'aria-label': 'Flip the card', onclick: () => { back = !back; face(); } }, svgEl(back ? cardBack(c) : cardFront(c), back ? 'Back' : 'Front')) : null, c && h('small', {}, `${at + 1} of ${d.cards.length} · ${back ? 'back' : 'front'} · tap to flip`)); };
  function draw() { drawStrip(); face(); const c = d.cards[at], up = (k, v) => { c[k] = v; soon(); face(); refresh(); };
    put(side, c ? [field('Front', area(c.front, v => up('front', v), { id: 'k-front', rows: 2, onfocus: () => { back = false; face(); } }), 'Put *stars* around the red words'), field('Small line', text(c.sub, v => up('sub', v), { id: 'k-sub' })), field('Back', area(c.back, v => up('back', v), { id: 'k-back', rows: 6, onfocus: () => { back = true; face(); } }), 'Heading | text, one per line'), field('Lock in', text(c.lock, v => up('lock', v), { id: 'k-lock' })), field('Top strip', text(c.tag, v => up('tag', v), { id: 'k-tag' })),
      h('div', { class: 'row' }, btn(c.play ? 'Change the diagram' : 'Add a diagram', async () => { const p = (await pickPlays({ many: false, title: 'Diagram for this card', filter: q => q.hits || q.diagram }))?.[0]; if (p) { up('play', p.id); draw(); } }, { ic: 'board' }), c.play && btn('No diagram', () => { delete c.play; up('sub', c.sub); draw(); })),
      h('div', { class: 'row' }, btn('', () => { if (move(d.cards, at, -1)) { at--; soon(); draw(); } }, { ic: 'back', title: 'Move earlier', disabled: !at }), btn('', () => { if (move(d.cards, at, 1)) { at++; soon(); draw(); } }, { ic: 'next', title: 'Move later', disabled: at >= d.cards.length - 1 }), btn('Delete card', () => { d.cards.splice(at, 1); at = Math.max(0, at - 1); soon(); draw(); }, { ic: 'trash' }))] : h('p', { class: 'empty' }, 'This deck is empty. Add a card to begin.')); }
  put(root, editorHead(item, 'cards', soon, btn('Run the deck', () => d.cards.length ? run(item) : toast('Add a card first.'), { ic: 'play' }), btn('Export', async () => { const k = await choose('Print size', Object.entries(CARD_SIZES).map(([v, s]) => [v, s.name, 'Backs line up for double-sided printing']).concat([['single', 'Single card pictures', 'One PNG per front']])); if (!k) return; if (k === 'single') return exportPages(item.name, d.cards.map(c => cardFront(c)), { pdf: false, px: 1000 }); size = d.size = k; soon(); exportPages(item.name, cardPages(d.cards, size), { png: false }); }, { ic: 'save', kind: 'hot' })), strip, h('div', { class: 'editor' }, stage, side));
  draw(); return () => { soon.flush(); };
}
function run(item) {
  let order = item.data.cards.map((_, i) => i), at = 0, back = false;
  dialog(item.name, () => {
    const box = h('div', { class: 'runner' }), n = order.length;
    const step = k => { at = (at + k + n) % n; back = false; draw(); }, flip = () => { back = !back; draw(); };
    const draw = () => { const c = item.data.cards[order[at]]; const had = box.contains(document.activeElement); put(box, h('button', { type: 'button', class: 'flip', 'aria-label': 'Flip', onclick: () => { if (!swiped) flip(); } }, svgEl(back ? cardBack(c) : cardFront(c), back ? c.back : c.front)), h('div', { class: 'row center' }, btn('', () => step(-1), { ic: 'back', title: 'Previous card', kind: 'big' }), h('b', {}, `${at + 1} / ${n}`), btn('', () => step(1), { ic: 'next', title: 'Next card', kind: 'big hot' }), btn('Shuffle', () => { for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } at = 0; back = false; draw(); }, { ic: 'shuffle' }))); if (had) box.querySelector('.flip').focus(); };
    let x0 = null, swiped = false; box.addEventListener('pointerdown', e => { x0 = e.clientX; swiped = false; }); box.addEventListener('pointerup', e => { if (x0 != null && Math.abs(e.clientX - x0) > 50) { swiped = true; step(e.clientX < x0 ? 1 : -1); } x0 = null; });
    box.addEventListener('keydown', e => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }); draw(); return box;
  }, { wide: true });
}
