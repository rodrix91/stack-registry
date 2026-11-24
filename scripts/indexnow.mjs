// One-off/repeatable IndexNow ping: node scripts/indexnow.mjs [--dry]
// Submits every URL in the live sitemap to api.indexnow.org. Key file lives in public/<key>.txt.
import { readdirSync, readFileSync } from 'node:fs';
const HOST = 'stack-registry-2u7.pages.dev';
const keyFile = readdirSync(new URL('../public/', import.meta.url)).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) throw new Error('no IndexNow key file in public/');
const key = keyFile.slice(0, -4);
if (readFileSync(new URL('../public/' + keyFile, import.meta.url), 'utf8').trim() !== key) throw new Error('key file content mismatch');
const xml = await (await fetch('https://' + HOST + '/sitemap-0.xml')).text();
const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => new URL(u).host === HOST);
console.log('urls', urlList.length);
if (process.argv.includes('--dry')) process.exit(0);
const res = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: HOST, key, keyLocation: 'https://' + HOST + '/' + keyFile, urlList }) });
console.log('indexnow status', res.status, (await res.text()).slice(0, 200));
