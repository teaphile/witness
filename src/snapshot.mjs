// Workspace snapshot: hashes every non-ignored file, stores small blobs in the
// content-addressed store so we can diff, replay and undo later.
import fs from 'node:fs';
import path from 'node:path';
import { sha256File, sha256Hex, toPosix, isProbablyBinary } from './util.mjs';
import { putObject } from './store.mjs';

export const DEFAULT_IGNORE_DIRS = [
  '.git', '.witness', 'node_modules', 'target', 'dist', 'build', '.next', '.nuxt', '.output',
  '.venv', 'venv', 'env', '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.cache',
  '.parcel-cache', '.turbo', '.svelte-kit', 'coverage', '.nyc_output', '.idea', '.gradle',
  '.terraform', '.direnv', '.DS_Store',
];

function globToRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*') {
      if (glob[i + 1] === '*') { re += '.*'; i++; if (glob[i + 1] === '/') i++; }
      else re += '[^/]*';
    } else if (ch === '?') re += '[^/]';
    else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return re;
}

export function createIgnore(root) {
  const rules = [];
  const file = path.join(root, '.witnessignore');
  if (fs.existsSync(file)) {
    for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const neg = line.startsWith('!');
      const pat = (neg ? line.slice(1) : line).replace(/^\/+/, '');
      const dirOnly = pat.endsWith('/');
      const re = new RegExp('^' + globToRegex(pat.replace(/\/+$/, '')) + (dirOnly ? '(?:/.*)?$' : '(?:$|/.*$)'));
      rules.push({ neg, re, dirOnly, pat });
    }
  }
  const baseDirs = new Set(DEFAULT_IGNORE_DIRS);
  return function isIgnored(rel, isDir) {
    const parts = rel.split('/');
    if (parts.some((p) => baseDirs.has(p))) return true;
    let ignored = false;
    for (const r of rules) {
      if (r.dirOnly && !isDir) {
        // a dir-only rule still matches files inside that dir
        if (r.re.test(rel)) ignored = !r.neg;
        continue;
      }
      if (r.re.test(rel)) ignored = !r.neg;
    }
    return ignored;
  };
}

/**
 * Walk the workspace and hash files.
 * @returns {{root:string, createdAt:number, files:Object, stats:Object, skipped:Array}}
 */
export function snapshotTree(root, opts = {}) {
  const home = opts.home;
  const maxBlobBytes = opts.maxBlobBytes ?? 512 * 1024;
  const hardMaxBytes = opts.hardMaxBytes ?? 100 * 1024 * 1024;
  const maxFiles = opts.maxFiles ?? 50_000;
  const isIgnored = createIgnore(root);
  const files = {};
  const skipped = [];
  let count = 0, bytes = 0, blobs = 0;

  function walk(dirAbs, dirRel) {
    let entries;
    try { entries = fs.readdirSync(dirAbs, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const rel = dirRel ? `${dirRel}/${e.name}` : e.name;
      const abs = path.join(dirAbs, e.name);
      if (e.isDirectory()) {
        if (isIgnored(rel, true)) continue;
        walk(abs, rel);
      } else if (e.isFile()) {
        if (isIgnored(rel, false)) continue;
        if (count >= maxFiles) { skipped.push({ path: rel, reason: 'file-limit' }); continue; }
        let st;
        try { st = fs.statSync(abs); } catch { continue; }
        if (st.size > hardMaxBytes) { skipped.push({ path: rel, reason: 'too-large', size: st.size }); continue; }
        let hash, blob = false, binary = false;
        if (st.size <= maxBlobBytes) {
          let buf;
          try { buf = fs.readFileSync(abs); } catch { continue; }
          hash = sha256Hex(buf);
          binary = isProbablyBinary(buf);
          if (home) { putObject(home, buf, hash); blob = true; blobs++; }
        } else {
          try { hash = sha256File(abs); } catch { continue; }
        }
        files[rel] = { hash, size: st.size, mtimeMs: Math.round(st.mtimeMs), blob, binary };
        count++; bytes += st.size;
      }
      // symlinks, sockets, devices: ignored on purpose (documented limit)
    }
  }
  walk(root, '');
  return {
    root,
    createdAt: Date.now(),
    files,
    stats: { files: count, bytes, blobs, skipped: skipped.length },
    skipped,
  };
}

/** Compare two snapshot manifests (pure; no I/O). */
export function diffManifests(before, after) {
  const a = before?.files || {};
  const b = after?.files || {};
  const paths = new Set([...Object.keys(a), ...Object.keys(b)]);
  const changes = [];
  for (const p of [...paths].sort()) {
    const fa = a[p], fb = b[p];
    if (!fa && fb) changes.push({ path: p, kind: 'created', before: null, after: fb });
    else if (fa && !fb) changes.push({ path: p, kind: 'deleted', before: fa, after: null });
    else if (fa.hash !== fb.hash) changes.push({ path: p, kind: 'modified', before: fa, after: fb });
  }
  return changes;
}

export function isTestPath(rel) {
  const p = rel.toLowerCase();
  return /(^|\/)(tests?|__tests__|spec|specs|e2e|integration)\//.test(p)
    || /\.(test|spec|e2e|cy)\.[a-z0-9]+$/.test(p)
    || /_test\.(go|rb|py|exs|rs|js|ts)$/.test(p)
    || /_spec\.rb$/.test(p)
    || /(^|\/)test_[^/]+\.py$/.test(p)
    || /(^|\/)(tests?|run_tests|test-all|test_all)\.(sh|bash|js|mjs|cjs|ts|py|rb|go|rs|php|java|kt)$/.test(p)
    || /(^|\/)(conftest\.py|pytest\.ini|jest\.config\.[a-z]+|vitest\.config\.[a-z]+|karma\.conf\.[a-z]+|phpunit\.xml(\.dist)?)$/.test(p)
    || /(^|\/)\.github\/workflows\//.test(p)
    || /(^|\/)(playwright|cypress)\.config\.[a-z]+$/.test(p);
}

export { toPosix };
