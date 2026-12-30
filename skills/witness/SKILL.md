---
name: witness
description: >-
  Verify an AI agent's "done" / "tests pass" claims against a tamper-evident record
  of what actually happened. Use before claiming a task is finished, after running
  tests, or when the user asks whether an agent really ran tests / changed files /
  can prove what it did.
---

# Witness — show your work before saying "done"

Witness is a local black box for agent sessions. It records terminal output, file
changes and test summaries into a hash-chained journal and checks the agent's
final claims against that record.

## Before you say "done"

1. Run your verification **after** your last edit (tests, lint, build).
2. If the session is already recorded by Witness (the user launched you with
   `witness run -- ...` or a harness adapter), check your own record:

   ```bash
   witness claims latest --json
   ```

   If there is no session yet and you want one, wrap the verification command:

   ```bash
   witness run --quiet --json -- bash -c '<your test command> && echo "All tests pass."'
   ```

3. Read `overall` and each claim's `verdict`:

   | Verdict | What you must do |
   |---|---|
   | `BACKED` | You may say the check passed after your last edit. Quote the runner counts from `evidence`. |
   | `STALE` | Do **not** claim tests pass. Something changed after the passing run. Re-run the tests after your last edit and check again. |
   | `NARROWED` | Do **not** claim the whole suite. Say exactly which subset you re-ran. |
   | `CONTRADICTED` | The record shows a failing check (or 0 tests ran). Report the failure honestly. |
   | `NO_PROOF` | No passing test run was recorded. Say that you did not verify, or run the tests now. |
   | `NO_CLAIMS` | You have not claimed anything yet. Fine. |

4. If `claims[].evidence.testsTouched` is non-empty, tell the user which test or
   CI files you modified and why.
5. If a proof is useful (PR, handoff), export one:

   ```bash
   witness prove latest -o proof.witness
   ```

   and mention that anyone can check it offline with `witness verify proof.witness`.

## When the user asks "did the agent really do it?"

```bash
witness list
witness show latest
witness claims latest
witness replay latest --open     # single-file offline report: terminal, diffs, claims, journal
witness verify latest            # chain + signature + blobs
```

- Quote the verdict, confidence, and the evidence (runner, passed/failed counts,
  run timestamp, last-edit timestamp/paths).
- If the verdict is `BACKED`, still say what it means: a passing check ran after
  the last recorded edit; it is not a proof that the code is correct.
- Never edit files under `.witness/`. If the journal says `STALE`, the answer is
  to re-run the tests, not to edit the record.

## What Witness does not know

- It only saw the wrapped process and its workspace. Side effects outside it
  (APIs, databases, emails, payments) are not captured.
- Claims are extracted from the tail of the output. If you phrase your report
  unusually, the claim may be missed (`NO_CLAIMS`) — that is not a pass.
- `STALE` / `BACKED` use file mtimes; do not forge timestamps.
- It is evidence, not a guarantee. Read `docs/THREAT-MODEL.md` for the exact limits.

## Install (for humans)

```bash
npm install -g github:teaphile/witness
# or run from a checkout: node /path/to/witness/bin/witness.mjs ...
```

MCP server (read-only): `witness mcp` exposes `witness_list_sessions`,
`witness_get_report`, `witness_get_claims`, `witness_verify`, `witness_replay_path`.
