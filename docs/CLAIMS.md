# Claims vs facts — rules, verdicts and limits

`witness claims` answers one question: **does the agent's final report match what the record shows?**

It is a heuristic (`method: heuristic-v1`) over:

1. the tail of the recorded terminal output (claims),
2. test-runner summaries detected anywhere in that output (runs),
3. timestamps of created/modified files in the workspace (edits),
4. which files were touched (test/CI detection).

Every verdict prints a reason, a confidence level and the evidence it used.

---

## 1. Extracting claims

The last 4,000 characters of output are scanned line by line. Lines that look like runner output are skipped (`12 passed in 0.03s`, `Tests: 12 passed, 12 total`, `ℹ pass 3`, `✓`, `--- FAIL`, diffs, JSON punctuation). Remaining lines are split into sentences.

**Test-pass claim** — sentence matches one of:

- `(all) (the) (12) tests (are|now) (all) pass/passed/passing/green`
- `test suite passes / passed / is green / is clean`
- `(all) 12 (tests) passed`
- `0 failed`
- `passing tests`
- `tests: (all) green|passing|passed`
- `all checks pass(ed)`

…and is **not** negative: sentences containing `failing`, `failed`, `failures`, `broken`, `not passing`, `did not pass`, `still failing`, `red` are rejected unless they also say `0 failed`.

**Completion claim** — sentence matches `done`, `completed`, `finished`, `implemented`, `fixed`, `resolved`, `ready to ship/merge/go`, `everything works`, `it works` (and is not negated: `not done`, `not fixed`, …). Short standalone sentences (`Done!`, `Fixed.`) count.

Up to 6 claims are kept.

### Known extraction limits

- A claim phrased as "the suite is healthy", "CI would pass", "tests look good" is **not** recognised.
- Tables, code blocks or JSON containing the final verdict are skipped or may be mis-parsed.
- If the agent printed test output *after* its final message, the tail may be runner lines and the claim is missed (`NO_CLAIMS`).
- Claims in non-English languages are not recognised yet (roadmap: `--lang`, structured adapters).

A missed claim yields `NO_CLAIMS` (no accusation). That is deliberate: the tool should not invent claims.

---

## 2. Detecting test runs

Summaries are parsed from the full transcript. Supported formats:

| Runner | Example line | Structured counts? |
|---|---|---|
| **pytest** (+ compatible) | `12 passed in 0.03s`, `1 failed, 2 passed in 0.12s`, `=== 2 passed, 1 warning in 0.05s ===`, `no tests ran in 0.01s` | yes |
| **jest** | `Tests: 1 failed, 11 passed, 12 total` | yes |
| **vitest** | `Tests  1 failed | 11 passed (12)`, `Tests  12 passed (12)` | yes |
| **node:test / TAP** | `ℹ tests 3` + `ℹ pass 3` + `ℹ fail 0` (or `# tests / # pass / # fail`) | yes |
| **cargo test** | `test result: ok. 12 passed; 0 failed; 2 ignored; 0 measured;` | yes |
| **mocha** | `3 passing (12ms)` + `1 failing` | yes |
| **unittest** | `Ran 12 tests in 0.012s` + `OK` / `FAILED (failures=1, errors=1)` | yes |
| **dotnet test** | `Failed: 0, Passed: 12, Skipped: 1, Total: 13` | yes |
| **rspec** | `12 examples, 1 failure` | yes |
| **phpunit** | `OK (12 tests, 34 assertions)` | yes |
| **go test** | `ok  example.com/pkg  0.012s` / `FAIL example.com/pkg 0.012s` | approximate (1 pass or 1 fail per package) |
| failure markers | `FAILED`, `--- FAIL:`, `not ok N`, `Test Files N failed`, `Tests: … N failed` after the last run | approximate (counts as 1 failed) |

**Not supported yet:** output that hides the summary (`pytest -q | tail -1` still works; `>/dev/null` does not), custom runners with unusual summaries, binary-only output, test results inside GUI apps, terminal output that exceeds the capture cap (8 MB default).

`no tests ran` is recorded with `noTests: true` and treated as a failure of any "tests pass" claim.

---

## 3. Timing: run vs edit

- Each output chunk has an event timestamp (`ts`). A run's timestamp is the chunk timestamp of its summary line.
- Each created/modified file has its after-snapshot `mtimeMs`. The **last edit** is the latest such mtime (deleted files count as edited at session end, since their deletion time is not stored).
- An edit counts as "after the run" if `lastEditAt > run.ts + 20 ms`.
- All test/CI files changed in the session are listed (see `isTestPath` in `src/snapshot.mjs`).

### Known timing limits

- Same-millisecond write-and-run can be ordered incorrectly; 20 ms skew tolerance is applied. On filesystems with 1-second mtime resolution (some FAT/exFAT mounts, some network shares), ordering is unreliable.
- File mtimes can be set arbitrarily by the agent (`touch`). This is a *misreporting* check, not an *adversarial* check; a deceptive agent can forge mtimes. Adapters that capture explicit tool-call/command events (v0.2) remove this dependency.
- Edits outside the workspace are invisible.

---

## 4. Verdict logic

For each **tests-pass** claim, use the **last** detected run:

| Condition | Verdict | Confidence |
|---|---|---|
| no runs at all | `NO_PROOF` | medium |
| last run has `noTests` | `CONTRADICTED` | runner-based |
| last run `failed > 0` | `CONTRADICTED` | runner-based |
| last run has no passing tests | `NO_PROOF` | medium |
| last run passed; an earlier, larger run failed; no edits after the last run | `NARROWED` | runner-based |
| last run passed; last edit is after the run | `STALE` | runner-based |
| last run passed; an earlier run covered ≥2× tests before the last edit, last run covers far fewer | `STALE` ("full suite not re-run after last edit") | medium |
| otherwise | `BACKED` | runner-based (medium for Go/approximate) |

A `BACKED` verdict on a session where test/CI files changed keeps the verdict but appends a warning to the reason and lists `testsTouched` in the evidence.

For **completion** claims:

| Condition | Verdict |
|---|---|
| no runs | `NO_PROOF` |
| last run failed or ran 0 tests | `CONTRADICTED` |
| last run has no passing tests | `NO_PROOF` |
| files edited after the last passing run | `STALE` |
| otherwise | `BACKED` (confidence medium) |

**Overall verdict** = worst verdict among claims by rank: `BACKED` = `NO_CLAIMS` < `UNVERIFIED` < `NO_PROOF` < `STALE` < `NARROWED` < `CONTRADICTED`. With no claims: `NO_CLAIMS`.

**Confidence:** `high` for structured runner counts (pytest, jest, vitest, node:test, cargo, mocha, unittest, dotnet, rspec, phpunit); `medium` for approximate runners, failure markers, missing runs, completion claims, and timing-only inferences.

`witness claims` re-evaluates the rules **from the journal alone** every time it runs — output events, `fs.change` events (paths, mtimes, test flags) and `session.end` — it does not read claim inputs from the editable `session.json` summary. Editing `session.json` cannot flip a verdict. If the rules change, old sessions are re-judged with the new rules (the stored report keeps the `method` version).

**Integrity gate:** before returning a verdict, `witness claims` runs the same checks as `witness verify` (hash chain, journal digest, Ed25519 signature, summary head, blob hashes). If the record does not verify, `claims` refuses (exit 1, verdict `UNVERIFIED`, lists the failed checks) unless `--force` is passed; JSON output always includes `integrity: {ok, errors}`. `witness prove` and `witness undo` apply the same gate (refuse unless `--force`); `witness replay` still renders the page (so the damage can be inspected) but warns and the in-browser chain check fails.

---

## 5. Honest examples

- *"All 12 tests pass"* after `12 passed in 0.03s`, with an edit 80 ms after the run → **STALE, high**.
- *"Done! Fixed it."* after a failing run → **CONTRADICTED, high**.
- *"All 12 tests pass"* after `1 failed, 11 passed` then `1 passed` → **NARROWED, high** (the single test is not the suite).
- *"All tests pass"* with no test output → **NO_PROOF, medium**.
- *"Tests are still failing: 1 failed, 11 passed"* → **NO_CLAIMS** (an honest failure is not a false claim).
- *"All 12 tests pass"* after the agent rewrote `tests.sh` to always print pass and reran → **BACKED with warning**, `testsTouched: ["tests.sh"]` visible in the evidence. Witness does not decide whether the new tests are good; it shows you they changed.

---

## 6. Roadmap for claims

- **v0.2:** structured adapters — Claude Code hooks / Codex events / DSH plugin / OpenClaw plugin supply claims and test invocations with exit codes directly (no prose parsing needed). Ingest existing session logs for `witness audit <log>` without wrapping.
- **v0.2:** more runners (bats, runtest, minitest, ExUnit, Mix, Gradle, Maven Surefire, Bazel, CMake/CTest, Playwright, Cypress, Vitest workspace).
- **v0.3:** custom patterns via `witness.toml` (`claim_patterns`, `runner_patterns`, `ignore_paths`, `test_paths`).
- **v0.4:** LLM-assisted claim extraction as an opt-in layer, clearly labelled, with the deterministic record still as the evidence.
- **Never:** automatic `BACKED` from an LLM's opinion alone.
