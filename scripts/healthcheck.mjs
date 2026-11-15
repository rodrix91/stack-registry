#!/usr/bin/env node
// Stack Registry live healthcheck. Node 20+, no deps. Usage: npm run healthcheck [-- --base=URL]
import { readFileSync } from 'node:fs';
import { liveCatalogProblems } from './live-catalog.mjs';
import { inspectSitemapLocations } from './sitemap-locations.mjs';
import { boundedResponseText, isTextualHttpBody } from './bounded-http-body.mjs';
import { createCrawlQueue, MAX_CRAWL_PATH_BYTES } from './crawl-queue.mjs';
import { considerExternalHttpLink, createExternalLinkSet, externalUrlLogLabel, validateHttpLink, validatePublicHttpLink } from './external-link-set.mjs';
import { internalRedirectProblem } from './internal-redirect.mjs';
import { fetchWithSafeRedirects } from './safe-http-fetch.mjs';
import { htmlValidatedTargets, isSameDocumentFragmentLink, resolveHtmlDocumentBase } from './html-link-targets.mjs';
import { validateFormActionTarget } from './form-action-policy.mjs';
import { htmlHrefSchemePolicy } from './html-link-schemes.mjs';
const arg = process.argv.find(a => a.startsWith('--base='));
const BASE = (arg ? arg.slice(7) : process.env.HC_BASE || 'https://stack-registry-2u7.pages.dev').replace(/\/$/, '');
const skipExternal = process.argv.includes('--skip-external');
const TIMEOUT = 15000;
const fails = [], warns = [];
const ok = (m) => console.log('  ok   ' + m);
const fail = (m) => { fails.push(m); console.log('  FAIL ' + m); };
const warn = (m) => { warns.push(m); console.log('  WARN ' + m); };

async function get(url, method = 'GET') {
  const t0 = Date.now();
  try {
    const r = await fetchWithSafeRedirects(url, { method, signal: AbortSignal.timeout(TIMEOUT), headers: { 'user-agent': 'StackRegistry-Healthcheck/1.0' } }, BASE);
    const redirectProblem = internalRedirectProblem(url, r.url, BASE);
    if (redirectProblem) {
      await r.body?.cancel().catch(() => {});
      return { status: 0, err: 'CROSS_ORIGIN_REDIRECT', body: '', ms: Date.now() - t0 };
    }
    const type = r.headers.get('content-type') || '';
    let body = '';
    if (method === 'GET') {
      // Binary assets (fonts, images, …) are still verified by status; do not
      // force UTF-8 decode or the crawl reports false ERR_ENCODING failures.
      if (isTextualHttpBody(type)) body = await boundedResponseText(r);
      else await r.body?.cancel().catch(() => {});
    }
    return { status: r.status, body, ms: Date.now() - t0, type };
  } catch (e) { return { status: 0, err: e.cause?.code || e.code || e.name, body: '', ms: Date.now() - t0 }; }
}
// 1. Core endpoints
console.log(`Base: ${BASE}\n[core]`);
for (const p of ['/', '/llms.txt', '/llms-full.txt', '/api/listings.json', '/rss.xml']) {
  const r = await get(BASE + p);
  if (r.status !== 200) { fail(`${p} -> ${r.status || r.err}`); continue; }
  if (p.startsWith('/llms') && !r.body.trim().startsWith('#')) fail(`${p} not markdown-like (no leading '#')`);
  else if (p.endsWith('.json')) {
    try {
      const data = JSON.parse(r.body);
      const problems = liveCatalogProblems(data);
      if (problems.length) {
        // Report actionable evidence instead of a false-positive 200 status.
        fail(`${p} invalid catalog: ${problems.slice(0, 3).join('; ')}${problems.length > 3 ? ` (+${problems.length - 3} more)` : ''}`);
      } else {
        ok(`${p} 200 ${r.ms}ms (count=${data.count})`);
      }
    } catch {
      fail(`${p} invalid JSON`);
    }
  }
  else ok(`${p} 200 ${r.ms}ms`);
}
{
  const GSV = '<meta name="google-site-verification" content="JAC6HnFJKS9AK7ligZgx1ZbeZGZWmVEsYp6LdNs8ibg"';
  const h = await get(BASE + '/');
  if (h.body.includes(GSV)) ok('home has google-site-verification meta'); else fail('home missing google-site-verification meta');
  const SUB = 'https://stackregistry.substack.com/subscribe';
  if (h.body.includes(`href="${SUB}"`)) ok('home has newsletter subscribe link'); else fail('home missing newsletter subscribe link');
  if (skipExternal) {
    // Do not contact the external newsletter service in offline mode,
    // but continue to reject unsafe, local or credential-bearing targets.
    try { validatePublicHttpLink(SUB); }
    catch { fail('newsletter subscribe URL is unsafe (not fetched)'); }
  } else {
    const sr = await get(SUB);
    if (sr.status === 200) ok(`${SUB} 200`); else if ([404, 410].includes(sr.status) || ['ENOTFOUND', 'UNSAFE_TARGET', 'UNSAFE_REDIRECT', 'TOO_MANY_REDIRECTS'].includes(sr.err)) fail(`${SUB} -> ${sr.status || sr.err}`); else warn(`${SUB} -> ${sr.status || sr.err} (unverified)`);
  }
}

// 2. Sitemaps
console.log('[sitemap]');
let pages = [];
const idx = await get(BASE + '/sitemap-index.xml');
if (idx.status !== 200) {
  fail('/sitemap-index.xml -> ' + (idx.status || idx.err));
} else {
  const index = inspectSitemapLocations(idx.body, BASE, 'sitemapindex');
  if (index.problems.length) {
    fail('/sitemap-index.xml invalid: ' + index.problems.join('; '));
  } else {
    ok('/sitemap-index.xml 200 (' + index.paths.length + ' sitemap files)');
    for (const path of index.paths) {
      const r = await get(BASE + path);
      if (r.status !== 200) {
        fail(path + ' -> ' + (r.status || r.err));
        continue;
      }
      const pageSitemap = inspectSitemapLocations(r.body, BASE, 'urlset');
      if (pageSitemap.problems.length) {
        fail(path + ' invalid: ' + pageSitemap.problems.join('; '));
        continue;
      }
      pages.push(...pageSitemap.paths);
      ok(path + ' 200 (' + pageSitemap.paths.length + ' urls)');
    }
  }
}

// 3. Checkout links (from src/config.ts — never hard-coded guesses)
console.log('[checkout]');
let checkout = [];
try {
  const cfg = readFileSync(new URL('../src/config.ts', import.meta.url), 'utf8');
  checkout = [...new Set(cfg.match(/https:\/\/(?:whop\.com|[\w.-]*gumroad\.com)\/[^\s'"`)]+/g) || [])];
} catch (e) { warn('could not read src/config.ts: ' + e.message); }
if (!checkout.length) warn('no Whop/Gumroad checkout links found in src/config.ts');
for (const c of checkout) {
  const label = externalUrlLogLabel(c);
  if (skipExternal) {
    // Checkout URLs are embedded in config, not HTML crawl results.
    // They also need safety checks when network probes are disabled.
    try { validatePublicHttpLink(c); }
    catch { fail(`checkout ${label} is unsafe (not fetched)`); }
    continue;
  }
  const r = await get(c);
  if (r.status === 200) ok(`checkout ${label} 200`);
  else if ([404, 410].includes(r.status) || ['ENOTFOUND', 'UNSAFE_TARGET', 'UNSAFE_REDIRECT', 'TOO_MANY_REDIRECTS'].includes(r.err)) fail(`checkout ${label} -> ${r.status || r.err}`);
  else warn(`checkout ${label} -> ${r.status || r.err} (unverified)`);
}

// 4. Internal link crawl
console.log('[crawl]');
const crawlQueue = createCrawlQueue(['/', ...pages]);
const external = createExternalLinkSet();
let unsafeExternalLinks = 0;
let crawled = 0;
while (crawlQueue.length) {
  const p = crawlQueue.next();
  // Never include raw query strings (potential secrets) in CI diagnostics.
  const label = p.includes('?') ? externalUrlLogLabel(BASE + p) : p;
  const r = await get(BASE + p); crawled++;
  if (r.status !== 200) { fail(`internal ${label} -> ${r.status || r.err}`); continue; }
  if (!r.type.includes('html')) continue;
  const documentLinks = htmlValidatedTargets(r.body);
  let documentBase;
  try { documentBase = resolveHtmlDocumentBase(BASE + p, documentLinks.baseHref); }
  catch { fail(`unsafe document base URL on ${label}`); continue; }
  // Validate each form submission target, including submit-button overrides,
  // without issuing GET/HEAD to POST-only webhooks or uploading any data.
  for (const action of documentLinks.formActions) {
    try { validateFormActionTarget(action, documentBase, BASE); }
    catch { unsafeExternalLinks++; }
  }
  for (const h of documentLinks.links) {
    const schemePolicy = htmlHrefSchemePolicy(h);
    // Mail and phone links are intentional browser integrations, not HTTP
    // resources. Dangerous and unsupported URI schemes must be counted as
    // broken/unsafe links, never silently ignored by the healthcheck.
    if (schemePolicy === 'ignore') continue;
    if (schemePolicy === 'unsafe') {
      unsafeExternalLinks++;
      continue;
    }
    // Skip only fragments of the current page: a different <base href> can
    // make even a '#section' link point to a distinct or missing document.
    if (isSameDocumentFragmentLink(h, BASE + p, documentBase)) continue;
    // URL() repairs raw spaces, backslashes, controls and lone surrogates.
    // Do not let those replacements bypass link-integrity checks.
    if (/[\u0000-\u0020\u007f-\u009f\\]/u.test(h) || /[\uD800-\uDFFF]/u.test(h)) {
      unsafeExternalLinks++; continue;
    }
    // Inspect the original attribute before URL() repairs missing slashes,
    // backslashes or control characters. This also protects same-site URLs.
    const rawAbsolute = h.startsWith('//') ? new URL(documentBase).protocol + h : h;
    if (h.startsWith('//') || /^https?:/i.test(h)) {
      try { validateHttpLink(rawAbsolute); }
      catch { unsafeExternalLinks++; continue; }
    }
    // An unresolvable link is broken, not absent. Count it without
    // echoing the untrusted attribute into CI logs.
    let u; try { u = new URL(h, documentBase); }
    catch { unsafeExternalLinks++; continue; }
    if (u.origin === new URL(BASE).origin) crawlQueue.add(u.pathname + u.search);
    else if (/^https?:$/.test(u.protocol)) {
      try {
        // Skipping external network requests must not skip their URL safety
        // checks. Private or credentialed destinations remain failures.
        // Inspect explicit targets before normalization, and keep relative
        // links under cross-origin <base> resolved to their actual origin.
        const resolvedAbsolute = h.startsWith('//') || /^https?:/i.test(h)
          ? rawAbsolute : u.href;
        considerExternalHttpLink(external, resolvedAbsolute.split('#')[0], skipExternal);
      } catch {
        // Never fetch or log the rejected URL. Keep only the aggregate count.
        unsafeExternalLinks++;
      }
    }
  }
}
if (crawlQueue.oversized) {
  // Do not log the rejected path or its query, which may contain secrets.
  fail(`internal crawl rejected URL paths above ${MAX_CRAWL_PATH_BYTES} bytes; verification is incomplete`);
}
if (crawlQueue.exceeded) {
  fail(`internal crawl exceeded ${crawlQueue.maxUrls} unique URLs; verification is incomplete`);
} else {
  ok(`crawled ${crawled} internal URLs; ${external.size} tracked external links${external.exceeded ? ' (truncated)' : ''}`);
}

// 5. External links (warn-only except 404/410/DNS)
// A truncated inventory is not a complete verification. Fail explicitly
// rather than checking the first N links and claiming all were reviewed.
if (external.exceeded) {
  fail(`external link inventory exceeded ${external.maxLinks} unique URLs; verification is incomplete`);
}
if (unsafeExternalLinks) {
  fail(`${unsafeExternalLinks} unsafe or unsupported HTML link/form target(s) rejected (redacted; not fetched)`);
}
if (!skipExternal) {
  console.log('[external]');
  const list = external.urls; let i = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < list.length) {
      const u = list[i++]; const label = externalUrlLogLabel(u); let r = await get(u, 'HEAD');
      if (r.status >= 400 || r.status === 0) r = await get(u);
      if ([404, 410].includes(r.status) || ['ENOTFOUND', 'UNSAFE_TARGET', 'UNSAFE_REDIRECT', 'TOO_MANY_REDIRECTS'].includes(r.err)) fail(`external ${label} -> ${r.status || r.err}`);
      else if (r.status >= 400 || r.status === 0) warn(`external ${label} -> ${r.status || r.err} (unverified)`);
    }
  }));
  if (!external.exceeded) ok(`checked ${list.length} external links`);
  else warn(`checked ${list.length} external links from truncated inventory`);
}

console.log(`\nResult: ${fails.length} failure(s), ${warns.length} warning(s)`);
process.exit(fails.length ? 1 : 0);
