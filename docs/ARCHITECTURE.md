# Architecture

Zero runtime dependencies. Node.js ≥ 20. ESM. Everything is a command; every command works headless.

## 1. Data flow

```
                 ┌─────────────── witness run -- <cmd> ───────────────┐
                 │                                                    │
 workspace ──► snapshot(before) ──► journal(session.start)             │
                 │                       │                            │
                 │                 spawn / PTY (script -0d1)             │
                 │                       │  stdout/stderr chunks       │
                 │                       ├──► terminal (unless --quiet)  │
                 │                       └──► journal(output, ts)        │
                 │                       │                            │
                 │                 command.end (exit, signal, time)    │
                 │                       │                            │
 workspace ──► snapshot(after) ──► diff ──► journal(fs.change × N)     │
                 │                       │                            │
                 │            claims = evaluate(output tail + runs +   │
                 │                     change mtimes + test paths)     │
                 │                       ├──► journal(check.summary)     │
                 │                       └──► journal(session.end)       │
                 │                       │                            │
                 │            sign(ed25519, journal bytes) → session.json
                 └────────────────────────────────────────────────────┘
                                          │
        replay.html (single file) ◄───────┼──────► proof.witness (ZIP) ──► verify
        browser chain verify (SubtleCrypto)│       (journal + claims + objects + pubkey + sig)
                                          ▼
                                 witness mcp (stdio, read-only)
```

## 2. Modules

| File | Responsibility | Notes |
|---|---|---|
| `bin/witness.mjs` | entrypoint | calls `main()` in `src/cli.mjs`, sets exit code |
| `src/cli.mjs` | argument parsing, commands, output | `parseArgs` from `node:util`; `run` manually splits on `--` |
| `src/recorder.mjs` | one session, start to finish | PTY via `script(1)` when stdin/stdout are TTY; otherwise pipes; output capture capped (8 MB default) |
| `src/journal.mjs` | hash chain | `Journal.append`, `readJournal`, `verifyChain`, `eventHash` |
| `src/snapshot.mjs` | workspace state | ignore rules (defaults + `.witnessignore`), sha256, blobs ≤ 512 KB, symlinks skipped, test-path detection |
| `src/diff.mjs` | changes | LCS DP on trimmed middle (bounded 4M cells, fallback replace block), hunks with context 2 (bounded 80 hunks / 1500 lines) |
| `src/claims.mjs` | claims vs facts | `parseRuns` (12 runner families + failure markers), `extractClaims`, `evaluateClaims` |
| `src/verify.mjs` | session + bundle verification, bundle creation | pure functions over files; returns structured checks |
| `src/undo.mjs` | restore files | pre-flight plan, `--yes` gate, safety backup under session dir, path-escape guard, blob hash re-check |
| `src/replay.mjs` | offline HTML report | template + embedded JSON (events once); terminal playback, tabs, in-browser SHA-256 chain check |
| `src/zip.mjs` | stored ZIP writer/reader | no compression, UTF-8 names, CRC32; bundles are real ZIPs |
| `src/mcp.mjs` | MCP stdio server | `initialize`, `tools/list`, `tools/call`; read-only tools |
| `src/report.mjs` | terminal + Markdown reports | used by `show`, `claims`, `summary`, CI action |
| `src/store.mjs` | home dir, sessions, objects | `.witness` layout, `resolveSession`, atomic JSON writes |
| `src/util.mjs` | helpers | canonical JSON, sha256, keys, ANSI stripping, verdict ranking |

## 3. Storage layout

```
.witness/
  keys/ed25519.pem           private signing key, 0600 (generated on first run)
  keys/ed25519.pub.pem
  objects/<2>/<62>           content-addressed blobs (sha256)
  sessions/<id>/
    journal.jsonl            hash-chained events (source of truth)
    session.json             derived summary + verify block (signature, pubkey, digest, head)
    snapshots/before.json    {files: {path: {hash,size,mtimeMs,blob,binary}}}
    snapshots/after.json
    summary.md               GitHub-flavoured Markdown report
    replay.html              single-file offline replay
    proof.witness            created by `witness prove` (default path)
```

`--home <dir>` or `WITNESS_HOME` overrides `.witness`. Commands other than `run` walk up from cwd to find the nearest `.witness`.

## 4. Journal

See [SPEC.md](SPEC.md). Every event is appended synchronously and hashed with the previous hash. Event types: `session.start`, `output`, `output.truncated`, `command.end`, `fs.change`, `check.summary`, `session.end`.

The journal is the source of truth. `session.json` is derived (except the `verify` signature block). `witness claims` verifies the record and then re-evaluates the rules from **journal events only** (output, `fs.change`, `session.end`) — editing `session.json` changes (mtimes, flags, claims) cannot flip a verdict. If verification fails, `claims`, `prove` and `undo` refuse unless `--force` is given; `replay` still renders but warns.

## 5. Snapshots and diff

- Walk the workspace recursively, skipping default build/VCS directories (`.git`, `.witness`, `node_modules`, `target`, `dist`, `.venv`, `__pycache__`, …) and `.witnessignore` globs (`*`, `**`, `?`, trailing `/` for dirs; `!` negation not supported).
- Files ≤ `maxBlobBytes` (512 KB default) are read, hashed and stored as blobs; larger files are streamed for a hash only (no content → no diff/undo for them).
- Everything is captured with a **before** snapshot and an **after** snapshot; there is no live file watcher in v0.1. Changes are computed from the manifests, and diffs from the stored blobs. This keeps the implementation small and deterministic at the cost of memory/time on huge repos (50k file / 100 MB-per-file guards apply).
- Line diff: common prefix/suffix trimmed, LCS DP on the middle (above 4M cells → replace block), hunks with 2 lines of context.

## 6. Claims engine

Pipeline: `buildTranscript(output events)` → `parseRuns(text)` (with offset→timestamp mapping) → `extractClaims(tail)` → `evaluateClaims(transcript, changes, exitCode, endedAt)`.

Rules, timing tolerance, confidence levels and limits are documented in [CLAIMS.md](CLAIMS.md). The engine is pure: given a transcript, changes and timestamps it returns the same report. That is why it is unit-testable and why `witness claims` can re-judge old sessions.

## 7. Replay page

`renderReplayHtml(session, events)` produces one self-contained HTML file:

- no network requests, no external fonts/scripts;
- terminal playback with a scrubber over output chunks; stderr coloured; ANSI stripped for display only;
- diff viewer from `session.changes` hunks;
- claims cards with verdict, confidence, reason and evidence;
- journal table and **in-browser chain verification** using `crypto.subtle.digest('SHA-256')` over the exact hashed bodies;
- session JSON is embedded once; `<` is escaped to `\u003c` in the embedded JSON to prevent script breakout.

The HTML is untrusted-input safe: every session string is escaped before insertion (`esc()`), including file paths, terminal output and claims.

## 8. Proof bundles

`createBundle` writes a stored-entry ZIP with `manifest.json`, `journal.jsonl`, `claims.json`, `README.txt` and `objects/<sha256>` for referenced blobs (default cap 24 MB; overflow hashes go to `objectsOmitted`). `verifyBundle` re-checks chain, digest, signature, manifest head, object hashes/list and claims consistency. Format details in [SPEC.md](SPEC.md).

## 9. MCP server

`witness mcp` reads JSON-RPC 2.0 lines on stdin and writes responses on stdout. Tools are read-only: `witness_list_sessions`, `witness_get_report`, `witness_get_claims`, `witness_verify`, `witness_replay_path`. No mutation, no shell. Unknown methods return `-32601`.

## 10. Extension points (current and planned)

- **Test runners:** add patterns to `parseRuns` in `src/claims.mjs` + a test in `test/claims.test.mjs` + a lie-corpus scenario if it changes a verdict.
- **Ignore rules:** `.witnessignore` per workspace.
- **Policies / approvals / adapters / checks:** v0.2+ (see [ROADMAP.md](ROADMAP.md)); the journal event model is extensible (verifiers preserve unknown event types).
- **Verifiers in other languages:** implement [SPEC.md](SPEC.md) and pass the test vectors.

## 11. Performance and limits (v0.1)

| Aspect | v0.1 behaviour |
|---|---|
| Workspace size | Full hash walk before and after. 10k small files ≈ seconds. Guard: 50k files. |
| Large files | > 512 KB: hashed only (no blob, no diff, undo skips them). |
| Output | 8 MB captured per session (`maxOutputBytes`); later output sets `output.truncated`. |
| Windows | Not supported for PTY wrapping; core capture (pipes) and CLI are Node cross-platform but untested on Windows in v0.1. |
| Concurrency | Not designed for parallel sessions writing to the same `.witness` (session dirs are unique; objects are content-addressed, so mostly safe). |
| Encryption | None at rest. |

## 12. Design principles

1. **Zero dependencies.** A trust tool should be auditable in one sitting. Only Node built-ins.
2. **Every feature is a command.** UI is just one rendering of the record; CLI/MCP/JSON outputs are first-class.
3. **Record once, judge many times.** The journal is immutable; verdicts are re-computable.
4. **Never re-execute.** Replay is forensic.
5. **Publish limits.** Every guarantee has a matching "does not prove" line.
6. **Model-agnostic.** Capture at the process/workspace boundary, not in a vendor's hooks.
