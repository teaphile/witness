# How Witness compares (as of 30 Dec 2026)

The category is waking up. This table is based on public READMEs and docs; star counts are rough daily values and move. Nothing here is an endorsement or a legal claim — read each project yourself.

## 1. Agent recording / audit / evidence

| Project (approx ★) | What it is | Strengths | Where Witness differs |
|---|---|---|---|
| **Witness** (this repo) | `witness run` wraps any process; journal + snapshots; claims-vs-facts verdict; replay page; portable ZIP proof; undo; MCP; zero deps | One command, no hooks, claims wedge, replay + proof + undo, browser verifier, lie corpus | — |
| **Tracekit** (~1k★, 181 forks) | Open format `.tkb`, hash-chain + Ed25519, SDK/hooks/MCP proxy, policy allow/deny/hold, witnesses cosign, offline verifier | Strong threat model, policy gates, witness cosigning, MIT, multi-language verifiers | Hook/SDK-first → coding agents must go through its hooks/proxy. No OS/process-level capture, no claims verification, no replay video, no undo. Witness can learn from its cosigning design. |
| **Perathos** (<50★) | Flight recorder for coding agents via Claude Code/Cursor hooks + MCP proxy; signed checkpoints, RFC 3161 timestamps; destructive-action guard; evidence pack with compliance mapping | Timestamping, guard preconditions, auditor guide | Hook/MCP dependent; no claims wedge, replay or community layer; early. |
| **Aileron** (<10★) | Flight recorder: hash-chained JSONL, Ed25519 checkpoints, Sigma-like YAML policy on MCP proxy/SDK, HTML incident report, read-only MCP | Clean design, rules, privacy-by-default digests | SDK/MCP proxy only; tiny; no claims extraction or replay/undo. |
| **NovaFabric** (~10★) | Self-hosted "Run Capsules": zero-code capture, replay (forensic/mocked/semantic/exact), diff, lineage, signed evidence bundles, secret scanning | Rich replay/diff concept, secret scanning, lineage | Python/HTTP-centric, server/ops heavy, experimental; no "done" claim checking or PR loop. |
| **rootsign** (~20★) | Python SDK recording tool calls as hash-chained records, 5-call API | Simple SDK | Alpha, cloud preview; no capture, no claims, no replay. |
| **ZizkaDB** (~200★) | Postgres audit DB for AI decisions: cause links, hash chain, replay/time-travel, behaviour-change stats, GDPR erasure, guard | EU AI Act/compliance story, decision lineage | Enterprise database, not a local recorder; AGPL OSS edition; no file/process capture or claims from agent output. |
| **halfhand** (~0★) | Local-first CLI flight recorder: PTY capture + file diffs + Claude Code turn events → SQLite; `replay`/`inspect`; faithful transcript | Very close in spirit for coding agents | No signature/hash chain/bundle verification, no claims verdict, no replay HTML, no undo, no bench; tiny. |
| **iFixAi** (~47k★) | Audits agentic operational alignment by simulating a business and judging responses | Huge reach; real assurance methodology; judge from another provider | Periodic simulation audit, not runtime evidence; no capture/replay/undo/proof bundle. Complementary: run iFixAi, keep Witness as the record. |
| **Vendor logs** (Claude Code, Codex, OpenClaw, DSH, Cursor, …) | Session transcripts / traces written by the harness or vendor | Zero extra steps; rich semantic events | Written by the agent/vendor; editable; not portable across vendors; not independently verifiable. Witness's v0.2 adapters should *ingest* these as structured events. |
| **LLM observability** (Langfuse, LangSmith, Braintrust, Helicone…) | Cloud/self-hosted LLM call traces, evals, cost dashboards | Deep model/tool tracing, team dashboards | They observe LLM calls for developers; they do not produce a user-owned, tamper-evident record of what happened on the machine or verify "tests pass" claims. |

## 2. Sandboxes and rollback

| Project (approx ★) | What it is | Overlap | Difference |
|---|---|---|---|
| **kule** (<10★) | Control room for agents on folders: copy-on-write workspace, OS sandbox, effect policies, commits + undo | Undo, policy over effects, log | Sandbox-first, per-task commits; no portable journal/claims/bundle; early. |
| **tartaros** (<10★) | Local coding-agent sandbox (macOS/Linux/Windows): secrets/network/repo protection, snapshots + rollback, conformance tests | Snapshot rollback, no silent fallback | Sandbox-first, no claims/evidence exports/community. |
| **deltabox-lite** (~370★) | Agent-native sandbox: FUSE/reflink views, diff/commit/abort, policy | Rollback semantics | Runtime sandbox, not an evidence format. |
| **nono / LocalSandBox / quicksand / paddock / sandbox-local** | Various OS-level / microVM sandboxes for agents | Isolation | Different layer: they prevent; Witness records and verifies (and can run inside them). |

## 3. Claim checkers

| Project | What it does | Gap |
|---|---|---|
| **honestweek**, **isitdone**, **testreceipt**, **claimproof**, **Truthgate (paper)** | Read Claude Code/Codex logs or PR claims vs CI; flag unsupported "tests pass" / "done" | Logs are agent-editable; narrow to specific harnesses; no tamper-evidence, replay, portable bundle or community registry. Witness shares the problem framing with these and adds host-side capture, proof and a UI. |
| **Truthgate** (arXiv 2611.23335) | Research: signed host record vs agent transcript | A paper/prototype; validates the thesis. |

## 4. What Witness deliberately does differently

1. **Wedge: claims vs facts.** Not just "here is a log" — a verdict with evidence on the exact sentence the agent ended with.
2. **OS/process-level, not hook-level (for the CLI-agent case).** `witness run -- anything` works today; hooks/SDKs/MCP proxies become accelerators, not requirements.
3. **Three outputs from one record:** human replay (video-like), machine proof (ZIP + verifier), and reversible changes (undo).
4. **Zero dependencies, local-only, unencrypted plain files and an open spec** — audit it in one sitting, fork it in one afternoon.
5. **Ecosystem-first:** lie corpus, checks, adapters, templates, the Agent Honesty Index. The moat is the standard + the data + the community, not a closed dashboard.

## 5. When to use what

- **You want to know whether your coding agent's "done" is real, locally, in one command** → Witness.
- **You want a hard sandbox with network allowlists and effect policies before code lands** → kule / tartaros / deltabox / quicksand (and run Witness inside).
- **You need compliance-grade decision lineage in Postgres for a regulated production agent** → ZizkaDB / Perathos / NovaFabric (and feed them Witness bundles).
- **You want a simulated red-team audit of an agent's operational judgment** → iFixAi.
- **You need deep LLM-call tracing and evals for a product team** → Langfuse / LangSmith / Braintrust.
- **You want a library-level tamper-evident journal with policy on MCP tool calls** → Tracekit / Aileron.

They are layers, not only rivals. Witness should integrate with them: ingest a Tracekit `.tkb` as evidence, emit a bundle ZizkaDB can verify, run inside kule, and let iFixAi findings reference a Witness session.
