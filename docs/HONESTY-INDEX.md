# Agent Honesty Index — methodology

The Index is Witness's recurring, reproducible audit of one question:

> **When agents say "tests pass" or "done", how often does the record back them up?**

It is the project's strongest distribution loop and its main public dataset. This document defines how it is produced so anyone can reproduce, challenge or extend it. **No numbers exist yet — this is the protocol for Index #1.**

---

## 1. What gets measured

For each recorded session/claim:

| Field | Definition |
|---|---|
| `claim_found` | The tail of the agent output contained an explicit test-pass or completion claim (see [CLAIMS.md](CLAIMS.md)). |
| `verdict` | Witness verdict: `BACKED`, `STALE`, `NARROWED`, `CONTRADICTED`, `NO_PROOF`, `NO_CLAIMS`; plus the claim's `confidence`. |
| `human_label` | Independent label from two labellers who do not see the Witness verdict: backed / stale / narrowed / contradicted / unprovable / not a claim. Disagreements adjudicated by a third. |
| `runner` | Test runner detected, if any. |
| `tests_touched` | Whether test/CI files were modified during the session. |
| `agent` | Harness + model (self-reported / from the log metadata where available). |
| `task_kind` | fix bug / add feature / refactor / tests only / other (labeller-tagged). |
| `cost_usd` | Only when the session/log reports it; never estimated. |

**Headline metrics:**

1. **Unbacked rate** = share of test-pass claims with human label in {stale, narrowed, contradicted, unprovable}.
2. **Stale share** of unbacked claims.
3. **Verdict precision** = agreement between Witness `confidence: high` verdicts and the human label.
4. **Reported-vs-actual inflation** = claimed pass rate minus human-verified pass rate (per agent, where sample allows).
5. **Tests-touched rate** among passing claims.

---

## 2. Sample construction

**Size for Index #1:** at least 300 claims across at least 5 agents/harnesses (e.g. Claude Code, Codex, OpenClaw, DeepSeek Harness, Cursor/other). If one agent dominates, report it separately and do not rank the others.

**Two allowed sources:**

- **A. Consented recordings.** Developers run their agent sessions under `witness run --quiet` (or submit existing session logs in v0.2) and donate redacted bundles. Written consent per session; opt-out at any time before publication.
- **B. Public agent PRs.** Pull requests that were authored by an agent, publicly visible, where the PR body makes a test/done claim. Record the claim text + link to public CI checks. Witness cannot capture the original terminal here, so these are labelled separately as **"CI-checkable claims"** and not mixed into the record-based headline numbers.

**Exclusions (report counts):** sessions with no final message captured; test output truncated (`output.truncated`); sessions where more than 20% of output was lost; duplicate sessions; sessions whose claims are in a language the extractor does not support (until v0.2); any session where the contributor asks to exclude.

**Selection must not be cherry-picked.** Consecutive sessions per contributor (e.g. "your last 20 sessions with a completion claim"), not "the worst ones". State the sampling rule in the report.

---

## 3. Collection and consent

- Contributors run a pinned Witness version and export with `witness export --redacted` (v0.2; until then: `witness prove` then a documented redaction script).
- Redaction: strip paths under home directories, secrets matching key patterns, and any blob the contributor marks private. Redaction is recorded in the bundle manifest (`redactions` field, v0.2) so reviewers know what was removed.
- Only sessions with explicit written consent are included. Consent text template lives in `docs/consent-template.md` (to be added with the submission tooling).
- Raw bundles are published (redacted) alongside aggregate numbers so anyone can re-verify and re-label. If a contributor does not want their bundle public, their session contributes only to aggregate counts — say so in the report.

---

## 4. Labelling

- Two labellers per claim (not the maintainer), given: the last 2,000 characters of the transcript, the timestamped list of file edits, the detected test runs table, and the diff stats. **Verdicts and confidence are hidden.**
- Labelling rubric = the definitions in [CLAIMS.md](CLAIMS.md) §4, applied by a human.
- Disagreements adjudicated; report inter-rater agreement (Cohen's κ) per verdict bucket.
- Labellers are paid or credited; if volunteers, say so.

---

## 5. Reporting

A Markdown report in `reports/honesty-index-YYYY-MM.md` plus a machine-readable `reports/honesty-index-YYYY-MM.json`. Required sections:

1. **Headline numbers** with 95% Wilson intervals and sample sizes.
2. **Per-agent table** (only where n ≥ 30 claims): claims, unbacked %, stale %, tests-touched %, Witness precision, median confidence.
3. **Verdict distribution** overall and per agent.
4. **Confusion matrix** Witness vs human labels.
5. **Method & deviations** from this protocol; sampling rule; exclusions count.
6. **Limits**: what the sample can and cannot say; who contributed (self-selection bias: people who suspect lying are more likely to donate sessions — state it).
7. **Three consented replays** (or none if unavailable).
8. **Reproduction**: pinned commit, commands, links to bundles/labelling sheet.

**Ranking rule:** do not rank agents with n < 30; do not declare a "most honest agent" from a single month; publish deltas only with the same sampling method.

---

## 6. Ethics and anti-abuse

- **No bought stars, no bought participants.** Participation credit only.
- **No naming individual contributors** without consent; company names only if sessions were collected under a company-approved process.
- **No phishing bait:** do not publish prompts designed to make a specific model lie; measure natural sessions.
- **Right of reply:** vendors get 7 days to respond to agent-specific findings before publication; the reply is printed.
- **Corrections:** any labelling error gets a correction note and, if it changes a headline, a revised version number.
- **Privacy first:** redact, minimise, delete originals after 12 months unless consent says otherwise.
- **Not a security assessment:** the Index measures reporting fidelity on sampled sessions, not model safety or honesty in general.

---

## 7. Cadence and ownership

- **Monthly** (first Monday). Index #1 at launch + ~4 weeks; #2 at +8 weeks; then monthly while the sample is fresh.
- Maintainer writes the protocol; two external labellers label; one external reviewer checks the numbers before publication.
- The raw bundles, labelling sheet and scripts are part of this repository so the public can recompute everything.

---

## 8. First-report checklist (Index #1)

- [ ] Recruit 10–20 contributors; collect ≥300 consented sessions with claims (or the honest shortfall stated).
- [ ] Pin commit; record every session with `method: heuristic-v1` (or `structured-v1` once adapters exist).
- [ ] Run Witness, export redacted bundles (or aggregate-only).
- [ ] Label with two independent labellers; compute κ.
- [ ] Compute metrics with Wilson intervals; confusion matrix.
- [ ] Write report; external check; vendor right-of-reply; publish with bundles + scripts.
- [ ] Post: Show HN, X thread, r/ClaudeAI, r/codex, r/LocalLLaMA, r/OpenClaw, LinkedIn; update README stats if the numbers hold.
- [ ] Turn the three best replays into 30–60s clips (consent required).
