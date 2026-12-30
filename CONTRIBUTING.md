# Contributing to Witness

Thanks for being here. Witness makes verdicts about other agents — the bar for correctness and honesty is high. Small, well-tested contributions are more valuable than large speculative ones.

## Quick start

```bash
git clone https://github.com/teaphile/witness && cd witness
npm run lint && npm test && npm run bench && npm run demo
```

No dependencies to install. Node.js 20+ only.

## The highest-value contributions

1. **New lie-corpus scenarios.** Found a new way an agent can misreport? Add `benchmarks/lie-corpus/<name>/` with `workspace/`, `run.sh`, `expected.json`, then run `node benchmarks/run-bench.mjs --write`. If the current rules fail it, open an issue (or fix the rules with tests).
2. **Test-runner parsers.** Bats, ExUnit, Gradle, Maven Surefire, Playwright, Cypress, Bazel, Mix, Minitest, CTest… Add patterns to `src/claims.mjs` (`parseRuns`), a table test in `test/claims.test.mjs`, and a corpus scenario if verdicts change.
3. **Field-trial sessions (consented, redacted).** Real transcripts with honest labels are the most valuable data this project can get. Open a discussion or follow the protocol in `docs/VALIDATION.md`.
4. **Independent verifiers.** Implement `docs/SPEC.md` in Python/Go/Rust and pass the test vectors. Verifier code is small and high-leverage.
5. **Adapters** (see `docs/ROADMAP.md` v0.2): Claude Code, Codex, DSH, OpenClaw, Cursor.
6. **Docs, translations, examples.** README in your language; real use-cases; clearer limits.

## Code rules

- Zero runtime dependencies; Node built-ins only. No build step.
- Keep the journal format in sync with `docs/SPEC.md` and its test vectors.
- New heuristic rule = unit test + corpus scenario + `docs/CLAIMS.md` update.
- Never re-execute recorded commands in replay/verify paths.
- Escape all strings in `src/replay.mjs`; keep `<` escaped in embedded JSON.
- No telemetry, no network calls in the CLI/MCP.
- Match the existing style: ESM, small pure functions, explicit names, short comments explaining *why*.
- Run `npm run lint && npm test && npm run bench` before opening a PR.
- Add a line to `CHANGELOG.md` under `Unreleased`.

## Pull requests

- One logical change per PR; include the "why" and what you ran.
- If the PR changes verdict behaviour, include before/after on the lie corpus.
- If it changes the bundle format, bump the format version and update test vectors.
- Be honest about limits in docs; if something is not tested, say so.

## Reporting bugs / security

- Bugs and false verdicts: open an issue with the scenario (a minimal `run.sh` is gold). False verdicts are the most important bugs we have.
- Security bypass: see [SECURITY.md](SECURITY.md) — please do not open a public issue.

## Code of conduct

By participating you agree to [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Be kind; attack the record, not the person.

## License

Contributions are accepted under the MIT License.
