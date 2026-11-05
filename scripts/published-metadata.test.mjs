import test from 'node:test';
import assert from 'node:assert/strict';
import { publishedMetadataProblems } from './published-metadata.mjs';

const base = Object.freeze({
  slug: 'one',
  name: 'Example',
  repo: 'acme/server',
  stars: 12,
  pushed: '2024-02-29',
  verified: '2024-02-29',
  rid: 'SR-001',
  archived: false,
});

test('valid active and archived records respect group ordering', () => {
  const rows = [
    base,
    { ...base, slug: 'two', rid: 'SR-002', stars: 12 },
    { ...base, slug: 'three', rid: 'SR-003', stars: 6 },
    { ...base, slug: 'four', rid: 'SR-004', archived: true, stars: 55 },
    { ...base, slug: 'five', rid: 'SR-005', archived: true, stars: 2 },
  ];
  assert.deepEqual(publishedMetadataProblems(rows), []);
});

test('a non-array, empty catalog or non-object record is rejected', () => {
  assert.match(publishedMetadataProblems(null).join(' '), /nonempty array/);
  assert.match(publishedMetadataProblems([]).join(' '), /nonempty array/);
  assert.match(publishedMetadataProblems([null]).join(' '), /not an object/);
  assert.match(publishedMetadataProblems([[]]).join(' '), /not an object/);
});

test('invalid stars are not silently accepted or ranked', () => {
  for (const stars of [-1, 1.5, '12', null, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const problems = publishedMetadataProblems([{ ...base, stars }]);
    assert.ok(problems.some((issue) => issue.includes('nonnegative safe integer')), String(stars));
  }
  assert.deepEqual(publishedMetadataProblems([{ ...base, stars: 0 }]), []);
});

test('real dates accept leap days and reject impossible UTC calendar days', () => {
  for (const pushed of ['2024-02-29', '2026-10-30']) {
    assert.deepEqual(publishedMetadataProblems([{ ...base, pushed }]), []);
  }
  for (const pushed of [
    '', null, 'yesterday', '2026-02-29', '2026-02-30',
    '2026-04-31', '2026-13-01', '2026-00-10', '2026-10-00',
    '2026-10-30T12:00:00Z', '2026-1-3',
  ]) {
    const issues = publishedMetadataProblems([{ ...base, pushed }]);
    assert.ok(issues.some((issue) => issue.includes('real YYYY-MM-DD')), String(pushed));
  }
});

test('published push dates cannot claim impossible future upstream activity', () => {
  const issues = publishedMetadataProblems([{ ...base, pushed: '2999-01-01' }]);
  assert.ok(issues.some((issue) => issue.includes('pushed must be a real YYYY-MM-DD UTC date')));
  assert.ok(issues.some((issue) => issue.includes('not in the future')));
  assert.deepEqual(publishedMetadataProblems([{ ...base, pushed: '2024-02-29' }]), []);
});

test('unverified, impossible or future source checks cannot be published as verified', () => {
  for (const verified of [undefined, null, '', 'invalid', '2026-02-30', '2026-13-01', '2026-1-3', '2099-12-31']) {
    const problems = publishedMetadataProblems([{ ...base, verified }]);
    assert.ok(problems.some((issue) => issue.includes('verified must be a real, non-future')), String(verified));
  }
  assert.deepEqual(publishedMetadataProblems([{ ...base, verified: '2024-02-29' }]), []);
});

test('untrusted repository names and missing names fail the published metadata gate', () => {
  for (const repo of ['../secrets', 'acme/../secret', 'https://github.com/acme/server', 'acme/server/extra', 42]) {
    assert.match(publishedMetadataProblems([{ ...base, repo }]).join(' '), /GitHub owner\/repository/);
  }
  for (const name of ['', '  ', null]) {
    assert.match(publishedMetadataProblems([{ ...base, name }]).join(' '), /missing display name/);
  }
});

test('duplicate and malformed public registry IDs are rejected', () => {
  const second = { ...base, slug: 'two', stars: 8 };
  assert.match(publishedMetadataProblems([base, second]).join(' '), /duplicate registry ID/);
  for (const rid of ['SR-000', 'SR-1', 'SR--001', 'SR-ABC', '001', '', null]) {
    assert.match(publishedMetadataProblems([{ ...base, rid }]).join(' '), /invalid registry ID/);
  }
  assert.deepEqual(publishedMetadataProblems([{ ...base, rid: 'SR-1000' }]), []);
});

test('active listings cannot follow archives and star ranks must descend within each group', () => {
  const archived = { ...base, slug: 'archive', archived: true, stars: 30, rid: 'SR-002' };
  const activeLate = { ...base, slug: 'late', stars: 20, rid: 'SR-003' };
  assert.match(publishedMetadataProblems([base, archived, activeLate]).join(' '), /active listing follows archived/);
  const higherActive = { ...base, slug: 'higher', stars: 40, rid: 'SR-002' };
  assert.match(publishedMetadataProblems([base, higherActive]).join(' '), /not descending/);
  const lowerArchived = { ...base, slug: 'archived-low', stars: 2, archived: true, rid: 'SR-003' };
  assert.match(publishedMetadataProblems([base, lowerArchived, archived]).join(' '), /not descending/);
});

test('public catalog slugs must be URL-safe and unique in the metadata validator', () => {
  for (const slug of ['', 'Two', 'two words', 'two--words', 'two-', '-two', 'a/b', '../secret', null, 10]) {
    const problems = publishedMetadataProblems([{ ...base, slug }]);
    assert.ok(problems.some((problem) => problem.includes('URL-safe lowercase identifier')), String(slug));
  }
  const duplicate = { ...base, rid: 'SR-002', stars: 11 };
  assert.match(publishedMetadataProblems([base, duplicate]).join(' '), /duplicate listing slug/);
  assert.deepEqual(publishedMetadataProblems([{ ...base, slug: '21st-dev-magic' }]), []);
});

test('published archive status must be an actual boolean', () => {
  for (const archived of [undefined, null, 0, 1, '', 'false', 'true', [], {}]) {
    const problems = publishedMetadataProblems([{ ...base, archived }]);
    assert.ok(problems.some((problem) => problem.includes('archived must be a boolean')), String(archived));
  }
  assert.deepEqual(publishedMetadataProblems([{ ...base, archived: true }]), []);
  assert.deepEqual(publishedMetadataProblems([{ ...base, archived: false }]), []);
});

test('registry IDs use one canonical representation for each positive integer', () => {
  for (const rid of ['SR-0001', 'SR-00001', 'SR-0010', 'SR-000999', 'SR-000', 'SR-0000']) {
    const problems = publishedMetadataProblems([{ ...base, rid }]);
    assert.ok(problems.some((problem) => problem.includes('invalid registry ID')), rid);
  }
  for (const rid of ['SR-001', 'SR-009', 'SR-010', 'SR-099', 'SR-100', 'SR-999', 'SR-1000']) {
    assert.deepEqual(publishedMetadataProblems([{ ...base, rid }]), [], rid);
  }
  // Different textual IDs for the same number must not evade the identity gate.
  const alias = { ...base, slug: 'another', rid: 'SR-0001', stars: 11 };
  assert.match(publishedMetadataProblems([base, alias]).join(' '), /invalid registry ID/);
});

test('public outbound URLs must not contain credentials or disguised hosts', () => {
  const valid = { ...base, homepage: 'https://example.dev/docs?lang=en', readme: 'https://github.com/acme/server#readme' };
  assert.deepEqual(publishedMetadataProblems([valid]), []);
  for (const field of ['homepage', 'readme']) {
    for (const url of [
      'https://user:password@example.dev/',
      'https://user@example.dev/',
      'https://:password@example.dev/',
      'https://github.com:token@attacker.example/README',
    ]) {
      const problems = publishedMetadataProblems([{ ...base, [field]: url }]);
      assert.ok(
        problems.some((issue) => issue.includes(field + ' must be an https URL without credentials')),
        field + ': ' + url,
      );
    }
  }
});

test('public links require explicit HTTPS authority and no hidden control whitespace', () => {
  for (const field of ['homepage', 'readme']) {
    for (const value of [
      'https:example.dev',
      'https:/example.dev',
      'https:///example.dev',
      'https://example.dev\n',
      'https://example.dev\t/',
      ' https://example.dev/',
    ]) {
      const problems = publishedMetadataProblems([{ ...base, [field]: value }]);
      assert.ok(problems.some((issue) => issue.includes(field + ' must be an https URL')), field + ': ' + JSON.stringify(value));
    }
  }
  // Proper absolute HTTPS links and escaped spaces in paths remain valid.
  assert.deepEqual(publishedMetadataProblems([{ ...base, homepage: 'https://example.dev/a%20b', readme: 'HTTPS://github.com/acme/server#readme' }]), []);
});

test('outbound homepage and readme links must use https', () => {
  assert.deepEqual(publishedMetadataProblems([{ ...base, homepage: 'https://example.dev/', readme: 'https://github.com/acme/server#readme' }]), []);
  assert.deepEqual(publishedMetadataProblems([{ ...base, homepage: null }]), []);
  for (const homepage of ['http://example.dev/', 'javascript:alert(1)', 'example.dev', 42]) {
    const problems = publishedMetadataProblems([{ ...base, homepage }]);
    assert.ok(problems.some((issue) => issue.includes('homepage must be an https URL')), String(homepage));
  }
  assert.ok(publishedMetadataProblems([{ ...base, readme: 'http://github.com/acme/server' }]).some((issue) => issue.includes('readme must be an https URL')));
});

test('catalog outbound link checks match strict live healthcheck Unicode rules', () => {
  for (const field of ['homepage', 'readme']) {
    for (const value of [
      'https://example.dev/path\u0080control',
      'https://example.dev/path\u009fcontrol',
      'https://example.dev/bad\uD800segment',
      'https://example.dev/bad\uDC00segment',
    ]) {
      const issues = publishedMetadataProblems([{ ...base, [field]: value }]);
      assert.ok(
        issues.some((issue) => issue.includes(field + ' must be an https URL')),
        field + ': ' + JSON.stringify(value),
      );
    }
    for (const value of [
      'https://example.dev/emoji/😀',
      'https://example.dev/encoded/%EF%BF%BD',
    ]) {
      assert.deepEqual(publishedMetadataProblems([{ ...base, [field]: value }]), [], value);
    }
  }
});

test('public catalog links cannot reference local or private-network destinations', () => {
  const privateUrls = [
    'https://localhost/admin',
    'https://LOCALHOST./settings',
    'https://app.local/guide',
    'https://admin.internal/report',
    'https://printer.lan/manual',
    'https://router.home.arpa/docs',
    'https://127.0.0.1:8443/private',
    'https://10.1.2.3/health',
    'https://169.254.169.254/latest/meta-data/',
    'https://[::1]/',
    'https://[2001:4860:4860::8888]/',
    'https://0x7f000001/metadata',
  ];
  for (const field of ['homepage', 'readme']) {
    for (const url of privateUrls) {
      const issues = publishedMetadataProblems([{ ...base, [field]: url }]);
      assert.ok(
        issues.some((issue) => issue.includes(field + ' must be an https URL without credentials')),
        field + ' should refuse a nonpublic HTTPS destination: ' + url,
      );
      assert.ok(!issues.join(' ').includes(url),
        'a rejected URL must not be echoed into catalog diagnostics');
    }
  }
  assert.deepEqual(publishedMetadataProblems([{
    ...base,
    homepage: 'https://docs.example.org/guide',
    readme: 'https://github.com/acme/server#readme',
  }]), [], 'normal public HTTPS sites must remain valid');
});

test('catalog metadata rejects unqualified internal DNS names in both link fields', () => {
  for (const field of ['homepage', 'readme']) {
    for (const value of [
      'https://intranet/', 'https://metadata/latest/',
      'https://BACKOFFICE:8443/', 'https://printer./admin',
    ]) {
      const problems = publishedMetadataProblems([{ ...base, [field]: value }]);
      assert.ok(problems.some((problem) =>
        problem.includes(field + ' must be an https URL without credentials')), field + ': ' + value);
      assert.ok(!problems.join(' ').includes(value), 'never log a rejected link');
    }
  }
  assert.deepEqual(publishedMetadataProblems([{
    ...base,
    homepage: 'https://docs.example.org/guide',
    readme: 'https://github.com/acme/server',
  }]), []);
});


test('invalid catalog slugs cannot forge log entries or expose untrusted values', () => {
  const unsafe = [
    'private-token-DO-NOT-LOG', 'one\n::error::forged CI failure',
    'one\rOVERWRITTEN', 'one\x1b[31mRED', 'one\u2028next log line',
    'one\u202efile spoof', 'a'.repeat(100000),
  ];
  for (const slug of unsafe) {
    const problems = publishedMetadataProblems([{ ...base, slug }]);
    const report = problems.join('\n');
    assert.match(report, /listing 1 \(invalid slug\): slug must be a URL-safe lowercase identifier/);
    assert.equal(report.includes(slug), false, 'never echo raw invalid slug');
    assert.equal(report.includes('::error::'), false);
    assert.equal(report.includes('DO-NOT-LOG'), false);
    assert.equal(report.includes('OVERWRITTEN'), false);
    assert.equal(report.includes('\x1b'), false);
    assert.equal(report.includes('\u2028'), false);
    assert.equal(report.includes('\u202e'), false);
  }
  // A bounded valid identifier is safe for API routes and diagnostic logs.
  assert.deepEqual(publishedMetadataProblems([{ ...base, slug: 'a'.repeat(120) }]), []);
  assert.match(publishedMetadataProblems([{ ...base, slug: 'a'.repeat(121) }]).join(' '),
    /URL-safe lowercase identifier/);

  // Valid slugs are still displayed to help locate other metadata errors.
  assert.match(
    publishedMetadataProblems([{ ...base, slug: 'safe-slug', stars: -1 }]).join(' '),
    /listing 1 \(safe-slug\): stars must be a nonnegative safe integer/,
  );
});

test('public catalog rejects undeclared per-listing fields without exposing their names or values', () => {
  const allowed = {
    ...base,
    path: '', category: 'tools', kind: 'mcp-server', auth: 'none',
    tags: ['analytics'], description: 'Example listing', license: 'MIT',
    owner: 'acme', homepage: 'https://example.org',
    readme: 'https://github.com/acme/server',
    configs: [], verification: 'Reviewed public repository',
    url: 'https://stack.example/servers/one/',
  };
  assert.deepEqual(publishedMetadataProblems([allowed]), []);
  for (const [key, value] of [
    ['private_debug', 'private-token-do-not-echo'],
    ['internal_notes', { contact: 'someone@example.org' }],
    ['draft_flags', ['unverified', 'internal']],
    ['\\n::error::injected', 'sensitive material'],
  ]) {
    const problems = publishedMetadataProblems([{ ...allowed, [key]: value }]);
    const diagnostic = problems.join(' ');
    assert.match(diagnostic, /unexpected public listing fields/);
    assert.equal(diagnostic.includes(key), false, 'unknown field name must be redacted');
    assert.equal(diagnostic.includes(String(value)), false, 'unknown field contents must be redacted');
    assert.equal(diagnostic.includes('private-token-do-not-echo'), false);
    assert.equal(diagnostic.includes('::error::'), false);
  }
});
