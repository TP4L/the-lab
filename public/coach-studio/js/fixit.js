// Fix it: what you heard -> one change to test -> a picture for the player.
import { h, put, btn, select, field, text, area, dialog, toast, download, slug, choose, clone } from './ui.js';
import * as store from './store.js';
import { C, rect, txt, img, block, headline, svgEl, show, pngOf } from './gfx.js';
import { court } from './court.js';
import { pageHead, go, saveSafe, when } from './common.js';

let F = null, words = new Map();
export function buildFix(pack) {
  F = pack?.fixit || null; words = new Map(); if (!F) return;
  const cat = Object.fromEntries(F.cats.map(c => [c.id, c]));
  for (const s of F.items) { const c = cat[s.cat]; words.set(s, [[4, s.words + ' ' + (s.phrase || '')], [3, s.title], [1.5, [s.observe, c.name, c.tags.join(' ')].join(' ')]].map(([w, t]) => [w, new Set(toks(t))])); }
}
const STOP = new Set('a an and are as at be but by do does for from get gets had has have he her his i im in is it its me my not of on or our she so still that the their them then they this to up was we when with you your wont dont cant didnt keep just really'.split(' '));
const stem = w => w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w.replace(/s$/, '');
const toks = s => String(s).toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w)).map(stem);
const catOf = id => F.cats.find(c => c.id === id), sitOf = id => F.items.find(s => s.id === id), famName = id => F.families.find(f => f.id === id)?.name || '';
const inBranch = (cat, k) => F.items.filter(s => s.cat === cat && s.branch === k);
const heard = s => s.words || s.title;
const quote = s => `“${s}”`;

const FAMS = ['court', 'design', 'coach', 'ready'];
let q = '', fam = '';
const inFam = f => fam ? f === fam : FAMS.includes(f);
export function search(str, all = false) {
  const t = [...new Set(toks(str))]; if (!F || !t.length) return { phrases: [], items: [] };
  const share = list => t.filter(w => list.some(x => x === w || (w.length > 3 && x.startsWith(w)))).length / t.length;
  const phrases = F.phrases.filter(p => p.hits.length).map(p => [share(toks(p.phrase)), p]).filter(x => x[0] >= .6).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const has = (set, w) => set.has(w) || (w.length > 3 && [...set].some(x => x.startsWith(w)));
  const rare = t.map(w => Math.log(1 + F.items.length / (1 + F.items.filter(s => words.get(s).some(([, set]) => has(set, w))).length))); // uncommon words count for more
  const items = F.items.filter(s => all || inFam(s.fam)).map(s => { let n = 0, hit = 0; for (const [i, w] of t.entries()) { const best = Math.max(0, ...words.get(s).map(([k, set]) => has(set, w) ? k : 0)); n += best * rare[i]; hit += best > 0; } return [hit / t.length >= .34 ? n * hit / t.length : 0, s]; })
    .filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 30).map(x => x[1]);
  return { phrases, items };
}
const option = (title, sub, id) => h('button', { type: 'button', class: 'fx-opt', onclick: () => go('fix', id) }, h('b', {}, title), sub && h('span', {}, sub));
const sitOption = s => s.words ? option(quote(s.words), s.title, s.id) : option(s.title, null, s.id);
const branchOption = (c, b, says) => { const l = inBranch(c.id, b.k); return option(b.obs, says && quote(says), l.length === 1 ? l[0].id : `${c.id}-${b.k}`); };

export function fixList(root) {
  if (!F) return put(root, pageHead('Fix it'), h('section', { class: 'notice' }, h('b', {}, 'Your situations are not loaded on this device.'), h('p', {}, 'Load your latest content pack from Settings and they appear here.')));
  const box = h('div', {}), input = h('input', { type: 'search', id: 'fx-q', value: q, placeholder: 'Type what they said, or what you saw', 'aria-label': 'What did you hear?', oninput: e => { q = e.target.value; draw(); } });
  const chips = skip => h('section', {}, h('h2', {}, skip ? 'You also hear' : 'Common ones'), h('div', { class: 'fx-chips' }, F.phrases.filter(p => p.hits.length && p !== skip).map(p => btn(p.phrase, () => { q = input.value = p.phrase; draw(); scrollTo(0, 0); }))));
  function draw() {
    if (!toks(q).length) return put(box, chips(), h('section', {}, h('h2', {}, 'Browse'), F.cats.filter(c => inFam(c.fam)).map((c, i, a) => [c.fam !== a[i - 1]?.fam && h('h3', {}, famName(c.fam)), h('details', { class: 'fx-cat' }, h('summary', {}, h('b', {}, c.name), h('span', {}, c.q)), h('div', { class: 'fx-opts' }, c.branches.map(b => { const l = inBranch(c.id, b.k); return l.length ? l.map(sitOption) : branchOption(c, b); })))])));
    const r = search(q), top = r.phrases[0], shown = new Set();
    put(box, top && h('section', {}, h('h2', {}, quote(top.phrase)), h('p', {}, 'Which one sounds like it?'), h('div', { class: 'fx-opts' }, top.hits.map(x => { const c = catOf(x.cat); inBranch(x.cat, x.k).forEach(s => shown.add(s)); return branchOption(c, c.branches.find(b => b.k === x.k), x.says); }))),
      (l => l.length ? h('section', {}, h('h2', {}, top ? 'Also close' : 'Closest matches'), h('div', { class: 'fx-opts' }, l.slice(0, top ? 6 : 30).map(sitOption))) : !top && h('p', { class: 'empty' }, 'Nothing matches those words. Try fewer words, or one of these.'))(r.items.filter(s => !shown.has(s))), chips(top));
  }
  put(root, pageHead('What did you hear?'), h('div', { class: 'row filters' }, input, select(fam, [['', 'All pickleball'], ...[...FAMS, ...F.families.map(f => f.id).filter(i => !FAMS.includes(i))].map(i => [i, famName(i)])], v => { fam = v; draw(); }, { 'aria-label': 'Area' })), box);
  draw();
}

const line = (label, body, hot) => h('div', { class: 'fx-line' + (hot ? ' hot' : '') }, h('b', {}, label), h('div', {}, body));
const more = (title, ...kids) => h('details', { class: 'fx-more' }, h('summary', {}, title), kids);
const back = () => btn('', () => go('fix'), { ic: 'back', title: 'Back to Fix it', kind: 'quiet' });
export function fixView(root, id) {
  const s = F && sitOf(id); if (s) return situation(root, s);
  const [cid, k] = id.split('-'), c = F && catOf(cid); if (!c) { go('fix'); return; }
  const b = c.branches.find(x => x.k === k), close = b ? inBranch(cid, k) : [];
  const switches = c.sw.length > 0 && h('section', {}, h('h3', {}, 'Look somewhere else'), h('div', { class: 'fx-opts' }, c.sw.map(x => option(catOf(x.to).name, x.when[0].toUpperCase() + x.when.slice(1), x.to))));
  put(root, h('header', { class: 'ed-head' }, back(), h('h1', { class: 'name' }, b ? b.obs : c.name)), h('p', { class: 'lead' }, c.q),
    b && h('section', { class: 'fx-card' }, h('h2', {}, 'Change one thing'), h('p', {}, b.cmp)), b && line('Then', b.dec), b && line('Later', c.later),
    b && h('div', { class: 'row fx-acts' }, btn('Add to session', () => addSession({ name: b.obs, note: b.cmp, cue: '' }), { ic: 'plus', kind: 'hot' })), b && proposed(),
    close.length > 0 && h('section', {}, h('h3', {}, 'Closer matches'), h('div', { class: 'fx-opts' }, close.map(sitOption))),
    h('section', {}, h('h3', {}, b ? `Other signs of this: ${c.name}` : 'Which one do you see?'), h('div', { class: 'fx-opts' }, c.branches.filter(x => x !== b).map(x => branchOption(c, x)))), switches);
}
const proposed = flagged => h('p', { class: 'flag' }, (flagged ? 'Unconfirmed · ' : '') + 'Proposed in your files, not a proven result');
const named = s => s.replace(/\b([A-Z]{2}\d\d)(?:[- ](?:branch )?([ABC])\b)?/g, (m, id, k) => { const c = catOf(id); return c ? `“${k ? c.branches.find(b => b.k === k).obs : c.name}”` : id.startsWith('CG') ? 'A Contact category' : m; });
function situation(root, s) {
  const c = catOf(s.cat), sw = s.swTo && sitOf(s.swTo);
  put(root, h('header', { class: 'ed-head' }, back(), h('h1', { class: 'name' }, s.title)), s.words && h('p', { class: 'lead' }, quote(s.words)), h('p', {}, s.explain),
    h('section', { class: 'fx-card' }, h('h2', {}, 'Change one thing'), h('p', {}, s.compare), s.pics && h('div', { class: 'fx-pics' }, s.pics.map(p => h('figure', {}, svgEl(court(p.diagram, 300), `${p.see}: ${p.call}`), h('figcaption', {}, p.see, h('b', {}, p.call)))))),
    line('Keep going if', s.cont), line('Switch if', [s.sw, sw && h('a', { href: '#fix-' + sw.id }, 'Go there: ' + sw.title)], true),
    h('div', { class: 'row fx-acts' }, btn('Send to player', () => send(s), { ic: 'up', kind: 'hot' }), btn('Add to session', () => addSession({ name: s.title, note: s.compare, cue: s.cont }), { ic: 'plus' })), proposed(s.review),
    more('What you see and what you know', h('p', {}, h('b', {}, 'You see: '), s.observe), h('p', {}, h('b', {}, 'Start from: '), s.known), h('p', {}, h('b', {}, 'It might be something else: '), s.alt)),
    more('Try it live', h('p', {}, s.live), h('p', {}, h('b', {}, 'Later: '), s.later)),
    more('Drills that fit', h('p', {}, s.fit), s.acts.map(a => F.drills[a]).filter(Boolean).map(d => h('p', {}, h('b', {}, d.name + '. '), [d.setup, d.how].filter(Boolean).join(' ')))),
    more('Also check', s.review && h('p', {}, h('b', {}, 'Why it is unconfirmed: '), named(s.review)), h('div', { class: 'fx-opts' }, s.links.map(l => option(catOf(l.cat).name, l.why, l.cat)), option(c.name, c.q, c.id))),
    h('p', {}, h('small', {}, 'Source: ' + s.cites.map(x => Array.isArray(x) ? x.join(' ') : `${x.path.split('/').pop().replace(/\.\w+$/, '').replace(/_/g, ' ')}, ${x.locator}`).join(' · '))));
}
async function addSession(b) {
  const have = store.list('session'), to = have.length ? await choose('Which session?', [['new', 'Start a new one'], ...have.map(i => [i.id, i.name, when(i.updated)])]) : 'new'; if (!to) return;
  const it = to === 'new' ? { type: 'session', name: 'New session', data: { title: 'Session', blocks: [] } } : clone(store.get(to));
  it.data.blocks.push({ mins: 8, ...b }); await saveSafe(it); toast(`Added to ${it.name}`); go('session', it.id);
}

/** The player's page: one task, one read, one self-check. */
export function playerPage({ from, title, task, read, check }) {
  const W = 612, X = 48, w = W - 2 * X, out = [img('brand:ring.webp', X, 48, 132, 132)]; let y = 218;
  if (from) { out.push(txt(X, y + 14, 'From ' + from, { z: 20, fill: C.khaki })); y += 32; }
  const hd = headline(X, y, w, title || '', { z: 68, max: 3, fill: C.cream }); out.push(...hd.nodes); y += hd.h + 38;
  [['Do this', task], ['Look for this', read], ['Ask yourself', check]].filter(r => r[1]).forEach(([t, s], i) => {
    out.push(txt(X, y + 47, i + 1, { f: 'anton', z: 56, fill: '#e0523a' }), txt(X + 66, y + 24, t, { f: 'anton', z: 29, fill: C.cream }));
    const b = block(X + 66, y + 40, w - 66, s, { z: 23, lh: 1.42, fill: C.cream }); out.push(...b.nodes); y += Math.max(76, 40 + b.h) + 32; });
  const H = Math.max(765, y + 24); return { w: W, h: H, nodes: [rect(0, 0, W, H, { fill: C.black }), ...out] };
}
const coachName = () => { const n = store.packByline().split(' · ')[0].toLowerCase(); return store.setting('coach', n && n.length < 14 && !n.includes(' ') ? 'Coach ' + n[0].toUpperCase() + n.slice(1) : 'your coach'); };
function send(s) {
  const d = { from: coachName(), title: s.playerTitle || heard(s), ...s.athlete }, svg = svgEl(playerPage(d), 'What your player will see'), re = k => v => { d[k] = v; show(svg, playerPage(d)); };
  const name = () => `lab-${slug(d.title)}.png`; let busy = false;
  const make = fn => async () => { if (busy) return; busy = true; try { await store.setSetting('coach', d.from); await fn(await pngOf(playerPage(d), 1224)); } catch (e) { if (e?.name !== 'AbortError') toast('Could not make the picture: ' + e.message); } busy = false; };
  const canShare = (() => { try { return !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }); } catch { return false; } })();
  dialog('Send to player', () => [h('div', { class: 'fx-send' }, svg), h('div', { class: 'row fx-acts' },
    canShare && btn('Share', make(async b => { try { await navigator.share({ files: [new File([b], name(), { type: 'image/png' })] }); } catch (e) { if (e?.name === 'AbortError') return; await download(b, name()); } }), { ic: 'up', kind: 'hot' }),
    btn('Save picture', make(async b => { await download(b, name()); }), { ic: 'save', kind: canShare ? '' : 'hot' })),
    h('details', { class: 'fx-more' }, h('summary', {}, 'Change the words'), field('Headline', text(d.title, re('title'), { id: 'fx-title' })), field('Do this', area(d.task, re('task'), { rows: 3 })), field('Look for this', area(d.read, re('read'), { rows: 3 })), field('Ask yourself', area(d.check, re('check'), { rows: 2 })), field('From', text(d.from, re('from'))))]);
}
