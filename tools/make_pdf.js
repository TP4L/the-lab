#!/usr/bin/env node
/* Regenerate public/field-cards.pdf (the common six sheets).

     (cd public && python3 -m http.server 8765) &
     node tools/make_pdf.js

   Needs Playwright with Chromium. Fails if any sheet is taller than one page. */
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('http://localhost:8765/field-cards.html', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.emulateMedia({ media: 'print' });
  // Check all 25 sheets fit, then print the default six.
  await page.evaluate(() => document.getElementById('all').click());
  const tall = await page.evaluate(() => [...document.querySelectorAll('.sheet')]
    .filter(s => s.scrollHeight > s.clientHeight).map(s => s.id));
  if (tall.length) { console.error('Too tall for one page:', tall); process.exit(1); }
  await page.evaluate(() => document.getElementById('common').click());
  const out = path.join(__dirname, '..', 'public', 'field-cards.pdf');
  await page.pdf({ path: out, format: 'Letter', printBackground: true, preferCSSPageSize: true });
  console.log('Wrote', out);
  await browser.close();
})();
