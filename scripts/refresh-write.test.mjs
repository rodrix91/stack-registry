import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commitListingChanges } from './refresh-write.mjs';

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'catalog-rollback-'));
  const first = join(directory, 'one.json');
  const second = join(directory, 'two.json');
  writeFileSync(first, '{"stars":1}\n');
  writeFileSync(second, '{"stars":2}\n');
  const changes = [
    { filePath: first, content: '{"stars":10}\n' },
    { filePath: second, content: '{"stars":20}\n' },
  ];
  const contents = () => [readFileSync(first, 'utf8'), readFileSync(second, 'utf8')];
  const names = () => readdirSync(directory).sort();
  return {
    first, second, changes, contents, names,
    cleanup: () => rmSync(directory, { recursive: true, force: true }),
  };
}

test('a successful batch replaces both listings and removes all staging files', () => {
  const f = fixture();
  try {
    assert.equal(commitListingChanges(f.changes, { suffix: 'success' }), 2);
    assert.deepEqual(f.contents(), ['{"stars":10}\n', '{"stars":20}\n']);
    assert.deepEqual(f.names(), ['one.json', 'two.json']);
  } finally { f.cleanup(); }
});

test('no changes means no writes', () => {
  const f = fixture();
  try {
    assert.equal(commitListingChanges([]), 0);
    assert.deepEqual(f.contents(), ['{"stars":1}\n', '{"stars":2}\n']);
    assert.deepEqual(f.names(), ['one.json', 'two.json']);
  } finally { f.cleanup(); }
});

test('failed staging of the second file leaves both originals untouched', () => {
  const f = fixture();
  try {
    let staged = 0;
    const ops = {
      ...fs,
      writeFileSync(path, content, options) {
        if (++staged === 2) throw new Error('synthetic staging failure');
        return fs.writeFileSync(path, content, options);
      },
    };
    assert.throws(
      () => commitListingChanges(f.changes, { suffix: 'stagefail', ops }),
      /synthetic staging failure/,
    );
    assert.deepEqual(f.contents(), ['{"stars":1}\n', '{"stars":2}\n']);
    assert.deepEqual(f.names(), ['one.json', 'two.json']);
  } finally { f.cleanup(); }
});

test('partially written second temporary file is removed without changing listings', () => {
  const f = fixture();
  try {
    let writes = 0;
    const ops = {
      ...fs,
      writeFileSync(fd, content) {
        if (++writes === 2) {
          fs.writeFileSync(fd, 'partial temporary bytes');
          throw new Error('synthetic partial stage write');
        }
        fs.writeFileSync(fd, content);
      },
    };
    assert.throws(
      () => commitListingChanges(f.changes, { suffix: 'partialstage', ops }),
      /synthetic partial stage write/,
    );
    assert.deepEqual(f.contents(), ['{"stars":1}\n', '{"stars":2}\n']);
    assert.deepEqual(f.names(), ['one.json', 'two.json']);
  } finally { f.cleanup(); }
});

test('partial backup copy failure removes only owned backup and staging files', () => {
  const f = fixture();
  try {
    let copies = 0;
    const ops = {
      ...fs,
      copyFileSync(source, target) {
        if (++copies === 2) {
          fs.writeFileSync(target, 'partial backup bytes');
          throw new Error('synthetic partial backup copy');
        }
        fs.copyFileSync(source, target);
      },
    };
    assert.throws(
      () => commitListingChanges(f.changes, { suffix: 'partialbackup', ops }),
      /synthetic partial backup copy/,
    );
    assert.deepEqual(f.contents(), ['{"stars":1}\n', '{"stars":2}\n']);
    assert.deepEqual(f.names(), ['one.json', 'two.json']);
  } finally { f.cleanup(); }
});

test('an existing temporary path is never deleted on exclusive-create collision', () => {
  const f = fixture();
  try {
    const foreign = f.first + '.tmp-existingtemp';
    fs.writeFileSync(foreign, 'external sentinel');
    assert.throws(
      () => commitListingChanges(f.changes, { suffix: 'existingtemp' }),
      (error) => error.code === 'EEXIST',
    );
    assert.equal(readFileSync(foreign, 'utf8'), 'external sentinel');
    assert.deepEqual(f.names(), ['one.json', 'one.json.tmp-existingtemp', 'two.json']);
    assert.deepEqual(f.contents(), ['{"stars":1}\n', '{"stars":2}\n']);
  } finally { f.cleanup(); }
});

test('an existing backup path is preserved while newly staged files are removed', () => {
  const f = fixture();
  try {
    const foreign = f.first + '.bak-existingbackup';
    fs.writeFileSync(foreign, 'external backup sentinel');
    assert.throws(
      () => commitListingChanges(f.changes, { suffix: 'existingbackup' }),
      (error) => error.code === 'EEXIST',
    );
    assert.equal(readFileSync(foreign, 'utf8'), 'external backup sentinel');
    assert.deepEqual(f.names(), ['one.json', 'one.json.bak-existingbackup', 'two.json']);
    assert.deepEqual(f.contents(), ['{"stars":1}\n', '{"stars":2}\n']);
  } finally { f.cleanup(); }
});

test('failed second install rolls back the first installed listing', () => {
  const f = fixture();
  try {
    let installs = 0;
    const ops = {
      ...fs,
      renameSync(source, target) {
        if (String(source).includes('.tmp-') && ++installs === 2) {
          throw new Error('synthetic second install failure');
        }
        return fs.renameSync(source, target);
      },
    };
    assert.throws(
      () => commitListingChanges(f.changes, { suffix: 'installfail', ops }),
      /synthetic second install failure/,
    );
    assert.deepEqual(f.contents(), ['{"stars":1}\n', '{"stars":2}\n']);
    assert.deepEqual(f.names(), ['one.json', 'two.json']);
  } finally { f.cleanup(); }
});

test('duplicate target paths are rejected and prior stages are cleaned', () => {
  const f = fixture();
  try {
    assert.throws(
      () => commitListingChanges([f.changes[0], f.changes[0]], { suffix: 'dupe' }),
      /duplicate listing destination/,
    );
    assert.deepEqual(f.contents(), ['{"stars":1}\n', '{"stars":2}\n']);
    assert.deepEqual(f.names(), ['one.json', 'two.json']);
  } finally { f.cleanup(); }
});

test('lexical aliases of the same destination are rejected as duplicates', () => {
  const f = fixture();
  try {
    // The secondary spelling reaches the same inode without a symlink.
    // A string-only duplicate check would incorrectly accept both changes.
    const alias = f.first.slice(0, -'one.json'.length) + './one.json';
    const before = f.contents();
    assert.notEqual(alias, f.first);
    assert.throws(
      () => commitListingChanges([
        f.changes[0],
        { filePath: alias, content: '{"stars":999}' + String.fromCharCode(10) },
      ], { suffix: 'alias' }),
      /duplicate listing destination/,
    );
    assert.deepEqual(f.contents(), before);
    assert.deepEqual(f.names(), ['one.json', 'two.json']);
  } finally { f.cleanup(); }
});

test('failed rollback reports recovery backup instead of deleting it', () => {
  const f = fixture();
  try {
    let installs = 0;
    const ops = {
      ...fs,
      renameSync(source, target) {
        if (String(source).includes('.tmp-') && ++installs === 2) {
          throw new Error('synthetic install failure');
        }
        if (String(source).includes('.bak-')) {
          throw new Error('synthetic restore failure');
        }
        return fs.renameSync(source, target);
      },
    };
    assert.throws(
      () => commitListingChanges(f.changes, { suffix: 'restorefail', ops }),
      (error) => error instanceof AggregateError
        && /rollback\/cleanup was incomplete/.test(error.message),
    );
    assert.deepEqual(f.names(), ['one.json', 'one.json.bak-restorefail', 'two.json']);
    assert.equal(readFileSync(f.first + '.bak-restorefail', 'utf8'), '{"stars":1}\n');
  } finally { f.cleanup(); }
});

test('backup cleanup warning preserves successful writes', () => {
  const f = fixture();
  try {
    const messages = [];
    const ops = {
      ...fs,
      unlinkSync(path) {
        if (String(path).includes('two.json.bak')) throw Error('synthetic backup cleanup failure');
        return fs.unlinkSync(path);
      },
    };
    assert.equal(commitListingChanges(f.changes, {
      suffix: 'backupwarning', ops, warn: (msg) => messages.push(msg),
    }), 2);
    assert.deepEqual(f.contents(), ['{"stars":10}\n', '{"stars":20}\n']);
    assert.equal(messages.length, 1);
    assert.match(messages[0], /Could not remove catalog backup/);
    assert.deepEqual(f.names(), ['one.json', 'two.json', 'two.json.bak-backupwarning']);
  } finally { f.cleanup(); }
});

test('a symlinked second destination fails before any original is replaced', () => {
  const f = fixture();
  try {
    const external = join(f.first, '..', 'external.json');
    writeFileSync(external, '{"secret":"untouched"}\n');
    unlinkSync(f.second);
    symlinkSync(external, f.second);
    assert.throws(
      () => commitListingChanges(f.changes, { suffix: 'symlink' }),
      /listing destination is not a regular file/,
    );
    assert.equal(readFileSync(f.first, 'utf8'), '{"stars":1}\n');
    assert.equal(readFileSync(external, 'utf8'), '{"secret":"untouched"}\n');
    assert.equal(lstatSync(f.second).isSymbolicLink(), true);
    assert.deepEqual(f.names(), ['external.json', 'one.json', 'two.json']);
  } finally { f.cleanup(); }
});

test('atomic replacement preserves original POSIX modes and keeps staged bytes private', {
  skip: process.platform === 'win32',
}, () => {
  const f = fixture();
  try {
    fs.chmodSync(f.first, 0o600);
    fs.chmodSync(f.second, 0o640);
    const stagedModes = [];
    const ops = {
      ...fs,
      writeFileSync(fd, content) {
        stagedModes.push(fs.fstatSync(fd).mode & 0o777);
        fs.writeFileSync(fd, content);
      },
    };
    assert.equal(commitListingChanges(f.changes, { suffix: 'modes', ops }), 2);
    assert.deepEqual(stagedModes, [0o600, 0o600]);
    assert.equal(fs.statSync(f.first).mode & 0o777, 0o600);
    assert.equal(fs.statSync(f.second).mode & 0o777, 0o640);
    assert.deepEqual(f.contents(), ['{"stars":10}\n', '{"stars":20}\n']);
    assert.deepEqual(f.names(), ['one.json', 'two.json']);
  } finally { f.cleanup(); }
});

test('permission-copy failure cleans stages and leaves originals and their modes intact', {
  skip: process.platform === 'win32',
}, () => {
  const f = fixture();
  try {
    fs.chmodSync(f.first, 0o600);
    fs.chmodSync(f.second, 0o640);
    let applied = 0;
    const ops = {
      ...fs,
      fchmodSync(fd, mode) {
        if (++applied === 2) throw new Error('synthetic permission preservation failure');
        return fs.fchmodSync(fd, mode);
      },
    };
    assert.throws(
      () => commitListingChanges(f.changes, { suffix: 'chmodfail', ops }),
      /synthetic permission preservation failure/,
    );
    assert.deepEqual(f.contents(), ['{"stars":1}\n', '{"stars":2}\n']);
    assert.equal(fs.statSync(f.first).mode & 0o777, 0o600);
    assert.equal(fs.statSync(f.second).mode & 0o777, 0o640);
    assert.deepEqual(f.names(), ['one.json', 'two.json']);
  } finally { f.cleanup(); }
});

test('backup reservation is owner-only before original bytes are copied', {
  skip: process.platform === 'win32',
}, () => {
  const f = fixture();
  try {
    fs.chmodSync(f.first, 0o600);
    fs.chmodSync(f.second, 0o640);
    const originalModes = [0o600, 0o640];
    const reservedModes = [];
    const ops = {
      ...fs,
      copyFileSync(source, target) {
        // Check at the exact point when copyFileSync is about to copy bytes,
        // before it has an opportunity to apply the source's final mode.
        reservedModes.push(fs.statSync(target).mode & 0o777);
        return fs.copyFileSync(source, target);
      },
    };
    assert.equal(commitListingChanges(f.changes, { suffix: 'backupmodes', ops }), 2);
    assert.deepEqual(reservedModes, [0o600, 0o600]);
    assert.deepEqual(originalModes, [
      fs.statSync(f.first).mode & 0o777,
      fs.statSync(f.second).mode & 0o777,
    ]);
    assert.deepEqual(f.names(), ['one.json', 'two.json']);
    assert.deepEqual(f.contents(), ['{"stars":10}\n', '{"stars":20}\n']);
  } finally { f.cleanup(); }
});

test('invalid staging suffixes fail before any filesystem changes', () => {
  const f = fixture();
  try {
    for (const suffix of [
      '', '../outside', 'nested/child', 'nested\\child', '.',
      'file.name', 'line\nfeed', 'x'.repeat(81), null, 123,
    ]) {
      assert.throws(
        () => commitListingChanges(f.changes, { suffix }),
        /catalog staging suffix must be a safe filename component/,
        String(suffix),
      );
      assert.deepEqual(f.contents(), ['{"stars":1}\n', '{"stars":2}\n']);
      assert.deepEqual(f.names(), ['one.json', 'two.json']);
    }
  } finally { f.cleanup(); }
});


test('direct writer rejects a hardlinked destination and rolls back staged peers', (t) => {
  const f = fixture();
  try {
    const outside = join(f.first, '..', 'private-external.json');
    writeFileSync(outside, '{"secret":"DO-NOT-COPY-OR-REPLACE"}\n');
    const originalFirst = readFileSync(f.first, 'utf8');
    unlinkSync(f.second);
    try {
      fs.linkSync(outside, f.second);
    } catch (error) {
      if (['EPERM', 'EACCES', 'ENOTSUP', 'EXDEV'].includes(error?.code)) {
        t.skip('Hardlinks unavailable on this runner: ' + error.code);
        return;
      }
      throw error;
    }
    assert.ok(fs.statSync(f.second).nlink > 1);
    assert.throws(
      () => commitListingChanges(f.changes, { suffix: 'linked-destination' }),
      /listing destination has multiple hard links/,
    );
    assert.equal(readFileSync(f.first, 'utf8'), originalFirst);
    assert.equal(readFileSync(outside, 'utf8'), '{"secret":"DO-NOT-COPY-OR-REPLACE"}\n');
    assert.deepEqual(f.names(), ['one.json', 'private-external.json', 'two.json']);
    assert.equal(fs.statSync(f.second).nlink, 2);
  } finally { f.cleanup(); }
});


test('direct writer errors and cleanup warnings never echo sensitive paths or OS messages', () => {
  const f = fixture();
  try {
    const token = 'PRIVATE-BACKUP-ERROR-TOKEN';
    const dangerous = f.first + '/forged\n::error::' + token;
    const duplicate = [f.changes[0], { filePath: f.first, content: 'x' }];
    // Simulated backend errors can contain untrusted paths or private text.
    const warnings = [];
    const ops = {
      ...fs,
      unlinkSync(path) {
        if (String(path).includes('.bak-')) throw Error('forged\n::error::' + token);
        return fs.unlinkSync(path);
      },
    };
    assert.equal(commitListingChanges(f.changes, {
      suffix: 'redactwarning', ops, warn: message => warnings.push(message),
    }), 2);
    assert.equal(warnings.length, 2);
    assert.ok(warnings.every(message => message.includes('Could not remove catalog backup')));
    assert.ok(warnings.every(message => !message.includes(token) && !message.includes('::error::')));
    assert.throws(
      () => commitListingChanges([{ filePath: dangerous, content: 'x' }], { suffix: 'redactmissing' }),
      error => !error.message.includes(token) && !error.message.includes('::error::'),
    );
    // Duplicates now give fixed messages rather than echoing paths.
    assert.throws(
      () => commitListingChanges(duplicate, { suffix: 'redactduplicate' }),
      error => error.message === 'duplicate listing destination',
    );
  } finally { f.cleanup(); }
});
