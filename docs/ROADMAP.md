# Roadmap

Semantics: **done** = in this repo and tested; **next** = the immediate build queue; **later** = bigger bets. Dates are targets, not promises. Priorities come from [WHY.md](WHY.md) and [VALIDATION.md](VALIDATION.md).

---

## v0.1 — the wedge (done, this repo)

- [x] `witness run -- <cmd>`: output capture (pipes; PTY via `script(1)` on TTY), exit code, before/after snapshots, content-addressed blobs, LCS diffs
- [x] Hash-chained journal + Ed25519 checkpoint + SHA-256 journal digest
- [x] Claims vs facts: 12 runner families, claim extraction, `BACKED / STALE / NARROWED / CONTRADICTED / NO_PROOF / NO_CLAIMS`, confidence + evidence; test/CI-touched flag
- [x] `witness replay`: single-file offline page, terminal playback, diffs, claims, in-browser chain verifier
- [x] `witness prove` / `witness verify`: portable ZIP bundles, 9 verification checks, tamper naming
- [x] `witness undo`: file restore with safety backup, dry-run, path-escape and hash guards
- [x] `witness mcp`: read-only MCP stdio server
- [x] GitHub Action (`action.yml`): run + summary + strict mode + bundle verification
- [x] Lie-corpus benchmark (10 scenarios) + 43 tests + CI matrix (Node 20/22/24) + dogfooding
- [x] Docs: README (+ Hindi), WHY, VALIDATION, CLAIMS, SPEC, THREAT-MODEL, ARCHITECTURE, COMPARISON, ROADMAP, AGENTS, SKILL

---

## v0.2 — make adoption frictionless (next, weeks 2–6)

**Goal:** a developer should not have to change their workflow to get a verdict.

- [ ] **Adapters / log ingestion** (the big one)
  - Claude Code: read `~/.claude/projects/*/*.jsonl` session files (or hook events) → structured `tool.call`, `command.run` with exit codes, final message. `witness audit <session.jsonl>` and `witness run --attach`.
  - Codex: session/rollout logs + notify hook.
  - DeepSeek Harness: a `dsh-plugin` that emits Witness events.
  - OpenClaw: plugin/hook + gateway session export.
  - Generic: `WITNESS_EVENT` JSON-lines on fd 3 or a local socket for custom agents (`tool.call`, `command.run`, `claim`).
- [ ] **Structured claims**: when adapters provide the final message and run events explicitly, confidence becomes `high` without prose guessing; add `method: structured-v1`.
- [ ] **Browser capture** (CDP): navigation, clicks, DOM snapshot, screenshot at action boundaries, network HAR; new `browser.*` events + replay panels. Reuse the `agent-browser`/CDP approach.
- [ ] **Secret redaction**: detect keys/tokens in output and blobs (`witness prove --redact`), redaction proofs in the bundle; default patterns + `.witnessignore`.
- [ ] **Config file** `witness.toml`: `ignore_paths`, `test_paths`, `runner_patterns`, `claim_patterns`, `policy` (budgets, protected paths, network allowlist), `redact`.
- [ ] **`witness checks`**: named checks over the record with pass/fail + evidence (`tests-really-ran`, `stale-pass`, `tests-touched`, `no-secret-leak`, `scope`, `egress-allowlist`, `cost-budget`); `witness checks init` scaffolds a community check package.
- [ ] **Windows**: pipe capture + snapshot/diff + replay; no PTY dependency for the core (ConPTY later).
- [ ] **Deterministic install**: publish `witness-agent` on npm (and a GitHub release tarball), so `npx witness-agent` works without `github:`.
- [ ] **Launch kit**: 60-second "Agent lied. Tape caught it." video, Show HN, X thread, Reddit (ClaudeAI, codex, LocalLLaMA, OpenClaw), Product Hunt, DSH/OpenClaw/ArtCraft/Orca Discords, docs site, Discord.

**Exit criteria:** ≥500 external recorded sessions, ≥50 PRs with a "Proven by Witness" comment, ≥10 external checks/adapters/PRs, field-trial round 1 with precision targets met.

---

## v0.3 — media engine + ecosystem (Month 2–3)

- [ ] **Agent Honesty Index #1**: 100–300 consented sessions / public agent PRs across Claude Code, Codex, OpenClaw, DSH, Cursor; raw bundles + labelling sheet + leaderboard; monthly cadence.
- [ ] **`witness bench`**: public task suite + submit flow; "did the agent really solve it" runs; leaderboard of claimed vs actual.
- [ ] **Replay upgrades**: export MP4/GIF clip of a session (for X/YouTube); timeline markers for runs/edits; side-by-side two-session diff (`witness compare <a> <b>`); "Replay of the Week" gallery.
- [ ] **PR proof badge**: GitHub App or Action that comments a verdict table on agent PRs; README badge `Proven by Witness`.
- [ ] **Checks registry**: `witness.dev/checks` (or GitHub topic `witness-check`), featured checks, "Hall of Checks".
- [ ] **25+ checks, 8+ adapters**; `witness init --template` starter repos (web-app, data-pipeline, trading-bot, research-agent, openclaw-home).
- [ ] **i18n**: README in 10+ languages; claim patterns for non-English final messages (start: hi, zh, es, ja, de, fr, pt, ru, ko, id).
- [ ] **More undo**: git-aware restore (branches, staged changes), SQLite snapshot/restore for common local DBs.

**Exit criteria:** 8–15k stars, 5k monthly sessions, Honesty Index cited 5+ times, 3 integrations (harness/orchestrator), ≥25 community checks.

---

## v0.4 — trust that survives adversarial agents (Month 4–6)

- [ ] **Policy gates + approvals**: evaluate *effects* (paths, hosts, git push, publish, delete, spend) before execution via `witness gate --policy witness.toml -- <cmd>` or shims/proxy; hold irreversible actions for a human; approval token bound to exact arguments; attempts logged.
- [ ] **External cosigner**: `witness cosign` posts the journal head + digest to a second party (CI job, phone, tiny server, another machine) at session end; verifiers check the cosigned head, catching truncation and rewrite-with-key.
- [ ] **Key separation**: `WITNESS_KEY_FILE` / OS keychain / hardware key; optional per-session keys; guidance for running the recorder under a different user from the agent.
- [ ] **Linux kernel capture (eBPF)**: execve/openat/connect events outside the workspace; `--capture ebpf` mode; PID tree attribution.
- [ ] **macOS**: Endpoint Security / FSEvents capture (needs entitlement; document the Apple approval path) + notarized binary.
- [ ] **Windows**: ETW + minifilter capture (later in the window).
- [ ] **Compliance packs**: mapping of bundle evidence to EU AI Act Art. 12, SOC 2, ISO 42001, NIST AI RMF, DORA; signed retention exports.
- [ ] **Team server alpha** (paid, optional, self-hostable): encrypted bundle sync, retention, search, SSO/RBAC, shared policies/checks; **local-first remains the default; zero telemetry**.
- [ ] **Secret scanning + PII redaction** before export; encryption at rest (age/X25519 or SQLCipher-equivalent via Node crypto).

**Exit criteria:** 25k+ stars, 3 paid pilots, eBPF capture passing a bypass conformance suite, cosigner independently implemented from the spec.

---

## v0.5 → v1.0 — standard + network (Month 6–18)

- [ ] **Bundle spec v1.0** (frozen), JSON Schema, 4 independent verifiers (JS/TS, Python, Go, Rust) passing shared test vectors, conformance CLI.
- [ ] **Witness Network**: public cosigning/certificate-transparency-style log for agent evidence; inclusion proofs; optional public registry of pinned signers/orgs.
- [ ] **Counterfactual replay** (research → product): in a sandbox, re-run with recorded model/tool responses, and ask "what if step 14 had been blocked?" — clearly labelled as simulation, never the default.
- [ ] **Insurance / audit partnerships**: verified incident-rate data from the Honesty Index; bundle format accepted by at least one insurer/auditor workflow.
- [ ] **Mobile/desktop agents**: ADB/accessibility capture for on-phone agents; desktop GUI action capture; screen snapshots at action boundaries (opt-in).
- [ ] **Foundation / governance** if the format is adopted by multiple vendors (open RFC process, no single-vendor control of v1).
- [ ] **Marketplace**: checks, policy packs, adapters, templates; paid verified checks for compliance.

**Exit criteria:** spec adopted by 3+ harnesses/platforms, 50k+ stars, 1k teams using, recurring revenue from team/compliance tier, at least one independent verifier implementation used in production.

---

## Beyond capabilities (moonshots, deliberately later)

1. **Evidence that cannot be rewritten by the machine's owner.** Cosigned heads + Transparency-log inclusion + hardware-backed keys → "prove what the agent did" becomes as strong as certificate transparency.
2. **An industry benchmark that labs submit to.** The Agent Honesty Index evolves like SWE-bench/Terminal-Bench but measures *reporting fidelity*, with raw bundles anyone can re-verify. Papers cite it; labs compete on it.
3. **Loss-experience data for agent insurance.** Verified incident rates by agent/stack → underwriting signal for insurers; Witness becomes the neutral measurement layer.
4. **Proof-carrying PRs as a norm.** "No proof, no merge" for agent-authored changes; the badge is as ordinary as CI checks.
5. **A portable "agent did this" standard across desktop, mobile, cloud and CI.** The PDF of agent actions: boring, verifiable, everywhere, not owned by any model vendor.

---

## What is explicitly **not** on the roadmap

- Re-executing recorded commands by default (replay is forensic; counterfactual replay is sandboxed and opt-in).
- Storing recordings in our cloud by default, or any telemetry.
- Prescribing an agent workflow or competing with harnesses/harnesses-as-a-service.
- A proprietary format or a closed dashboard as the only path.
- Bought stars or engagement farming.

---

## Growth loops (how the roadmap compounds)

| Loop | Mechanism | Where it shows up |
|---|---|---|
| Content | Monthly **Agent Honesty Index** + weekly consented **Replay of the Week** | HN, X, YouTube, Reddit; citations |
| Badge | GitHub Action comments "Proven by Witness: …" on agent PRs | Every consumer repo advertises the tool |
| Skill | `npx skills add teaphile/witness` → agents self-check before "done" | skills.sh, agent configs |
| Fork | Checks, adapters, templates, policies, verifiers | Forks/PRs → ecosystem, registry |
| Integration | OpenClaw, DSH, Orca, t3code, paperclip, ARTEX, ArtCraft, Buddy | Their users adopt in one step |
| Data | Honesty corpus + field-trial labels | Research, press, compliance, moat |
