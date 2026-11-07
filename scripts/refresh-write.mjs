// Best-effort batch rollback for an already validated set of catalog changes.
// Every replacement is staged and backed up before the first original is changed.
// A process crash or an unrecoverable filesystem error still needs manual repair.
import {
  closeSync, copyFileSync, fchmodSync, lstatSync, openSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';

const defaultOps = { closeSync, copyFileSync, fchmodSync, lstatSync, openSync, renameSync, unlinkSync, writeFileSync };

function removeIfPresent(ops, path) {
  try {
    ops.unlinkSync(path);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

export function commitListingChanges(
  changes,
  { ops = defaultOps, suffix = process.pid + '-' + Date.now(), warn = console.warn } = {},
) {
  if (!changes.length) return 0;
  // The suffix is appended to sibling staging/backup filenames. Reject path
  // separators, traversal, control characters and unbounded caller-supplied
  // values before creating or replacing any filesystem objects.
  if (typeof suffix !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(suffix)) {
    throw new TypeError('catalog staging suffix must be a safe filename component');
  }
  const entries = [];
  const seen = new Set();

  try {
    // Stage ALL replacements and capture ALL originals before touching them.
    for (const { filePath, content } of changes) {
      // Distinct spellings such as catalog/./item.json refer to the same
      // destination. Reject them before installing either replacement.
      // Keep the original path spelling for existing diagnostics and files.
      const destination = resolve(filePath);
      if (seen.has(destination)) throw new Error('duplicate listing destination');
      seen.add(destination);
      // Never replace symlinks or other nonregular destinations through the
      // lower-level writer, even when it is called without the refresh CLI.
      const original = ops.lstatSync(filePath);
      if (!original.isFile()) {
        throw new Error('listing destination is not a regular file');
      }
      // The refresh CLI checks this before reading, but standalone writer
      // callers must not copy or replace files sharing inodes with locations
      // outside the catalog.
      if (original.nlink !== 1) {
        throw new Error('listing destination has multiple hard links');
      }
      const entry = {
        filePath,
        temporary: filePath + '.tmp-' + suffix,
        backup: filePath + '.bak-' + suffix,
        staged: false,
        backed: false,
        installed: false,
      };
      entries.push(entry);
      // Exclusive open establishes ownership before writing any bytes. A
      // partially failed write still belongs to this batch and may be cleaned.
      // Stage with owner-only access from the outset. This prevents a
      // public-readable window when refreshing a locally private listing.
      const temporaryFd = ops.openSync(entry.temporary, 'wx', 0o600);
      entry.staged = true;
      try {
        ops.writeFileSync(temporaryFd, content);
        // rename() installs the temporary inode, including its permissions.
        // Restore the existing POSIX access bits before replacing the file,
        // instead of silently changing a 0600 listing to the runner's umask.
        if (process.platform !== 'win32') {
          ops.fchmodSync(temporaryFd, original.mode & 0o777);
        }
      } finally {
        ops.closeSync(temporaryFd);
      }

      // Reserve the backup exclusively too. Never remove somebody else's
      // pre-existing .bak file on EEXIST, but clean our own incomplete copy.
      // Copy begins before copyFileSync can apply the source's final mode.
      // Reserve backup inode as owner-only to avoid exposing private bytes
      // temporarily under the process's normal (often 0644) umask.
      const backupFd = ops.openSync(entry.backup, 'wx', 0o600);
      entry.backed = true;
      ops.closeSync(backupFd);
      ops.copyFileSync(filePath, entry.backup);
    }

    for (const entry of entries) {
      ops.renameSync(entry.temporary, entry.filePath);
      entry.staged = false;
      entry.installed = true;
    }
  } catch (error) {
    const rollbackErrors = [];
    // Restore every file already replaced, in reverse order.
    for (const entry of [...entries].reverse()) {
      if (!entry.installed) continue;
      try {
        ops.renameSync(entry.backup, entry.filePath);
        entry.backed = false;
        entry.installed = false;
      } catch (restoreError) {
        rollbackErrors.push(new Error(
          'catalog backup restore failed; inspect .bak-* files before retrying',
          { cause: restoreError },
        ));
      }
    }
    // Preserve the backup when a restore failed, so manual recovery is possible.
    for (const entry of entries) {
      if (entry.staged) {
        try { removeIfPresent(ops, entry.temporary); }
        catch (cleanupError) { rollbackErrors.push(cleanupError); }
      }
      if (entry.backed && !entry.installed) {
        try { removeIfPresent(ops, entry.backup); }
        catch (cleanupError) { rollbackErrors.push(cleanupError); }
      }
    }
    if (rollbackErrors.length) {
      throw new AggregateError(
        [error, ...rollbackErrors],
        'Catalog write failed and rollback/cleanup was incomplete. Inspect .bak-* files before retrying.',
      );
    }
    // Native filesystem errors include the entire supplied path (and may
    // embed newlines/bidi controls in its name). Do not surface those bytes
    // through direct writer callers or CI logs. Preserve a safe OS error
    // code so callers can still distinguish collisions and permissions.
    if (typeof error?.code === 'string' && /^E[A-Z0-9_]{1,31}$/.test(error.code)) {
      const safeError = new Error('catalog filesystem operation failed');
      safeError.code = error.code;
      throw safeError;
    }
    throw error;
  }

  // Successful commit: backups are no longer needed. A failed backup cleanup
  // is reported but does not undo a complete batch or delete user files.
  for (const entry of entries) {
    try { removeIfPresent(ops, entry.backup); }
    catch { warn('Could not remove catalog backup; inspect .bak-* files before retrying'); }
  }
  return entries.length;
}
