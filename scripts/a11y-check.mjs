#!/usr/bin/env node
// Accessibility check (axe-core, WCAG 2.2 AA) on key pages of the built site, in light and dark color schemes.
// Usage: node scripts/a11y-check.mjs [--base=URL]   (default: serves dist/ on a local port)
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const arg = process.argv.find((a) => a.startsWith('--base='));
const PAGES = ['/', '/directory/', '/makers/', '/submit/', '/servers/playwright-mcp/', '/guides/', '/guides/vet-an-mcp-server/', '/guides/where-to-submit-mcp-server/', '/guides/install-mcp-server-cursor-claude-code-vs-code/', '/guides/best-mcp-server-for-cloud/', '/guides/best-framework-to-build-mcp-server/', '/servers/azure-mcp-server/', '/category/cloud/', '/category/web/', '/contact/', '/stacks/', '/finder/', '/newsletter/', '/about/', '/es/', '/compare/', '/compare/?s=playwright-mcp,browserbase-mcp'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain' };
let server, base = arg?.slice(7).replace(/\/$/, '');
if (!base) {
  const DIST = new URL('../dist/', import.meta.url).pathname;
  server = createServer((req, res) => {
    let p = join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
    if (!existsSync(p)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p));
  }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
}
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
let total = 0;
for (const colorScheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ colorScheme, viewport: { width: 1280, height: 900 } });
  // Never report test runs to Cloudflare Web Analytics (keeps the human page-view KPI clean).
  await ctx.route(/cloudflareinsights\.com/, (route) => route.abort());
  for (const path of PAGES) {
    const page = await ctx.newPage();
    const res = await page.goto(base + path, { waitUntil: 'load' });
    if (!res || res.status() >= 400) { console.log(`FAIL ${colorScheme} ${path} HTTP ${res?.status()}`); total++; await page.close(); continue; }
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    total += r.violations.length;
    console.log(`${r.violations.length ? 'FAIL' : 'ok  '} ${colorScheme} ${path} ${r.violations.map((v) => `${v.id}(${v.nodes.length})`).join(' ')}`);
    await page.close();
  }
  await ctx.close();
}
await browser.close(); server?.close();
console.log(`axe violations: ${total}`);
process.exit(total ? 1 : 0);
