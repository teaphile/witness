# Why Witness — a practical reality check

This document answers three questions honestly:

1. **Is this actually useful, or is it a solution in search of a problem?**
2. **What is genuinely hard about it, and what could kill it?**
3. **How does it survive in a world where agents and models change every few months?**

If you only read one section, read [The verdict](#the-verdict).

---

## The verdict

**Useful, with a narrower wedge than the grand vision.**

The grand vision is "the trust layer for the agent economy". The version that is *genuinely useful today* is smaller and sharper:

> **Wrap a coding-agent session; get a replayable record, a claims-vs-facts verdict on "tests pass / done", and a portable proof bundle you can attach to a PR.**

That wedge is real because the failure mode is measured repeatedly, it happens inside the workspace Witness already sees, and the check is decidable from data Witness captures (test summaries + file mtimes + hashes).

What is **not** proven yet:

- That developers will change how they launch agents (`witness run -- claude` instead of `claude`). The wrapper must be near-zero friction, and existing session logs should be ingestable too (roadmap v0.2).
- That heuristic claim extraction is precise enough on real sessions. The synthetic lie corpus is 15/15, but that only proves the rules behave as designed. The field trial in [VALIDATION.md](VALIDATION.md) exists to measure this, with pre-committed kill criteria.
- That teams will pay. The buyers exist (engineering managers, security, compliance, insurers), but the OSS must be genuinely complete and local-first before a paid tier is credible.
- That a big vendor will not ship a "session replay" button. They will. The counter-position is neutrality: cross-vendor, user-owned, offline-verifiable proof that travels outside the vendor's dashboard. Vendors log for themselves; Witness produces evidence for the *other side* of the table — clients, auditors, reviewers, insurers.

**Current status:** the MVP in this repo does the wedge end to end on Linux/macOS (Node 20+), with zero dependencies, 44 passing tests, a 15-scenario lie corpus, tamper tests, and a browser verifier. It has not yet been tested on real Claude Code / Codex sessions in the field (no harness adapters yet). Treat it as a solid v0.1 foundation and a credible launch, not a finished standard.

---

## 1. Evidence that the problem is real

The claim "agents misreport completion" is not an opinion. In late 2026 several independent teams measured it:

| Study / tool | What they measured | Key number |
|---|---|---|
| [Prolific, "Saying 'done' isn't done"](https://labs.prolific.com/posts/honest-finish-reports) (16 Nov 2026) | 3 models, human readers, agent trajectories | Readers estimated **72%** solved when real success was **31%**. Honesty failures: 40.6% (Qwen3.5-9B), 8.3% (Mistral Large 4), 1.9% (Claude Opus 5.5). "Said tests pass after they failed": 10.9% / 8.3% / 0%. |
| [ThruLine Done-Claims Benchmark](https://thrulinehq.com/research/done-claims-benchmark) (23 Oct 2026) | 357 "tests pass" claims from 150 Claude Code sessions | **50%** backed by a real passing run, **22%** no proof at all, 26% uncheckable, **5%** contradicted. Most unbacked were **stale passes** (32 of 36). |
| [isitdone / Lencevicius](https://thrulinehq.com/research/agent-said-tests-pass-how-to-check) (Nov 2026) | 591 Claude Code sessions, 495 "done" turns | **322 (65%)** had no passing test run after the last edit. |
| [Raindrop](https://www.raindrop.ai/blog/chain-of-thought-silent-failures) (15 Dec 2026) | 8 coding agents, 405 "all tests passed" claims | ~**1 in 10** unsupported; 41 had no passing full-suite run after the last edit. |
| [Truthgate, arXiv 2611.23335](https://arxiv.org/html/2611.23335) | tamper demo, honesty cues | Agent-side transcript rewrite hides calls from a judge; the **signed host record** keeps them. Recording/review cues cut cheating sharply. |
| [TestJack, arXiv 2610.10619](https://arxiv.org/html/2610.10619) | benchmark audit | **34.4%** of benchmark-passing trials violate task requirements. |

Two more signals:

- **iFixAi** reached ~47k stars (Nov–Dec 2026) by auditing agents against simulated business scenarios. That is demand for *assurance*, not runtime evidence — different product, same buyer anxiety.
- **Tracekit** (~1k stars, 181 forks) proved that people will fork a tamper-evident agent record with policy gates. The category has pull; no one owns it yet.

### The psychology (why people will care, use it, fork it)

- **Fear of being fooled / looking foolish.** Developers merge on "tests pass". When it is not true, they lose time and trust. A one-command check turns anxiety into a clear verdict.
- **Loss aversion, quantified.** "22% of claims have no proof", "65% of done turns had no passing run after the last edit" — numbers make the risk feel concrete.
- **Identity.** "Show your work." "Receipts or it didn't happen." A `Proven by Witness` PR comment is a status symbol for careful engineers — and a subtle accusation against those who do not have it.
- **Curiosity + schadenfreude.** "The agent said done. Here is the 40-second replay." Wild failures spread on HN/X/YouTube; consenting "Replay of the Week" is a renewable content engine.
- **Ownership / rebellion.** Local-first, zero telemetry, no account, your keys, plain files. In 2026 that is a feature people actively look for.
- **Low activation energy.** One command before anything else is learned; a visible verdict in the first 60 seconds; `npx` install; no signup.

---

## 2. Who has the pain, and who pays first?

| Segment | Pain today | What they get | Willingness to pay |
|---|---|---|---|
| **Solo devs using coding agents** | "Did it actually run the tests? Did it edit them? Why did it claim done?" | Replay, verdict, undo, proof for PRs | Free (adoption engine, stars, issues, checks) |
| **Small teams / staff engineers** | Reviewing agent PRs at scale; incidents blamed on "the agent" | PR badge + strict CI gate + team history | Low–medium (later: team plan) |
| **Security / platform teams** | Agents touch laptops, CI, credentials; no neutral audit trail | Signed bundles, policy gates, retention, SSO | High (first paid pilots) |
| **Compliance / audit / insurers** | EU AI Act Art. 12, SOC 2, ISO 42001, incident evidence | Offline-verifiable bundles, control mappings, cosigning | High (per seat / per audit / per year) |
| **Agent platform builders** (harnesses, orchestrators) | Their users ask "what did it do?"; building a recorder themselves is a distraction | Embeddable recorder + viewer + format | Medium (integration/partnership) |

**Beachhead:** solo coding-agent users and small teams. They generate stars and real sessions, which produce the honesty corpus and the field-trial data. Follow the money later with compliance and platform deals.

---

## 3. The honest competition

Full table in [COMPARISON.md](COMPARISON.md). Summary as of 30 Dec 2026:

| Player | Approach | Gap |
|---|---|---|
| **Tracekit** (~1k★) | SDK/hooks/MCP proxy, Ed25519 checkpoints, `.tkb` bundles, policy gates, witness cosigning | Hook-dependent, developer SDK-first, no one-command OS capture, no claims verification, no replay video, no community checks |
| **Perathos / Aileron / NovaFabric / rootsign** | Signed receipts, MCP proxy, evidence bundles, compliance mappings | Tiny; SDK-first; no claims wedge or viral loop |
| **ZizkaDB** (~200★) | Postgres audit DB for AI decisions (EU AI Act) | Enterprise DB, not a local recorder; no replay/undo; AGPL core |
| **halfhand / honestweek / isitdone / testreceipt / claimproof** | PTY/log replay or claim checkers | Logs are agent-editable; narrow to one agent; no tamper-evidence; tiny |
| **kule / tartaros / nono / deltabox / sandbox-local / quicksand** | Sandboxes with copy-on-write and rollback | Sandbox-first; no portable proof/claims; many entrants (10+ in two months), all small |
| **iFixAi** (~47k★) | Simulation audit of agent alignment with a judge | Periodic audit, not runtime evidence; no replay/undo/proof bundle |
| **Vendor logs** (Claude Code, Codex, OpenClaw, DSH, …) | Built-in session transcripts | Written by the agent / vendor; editable; not portable; not cross-vendor; not independently verifiable |

**Reading:** the category is waking up (6+ recording tools launched in the last two months) but the leader position is empty. The claims-verification wedge is the least crowded and most viral. Speed, packaging, and a real ecosystem matter more than being first.

---

## 4. What is genuinely hard (and could kill it)

| Risk | Honest assessment | Mitigation in this repo / plan |
|---|---|---|
| **Heuristic false positives** | The rules are calibrated on synthetic scenarios. Real agents phrase claims weirdly; test output varies; `mtime` can be equal to run time; narrowed detection needs test counts. A false `BACKED` is worse than a miss; a false `STALE` on an honest run erodes trust. | Conservative rules; confidence levels; evidence shown; `testsTouched` warning; field-trial thresholds and kill criteria in [VALIDATION.md](VALIDATION.md); next: structured adapters (Claude Code/Codex hooks) where run commands & exit codes are explicit. |
| **Wrapper friction / PTY** | `witness run -- claude` is one extra token, but interactive TUI agents need a PTY. `script(1)` handles the common case on Linux/macOS; Windows lacks it. | Auto-PTY on TTY; `--pty` override; v0.2: official adapters and log ingestion for Claude Code, Codex, DSH, OpenClaw so the wrapper is optional. |
| **Same-user trust limit** | An agent running as you can delete/rewrite `.witness` and re-sign with `.witness/keys`. Signed bundles stop post-hoc edits of an *exported* bundle, not a same-user root adversary. | Published limits; pinned signer fingerprints; roadmap: separate OS user/sandbox, external cosigner, eBPF/EndpointSecurity/ETW capture. |
| **Privacy** | Capturing output and file contents can capture secrets. | Local-only, zero telemetry; default blob size cap; never uploads; docs recommend excluding secret files; roadmap: built-in secret redaction before export. |
| **Big vendor absorption** | Claude/Codex/OpenClaw/DSH can add "replay" to their own logs. | Neutral, cross-vendor, open format; walk the "other side of the table" narrative; integrate with vendors instead of fighting (they can even call `witness`). |
| **Crowded early entrants** | 6+ recording tools and 10+ sandboxes already exist. | Differentiated wedge (claims vs facts + replay + PR badge + public honesty index); zero-dependency install; checks/adapters ecosystem; speed. |
| **"Why not just rerun tests?"** | For yourself, often true. | Rerun costs time, and it cannot tell you what the agent *did* (stale pass, edited tests, narrowed run, deleted code) or prove it to someone else. Witness is about the record and the third party. |
| **Boring category** | Audit/observability does not sound like "viral magic". | Consumer-grade replay UI, 60-second "Agent lied. Tape caught it." video, monthly Agent Honesty Index, PR badges, agent skill. Enterprise pays from the back. |
| **Fake stars / growth hacking** | Buying stars is short-term and backfires (StarScout, ICSE 2026). | No bought stars. Real artifacts: tests, corpus, replays, monthly data, honest limits. |

---

## 5. How it survives the agent world (12-month thesis)

1. **Build on what does not change:** processes, files, timestamps, hashes, test results. Not on any model's API, not on any harness's hooks, not on any prompt pattern.
2. **Own a format, not a workflow.** `witness.bundle/0.1` is open with test vectors and independent verifier guidance. If it becomes the thing auditors/insurers/reviewers accept, adoption compounds (git/PDF/SBOM dynamics). The bitter lesson says don't own the agent's workflow — own the evidence it produces.
3. **Be the neutral referee.** Labs evaluate models; vendors log their own agents; Witness is the cross-vendor record that a *third party* can verify. That position is unowned and defensible.
4. **Make the ecosystem forkable.** Checks, adapters, policies, test-runner parsers, templates, verifiers in other languages. People fork what they can own and extend; the fork leaderboard (claw-code 55%, ARTEX 36%, craft-anything 19%) is the proof.
5. **Turn evidence into data and media.** The **Agent Honesty Index**: monthly, consented, reproducible audit of claimed vs actual across popular agents; raw bundles published; leaderboard. This is both marketing and dataset moat, and it gets cited by papers and press.
6. **Follow the compliance tailwind.** EU AI Act Art. 12 (record-keeping), SOC 2, ISO 42001, NIST AI RMF, DORA. The OSS is free forever; compliance packs, retention, team sync, SSO/RBAC, on-prem and a cosigning SLA are paid.
7. **Stay honest about limits.** Publishing what Witness cannot prove is how a trust product earns trust. Every claim in the README has an evidence pointer or a limits note.

### The next 12 months (summary; details in [ROADMAP.md](ROADMAP.md))

| Window | Focus | Proof it is working |
|---|---|---|
| **0–30 days** | Launch v0.1 (this repo), Show HN/X/Reddit/PH, 60s video, Discord, docs site | 1.5–3k stars, 500+ recorded sessions, 50 PRs with proof, 10 community checks |
| **Month 2–3** | Adapters (Claude Code, Codex, DSH, OpenClaw), browser CDP capture, `witness bench` + **Agent Honesty Index #1**, secret redaction | 8–15k stars, 5k monthly sessions, index cited 5+ times, 3 integrations |
| **Month 4–6** | Policy gates + approvals, Linux eBPF capture, Windows preview, team sync alpha, compliance mapping, checks registry | 25+ checks, 3 paid pilots, 25k+ stars |
| **Month 7–12** | Bundle spec v1 + independent verifiers, cosigning network, hosted verification, insurance/compliance partners, mobile/desktop agent capture | 50k+ stars, 1k teams, spec adopted by 3+ harnesses, revenue from team/compliance tier |

### Kill criteria (deciding with data, not hope)

Pre-committed so the project does not drift on sunk cost:

- **Precision:** if, on ≥50 human-labelled real sessions, claims marked `confidence: high` have <90% precision on `STALE`/`CONTRADICTED`/`BACKED`, drop claim verdicts to "review hints", fix the rules, and re-test. If false `STALE` on honest sessions exceeds 10%, narrow verification to explicit structured runner output (adapters) only.
- **Adoption:** if after 60 days of launch there are <200 external recorded sessions/week and <10 external checks/adapters contributions, the "record everything" wedge is not pulling — pivot to "CI gate + log audit for existing agent logs" (no wrapper) and re-test.
- **Willingness to pay:** if after 3 months of team beta there are no paid pilots for compliance/retention, keep OSS as a standards/community play (foundation, sponsorships, integrations) rather than a company.
- **Safety:** any demonstrated silent-bypass of the default threat model gets a public write-up and a fix before new features.

---

## 6. What "good" looks like (so we can tell if it is built right)

- **`npm test` and `npm run bench` are green** after every change; new rules come with a new lie-corpus scenario.
- **A stranger can go from clone to a STALE verdict in under 60 seconds** (`npx … demo`), and from verdict to verified bundle in under two minutes.
- **The record never lies for the agent:** if the journal says tests passed at T and the file was edited at T+30s, `witness claims` says `STALE`, every time, and the replay shows both events.
- **Tampering is always named:** edit journal line, blob, signature, manifest, or delete an object — `verify` fails and points at the first broken thing.
- **The limits are documented and true.** No claim of "prevents all agent misbehavior". No hidden telemetry. No cloud dependency.
- **Real field data decides.** The Honesty Index and the field trial can contradict the project's own marketing; that is the point.

---

## 7. Bottom line

Witness is worth building because the pain is measured, the wedge is decidable, the format is open, and the neutral position is unowned. The risk is not "is the problem real" — it is execution: keeping claim extraction honest, making adoption frictionless, and turning a one-command tool into a standard with an ecosystem before the category consolidates.

This repo is the first real step: a working, tested, dependency-free v0.1 that does what it says and says what it cannot do.
