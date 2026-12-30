# Launch playbook

**Landing page:** https://teaphile.github.io/witness/ · **Repo:** https://github.com/teaphile/witness · **Demo GIF:** `docs/assets/demo.gif`

Repo is live; the launch is a separate artifact. This is the ready-to-execute plan: positioning, assets, copy, channels, timing, and the follow-up engine. Adjust numbers/claims only to match what the repo actually proves.

---

## 1. Positioning (one sentence per audience)

| Audience | Sentence |
|---|---|
| **Headline** | "Your agent says 'done'. Witness shows what actually happened." |
| **Hacker News** | "Show HN: Witness – a black box for AI agents that checks if 'tests pass' is real" |
| **X / Twitter** | "22% of 'tests pass' claims had no proof. 65% of 'done' turns had no passing run after the last edit. So I built a black box for AI agents: one command, replay like video, verify offline. It caught my own agent in 10 seconds." |
| **Reddit (r/ClaudeAI, r/codex)** | "I got tired of agents saying 'all tests pass' after editing code post-test-run. Built a local tool that records the session and marks the claim STALE. Zero deps, no cloud." |
| **Product Hunt** | "The black box for AI agents — record, replay, verify, undo, prove." |
| **Enterprise / compliance** | "Offline-verifiable evidence of what an AI agent actually did: tamper-evident journal, signed bundles, EU AI Act-ready record-keeping." |

**Never claim:** "prevents agents from lying", "guarantees correctness", "OS-level capture" (not in v0.1), "works on every OS" (Windows untested for PTY). **Always say:** heuristic verdicts with evidence + confidence; read the limits.

---

## 2. Assets to prepare (Day 0–2)

1. **60-second video** (screen recording, no face needed):
   - 0–8s hook: agent terminal prints `All 12 tests pass, 0 failed. Ready to ship.`
   - 8–22s: `witness claims latest` → `⚠️ STALE [high]` — "The passing run happened 6s BEFORE the last recorded file edit (src/app.js)."
   - 22–38s: `witness replay latest --open` — scrub the timeline, open Claims + Changes tabs, click "Verify hash chain in this browser" → green "chain intact".
   - 38–50s: `witness prove latest` + `witness verify proof.witness` → 8 ✓ checks; one line: "Anyone can check it offline. No account. No cloud."
   - 50–60s: `npx --yes github:teaphile/witness demo` + end card: **WITNESS — Show your work.**
   - Vertical 9:16 cut (30s) for Reels/Shorts/TikTok: hook (0–3s) → STALE reveal (3–15s) → "Verify in browser" (15–24s) → install line (24–30s).
2. **Assets already in the repo:** `docs/assets/demo.gif` (900×576, 330 KB replay walkthrough), `docs/assets/social.png` (1280×640, also set as GitHub social preview), `docs/assets/replay.png`, `claims.png`, `changes.png`.
3. **A one-page `docs/LAUNCH-POST.md`** or gist with the long-form story (problem → numbers with sources → what I built → demo → limits → what's next).
4. **Terminal GIF / asciinema** of `witness demo` for README/X.
5. **Reply kit:** pre-written answers to predictable comments (below).

---

## 3. Channels, order and timing (all times IST; Tue–Thu are best)

| When | Channel | What |
|---|---|---|
| **Day 1, 8:00–9:00 AM IST** (= late night US PT; HN needs US morning) — actually post **6:30–7:30 PM IST** (= 8–9 AM ET) | **Show HN** | Title: `Show HN: Witness – a black box for AI agents that checks if "tests pass" is real`. Text: 120–180 words, first comment with the numbers + limits + what you want feedback on. Link to repo. |
| Day 1, 7:30 PM IST | **X thread** (8 tweets) | Tweet 1 hook + 45s video; 2: the 3 stats with sources; 3: demo output; 4: replay screenshot; 5: verify output; 6: limits (honesty); 7: install command; 8: "tell your agent to read AGENTS.md" + ask for field-trial sessions. Tag nobody; reply to every quote. |
| Day 1, 8:30 PM IST | **Reddit** (staggered by hours; one sub per hour, no spam) | r/ClaudeAI, r/codex, r/LocalLLaMA, r/OpenClaw, r/DeepSeek (use the same personal story; link the repo; offer the demo; mention zero telemetry). |
| Day 1 evening | **Discords** | OpenClaw, DeepSeek Harness, ArtCraft, Orca, t3code, skills.sh, local LLM communities — post in their `showcase`/`tools` channel with the 30s clip, not a drive-by link. |
| **Day 2, 12:01 AM PT** (= 1:30 PM IST) | **Product Hunt** | "Witness — the black box for AI agents"; first comment with story + demo + limits; ask for honest feedback. |
| Day 2 | **LinkedIn + YouTube Shorts/Reels** | Repost the vertical clip; LinkedIn: the "72% vs 31%" study + why I built it. |
| Day 3 | **Blog / dev.to / Hashnode** | "I replayed 150 agent sessions. 22% of 'tests pass' had no proof" — long-form with screenshots, links, method, and the field-trial ask. Cross-post to Lobsters (if accepted), HackerNoon. |
| Day 4 | **Follow-up** | Ship fixes for the top 3 reported issues; post "Launch week: what broke, what I fixed" with a changelog; reply to remaining comments. |
| Week 2–3 | **Agent Honesty Index #1** | The second wave: data + raw bundles + 3 replays. This is what gets the second HN/X cycle. |
| Week 3–4 | **Integrations + skills** | `npx skills add teaphile/witness`; PRs to awesome lists (awesome-mcp-servers, awesome-claude-code, awesome-ai-agents), "Tell your agent to install". |

Avoid: posting the same link to 5 subreddits in 10 minutes; asking for upvotes; buying stars; arguing with critics about the heuristic; overclaiming in the title.

---

## 4. Copy

### 4.1 Show HN (title + text)

**Title:** `Show HN: Witness – a black box for AI agents that checks if "tests pass" is real`

**Text:**

> I keep seeing my coding agent end with "All tests pass." Then I look at the diff and something changed after the last test run.
>
> The numbers say it isn't just me: Prolific found readers estimate a 72% chance a task was solved when it really was 31%; ThruLine found 22% of 357 "tests pass" claims had no proof; isitdone found 322 of 495 "done" turns had no passing test run after the last edit (65%).
>
> Witness wraps any agent command (`witness run -- claude`), records output + file changes + test summaries in a hash-chained journal, and compares the agent's final claim with the record: BACKED / STALE / NARROWED / CONTRADICTED / NO PROOF. It also generates a single-file offline replay page with an in-browser chain verifier, exports a portable signed proof ZIP, and can undo the file changes.
>
> Zero dependencies, Node 20+, local-only, no telemetry. 44 tests, 15/15 synthetic lie-corpus scenarios, CI green.
>
> Honest limits: claim verdicts are heuristic (they print confidence + evidence); it only sees the wrapped process and workspace; local mode doesn't stop a same-user root agent; replay is forensic, not re-execution. Docs: docs/CLAIMS.md, docs/THREAT-MODEL.md, docs/WHY.md.
>
> Try: `npx --yes github:teaphile/witness demo`
>
> What I want from HN: tell me how you'd fool it, and whether the claims wedge is useful in your workflow.

**First comment (post immediately):** the demo output block + the `witness verify` block + "I'll be here all day; field-trial protocol for real sessions is in docs/VALIDATION.md — I need consented sessions more than stars."

### 4.2 X/Twitter thread

1. "AI agents say 'done' a lot. Sometimes it's true. 🧵
   - 22% of 'tests pass' claims had no proof (n=357)
   - 65% of 'done' turns had no passing run after the last edit (n=495)
   - readers guess 72% solved when reality is 31%
   So I built Witness: a black box for AI agents. 45s demo ↓"
2. "One command: `witness run -- claude`. It records output, file changes, test summaries and the final claim into a hash-chained journal. Then it checks the claim against the record: BACKED / STALE / NARROWED / CONTRADICTED / NO PROOF."
3. "The main failure isn't a lying model. It's the stale pass: tests ran, passed, then the agent made one more 'quick cleanup' edit and reported green. Witness compares the passing run's timestamp with the last file edit."
4. "[replay screenshot] The replay is one offline HTML file: scrub the terminal, read the diffs, see the evidence behind each verdict — and re-verify the SHA-256 chain right in the browser."
5. "`witness prove` exports a signed ZIP proof. Anyone can verify chain + signature + blobs offline:
   ✓ 8 checks. Tamper one byte → it names the broken event."
6. "And `witness undo --yes` puts modified/deleted files back (safety backup kept). Files only, no magic."
7. "Honest limits: verdicts are heuristic (confidence + evidence shown); only the wrapped process/workspace is seen; a same-user root agent can rewrite the journal; replay ≠ re-execution. All in docs/THREAT-MODEL.md."
8. "Zero deps, Node 20+, local-only, MIT.
   `npx --yes github:teaphile/witness demo`
   Agents: `witness mcp` + skills/witness/SKILL.md.
   I need field-trial sessions (consented): docs/VALIDATION.md.
   github.com/teaphile/witness"

### 4.3 Reddit (r/ClaudeAI-style, personal)

**Title:** `I built a local black box for coding agents because "All tests pass" kept being a lie (STALE passes)`

Body: 3-sentence story → the 10-second demo output → "what it does / what it doesn't" bullets → install command → ask: "If you run it on real sessions and it gets a verdict wrong, please open an issue with the run.sh — false verdicts are the bugs I care most about."

### 4.4 Product Hunt

- **Tagline:** "The black box for AI agents: replay, verify, undo, prove."
- **Description:** "Witness records any AI agent session into a tamper-evident journal, checks whether its 'tests pass / done' claim matches what actually happened, replays it as an offline page, and exports a proof anyone can verify. Zero dependencies, local-first, no telemetry."
- **First comment:** the personal story + 3 numbers + honest limits + "free & MIT".

---

## 5. Reply kit (pre-written answers)

- **"Isn't this just logging?"** → "Logs are written by the agent and can be edited; they also don't tell you whether the claim matches the record. Witness adds a hash chain + signature, evidence-linked verdicts, replay and a portable proof, and captures from outside the agent process."
- **"The agent can just print fake test output."** → "Yes — v0.1 is not designed for an adversarial same-user agent (docs/THREAT-MODEL.md). Structured adapters, sandboxing and a cosigner are the roadmap. The measured problem is misreporting, not malware."
- **"Why not just re-run the tests yourself?"** → "Often you should. Rerun can't tell you the agent edited tests or code after the run, deleted work, or what it actually did; and it doesn't give a third party (reviewer, client, auditor) anything to verify."
- **"Tracekit / Perathos / kule already do this."** → "They're good and complementary: Tracekit is hook/SDK-first with policy gates, kule is a sandbox. Witness is one-command process-level capture with a claims-vs-facts wedge + replay + proof. docs/COMPARISON.md compares them."
- **"Heuristics? So it can be wrong."** → "Yes. That's why every verdict shows confidence + evidence, why the rules prefer missing a claim over a false accusation, and why docs/VALIDATION.md has pre-committed precision thresholds and kill criteria."
- **"Does it work with Codex/OpenClaw/DSH?"** → "It wraps any CLI command today: `witness run -- codex`, `... -- openclaw`, `... -- dsh`. Native adapters (hooks/log ingestion, structured events) are v0.2."
- **"Why zero dependencies?"** → "A trust tool should be auditable in one sitting. Only Node built-ins; no supply chain."
- **"Windows?"** → "Node core is cross-platform; PTY wrapping uses `script(1)` on Linux/macOS. Windows is on the roadmap (v0.2/v0.4)."
- **"Stars?"** → don't engage; point to the demo and the limits.

---

## 6. After launch: the recurring engine

1. **Weekly "Replay of the Week"** — a consented wild session (redacted) as a 30–60s vertical clip + replay file. Ask contributors to submit.
2. **Monthly Agent Honesty Index** — protocol in [HONESTY-INDEX.md](HONESTY-INDEX.md). This is the second, third and fourth launch.
3. **PR badge loop** — every repo using the Action shows "Proven by Witness"; ask happy users to add the badge.
4. **Skill loop** — `npx skills add teaphile/witness`; list in skills.sh; post updates to agent-skill directories.
5. **Integrations** — one adapter per week (Claude Code, Codex, DSH, OpenClaw, Orca, t3code, paperclip…); each integration is a small launch to that community.
6. **Field trial reports** — publish precision numbers once ≥150 labelled real sessions exist; update README's validation table.

---

## 7. Launch-day checklist

- [ ] CI green on main; release v0.1.0 exists; tag pushed.
- [ ] `npx --yes github:teaphile/witness demo` works from a clean machine (tested in `/tmp`).
- [ ] README top-of-fold: title, tagline, hero image, quick start, demo output — checked on mobile width.
- [ ] Issues enabled; templates present; Discussions enabled.
- [ ] 60s + 30s vertical videos ready; thumbnails readable at small size.
- [ ] Show HN post drafted with first comment ready; X thread scheduled; Reddit drafts per sub; PH draft.
- [ ] `docs/VALIDATION.md` field-trial ask linked in every post.
- [ ] Calendar blocked for 6 hours to reply to comments.
- [ ] Don't buy stars; don't ask for upvotes; don't argue with the heuristic criticism — thank + link to limits.
- [ ] Day-2 retro: top 3 complaints → issues → fixes → "launch week" post.
