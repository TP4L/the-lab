// Bundles the app into one HTML file that runs with no server (match kept on the device).
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const read = name => readFile(new URL(`../public/${name}`, import.meta.url), 'utf8');
const [html, css, engine, app] = await Promise.all(['index.html', 'styles.css', 'engine.js', 'app.js'].map(read));
const script = `window.LAB_DEMO = true;\n${engine.replace(/^export /gm, '')}\n${app.replace(/^import \{[\s\S]*?\} from '\.\/engine\.js';/m, '')}`
  .replace('view as viewAs, ', '')
  .replace(/\bviewAs\(/g, 'view(');
const out = html
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}</style>`)
  .replace('<script type="module" src="app.js"></script>', () => `<script type="module">\n${script}</script>`);
await mkdir(new URL('../dist/', import.meta.url), { recursive: true });
await writeFile(new URL('../dist/the-lab-match.html', import.meta.url), out);
console.log('Wrote dist/the-lab-match.html');
