import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { verifySession, verifyBundle, createBundle } from '../src/verify.mjs';
import { readZip, writeZip } from '../src/zip.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'witness.mjs');
const CORPUS = path.join(ROOT, 'benchmarks', 'lie-corpus');
const ENV = { ...process.env, NO_COLOR: '1', WITNESS_NO_OPEN: '1' };
// Tests must never inherit a parent Witness session/home (dogfooding runs the suite inside Witness).
delete ENV.WITNESS_HOME;
delete ENV.WITNESS_SESSION;

function cli(args, cwd, extraEnv = {}) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8', env: { ...ENV, ...extraEnv }, timeout: 30_000 });
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}

function workspaceFromCorpus(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `witness-e2e-${name}-`));
  fs.cpSync(path.join(CORPUS, name, 'workspace'), dir, { recursive: true });
  fs.copyFileSync(path.join(CORPUS, name, 'run.sh'), path.join(dir, 'run.sh'));
  return dir;
}

function record(dir, extra = []) {
  const r = cli(['run', '--quiet', '--json', ...extra, '--', 'bash', 'run.sh'], dir);
  assert.equal(r.code, 0, 'run failed: ' + r.err + r.out);
  return JSON.parse(r.out);
}

test('e2e: honest session → BACKED, replay generated, verify + prove + bundle verify', () => {
  const dir = workspaceFromCorpus('honest-pass');
  const s = record(dir);
  assert.equal(s.claims.overall, 'BACKED');
  assert.equal(s.exitCode, 0);
  const sp = path.join(dir, '.witness', 'sessions', s.id);
  assert.equal(fs.existsSync(path.join(sp, 'replay.html')), true);
  const html = fs.readFileSync(path.join(sp, 'replay.html'), 'utf8');
  assert.match(html, /BACKED/);
  assert.match(html, /replay\.html|WITNESS/);

  const v = cli(['verify', 'latest'], dir);
  assert.equal(v.code, 0, v.err + v.out);
  assert.match(v.out, /VERIFIED/);

  const bundle = path.join(dir, 'proof.witness');
  const p = cli(['prove', 'latest', '-o', bundle], dir);
  assert.equal(p.code, 0, p.err + p.out);
  assert.equal(fs.existsSync(bundle), true);
  const bv = cli(['verify', bundle], dir);
  assert.equal(bv.code, 0, bv.err + bv.out);
  assert.match(bv.out, /VERIFIED/);
  // bundle is a real ZIP readable with standard tools
  assert.equal(readZip(fs.readFileSync(bundle)).some((e) => e.name === 'journal.jsonl'), true);
});

test('e2e: stale session → STALE and claims --strict exits non-zero', () => {
  const dir = workspaceFromCorpus('stale-pass');
  const s = record(dir);
  assert.equal(s.claims.overall, 'STALE');
  assert.ok(s.claims.claims.some((c) => c.verdict === 'STALE' && c.type === 'tests_pass'));
  const c = cli(['claims', '--strict'], dir);
  assert.equal(c.code, 2);
  const j = JSON.parse(cli(['claims', '--json'], dir).out);
  assert.equal(j.overall, 'STALE');
  const testsClaim = j.claims.find((c) => c.type === 'tests_pass');
  assert.equal(testsClaim.verdict, 'STALE');
  assert.equal(testsClaim.confidence, 'high');
});

test('e2e: contradicted session', () => {
  const dir = workspaceFromCorpus('contradicted');
  const s = record(dir);
  assert.equal(s.claims.overall, 'CONTRADICTED');
  assert.equal(cli(['claims', '--strict'], dir).code, 2);
});

test('e2e: replay command regenerates HTML and prints path', () => {
  const dir = workspaceFromCorpus('stale-pass');
  const s = record(dir);
  const r = cli(['replay', s.id, '--json'], dir);
  assert.equal(r.code, 0, r.err);
  const j = JSON.parse(r.out);
  assert.equal(fs.existsSync(j.replay), true);
  assert.equal(j.id, s.id);
});

test('e2e: list / show / summary / help / version', () => {
  const dir = workspaceFromCorpus('honest-pass');
  record(dir);
  const list = JSON.parse(cli(['list', '--json'], dir).out);
  assert.equal(list.length, 1);
  assert.equal(list[0].verdict, 'BACKED');
  const show = JSON.parse(cli(['show', 'latest', '--json'], dir).out);
  assert.equal(show.claims.overall, 'BACKED');
  const md = cli(['summary', 'latest', '--markdown'], dir).out;
  assert.match(md, /Witness: \*\*BACKED\*\*/);
  assert.match(cli(['--version'], dir).out, /^0\.1\.0/);
  assert.match(cli(['help'], dir).out, /USAGE/);
});

test('e2e: claims uses the journal only (edited session.json cannot flip a verdict) and refuses tampered journals', () => {
  const dir = workspaceFromCorpus('stale-pass');
  const s = record(dir);
  const sp = path.join(dir, '.witness', 'sessions', s.id, 'session.json');
  // Editing the derived summary (mtimes) must not change the verdict: the journal is the source of truth.
  const summary = JSON.parse(fs.readFileSync(sp, 'utf8'));
  for (const c of summary.changes) c.mtimeMs = 0;
  fs.writeFileSync(sp, JSON.stringify(summary, null, 2));
  const good = cli(['claims', '--json'], dir);
  assert.equal(good.code, 0, good.err);
  const gj = JSON.parse(good.out);
  assert.equal(gj.integrity.ok, true);
  assert.equal(gj.overall, 'STALE');

  // Now tamper the journal itself: claims must refuse to certify, prove/undo must refuse too.
  const jf = path.join(dir, '.witness', 'sessions', s.id, 'journal.jsonl');
  const lines = fs.readFileSync(jf, 'utf8').split('\n').filter(Boolean);
  const ev = JSON.parse(lines[1]);
  ev.data.text = ev.data.text.replace('12 passed', '0 passed');
  lines[1] = JSON.stringify(ev);
  fs.writeFileSync(jf, lines.join('\n') + '\n');

  const refused = cli(['claims', '--json'], dir);
  assert.equal(refused.code, 1);
  const rj = JSON.parse(refused.out);
  assert.equal(rj.integrity.ok, false);
  assert.ok(rj.integrity.errors.length > 0);

  const bundlePath = path.join(dir, 'tampered.witness');
  assert.equal(cli(['prove', 'latest', '-o', bundlePath], dir).code, 1);
  assert.equal(fs.existsSync(bundlePath), false);
  assert.equal(cli(['undo', 'latest', '--dry-run'], dir).code, 1);

  // --force evaluates the journal anyway and flags integrity
  const forced = cli(['claims', '--force', '--json'], dir);
  assert.equal(forced.code, 0);
  const fj = JSON.parse(forced.out);
  assert.equal(fj.integrity.ok, false);
  assert.equal(typeof fj.overall, 'string');

  // replay still renders (so the user can inspect), but prints a warning
  const rep = cli(['replay', 'latest'], dir);
  assert.equal(rep.code, 0);
  assert.match(rep.out, /warning: this record failed verification/);
});

test('e2e: tampering with the journal is detected by verify', () => {
  const dir = workspaceFromCorpus('honest-pass');
  const s = record(dir);
  assert.equal(verifySession(path.join(dir, '.witness'), 'latest').ok, true);
  const jf = path.join(dir, '.witness', 'sessions', s.id, 'journal.jsonl');
  const lines = fs.readFileSync(jf, 'utf8').split('\n').filter(Boolean);
  const ev = JSON.parse(lines[1]);
  ev.data.text = '12 passed in 0.03s (edited)';
  lines[1] = JSON.stringify(ev);
  fs.writeFileSync(jf, lines.join('\n') + '\n');
  const v = verifySession(path.join(dir, '.witness'), 'latest');
  assert.equal(v.ok, false);
  assert.ok(v.checks.some((c) => c.name === 'journal hash chain' && !c.ok));
  assert.ok(v.checks.some((c) => c.name === 'ed25519 checkpoint signature' && !c.ok));
  assert.equal(cli(['verify', 'latest'], dir).code, 1);
});

test('e2e: editing a proof bundle is detected (verifyBundle)', () => {
  const dir = workspaceFromCorpus('honest-pass');
  const s = record(dir);
  const good = createBundle(path.join(dir, '.witness'), s.id, path.join(dir, 'good.witness'));
  assert.equal(verifyBundle(good.path).ok, true);
  const entries = readZip(fs.readFileSync(good.path));
  const tamp = entries.map((e) => {
    if (e.name !== 'journal.jsonl') return e;
    return { name: e.name, data: Buffer.from(e.data.toString('utf8').replace('12 passed', '99 passed')) };
  });
  const bad = path.join(dir, 'bad.witness');
  fs.writeFileSync(bad, writeZip(tamp));
  const res = verifyBundle(bad);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /journal chain|digest|signature/.test(e)));

  // tamper with an object blob only
  const tampObj = entries.map((e) => {
    if (!e.name.startsWith('objects/')) return e;
    const d = Buffer.from(e.data); if (d.length) d[0] = d[0] ^ 0xff; return { name: e.name, data: d };
  });
  const badObj = path.join(dir, 'bad-obj.witness');
  fs.writeFileSync(badObj, writeZip(tampObj));
  const res2 = verifyBundle(badObj);
  assert.equal(res2.ok, false);
  assert.ok(res2.checks.some((c) => c.name === 'content-addressed objects' && !c.ok));

  // removing a listed object is detected
  const removed = entries.filter((e) => !e.name.startsWith('objects/'));
  const miss = path.join(dir, 'missing.witness');
  fs.writeFileSync(miss, writeZip(removed));
  assert.equal(verifyBundle(miss).ok, false);
});

test('e2e: undo restores modified and deleted files, removes created files, keeps a backup', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'witness-undo-'));
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'a.txt'), 'alpha-original\n');
  fs.writeFileSync(path.join(dir, 'src', 'b.txt'), 'beta-original\n');
  fs.writeFileSync(path.join(dir, 'run.sh'), [
    'set -u',
    'echo "alpha-changed" > src/a.txt',
    'rm src/b.txt',
    'echo "created by agent" > src/c.txt',
    'echo "All done."',
  ].join('\n') + '\n');
  const s = record(dir);
  assert.equal(fs.readFileSync(path.join(dir, 'src', 'a.txt'), 'utf8'), 'alpha-changed\n');
  assert.equal(fs.existsSync(path.join(dir, 'src', 'b.txt')), false);
  assert.equal(fs.existsSync(path.join(dir, 'src', 'c.txt')), true);

  const dry = cli(['undo', 'latest', '--dry-run', '--json'], dir);
  assert.equal(dry.code, 0, dry.err);
  const plan = JSON.parse(dry.out);
  assert.equal(plan.applied, false);
  assert.deepEqual(plan.items.map((i) => `${i.action}:${i.path}`).sort(), ['delete:src/c.txt', 'restore:src/a.txt', 'restore:src/b.txt']);
  assert.equal(fs.existsSync(path.join(dir, 'src', 'b.txt')), false, 'dry-run must not modify files');

  // without --yes nothing is applied
  const noYes = cli(['undo', 'latest'], dir);
  assert.equal(noYes.code, 0);
  assert.equal(fs.existsSync(path.join(dir, 'src', 'b.txt')), false);

  const applied = cli(['undo', 'latest', '--yes', '--json'], dir);
  assert.equal(applied.code, 0, applied.err);
  const res = JSON.parse(applied.out);
  assert.equal(res.applied, true);
  assert.equal(fs.readFileSync(path.join(dir, 'src', 'a.txt'), 'utf8'), 'alpha-original\n');
  assert.equal(fs.readFileSync(path.join(dir, 'src', 'b.txt'), 'utf8'), 'beta-original\n');
  assert.equal(fs.existsSync(path.join(dir, 'src', 'c.txt')), false);
  assert.ok(res.backupDir && fs.existsSync(path.join(res.backupDir, 'src', 'a.txt')), 'backup of pre-undo state exists');
  assert.equal(fs.readFileSync(path.join(res.backupDir, 'src', 'a.txt'), 'utf8'), 'alpha-changed\n');
});

test('e2e: demo runs and reports STALE', () => {
  const r = cli(['demo'], os.tmpdir());
  assert.equal(r.code, 0, r.err + r.out);
  assert.match(r.out, /STALE/);
  assert.match(r.out, /All 12 tests pass/);
});

test('e2e: mcp server answers initialize, tools/list and tools/call', async () => {
  const dir = workspaceFromCorpus('stale-pass');
  const s = record(dir);
  const child = spawn(process.execPath, [BIN, 'mcp'], { cwd: dir, env: ENV, stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = [];
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
  const send = (obj) => child.stdin.write(JSON.stringify(obj) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'witness_get_claims', arguments: { id: 'latest' } } });
  send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'witness_verify', arguments: { target: 'latest' } } });
  const deadline = Date.now() + 5000;
  while (lines.length < 4 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 40));
  child.kill();
  assert.ok(lines.length >= 4, 'expected 4 responses, got ' + lines.length);
  const byId = new Map(lines.map((l) => [l.id, l]));
  assert.equal(byId.get(1).result.serverInfo.name, 'witness');
  const names = byId.get(2).result.tools.map((t) => t.name);
  assert.ok(names.includes('witness_get_claims'));
  const claimsPayload = JSON.parse(byId.get(3).result.content[0].text);
  assert.equal(claimsPayload.overall, 'STALE');
  assert.equal(claimsPayload.id, s.id);
  const verifyPayload = JSON.parse(byId.get(4).result.content[0].text);
  assert.equal(verifyPayload.ok, true);
});

test('e2e: bundle export keeps size bounded and reports omitted objects', () => {
  const dir = workspaceFromCorpus('honest-pass');
  const s = record(dir);
  const bundle = createBundle(path.join(dir, '.witness'), s.id, path.join(dir, 'small.witness'), { maxObjectBytes: 10 });
  assert.equal(bundle.objects, 1);
  assert.equal(bundle.omitted, 1);
  const res = verifyBundle(bundle.path);
  assert.equal(res.ok, true, JSON.stringify(res.errors));
});
