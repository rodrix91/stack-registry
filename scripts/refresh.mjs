// Refresh stars, last commit and license for every listing from the GitHub API.
// Usage: GITHUB_TOKEN=... node scripts/refresh.mjs   (token optional; raises rate limit)
import fs from 'node:fs'; import path from 'node:path';
const dir = 'src/content/listings'; const H = { 'User-Agent': 'stack-registry-refresh', Accept: 'application/vnd.github+json' };
if (process.env.GITHUB_TOKEN) H.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
let changed = 0, failed = [];
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
  const p = path.join(dir, f); const l = JSON.parse(fs.readFileSync(p, 'utf8'));
  const r = await fetch(`https://api.github.com/repos/${l.repo}`, { headers: H });
  if (!r.ok) { failed.push(`${l.slug}: HTTP ${r.status}`); continue; }
  const m = await r.json(); if (m.archived) failed.push(`${l.slug}: ARCHIVED upstream`);
  const next = { ...l, stars: m.stargazers_count, pushed: m.pushed_at.slice(0, 10), license: m.license?.spdx_id || 'NOASSERTION', description: l.description || m.description || '' };
  if (JSON.stringify(next) !== JSON.stringify(l)) { fs.writeFileSync(p, JSON.stringify(next, null, 1)); changed++; }
}
console.log(`updated ${changed} listings`); if (failed.length) { console.error('needs attention:\n' + failed.join('\n')); process.exitCode = 1; }
