// Stack Registry command palette (Cmd/Ctrl+K or "/"). Vanilla JS, no dependencies, loaded on first use.
// Instant search over /api/search-index.json (static, CDN-cached), kind/auth filters, quick view and a compare tray (localStorage).
(() => {
  if (window.__cmdk) return;
  const KINDS = [['all', 'All'], ['mcp-server', 'MCP servers'], ['skill-pack', 'Skills'], ['framework', 'Frameworks'], ['pages', 'Guides & pages']];
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const fmt = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n));
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'text') e.textContent = v; else e.setAttribute(k, v === true ? '' : v); } for (const c of kids) if (c != null) e.append(c); return e; };
  const getCmp = () => { try { const v = JSON.parse(localStorage.getItem('compare') || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && /^[a-z0-9-]{1,80}$/.test(x)).slice(0, 3) : []; } catch { return []; } };
  const setCmp = (v) => { try { localStorage.setItem('compare', JSON.stringify(v.slice(0, 3))); } catch { /* private mode */ } };
  let data = null, loading = null, kind = 'all', noAuth = false, sel = 0, items = [];

  const load = () => loading || (loading = fetch('/api/search-index.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((j) => {
    data = j;
    for (const x of j.l) x._t = norm(`${x.n} ${x.tg.join(' ')} ${x.d} ${j.cats[x.c] || ''} ${x.c}`), x._n = norm(x.n);
    for (const p of j.pages) p._t = norm(p.t);
  }).catch((e) => { loading = null; throw e; }));

  const dlg = el('dialog', { id: 'cmdk', class: 'cmdk', 'aria-label': 'Search Stack Registry' });
  const input = el('input', { id: 'cmdk-q', type: 'search', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'cmdk-list', 'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false', placeholder: 'Search servers, skills, guides…' });
  const chips = el('div', { class: 'cmdk-chips', role: 'group', 'aria-label': 'Filter by type' });
  for (const [k, label] of KINDS) chips.append(el('button', { type: 'button', 'data-k': k, 'aria-pressed': String(k === 'all'), text: label }));
  const authBtn = el('button', { type: 'button', 'data-auth': '1', 'aria-pressed': 'false', text: 'No API key needed' });
  chips.append(authBtn);
  const list = el('ul', { id: 'cmdk-list', role: 'listbox', 'aria-label': 'Results' });
  const view = el('div', { class: 'cmdk-view', 'aria-live': 'polite' });
  const status = el('p', { class: 'cmdk-status dim', role: 'status' });
  const tray = el('div', { class: 'cmdk-tray' });
  dlg.append(
    el('div', { class: 'cmdk-head' }, el('label', { for: 'cmdk-q', class: 'sr', text: 'Search' }), input, el('button', { type: 'button', class: 'cmdk-x', 'aria-label': 'Close search', text: 'Esc' })),
    chips, el('div', { class: 'cmdk-body' }, el('div', { class: 'cmdk-res' }, status, list), view), tray,
    el('p', { class: 'cmdk-keys dim', text: '↑↓ move · Enter open · Esc close · results update as you type' }),
  );
  document.body.append(dlg);

  const search = () => {
    if (!data) return [];
    const toks = norm(input.value).split(/\s+/).filter(Boolean);
    const out = [];
    if (kind !== 'pages') for (const x of data.l) {
      if (kind !== 'all' && x.k !== kind) continue;
      if (noAuth && !(x.a === 'none' || x.a === 'optional-key')) continue;
      if (toks.length && !toks.every((t) => x._t.includes(t))) continue;
      const q = toks.join(' ');
      const score = !q ? 0 : x._n === q ? 4 : x._n.startsWith(q) ? 3 : x._n.includes(q) ? 2 : 1;
      out.push({ type: 'l', x, score: score * 1e9 + Math.min(x.st, 9e8) - (x.ar ? 5e8 : 0) });
    }
    if ((kind === 'all' || kind === 'pages') && !noAuth) for (const p of data.pages) {
      if (toks.length && !toks.every((t) => p._t.includes(t))) continue;
      if (!toks.length && kind === 'all') continue;
      out.push({ type: 'p', x: p, score: (toks.length ? 2.5e9 : 0) + (p.k === 'maker' ? 1 : 0) });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 40);
  };

  const renderTray = () => {
    const c = getCmp(); tray.textContent = '';
    if (!c.length) return;
    tray.append(el('span', { class: 'label', text: `Compare tray · ${c.length}/3` }), ' ');
    tray.append(el('a', { href: `/compare/?s=${c.join(',')}`, class: 'btn sm primary', text: c.length > 1 ? 'Compare now →' : 'Open compare view →' }), ' ');
    tray.append(el('button', { type: 'button', class: 'btn sm', 'data-clear': '1', text: 'Clear' }));
  };

  const renderView = () => {
    view.textContent = '';
    const it = items[sel];
    if (!it) return;
    if (it.type === 'p') { view.append(el('span', { class: 'label', text: it.x.k === 'guide' ? 'Guide' : it.x.k === 'maker' ? 'For makers' : 'Page' }), el('h3', { text: it.x.t }), el('a', { class: 'btn sm primary', href: it.x.h, text: 'Open →' })); return; }
    const x = it.x, inCmp = getCmp().includes(x.s);
    const dl = el('dl', { class: 'spec' });
    const row = (k, v) => dl.append(el('dt', { text: k }), el('dd', { text: v }));
    row('Drawer', data.cats[x.c] || x.c); row('Auth', data.auth[x.a] || x.a); row('Stars', '★ ' + fmt(x.st)); row('License', x.li === 'NOASSERTION' ? 'See repo' : x.li); row('Checked', x.v); row('Last commit', x.p);
    if (x.cl.length) row('Configs for', x.cl.slice(0, 4).join(', ') + (x.cl.length > 4 ? '…' : ''));
    view.append(
      el('span', { class: 'label', text: `${x.r} · quick view` }), el('h3', { text: x.n }), x.ar ? el('p', { class: 'stamp archived', text: 'Archived upstream' }) : null,
      el('p', { class: 'muted', text: x.d }), dl,
      el('div', { class: 'cmdk-actions' }, el('a', { class: 'btn sm primary', href: `/servers/${x.s}/`, text: 'Open listing →' }), ' ',
        el('button', { type: 'button', class: 'btn sm', 'data-cmp': x.s, 'aria-pressed': String(inCmp), text: inCmp ? 'Remove from compare' : 'Add to compare' })),
    );
  };

  const render = () => {
    items = search(); sel = Math.min(sel, Math.max(0, items.length - 1));
    list.textContent = '';
    items.forEach((it, i) => {
      const li = el('li', { role: 'option', id: `cmdk-o${i}`, 'aria-selected': String(i === sel), 'data-i': String(i) });
      if (it.type === 'l') li.append(el('span', { class: 'id', text: it.x.r }), el('span', { class: 'nm', text: it.x.n }), el('span', { class: 'dim cmdk-meta', text: `${data.cats[it.x.c] || ''} · ★ ${fmt(it.x.st)}` }));
      else li.append(el('span', { class: 'id', text: it.x.k === 'guide' ? 'GUIDE' : it.x.k === 'maker' ? 'MAKER' : 'PAGE' }), el('span', { class: 'nm', text: it.x.t }));
      list.append(li);
    });
    input.setAttribute('aria-activedescendant', items.length ? `cmdk-o${sel}` : '');
    status.textContent = !data ? 'Loading index…' : items.length ? `${items.length}${items.length === 40 ? '+' : ''} result${items.length === 1 ? '' : 's'}` : 'No match. Try fewer words, or suggest the tool on /submit/.';
    renderView(); renderTray();
  };
  const move = (d) => { if (!items.length) return; sel = (sel + d + items.length) % items.length; for (const o of list.children) o.setAttribute('aria-selected', String(o.dataset.i === String(sel))); input.setAttribute('aria-activedescendant', `cmdk-o${sel}`); list.children[sel]?.scrollIntoView({ block: 'nearest' }); renderView(); };
  const go = (i) => { const it = items[i]; if (!it) return; location.href = it.type === 'l' ? `/servers/${it.x.s}/` : it.x.h; };

  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); } else if (e.key === 'Enter') { e.preventDefault(); go(sel); } else if (e.key === 'Escape') { e.preventDefault(); dlg.close(); }
  });
  list.addEventListener('click', (e) => { const o = e.target.closest('[data-i]'); if (o) go(Number(o.dataset.i)); });
  list.addEventListener('mousemove', (e) => { const o = e.target.closest('[data-i]'); if (o && Number(o.dataset.i) !== sel) { sel = Number(o.dataset.i); move(0); } });
  chips.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.k) { kind = b.dataset.k; for (const c of chips.querySelectorAll('[data-k]')) c.setAttribute('aria-pressed', String(c === b)); }
    else { noAuth = !noAuth; b.setAttribute('aria-pressed', String(noAuth)); }
    sel = 0; render(); input.focus();
  });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('.cmdk-x')) { dlg.close(); return; }
    const c = e.target.closest('[data-cmp]');
    if (c) { const s = c.dataset.cmp; let v = getCmp(); v = v.includes(s) ? v.filter((x) => x !== s) : [...v, s].slice(-3); setCmp(v); renderView(); renderTray(); document.dispatchEvent(new CustomEvent('compare-change')); }
    if (e.target.closest('[data-clear]')) { setCmp([]); renderView(); renderTray(); document.dispatchEvent(new CustomEvent('compare-change')); }
  });

  const open = () => {
    if (dlg.open) { input.focus(); return; }
    dlg.showModal(); input.select(); render();
    if (!data) load().then(render).catch(() => { status.textContent = 'Search index failed to load. Use the directory search instead.'; });
  };
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); dlg.open ? dlg.close() : open(); return; }
    const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (e.key === '/' && !typing && !dlg.open && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); open(); }
  });
  window.__cmdk = open;
})();
