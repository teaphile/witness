#!/usr/bin/env node
// Dependency-free "lint": syntax-check every .mjs file in the repo.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['bin', 'src', 'test', 'scripts', 'benchmarks', 'examples'];
const files = [];
function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.witness') continue;
      walk(p);
    } else if (e.name.endsWith('.mjs')) files.push(p);
  }
}
for (const d of DIRS) walk(path.join(ROOT, d));
let failed = 0;
for (const f of files.sort()) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) { failed++; console.error(`✗ ${path.relative(ROOT, f)}\n${r.stderr}`); }
}
console.log(`syntax-checked ${files.length} file(s)${failed ? `, ${failed} failed` : ', all ok'}`);
process.exit(failed ? 1 : 0);
