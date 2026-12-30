// Witness home directory, sessions, content-addressed object store.
// Layout (default: <cwd>/.witness):
//   objects/<2>/<rest>            content-addressed blobs (sha256)
//   keys/ed25519.pem              local signing key (0600)
//   sessions/<id>/journal.jsonl   hash-chained events (source of truth)
//   sessions/<id>/session.json    derived summary (command, changes, claims, verify...)
//   sessions/<id>/snapshots/*.json
//   sessions/<id>/replay.html
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sha256Hex, canonicalize, atomicWriteFile } from './util.mjs';

export function resolveHome(cwd = process.cwd(), explicit) {
  return path.resolve(explicit || process.env.WITNESS_HOME || path.join(cwd, '.witness'));
}

export function ensureHome(home) {
  for (const d of ['objects', 'sessions', 'keys']) fs.mkdirSync(path.join(home, d), { recursive: true });
  return home;
}

export function objectPath(home, hash) {
  return path.join(home, 'objects', hash.slice(0, 2), hash.slice(2));
}

export function hasObject(home, hash) {
  return fs.existsSync(objectPath(home, hash));
}

export function putObject(home, buf, knownHash) {
  const hash = knownHash || sha256Hex(buf);
  const p = objectPath(home, hash);
  if (!fs.existsSync(p)) {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const tmp = `${p}.tmp-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, p);
  }
  return hash;
}

export function getObject(home, hash) {
  return fs.readFileSync(objectPath(home, hash));
}

export function newSessionId(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  return `${stamp}-${crypto.randomBytes(2).toString('hex')}`;
}

export function sessionDir(home, id) {
  return path.join(home, 'sessions', id);
}

export function paths(home, id) {
  const dir = sessionDir(home, id);
  return {
    dir,
    journal: path.join(dir, 'journal.jsonl'),
    session: path.join(dir, 'session.json'),
    before: path.join(dir, 'snapshots', 'before.json'),
    after: path.join(dir, 'snapshots', 'after.json'),
    replay: path.join(dir, 'replay.html'),
    summary: path.join(dir, 'summary.md'),
  };
}

export function writeJson(file, value, mode) {
  atomicWriteFile(file, JSON.stringify(value, null, 2) + '\n', mode);
}

export function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

export function listSessions(home) {
  const dir = path.join(home, 'sessions');
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const s = readJson(path.join(dir, name, 'session.json'));
    if (s && s.id) out.push(s);
  }
  out.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
  return out;
}

export function resolveSession(home, ref) {
  const dir = path.join(home, 'sessions');
  if (!fs.existsSync(dir)) throw new Error(`no sessions found in ${home}. Run "witness run -- <command>" first.`);
  const names = fs.readdirSync(dir).filter((n) => fs.existsSync(path.join(dir, n, 'session.json'))).sort();
  if (!ref || ref === 'latest' || ref === 'last') {
    const all = listSessions(home);
    if (!all.length) throw new Error(`no sessions found in ${home}`);
    return all[0].id;
  }
  if (names.includes(ref)) return ref;
  const matches = names.filter((n) => n.startsWith(ref));
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) throw new Error(`ambiguous session "${ref}": ${matches.slice(0, 5).join(', ')}…`);
  throw new Error(`session "${ref}" not found in ${home}`);
}

export { ensureKeyPair as ensureKeyPairExists } from './util.mjs';

export function sessionDigestFor(session) {
  // Digest of the derived, human-facing summary fields (does not include verify block).
  const { verify, ...rest } = session;
  return sha256Hex(canonicalize(rest));
}
