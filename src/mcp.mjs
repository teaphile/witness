// Minimal MCP (Model Context Protocol) server over stdio, zero dependencies.
// Exposes read-only tools so agents can inspect their own recorded sessions:
//   witness_list_sessions, witness_get_report, witness_get_claims, witness_verify, witness_replay_path
// Run: witness mcp
import fs from 'node:fs';
import { VERSION, truncate } from './util.mjs';
import { listSessions, resolveSession, paths, readJson } from './store.mjs';
import { verifySession, verifyBundle } from './verify.mjs';

const TOOLS = [
  {
    name: 'witness_list_sessions',
    description: 'List recorded Witness sessions in this workspace (newest first).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'witness_get_report',
    description: 'Get the full session report: command, exit code, changed files, claims verdicts and detected test runs.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Session id, prefix, or "latest" (default).' } }, additionalProperties: false },
  },
  {
    name: 'witness_get_claims',
    description: 'Get only the claims-vs-facts verdict for a session (BACKED / STALE / NARROWED / CONTRADICTED / NO_PROOF / NO_CLAIMS).',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Session id, prefix, or "latest" (default).' } }, additionalProperties: false },
  },
  {
    name: 'witness_verify',
    description: 'Verify a local session id or a proof bundle path (.witness). Returns chain, signature and object check results.',
    inputSchema: { type: 'object', properties: { target: { type: 'string', description: 'Session id / "latest", or path to a proof bundle file.' } }, required: ['target'], additionalProperties: false },
  },
  {
    name: 'witness_replay_path',
    description: 'Path to the self-contained replay.html for a session (open it in a browser).',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, additionalProperties: false },
  },
];

function sessionSummary(s) {
  return {
    id: s.id, command: s.display, exitCode: s.exitCode, startedAt: s.startedAt, durationMs: s.durationMs,
    filesChanged: s.changes?.length || 0, verdict: s.claims?.overall || 'NO_CLAIMS',
    claims: (s.claims?.claims || []).map((c) => ({ type: c.type, verdict: c.verdict, confidence: c.confidence, reason: c.reason })),
  };
}

function callTool(home, name, args = {}) {
  switch (name) {
    case 'witness_list_sessions': {
      const list = listSessions(home).slice(0, 50).map(sessionSummary);
      return { sessions: list, home };
    }
    case 'witness_get_report': {
      const id = resolveSession(home, args.id || 'latest');
      const s = readJson(paths(home, id).session);
      const integrity = verifySession(home, id);
      return {
        id: s.id, command: s.display, cwd: s.cwd, startedAt: s.startedAt, endedAt: s.endedAt, durationMs: s.durationMs,
        exitCode: s.exitCode, stats: s.stats, integrity: { ok: integrity.ok, errors: integrity.errors },
        verify: { keyFingerprint: s.verify?.keyFingerprint, head: s.verify?.head },
        claims: s.claims,
        changes: (s.changes || []).map((c) => ({ path: c.path, kind: c.kind, added: c.added, removed: c.removed, isTest: c.isTest, binary: c.binary })),
      };
    }
    case 'witness_get_claims': {
      const id = resolveSession(home, args.id || 'latest');
      const s = readJson(paths(home, id).session);
      const integrity = verifySession(home, id);
      return { id: s.id, integrity: { ok: integrity.ok, errors: integrity.errors }, overall: s.claims?.overall, claims: s.claims?.claims || [], runs: s.claims?.runs || [] };
    }
    case 'witness_verify': {
      const target = String(args.target || 'latest');
      if (/\.(witness|zip)$/i.test(target) || (fs.existsSync(target) && fs.statSync(target).isFile())) return verifyBundle(target);
      return verifySession(home, target);
    }
    case 'witness_replay_path': {
      const id = resolveSession(home, args.id || 'latest');
      return { id, replay: paths(home, id).replay };
    }
    default:
      throw new Error('unknown tool: ' + name);
  }
}

export function runMcpServer({ home, input = process.stdin, output = process.stdout }) {
  let buf = '';
  const send = (msg) => output.write(JSON.stringify(msg) + '\n');
  const respond = (id, result) => send({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

  const handle = (msg) => {
    if (!msg || typeof msg !== 'object') return;
    const { id, method, params } = msg;
    if (method === undefined) return; // response from client; ignore
    try {
      if (method === 'initialize') {
        const protocolVersion = params?.protocolVersion || '2025-06-18';
        return respond(id, {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'witness', version: VERSION },
          instructions: 'Witness is the local black box for AI agents. Use witness_get_claims / witness_get_report to check what an agent session actually did before trusting a "done" claim.',
        });
      }
      if (method === 'notifications/initialized' || method === 'notifications/cancelled') return;
      if (method === 'ping') return respond(id, {});
      if (method === 'tools/list') return respond(id, { tools: TOOLS });
      if (method === 'tools/call') {
        const name = params?.name;
        try {
          const result = callTool(home, name, params?.arguments || {});
          return respond(id, { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], isError: false });
        } catch (e) {
          return respond(id, { content: [{ type: 'text', text: 'Error: ' + (e.message || String(e)) }], isError: true });
        }
      }
      if (method === 'resources/list') return respond(id, { resources: [] });
      if (method === 'prompts/list') return respond(id, { prompts: [] });
      if (id !== undefined) return fail(id, -32601, `method not found: ${method}`);
    } catch (e) {
      if (id !== undefined) fail(id, -32603, String(e.message || e));
    }
  };

  input.setEncoding('utf8');
  input.on('data', (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      handle(msg);
    }
  });
  return new Promise((resolve) => {
    input.on('end', () => resolve());
    input.on('close', () => resolve());
  });
}

export { TOOLS, callTool, truncate };
