# Security policy

Witness is a trust tool, so bypasses of its guarantees matter more than ordinary bugs.

## What counts as a security issue

A **silent bypass** of a guarantee in [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md) §4, for example:

- Editing, deleting, reordering or inserting a journal event / blob / manifest field so that `witness verify` still reports `VERIFIED`.
- Making a bundle whose claims disagree with the journal, while `verify` passes.
- Causing the replay HTML to execute injected script or make network requests.
- Path traversal in `witness undo` outside the recorded workspace root.
- A way to make `witness claims` report `BACKED` when the record shows no passing run after the last edit (a *false BACKED* on a recorded session).

## What is not a security issue (by design in v0.1)

- A same-user agent rewriting `.witness/`, reading `.witness/keys/` or forging mtimes — v0.1 is documented as not defending against that. See Threat model §3.
- A bundle signed with a different key verifying as internally consistent (pin the fingerprint).
- Heuristic claim extraction missing an unusual phrase (`NO_CLAIMS`). False verdicts are still important *bugs* — open an issue.
- Secrets being captured because the agent printed them or the workspace contained them (use `.witnessignore`; redaction is roadmap).
- Replay not re-executing anything (by design).

## How to report

Please use GitHub's private vulnerability reporting on this repository (Security → Report a vulnerability), or email the maintainer listed on the GitHub profile. Do not open a public issue for a bypass.

Include: affected version/commit, exact reproduction (files, commands), expected vs actual output, and whether you are willing to be credited.

We aim to acknowledge within 72 hours and to publish a fix and write-up (with credit) once users can update.

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x | yes (current) |
