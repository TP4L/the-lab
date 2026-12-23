import { h, put, btn, dialog, field, text, check, toast, icon, download, setSaver, debounce } from './ui.js';
import * as store from './store.js';
import { loadFonts } from './gfx.js';
import { build, setLefty, lefty } from './content.js';
import { home, playbook, playView, importPack } from './playbook.js';
import { boardList, boardEdit } from './board.js';
import { freezeList, clipView, stillEdit } from './freeze.js';
import { sheetList, sheetEdit } from './calls.js';
import { deckList, deckEdit } from './cards.js';
import { guideList, guideEdit } from './studio.js';
import { buildFix, fixList, fixView } from './fixit.js';
import { sessionList, sessionEdit } from './session.js';

const VIEWS = { home: ['Home', 'home', home], playbook: ['Playbook', 'book', playbook, playView], fix: ['Fix it', 'fix', fixList, fixView], board: ['Board', 'board', boardList, boardEdit, 'board'], freeze: ['Freeze', 'freeze', freezeList, stillEdit, 'still'],
  calls: ['Calls', 'calls', sheetList, sheetEdit, 'sheet'], cards: ['Cards', 'cards', deckList, deckEdit, 'deck'], studio: ['Studio', 'studio', guideList, guideEdit, 'guide'], session: ['Sessions', 'session', sessionList, sessionEdit, 'session'] };
const main = document.getElementById('main'), nav = document.getElementById('nav');
let leave = null, here = '', assessment = false;

function route() {
  const raw = location.hash.slice(1), cut = raw.indexOf('-'), view = VIEWS[cut < 0 ? raw : raw.slice(0, cut)] ? (cut < 0 ? raw : raw.slice(0, cut)) : 'home', id = cut < 0 ? '' : raw.slice(cut + 1), [, , listView, editView, type] = VIEWS[view];
  leave?.(); leave = null; here = view + (id ? '-' + id : '');
  document.querySelectorAll('dialog').forEach(d => d.remove());
  put(nav, Object.entries(VIEWS).map(([k, [l, ic]]) => h('a', { href: '#' + k, 'aria-current': k === view ? 'page' : null }, icon(ic, 22), l)));
  nav.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  main.replaceChildren();
  try {
    if (!id) listView(main); else if (view === 'freeze' && id === 'clip') leave = clipView(main); else if (type) { const it = store.get(id); if (it?.type === type) leave = editView(main, it); else { listView(main); toast('That item is not on this device.'); } } else leave = editView?.(main, id);
  } catch (e) { console.error(e); put(main, h('section', { class: 'notice' }, h('b', {}, 'This page hit a problem.'), h('p', {}, e.message), btn('Go home', () => { location.hash = 'home'; }))); }
  scrollTo(0, 0);
}
function settings() {
  dialog('Settings and backup', () => [
    field('Line under THE LAB on every page', text(store.setting('byline', store.packByline()), debounce(v => store.setSetting('byline', v), 300), { id: 'set-by' })),
    check('Left-handed: mirror every play', lefty, async v => { setLefty(v); await store.setSetting('lefty', v); route(); }),
    h('h3', {}, 'Your work'), h('p', {}, store.status.cloud ? 'Saved to your Claude account and on this device.' : store.status.local ? 'Saved on this device only. Save a backup to move it or keep it safe.' : 'This browser is not keeping data. Save a backup before you close the page.'), store.status.error && h('p', { class: 'flag' }, 'Sync problem: ' + store.status.error),
    h('div', { class: 'row' }, btn('Save a backup', async () => { await download(await store.backup(), `lab-backup-${new Date().toLocaleDateString('en-CA')}.json`); }, { ic: 'save', kind: 'hot' }), btn('Load a backup or content pack', () => importPack(route), { ic: 'up' })),
    assessment && [h('h3', {}, 'Performance assessment'), h('p', {}, 'Your 15-question athlete assessment. It keeps nothing, so print or save the result.'), h('a', { href: 'content/assessment.html', target: '_blank', rel: 'noopener' }, 'Open the assessment')]]);
}
(async () => {
  document.getElementById('settings').append(icon('gear', 22)); document.getElementById('settings').addEventListener('click', settings);
  await store.init(); setLefty(store.setting('lefty', false));
  const [pack] = await Promise.all([store.loadPack(), loadFonts()]); build(pack); buildFix(pack);
  fetch('content/assessment.html', { method: 'HEAD' }).then(r => { assessment = r.ok; }).catch(() => {});
  document.getElementById('boot')?.remove(); addEventListener('hashchange', route); route();
  store.onChange(debounce(() => { if (here === 'home' && !document.querySelector('dialog')) home(main); }, 200));
  if (window.claude?.use) { claude.use('downloads').then(d => d && setSaver(d)).catch(() => {}); Promise.all([claude.use('db').catch(() => null), claude.use('assets').catch(() => null)]).then(([db, as]) => store.connect(db, as)); }
  else if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
