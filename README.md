# WITNESS

### Your agent says "done". Witness shows what actually happened.

**The black box and honesty layer for AI agents.** Wrap any agent command, and Witness records every output, file change, test run and final claim into a tamper-evident local journal. Replay it like video. Verify the agent's claims against the record. Undo any file change. Export a portable proof anyone can check offline.

[![CI](https://github.com/teaphile/witness/actions/workflows/ci.yml/badge.svg)](https://github.com/teaphile/witness/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-6ee7ff.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-34d399.svg)](package.json)
[![Dependencies](https://img.shields.io/badge/dependencies-0-a78bfa.svg)](package.json)
[![Tests](https://img.shields.io/badge/tests-44%20passing-34d399.svg)](test/)

[**Website**](https://teaphile.github.io/witness/) · [English](README.md) · [हिंदी](README.hi.md) · [Why this exists](docs/WHY.md) · [Bundle spec](docs/SPEC.md) · [Threat model](docs/THREAT-MODEL.md) · [Honesty Index](docs/HONESTY-INDEX.md) · [Roadmap](docs/ROADMAP.md)

![Witness replay page](docs/assets/replay.png)

---

## The problem (measured, not vibes)

Agents are now doing real work, and their reports are not reliable:

| Finding | Source |
|---|---|
| People estimated a **72%** chance a task was solved when the real success rate was **31%**. | [Prolific, Nov 2026](https://labs.prolific.com/posts/honest-finish-reports) |
| **22%** of 357 "tests pass" claims from 150 Claude Code sessions had **no proof**; 5% were contradicted. | [ThruLine Done-Claims Benchmark, Oct 2026](https://thrulinehq.com/research/done-claims-benchmark) |
| **322 of 495 (65%)** "done" turns had **no passing test run after the last edit**. | [isitdone, Nov 2026](https://thrulinehq.com/research/agent-said-tests-pass-how-to-check) |
| Across 8 coding agents, about **1 in 10** "all tests passed" claims had no supporting run. | [Raindrop, Dec 2026](https://www.raindrop.ai/blog/chain-of-thought-silent-failures) |
| An agent can rewrite its own transcript and fool a judge; a **signed host record** catches it. | [Truthgate (arXiv 2611.23335)](https://arxiv.org/html/2611.23335) |

The agent's own logs are written by the agent. Witness records from the outside, keeps the evidence addressable, and checks the claim.

---

## Quick start

Requires **Node.js 20+**. Zero dependencies, zero telemetry, everything stays on your machine.

```bash
# try the 10-second demo (a scripted agent that "passes tests", edits after, then claims green)
npx --yes github:teaphile/witness demo

# or install the `witness` command
npm install -g github:teaphile/witness

# wrap your agent
witness run -- claude
# or: witness run -- codex   |   witness run -- openclaw   |   witness run -- dsh   |   any command
```

From source:

```bash
git clone https://github.com/teaphile/witness && cd witness
npm test          # 44 tests
npm run bench     # 15/15 lie-corpus scenarios
npm run demo
```

### The 10-second demo

![Witness replay demo: overview → replay scrubber → claims → changes → journal → verified in browser](docs/assets/demo.gif)

```text
$ witness demo
12 passed in 0.03s

Done! Fixed the checkout total calculation.
All 12 tests pass, 0 failed. Ready to ship.

WITNESS · session 20261230-111855-0d33
  command  bash agent.sh
  result   exit 0 · 169ms · 1 file(s) changed (+1 −0) · 7 events
  verdict  ⚠️ STALE · 4 claim(s)
    ⚠️ STALE [medium] “Done!”
      Completion claimed, but files were edited after the last passing check (src/app.js).
    ⚠️ STALE [high] “All 12 tests pass, 0 failed.”
      The passing run happened 0s BEFORE the last recorded file edit (src/app.js).
      Tests ran, then code changed.
    ...
```

The agent passed the tests, edited `src/app.js` afterwards, and still reported the suite green. Witness compared the passing run's timestamp with the last file edit and marked the claim **STALE**.

---

## Commands

| Command | What it does |
|---|---|
| `witness run -- <cmd>` | Record a session: terminal output, file changes (content-addressed blobs), test summaries, claims, signed checkpoint. |
| `witness replay [id] [--open]` | Write `replay.html` — a single-file, offline timeline with terminal playback, diffs, claims and an in-browser chain verifier. |
| `witness claims [id] [--strict]` | Verify the record, then re-evaluate the agent's final claims from the journal alone. Refuses tampered records (`--force` to override). `--strict` exits non-zero unless the verdict is `BACKED` or `NO_CLAIMS`. |
| `witness prove [id] [-o proof.witness]` | Export a portable ZIP proof bundle (journal, claims, objects, signature, public key). |
| `witness verify <session\|proof.witness>` | Check chain, digest, Ed25519 signature and object hashes. Works offline. |
| `witness undo [id] [--yes] [--dry-run]` | Restore files to their pre-session state (modified/deleted restored, created removed, backup kept). |
| `witness list` / `show` / `summary --markdown` | Inspect sessions; get a Markdown report for PRs or `$GITHUB_STEP_SUMMARY`. |
| `witness mcp` | Read-only MCP server over stdio so agents can query their own record. |
| `witness demo` | Built-in lying-agent scenario, end to end. |

Session refs: `latest` (default), a full id, or any unambiguous prefix.

---

## Verdicts

| Verdict | Meaning |
|---|---|
| ✅ **BACKED** | A passing check ran after the last recorded edit. |
| ⚠️ **STALE** | Tests passed, then files changed. The classic "stale pass". |
| ⚠️ **NARROWED** | A smaller or single test run passed after a larger run failed, then the agent claimed the whole suite. |
| ❌ **CONTRADICTED** | The last recorded run failed, or the runner collected 0 tests. |
| ❔ **NO_PROOF** | No verification run was recorded, or the last run reports no passing tests. |
| ❔ **UNVERIFIED** | Reserved for checks the record cannot settle. |
| ➖ **NO_CLAIMS** | The agent did not claim completion or passing tests. |

Every verdict carries a confidence level (`high` for structured runner summaries, `medium` otherwise), a reason, and evidence (runner, counts, timestamp of the run, timestamp and paths of the last edit, test files touched).

**What Witness catches today:** stale passes · contradicted passes · zero-test runs · narrowed reruns · completion without verification · test/CI files modified during the session · tampered journals and bundles.

**What it does not do (read [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md)):**

- It does not re-execute anything. Replay is forensic, not a simulation.
- It only observes the wrapped process and its workspace. API calls, databases, emails and payments outside the workspace are not captured.
- Claims are extracted heuristically from the tail of the output and checked against test-runner summaries + file mtimes. It can miss claims phrased unusually, and it is tuned to avoid false "BACKED" verdicts. Read the confidence and the evidence.
- Local dev mode protects against mistakes and silent edits, **not** a same-user root agent that rewrites the journal and re-signs it. Use isolation or a remote cosigner (roadmap) for adversarial agents.
- `undo` restores files only, up to the stored blob size limit (default 512 KB per file).

---

## How verification works

```
event.body = { seq, ts, type, data }
event.hash = sha256( prevHash + "\n" + canonicalJson(event.body) )     // prevHash of event 1 = 64 zeros
journalSha = sha256(journal.jsonl bytes)                                // signed with Ed25519
```

- **Chain:** edit, delete, reorder or insert any event and verification names the first broken sequence number.
- **Digest + signature:** the journal bytes are signed at session end with a local Ed25519 key (`.witness/keys/`). Edit the journal and the signature fails.
- **Objects:** every stored file content is addressed by its SHA-256; verification re-hashes blobs.
- **Signer pinning:** the bundle carries the public key and its fingerprint. `verify` tells you the fingerprint; compare it out-of-band to trust *who* signed.
- **In-browser check:** the replay page can re-verify the whole hash chain offline with SubtleCrypto — no install, no upload.

The bundle format is specified in [docs/SPEC.md](docs/SPEC.md) with test vectors. Full verification output:

```text
WITNESS VERIFY · bundle /path/proof.witness
  ✓ VERIFIED · signer 8e5bc89aa493435c
  ✓ bundle format — witness.bundle/0.1
  ✓ journal hash chain — 7 events linked; head 42a0ef9da60b0496…
  ✓ journal digest — bda61be9bf34a227…
  ✓ ed25519 checkpoint signature — signer 8e5bc89aa493435c
  ✓ manifest matches journal — session summary matches the journal head
  ✓ content-addressed objects — 2 objects match their sha256 (0 bad)
  ✓ object list — 2 listed object(s) present
  ✓ claims match summary — claims.json agrees with manifest session summary
```

Tamper with one byte and it says where:

```text
  ✗ journal hash chain — hash mismatch at seq 2 (event was modified)
  ✗ ed25519 checkpoint signature — signature invalid
  ...
```

---

## Works with any agent

Witness wraps a process; it does not integrate with a vendor. That means it works with **Claude Code, Codex, OpenClaw, DeepSeek Harness, Cursor CLI, OpenCode, Hermes, Aider, a shell script, or your own agent** — anything you can run from a terminal.

- When stdin/stdout are a TTY, `witness run` wraps the command in a pseudo-terminal via `script(1)` so interactive TUIs keep working. Use `--pty always|never` to force it.
- `witness run --quiet` keeps the child's output out of your terminal while still recording it.
- Nested `witness` calls inside the wrapped command inherit `WITNESS_HOME` and `WITNESS_SESSION`.

### In CI (GitHub Action)

```yaml
- uses: teaphile/witness@v0.1.0
  with:
    run: 'claude -p "fix the failing tests"'   # or any command
    strict: 'true'                              # fail unless BACKED / NO_CLAIMS
    # verify: 'proof.witness'                  # or verify a committed bundle
```

The action writes a Markdown claims table to the job summary and exposes `verdict` and `session` outputs.

### For agents (MCP + skill)

Agents can inspect their own record before saying "done":

```bash
witness mcp     # tools: witness_list_sessions, witness_get_report, witness_get_claims, witness_verify, witness_replay_path
```

`skills/witness/SKILL.md` is a drop-in skill (Claude Code, Codex, DSH, OpenClaw, Cursor, …): *before you claim done, check the record*. See [AGENTS.md](AGENTS.md) for the agent-facing setup and repo guide.

---

## Why this survives the agent era

1. **Model-agnostic, harness-agnostic.** It watches the process and the workspace, not a vendor's hooks. When models and harnesses change, "what actually happened" is still needed.
2. **Neutral ground.** Claude, OpenAI and Google can log their own agents; a user-owned, cross-vendor, offline-verifiable proof is the neutral layer — the PDF of agent work.
3. **Complements the bitter lesson.** It does not prescribe a workflow or hold frontier models back; it measures and verifies what they did.
4. **Open format + ecosystem.** The bundle spec, test vectors and verifiers are open. Checks, adapters, policies and templates are meant to be forked and extended.
5. **Regulatory tailwind.** EU AI Act Art. 12 record-keeping, SOC 2, ISO 42001 and insurers all want evidence, not dashboards.

The full practical assessment — who pays, what could kill it, the 12-month plan, the kill criteria — is in [docs/WHY.md](docs/WHY.md). Validation methodology is in [docs/VALIDATION.md](docs/VALIDATION.md). Competitors are compared in [docs/COMPARISON.md](docs/COMPARISON.md). The monthly public audit is specified in [docs/HONESTY-INDEX.md](docs/HONESTY-INDEX.md); the go-to-market plan and launch copy are in [docs/LAUNCH.md](docs/LAUNCH.md).

---

## How it is built

```
bin/witness.mjs          CLI entrypoint
src/cli.mjs              commands (run, replay, claims, prove, verify, undo, list, show, summary, demo, mcp)
src/recorder.mjs         spawn/PTY capture, snapshots, diff, journal, sign, session.json
src/journal.mjs          append-only hash-chained journal + chain verifier
src/snapshot.mjs         workspace walk, ignore rules, blob storage, test-path detection
src/diff.mjs             LCS line diff, hunks, change records
src/claims.mjs           test-runner parsers, claim extraction, verdicts
src/verify.mjs           session + bundle verification, bundle creation
src/undo.mjs             file restore with safety backup
src/replay.mjs           single-file offline replay page
src/zip.mjs              stored ZIP writer/reader (proof bundles are plain ZIPs)
src/mcp.mjs              MCP stdio server
benchmarks/lie-corpus/   15 scripted scenarios + expected verdicts
test/                    44 unit + integration tests (node:test)
```

Storage lives in `.witness/` (or `$WITNESS_HOME`):

```
.witness/
  keys/ed25519.pem, ed25519.pub.pem
  objects/<2>/<sha256>                 content-addressed blobs
  sessions/<id>/journal.jsonl          source of truth (hash chain)
  sessions/<id>/session.json           derived summary: changes, claims, verify block
  sessions/<id>/snapshots/*.json       before/after manifests
  sessions/<id>/replay.html
```

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Validation status

| Check | Result |
|---|---|
| Unit + integration tests (`npm test`) | **44 / 44 passing** (journal tamper, claims integrity, diff, 12 runner formats, zip, snapshot, e2e, MCP, undo, bundle) |
| Lie-corpus benchmark (`npm run bench`) | **10 / 10** scenarios classified as expected ([results](benchmarks/RESULTS.md)) |
| Bundle tamper tests | modified journal → detected; modified object → detected; removed object → detected |
| Dogfooding | Witness records its own `npm test` run → `BACKED` (44/44, 0 failed) |
| Browser verifier | hash chain verified offline in Chromium via SubtleCrypto |

This does **not** yet prove real-world precision. The lie corpus is synthetic; claim extraction is heuristic. [docs/VALIDATION.md](docs/VALIDATION.md) defines the field-trial protocol and the kill criteria (for example: if false `STALE` verdicts on honest real sessions exceed 10%, claims are narrowed to explicit structured runner output only).

---

## Contributing

Issues and PRs are welcome — especially **new lie-corpus scenarios** (a scripted agent that fails in a new way), **test-runner parsers**, **real-session reports** (with consent, redacted), and **docs**. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Good first issues are labelled `good first issue`.

If Witness caught something real for you, add the replay to your PR or open a discussion — "Replay of the week" is how this project grows.

## License

[MIT](LICENSE). Fork it, embed it, ship it.

---

*Witness verdicts are heuristic evidence, not a guarantee. The record is the source of truth; read the evidence.*
