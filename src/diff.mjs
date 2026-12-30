// Text diffing (LCS-based, dependency-free) and change building from snapshots.
import { getObject } from './store.mjs';
import { diffManifests } from './snapshot.mjs';

function splitLines(text) {
  const lines = text.split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * Line diff using LCS DP on the trimmed middle. O(n*m) memory/time is bounded:
 * when the middle is huge we emit a replace block instead of hanging.
 * Returns { ops: [{t:' '|'-'|'+', text, aLine:number|null, bLine:number|null}], added, removed }
 */
export function diffLines(aText, bText, { maxCells = 4_000_000 } = {}) {
  const a = splitLines(aText);
  const b = splitLines(bText);
  const ops = [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  for (let i = 0; i < start; i++) ops.push({ t: ' ', text: a[i], aLine: i + 1, bLine: i + 1 });

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const N = midA.length, M = midB.length;
  let added = 0, removed = 0;

  if (N === 0) {
    for (let j = 0; j < M; j++) { ops.push({ t: '+', text: midB[j], aLine: null, bLine: start + j + 1 }); added++; }
  } else if (M === 0) {
    for (let i = 0; i < N; i++) { ops.push({ t: '-', text: midA[i], aLine: start + i + 1, bLine: null }); removed++; }
  } else if (N * M > maxCells) {
    for (let i = 0; i < N; i++) { ops.push({ t: '-', text: midA[i], aLine: start + i + 1, bLine: null }); removed++; }
    for (let j = 0; j < M; j++) { ops.push({ t: '+', text: midB[j], aLine: null, bLine: start + j + 1 }); added++; }
  } else {
    const w = M + 1;
    const dp = new Uint32Array((N + 1) * w);
    for (let i = N - 1; i >= 0; i--) {
      for (let j = M - 1; j >= 0; j--) {
        dp[i * w + j] = midA[i] === midB[j]
          ? dp[(i + 1) * w + (j + 1)] + 1
          : Math.max(dp[(i + 1) * w + j], dp[i * w + (j + 1)]);
      }
    }
    let i = 0, j = 0;
    while (i < N && j < M) {
      if (midA[i] === midB[j]) { ops.push({ t: ' ', text: midA[i], aLine: start + i + 1, bLine: start + j + 1 }); i++; j++; }
      else if (dp[(i + 1) * w + j] >= dp[i * w + (j + 1)]) { ops.push({ t: '-', text: midA[i], aLine: start + i + 1, bLine: null }); i++; removed++; }
      else { ops.push({ t: '+', text: midB[j], aLine: null, bLine: start + j + 1 }); j++; added++; }
    }
    while (i < N) { ops.push({ t: '-', text: midA[i], aLine: start + i + 1, bLine: null }); i++; removed++; }
    while (j < M) { ops.push({ t: '+', text: midB[j], aLine: null, bLine: start + j + 1 }); j++; added++; }
  }

  for (let k = 0; k < a.length - endA; k++) {
    ops.push({ t: ' ', text: a[endA + k], aLine: endA + k + 1, bLine: endB + k + 1 });
  }
  return { ops, added, removed, aLines: a.length, bLines: b.length };
}

/** Group ops into hunks with context lines, bounded in size. */
export function toHunks(ops, { context = 2, maxHunks = 80, maxLines = 1500 } = {}) {
  const hunks = [];
  let i = 0, emitted = 0;
  while (i < ops.length) {
    if (ops[i].t === ' ') { i++; continue; }
    const from = Math.max(0, i - context);
    let j = i;
    let lastChange = i;
    while (j < ops.length) {
      if (ops[j].t !== ' ') { lastChange = j; j++; continue; }
      // look ahead: is there another change within 2*context lines?
      let k = j, seen = 0, nextChange = -1;
      while (k < ops.length && seen <= context * 2) {
        if (ops[k].t !== ' ') { nextChange = k; break; }
        k++; seen++;
      }
      if (nextChange >= 0) { j = nextChange; continue; }
      break;
    }
    const to = Math.min(ops.length, lastChange + context + 1);
    const slice = ops.slice(from, to);
    const first = slice.find((o) => o.aLine != null) || slice.find((o) => o.bLine != null);
    const aStart = slice.find((o) => o.aLine != null)?.aLine ?? null;
    const bStart = slice.find((o) => o.bLine != null)?.bLine ?? null;
    if (emitted + slice.length > maxLines || hunks.length >= maxHunks) {
      hunks.push({ truncated: true, note: `diff truncated (${ops.length} lines total)` });
      break;
    }
    hunks.push({ aStart, bStart, lines: slice });
    emitted += slice.length;
    i = to;
  }
  return hunks;
}

function decodeText(buf) {
  return buf.toString('utf8');
}

/** Build change records (with hunks) from before/after snapshot manifests. */
export function buildChanges(before, after, home, { maxTextBytes = 256 * 1024 } = {}) {
  const raw = diffManifests(before, after);
  const changes = [];
  for (const c of raw) {
    const rec = {
      path: c.path,
      kind: c.kind,
      beforeHash: c.before?.hash || null,
      afterHash: c.after?.hash || null,
      beforeSize: c.before?.size ?? null,
      afterSize: c.after?.size ?? null,
      mtimeMs: c.after?.mtimeMs ?? null,
      isTest: false, // filled by caller with isTestPath
      binary: false,
      added: 0, removed: 0,
      hunks: [],
      note: null,
    };
    const fa = c.before, fb = c.after;
    const sizeA = fa?.size ?? 0, sizeB = fb?.size ?? 0;
    const textOk = (!fa || (fa.blob && !fa.binary && sizeA <= maxTextBytes)) && (!fb || (fb.blob && !fb.binary && sizeB <= maxTextBytes));
    if (!textOk) {
      rec.binary = true;
      if (fa && !fa.blob) rec.note = 'before-content not stored (file too large); undo will skip';
      else if (fb && !fb.blob) rec.note = 'after-content not stored (file too large)';
      else if (fa?.binary || fb?.binary) rec.note = 'binary file';
      changes.push(rec);
      continue;
    }
    try {
      const aText = fa ? decodeText(getObject(home, fa.hash)) : '';
      const bText = fb ? decodeText(getObject(home, fb.hash)) : '';
      const d = diffLines(aText, bText);
      rec.added = d.added; rec.removed = d.removed;
      rec.hunks = toHunks(d.ops);
    } catch (e) {
      rec.note = 'could not diff: ' + (e.message || e);
    }
    changes.push(rec);
  }
  return changes;
}
