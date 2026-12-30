# AGENTS.md — guide for coding agents (and their humans)

This file is for AI agents working **on** this repo and agents **using** Witness.
Humans: see [README.md](README.md).

## 1. What this repo is

Witness is a zero-dependency Node.js (≥20, ESM) CLI that records an agent
session, verifies the agent's final claims against the record, replays the
session as a single offline HTML file, and exports a signed proof bundle.

```
bin/witness.mjs       CLI entrypoint
src/*.mjs             implementation (no dependencies, only node: builtins)
test/*.test.mjs       44 node:test tests
benchmarks/           lie-corpus scenarios + runner + RESULTS.md
docs/                 WHY, VALIDATION, CLAIMS, SPEC, THREAT-MODEL, ARCHITECTURE, COMPARISON,
                      ROADMAP, HONESTY-INDEX, LAUNCH
skills/witness/       drop-in agent skill (SKILL.md)
examples/lying-agent/ a scripted lying agent to try by hand
```

## 2. Commands you can run

```bash
npm test          # node --test (auto-discovers test/*.test.mjs) ; must stay green
npm run bench     # 15 lie-corpus scenarios ; must stay 15/15 (writes RESULTS.md with --write)
npm run lint      # syntax check every .mjs
npm run demo      # built-in lying-agent scenario, exits 0, prints a STALE verdict
node bin/witness.mjs --help
```

When running these **inside another Witness session**, `WITNESS_HOME` may be set
by the parent; the e2e tests already strip it for child processes.

## 3. Rules for editing

- **Zero dependencies.** Do not add npm packages. Use `node:` built-ins only.
- **Protocol files are contracts.** `src/journal.mjs`, `src/zip.mjs`,
  `src/verify.mjs`, `docs/SPEC.md` and the test vectors in `docs/SPEC.md` must
  stay in sync. Changing canonicalization or hash inputs requires a format
  version bump and updated test vectors.
- **`journal.jsonl` is the source of truth.** `session.json` is derived (except
  the `verify` signature block). `witness claims` must keep re-evaluating from
  the journal.
- **Claims rules are conservative.** A new rule needs:
  1. a unit test in `test/claims.test.mjs`,
  2. a lie-corpus scenario in `benchmarks/lie-corpus/<name>/` (with `expected.json`),
  3. a `docs/CLAIMS.md` update if verdicts/confidence change.
  Never make a rule that can turn an honest, unverified session into `BACKED`.
- **Never re-execute recorded commands** in replay or verification paths.
- **Escape everything** in `src/replay.mjs` (`esc()`); embedded JSON must keep
  `<` escaped as `\u003c`.
- **No telemetry, no network calls** in the CLI or MCP server.
- **Exit codes matter:** `run` returns the child's exit code; `verify` returns
  1 when not ok; `claims --strict` returns 2 unless `BACKED`/`NO_CLAIMS`.
- Keep `README.md` and `README.hi.md` commands accurate when the CLI changes.

## 4. If you are an agent USING Witness on a user's project

1. Record the work instead of (or before) claiming it:
   ```bash
   witness run --quiet -- <the agent command>      # or rely on the harness adapter (v0.2)
   ```
2. Before you tell the user "done", check yourself:
   ```bash
   witness claims latest --json
   ```
   - `BACKED` → you may say the check ran after the last edit.
   - `STALE` → re-run the tests after your last edit, then claim again.
   - `NARROWED` / `CONTRADICTED` / `NO_PROOF` → do not claim it passed; say what is missing.
   - `testsTouched` non-empty → tell the user which test/CI files you changed and why.
3. Attach proof when it helps:
   ```bash
   witness prove latest -o proof.witness
   ```
4. Never edit `.witness/` to change a verdict. The record is not yours to rewrite.

## 5. Current gaps (good places to contribute)

- Adapters/log ingestion: Claude Code, Codex, DSH, OpenClaw, Cursor (v0.2).
- More test-runner parsers + lie-corpus scenarios (bats, ExUnit, Gradle, Playwright, Cypress, Bazel, Mix).
- Browser/CDP capture.
- Secret redaction before export.
- Windows capture support.
- Independent verifiers (Python/Go/Rust) passing the SPEC test vectors.
- Translations of README (10+ languages) and claim patterns for non-English messages.

## 6. Definition of done for a change

- `npm run lint && npm test && npm run bench` pass.
- New behaviour has a test (and a corpus scenario if it affects verdicts).
- Docs updated (`docs/CLAIMS.md` / `docs/SPEC.md` / `README*` as relevant).
- No new dependency; no network call; no secret printed in logs/errors.
- `CHANGELOG.md` has a line under `Unreleased`.
