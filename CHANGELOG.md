# Changelog

All notable changes to Witness are documented here. Format loosely follows Keep a Changelog; versions follow SemVer (0.x = draft formats).

## [Unreleased]

### Added
- Five more lie-corpus scenarios (15 total): jest failure claim, cargo stale, node:test backed, vitest narrowed, full-pass→edit→narrow rerun.
- Static landing page (`docs/index.html`) for GitHub Pages.

### Changed
- `witness claims` now verifies record integrity first and re-evaluates verdicts from journal events only; editing `session.json` cannot flip a verdict. `prove` and `undo` refuse tampered records unless `--force`; `replay` warns. JSON outputs include `integrity`.
- README: demo GIF, landing-page link, updated validation numbers.

### Fixed
- Action smoke-tested in CI via `uses: ./`.

## [0.1.0] — 2026-12-30

First working release: the agent black box + honesty layer.

### Added
- `witness run -- <command>`: records stdout/stderr, exit code, before/after workspace snapshots, content-addressed blobs, line diffs, hash-chained journal, Ed25519 checkpoint signature. Auto-PTY via `script(1)` on TTYs.
- `witness claims [id] [--strict]`: claim extraction + test-runner detection (pytest, jest, vitest, node:test/TAP, cargo, go, mocha, unittest, dotnet, rspec, phpunit, failure markers) → verdicts `BACKED`, `STALE`, `NARROWED`, `CONTRADICTED`, `NO_PROOF`, `UNVERIFIED`, `NO_CLAIMS` with confidence, reason and evidence; flags test/CI files touched.
- `witness replay [id] [--open]`: single-file offline replay page with terminal playback, diffs, claims cards, journal table and in-browser SHA-256 chain verification.
- `witness prove [id]` / `witness verify <session|bundle>`: portable `witness.bundle/0.1` ZIP with manifest, journal, claims, objects, public key and signature; verification runs 8 checks (format, chain, digest, signature, manifest head, objects, object list, claims consistency).
- `witness undo [id] [--yes] [--dry-run]`: restores modified/deleted files, removes created files, safety backup, path-escape and blob-hash guards.
- `witness mcp`: read-only MCP stdio server (`witness_list_sessions`, `witness_get_report`, `witness_get_claims`, `witness_verify`, `witness_replay_path`).
- `witness list | show | summary --markdown | demo | help | version`.
- GitHub Action (`action.yml`) with strict mode, job-summary report and bundle verification.
- `skills/witness/SKILL.md`, `AGENTS.md`, `docs/` (WHY, VALIDATION, CLAIMS, SPEC, THREAT-MODEL, ARCHITECTURE, COMPARISON, ROADMAP), `README.md`, `README.hi.md`.
- Lie-corpus benchmark with 15 scenarios (`npm run bench`, 15/15) and 44 unit/integration tests (`npm test`).
- Zero runtime dependencies; Node.js ≥ 20.
