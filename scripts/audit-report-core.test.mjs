import test from 'node:test';
import assert from 'node:assert/strict';
import { auditLogLabel, describeAuditFix, describeAuditScope, summarizeAuditReport } from './audit-report-core.mjs';

const counts = { info: 0, low: 0, moderate: 1, high: 1, critical: 0, total: 2 };
const report = () => ({
  metadata: { vulnerabilities: { ...counts } },
  vulnerabilities: {
    zeta: { severity: 'high', isDirect: false, fixAvailable: false },
    alpha: { severity: 'moderate', isDirect: true, fixAvailable: true },
  },
});

test('reports verified counts and sorted advisory names', () => {
  const result = summarizeAuditReport(report());
  assert.deepEqual(result.totals, counts);
  assert.deepEqual(result.advisories.map(([name]) => name), ['alpha', 'zeta']);
});

test('rejects npm audit error envelopes even with plausible vulnerability counts', () => {
  // A network/registry failure must never be presented as a verified
  // zero-finding audit, including when partial totals look consistent.
  for (const value of [{ code: 'EAUDITNOLOCK' }, null, '', false]) {
    const clean = {
      metadata: {
        vulnerabilities: {
          info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0,
        },
      },
      vulnerabilities: {},
      error: value,
    };
    assert.throws(
      () => summarizeAuditReport(clean),
      /npm audit returned an error/,
      JSON.stringify(value),
    );
  }
  const withFindings = report();
  withFindings.error = { code: 'ECONNRESET', summary: 'Audit request incomplete' };
  assert.throws(() => summarizeAuditReport(withFindings), /npm audit returned an error/);
});

test('accepts npm audit reports omitting zero info severity', () => {
  const input = report();
  delete input.metadata.vulnerabilities.info;
  assert.equal(summarizeAuditReport(input).totals.info, 0);
});

test('rejects missing, fractional, negative, and contradictory severity totals', () => {
  const cases = [
    undefined, null, [], {},
    { ...report(), metadata: undefined },
    { ...report(), vulnerabilities: [] },
    { ...report(), vulnerabilities: null },
    { ...report(), metadata: { vulnerabilities: [] } },
    { ...report(), metadata: { vulnerabilities: { ...counts, total: 1 } } },
    { ...report(), metadata: { vulnerabilities: { ...counts, moderate: -1 } } },
    { ...report(), metadata: { vulnerabilities: { ...counts, high: 1.5 } } },
    { ...report(), metadata: { vulnerabilities: { ...counts, low: '0' } } },
    { ...report(), metadata: { vulnerabilities: { ...counts, critical: undefined } } },
    { ...report(), metadata: { vulnerabilities: { ...counts, total: Number.MAX_SAFE_INTEGER + 1 } } },
    { ...report(), metadata: { vulnerabilities: { ...counts, info: null } } },
  ];
  for (const input of cases) {
    assert.throws(() => summarizeAuditReport(input), Error, JSON.stringify(input));
  }
});

test('rejects malformed individual advisory entries', () => {
  for (const advisory of [null, [], 'not-an-advisory', 1]) {
    const input = report();
    input.vulnerabilities.alpha = advisory;
    assert.throws(() => summarizeAuditReport(input), /malformed advisory details/);
  }
});

test('rejects a clean summary that still contains vulnerability entries', () => {
  const input = report();
  input.metadata.vulnerabilities = {
    info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0,
  };
  assert.throws(() => summarizeAuditReport(input), /advisory details contradict.*total/);
});

test('rejects positive vulnerability counts without the expected details', () => {
  const input = report();
  input.vulnerabilities = {};
  assert.throws(() => summarizeAuditReport(input), /advisory details contradict.*total/);
});

test('rejects advisory severities absent from the reported counts', () => {
  const cases = [
    { severity: 'critical' },
    { severity: 'low' },
    { severity: 'unknown' },
    { severity: undefined },
    { severity: 3 },
  ];
  for (const replacement of cases) {
    const input = report();
    input.vulnerabilities.alpha = { ...input.vulnerabilities.alpha, ...replacement };
    assert.throws(
      () => summarizeAuditReport(input),
      /advisory severity contradicts metadata/,
      JSON.stringify(replacement),
    );
  }
});

test('rejects truncated and inflated nonempty advisory lists', () => {
  const missing = report();
  delete missing.vulnerabilities.alpha;
  assert.throws(() => summarizeAuditReport(missing), /advisory count does not match/);

  const extra = report();
  extra.vulnerabilities.beta = { severity: 'moderate', fixAvailable: false };
  assert.throws(() => summarizeAuditReport(extra), /advisory count does not match/);
});

test('rejects shifted severity details even when their count and total still match', () => {
  const input = report();
  input.vulnerabilities.alpha.severity = 'high';
  // Previous validation accepted two high-severity details despite metadata
  // claiming one moderate and one high affected package.
  assert.equal(Object.keys(input.vulnerabilities).length, input.metadata.vulnerabilities.total);
  assert.throws(() => summarizeAuditReport(input), /advisory severity counts do not match metadata/);
});

test('accepts a complete report where severity counts match the listed advisories', () => {
  const input = report();
  assert.deepEqual(summarizeAuditReport(input).totals, counts);
  input.metadata.vulnerabilities = {
    info: 0, low: 0, moderate: 2, high: 0, critical: 0, total: 2,
  };
  input.vulnerabilities.zeta.severity = 'moderate';
  assert.equal(summarizeAuditReport(input).advisories.length, 2);
});

test('accepts a genuine zero-finding shape without inventing advisories', () => {
  const result = summarizeAuditReport({
    metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 } },
    vulnerabilities: {},
  });
  assert.equal(result.totals.total, 0);
  assert.deepEqual(result.advisories, []);
});

test('audit log labels remain one line, bounded, and resistant to fake annotations', () => {
  const unsafe = 'package\n::error::forged\u001b[31m\u202e' + 'x'.repeat(30_000);
  const label = auditLogLabel(unsafe);
  assert.ok(label.length < 240);
  assert.ok(!/[\u0000-\u001f\u007f-\u009f\u202e]/u.test(label));
  assert.ok(label.includes('\\n'));
  assert.ok(label.includes('\\u001b'));
  assert.ok(label.includes('\\u202e'));
  assert.ok(label.includes('[truncated]'));
  assert.equal(auditLogLabel('@scope/normal-pkg'), '"@scope/normal-pkg"');
  assert.equal(auditLogLabel('\u2028\u2029'), '"\\u2028\\u2029"');
});


test('scope reports only boolean values as direct or transitive', () => {
  assert.equal(describeAuditScope(true), 'direct');
  assert.equal(describeAuditScope(false), 'transitive');
  for (const invalid of [undefined, null, 0, 1, '', 'false', 'true', [], {}]) {
    assert.equal(describeAuditScope(invalid), 'scope unknown');
  }
});

test('fix hints require a complete npm package/version object', () => {
  assert.equal(describeAuditFix(true), 'fix suggested');
  assert.equal(describeAuditFix(false), 'no suggested fix');
  assert.equal(describeAuditFix({
    name: '@scope/example', version: '2.3.0', isSemVerMajor: false,
  }), 'fix: "@scope/example"@"2.3.0"');
  assert.equal(describeAuditFix({
    name: 'example', version: '3.0.0', isSemVerMajor: true,
  }), 'fix: "example"@"3.0.0" (major)');

  for (const invalid of [
    undefined, null, 1, 0, '', 'update', [], {},
    { name: 'example', version: '3.0.0' },
    { name: 'example', version: '3.0.0', isSemVerMajor: 'false' },
    { name: 'example', version: 3, isSemVerMajor: false },
    { name: ' ', version: '3.0.0', isSemVerMajor: false },
    { name: 'example', version: ' ', isSemVerMajor: false },
  ]) {
    assert.equal(describeAuditFix(invalid), 'fix status unknown');
  }
});

test('fix package and version strings are bounded and log safe', () => {
  const tail = 'PRIVATE-TAIL';
  const fix = describeAuditFix({
    name: 'package\n::error::fake\u001b' + 'A'.repeat(300) + tail,
    version: '2.0.0\u202e\n' + 'B'.repeat(300) + tail,
    isSemVerMajor: true,
  });
  assert.ok(fix.length < 500);
  assert.ok(!/[\u0000-\u001f\u007f-\u009f\u202e]/u.test(fix));
  assert.ok(!fix.includes(tail));
  assert.ok(fix.includes('[truncated]'));
  assert.ok(fix.includes('(major)'));
});

test('invalid npm audit package names are escaped even in failure messages', () => {
  const unsafe = 'package\n::error::forged\u001b[31m';
  const input = report();
  input.vulnerabilities = {
    [unsafe]: null,
    ...input.vulnerabilities,
  };
  assert.throws(
    () => summarizeAuditReport(input),
    (error) => error instanceof Error
      && /malformed advisory details/.test(error.message)
      && !error.message.includes('\n')
      && !error.message.includes('\u001b')
      && !error.message.includes('::error::forged\n'),
  );
});
