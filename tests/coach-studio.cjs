// Browser checks for public/coach-studio. Run: node tests/coach-studio.cjs [shots-dir]
// Needs Playwright (with Chromium) and ffmpeg. Checks that need your content pack are skipped without it.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '../public'), HAVE_PACK = fs.existsSync(ROOT + '/coach-studio/content/lab-pack.json'), SHOTS = process.argv[2], TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-'));
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const ok = (c, m) => { if (!c) throw new Error(m); };
const server = http.createServer((q, r) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html'; fs.readFile(p, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(e ? '' : b); }); });
const shot = (p, n, full = true) => SHOTS && p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: full });
const drag = async (p, sel, from, to) => { await p.locator(sel).scrollIntoViewIfNeeded(); const b = await p.locator(sel).boundingBox(), at = q => [b.x + b.width * q[0], b.y + b.height * q[1]]; await p.mouse.move(...at(from)); await p.mouse.down(); await p.mouse.move(...at(to), { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(80); };
const saved = async (p, act, name) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 25000 }), act()]); const f = path.join(TMP, name || d.suggestedFilename()); await d.saveAs(f); return f; };
const count = (p, type) => p.evaluate(async t => (await import('./js/store.js')).list(t).length, type);
const item = (p, type) => p.evaluate(async t => (await import('./js/store.js')).list(t)[0], type);
const wide = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

const jobs = {
  async 'board: draw, undo, play, reload, export'(p) {
    await p.goto('#board'); await p.click('text=Full court'); await p.waitForSelector('svg.stage');
    await p.click('.tools button:has-text("Ball")'); await drag(p, 'svg.stage', [.7, .7], [.2, .3]); await drag(p, 'svg.stage', [.2, .3], [.6, .8]);
    await p.waitForTimeout(700); const n = (await item(p, 'board')).data.diagram.items.length; ok(n === 6, 'expected 6 items, got ' + n);
    await p.click('[title=Undo]'); await p.waitForTimeout(700); ok((await item(p, 'board')).data.diagram.items.length === 5, 'undo'); await p.click('[title=Redo]');
    await p.click('button:text-is("Play")'); await p.waitForTimeout(500); await shot(p, 'board'); await p.waitForSelector('button:text-is("Play")', { timeout: 6000 });
    await p.click('text=Flip sides'); await p.waitForTimeout(700); await p.reload(); await p.waitForSelector('svg.stage'); ok((await item(p, 'board')).data.diagram.items.length === 6, 'reload lost work');
    await p.click('button:text-is("Export")'); const f = await saved(p, () => p.click('.choices button:has-text("One picture")'), 'board.png'); ok(fs.statSync(f).size > 5000, 'board png empty'); ok(await wide(p) <= 0, 'sideways scroll');
  },
  async 'freeze: clip to marked-up still'(p) {
    const clip = path.join(TMP, 'clip.webm'); execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=2', '-c:v', 'libvpx', '-g', '10', clip]);
    await p.goto('#freeze'); const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Open a clip')]); await c.setFiles(clip); await p.waitForSelector('video'); await p.waitForFunction(() => document.querySelector('video').readyState > 1);
    const t = () => p.evaluate(() => document.querySelector('video').currentTime), t0 = await t(); await p.click('[title="Forward one second"]'); await p.waitForTimeout(300); await p.click('[title="Forward one frame"]'); await p.waitForTimeout(300); const dt = await t() - t0; ok(Math.abs(dt - 1.033) < .02, 'step ' + dt);
    await p.click('text=Freeze this frame'); await p.waitForSelector('.strip button'); await shot(p, 'clip'); await p.click('.strip button'); await p.waitForSelector('svg.stage');
    await drag(p, 'svg.stage', [.1, .8], [.4, .4]); for (const [n, a, b] of [['Spotlight', [.7, .4], [.82, .65]], ['Angle', [.3, .85], [.45, .85]], ['Pen', [.05, .1], [.3, .2]], ['Number', [.9, .2], [.9, .2]], ['H·T·B read', [.55, .05], [.55, .05]]]) { await p.click(`.tools button:has-text("${n}")`); await drag(p, 'svg.stage', a, b); }
    await p.click('.tools button:has-text("15-cell grid")'); await drag(p, 'svg.stage', [.3, .5], [.2, .45]); await p.click('.cells button:nth-child(14)'); await p.waitForTimeout(700);
    const m = (await item(p, 'still')).data.marks; ok(m.length === 7, 'marks ' + m.map(x => x.k)); const g = m.find(x => x.k === 'grid'); ok(g.on[14] && g.p[0].x === 200, 'grid ' + JSON.stringify(g)); await shot(p, 'still');
    await p.click('button:text-is("Export")'); const f = await saved(p, () => p.click('.choices button:has-text("PNG")'), 'still.png'); ok(fs.statSync(f).size > 20000, 'still png'); ok(await wide(p) <= 0, 'sideways scroll');
    await p.click('text=Use it'); await p.click('.choices button:has-text("printed page")'); await p.waitForSelector('.paper-stage svg'); ok(await count(p, 'guide') === 1, 'page from still');
  },
  async 'calls: sheet, wristband, log'(p) {
    await p.goto('#calls'); await p.click('text=Match-day sheet'); await p.waitForSelector('.papers svg'); const s = (await item(p, 'sheet')).data, codes = s.sections.flatMap(x => x.rows.map(r => r.code)); ok(codes.length > 15 && new Set(codes).size === codes.length, 'codes'); await shot(p, 'sheet'); ok(await wide(p) <= 0, 'sideways scroll');
    for (const [tab, n] of [['Edit', 'calledit'], ['Call it', 'call'], ['Wristband', 'band']]) { await p.click(`.seg button:has-text("${tab}")`); await p.waitForTimeout(150); await shot(p, n); ok(await wide(p) <= 0, 'sideways scroll on ' + tab); }
    await p.click('button:text-is("Export")'); const f = await saved(p, () => p.click('.choices button:has-text("PDF")'), 'band.pdf'); ok(fs.readFileSync(f).subarray(0, 5).toString() === '%PDF-', 'pdf');
    await p.click('.seg button:has-text("Call it")'); await p.click('.callgrid button >> nth=0'); await shot(p, 'bigcall', false); await p.click('button:text-is("Worked")'); await p.waitForTimeout(600); ok((await item(p, 'sheet')).data.log.length === 1, 'log');
  },
  async 'studio and cards: PDF'(p) {
    await p.goto('#studio'); await p.click('text=Whole guide'); await p.click('.choices button:has-text("Patterns")'); await p.waitForSelector('.paper-stage svg'); await p.click('.strip button:nth-child(2)'); await p.waitForTimeout(300); await shot(p, 'studio'); ok(await wide(p) <= 0, 'studio sideways scroll');
    await p.click('button:text-is("Export")'); await p.click('text=/^All \\d+ pages/'); const f = await saved(p, () => p.click('.choices button:has-text("PDF")'), 'guide.pdf'); ok(fs.statSync(f).size > 50000, 'guide pdf');
    await p.goto('#cards'); await p.click('text=Make a deck'); await p.click('.choices button:has-text("Patterns")'); await p.waitForSelector('.flip'); await shot(p, 'cards'); ok(await wide(p) <= 0, 'cards sideways scroll'); await p.click('text=Run the deck'); await p.waitForTimeout(300); await shot(p, 'deckrun', false);
  },
  async 'session, left-handed, backup and restore'(p) {
    await p.goto('#session'); await p.click('text=Phase ladder'); await p.waitForSelector('.blockrow'); await shot(p, 'session'); await p.click('text=Start the clock'); await p.click('button:text-is("Go")'); await p.waitForTimeout(1300); const c = await p.locator('main').innerText(); ok(/4:5\d/.test(c), 'clock did not run'); await shot(p, 'clock'); ok(await wide(p) <= 0, 'sideways scroll');
    const hits = () => p.evaluate(async () => Object.keys((await import('./js/content.js')).playById('rh-01').hits).join()); const a = await hits(); await p.click('#settings'); await p.click('text=Left-handed: mirror every play'); await p.waitForTimeout(300); const b = await hits(); ok(a !== b, 'mirror ' + a);
    await p.click('#settings'); await shot(p, 'settings', false); const f = await saved(p, () => p.click('button:has-text("Save a backup")'), 'backup.json');
    const q = await (await p.context().browser().newContext({ baseURL: BASE })).newPage(); await q.goto('#home'); await q.waitForSelector('#settings svg'); await q.waitForSelector('.home-cells'); await q.click('#settings'); const [ch] = await Promise.all([q.waitForEvent('filechooser'), q.click('button:has-text("Load a backup")')]); await ch.setFiles(f); await q.waitForTimeout(800); ok(await count(q, 'session') === 1, 'restore');
  },
  async 'starts without the content pack'(p) {
    await p.route('**/lab-pack.json', r => r.fulfill({ status: 404, body: '' })); await p.goto('#home'); await p.waitForSelector('main *'); await shot(p, 'nopack'); ok(/content pack/i.test(await p.locator('main').innerText()), 'no import prompt');
    for (const v of ['playbook', 'fix', 'board', 'freeze', 'calls', 'cards', 'studio', 'session']) { await p.goto('#' + v); await p.waitForTimeout(80); ok(!/hit a problem/.test(await p.locator('main').innerText()), v + ' broke'); }
    if (HAVE_PACK) { await p.goto('#home'); const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click('main button:has-text("pack")')]); await c.setFiles(ROOT + '/coach-studio/content/lab-pack.json'); await p.waitForSelector('.home-cells', { timeout: 8000 }); await p.reload(); await p.waitForSelector('.home-cells'); }
  },
  async 'fix it: heard, test, send, add to session'(p) {
    await p.goto('#fix'); await p.waitForSelector('.fx-chips'); await shot(p, 'fix-list'); await p.fill('#fx-q', 'good drop, lost the point'); await p.waitForSelector('text=Which one sounds like it?'); await shot(p, 'fix-heard'); await p.click('.fx-opt >> nth=0');
    await p.waitForSelector('.fx-pics svg'); await shot(p, 'fix-test'); ok(await wide(p) <= 0, 'sideways scroll'); await p.click('text=Send to player'); await p.waitForSelector('.fx-send svg text'); await p.waitForTimeout(200); await shot(p, 'fix-send', false);
    const f = await saved(p, () => p.click('text=Save picture'), 'player.png'); ok(fs.statSync(f).size > 20000, 'player png'); await p.click('dialog [title=Close]'); await p.click('text=Add to session'); await p.waitForSelector('.blockrow'); ok((await item(p, 'session')).data.blocks[0].note.length > 20, 'session block');
    const ids = await p.evaluate(async () => { const f = (await (await fetch('content/lab-pack.json')).json()).fixit; return [...f.items.map(s => s.id), ...f.cats.flatMap(c => [c.id, ...c.branches.map(b => c.id + '-' + b.k)])]; });
    for (const id of ids) { await p.evaluate(i => { location.hash = 'fix-' + i; }, id); await p.waitForTimeout(12); const t = await p.locator('main').innerText(); ok(t.length > 60 && !/hit a problem|undefined|null/.test(t), id + ': ' + t.slice(0, 200)); ok(await wide(p) <= 0, 'sideways scroll on ' + id); }
    const tall = await p.evaluate(async () => { const { playerPage } = await import('./js/fixit.js'), f = (await (await fetch('content/lab-pack.json')).json()).fixit; return Math.max(...f.items.map(s => playerPage({ from: 'x', title: s.words || s.title, ...s.athlete }).h)); }); ok(tall < 1400, 'player page too tall ' + tall);
  },
  async 'every play opens on a phone'(p) {
    await p.goto('#home'); await p.waitForSelector('.home-cells'); await p.click('.home-cells button:nth-child(14)'); await shot(p, 'home'); const ids = await p.evaluate(async () => (await import('./js/content.js')).plays().map(x => x.id)); ok(ids.length > 60, 'plays ' + ids.length);
    for (const id of ids) { await p.evaluate(i => { location.hash = 'playbook-' + i; }, id); await p.waitForTimeout(15); const t = await p.locator('main').innerText(); ok(t.length > 20 && !/hit a problem/.test(t), id); ok(await wide(p) <= 0, 'sideways scroll on ' + id); }
    await p.goto('#playbook-rh-01'); await p.waitForTimeout(300); await shot(p, 'play');
  },
};
let BASE;
(async () => {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); BASE = `http://127.0.0.1:${server.address().port}/coach-studio/`;
  const b = await chromium.launch(), names = Object.keys(jobs).filter(k => typeof jobs[k] === 'function'), needs = /calls|studio|session|every play|fix it/; let bad = 0;
  await Promise.all(names.map(async n => {
    if (needs.test(n) && !HAVE_PACK) return console.log('SKIP ', n, '(no content pack)');
    const p = await (await b.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, acceptDownloads: true })).newPage(); p.setDefaultTimeout(9000); const errs = []; p.on('pageerror', e => errs.push(e.message)); const t = Date.now();
    try { await jobs[n](p); ok(!errs.length, 'page errors: ' + errs.join(' | ')); console.log('PASS ', n, Date.now() - t, 'ms'); } catch (e) { bad++; await shot(p, 'FAIL-' + n.split(':')[0].slice(0, 12), false).catch(() => {}); console.log('FAIL ', n, '\n   ', e.message.split('\n').slice(0, 4).join('\n    '), errs.join(' | ')); }
  }));
  await b.close(); server.close(); if (SHOTS) for (const f of fs.readdirSync(TMP)) fs.copyFileSync(path.join(TMP, f), path.join(SHOTS, f)); fs.rmSync(TMP, { recursive: true }); process.exit(bad ? 1 : 0);
})();
