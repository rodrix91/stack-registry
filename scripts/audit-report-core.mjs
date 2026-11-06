// Validate npm audit's machine-readable summary before printing any counts.
// An incomplete or contradictory report must not be shown as zero findings.
const SEVERITIES = ['info', 'low', 'moderate', 'high', 'critical'];

// npm audit JSON is external data, and its names/fix suggestions must not
// create fake GitHub workflow annotations or unbounded console output.
// JSON quoting escapes C0 controls; escape extra terminal/bidi controls too.
export function auditLogLabel(value) {
  const raw = String(value);
  const clipped = raw.length > 160 ? raw.slice(0, 160) + '…[truncated]' : raw;
  return JSON.stringify(clipped).replace(
    /[\u007f-\u009f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,
    (char) => '\\u' + char.codePointAt(0).toString(16).padStart(4, '0'),
  );
}

// Avoid using truthiness for npm advisory scope. An omitted or malformed
// isDirect property must not be misreported as a transitive dependency.
export function describeAuditScope(value) {
  if (value === true) return 'direct';
  if (value === false) return 'transitive';
  return 'scope unknown';
}

// Only advertise an exact upgrade when npm supplies complete metadata.
// Otherwise report uncertainty instead of printing undefined package data.
export function describeAuditFix(value) {
  if (value === false) return 'no suggested fix';
  if (value === true) return 'fix suggested';
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || typeof value.name !== 'string' || !value.name.trim()
      || typeof value.version !== 'string' || !value.version.trim()
      || typeof value.isSemVerMajor !== 'boolean') {
    return 'fix status unknown';
  }
  return 'fix: ' + auditLogLabel(value.name) + '@' + auditLogLabel(value.version)
    + (value.isSemVerMajor ? ' (major)' : '');
}

export function summarizeAuditReport(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    throw new Error('npm audit did not return a JSON object');
  }
  // npm audit can return a top-level error envelope. Never report a clean
  // audit merely because another part of the response looks consistent.
  if (Object.hasOwn(report, 'error')) {
    throw new Error('npm audit returned an error instead of a verified report');
  }
  const totals = report.metadata?.vulnerabilities;
  const vulnerabilities = report.vulnerabilities;
  if (!totals || typeof totals !== 'object' || Array.isArray(totals)
      || !vulnerabilities || typeof vulnerabilities !== 'object' || Array.isArray(vulnerabilities)) {
    throw new Error('npm audit is missing vulnerability metadata or advisory details');
  }

  // npm versions may omit info when the count is zero. Every other count,
  // including total, is required and must be a non-negative safe integer.
  const normalized = {};
  for (const severity of SEVERITIES) {
    const value = severity === 'info' && totals.info === undefined ? 0 : totals[severity];
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error('npm audit returned an invalid ' + severity + ' count');
    }
    normalized[severity] = value;
  }
  if (!Number.isSafeInteger(totals.total) || totals.total < 0) {
    throw new Error('npm audit returned an invalid total count');
  }
  const sum = SEVERITIES.reduce((count, severity) => count + normalized[severity], 0);
  if (!Number.isSafeInteger(sum) || sum !== totals.total) {
    throw new Error('npm audit severity counts do not match the reported total');
  }

  const advisories = Object.entries(vulnerabilities).sort(([a], [b]) => a.localeCompare(b));
  // Never present an incomplete result as "zero vulnerabilities" or print
  // positive totals when npm supplied no affected package details.
  if ((totals.total === 0) !== (advisories.length === 0)) {
    throw new Error('npm audit advisory details contradict the reported vulnerability total');
  }
  const detailCounts = Object.fromEntries(SEVERITIES.map((severity) => [severity, 0]));
  for (const [name, advisory] of advisories) {
    if (!advisory || typeof advisory !== 'object' || Array.isArray(advisory)) {
      throw new Error('npm audit returned malformed advisory details for ' + auditLogLabel(name));
    }
    if (!SEVERITIES.includes(advisory.severity) || normalized[advisory.severity] === 0) {
      throw new Error('npm audit advisory severity contradicts metadata for ' + auditLogLabel(name));
    }
    detailCounts[advisory.severity] += 1;
  }
  // npm's vulnerability metadata counts affected packages by severity. Matching
  // totals alone is insufficient: a truncated or shifted advisory list can
  // preserve a positive total while hiding affected package names.
  if (advisories.length !== totals.total) {
    throw new Error('npm audit advisory count does not match the reported total');
  }
  for (const severity of SEVERITIES) {
    if (detailCounts[severity] !== normalized[severity]) {
      throw new Error('npm audit advisory severity counts do not match metadata for ' + severity);
    }
  }
  return { totals: { ...normalized, total: totals.total }, advisories };
}
