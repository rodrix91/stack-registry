import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchWithSafeRedirects, MAX_PROBE_REDIRECTS } from './safe-http-fetch.mjs';

const BASE = 'https://registry.example.test';
const redirect = (location, status = 302) =>
  new Response(null, { status, headers: { location } });

test('normal public redirects are followed and retain the original HEAD method', async () => {
  const seen = [];
  const fakeFetch = async (url, options) => {
    seen.push([url, options.method, options.redirect]);
    if (seen.length === 1) return redirect('/new?view=all', 301);
    if (seen.length === 2) return redirect('https://docs.example.org/final', 308);
    return new Response(null, { status: 200 });
  };
  const result = await fetchWithSafeRedirects(
    'https://docs.example.org/old', { method: 'HEAD' }, BASE, fakeFetch,
  );
  assert.equal(result.status, 200);
  assert.deepEqual(seen, [
    ['https://docs.example.org/old', 'HEAD', 'manual'],
    ['https://docs.example.org/new?view=all', 'HEAD', 'manual'],
    ['https://docs.example.org/final', 'HEAD', 'manual'],
  ]);
});

test('internal relative redirects remain usable while cross-origin redirects are stopped', async () => {
  const internal = [];
  const response = await fetchWithSafeRedirects(BASE + '/old', { method: 'GET' }, BASE,
    async (url) => {
      internal.push(url);
      return internal.length === 1 ? redirect('/new') : new Response('ok');
    });
  assert.equal(await response.text(), 'ok');
  assert.deepEqual(internal, [BASE + '/old', BASE + '/new']);

  const seen = [];
  await assert.rejects(
    fetchWithSafeRedirects(BASE + '/old', {}, BASE, async (url) => {
      seen.push(url);
      return redirect('https://different.example.org/');
    }),
    (error) => error.code === 'CROSS_ORIGIN_REDIRECT',
  );
  assert.deepEqual(seen, [BASE + '/old']);
});

test('direct local and private HTTP destinations never reach the fetcher', async () => {
  let calls = 0;
  for (const target of [
    'http://localhost:4321/', 'http://127.0.0.1:8080/',
    'http://169.254.169.254/latest/meta-data', 'https://[::1]/',
    'http://0x7f000001/admin', 'http://metadata.google.internal/',
  ]) {
    await assert.rejects(
      fetchWithSafeRedirects(target, {}, BASE, async () => {
        calls++;
        return new Response('must never happen');
      }),
      (error) => error.code === 'UNSAFE_TARGET', target,
    );
  }
  assert.equal(calls, 0);
});

test('public URL redirecting to a local destination is rejected before a second request', async () => {
  for (const location of [
    'http://127.0.0.1:8080/admin',
    'http://169.254.169.254/latest/meta-data/',
    'https://[::1]/',
    'http://private.internal/',
    '//localhost/private',
  ]) {
    let calls = 0;
    await assert.rejects(
      fetchWithSafeRedirects('https://docs.example.org/start', {}, BASE, async () => {
        calls++;
        return redirect(location);
      }),
      (error) => error.code === 'UNSAFE_TARGET', location,
    );
    assert.equal(calls, 1, location);
  }
});


test('unqualified redirect targets cannot become private DNS requests', async () => {
  for (const target of [
    'https://intranet/admin',
    'https://METADATA/latest/',
    'https://printer./health',
    '//backoffice/private',
  ]) {
    let calls = 0;
    await assert.rejects(
      fetchWithSafeRedirects('https://docs.example.org/start', {}, BASE, async () => {
        calls++;
        return redirect(target, 307);
      }),
      (error) => error.code === 'UNSAFE_TARGET'
        && !error.message.includes(target),
      target,
    );
    assert.equal(calls, 1, 'the redirected hostname must not be contacted');
  }

  let directRequests = 0;
  await assert.rejects(
    fetchWithSafeRedirects('https://intranet/reports', {}, BASE, async () => {
      directRequests++;
      return new Response('should never happen');
    }),
    (error) => error.code === 'UNSAFE_TARGET',
  );
  assert.equal(directRequests, 0);
});

test('external redirects cannot inherit a private preview base exemption', async () => {
  const publicUrl = 'https://docs.example.org/start';
  for (const base of [
    'http://127.0.0.1:4321',
    'http://localhost:4321',
    'http://preview.internal:4321',
    'http://home.arpa:4321',
  ]) {
    const visited = [];
    await assert.rejects(
      fetchWithSafeRedirects(publicUrl, { method: 'HEAD' }, base, async (url) => {
        visited.push(url);
        return redirect(base + '/admin?session=private-token', 302);
      }),
      (error) => error.code === 'UNSAFE_TARGET'
        && !error.message.includes('private-token')
        && !error.message.includes(base),
      base,
    );
    assert.deepEqual(visited, [publicUrl],
      'external healthchecks must not contact a redirected private preview');
  }
});

test('direct internal preview requests may still follow same-origin redirects', async () => {
  const base = 'http://127.0.0.1:4321';
  const visited = [];
  const response = await fetchWithSafeRedirects(
    base + '/old', { method: 'HEAD' }, base, async (url) => {
      visited.push(url);
      return visited.length === 1
        ? redirect('/new', 301) : new Response(null, { status: 204 });
    },
  );
  assert.equal(response.status, 204);
  assert.deepEqual(visited, [base + '/old', base + '/new']);
});

test('unsafe redirect protocols and broken URLs fail without following', async () => {
  for (const location of [
    'file:///etc/passwd', 'javascript:alert(1)',
    'https:///wrong.example/docs', 'https://broken.example\\path',
  ]) {
    let calls = 0;
    await assert.rejects(
      fetchWithSafeRedirects('https://docs.example.org/start', {}, BASE, async () => {
        calls++;
        return redirect(location);
      }),
      (error) => error.code === 'UNSAFE_REDIRECT', location,
    );
    assert.equal(calls, 1);
  }
});


test('ambiguous relative and absolute Location values are rejected before probing', async () => {
  // Use a minimal response stub to preserve the exact untrusted header bytes.
  // The Web Headers implementation may itself trim leading HTTP whitespace.
  const unsafe = [
    ' https://docs.example.org/next',
    '\t/docs/next',
    '/docs/next ',
    '/docs\\next',
    'https://docs.example.org/next\\file',
    '/path\nother',
    '/path\rnext',
    '/bad\u007fpath',
    '/bad\u009fpath',
    '/bad\uD800path',
  ];
  for (const location of unsafe) {
    let requests = 0;
    await assert.rejects(
      fetchWithSafeRedirects('https://docs.example.org/start', { method: 'HEAD' }, BASE,
        async () => {
          requests++;
          return { status: 302, headers: { get: () => location }, body: null };
        }),
      (error) => error.code === 'UNSAFE_REDIRECT'
        && !error.message.includes(location)
        && !error.message.includes('docs.example.org'),
      JSON.stringify(location),
    );
    assert.equal(requests, 1, 'invalid redirect must never be requested');
  }
});

test('encoded spaces and valid relative redirect paths still work', async () => {
  const locations = ['/docs%20with%20spaces', '../help?view=all', '/guides/%F0%9F%93%9A'];
  for (const location of locations) {
    const requested = [];
    const result = await fetchWithSafeRedirects(
      'https://docs.example.org/library/start', { method: 'HEAD' }, BASE,
      async (url) => {
        requested.push(url);
        return requested.length === 1
          ? redirect(location, 302) : new Response(null, { status: 200 });
      },
    );
    assert.equal(result.status, 200);
    assert.deepEqual(requested, [
      'https://docs.example.org/library/start',
      new URL(location, 'https://docs.example.org/library/start').href,
    ]);
  }
});

test('redirect loops stop after a bounded number of requests', async () => {
  let calls = 0;
  await assert.rejects(
    fetchWithSafeRedirects('https://docs.example.org/a', {}, BASE, async () => {
      calls++;
      return redirect('/a', 307);
    }),
    (error) => error.code === 'TOO_MANY_REDIRECTS',
  );
  assert.equal(calls, MAX_PROBE_REDIRECTS + 1);
});

test('non-redirect errors are returned to the healthcheck without retrying', async () => {
  let calls = 0;
  const response = await fetchWithSafeRedirects(
    'https://docs.example.org/missing', {}, BASE, async () => {
      calls++;
      return new Response('missing', { status: 404 });
    });
  assert.equal(response.status, 404);
  assert.equal(calls, 1);
});

test('credentialed redirect targets are hard failures without leaking secrets or fetching them', async () => {
  for (const location of [
    'https://user:topsecret@docs.example.org/private',
    'https://user@docs.example.org/private',
    'https://%75ser:%74opsecret@docs.example.org/private',
    '//user:topsecret@docs.example.org/private',
    'https://@docs.example.org/private',
  ]) {
    let requests = 0;
    await assert.rejects(
      fetchWithSafeRedirects('https://docs.example.org/start', { method: 'GET' }, BASE,
        async () => {
          requests++;
          return redirect(location);
        }),
      (error) => error.code === 'UNSAFE_REDIRECT'
        && !error.message.includes('topsecret')
        && !error.message.includes('docs.example.org'),
      'URL credentials must not be silently downgraded to a warning',
    );
    assert.equal(requests, 1, 'no second request may reach a credentialed redirect target');
  }
});

test('malformed original probe URLs remain explicitly invalid without executing a request', async () => {
  let requests = 0;
  await assert.rejects(
    fetchWithSafeRedirects('https://user:private@docs.example.org/', {}, BASE,
      async () => {
        requests++;
        return new Response('unsafe');
      }),
    (error) => error instanceof TypeError
      && /credentials are not allowed/.test(error.message)
      && !error.message.includes('private'),
  );
  assert.equal(requests, 0);
});

test('cross-origin redirects never replay headers, cookies, referrers or credentials', async () => {
  const controller = new AbortController();
  const options = {
    method: 'HEAD',
    signal: controller.signal,
    headers: new Headers({
      authorization: 'Bearer do-not-forward',
      cookie: 'session=do-not-forward',
      'x-api-key': 'do-not-forward',
      'user-agent': 'StackRegistry-Healthcheck/1.0',
    }),
    credentials: 'include',
    referrer: 'https://example.org/private?token=do-not-forward',
    referrerPolicy: 'unsafe-url',
  };
  const visited = [];
  const result = await fetchWithSafeRedirects(
    'https://docs.example.org/start', options, BASE, async (url, init) => {
      visited.push([url, init]);
      if (visited.length === 1) return redirect('https://other.example.org/landing');
      if (visited.length === 2) return redirect('https://docs.example.org/return');
      return new Response(null, { status: 200 });
    },
  );
  assert.equal(result.status, 200);
  assert.deepEqual(visited.map(([url]) => url), [
    'https://docs.example.org/start',
    'https://other.example.org/landing',
    'https://docs.example.org/return',
  ]);
  const first = visited[0][1];
  assert.equal(first.headers.get('authorization'), 'Bearer do-not-forward');
  assert.equal(first.redirect, 'manual');
  for (const [, init] of visited.slice(1)) {
    assert.equal(Object.hasOwn(init, 'headers'), false);
    assert.equal(Object.hasOwn(init, 'body'), false);
    assert.equal(Object.hasOwn(init, 'referrer'), false);
    assert.equal(init.credentials, 'omit');
    assert.equal(init.referrerPolicy, 'no-referrer');
    assert.equal(init.method, 'HEAD');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.signal, controller.signal);
  }
  // Do not mutate the options supplied by the caller.
  assert.equal(options.headers.get('authorization'), 'Bearer do-not-forward');
  assert.equal(options.credentials, 'include');
});

test('same-origin redirects retain request headers and explicit method', async () => {
  const seen = [];
  await fetchWithSafeRedirects('https://docs.example.org/a', {
    method: 'HEAD', headers: [['x-api-key', 'same-origin-only']],
  }, BASE, async (url, options) => {
    seen.push([url, options]);
    return seen.length === 1 ? redirect('/next') : new Response(null, { status: 204 });
  });
  assert.equal(seen.length, 2);
  for (const [, options] of seen) {
    assert.deepEqual(options.headers, [['x-api-key', 'same-origin-only']]);
    assert.equal(options.method, 'HEAD');
    assert.equal(options.redirect, 'manual');
  }
});

test('a cross-origin redirect never forwards a writable method or request payload', async () => {
  let calls = 0;
  await assert.rejects(
    fetchWithSafeRedirects('https://docs.example.org/upload', {
      method: 'POST', body: 'secret-post-payload', headers: { authorization: 'Bearer secret' },
    }, BASE, async () => {
      calls++;
      return redirect('https://other.example.org/upload', 307);
    }),
    (error) => error.code === 'UNSAFE_REDIRECT'
      && !error.message.includes('secret')
      && !error.message.includes('other.example.org'),
  );
  assert.equal(calls, 1, 'the cross-origin destination must not be contacted');
});

test('same-origin redirects never repeat non-read-only requests or their payloads', async () => {
  // A server can redirect a POST to an internal administrative endpoint.
  // The URL is still same-origin, but following it must not replay a write.
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    for (const status of [301, 302, 303, 307, 308]) {
      let calls = 0;
      const original = {
        method, body: 'do-not-replay-private-request-payload',
        headers: { authorization: 'Bearer do-not-leak' },
      };
      await assert.rejects(
        fetchWithSafeRedirects('https://docs.example.org/submit', original, BASE,
          async () => {
            calls++;
            return redirect('/admin/update', status);
          }),
        (error) => error.code === 'UNSAFE_REDIRECT'
          && !error.message.includes('private')
          && !error.message.includes('authorization')
          && !error.message.includes('/admin'),
        `${method} with HTTP ${status} must never be replayed`,
      );
      assert.equal(calls, 1, `${method} with HTTP ${status} sent a second request`);
      assert.equal(original.method, method, 'caller options remain unchanged');
      assert.equal(original.body, 'do-not-replay-private-request-payload');
    }
  }
});

test('a non-redirect response does not change a caller-supplied method', async () => {
  let calls = 0;
  const response = await fetchWithSafeRedirects('https://docs.example.org/submit', {
    method: 'POST', body: 'payload',
  }, BASE, async (_url, init) => {
    calls++;
    assert.equal(init.method, 'POST');
    assert.equal(init.body, 'payload');
    assert.equal(init.redirect, 'manual');
    return new Response(null, { status: 204 });
  });
  assert.equal(response.status, 204);
  assert.equal(calls, 1);
});
