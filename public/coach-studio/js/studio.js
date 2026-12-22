// Design studio: LAB pages and posts from templates, one page or a whole guide.
import { h, put, btn, field, text, area, select, debounce, clone, toast, choose, move } from './ui.js';
import { svgEl } from './gfx.js';
import { renderPage, pageFromPlay, FORMATS, KIND_NAMES, FIELDS, THEMES } from './pages.js';
import { pageHead, itemGrid, editorHead, go, saveSafe, exportPages, pickPlays, pickImage, themeField, formatField } from './common.js';
import { plays, playGroups, playById } from './content.js';

const FRESH = { cover: { kind: 'cover', title: 'Your *guide*', sub: 'What it covers', kicker: 'The Lab · Pickleball', foot: 'Drill guide' }, drill: { kind: 'drill', title: 'New *drill*', sub: 'One line on what it is', steps: 'First ball | Where it goes and why\nSecond ball | What changes', lock: 'First · second' }, text: { kind: 'text', title: 'New *page*', sub: 'One line on what it is', body: '# Set\nWhere everyone stands\nWhat you agree before the ball\n# Run\nWhat happens first\nWhat happens next', lock: 'Say it · do it' },
  table: { kind: 'table', title: 'The *set*', sub: 'All on one page', rows: '# | Drill | Cells\n01 | Name | 14 → 1', lock: 'Know the cell · then hit it' }, poster: { kind: 'poster', title: 'Cell first, *shot second*', sub: 'Pick the spot. Then hit it.', lock: 'Cell first · shot second' }, back: { kind: 'back', lock: 'Cell first · shot second' } };
const LABELS = { kicker: 'Top line', title: 'Title', sub: 'Subtitle', foot: 'Bottom right', label: 'Page label', num: 'Number', caption: 'Picture caption', note: 'Paragraph', stepsTitle: 'Steps heading', steps: 'Steps', body: 'Sections', rows: 'Rows', lock: 'Lock in', footL: 'Footer left', footR: 'Footer right' };
const HINTS = { title: 'Put *stars* around the red words', steps: 'Heading | tag | text, one per line. The tag is optional.', body: '# starts a section. Each line below is a point.', rows: 'Columns split by |. The first row is the header.' };
const newGuide = (name, data) => ({ type: 'guide', name, data: { format: 'letter', theme: 'cream', pages: [], ...data } });
export function guideFrom(group) {
  const l = plays().filter(p => p.group === group);
  return newGuide(group + ' guide', { pages: [{ kind: 'cover', kicker: 'The Lab · Pickleball', title: group, sub: `${l.length} pages · mapped to the Grid`, foot: 'Drill guide' }, ...l.map(pageFromPlay), { kind: 'table', label: 'Summary', title: 'The *set*', sub: `All ${l.length} on one page`, rows: ['# | Name | Detail | Lock', ...l.map(p => `${p.code} | ${p.name} | ${p.path || p.tag} | ${p.lock || ''}`)].join('\n'), lock: 'Know the cell · then hit it' }, { kind: 'back', lock: 'Cell first · shot second' }] });
}
export function guideList(root) {
  const start = async i => { await saveSafe(i); go('studio', i.id); };
  const draw = () => put(root, pageHead('Design studio', 'Guides, handouts, posters and posts in the LAB look. Type the words; the layout takes care of itself.',
    btn('Whole guide', async () => { const g = await choose('Build a guide from', playGroups().map(x => [x, x, `${plays().filter(p => p.group === x).length + 3} pages`])); if (g) start(guideFrom(g)); }, { ic: 'book', kind: 'hot' }),
    btn('Post or poster', async () => { const f = await choose('What size?', ['square', 'portrait', 'story', 'letter'].map(k => [k, FORMATS[k].name])); if (f) start(newGuide('New post', { format: f, theme: f === 'letter' ? 'cream' : 'black', pages: [clone(FRESH.poster)] })); }, { ic: 'image' }),
    btn('Blank page', async () => { const k = await choose('Start with', Object.entries(KIND_NAMES).map(([v, l]) => [v, l])); if (k) start(newGuide('New design', { pages: [clone(FRESH[k])] })); }, { ic: 'plus' })),
    itemGrid('guide', draw, 'No designs yet. "Whole guide" turns any part of the playbook into a print-ready book.'));
  draw();
}
export function guideEdit(root, item) {
  item = clone(item); const d = item.data; let at = 0; const soon = debounce(() => saveSafe(item), 500), strip = h('div', { class: 'strip pages' }), stage = h('div', { class: 'paper-stage' }), side = h('div', { class: 'inspect' });
  const pg = (p, i) => renderPage(p, d.format, d.theme, i + 1), refresh = debounce(() => drawStrip(), 400);
  const paint = () => { const p = d.pages[at]; put(stage, p ? svgEl(pg(p, at), `Page ${at + 1}: ${p.title || p.kind}`) : h('p', { class: 'empty' }, 'Add a page to begin.')); };
  const drawStrip = () => put(strip, d.pages.map((p, i) => h('button', { type: 'button', 'aria-pressed': String(i === at), 'aria-label': `Page ${i + 1}`, onclick: () => { at = i; all(); } }, svgEl(pg(p, i)), h('span', {}, i + 1))), btn('Add', addPage, { ic: 'plus' }));
  async function addPage() { const k = await choose('Add a page', [['*play', 'From the playbook', 'Drills, patterns, phases, your diagrams'], ...Object.entries(KIND_NAMES).map(([v, l]) => [v, l])]); if (!k) return; let add = k === '*play' ? (await pickPlays())?.map(pageFromPlay) : [clone(FRESH[k])]; if (!add?.length) return; d.pages.splice(at + 1, 0, ...add); at = Math.min(at + 1, d.pages.length - 1); soon(); all(); }
  function form() { const p = d.pages[at]; const up = (k, v) => { p[k] = v; soon(); paint(); refresh(); };
    put(side, h('div', { class: 'cols2' }, formatField(d, () => { soon(); all(); }), themeField(d, () => { soon(); all(); })), p && [field('Page type', select(p.kind, Object.entries(KIND_NAMES), v => { p.kind = v; soon(); all(); })), p.kind !== 'cover' && p.kind !== 'back' && field("This page's look", select(p.theme || '', [['', 'Same as the rest'], ...Object.entries(THEMES).map(([k, v]) => [k, v.name])], v => up('theme', v || undefined))),
      FIELDS[p.kind].map(k => { if (k === 'board') return null;
        if (k === 'play') { const q = playById(p.play); return h('div', { class: 'field' }, h('span', {}, 'Diagram'), h('div', { class: 'row' }, btn(q ? q.name : 'Choose a play', async () => { const x = (await pickPlays({ many: false, title: 'Choose a diagram', filter: v => v.diagram || v.hits }))?.[0]; if (x) { p.play = x.id; soon(); all(); } }, { ic: 'board' }), q && btn('', () => { delete p.play; soon(); all(); }, { ic: 'x', title: 'Remove the diagram', kind: 'quiet' }))); }
        if (k === 'image') return h('div', { class: 'field' }, h('span', {}, 'Picture'), h('div', { class: 'row' }, btn(p.image ? 'Change it' : 'Choose a picture', async () => { const x = await pickImage(); if (x) { p.image = x.ref; soon(); all(); } }, { ic: 'image' }), p.image && btn('', () => { p.image = null; soon(); all(); }, { ic: 'x', title: 'Remove the picture', kind: 'quiet' })), p.image && [['fx', 'Slide left or right'], ['fy', 'Slide up or down']].map(([f, l]) => field(l, h('input', { type: 'range', id: 'p-' + f, min: 0, max: 1, step: .02, value: p[f] ?? .5, oninput: e => up(f, +e.target.value) }))));
        const long = { steps: 6, body: 9, rows: 8, note: 3 }[k]; return field(LABELS[k], long ? area(p[k], v => up(k, v), { id: 'p-' + k, rows: long }) : text(p[k], v => up(k, v), { id: 'p-' + k }), HINTS[k]); }),
      h('div', { class: 'row' }, btn('', () => { if (move(d.pages, at, -1)) { at--; soon(); all(); } }, { ic: 'back', title: 'Move page earlier', disabled: !at }), btn('', () => { if (move(d.pages, at, 1)) { at++; soon(); all(); } }, { ic: 'next', title: 'Move page later', disabled: at >= d.pages.length - 1 }), btn('Duplicate', () => { d.pages.splice(at + 1, 0, clone(p)); at++; soon(); all(); }, { ic: 'copy' }), btn('Delete', () => { const gone = d.pages.splice(at, 1); at = Math.max(0, at - 1); soon(); all(); toast(`Page removed: ${gone[0].title || KIND_NAMES[gone[0].kind]}`.replace(/\*/g, '')); }, { ic: 'trash' }))]); }
  const all = () => { drawStrip(); paint(); form(); };
  put(root, editorHead(item, 'studio', soon, btn('Export', async () => { const f = FORMATS[d.format] || FORMATS.letter; const w = d.pages.length > 1 ? await choose('Which pages?', [['all', `All ${d.pages.length} pages`], ['one', `Only page ${at + 1}`]]) : 'all'; if (w) exportPages(item.name + (w === 'one' ? '-p' + (at + 1) : ''), w === 'one' ? [pg(d.pages[at], at)] : d.pages.map(pg), { inches: f.inches, px: f.px }); }, { ic: 'save', kind: 'hot' })), strip, h('div', { class: 'editor' }, stage, side));
  all(); return () => soon.flush();
}
