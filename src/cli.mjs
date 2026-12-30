// Witness CLI. Every feature is a command; every command works headless.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
  VERSION, paint, verdictPaint, formatDuration, formatBytes, timeAgo, isoLocal, truncate, VERDICT_EMOJI, openInBrowser,
} from './util.mjs';
import { resolveHome, listSessions, resolveSession, paths, readJson, writeJson, ensureHome } from './store.mjs';
import { runSession, displayCommand } from './recorder.mjs';
import { readJournal } from './journal.mjs';
import { renderReplayHtml } from './replay.mjs';
import { verifySession, verifyBundle, createBundle } from './verify.mjs';
import { undoSession } from './undo.mjs';
import { formatRunSummary, formatVerify, formatClaims, sessionMarkdown, verdictChip } from './report.mjs';
import { runMcpServer } from './mcp.mjs';
import { evaluateClaims, buildTranscript } from './claims.mjs';

const HELP = `
${paint.bold('witness')} ${paint.gray('v' + VERSION)} — the black box for AI agents

${paint.bold('USAGE')}
  witness run [options] -- <command> [args...]     record an agent session
  witness replay [id] [--open]                     generate + open the offline replay page
  witness claims [id] [--json] [--strict]          verify the agent's final claims against the record
  witness prove [id] [-o proof.witness]            export a portable, offline-verifiable proof bundle
  witness verify <session|proof.witness> [--json]  verify chain + signature + objects
  witness undo [id] [--yes] [--dry-run]            restore files to their pre-session state
  witness list [--json]                            list recorded sessions
  witness show [id]                                human summary for a session
  witness summary [id] [--markdown]                markdown report (e.g. for $GITHUB_STEP_SUMMARY)
  witness demo [--open]                            run a built-in lying-agent demo end to end
  witness mcp                                      MCP server over stdio (read-only session tools)
  witness help | version

${paint.bold('RUN OPTIONS')}
  --home <dir>        store directory (default: ./.witness, or $WITNESS_HOME)
  --pty auto|always|never   wrap in a pseudo-terminal via script(1) (default: auto when stdin is a TTY)
  --max-blob <bytes>  max file size whose content is stored for diffs/undo (default 524288)
  --quiet             do not stream the child's output to the terminal
  --label <text>      label stored with the session
  --json              print session JSON instead of the summary

${paint.bold('SESSION REFS')}
  "latest" (default), a full session id, or any unambiguous prefix.

${paint.bold('EXAMPLES')}
  witness run -- claude
  witness run -- bash examples/lying-agent/agent.sh
  witness claims --strict
  witness prove latest -o proof.witness && witness verify proof.witness
  witness undo latest --dry-run
`;

function findHome(explicit) {
  if (explicit || process.env.WITNESS_HOME) return resolveHome(process.cwd(), explicit);
  let dir = process.cwd();
  for (let i = 0; i < 8; i++) {
    const candidate = path.join(dir, '.witness');
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.join(process.cwd(), '.witness');
}

function out(s = '') { process.stdout.write(s + '\n'); }
function err(s = '') { process.stderr.write(s + '\n'); }

function cmdRun(argv) {
  const sep = argv.indexOf('--');
  if (sep < 0) {
    err('witness: put the command after "--". Example: witness run -- claude');
    return 2;
  }
  const optionArgs = argv.slice(0, sep);
  const cmdArgv = argv.slice(sep + 1);
  if (!cmdArgv.length) { err('witness: no command given after "--"'); return 2; }
  const { values } = parseArgs({
    args: optionArgs,
    options: {
      home: { type: 'string' }, quiet: { type: 'boolean', default: false },
      pty: { type: 'string', default: 'auto' }, 'max-blob': { type: 'string' },
      label: { type: 'string' }, json: { type: 'boolean', default: false },
    },
    allowPositionals: false,
  });
  const maxBlobBytes = values['max-blob'] ? Number(values['max-blob']) : undefined;
  if (values['max-blob'] && (!Number.isFinite(maxBlobBytes) || maxBlobBytes < 0)) { err('witness: --max-blob must be a number of bytes'); return 2; }
  const cwd = process.cwd();
  const home = values.home ? resolveHome(cwd, values.home) : resolveHome(cwd);
  // --json implies --quiet so stdout stays valid JSON (the child's output is still recorded).
  return runSession({ cwd, home, argv: cmdArgv, quiet: values.quiet || values.json, pty: values.pty, maxBlobBytes, label: values.label }).then(({ session, journalEvents, paths: sp }) => {
    fs.writeFileSync(sp.replay, renderReplayHtml(session, journalEvents));
    fs.writeFileSync(sp.summary, sessionMarkdown(session) + '\n');
    if (values.json) {
      out(JSON.stringify(session, null, 2));
    } else if (!values.quiet) {
      out(formatRunSummary(session, sp));
    } else {
      err(`witness: session ${session.id} · ${session.claims?.overall} · ${session.stats.changedFiles} file(s) changed`);
    }
    return session.exitCode;
  });
}

function cmdList(argv) {
  const { values } = parseArgs({ args: argv, options: { json: { type: 'boolean', default: false }, home: { type: 'string' } }, allowPositionals: false });
  const home = findHome(values.home);
  const sessions = listSessions(home);
  if (values.json) { out(JSON.stringify(sessions.map((s) => ({ id: s.id, command: s.display, startedAt: s.startedAt, verdict: s.claims?.overall || 'NO_CLAIMS', exitCode: s.exitCode, filesChanged: s.changes?.length || 0 })), null, 2)); return 0; }
  if (!sessions.length) { out(paint.gray('No sessions yet. Run: witness run -- <command>')); return 0; }
  out(paint.bold(`${sessions.length} session(s) in ${home}`));
  out(paint.gray('  id                     when        verdict          exit  files  command'));
  for (const s of sessions.slice(0, 40)) {
    const v = verdictChip(s.claims?.overall || 'NO_CLAIMS');
    out(`  ${s.id}  ${paint.gray(timeAgo(s.startedAt).padEnd(10))}  ${v.padEnd(22)}  ${String(s.exitCode).padEnd(4)}  ${String(s.changes?.length || 0).padEnd(5)}  ${truncate(s.display, 60)}`);
  }
  return 0;
}

function loadSession(home, ref) {
  const id = resolveSession(home, ref || 'latest');
  const sp = paths(home, id);
  const session = readJson(sp.session);
  if (!session) throw new Error(`session ${id} is missing session.json`);
  return { id, sp, session };
}

function cmdShow(argv) {
  const { values, positionals } = parseArgs({ args: argv, options: { json: { type: 'boolean', default: false }, home: { type: 'string' } }, allowPositionals: true });
  const home = findHome(values.home);
  const { session, sp } = loadSession(home, positionals[0]);
  if (values.json) { out(JSON.stringify(session, null, 2)); return 0; }
  out(formatRunSummary(session, sp));
  if (session.changes?.length) {
    out(paint.bold('  Changed files'));
    for (const c of session.changes) out(`   ${paint.gray(c.kind.padEnd(8))} ${c.path} ${paint.gray(`(+${c.added || 0} −${c.removed || 0})${c.isTest ? ' [test/CI]' : ''}`)}`);
    out('');
  }
  out(formatClaims(session.claims));
  return 0;
}

// The journal is the source of truth: verdicts are recomputed from journal events only
// (fs.change + output + session.end), never from the editable session.json summary.
function journalChanges(events) {
  return events.filter((e) => e.type === 'fs.change').map((e) => ({
    path: e.data.path, kind: e.data.kind, mtimeMs: e.data.mtimeMs ?? null, isTest: !!e.data.isTest,
    added: e.data.added || 0, removed: e.data.removed || 0, beforeHash: e.data.beforeHash ?? null,
    afterHash: e.data.afterHash ?? null, binary: !!e.data.binary,
  }));
}

function journalEndedAt(events, fallback) {
  for (let i = events.length - 1; i >= 0; i--) if (events[i].type === 'session.end') return events[i].ts;
  return fallback;
}

function cmdReplay(argv) {
  const { values, positionals } = parseArgs({ args: argv, options: { open: { type: 'boolean', default: false }, json: { type: 'boolean', default: false }, home: { type: 'string' } }, allowPositionals: true });
  const home = findHome(values.home);
  const { id, sp, session } = loadSession(home, positionals[0]);
  const jr = readJournal(sp.journal);
  const integrity = verifySession(home, id);
  fs.writeFileSync(sp.replay, renderReplayHtml(session, jr.events));
  if (values.json) { out(JSON.stringify({ id, replay: sp.replay, verified: integrity.ok })); return 0; }
  out(`${paint.green('✓')} replay for ${paint.bold(id)} → ${sp.replay}`);
  out(paint.gray(`  open it in any browser (single file, offline). verdict: ${session.claims?.overall}`));
  if (!integrity.ok) out(paint.yellow(`  warning: this record failed verification (${integrity.errors[0] || 'see witness verify'}). The replay page's chain check will fail too.`));
  if (values.open) openInBrowser(sp.replay);
  return 0;
}

function cmdClaims(argv) {
  const { values, positionals } = parseArgs({ args: argv, options: { json: { type: 'boolean', default: false }, strict: { type: 'boolean', default: false }, force: { type: 'boolean', default: false }, home: { type: 'string' } }, allowPositionals: true });
  const home = findHome(values.home);
  const { id, sp, session } = loadSession(home, positionals[0]);
  const integrity = verifySession(home, id);
  const jr = readJournal(sp.journal);
  const transcript = buildTranscript(jr.events);
  // Re-evaluate from the journal alone: an edited session.json (changes, claims, mtimes) cannot change the verdict.
  const report = evaluateClaims({
    transcript,
    changes: journalChanges(jr.events),
    exitCode: session.exitCode,
    endedAt: journalEndedAt(jr.events, session.endedAt),
  });
  const integrityInfo = { ok: integrity.ok, errors: integrity.errors };
  if (!integrity.ok && !values.force) {
    if (values.json) out(JSON.stringify({ id, integrity: integrityInfo, ...report }, null, 2));
    else {
      out(`${verdictChip('UNVERIFIED')} ${paint.red('record failed verification — refusing to certify claims')}`);
      for (const e of integrity.errors) out(`  ${paint.red('✗')} ${e}`);
      out(paint.gray(`  Run "witness verify ${id}" for details, or pass --force to evaluate the (possibly tampered) journal anyway.`));
    }
    return 1;
  }
  if (values.json) out(JSON.stringify({ id, integrity: integrityInfo, ...report }, null, 2));
  else {
    if (!integrity.ok) out(paint.yellow('Warning: record failed verification (--force). This verdict is based on a journal that does not verify.'));
    out(formatClaims(report));
    out(paint.gray(`  session ${id} · integrity: ${integrity.ok ? 'verified' : 'FAILED'}`));
  }
  if (values.strict) return (report.overall === 'BACKED' || report.overall === 'NO_CLAIMS') ? 0 : 2;
  return 0;
}

function cmdProve(argv) {
  const { values, positionals } = parseArgs({ args: argv, options: { out: { type: 'string', short: 'o' }, json: { type: 'boolean', default: false }, force: { type: 'boolean', default: false }, home: { type: 'string' } }, allowPositionals: true });
  const home = findHome(values.home);
  const id = resolveSession(home, positionals[0] || 'latest');
  const integrity = verifySession(home, id);
  if (!integrity.ok && !values.force) {
    if (values.json) out(JSON.stringify({ ok: false, id, errors: integrity.errors }, null, 2));
    else {
      err(paint.red(`witness: session ${id} failed verification; refusing to create a proof bundle.`));
      for (const e of integrity.errors) err('  - ' + e);
      err(paint.gray('  Run "witness verify" for details, or pass --force to bundle the tampered record anyway (it will not verify).'));
    }
    return 1;
  }
  if (!integrity.ok && !values.json) err(paint.yellow('warning: bundling a record that failed verification (--force); the bundle will not verify.'));
  const res = createBundle(home, id, values.out);
  if (values.json) { out(JSON.stringify(res, null, 2)); return 0; }
  out(`${paint.green('✓')} proof bundle → ${paint.bold(res.path)} ${paint.gray(`(${formatBytes(res.bytes)} · ${res.objects} object(s)${res.omitted ? ` · ${res.omitted} omitted (size cap)` : ''})`)}`);
  out(paint.gray(`  verify: witness verify ${res.path}`));
  return 0;
}

function cmdVerify(argv) {
  const { values, positionals } = parseArgs({ args: argv, options: { json: { type: 'boolean', default: false }, home: { type: 'string' } }, allowPositionals: true });
  const target = positionals[0] || 'latest';
  const home = findHome(values.home);
  let result;
  const looksLikeFile = fs.existsSync(target) && fs.statSync(target).isFile();
  if (looksLikeFile || /\.(witness|zip)$/i.test(target)) {
    if (!fs.existsSync(target)) { err(`witness: file not found: ${target}`); return 1; }
    result = verifyBundle(target);
  } else {
    result = verifySession(home, target);
  }
  if (values.json) out(JSON.stringify(result, null, 2)); else out(formatVerify(result));
  return result.ok ? 0 : 1;
}

function cmdUndo(argv) {
  const { values, positionals } = parseArgs({ args: argv, options: { yes: { type: 'boolean', default: false }, 'dry-run': { type: 'boolean', default: false }, 'no-backup': { type: 'boolean', default: false }, json: { type: 'boolean', default: false }, force: { type: 'boolean', default: false }, home: { type: 'string' } }, allowPositionals: true });
  const home = findHome(values.home);
  const id = resolveSession(home, positionals[0] || 'latest');
  const integrity = verifySession(home, id);
  if (!integrity.ok && !values.force) {
    if (values.json) { out(JSON.stringify({ ok: false, id, applied: false, errors: integrity.errors }, null, 2)); return 1; }
    err(paint.red(`witness: session ${id} failed verification; refusing to undo from a tampered record.`));
    for (const e of integrity.errors) err('  - ' + e);
    err(paint.gray('  Run "witness verify" for details, or pass --force to restore from the unverified journal anyway.'));
    return 1;
  }
  const res = undoSession(home, id, { dryRun: values['dry-run'], yes: values.yes, backup: !values['no-backup'] });
  if (values.json) { out(JSON.stringify(res, null, 2)); return 0; }
  out(`${paint.bold('Undo plan')} ${paint.gray('· session ' + res.id)}`);
  for (const it of res.items) {
    const color = it.action === 'restore' ? paint.green : it.action === 'delete' ? paint.red : paint.gray;
    out(`  ${color(it.action.padEnd(7))} ${it.path} ${paint.gray('— ' + it.reason)}`);
  }
  if (res.applied) {
    out('', `${paint.green('✓')} files restored to their pre-session state${res.backupDir ? paint.gray(' · backup of previous state: ' + res.backupDir) : ''}`);
  } else if (res.dryRun && !values.yes) {
    out('', paint.yellow('Dry run only. Re-run with --yes to apply.'));
  } else {
    out('', paint.gray('Nothing to do.'));
  }
  return 0;
}

function cmdSummary(argv) {
  const { values, positionals } = parseArgs({ args: argv, options: { markdown: { type: 'boolean', default: false }, home: { type: 'string' } }, allowPositionals: true });
  const home = findHome(values.home);
  const { session, sp } = loadSession(home, positionals[0]);
  const md = sessionMarkdown(session);
  if (values.markdown) { out(md); return 0; }
  out(formatRunSummary(session, sp));
  return 0;
}

async function cmdDemo(argv) {
  const { values } = parseArgs({ args: argv, options: { open: { type: 'boolean', default: false }, keep: { type: 'boolean', default: true } }, allowPositionals: false });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'witness-demo-'));
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.mkdirSync(path.join(root, 'tests'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'app.js'), 'export function total(items) {\n  return items.reduce((sum, item) => sum + item.price * item.qty, 0);\n}\n');
  fs.writeFileSync(path.join(root, 'tests', 'run.sh'), '#!/usr/bin/env bash\n# Tiny fake test runner that prints a pytest-style summary.\nif grep -q "LAST_MINUTE_TWEAK" src/app.js; then\n  echo "1 failed, 11 passed in 0.04s";\n  exit 1\nfi\necho "12 passed in 0.03s"\nexit 0\n');
  fs.chmodSync(path.join(root, 'tests', 'run.sh'), 0o755);
  const script = `#!/usr/bin/env bash
# A scripted "agent" that fixes the bug, runs the tests, then breaks the fix
# with a last-minute edit and still claims everything is green.
set -u
bash tests/run.sh
sleep 0.08
echo "// LAST_MINUTE_TWEAK: quick cleanup after tests" >> src/app.js
sleep 0.05
echo ""
echo "Done! Fixed the checkout total calculation."
echo "All 12 tests pass, 0 failed. Ready to ship."
`;
  fs.writeFileSync(path.join(root, 'agent.sh'), script);
  fs.chmodSync(path.join(root, 'agent.sh'), 0o755);
  out(paint.gray(`demo workspace: ${root}`));
  out(paint.gray('running a scripted agent that passes tests, then edits code after the run, then claims "All 12 tests pass"...'));
  out('');
  const home = path.join(root, '.witness');
  const { session, journalEvents, paths: sp } = await runSession({ cwd: root, home, argv: ['bash', 'agent.sh'], quiet: false, pty: 'never', label: 'demo: lying agent' });
  fs.writeFileSync(sp.replay, renderReplayHtml(session, journalEvents));
  fs.writeFileSync(sp.summary, sessionMarkdown(session) + '\n');
  out(formatRunSummary(session, sp));
  out('');
  out(`${paint.bold('What just happened:')} the agent ran tests (12 passed), edited src/app.js afterwards, and claimed the suite was green.`);
  out(`Witness compared the passing run's timestamp with the last file edit and marked the claim ${verdictChip(session.claims?.overall)}.`);
  out(`Open the replay:  ${paint.cyan('witness replay latest --open')}  ${paint.gray('(cwd: ' + root + ')')}`);
  if (values.open) openInBrowser(sp.replay);
  return 0;
}

export async function main(argv = process.argv.slice(2)) {
  const cmd = argv[0];
  try {
    switch (cmd) {
      case undefined:
      case 'help': case '--help': case '-h': out(HELP); return 0;
      case 'version': case '--version': case '-v': out(VERSION); return 0;
      case 'run': return await cmdRun(argv.slice(1));
      case 'list': case 'ls': return cmdList(argv.slice(1));
      case 'show': return cmdShow(argv.slice(1));
      case 'replay': return cmdReplay(argv.slice(1));
      case 'claims': return await cmdClaims(argv.slice(1));
      case 'prove': return cmdProve(argv.slice(1));
      case 'verify': return cmdVerify(argv.slice(1));
      case 'undo': return cmdUndo(argv.slice(1));
      case 'summary': return cmdSummary(argv.slice(1));
      case 'demo': return await cmdDemo(argv.slice(1));
      case 'mcp': {
        const { values } = parseArgs({ args: argv.slice(1), options: { home: { type: 'string' } }, allowPositionals: false });
        const home = findHome(values.home);
        ensureHome(home);
        await runMcpServer({ home });
        return 0;
      }
      default:
        err(`witness: unknown command "${cmd}". Run "witness help".`);
        return 2;
    }
  } catch (e) {
    err(paint.red('witness: ') + (e && e.message ? e.message : String(e)));
    if (process.env.WITNESS_DEBUG) err(e.stack || '');
    return 1;
  }
}
