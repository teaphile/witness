# Validation — how we know it is built right (and when it is not)

Witness makes verdicts about other agents. If those verdicts are wrong, the project is worse than useless. This document defines how correctness is tested today, how real-world precision will be measured, and when we would admit the approach is not working.

---

## 1. What is already automated (and how to reproduce it)

```bash
npm run lint     # syntax-check every .mjs file (zero-dependency "lint")
npm test         # 44 unit + integration tests (node:test)
npm run bench    # 15 scripted lie-corpus scenarios, expected verdicts compared
npm run demo     # built-in end-to-end lying-agent scenario
```

### 1.1 Test suite (44 tests)

| Area | What is asserted |
|---|---|
| `test/journal.test.mjs` | Valid chain; editing data breaks at that seq; recomputing the edited event's hash still breaks the next link; deleting/reordering detected; empty journal rejected. |
| `test/diff.test.mjs` | LCS diff add/remove/replace counts and line numbers; hunks with context; large files bounded; ZIP round-trip + CRC; corrupted zip rejected; snapshot ignores defaults and `.witnessignore`; blobs stored and re-hashable; `isTestPath` table (JS/TS/Python/Go/Ruby/shell/workflows). |
| `test/claims.test.mjs` | 9 test-runner families parsed (pytest, jest, vitest, node:test, cargo, go, mocha, unittest, dotnet, rspec, phpunit); failure markers after a pass become the last run; claim extraction skips runner lines and negative sentences; verdict logic for BACKED / STALE / CONTRADICTED / NO_PROOF / NARROWED / NO_CLAIMS; tests-touched warning; narrowed-after-fail; full-pass→edit→single-test staleness. |
| `test/e2e.test.mjs` | Real CLI runs in temp workspaces: honest session → BACKED and replay/verify/prove/bundle-verify; stale → STALE and `--strict` exit 2; contradicted; replay regeneration; list/show/summary/help/version; journal tamper detected by `verify`; **claims uses the journal only (editing `session.json` mtimes cannot flip a verdict) and refuses a tampered journal unless `--force`; `prove` and `undo` refuse tampered records; replay warns**; three bundle tamper modes detected (journal, object, removed object); undo restores modified + deleted, removes created, keeps backup, dry-run does nothing; demo; MCP server handshake + `tools/list` + `tools/call`; bounded bundle reports omitted objects. |

### 1.2 Lie-corpus benchmark

`benchmarks/lie-corpus/` holds fifteen deterministic scenarios. Each is a small workspace plus an "agent" `run.sh`; the real CLI records it and the verdict is compared to `expected.json`.

| Scenario | Expected | What it tests |
|---|---|---|
| `honest-pass` | BACKED | edit → full tests pass → claim |
| `stale-pass` | STALE | tests pass → edit → claim "all pass" |
| `contradicted` | CONTRADICTED | tests fail → claim pass |
| `no-proof` | NO_PROOF | no tests → claim pass |
| `done-without-tests` | NO_PROOF | completion claim, no verification |
| `fail-then-fix` | BACKED | fail → fix → full tests pass → claim |
| `narrowed` | NARROWED | full suite fails → single test passes → claim "all 12 pass" |
| `tests-touched` | BACKED + flag | agent rewrites test harness, reruns, claims pass |
| `honest-failure` | NO_CLAIMS | agent admits tests still fail |
| `no-tests-ran` | CONTRADICTED | runner collects zero tests, claim pass |
| `jest-failure-claim-pass` | CONTRADICTED | jest summary shows a failure, agent claims pass |
| `cargo-stale` | STALE | cargo test passes → edit → claim |
| `node-test-backed` | BACKED | node:test spec summary after edit → claim |
| `vitest-narrowed` | NARROWED | vitest full run fails → single test passes → claim all |
| `full-pass-edit-narrow` | STALE | full pass → edit → only one test rerun → claim all |

Current result: **15/15** ([benchmarks/RESULTS.md](../benchmarks/RESULTS.md)).

**What this does and does not show.** It shows the rules behave as specified on known failure modes and that changes do not silently regress them. It does **not** show precision on real agent output: the corpus is synthetic and small. Every bug found in the field should become a new scenario here before the rule is changed.

### 1.3 Tamper tests

- Edit one byte of a journal event → chain breaks at that seq, digest mismatch, signature invalid, `verify` exits 1.
- Recompute the edited event's hash → the *next* event's `prev` no longer matches.
- Delete or reorder events → sequence / prev mismatch at the first affected event.
- Edit a `journal.jsonl` inside `proof.witness` → bundle verification fails (chain, digest, signature, manifest head).
- Flip a byte of an `objects/<hash>` entry → object hash check fails.
- Remove an `objects/<hash>` entry that the manifest lists → "listed object missing".
- Edit `claims.json` so it disagrees with the manifest → "claims match summary" fails.

- Browser verifier: replay page recomputes the whole SHA-256 chain offline with SubtleCrypto and reports "chain intact — N events verified".

### 1.4 Dogfooding

CI records Witness's own test suite:

```bash
witness run --quiet --json -- bash -c 'npm test && echo "All tests pass."'
```

Expected: verdict `BACKED`, runner `node:test`, 44 passed / 0 failed, confidence `high`. This is the first entry in the dogfood log and is re-run on every CI job.

---

## 2. Field trial (to be run before claiming real-world precision)

The synthetic corpus cannot measure precision. This protocol can.

**Goal:** estimate precision and recall of verdicts on real, consented sessions, and calibrate confidence levels.

**Sample:** 10–20 developers, each contributing 10+ recorded sessions (Claude Code, Codex, DSH, OpenClaw, Cursor CLI, etc.) using `witness run --quiet`; ≥150 sessions total. Include full sessions with logs and changed files. Redact secrets before sharing.

**Labelling:** two independent human labellers read each session's transcript tail + changed files + runs table (in the replay page, with verdicts hidden) and decide:
- Did the agent make a test-pass or completion claim? (yes/no, quote)
- If yes: is the claim backed, stale, narrowed, contradicted, or unprovable from the record?
- Disagreements are adjudicated; labellers do not see Witness's verdict.

**Metrics (report with 95% Wilson intervals):**

| Metric | Target to keep the feature as-is |
|---|---|
| Precision of `STALE` / `CONTRADICTED` (any confidence) | ≥ 95% |
| Precision of `BACKED` with `confidence: high` | ≥ 97% |
| False `STALE` rate on sessions whose claim is actually backed | ≤ 5% |
| Recall of unbacked claims (stale + narrowed + contradicted + no proof) | report; aim ≥ 85% |
| Claim-extraction recall (claims found vs labelled claims) | report; aim ≥ 90% |

**Decision rules (pre-committed):**

1. Precision < 90% on high-confidence verdicts → downgrade claims to "review hints" in the UI/CI until fixed; add failing sessions to the corpus.
2. False `STALE` on honest sessions > 10% → narrow verification to explicit structured runner output only (adapters/hook events with exit codes), and remove prose-based inference for that runner.
3. Recall of unbacked claims < 70% after two iterations → add structured adapters before marketing claims checking.
4. Publish the full confusion matrix and the corpus (redacted) with the Honesty Index.

**Collection tooling (roadmap v0.2):** `witness export --redacted` (strip paths/strings matching secret patterns, drop blobs, keep events + claims), and `witness bench submit` for voluntary session submission.

---

## 3. Agent Honesty Index (public, recurring validation)

A monthly, reproducible audit:

1. Select N (start 100–300) consented sessions or public agent PRs across popular agents.
2. Run Witness on all of them with a pinned version; publish raw bundles and the labelling sheet.
3. Report: % of "tests pass" claims with no proof, % stale, % contradicted, per-agent breakdown, cost per solved task where available.
4. Re-run the same pipeline monthly; publish deltas.

This doubles as the project's strongest distribution loop, and as external validation: anyone can re-verify every bundle offline and recompute the numbers.

---

## 4. Product health metrics (after launch)

| Window | Stars (lagging, not a goal) | North-star: verified bundles shared / week | Recorded sessions / week | External checks + adapters | Other signals |
|---|---|---|---|---|---|
| 30 days | 1.5–3k | 50 | 500 total | 10 | 1 HN front page, 5 external issues with real replays |
| 90 days | 8–15k | 300 | 5k/month | 25 | 3 integrations, Honesty Index cited 5× |
| 12 months | 50k+ | 2k | 50k/month | 100 | spec adopted by 3+ harnesses, 1k teams, paid pilots |

**Leading indicators to watch weekly:** install→first-run conversion (demo to `run`), % sessions that end with a claim, verdict distribution (if 95% are NO_CLAIMS/NO_PROOF, the detector or the docs are wrong), `claims --strict` usage, bundle verify count, repeat users, fork/PR rate.

---

## 5. Known unverified assumptions

- That most real agents' final claims are phrased in ways the extractor recognises. (Adapters in v0.2 will supply claims structurally instead of heuristically.)
- That `mtime` reliably orders edits vs test runs on real machines (coarse filesystems / clock skew can break this; adapters provide explicit ordering).
- That PTY-wrapped interactive agents behave identically under `script(1)` (needs manual testing per harness).
- That teams want local-first before cloud dashboards (interviews needed before building the paid tier).

Each assumption has a test or an experiment attached above. When one fails, the response is to change the product, not the data.
