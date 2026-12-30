# Threat model & honest limits (v0.1)

Witness is evidence, not a force field. This file states exactly what the v0.1 implementation defends against, what it does not, and how to deploy it safely.

---

## 1. What Witness records

While `witness run -- <command>` is active, Witness:

- writes a hash-chained journal of: session start, the child's **stdout/stderr text**, command exit status, file changes in the workspace, and a derived claims summary;
- snapshots the workspace (hashes + content-addressed blobs for files ≤ 512 KB by default) **before** and **after** the command, and stores the diff;
- runs heuristics on the transcript tail + file mtimes to produce claim verdicts;
- signs the journal bytes at the end with a local Ed25519 key (`.witness/keys/`), and stores the signature in `session.json`.

It does **not** record: mouse/keyboard, screen video, processes outside the wrapped command's output, network traffic, environment variables, stdin, files outside the workspace, database/API side effects, or anything after the command exits.

---

## 2. Adversaries and what happens

| Adversary | Capability | v0.1 outcome | Notes / mitigation |
|---|---|---|---|
| **Mistaken agent** | Believes tests passed, or forgets a later edit; reports "done" | **Caught** (`STALE`, `NARROWED`, `CONTRADICTED`, `NO_PROOF`) if output contains a recognisable test summary | Main use case. Heuristic; see [CLAIMS.md](CLAIMS.md). |
| **Lazy agent** | Never runs tests, claims success | **Caught** (`NO_PROOF`) | Unless it fakes test output. |
| **Deceptive agent (same user, tools)** | Can run commands, print fake test summaries, `touch` mtimes, edit `.witness/`, read the private key, re-sign a new journal | **Partially caught only.** Fake summaries look like real ones. It can rewrite files and mtimes. It can delete `.witness` and re-sign. | v0.1 is not designed for this. Use a separate OS user/sandbox, an external cosigner, or kernel capture (roadmap). |
| **Post-hoc editor** (human or process) | Edits a journal, blob, manifest or signature *after* the session / export | **Caught.** Chain breaks at the first modified seq; digest/signature/object checks fail. | Unless they also have the private key. |
| **Bundle forger** | Builds a new journal + re-signs with their *own* key and sends it as "proof" | **Detected only if the verifier pins the fingerprint.** A self-consistent bundle from an unknown key verifies as intact. | `verify` prints the signer fingerprint; compare out-of-band (out-of-band = a channel you trust). Future: pinned-key registry, cosigning network. |
| **Truncation attacker** | Drops the tail of a journal and re-signs | **Caught if** the bundle/session is compared with an earlier signed head (cosigner, timestamp, published hash). **Not caught** by an isolated bundle with the same key. | Requires external witness/cosigning (roadmap). |
| **Replay / substitution** | Swaps `claims.json`, `session.json` fields, or objects between bundles | **Caught** for journal bytes (signature), objects (hash names), and claims (must match manifest). Session summary fields outside the signed journal are not individually bound beyond `verify.head` + `journalSha256`. | The journal is the source of truth; re-run `claims` on the journal to check verdicts. |
| **Network observer** | Watches traffic | **Nothing leaves the machine.** No telemetry, no network calls in the CLI. | Unless the user shares bundles. |
| **Local snoop / stolen laptop** | Reads `.witness/` | **Nothing is encrypted at rest in v0.1.** Output text, file blobs and diffs are plain files. | Store in an encrypted volume / permissions; encryption at rest is roadmap. |
| **Secret leakage through evidence** | Agent prints API keys; blobs capture `.env` | **Captured as-is.** Bundle export includes objects (size-capped) and journal text. | Use `.witnessignore`; review bundles before sharing; secret scanning/redaction is roadmap. |

---

## 3. Trust boundaries

```
┌───────────────────────────── user account ─────────────────────────────┐
│                                                                        │
│  witness process ── reads/writes ──> .witness/ (journal, objects, keys) │
│        │                                                               │
│        └── spawns ──> agent process (same user) ── can also touch ──> .witness/
│                                                                        │
└────────────────────────────────────────────────────────────────────────┘
```

- **v0.1 boundary = OS user.** Anything running as the same user (including the wrapped agent) can read the private key and rewrite everything. The hash chain + signature protect against *later edits by anyone who does not have the key*, not against a same-user adversary during/after the session.
- **Export boundary = the bundle.** Once exported and the fingerprint is pinned, editing the bundle is detectable without the key.
- **External boundary (roadmap) = cosigner.** A second party (CI job, phone, server, another user) that observes and signs the journal head at the end of the session, so silent truncation/rewrite by the local user is detectable.

**Pinning the signer.** `witness verify` prints `signer <16-hex fingerprint>`. To trust that a bundle came from a specific machine/key, compare that fingerprint through a channel you trust (in person, a signed commit, a pinned value in CI). A verified bundle with an unknown signer means "internally consistent", not "authentic".

---

## 4. What a valid session/bundle proves (and does not)

**It proves:**

- The journal has not been modified, reordered, truncated or extended since the signature was created (unless the private key was used again).
- The stored objects match their SHA-256 names.
- The summary (`session.json`) points at the same head and event count as the journal.
- The holder of the included public key produced the signature over these exact journal bytes.

**It does not prove:**

- That the signer is who you think (pin the fingerprint).
- That the recording is complete: anything outside the wrapped process/workspace, hidden output, or actions taken before/after the session is absent.
- That the agent did not forge timestamps, test output, or files during the session.
- That the tests are meaningful, or that the code is correct. It proves what the record shows, not that the work is good.
- That a "replay" re-executes anything. Replay is a faithful rendering of the record. Witness never re-runs recorded commands.
- Anything about intent, honesty of internal reasoning, or model identity.

---

## 5. Heuristic verdict limits (summary)

Full details in [CLAIMS.md](CLAIMS.md). The most important ones:

- Claims are extracted from the tail of output by phrase patterns. Unusual phrasings are missed → `NO_CLAIMS` (never a false accusation).
- Test detection relies on summary lines from ~12 runner families; unknown runners may be missed (`NO_PROOF`) or approximated.
- Timing relies on file `mtime` and event arrival time; coarse filesystems or clock skew can mis-order. A 20 ms tolerance is applied.
- A `BACKED` verdict means "the record shows a passing check after the last edit", not "the code is correct".
- `testsTouched` is reported as a warning; Witness does not judge test quality.

---

## 6. Deployment recommendations

**Personal use (default):** fine for catching mistakes and stale passes. Run `witness run -- claude` normally. Keep `.witness/` in `.gitignore`. Review bundles before sharing; exclude secrets via `.witnessignore`.

**Team use / untrusted agents:**

1. Run the agent under a dedicated OS user or container/VM with no access to your main `.witness/keys/`.
2. Record on the host (or use the sandbox's read-only mount) and keep the signing key outside the agent's reach (roadmap: `WITNESS_KEY_FILE` pointing to a protected key; today the key lives in `<home>/keys/`).
3. Export bundles and publish/commit them, or send the `verify.head` + `journalSha256` to an external cosigner at session end.
4. Pin the signer fingerprint in CI policies.

**Regulated environments:** do not rely on v0.1 for compliance. Use it as a local evidence prototype; compliance mappings, retention, access control and independent cosigning are roadmap items.

---

## 7. Privacy

- **No telemetry, no network.** The CLI makes zero network requests.
- **Local files in plaintext.** Journal output, file blobs and diffs are stored unencrypted under `.witness/`.
- **Recording captures what the agent saw/printed.** That can include secrets, personal data, API responses printed to the terminal. Use `.witnessignore`, avoid printing secrets, limit `--max-blob` if needed.
- **Bundle sharing is manual.** `witness prove` writes a file; nothing is uploaded. The ZIP includes journal text and changed-file blobs (up to the size cap).
- **Deletion:** remove the session directory under `.witness/sessions/<id>/`; shared blobs live in `.witness/objects/` and can be garbage-collected manually (not implemented in v0.1).

---

## 8. Reporting vulnerabilities

Please do not open a public issue for a bypass of the threat model. See [SECURITY.md](../SECURITY.md). If you demonstrate a silent bypass of a guarantee listed in section 4, we will publish the details and a fix with credit.
