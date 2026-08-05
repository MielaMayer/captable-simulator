#!/usr/bin/env node
/* Inlines css + js into a single self-contained index.html.
   Keeping the sources separate means the engine stays node-testable; shipping one
   file means the tool works from any static host, or opened straight off disk. */
const fs = require('fs');
const path = require('path');
const D = __dirname;
const read = (p) => fs.readFileSync(path.join(D, p), 'utf8');

let html = read('src/shell.html');
const parts = {
  '/*__CSS__*/': read('src/styles.css'),
  '/*__ENGINE__*/': read('src/engine.js'),
  '/*__SCENARIOS__*/': read('src/scenarios.js'),
  '/*__UI__*/': read('src/ui.js')
};
Object.keys(parts).forEach((k) => {
  if (html.indexOf(k) < 0) throw new Error('missing placeholder ' + k);
  html = html.replace(k, () => parts[k]);
});

// Guard: nothing may LOAD from an external host, so the page works offline and
// under a strict CSP. Plain <a href> hyperlinks out are fine — they are navigation,
// not a resource fetch.
const loaders = [
  /<script[^>]+src\s*=/i,
  /<link[^>]+href\s*=\s*["'](?!data:)/i,
  /<img[^>]+src\s*=\s*["'](?!data:)/i,
  /@import\s+(?:url\()?["']?(?!data:)https?:/i,
  /url\(\s*["']?https?:/i,
  /\b(?:fetch|XMLHttpRequest|WebSocket|importScripts)\s*\(/
];
loaders.forEach((re) => {
  const m = html.match(re);
  if (m) throw new Error('external resource load found: ' + m[0]);
});

fs.writeFileSync(path.join(D, 'index.html'), html);
console.log('wrote index.html — ' + (html.length / 1024).toFixed(0) + ' KB, self-contained');
