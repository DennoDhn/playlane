// Writes the precache manifest into sw.js (between the PRECACHE markers) and bumps the cache id
// from a content hash, so every deploy with changed files gets a fresh offline cache.
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const include = ['index.html', 'styles.css', 'manifest.webmanifest', 'src', 'assets'];
const skip = /(\.md$|\.txt$|icon-512\.png$|\.DS_Store)/;
const files = [];
const walk = (rel) => {
  const abs = path.join(root, rel);
  if (statSync(abs).isDirectory()) for (const f of readdirSync(abs).sort()) walk(path.join(rel, f));
  else if (!skip.test(rel)) files.push(rel.split(path.sep).join('/'));
};
include.forEach(walk);
const h = createHash('sha256');
for (const f of files) h.update(f).update(readFileSync(path.join(root, f)));
const id = h.digest('hex').slice(0, 10);
const swPath = path.join(root, 'sw.js');
let sw = readFileSync(swPath, 'utf8');
const list = ['./', ...files.map((f) => './' + f)];
sw = sw.replace(/\/\/ PRECACHE-START[\s\S]*\/\/ PRECACHE-END/, `// PRECACHE-START\nconst CACHE = 'emberwake-${id}';\nconst PRECACHE = ${JSON.stringify(list, null, 2)};\n// PRECACHE-END`);
writeFileSync(swPath, sw);
console.log(`sw.js: ${list.length} files, cache emberwake-${id}`);
