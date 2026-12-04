import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const modules = ['qr', 'motion', 'world', 'wash', 'outro', 'recipes', 'workbench', 'app'].map(name => read(`build/${name}.js`).replace(/^import .*?;\s*$/gm, '').replace(/^export /gm, '')).join('\n');
const app = `(()=>{'use strict';\n${modules}\n})();`;
const result = read('template.html').replace('</head>', `<!--\n${read('THIRD_PARTY_NOTICES.txt')}\n-->\n</head>`).replace('<!--STYLE-->', `<style>${read('src/style.css')}</style>`).replace('<!--SCRIPTS-->', `<script>${read('vendor/three.r140.min.js')}</script>\n<script>${app}</script>`);
const output = path.join(root, 'dist-offline');
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'coldlab-offline.html'), result);
console.log(`Built offline HTML v0.14.1: ${result.length} characters -> dist-offline/coldlab-offline.html`);

// Generate the optional modern entry from the same markup; no stale missing controls.
fs.writeFileSync(path.join(root, 'index.html'), read('template.html')
  .replace('<!--STYLE-->', '<link rel="stylesheet" href="/src/style.css">')
  .replace('<!--SCRIPTS-->', '<script type="module" src="/src/vite-entry.js"></script>'));
