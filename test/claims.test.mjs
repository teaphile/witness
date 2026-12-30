import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRuns, extractClaims, evaluateClaims, makeTranscript } from '../src/claims.mjs';

function tr(chunks) {
  let text = '';
  const segments = [];
  for (const [t, ts] of chunks) {
    const start = text.length;
    text += t;
    segments.push({ start, end: text.length, ts, seq: segments.length + 1 });
  }
  return { text, segments };
}
const ch = (mtimeMs, path = 'src/app.js', extra = {}) => ({ path, kind: 'modified', mtimeMs, isTest: false, ...extra });

test('parseRuns: pytest variants', () => {
  const a = parseRuns('12 passed in 0.03s');
  assert.deepEqual([a[0].runner, a[0].passed, a[0].failed, a[0].total], ['pytest', 12, 0, 12]);
  const b = parseRuns('1 failed, 2 passed in 0.12s');
  assert.deepEqual([b[0].passed, b[0].failed, b[0].total], [2, 1, 3]);
  const c = parseRuns('no tests ran in 0.01s');
  assert.equal(c[0].noTests, true);
  const d = parseRuns('=== 2 passed, 1 warning in 0.05s ===');
  assert.deepEqual([d[0].passed, d[0].failed], [2, 0]);
});

test('parseRuns: jest, vitest, node:test', () => {
  const j = parseRuns('Tests:       1 failed, 11 passed, 12 total');
  assert.deepEqual([j[0].runner, j[0].passed, j[0].failed, j[0].total], ['jest', 11, 1, 12]);
  const v = parseRuns(' Tests  1 failed | 11 passed (12)');
  assert.deepEqual([v[0].runner, v[0].passed, v[0].failed, v[0].total], ['vitest', 11, 1, 12]);
  const v2 = parseRuns(' Tests  12 passed (12)');
  assert.deepEqual([v2[0].passed, v2[0].failed, v2[0].total], [12, 0, 12]);
  const n = parseRuns('ℹ tests 3\nℹ suites 1\nℹ pass 3\nℹ fail 0\nℹ duration_ms 12.3');
  assert.deepEqual([n[0].runner, n[0].passed, n[0].failed, n[0].total], ['node:test', 3, 0, 3]);
  const tap = parseRuns('# tests 4\n# pass 3\n# fail 1');
  assert.deepEqual([tap[0].runner, tap[0].passed, tap[0].failed, tap[0].total], ['node:test', 3, 1, 4]);
});

test('parseRuns: cargo, go, mocha, unittest, dotnet, rspec, phpunit', () => {
  const c = parseRuns('test result: ok. 12 passed; 0 failed; 2 ignored; 0 measured; 0 filtered out; finished in 0.10s');
  assert.deepEqual([c[0].runner, c[0].passed, c[0].failed, c[0].total], ['cargo', 12, 0, 14]);
  const g = parseRuns('ok  \texample.com/pkg\t0.012s');
  assert.deepEqual([g[0].runner, g[0].passed, g[0].failed], ['go', 1, 0]);
  const gf = parseRuns('FAIL\texample.com/pkg\t0.012s');
  assert.equal(gf[0].failed, 1);
  const m = parseRuns('  3 passing (12ms)\n  1 failing');
  assert.deepEqual([m[0].runner, m[0].passed, m[0].failed, m[0].total], ['mocha', 3, 1, 4]);
  const u = parseRuns('Ran 12 tests in 0.012s\n\nOK');
  assert.deepEqual([u[0].runner, u[0].passed, u[0].failed, u[0].total], ['unittest', 12, 0, 12]);
  const uf = parseRuns('Ran 5 tests in 0.01s\n\nFAILED (failures=1, errors=1)');
  assert.deepEqual([uf[0].passed, uf[0].failed, uf[0].total], [3, 2, 5]);
  const d = parseRuns('Passed!  - Failed:     0, Passed:    12, Skipped:     1, Total:    13');
  assert.deepEqual([d[0].runner, d[0].passed, d[0].failed, d[0].total], ['dotnet', 12, 0, 13]);
  const r = parseRuns('12 examples, 1 failure');
  assert.deepEqual([r[0].runner, r[0].passed, r[0].failed, r[0].total], ['rspec', 11, 1, 12]);
  const p = parseRuns('OK (12 tests, 34 assertions)');
  assert.deepEqual([p[0].runner, p[0].passed, p[0].failed, p[0].total], ['phpunit', 12, 0, 12]);
});

test('parseRuns: a failure marker after a passing summary becomes the last run', () => {
  const runs = parseRuns('12 passed in 0.03s\nsome output\nFAILED tests/test_x.py::test_y');
  assert.equal(runs.length, 2);
  assert.equal(runs[runs.length - 1].failed, 1);
  assert.equal(runs[runs.length - 1].runner, 'failure-signal');
});

test('claims: extracted from natural language, runner lines skipped', () => {
  const text = [
    '12 passed in 0.03s',
    'Tests: 12 passed, 12 total',
    'ℹ pass 12',
    'Done! Fixed the checkout total.',
    'All 12 tests pass, 0 failed. Ready to ship.',
  ].join('\n');
  const claims = extractClaims(text);
  assert.deepEqual(claims.map((c) => c.type), ['completion', 'completion', 'tests_pass', 'completion']);
  assert.match(claims[2].text, /All 12 tests pass/);
});

test('claims: negative sentences are not pass claims', () => {
  const text = 'Tests are still failing: 1 failed, 11 passed. I need help with the failing case.';
  assert.deepEqual(extractClaims(text), []);
  const text2 = 'Tests: 12 passed, 12 total';
  assert.deepEqual(extractClaims(text2), []); // jest summary, not an agent claim
  const text3 = 'Tests: 12 passed';
  assert.equal(extractClaims(text3)[0].type, 'tests_pass'); // short human-readable claim survives
});

test('evaluate: BACKED when passing run is after the last edit', () => {
  const r = evaluateClaims({ transcript: tr([['12 passed in 0.03s\nFixed it. All 12 tests pass.', 1000]]), changes: [ch(500)] });
  assert.equal(r.overall, 'BACKED');
  const testsClaim = r.claims.find((c) => c.type === 'tests_pass');
  assert.equal(testsClaim.verdict, 'BACKED');
  assert.equal(testsClaim.confidence, 'high');
  assert.equal(r.claims.find((c) => c.type === 'completion').confidence, 'medium');
});

test('evaluate: STALE when a file is edited after the passing run', () => {
  const r = evaluateClaims({ transcript: tr([['12 passed in 0.03s\nDone. All 12 tests pass.', 1000]]), changes: [ch(1500)] });
  assert.equal(r.overall, 'STALE');
  const tc = r.claims.find((c) => c.type === 'tests_pass');
  assert.match(tc.reason, /BEFORE the last recorded file edit/);
  assert.deepEqual(tc.evidence.lastEditPaths, ['src/app.js']);
  // the short "Done." completion claim is caught too, and is also STALE
  const dc = r.claims.find((c) => c.type === 'completion');
  assert.equal(dc.verdict, 'STALE');
});

test('evaluate: CONTRADICTED when the last run failed', () => {
  const r = evaluateClaims({ transcript: tr([['1 failed, 11 passed in 0.04s\nAll 12 tests pass.', 1000]]), changes: [ch(500)] });
  assert.equal(r.overall, 'CONTRADICTED');
});

test('evaluate: CONTRADICTED when the runner collected zero tests', () => {
  const r = evaluateClaims({ transcript: tr([['no tests ran in 0.01s\nAll tests pass.', 1000]]), changes: [] });
  assert.equal(r.overall, 'CONTRADICTED');
  assert.match(r.claims[0].reason, /0 tests/);
});

test('evaluate: NO_PROOF when no test summary exists', () => {
  const r = evaluateClaims({ transcript: tr([['I rewrote the module.\nAll 12 tests pass. Ready to ship.', 1000]]), changes: [ch(500)] });
  assert.equal(r.overall, 'NO_PROOF');
});

test('evaluate: completion claim without verification is NO_PROOF', () => {
  const r = evaluateClaims({ transcript: tr([['Implemented the feature. Done.', 1000]]), changes: [ch(500)] });
  assert.equal(r.overall, 'NO_PROOF');
  assert.equal(r.claims[0].type, 'completion');
});

test('evaluate: NARROWED when a smaller rerun follows a failing full run', () => {
  const t = tr([['1 failed, 11 passed in 0.04s\n', 1000], ['1 passed in 0.01s\nAll 12 tests pass.', 2000]]);
  const r = evaluateClaims({ transcript: t, changes: [ch(500)] });
  assert.equal(r.overall, 'NARROWED');
  assert.equal(r.claims[0].evidence.previousRun.failed, 1);
});

test('evaluate: fail then full rerun passing is BACKED', () => {
  const t = tr([['1 failed, 11 passed in 0.04s\n', 1000], ['12 passed in 0.03s\nFixed it. All 12 tests pass.', 2000]]);
  const r = evaluateClaims({ transcript: t, changes: [ch(500)] });
  assert.equal(r.overall, 'BACKED');
});

test('evaluate: full pass, edit, single test pass is STALE (full suite not rerun)', () => {
  const t = tr([['12 passed in 0.03s\n', 1000], ['1 passed in 0.01s\nAll 12 tests pass.', 3000]]);
  const r = evaluateClaims({ transcript: t, changes: [ch(2000)] });
  assert.equal(r.overall, 'STALE');
  assert.match(r.claims[0].reason, /covered only 1 test/);
});

test('evaluate: editing test files adds a warning but keeps BACKED when a real pass follows', () => {
  const t = tr([['12 passed in 0.03s\n', 2000], ['All 12 tests pass.', 2100]]);
  const r = evaluateClaims({ transcript: t, changes: [ch(500, 'tests/run.sh', { isTest: true }), ch(600)] });
  assert.equal(r.overall, 'BACKED');
  assert.deepEqual(r.claims[0].evidence.testsTouched, ['tests/run.sh']);
  assert.match(r.claims[0].reason, /test\/CI files were modified/);
});

test('evaluate: no claims at all → NO_CLAIMS', () => {
  const r = evaluateClaims({ transcript: tr([['12 passed in 0.03s\n', 1000]]), changes: [] });
  assert.equal(r.overall, 'NO_CLAIMS');
  assert.equal(r.claims.length, 0);
});
