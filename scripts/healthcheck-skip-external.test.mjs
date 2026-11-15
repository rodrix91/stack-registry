import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The healthcheck is a top-level CLI with process.exit(). Execute it in a
// separate Node process and replace fetch before importing the CLI. This
// proves --skip-external never contacts newsletter, checkout or HTML targets,
// without using the network or depending on a live website.
test('skip-external checks unsafe links but makes no outbound service requests', () => {
  const bootstrap = `
    const allowed = 'https://registry.example.org';
    globalThis.fetch = async (input) => {
      const url = new URL(input);
      if (url.origin !== allowed) {
        process.stderr.write('UNEXPECTED_EXTERNAL_FETCH\\n');
        throw new Error('external request made in skip mode');
      }
      const home = '<html><head><meta name="google-site-verification" ' +
        'content="JAC6HnFJKS9AK7ligZgx1ZbeZGZWmVEsYp6LdNs8ibg"></head>' +
        '<body><a href="https://stackregistry.substack.com/subscribe">Newsletter</a>' +
        '<a href="http://127.0.0.1:8080/admin">Unsafe link</a></body></html>';
      const path = url.pathname;
      const body = path === '/' ? home
        : path.endsWith('.json') ? '{"count":0,"listings":[]}'
        : path.startsWith('/llms') ? '# Sample documentation'
        : path === '/rss.xml' ? '<rss />' : 'missing sitemap';
      const status = path === '/sitemap-index.xml' ? 404 : 200;
      const type = path === '/' ? 'text/html' : path.endsWith('.json')
        ? 'application/json' : 'text/plain';
      const response = new Response(body, {
        status, headers: { 'content-type': type },
      });
      Object.defineProperty(response, 'url', { value: url.href });
      return response;
    };
  `;
  const cli = fileURLToPath(new URL('./healthcheck.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [
    '--import', 'data:text/javascript,' + encodeURIComponent(bootstrap),
    cli, '--base=https://registry.example.org', '--skip-external',
  ], { encoding: 'utf8', timeout: 15000 });
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.doesNotMatch(result.stderr, /UNEXPECTED_EXTERNAL_FETCH/);
  assert.match(result.stdout, /unsafe or unsupported HTML link\/form target\(s\) rejected/);
  assert.match(result.stdout, /Result:/);
});
