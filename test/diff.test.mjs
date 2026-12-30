import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { diffLines, toHunks } from '../src/diff.mjs';
import { writeZip, readZip, crc32 } from '../src/zip.mjs';
import { snapshotTree, createIgnore, isTestPath } from '../src/snapshot.mjs';
import { ensureHome, putObject, getObject, hasObject } from '../src/store.mjs';

test('diff: identical text has no changes', () => {
  const d = diffLines('a\nb\nc\n', 'a\nb\nc\n');
  assert.equal(d.added, 0);
  assert.equal(d.removed, 0);
  assert.ok(d.ops.every((o) => o.t === ' '));
});

test('diff: detects added, removed and replaced lines', () => {
  const d = diffLines('one\ntwo\nthree\n', 'one\nTWO\nthree\nfour\n');
  assert.equal(d.added, 2);
  assert.equal(d.removed, 1);
  const adds = d.ops.filter((o) => o.t === '+').map((o) => o.text);
  const dels = d.ops.filter((o) => o.t === '-').map((o) => o.text);
  assert.deepEqual(adds, ['TWO', 'four']);
  assert.deepEqual(dels, ['two']);
  // line numbers are 1-based and point at the right source lines
  assert.equal(d.ops.find((o) => o.t === '-' && o.text === 'two').aLine, 2);
  assert.equal(d.ops.find((o) => o.t === '+' && o.text === 'four').bLine, 4);
});

test('diff: hunks group nearby changes with context', () => {
  const a = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n') + '\n';
  const b = a.replace('line 5', 'line five').replace('line 25', 'line twenty-five');
  const d = diffLines(a, b);
  const hunks = toHunks(d.ops, { context: 2 });
  assert.equal(hunks.length, 2);
  assert.ok(hunks[0].lines.some((l) => l.t === '-' && l.text === 'line 5'));
  assert.ok(hunks[1].lines.some((l) => l.t === '+' && l.text === 'line twenty-five'));
});

test('diff: large middle falls back to replace block instead of hanging', () => {
  const a = Array.from({ length: 3000 }, (_, i) => `a${i}`).join('\n') + '\n';
  const b = Array.from({ length: 3000 }, (_, i) => `b${i}`).join('\n') + '\n';
  const t0 = Date.now();
  const d = diffLines(a, b, { maxCells: 1000 });
  assert.ok(Date.now() - t0 < 2000);
  assert.equal(d.removed, 3000);
  assert.equal(d.added, 3000);
});

test('zip: stored entries round-trip and crc32 is correct', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  const entries = [
    { name: 'manifest.json', data: JSON.stringify({ ok: true }) },
    { name: 'objects/' + 'a'.repeat(64), data: Buffer.from([0, 1, 2, 255, 254, 10, 13]) },
    { name: 'empty.txt', data: '' },
  ];
  const zip = writeZip(entries, new Date('2026-01-01T00:00:00Z'));
  const back = readZip(zip);
  assert.equal(back.length, 3);
  for (const e of entries) {
    const got = back.find((x) => x.name === e.name);
    assert.ok(got, 'missing ' + e.name);
    assert.deepEqual(got.data, Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data));
  }
});

test('zip: corrupt data is rejected by CRC check', () => {
  const zip = writeZip([{ name: 'a.txt', data: 'hello world' }]);
  const copy = Buffer.from(zip);
  const idx = copy.indexOf(Buffer.from('hello world'));
  copy[idx] = 'H'.charCodeAt(0);
  assert.throws(() => readZip(copy), /CRC mismatch/);
});

test('snapshot: ignores default dirs, .witnessignore patterns and stores blobs', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'witness-snap-'));
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.mkdirSync(path.join(root, 'node_modules', 'pkg'), { recursive: true });
  fs.mkdirSync(path.join(root, '.witness', 'sessions'), { recursive: true });
  fs.mkdirSync(path.join(root, 'tmp'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'a.js'), 'export const a = 1;\n');
  fs.writeFileSync(path.join(root, 'src', 'b.js'), 'export const b = 2;\n');
  fs.writeFileSync(path.join(root, 'node_modules', 'pkg', 'index.js'), 'nope');
  fs.writeFileSync(path.join(root, '.witness', 'sessions', 'x'), 'nope');
  fs.writeFileSync(path.join(root, 'tmp', 'junk.txt'), 'nope');
  fs.writeFileSync(path.join(root, '.witnessignore'), '*.log\ntmp/\n');
  fs.writeFileSync(path.join(root, 'debug.log'), 'nope');
  const home = ensureHome(path.join(os.tmpdir(), 'witness-home-' + process.pid + '-' + Date.now()));
  const snap = snapshotTree(root, { home });
  const paths = Object.keys(snap.files).sort();
  assert.deepEqual(paths, ['.witnessignore', 'src/a.js', 'src/b.js']);
  assert.equal(snap.stats.files, 3);
  const a = snap.files['src/a.js'];
  assert.equal(a.blob, true);
  assert.equal(hasObject(home, a.hash), true);
  assert.equal(getObject(home, a.hash).toString('utf8'), 'export const a = 1;\n');
});

test('snapshot: isTestPath recognises common test locations', () => {
  for (const p of ['tests/a.test.js', 'test/foo.py', 'src/__tests__/x.js', 'pkg/a_test.go', 'spec/a_spec.rb', 'tests.sh', 'conftest.py', '.github/workflows/ci.yml', 'playwright.config.ts']) {
    assert.equal(isTestPath(p), true, p);
  }
  for (const p of ['src/app.js', 'README.md', 'scripts/test-report.mjs', 'src/contest.js']) {
    assert.equal(isTestPath(p), false, p);
  }
});
