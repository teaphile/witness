// Human-readable reports: terminal summaries and Markdown (for $GITHUB_STEP_SUMMARY).
import { paint, verdictPaint, VERDICT_EMOJI, formatDuration, isoLocal, truncate } from './util.mjs';

export function verdictChip(verdict) {
  const v = String(verdict || 'NO_CLAIMS').toUpperCase();
  return verdictPaint(v)(`${VERDICT_EMOJI[v] || ''} ${v}`.trim());
}

export function formatRunSummary(session, paths) {
  const c = session.claims || {};
  const lines = [];
  lines.push('');
  lines.push(`${paint.bold('WITNESS')} ${paint.gray('· session ' + session.id)}`);
  lines.push(`  ${paint.gray('command')}  ${session.display}`);
  lines.push(`  ${paint.gray('result')}   exit ${session.exitCode} · ${formatDuration(session.durationMs)} · ${session.stats.changedFiles} file(s) changed (+${session.stats.added} −${session.stats.removed}) · ${session.stats.events} events`);
  lines.push(`  ${paint.gray('verdict')}  ${verdictChip(c.overall)}${c.claims?.length ? paint.gray(' · ' + c.claims.length + ' claim(s)') : ''}`);
  for (const cl of c.claims || []) {
    lines.push(`    ${verdictChip(cl.verdict)} ${paint.gray('[' + cl.confidence + ']')} “${truncate(cl.text, 90)}”`);
    lines.push(`      ${paint.gray(cl.reason)}`);
  }
  if (c.testsTouched?.length) lines.push(`  ${paint.yellow('note')}     test/CI files changed: ${c.testsTouched.slice(0, 4).join(', ')}${c.testsTouched.length > 4 ? '…' : ''}`);
  lines.push('');
  lines.push(`  ${paint.gray('replay')}   ${paint.cyan('witness replay ' + session.id)}`);
  lines.push(`  ${paint.gray('proof')}    ${paint.cyan('witness prove ' + session.id)}  ${paint.gray('(portable, verifiable offline)')}`);
  lines.push(`  ${paint.gray('undo')}     ${paint.cyan('witness undo ' + session.id + ' --yes')}  ${paint.gray('(files only, pre-session state)')}`);
  lines.push('');
  return lines.join('\n');
}

export function formatVerify(result) {
  const out = [];
  const head = result.ok ? paint.green('✓ VERIFIED') : paint.red('✗ NOT VERIFIED');
  out.push('');
  out.push(`${paint.bold('WITNESS VERIFY')} ${paint.gray('· ' + (result.kind || 'session') + ' ' + (result.id || result.file || ''))}`);
  out.push(`  ${head}${result.signer ? paint.gray(' · signer ' + result.signer) : ''}`);
  for (const c of result.checks || []) {
    out.push(`  ${c.ok ? paint.green('✓') : paint.red('✗')} ${c.name}${paint.gray(' — ' + c.detail)}`);
  }
  if (result.errors?.length) {
    out.push('');
    out.push(paint.red('  Problems:'));
    for (const e of result.errors) out.push('   - ' + e);
  }
  if (result.note) out.push('', paint.gray('  ' + result.note));
  out.push('');
  return out.join('\n');
}

export function formatClaims(report) {
  const out = [];
  out.push(`${paint.bold('Claims')} ${paint.gray('(heuristic-v1 · ' + isoLocal(report.generatedAt) + ')')}`);
  if (!report.claims?.length) {
    out.push(`  ${paint.gray('No completion or test-pass claim found at the end of the agent output.')}`);
  }
  for (const c of report.claims || []) {
    out.push(`  ${verdictChip(c.verdict)} ${paint.gray('[' + c.confidence + '] ' + c.type)}`);
    out.push(`    “${truncate(c.text, 140)}”`);
    out.push(`    ${paint.gray(c.reason)}`);
    const e = c.evidence || {};
    if (e.runner) out.push(`    ${paint.gray('evidence:')} ${e.runner} · ${e.passed} passed / ${e.failed} failed${e.total != null ? ' / ' + e.total + ' total' : ''}${e.runAt ? ' at ' + isoLocal(e.runAt) : ''}${e.lastEditAt ? ' · last edit ' + isoLocal(e.lastEditAt) : ''}`);
  }
  if (report.runs?.length) {
    out.push('', paint.gray('  Test runs detected:'));
    for (const r of report.runs) out.push(`   ${paint.gray('·')} ${r.runner.padEnd(12)} ${String(r.passed).padStart(3)} passed, ${String(r.failed).padStart(2)} failed${r.total != null ? ' of ' + r.total : ''}  ${paint.gray('“' + truncate(r.summary, 90) + '”')}`);
  }
  out.push('', `  ${paint.bold('Overall:')} ${verdictChip(report.overall)}`);
  return out.join('\n');
}

export function sessionMarkdown(session) {
  const c = session.claims || { overall: 'NO_CLAIMS', claims: [], runs: [] };
  const L = [];
  L.push(`## ${VERDICT_EMOJI[c.overall] || ''} Witness: **${c.overall}**`);
  L.push('');
  L.push(`\`${session.display.replace(/`/g, '\\`')}\` — exit ${session.exitCode} · ${formatDuration(session.durationMs)} · ${session.stats.changedFiles} file(s) changed (+${session.stats.added} −${session.stats.removed})`);
  L.push('');
  if (c.claims?.length) {
    L.push('| claim | verdict | confidence | why |');
    L.push('|---|---|---|---|');
    for (const cl of c.claims) L.push(`| ${truncate(cl.text, 90).replace(/\|/g, '\\|')} | **${cl.verdict}** | ${cl.confidence} | ${cl.reason.replace(/\|/g, '\\|')} |`);
    L.push('');
  } else {
    L.push('_No test-pass or completion claim was found in the agent output._');
    L.push('');
  }
  if (c.runs?.length) {
    L.push('<details><summary>Test runs detected</summary>');
    L.push('');
    L.push('| runner | passed | failed | total | summary |');
    L.push('|---|---|---|---|---|');
    for (const r of c.runs) L.push(`| ${r.runner} | ${r.passed} | ${r.failed} | ${r.total ?? '—'} | \`${truncate(r.summary, 80).replace(/`/g, "'").replace(/\|/g, '\\|')}\` |`);
    L.push('');
    L.push('</details>');
    L.push('');
  }
  if (session.changes?.length) {
    L.push('<details><summary>Changed files</summary>');
    L.push('');
    for (const ch of session.changes) L.push(`- \`${ch.kind}\` \`${ch.path}\` (+${ch.added || 0} −${ch.removed || 0})${ch.isTest ? ' _(test/CI)_' : ''}`);
    L.push('');
    L.push('</details>');
    L.push('');
  }
  L.push(`Session \`${session.id}\` · verify with \`witness verify ${session.id}\` or export \`witness prove ${session.id}\``);
  L.push('');
  L.push('_Verdicts are heuristic evidence, not a guarantee. See docs/CLAIMS.md and docs/THREAT-MODEL.md._');
  return L.join('\n');
}
