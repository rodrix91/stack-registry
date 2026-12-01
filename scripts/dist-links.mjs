#!/usr/bin/env node
// Offline internal-link check over the built site (dist/). No network.
// Every same-site href/src in every HTML page must resolve to a file in dist/.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { SITE } from '../src/config.ts';

const DIST = new URL('../dist/', import.meta.url).pathname;
const origin = new URL(SITE.url).origin;
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
// 404.html carries a self-canonical to /404/ that Pages never serves; it is noindex and excluded here.
const pages = walk(DIST).filter((f) => f.endsWith('.html') && !f.endsWith('/404.html'));
const resolves = (path) => {
  const clean = decodeURI(path.split('#')[0].split('?')[0]);
  if (clean === '' ) return true;
  const p = join(DIST, clean);
  if (existsSync(p) && statSync(p).isFile()) return true;
  return existsSync(join(p, 'index.html'));
};
const redirects = existsSync(join(DIST, '_redirects')) ? readFileSync(join(DIST, '_redirects'), 'utf8').split('\n').map((l) => l.trim().split(/\s+/)[0]).filter(Boolean) : [];
const broken = [];
let checked = 0;
for (const file of pages) {
  const html = readFileSync(file, 'utf8').replace(/<script[\s\S]*?<\/script>/gi, '');
  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    let u = m[1];
    if (/^(mailto:|tel:|data:|javascript:|#)/i.test(u)) continue;
    if (/^https?:/i.test(u)) { if (!u.startsWith(origin)) continue; u = u.slice(origin.length) || '/'; }
    if (u.startsWith('//')) continue;
    if (!u.startsWith('/')) continue;
    checked++;
    if (!resolves(u) && !redirects.includes(u.split('#')[0])) broken.push(`${relative(DIST, file)} -> ${u}`);
  }
}
console.log(`pages=${pages.length} internal links checked=${checked} broken=${broken.length}`);
if (broken.length) { console.log([...new Set(broken)].slice(0, 50).join('\n')); process.exit(1); }
