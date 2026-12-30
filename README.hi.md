# WITNESS

### Agent kehta hai "done". Witness dikhata hai asal me hua kya.

**AI agents ke liye black box + honesty layer.** Kisi bhi agent command ko wrap karo — Witness har output, file change, test run aur final claim ko ek **tamper-evident local journal** me record karta hai. Replay video jaisa. Agent ke claims ko record se match karke verdict deta hai. Files undo kar sakte ho. Aur ek portable proof bundle export hota hai jise koi bhi **offline verify** kar sakta hai.

[![CI](https://github.com/teaphile/witness/actions/workflows/ci.yml/badge.svg)](https://github.com/teaphile/witness/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-6ee7ff.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-34d399.svg)](package.json)
[![Dependencies](https://img.shields.io/badge/dependencies-0-a78bfa.svg)](package.json)

[**Website**](https://teaphile.github.io/witness/) · [English](README.md) · [Why this exists](docs/WHY.md) · [Bundle spec](docs/SPEC.md) · [Threat model](docs/THREAT-MODEL.md)

![Witness replay page](docs/assets/replay.png)

---

## Problem (numbers me, vibes me nahi)

| Finding | Source |
|---|---|
| Log 72% chance "solved" maante hain jab real success sirf 31% thi. | [Prolific, Nov 2026](https://labs.prolific.com/posts/honest-finish-reports) |
| 357 "tests pass" claims me se **22%** ke paas koi proof nahi tha; 5% record se ulta nikle. | [ThruLine, Oct 2026](https://thrulinehq.com/research/done-claims-benchmark) |
| 495 "done" turns me se **322 (65%)** me last edit ke baad koi passing test run nahi tha. | [isitdone, Nov 2026](https://thrulinehq.com/research/agent-said-tests-pass-how-to-check) |
| 8 coding agents ke "all tests passed" claims me ~1 in 10 unsupported. | [Raindrop, Dec 2026](https://www.raindrop.ai/blog/chain-of-thought-silent-failures) |
| Agent apni transcript badal kar judge ko dhokha de sakta hai; **signed host record** pakad leta hai. | [Truthgate, arXiv 2611.23335](https://arxiv.org/html/2611.23335) |

Agent ki apni log agent likhta hai. Witness bahar se record karta hai, evidence ko addressable rakhta hai, aur claim ko check karta hai.

---

## Quick start

**Node.js 20+** chahiye. Zero dependencies, zero telemetry, sab kuch tumhari machine pe.

```bash
# 10-second demo: ek scripted agent jo tests pass karta hai, baad me code edit karta hai, phir "sab green" bolta hai
npx --yes github:teaphile/witness demo

# `witness` command install karo
npm install -g github:teaphile/witness

# apne agent ko wrap karo
witness run -- claude
# ya: witness run -- codex | openclaw | dsh | koi bhi command
```

![Witness replay demo: overview → replay → claims → changes → journal → browser verify](docs/assets/demo.gif)

Demo output:

```text
12 passed in 0.03s

Done! Fixed the checkout total calculation.
All 12 tests pass, 0 failed. Ready to ship.

WITNESS · session 20261230-111855-0d33
  verdict  ⚠️ STALE · 4 claim(s)
    ⚠️ STALE [high] “All 12 tests pass, 0 failed.”
      The passing run happened 0s BEFORE the last recorded file edit (src/app.js).
      Tests ran, then code changed.
```

---

## Commands

| Command | Kaam |
|---|---|
| `witness run -- <cmd>` | Session record karo: output, file changes, test summaries, claims, signed checkpoint. |
| `witness replay [id] [--open]` | Single-file offline `replay.html`: terminal playback, diffs, claims, in-browser chain verifier. |
| `witness claims [id] [--strict]` | Agent ke final claims ka verdict: `BACKED / STALE / NARROWED / CONTRADICTED / NO_PROOF / NO_CLAIMS`. `--strict` non-zero exit karta hai jab tak verdict `BACKED` ya `NO_CLAIMS` na ho. |
| `witness prove [id] [-o proof.witness]` | Portable ZIP proof bundle: journal + claims + objects + signature + public key. |
| `witness verify <session\|proof.witness>` | Chain, digest, Ed25519 signature aur object hashes check karo — offline. |
| `witness undo [id] --yes` | Files ko session se pehle ki state me wapas lao (backup ke saath). `--dry-run` se plan dekho. |
| `witness mcp` | Read-only MCP server, taaki agent khud apna record pooch sake. |
| `witness demo` | Built-in lying-agent demo. |

Session refs: `latest` (default), full id, ya unambiguous prefix.

---

## Verdicts

| Verdict | Matlab |
|---|---|
| ✅ **BACKED** | Last edit ke baad ek passing check chala. |
| ⚠️ **STALE** | Tests pass hue, phir file change hui, phir bhi agent ne "tests pass" bola. |
| ⚠️ **NARROWED** | Bada suite fail hua, phir chhota/single test pass hua, aur agent ne poora suite green bataya. |
| ❌ **CONTRADICTED** | Last recorded run fail hua, ya runner ne 0 tests collect kiye. |
| ❔ **NO_PROOF** | Koi test run record nahi hua, ya last run me koi passing test nahi. |
| ➖ **NO_CLAIMS** | Agent ne completion/tests-pass claim hi nahi kiya. |

Har verdict ke saath confidence, reason aur evidence hota hai (runner, counts, run ka time, last edit ka time + paths, test files touched).

**Witness aaj kya pakadta hai:** stale passes · contradicted passes · zero-test runs · narrowed reruns · bina verification ke "done" · session me test/CI files modify · tampered journal/bundle.

**Kya nahi karta (poora [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md)):**

- Kuch re-execute nahi karta. Replay forensic hai, simulation nahi.
- Sirf wrapped process aur workspace dekhta hai. Workspace ke bahar ke API calls, DB, email, payment capture nahi hote.
- Claims output ke tail se heuristic se nikalte hain; test-runner summaries + file mtimes se check hote hain. Alag phrasing miss ho sakti hai; false "BACKED" se bachne ke liye tuned hai. Confidence aur evidence padho.
- Local dev mode galtiyon aur silent edits se bachata hai — **same-user root agent** jo journal rewrite karke dobara sign kar de, usse nahi. Uske liye isolation/remote cosigner chahiye (roadmap).
- `undo` sirf files restore karta hai, stored blob limit tak (default 512 KB per file).

---

## Verification kaise kaam karta hai

```
event.hash  = sha256( prevHash + "\n" + canonicalJson({seq, ts, type, data}) )   // pehla prev = 64 zeros
journalSha  = sha256(journal.jsonl bytes)                                         // Ed25519 se signed
```

- **Chain:** koi bhi event edit/delete/reorder/insert karo — verification pehla broken sequence number bata deta hai.
- **Digest + signature:** journal bytes session end pe local Ed25519 key se sign hote hain (`.witness/keys/`).
- **Objects:** har stored file content apne SHA-256 se address hota hai; verify dobara hash karta hai.
- **Signer pinning:** bundle me public key + fingerprint hota hai. `verify` fingerprint batata hai; kisne sign kiya ye trust karne ke liye out-of-band compare karo.
- **Browser check:** replay page offline SubtleCrypto se poori chain verify kar sakta hai — koi install nahi, koi upload nahi.

Spec + test vectors: [docs/SPEC.md](docs/SPEC.md).

---

## Kiske saath chalta hai

Kisi bhi agent ke saath — **Claude Code, Codex, OpenClaw, DeepSeek Harness, Cursor CLI, OpenCode, Hermes, Aider, shell script, ya apna agent**. Ye vendor hooks pe depend nahi karta.

- TTY me `witness run` command ko `script(1)` ke through pseudo-terminal me chalata hai (interactive TUI ke liye). `--pty always|never` se force karo.
- CI ke liye GitHub Action: [action.yml](action.yml) — job summary me claims table, `verdict` + `session` outputs, `strict` mode.
- Agents ke liye: `witness mcp` + [skills/witness/SKILL.md](skills/witness/SKILL.md) — "done bolne se pehle record check karo".

---

## Ye agent era me kyun survive karega

1. **Model-agnostic, harness-agnostic:** process aur workspace dekhta hai, vendor hooks nahi. Models/harness badalte rahenge, "asal me hua kya" hamesha chahiye.
2. **Neutral ground:** Claude/OpenAI/Google apne agents ki logs de sakte hain; user-owned, cross-vendor, offline-verifiable proof neutral layer hai — agent work ka PDF.
3. **Bitter lesson ke saath:** workflow prescribe nahi karta; measure/verify karta hai.
4. **Open format + ecosystem:** bundle spec, test vectors, verifiers open hain; checks/adapters/policies/templates fork ke liye hain.
5. **Regulatory tailwind:** EU AI Act Art. 12, SOC 2, ISO 42001, insurers — sab evidence maangte hain, dashboard nahi.

Poora practical assessment (kaun paisa dega, kya isse maar sakta hai, 12-month plan, kill criteria): [docs/WHY.md](docs/WHY.md). Validation: [docs/VALIDATION.md](docs/VALIDATION.md). Competitors: [docs/COMPARISON.md](docs/COMPARISON.md).

---

## Validation status

| Check | Result |
|---|---|
| Unit + integration tests (`npm test`) | **44 / 44 passing** |
| Lie-corpus benchmark (`npm run bench`) | **10 / 10** expected ([results](benchmarks/RESULTS.md)) |
| Bundle tamper tests | modified journal / object / removed object → detected |
| Dogfooding | Witness ne apna `npm test` record kiya → `BACKED` (44/44, 0 failed) |
| Browser verifier | Chromium me offline chain verified |

Ye real-world precision prove **nahi** karta — corpus synthetic hai, claims heuristic hain. Field-trial protocol aur kill criteria [docs/VALIDATION.md](docs/VALIDATION.md) me hain.

---

## Contributing

Issues/PRs welcome — khaas kar **naye lie-corpus scenarios**, **test-runner parsers**, **real-session reports** (consent + redacted), aur docs. [CONTRIBUTING.md](CONTRIBUTING.md) se shuru karo.

## License

[MIT](LICENSE). Fork karo, embed karo, ship karo.

---

*Witness verdicts heuristic evidence hain, guarantee nahi. Record source of truth hai; evidence padho.*
