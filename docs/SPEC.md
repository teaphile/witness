# Witness formats — session journal and proof bundle v0.1

Status: **draft v0.1** (unfrozen; additive changes allowed). Reference implementation: this repository (`witness-agent` 0.1.0).

Two formats:

1. **Session journal** — the local, append-only source of truth (`journal.jsonl` + `objects/`).
2. **Proof bundle** — a portable ZIP (`*.witness`) that carries a journal, its claims report, the changed-file blobs, the signer's public key and a signature.

---

## 1. Canonical JSON

Hashes are computed over canonical JSON:

- object keys sorted lexicographically (UTF-16 code-unit order, JavaScript `Array.prototype.sort()` default),
- no insignificant whitespace,
- arrays keep their order,
- `undefined` object properties are omitted (absent, not `null`),
- numbers and strings use standard JSON encoding (`JSON.stringify`).

Reference helper: `canonicalize()` in `src/util.mjs`.

---

## 2. Session journal

### 2.1 File

UTF-8 text, one JSON object per line (LF), append-only. Every line is one **event**.

### 2.2 Event

```json
{
  "seq": 1,
  "ts": 1700000000000,
  "type": "session.start",
  "data": { "command": ["bash", "agent.sh"], "witness": "0.1.0" },
  "prev": "0000000000000000000000000000000000000000000000000000000000000000",
  "hash": "24c4f92950ec51a647d6bec8e835006c686d095f169fcb6c6a88cc0e2114a984"
}
```

| Field | Type | Meaning |
|---|---|---|
| `seq` | integer ≥ 1 | 1-based position in the chain; must be contiguous. |
| `ts` | integer | Milliseconds since Unix epoch (event time; output events use the arrival time of the chunk). |
| `type` | string | Event type (see 2.3). |
| `data` | object | Type-specific payload. |
| `prev` | 64-char lowercase hex | Hash of the previous event; `"0" × 64` for `seq = 1`. |
| `hash` | 64-char lowercase hex | `hex(SHA-256(prev + "\n" + canonical({seq, ts, type, data})))`. |

`prev` is **not** part of the hashed body; it is bound by being the prefix of the hash input.

### 2.3 Event types (v0.1)

| Type | `data` |
|---|---|
| `session.start` | `{ witness, command: string[], display, cwd, label, platform, arch, node, before: {files, bytes} }` |
| `output` | `{ stream: "stdout" \| "stderr", text: string, offset: integer }` — chunk as captured (text may include ANSI escapes) |
| `output.truncated` | `{ maxOutputBytes }` — appended once when capture stops |
| `command.end` | `{ exitCode: integer, signal: string \| null, durationMs: integer }` |
| `fs.change` | `{ path, kind: "created" \| "modified" \| "deleted", beforeHash, afterHash, beforeSize, afterSize, added, removed, mtimeMs, isTest, binary, blob }` |
| `check.summary` | `{ runs, overall, claims: [{type, verdict, confidence}], testsTouched: string[] }` |
| `session.end` | `{ exitCode, durationMs, filesChanged, added, removed }` |

`fs.change` events are appended after the command ends (from the before/after snapshot diff), so output events always precede them in v0.1. Unknown event types MUST be preserved and included in the chain; verifiers should not reject them.

### 2.4 Objects

Blobs live in `<home>/objects/<first two hex chars>/<remaining 62 hex chars>` and are addressed by `hex(SHA-256(content))`. Events reference objects only by hash (`beforeHash`, `afterHash`). Files larger than the blob limit are hashed but not stored (`blob: false`).

### 2.5 Verification of a journal

Given the raw journal bytes `B`:

1. Split into lines; every non-empty line MUST parse as JSON.
2. `events[i].seq === i + 1` for all i.
3. `events[0].prev === "0" * 64`; `events[i].prev === events[i-1].hash`.
4. For each event, recompute the hash from `prev`, `seq`, `ts`, `type`, `data`; it MUST equal `hash`.
5. `journalSha256 = hex(SHA-256(B))` (the exact bytes, including trailing newline) MUST equal the value in the session/bundle `verify` block.
6. The Ed25519 signature over `B` with the public key in `verify.pubkey` MUST verify.
7. `verify.head === events[last].hash` and `verify.events === events.length`.
8. Stored blobs referenced by `blob: true` snapshot entries MUST exist and hash to their name.

Failures MUST name the first broken sequence number.

### 2.6 Test vectors

Fixed inputs; hashes are SHA-256, lowercase hex.

**Vector 1**

```
prev = 0000000000000000000000000000000000000000000000000000000000000000
body = {"seq":1,"ts":1700000000000,"type":"session.start","data":{"command":["bash","agent.sh"],"witness":"0.1.0"}}
canonical(body) = {"data":{"command":["bash","agent.sh"],"witness":"0.1.0"},"seq":1,"ts":1700000000000,"type":"session.start"}
hash = 24c4f92950ec51a647d6bec8e835006c686d095f169fcb6c6a88cc0e2114a984
```

**Vector 2**

```
prev = 24c4f92950ec51a647d6bec8e835006c686d095f169fcb6c6a88cc0e2114a984
body = {"seq":2,"ts":1700000000123,"type":"output","data":{"stream":"stdout","text":"12 passed in 0.03s\n","offset":0}}
hash = 95f68b0b84dbe50821480c302bcf43f9d5db51dc66aac60ce032a7cafb704ada
```

A conforming implementation MUST reproduce both hashes. (Generate with `eventHash()` in `src/journal.mjs`.)

---

## 3. Proof bundle (`*.witness`)

### 3.1 Container

A standard ZIP archive using **stored (method 0)** entries and UTF-8 names. Any ZIP reader can list it; no ZIP64.

| Entry | Required | Content |
|---|---|---|
| `manifest.json` | yes | UTF-8 JSON, see 3.2 |
| `journal.jsonl` | yes | Exact bytes of the session journal |
| `claims.json` | yes | The claims report (same object as `session.claims`) |
| `README.txt` | no | Human explanation |
| `objects/<sha256>` | no | Stored blobs, file name = SHA-256 of content |

### 3.2 `manifest.json`

```json
{
  "format": "witness.bundle/0.1",
  "createdAt": 1700000000200,
  "witness": "0.1.0",
  "sessionId": "20261230-111855-0d33",
  "session": { "schema": "witness.session/0.1", "id": "…", "command": ["bash","agent.sh"], "display": "bash agent.sh", "exitCode": 0, "startedAt": 0, "endedAt": 0, "durationMs": 0, "changes": [], "claims": {}, "verify": {} },
  "verify": { "alg": "ed25519", "keyFingerprint": "…16 hex…", "pubkey": "-----BEGIN PUBLIC KEY-----\n…", "sig": "base64", "journalSha256": "…", "head": "…", "events": 7 },
  "journalSha256": "…",
  "objects": ["<sha256>", "…"],
  "objectsOmitted": ["<sha256>", "…"],
  "note": "…"
}
```

- `session` is the full `session.json` summary; `verify` is copied from it.
- `objects` lists the hashes of every `objects/<hash>` entry present; `objectsOmitted` lists referenced hashes not included because of the bundle size cap (default 24 MB).
- `keyFingerprint = first 16 hex chars of SHA-256(pubkey PEM)`.

### 3.3 Verification of a bundle

1. Read the ZIP; `manifest.json`, `journal.jsonl`, `claims.json` MUST exist and parse.
2. `manifest.format === "witness.bundle/0.1"`.
3. Run journal verification (2.5 steps 1–4) on `journal.jsonl`.
4. `journalSha256(journal bytes)` MUST equal `manifest.journalSha256` **and** `manifest.verify.journalSha256`.
5. Ed25519 verify `manifest.verify.sig` over the raw `journal.jsonl` bytes with `manifest.verify.pubkey`.
6. `manifest.verify.head === journal head` and `manifest.session.verify.head === journal head`.
7. Every `objects/<hash>` entry MUST hash to `<hash>`.
8. Every hash in `manifest.objects` MUST be present; missing → fail. Extra objects not listed are permitted but reported.
9. `claims.json` MUST agree with `manifest.session.claims` on `overall` and claim count (implementations may compare more).
10. Export the signer fingerprint; the verifier is expected to pin it out-of-band.

### 3.4 Trust statement (normative)

A valid bundle proves: the journal is internally consistent and intact since signing, the objects match their hashes, and the holder of `verify.pubkey` signed this exact journal. It does **not** by itself prove who that key belongs to, that the recording was complete, or that the signer was uncompromised. Consumers MUST treat `keyFingerprint` as an identity to be pinned.

---

## 4. Session summary (`session.json`, non-normative)

Pretty-printed JSON, derived from the journal + snapshots; safe to delete and rebuild except for the `verify` block (which is the signature record). Fields: `schema` (`witness.session/0.1`), `id`, `label`, `command`, `display`, `cwd`, `startedAt`, `endedAt`, `durationMs`, `exitCode`, `signal`, `witness`, `platform`, `arch`, `node`, `pty`, `truncated`, `stats`, `changes` (with hunks), `claims` (method `heuristic-v1`), `verify`.

**Conformance note:** `claims`, `changes` (mtimes/flags), `stats` and `claims` inside `session.json` are convenience summaries, not signed inputs. Verdicts MUST be recomputed from journal events (`output`, `fs.change`, `session.end`); the reference CLI does this and refuses records that fail verification unless `--force` is given.

Session ids are `YYYYMMDD-HHMMSS-<4 hex>` in local time.

---

## 5. Versioning

- `witness.session/0.1`, `witness.bundle/0.1` may change additively before 1.0.
- Verifiers MUST accept unknown optional fields and unknown event types.
- Changing canonicalization, field meanings, or the hash input requires a new format version.
- Test vectors are normative and MUST be updated with any hash-affecting change.
