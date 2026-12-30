// Undo a recorded session's file changes (files only; no databases, no emails,
// no cloud side effects). Refuses to act without --yes.
import fs from 'node:fs';
import path from 'node:path';
import { resolveSession, paths, readJson, getObject, hasObject } from './store.mjs';
import { sha256Hex, toPosix } from './util.mjs';

/**
 * Plan (and optionally apply) an undo for a session.
 * @returns {{id:string, applied:boolean, backupDir:string|null, items:Array}}
 */
export function undoSession(home, idOrRef, { dryRun = false, yes = false, backup = true } = {}) {
  const id = resolveSession(home, idOrRef);
  const sp = paths(home, id);
  const session = readJson(sp.session);
  const before = readJson(sp.before);
  if (!session || !before) throw new Error(`session ${id} is missing session.json or the before snapshot`);
  const root = before.root || session.cwd;
  const items = [];

  for (const c of session.changes || []) {
    const target = path.join(root, ...c.path.split('/'));
    // Never write outside the recorded root, even if a malicious journal says so.
    const resolved = path.resolve(target);
    if (!resolved.startsWith(path.resolve(root) + path.sep) && resolved !== path.resolve(root)) {
      items.push({ path: c.path, kind: c.kind, action: 'skip', reason: 'path escapes workspace root' });
      continue;
    }
    if (c.kind === 'created') {
      items.push({ path: c.path, kind: c.kind, action: fs.existsSync(resolved) ? 'delete' : 'noop', reason: 'file did not exist before the session' });
    } else {
      const fb = before.files?.[c.path];
      if (!fb) { items.push({ path: c.path, kind: c.kind, action: 'skip', reason: 'file missing from before snapshot' }); continue; }
      if (!fb.blob) { items.push({ path: c.path, kind: c.kind, action: 'skip', reason: 'before-content was too large to store (not captured)' }); continue; }
      if (!hasObject(home, fb.hash)) { items.push({ path: c.path, kind: c.kind, action: 'skip', reason: 'before-content blob is missing from the object store' }); continue; }
      items.push({ path: c.path, kind: c.kind, action: 'restore', reason: c.kind === 'deleted' ? 'file is being recreated' : 'file is being reverted to its pre-session content', beforeHash: fb.hash });
    }
  }

  const actionable = items.filter((i) => ['delete', 'restore'].includes(i.action));
  let backupDir = null;
  if (dryRun || !yes || actionable.length === 0) {
    return { id, applied: false, dryRun: dryRun || !yes, backupDir: null, items };
  }

  // Safety backup of current state before touching anything.
  if (backup) {
    backupDir = path.join(sp.dir, `undo-backup-${Date.now()}`);
    for (const it of actionable) {
      const target = path.join(root, ...it.path.split('/'));
      if (fs.existsSync(target)) {
        const dest = path.join(backupDir, ...it.path.split('/'));
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(target, dest);
      }
    }
  }

  for (const it of actionable) {
    const target = path.join(root, ...it.path.split('/'));
    if (it.action === 'delete') {
      if (fs.existsSync(target)) fs.rmSync(target, { force: true });
    } else if (it.action === 'restore') {
      const buf = getObject(home, it.beforeHash);
      if (sha256Hex(buf) !== it.beforeHash) { it.action = 'failed'; it.reason = 'blob hash mismatch; aborted this file'; continue; }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, buf);
    }
  }
  return { id, applied: true, dryRun: false, backupDir, items };
}
