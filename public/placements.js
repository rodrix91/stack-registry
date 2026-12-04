// Live paid placements from /api/placements (set in /admin/ without a deploy), merged with the
// build-time lists from src/config.ts. Every placement is rendered with a visible "Featured" stamp.
// Progressive enhancement: if the API fails, the static page stays exactly as built.

/** Slugs to add to the homepage Featured rail: KV order, skipping ones already featured at build time, unknown or archived. */
export function railAdditions(kvFeatured, staticFeatured, bySlug) {
  const seen = new Set(staticFeatured);
  const out = [];
  for (const s of kvFeatured || []) {
    const l = bySlug.get(s);
    if (!l || l.archived || seen.has(s)) continue;
    seen.add(s); out.push(l);
  }
  return out;
}

/** Slugs to pin on one category page: KV order, only listings in that category, not already pinned at build time. */
export function pinsForCategory(kvPins, category, staticPins, rowSlugs) {
  const seen = new Set(staticPins);
  const present = new Set(rowSlugs);
  const out = [];
  for (const s of kvPins || []) {
    if (seen.has(s) || !present.has(s)) continue;
    seen.add(s); out.push(s);
  }
  return out;
}

export const fmtStars = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n));

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  for (const k of kids) e.append(k);
  return e;
}

function tile(l, labels) {
  const head = el('div', { style: 'display:flex;justify-content:space-between;align-items:start;gap:8px' }, el('span', { class: 'id' }, l.rid || ''), el('span', { class: 'stamp paid' }, 'Featured'));
  const p = el('p', { style: 'display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden' }, l.description);
  const meta = el('p', { class: 'mono', style: 'font-size:.78rem;color:var(--ink3);margin-top:12px' }, `★ ${fmtStars(l.stars)} · ${labels.auth[l.auth] || ''}`);
  const sheet = el('div', { class: 'sheet ruled', style: 'border-top-left-radius:0' }, head, el('h3', { style: 'margin:10px 0 0' }, l.name), p, meta);
  return el('a', { class: 'tile', href: `/servers/${encodeURIComponent(l.slug)}/` }, el('span', { class: 'tab' }, labels.cat[l.category] || ''), sheet);
}

async function getJson(url) {
  const r = await fetch(url, { credentials: 'omit' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

async function run() {
  const rail = document.querySelector('[data-rail]');
  const ledger = document.querySelector('[data-cat-ledger]');
  if (!rail && !ledger) return;
  const live = await getJson('/api/placements');
  if (rail && live.featured?.length) {
    const staticFeatured = (rail.dataset.staticFeatured || '').split(' ').filter(Boolean);
    const { listings } = await getJson('/api/listings.json');
    const add = railAdditions(live.featured, staticFeatured, new Map(listings.map((l) => [l.slug, l])));
    if (add.length) {
      const labels = JSON.parse(rail.dataset.labels || '{"cat":{},"auth":{}}');
      const tiles = [...rail.querySelectorAll('a.tile')];
      const lastFeatured = tiles.filter((t) => t.querySelector('.stamp.paid')).pop();
      let anchor = lastFeatured || null;
      for (const l of add) {
        rail.querySelector(`a.tile[href="/servers/${CSS.escape(l.slug)}/"]`)?.remove(); // drop its unpaid "Pick" copy
        const t = tile(l, labels);
        if (anchor) anchor.after(t); else rail.prepend(t);
        anchor = t;
      }
      const label = document.querySelector('[data-rail-label]');
      if (label) label.textContent = label.dataset.paidText || label.textContent;
    }
  }
  if (ledger && live.pins?.length) {
    const rows = [...ledger.querySelectorAll('a.row')];
    const slugOf = (a) => a.getAttribute('href').split('/')[2];
    const staticPins = (ledger.dataset.staticPins || '').split(' ').filter(Boolean);
    const pins = pinsForCategory(live.pins, ledger.dataset.catLedger, staticPins, rows.map(slugOf));
    if (pins.length) {
      const slot = document.querySelector('[data-pin-slot]');
      const list = slot.querySelector('.ledger');
      for (const s of pins) {
        const row = rows.find((a) => slugOf(a) === s);
        const nm = row.querySelector('.nm');
        if (nm && !row.querySelector('.stamp.paid')) nm.after(el('span', { class: 'stamp paid', style: 'margin-left:8px' }, 'Featured'));
        list.append(row);
      }
      slot.hidden = false;
    }
  }
}

if (typeof document !== 'undefined') run().catch(() => { /* keep the static page */ });
