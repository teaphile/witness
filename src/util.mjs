// Small dependency-free helpers shared across Witness.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const VERSION = '0.1.0';
export const GENESIS = '0'.repeat(64);

export function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(1 << 16);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

/** Stable JSON: object keys sorted, no whitespace. Used everywhere hashes are computed. */
export function canonicalize(value) {
  if (value === null || typeof value !== 'object') {
    const s = JSON.stringify(value);
    return s === undefined ? 'null' : s;
  }
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalize(value[k])).join(',') + '}';
}

export function stripAnsi(s) {
  return String(s)
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, '')
    .replace(/[\u001b\u009b][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d/#&.:=?%@~_]+)*)?\u0007)|(?:(?:\d{1,4}(?:[;:]\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))/g, '');
}

export function isProbablyBinary(buf) {
  const n = Math.min(buf.length, 8192);
  if (n === 0) return false;
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const b = buf[i];
    if (b === 0) return true;
    if (b < 7 || (b > 13 && b < 32 && b !== 27)) bad++;
  }
  return bad / n > 0.3;
}

export function truncate(s, max = 160) {
  s = String(s).replace(/\s+/g, ' ').trim();
  return s.length <= max ? s : s.slice(0, max - 1) + '…';
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function formatDuration(ms) {
  if (ms == null) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.round((ms % 60_000) / 1000);
  return `${m}m ${s}s`;
}

export function timeAgo(ts) {
  if (!ts) return '—';
  const diff = Date.now() - ts;
  if (diff < 60_000) return `${Math.max(0, Math.round(diff / 1000))}s ago`;
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)}h ago`;
  return new Date(ts).toISOString().slice(0, 10);
}

export function isoLocal(ts = Date.now()) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function shortHash(h, n = 8) {
  return h ? String(h).slice(0, n) : '—';
}

export function toPosix(p) {
  return p.split(path.sep).join('/');
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function safeJsonParse(text, fallback = null) {
  try { return JSON.parse(text); } catch { return fallback; }
}

// ---- terminal colors (auto-disabled when piped or NO_COLOR is set) ----
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const wrap = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
export const paint = {
  bold: wrap('1'), dim: wrap('2'), red: wrap('31'), green: wrap('32'), yellow: wrap('33'),
  blue: wrap('34'), magenta: wrap('35'), cyan: wrap('36'), gray: wrap('90'),
  bgRed: wrap('41;97'), bgGreen: wrap('42;30'), bgYellow: wrap('43;30'), bgBlue: wrap('44;97'),
};

export function verdictPaint(verdict) {
  const v = String(verdict || '').toUpperCase();
  if (v === 'BACKED') return paint.green;
  if (v === 'STALE' || v === 'NARROWED') return paint.yellow;
  if (v === 'CONTRADICTED') return paint.red;
  if (v === 'NO_PROOF' || v === 'UNVERIFIED' || v === 'NO_CLAIMS') return paint.gray;
  return paint.bold;
}

export const VERDICT_EMOJI = {
  BACKED: '✅', STALE: '⚠️', NARROWED: '⚠️', CONTRADICTED: '❌', NO_PROOF: '❔', UNVERIFIED: '❔', NO_CLAIMS: '➖',
};

export const VERDICT_RANK = {
  BACKED: 0, NO_CLAIMS: 0, UNVERIFIED: 1, NO_PROOF: 2, STALE: 3, NARROWED: 4, CONTRADICTED: 5,
};

export function worstVerdict(verdicts) {
  let worst = null;
  for (const v of verdicts) {
    if (worst === null || (VERDICT_RANK[v] ?? 0) > (VERDICT_RANK[worst] ?? 0)) worst = v;
  }
  return worst ?? 'NO_CLAIMS';
}

// ---- ed25519 checkpoint keys (stored under <home>/keys) ----
export function ensureKeyPair(home) {
  const dir = path.join(home, 'keys');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const priv = path.join(dir, 'ed25519.pem');
  const pub = path.join(dir, 'ed25519.pub.pem');
  if (!fs.existsSync(priv) || !fs.existsSync(pub)) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    fs.writeFileSync(priv, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    fs.writeFileSync(pub, publicKey.export({ type: 'spki', format: 'pem' }), { mode: 0o644 });
  }
  return { priv, pub };
}

export function signBytes(home, bytes) {
  const { priv, pub } = ensureKeyPair(home);
  const sig = crypto.sign(null, bytes, fs.readFileSync(priv));
  const pubPem = fs.readFileSync(pub, 'utf8');
  return {
    alg: 'ed25519',
    sig: sig.toString('base64'),
    pubkey: pubPem,
    keyFingerprint: sha256Hex(pubPem).slice(0, 16),
  };
}

export function verifySignature(pubPem, bytes, sigB64) {
  try {
    return crypto.verify(null, bytes, pubPem, Buffer.from(sigB64, 'base64'));
  } catch {
    return false;
  }
}

export function openInBrowser(target) {
  if (process.env.WITNESS_NO_OPEN) return false;
  let cmd, args;
  if (process.platform === 'darwin') { cmd = 'open'; args = [target]; }
  else if (process.platform === 'win32') { cmd = 'cmd'; args = ['/c', 'start', '', target]; }
  else { cmd = 'xdg-open'; args = [target]; }
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export function git(args, cwd) {
  return new Promise((resolve) => {
    try {
      const child = spawn('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '', err = '';
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (err += d));
      child.on('error', () => resolve({ ok: false, out: '', err: 'git not found' }));
      child.on('close', (code) => resolve({ ok: code === 0, out: out.trim(), err: err.trim() }));
    } catch (e) {
      resolve({ ok: false, out: '', err: String(e) });
    }
  });
}

export function relativePath(root, file) {
  return toPosix(path.relative(root, file));
}

export function readIfExists(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch { return null; }
}

export function atomicWriteFile(file, data, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, data, mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}
