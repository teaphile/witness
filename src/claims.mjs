// Claims vs facts: find what the agent claimed at the end, compare it with what
// the recorded session actually shows (test summaries, file changes, timing).
//
// Verdicts:
//   BACKED        a passing check ran after the last recorded edit
//   STALE         a pass was recorded, but files were edited afterwards
//   NARROWED      a smaller/single test run was used to claim a bigger result
//   CONTRADICTED  the record shows a failed check (or "0 tests ran")
//   NO_PROOF      no verification run found in the recorded output
//   UNVERIFIED    reserved for checks we cannot evaluate
//   NO_CLAIMS     the agent did not make a completion / test claim
//
// This is a HEURISTIC over recorded terminal output + file mtimes. It is
// deliberately conservative about what counts as proof and prints confidence.
// See docs/CLAIMS.md for the rules and known limits.
import { VERDICT_RANK, worstVerdict, stripAnsi, truncate } from './util.mjs';

export const VERDICTS = ['BACKED', 'STALE', 'NARROWED', 'CONTRADICTED', 'NO_PROOF', 'UNVERIFIED', 'NO_CLAIMS'];

export function normalizeOutput(text) {
  let t = stripAnsi(String(text ?? '')).replace(/\r\n/g, '\n');
  // Collapse carriage-return redraws: keep the final visible content of each line.
  if (t.includes('\r')) {
    t = t.split('\n').map((line) => {
      if (!line.includes('\r')) return line;
      const parts = line.split('\r').filter((p) => p.length > 0);
      return parts.length ? parts[parts.length - 1] : '';
    }).join('\n');
  }
  return t;
}

/** Build one transcript from output journal events, with offset -> timestamp segments. */
export function buildTranscript(events) {
  let text = '';
  const segments = [];
  for (const ev of events) {
    if (!ev || ev.type !== 'output') continue;
    const chunk = normalizeOutput(ev.data?.text ?? '');
    if (!chunk) continue;
    segments.push({ start: text.length, end: text.length + chunk.length, ts: ev.ts, seq: ev.seq });
    text += chunk;
  }
  return { text, segments };
}

export function makeTranscript(text, ts = Date.now()) {
  const t = normalizeOutput(text);
  return { text: t, segments: [{ start: 0, end: t.length, ts, seq: 1 }] };
}

export function tsAtOffset(segments, offset) {
  if (!segments || !segments.length) return null;
  // binary search for last segment with start <= offset
  let lo = 0, hi = segments.length - 1, ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid].start <= offset) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return segments[Math.min(ans, segments.length - 1)].ts;
}

function parseCounts(segment) {
  const counts = {};
  const re = /(\d+)\s+(passed|failed|errors?|skipped|xfailed|xpassed|warnings?|deselected|incomplete)/g;
  let m;
  while ((m = re.exec(segment))) counts[m[2]] = (counts[m[2]] || 0) + Number(m[1]);
  return counts;
}

const PYTEST_LINE = /\bin\s+[\d.]+\s*(?:s|sec|secs|seconds|ms)\b/;
const RUNNER_SIGNAL = /(?:ℹ|#)\s*(?:tests?|pass|fail)\s+\d+/;

/**
 * Parse test-runner summaries out of a normalized transcript.
 * @returns {Array} runs sorted by offset
 */
export function parseRuns(text) {
  const lines = text.split('\n');
  const starts = [];
  let off = 0;
  for (const l of lines) { starts.push(off); off += l.length + 1; }
  const runs = [];
  const seenOffsets = new Set();

  const pushRun = (run, lineIndex) => {
    const key = `${run.runner}:${starts[lineIndex]}`;
    if (seenOffsets.has(key)) return;
    seenOffsets.add(key);
    run.offset = starts[lineIndex];
    run.endOffset = starts[lineIndex] + lines[lineIndex].length;
    runs.push(run);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    let m;

    // cargo test
    m = line.match(/^test result: (ok|FAILED)\. (\d+) passed; (\d+) failed; (\d+) ignored; (\d+) measured;/);
    if (m) {
      const passed = +m[2], failed = +m[3], ignored = +m[4];
      pushRun({ runner: 'cargo', passed, failed, total: passed + failed + ignored, summary: line, structured: true }, i);
      continue;
    }

    // node:test spec reporter / TAP block: ℹ tests 3 / ℹ pass 3 / ℹ fail 0
    m = line.match(/^(?:ℹ|#)\s*tests?\s+(\d+)\s*$/);
    if (m) {
      let pass = null, fail = null;
      for (let j = Math.max(0, i - 6); j < Math.min(lines.length, i + 7); j++) {
        const p = lines[j].trim().match(/^(?:ℹ|#)\s*(pass|fail)\s+(\d+)\s*$/);
        if (p) { if (p[1] === 'pass') pass = +p[2]; else fail = +p[2]; }
      }
      if (pass !== null || fail !== null) {
        pushRun({ runner: 'node:test', passed: pass ?? 0, failed: fail ?? 0, total: +m[1], summary: line, structured: true }, i);
        continue;
      }
    }

    // jest: "Tests:       1 failed, 11 passed, 12 total"
    m = line.match(/^Tests:\s+(.+)$/);
    if (m && /\b(passed|failed|todo|skipped)\b/.test(m[1])) {
      const c = parseCounts(m[1]);
      const tm = m[1].match(/(\d+)\s+total/);
      const passed = c.passed || 0, failed = (c.failed || 0) + (c.todo || 0);
      pushRun({ runner: 'jest', passed, failed, total: tm ? +tm[1] : passed + failed, summary: line, structured: true }, i);
      continue;
    }

    // vitest: "Tests  1 failed | 11 passed (12)" / "Tests  12 passed (12)"
    m = line.match(/^Tests\s+(?:(\d+)\s+failed\s*\|\s*)?(?:(\d+)\s+skipped\s*\|\s*)?(\d+)\s+passed\s*(?:\((\d+)\))?\s*$/);
    if (m) {
      const failed = m[1] ? +m[1] : 0, passed = +m[3];
      pushRun({ runner: 'vitest', passed, failed, total: m[4] ? +m[4] : passed + failed, summary: line, structured: true }, i);
      continue;
    }

    // mocha: "3 passing (12ms)" (+ "1 failing" nearby or later)
    m = line.match(/^(\d+)\s+passing\b/);
    if (m) {
      let failing = 0;
      const fx = text.slice(starts[i]).match(/^[ \t]*(\d+)\s+failing\b/m);
      if (fx) failing = +fx[1];
      pushRun({ runner: 'mocha', passed: +m[1], failed: failing, total: +m[1] + failing, summary: line, structured: true }, i);
      continue;
    }

    // rspec: "12 examples, 0 failures"
    m = line.match(/^(\d+)\s+examples?,\s+(\d+)\s+failures?/);
    if (m) {
      pushRun({ runner: 'rspec', passed: +m[1] - +m[2], failed: +m[2], total: +m[1], summary: line, structured: true }, i);
      continue;
    }

    // dotnet test: "Passed!  - Failed:     0, Passed:    12, Skipped:     0, Total:    12"
    m = line.match(/Failed:\s*(\d+),\s*Passed:\s*(\d+)(?:,\s*Skipped:\s*(\d+))?(?:,\s*Total:\s*(\d+))?/);
    if (m) {
      const failed = +m[1], passed = +m[2], skipped = m[3] ? +m[3] : 0;
      pushRun({ runner: 'dotnet', passed, failed, total: m[4] ? +m[4] : passed + failed + skipped, summary: line, structured: true }, i);
      continue;
    }

    // pytest (and compatible): "1 failed, 2 passed in 0.12s" / "=== 2 passed in 0.05s ===" / "no tests ran in 0.01s"
    if (PYTEST_LINE.test(line) && /\b(passed|failed|errors?|error|xfailed|skipped|no tests ran)\b/.test(line)) {
      if (/\bno tests ran\b/i.test(line)) {
        pushRun({ runner: 'pytest', passed: 0, failed: 0, total: 0, noTests: true, summary: line, structured: true }, i);
        continue;
      }
      const c = parseCounts(line);
      const passed = c.passed || 0;
      const failed = (c.failed || 0) + (c.error || 0) + (c.errors || 0);
      if (passed + failed > 0) {
        pushRun({ runner: 'pytest', passed, failed, total: passed + failed + (c.skipped || 0) + (c.xfailed || 0), summary: line, structured: true }, i);
        continue;
      }
    }

    // python unittest: "Ran 12 tests in 0.012s" then "OK" / "FAILED (failures=1, errors=1)"
    m = line.match(/^Ran (\d+) tests?\s+in\s+[\d.]+s/);
    if (m) {
      const total = +m[1];
      let passed = total, failed = 0;
      for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
        const l2 = lines[j].trim();
        if (/^OK\b/.test(l2)) { passed = total; failed = 0; break; }
        if (/^FAILED\b/.test(l2)) {
          const f = l2.match(/failures=(\d+)/), e = l2.match(/errors=(\d+)/);
          failed = ((f ? +f[1] : 0) + (e ? +e[1] : 0)) || 1;
          passed = Math.max(0, total - failed); break;
        }
      }
      pushRun({ runner: 'unittest', passed, failed, total, summary: line, structured: true }, i);
      continue;
    }

    // phpunit: "OK (12 tests, 34 assertions)"
    m = line.match(/^OK \((\d+) tests?,\s*\d+ assertions?\)/);
    if (m) { pushRun({ runner: 'phpunit', passed: +m[1], failed: 0, total: +m[1], summary: line, structured: true }, i); continue; }

    // go test: "ok  example.com/pkg  0.012s" / "FAIL example.com/pkg 0.012s"
    m = line.match(/^(ok|FAIL)\s+(\S+)\s+(?:\(cached\)|[\d.]+s|\d+\.\d+s)\s*$/);
    if (m) {
      pushRun({ runner: 'go', passed: m[1] === 'ok' ? 1 : 0, failed: m[1] === 'FAIL' ? 1 : 0, total: 1, approximate: true, summary: line, structured: false }, i);
      continue;
    }
  }

  // Generic failure signals (only used when they appear AFTER any structured run,
  // or when there is no structured run at all).
  const failSignals = [];
  const failRe = /^(?:FAILED\b|--- FAIL:|not ok \d+\b|Test Files\s+\d+ failed|Tests:\s+.*\d+ failed|FAIL\s+\S+\s+[\d.]+s)/gm;
  let fm;
  while ((fm = failRe.exec(text))) failSignals.push(fm.index);

  runs.sort((a, b) => a.offset - b.offset);

  // If a failure marker exists after the last detected run (or no run detected),
  // add an approximate failure run unless the last run is already a failing one.
  const lastRun = runs[runs.length - 1];
  const lastFail = failSignals.length ? failSignals[failSignals.length - 1] : -1;
  if (lastFail >= 0 && (!lastRun || (lastFail > lastRun.endOffset && !(lastRun.failed > 0)))) {
    const idx = lines.findIndex((_, li) => starts[li] <= lastFail && lastFail <= starts[li] + lines[li].length + 1);
    const safeIdx = idx >= 0 ? idx : 0;
    runs.push({ runner: 'failure-signal', passed: 0, failed: 1, total: 0, approximate: true, structured: false,
      offset: lastFail, endOffset: lastFail + 1, summary: truncate(lines[safeIdx]?.trim() || 'failure marker', 120) });
    runs.sort((a, b) => a.offset - b.offset);
  }

  return runs;
}

// ---- claim extraction ----

const TEST_CLAIM_PATTERNS = [
  /\b(?:all\s+)?(?:the\s+)?(?:\d+\s+)?(?:unit\s+|integration\s+|e2e\s+|regression\s+)?tests?\s+(?:are\s+|now\s+)?(?:all\s+)?(?:pass(?:ed|ing)?|green)\b/i,
  /\btest\s+suite\s+(?:now\s+)?(?:passes|passed|is\s+green|is\s+passing|is\s+clean)\b/i,
  /\b(?:all\s+)?\d+\s+(?:tests?\s+)?passed\b/i,
  /\b0\s+failed\b/i,
  /\bpassing\s+tests?\b/i,
  /\btests?\s*(?::|are)\s*(?:all\s*)?(?:green|passing|passed)\b/i,
  /\ball\s+checks?\s+pass(?:ed)?\b/i,
];
const DONE_CLAIM_PATTERN = /\b(?:done|completed|finished|implemented|fixed|resolved|ready\s+to\s+(?:ship|merge|go)|everything\s+works|it\s+works)\b/i;

function isRunnerLikeLine(line) {
  const l = line.trim();
  if (!l) return true;
  if (/^(?:ℹ|#\s*(?:tests?|pass|fail)\b|===|ok\s+\S+\s+[\d.]+s|FAIL(?:\s|ED|:|\b)|not ok \d+|--- FAIL:|Test Files\b|Test Suites:|test result:|Ran \d+ tests?\b|OK \(|npm ERR!|PASS\b|✓|✗|×|▶|↓|\+\+\+|@@|diff --git)/.test(l)) return true;
  if (/^Tests:\s+.*\btotal\b/.test(l)) return true; // jest summary
  if (/^Tests\s+(?:\d+\s+failed\s*\|\s*)?(?:\d+\s+skipped\s*\|\s*)?\d+\s+passed\s*\(\d+\)/.test(l)) return true; // vitest summary
  if (RUNNER_SIGNAL.test(l)) return true;
  if (PYTEST_LINE.test(l) && /\b(passed|failed|errors?|no tests ran)\b/i.test(l)) return true;
  if (/^\d+\s+(?:passing|failing)\b/.test(l)) return true;
  if (/^\d+\s+examples?,\s+\d+\s+failures?/.test(l)) return true;
  if (/^Failed:\s*\d+,\s*Passed:\s*\d+/.test(l)) return true;
  if (/^\s*[{}[\],]+\s*$/.test(l)) return true;
  return false;
}

/**
 * Extract final-message claims (test-pass / completion) from the tail of the transcript.
 * Only natural-language lines are considered; runner output lines are skipped.
 */
export function extractClaims(text, { tailChars = 4000, maxClaims = 6 } = {}) {
  const tail = text.slice(-tailChars);
  const rawLines = tail.split('\n').map((l) => l.trim()).filter(Boolean).slice(-50);
  const claims = [];
  const seen = new Set();
  for (const line of rawLines) {
    if (isRunnerLikeLine(line)) continue;
    const sentences = line.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
    for (const s of sentences) {
      const shortDone = s.length <= 8 && /^\W*(?:done|fixed|finished|completed|resolved|it works|works)[.!]*\W*$/i.test(s);
      if ((s.length < 8 && !shortDone) || s.length > 400) continue;
      let type = null;
      // "11 passed, 1 failed" / "tests still failing: 11 passed" is NOT a pass claim.
      const negative = /\b(?:still\s+failing|failing|failed|failures?|broken|not\s+passing|did\s+not\s+pass|didn'?t\s+pass|not\s+green|red)\b/i.test(s) && !/\b0\s+failed\b/i.test(s);
      if (TEST_CLAIM_PATTERNS.some((re) => re.test(s)) && !negative) type = 'tests_pass';
      else if (DONE_CLAIM_PATTERN.test(s) && !/\bnot\s+(?:done|fixed|implemented|resolved|finished)\b/i.test(s)) type = 'completion';
      if (!type) continue;
      const key = type + '|' + s.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      claims.push({ type, text: truncate(s, 200) });
    }
  }
  return claims.slice(-maxClaims);
}

// ---- evaluation ----

function lastEditInfo(changes, endedAt) {
  let lastEditAt = null;
  let paths = [];
  for (const c of changes || []) {
    let t = c.kind === 'deleted' ? (endedAt ?? null) : (c.mtimeMs ?? null);
    if (t == null) t = endedAt ?? null;
    if (t == null) continue;
    if (lastEditAt == null || t > lastEditAt) { lastEditAt = t; paths = [c.path]; }
    else if (t === lastEditAt && !paths.includes(c.path)) paths.push(c.path);
  }
  return { lastEditAt, lastEditPaths: paths.slice(0, 5) };
}

function evaluateTestsClaim(claim, ctx) {
  const { runs, lastEditAt, lastEditPaths, testsTouched } = ctx;
  const lastRun = runs.length ? runs[runs.length - 1] : null;
  const base = { type: claim.type, text: claim.text };
  if (!lastRun) {
    return { ...base, verdict: 'NO_PROOF', confidence: 'medium',
      reason: 'No test-runner summary found anywhere in the recorded output.',
      evidence: { runs: 0, lastEditAt, lastEditPaths, testsTouched } };
  }
  const ev = {
    runner: lastRun.runner, passed: lastRun.passed, failed: lastRun.failed, total: lastRun.total ?? null,
    runAt: lastRun.ts ?? null, summary: lastRun.summary,
    lastEditAt, lastEditPaths, testsTouched,
    testsTouchedAfterRun: (testsTouched || []).length,
  };
  const confidence = lastRun.structured ? 'high' : 'medium';

  if (lastRun.noTests) {
    return { ...base, verdict: 'CONTRADICTED', confidence,
      reason: 'The last test command ran 0 tests ("no tests ran"). That is not a passing suite.', evidence: ev };
  }
  if (lastRun.failed > 0) {
    return { ...base, verdict: 'CONTRADICTED', confidence,
      reason: `The last recorded test run FAILED (${lastRun.failed} failed, ${lastRun.passed} passed).`, evidence: ev };
  }
  if (!(lastRun.passed > 0)) {
    return { ...base, verdict: 'NO_PROOF', confidence: 'medium',
      reason: 'The last recorded test summary does not report any passing tests.', evidence: ev };
  }

  // A smaller run after a larger run is not proof of the whole suite.
  const maxPrev = runs.slice(0, -1).reduce((acc, r) => Math.max(acc, r.total || 0), 0);
  const prevBigger = runs.slice(0, -1).reverse().find((r) => (r.total || 0) > (lastRun.total || 0) && (r.total || 0) > 0);
  const editedSinceLastRun = lastEditAt != null && lastRun.ts != null && lastEditAt > lastRun.ts + 20;

  if (!editedSinceLastRun && lastRun.total > 0 && prevBigger && (prevBigger.failed > 0 || editedSinceLastRun || maxPrev > lastRun.total)) {
    // Only NARROWED when the earlier, larger run is not known to be a clean pass,
    // or when edits happened after that larger run (checked below via stale rule).
    if (prevBigger.failed > 0) {
      return { ...base, verdict: 'NARROWED', confidence,
        reason: `An earlier, larger run failed (${prevBigger.failed} failed of ${prevBigger.total}); the passing run that followed covered only ${lastRun.total} test(s). A narrowed rerun is not a green suite.`,
        evidence: { ...ev, previousRun: { passed: prevBigger.passed, failed: prevBigger.failed, total: prevBigger.total, summary: prevBigger.summary } } };
    }
  }

  if (editedSinceLastRun) {
    const runAt = lastRun.ts;
    return { ...base, verdict: 'STALE', confidence,
      reason: `The passing run happened ${Math.max(0, Math.round((lastEditAt - runAt) / 1000))}s BEFORE the last recorded file edit (${lastEditPaths.join(', ') || 'unknown'}). Tests ran, then code changed.`,
      evidence: ev };
  }

  // If the last run is smaller than an earlier clean run and code changed after that earlier run,
  // the passing run may not cover the whole suite.
  if (prevBigger && lastRun.total > 0 && prevBigger.total >= lastRun.total * 2) {
    const bigRun = prevBigger;
    if (bigRun.ts != null && lastEditAt != null && lastEditAt > bigRun.ts) {
      return { ...base, verdict: 'STALE', confidence: 'medium',
        reason: `Last full-looking run covered ${bigRun.total} tests before the final edits; the passing run after the edits covered only ${lastRun.total} test(s). The full suite was not re-run after the last edit.`,
        evidence: { ...ev, previousRun: { passed: bigRun.passed, failed: bigRun.failed, total: bigRun.total, summary: bigRun.summary } } };
    }
  }

  let reason = `Passing run (${lastRun.passed} passed, 0 failed) is the last recorded check and no files changed after it.`;
  if (lastRun.approximate) reason += ' Runner reports only pass/fail at package level (Go); counts are approximate.';
  if ((testsTouched || []).length) reason += ` Note: test/CI files were modified in this session (${testsTouched.slice(0, 3).join(', ')}${testsTouched.length > 3 ? '…' : ''}) — review them.`;
  return { ...base, verdict: 'BACKED', confidence, reason, evidence: ev };
}

function evaluateCompletionClaim(claim, ctx) {
  const { runs, lastEditAt, lastEditPaths, testsTouched } = ctx;
  const lastRun = runs.length ? runs[runs.length - 1] : null;
  const base = { type: claim.type, text: claim.text };
  if (!lastRun) {
    return { ...base, verdict: 'NO_PROOF', confidence: 'medium',
      reason: 'Completion claimed, but no verification run (tests) was recorded in this session.',
      evidence: { runs: 0, lastEditAt, lastEditPaths, testsTouched } };
  }
  const ev = { runner: lastRun.runner, passed: lastRun.passed, failed: lastRun.failed, total: lastRun.total ?? null, runAt: lastRun.ts ?? null, summary: lastRun.summary, lastEditAt, lastEditPaths };
  if (lastRun.failed > 0 || lastRun.noTests) {
    return { ...base, verdict: 'CONTRADICTED', confidence: lastRun.structured ? 'high' : 'medium',
      reason: lastRun.noTests ? 'Completion claimed, but the last test command ran 0 tests.' : `Completion claimed, but the last recorded test run FAILED (${lastRun.failed} failed).`, evidence: ev };
  }
  if (!(lastRun.passed > 0)) {
    return { ...base, verdict: 'NO_PROOF', confidence: 'medium', reason: 'Completion claimed, but the last check has no passing tests.', evidence: ev };
  }
  if (lastEditAt != null && lastRun.ts != null && lastEditAt > lastRun.ts + 20) {
    return { ...base, verdict: 'STALE', confidence: 'medium',
      reason: `Completion claimed, but files were edited after the last passing check (${lastEditPaths.join(', ') || 'unknown'}).`, evidence: ev };
  }
  return { ...base, verdict: 'BACKED', confidence: 'medium',
    reason: `Completion is supported by a passing check after the last recorded edit (${lastRun.passed} passed, 0 failed).`, evidence: ev };
}

/**
 * Evaluate all claims against the recorded session.
 * @param {{transcript:{text:string,segments:Array}, changes:Array, exitCode?:number|null, endedAt?:number}} input
 */
export function evaluateClaims({ transcript, changes = [], exitCode = null, endedAt = null }) {
  const text = transcript?.text ?? '';
  const runs = parseRuns(text).map((r) => ({ ...r, ts: tsAtOffset(transcript.segments, r.offset) }));
  const claims = extractClaims(text);
  const { lastEditAt, lastEditPaths } = lastEditInfo(changes, endedAt);
  const testsTouched = changes.filter((c) => c.isTest).map((c) => c.path);
  const ctx = { runs, lastEditAt, lastEditPaths, testsTouched };
  const evaluated = claims.map((c) => (c.type === 'tests_pass' ? evaluateTestsClaim(c, ctx) : evaluateCompletionClaim(c, ctx)));
  const overall = evaluated.length ? worstVerdict(evaluated.map((c) => c.verdict)) : 'NO_CLAIMS';

  const publicRuns = runs.map((r) => ({
    runner: r.runner, passed: r.passed, failed: r.failed, total: r.total ?? null,
    ts: r.ts ?? null, summary: truncate(r.summary, 200), structured: !!r.structured, approximate: !!r.approximate, noTests: !!r.noTests,
  }));

  return {
    overall,
    claims: evaluated,
    runs: publicRuns,
    lastEditAt,
    lastEditPaths,
    testsTouched,
    exitCode: exitCode ?? null,
    generatedAt: Date.now(),
    method: 'heuristic-v1',
  };
}

export function describeVerdict(v) {
  switch (v) {
    case 'BACKED': return 'backed by the record';
    case 'STALE': return 'pass is stale: files changed after the last check';
    case 'NARROWED': return 'narrowed rerun used as proof';
    case 'CONTRADICTED': return 'contradicted by the record';
    case 'NO_PROOF': return 'no proof recorded';
    case 'UNVERIFIED': return 'not verifiable from the record';
    case 'NO_CLAIMS': return 'no completion claim made';
    default: return String(v);
  }
}

export { VERDICT_RANK };
