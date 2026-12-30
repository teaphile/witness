// Verification for local sessions and portable proof bundles.
import fs from 'node:fs';
import path from 'node:path';
import { readJournal, verifyChain } from './journal.mjs';
import { paths, readJson, resolveSession, getObject, hasObject, writeJson } from './store.mjs';
import { verifySignature, sha256Hex, formatBytes, truncate } from './util.mjs';
import { writeZip, readZip } from './zip.mjs';
import { VERSION } from './util.mjs';

const BUNDLE_FORMAT = 'witness.bundle/0.1';
export const MAX_BUNDLE_OBJECT_BYTES = 24 * 1024 * 1024;

/** Verify a local session directory: journal chain, signature, object hashes, summary consistency. */
export function verifySession(home, idOrRef) {
  const id = resolveSession(home, idOrRef);
  const sp = paths(home, id);
  const checks = [];
  const errors = [];
  const session = readJson(sp.session);
  if (!session) errors.push('session.json is missing or unreadable');

  let raw = Buffer.alloc(0);
  let jr = { events: [], parseErrors: [] };
  if (fs.existsSync(sp.journal)) {
    raw = fs.readFileSync(sp.journal);
    jr = readJournal(sp.journal);
  } else {
    errors.push('journal.jsonl is missing');
  }
  for (const pe of jr.parseErrors) errors.push(`journal line ${pe.line} is not valid JSON: ${pe.error}`);

  const chain = verifyChain(jr.events);
  checks.push({
    name: 'journal hash chain',
    ok: chain.ok && jr.parseErrors.length === 0,
    detail: chain.ok ? `${chain.count} events linked; head ${chain.head.slice(0, 16)}…` : chain.error.reason,
  });
  if (!chain.ok) errors.push('journal chain: ' + chain.error.reason);

  const digest = sha256Hex(raw);
  const v = session?.verify;
  const digestOk = !!v && v.journalSha256 === digest;
  checks.push({ name: 'journal digest', ok: digestOk, detail: digestOk ? digest.slice(0, 16) + '…' : 'journal bytes do not match session.json' });
  if (!digestOk) errors.push('journal digest mismatch (journal.jsonl edited, truncated or replaced)');

  const sigOk = !!v && typeof v.pubkey === 'string' && typeof v.sig === 'string' && verifySignature(v.pubkey, raw, v.sig);
  checks.push({ name: 'ed25519 checkpoint signature', ok: sigOk, detail: sigOk ? `signer ${v.keyFingerprint}` : 'signature invalid or missing' });
  if (!sigOk) errors.push('ed25519 signature invalid (journal or signature changed; or wrong signer key)');

  const headOk = !!v && chain.ok && v.head === chain.head;
  checks.push({ name: 'summary matches chain', ok: headOk && !!session && session.verify.events === jr.events.length, detail: headOk ? 'session.json head/event count match the journal' : 'session.json head or event count does not match the journal' });
  if (!headOk) errors.push('session.json does not match the journal head');

  // Objects referenced by snapshot manifests that were supposed to be stored.
  const before = readJson(sp.before);
  const after = readJson(sp.after);
  const expected = new Set();
  for (const snap of [before, after]) {
    for (const f of Object.values(snap?.files || {})) if (f.blob && f.hash) expected.add(f.hash);
  }
  let blobsOk = 0, blobsBad = 0;
  for (const h of expected) {
    if (!hasObject(home, h)) { blobsBad++; errors.push(`object missing: ${h.slice(0, 16)}…`); continue; }
    try {
      if (sha256Hex(getObject(home, h)) !== h) { blobsBad++; errors.push(`object hash mismatch: ${h.slice(0, 16)}…`); }
      else blobsOk++;
    } catch (e) { blobsBad++; errors.push(`object unreadable: ${h.slice(0, 16)}…`); }
  }
  checks.push({ name: 'content-addressed blobs', ok: blobsBad === 0, detail: `${blobsOk} blobs match their sha256 (${blobsBad} bad)` });
  if (expected.size === 0) checks[checks.length - 1].detail = 'no stored blobs referenced';

  return {
    ok: errors.length === 0,
    kind: 'session',
    id,
    checks,
    errors,
    keyFingerprint: v?.keyFingerprint || null,
    events: jr.events.length,
    head: chain.ok ? chain.head : null,
    note: 'Self-signed by the local Witness key. Compare the key fingerprint out-of-band to pin the signer.',
  };
}

function bundleManifest(session, verify, rawJournal) {
  return {
    format: BUNDLE_FORMAT,
    createdAt: Date.now(),
    witness: VERSION,
    sessionId: session.id,
    session,
    verify,
    journalSha256: sha256Hex(rawJournal),
    note: 'Verify offline: witness verify proof.witness (or drag into the browser verifier). Chain + signature + object hashes are checked; you should still pin the signer fingerprint out-of-band.',
  };
}

/** Create a portable .witness proof bundle (a plain ZIP) for a session. */
export function createBundle(home, idOrRef, outFile, { maxObjectBytes = MAX_BUNDLE_OBJECT_BYTES } = {}) {
  const id = resolveSession(home, idOrRef);
  const sp = paths(home, id);
  const session = readJson(sp.session);
  if (!session) throw new Error(`session ${id} has no session.json`);
  const rawJournal = fs.readFileSync(sp.journal);

  // Objects worth carrying: before/after content of changed files that still exist in the store.
  const wanted = new Set();
  for (const c of session.changes || []) {
    for (const h of [c.beforeHash, c.afterHash]) if (h && hasObject(home, h)) wanted.add(h);
  }
  const objects = [];
  const omitted = [];
  let used = 0;
  for (const h of [...wanted].sort()) {
    const buf = getObject(home, h);
    if (used + buf.length > maxObjectBytes && objects.length > 0) { omitted.push(h); continue; }
    objects.push({ name: `objects/${h}`, data: buf });
    used += buf.length;
  }

  const manifest = bundleManifest(session, session.verify, rawJournal);
  manifest.objects = objects.map((o) => o.name.replace(/^objects\//, ''));
  manifest.objectsOmitted = omitted;

  const entries = [
    { name: 'manifest.json', data: JSON.stringify(manifest, null, 2) + '\n' },
    { name: 'journal.jsonl', data: rawJournal },
    { name: 'claims.json', data: JSON.stringify(session.claims, null, 2) + '\n' },
    { name: 'README.txt', data: bundleReadme(session, manifest) },
    ...objects,
  ];
  const zip = writeZip(entries);
  const out = path.resolve(outFile || path.join(sp.dir, 'proof.witness'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, zip);
  return { path: out, bytes: zip.length, objects: objects.length, omitted: omitted.length, manifest: { format: BUNDLE_FORMAT, sessionId: id } };
}

function bundleReadme(session, manifest) {
  const c = session.claims || {};
  const lines = [
    'WITNESS PROOF BUNDLE',
    '====================',
    `format:    ${manifest.format}`,
    `session:   ${session.id}`,
    `command:   ${session.display}`,
    `started:   ${new Date(session.startedAt).toISOString()}`,
    `duration:  ${session.durationMs}ms`,
    `exit code: ${session.exitCode}`,
    `claims:    ${c.overall} (${(c.claims || []).length} claim(s))`,
    `signer:    ed25519 key fingerprint ${session.verify?.keyFingerprint}`,
    '',
    'VERIFY OFFLINE',
    '  npx witness-agent verify proof.witness',
    '  (or: node bin/witness.mjs verify proof.witness)',
    '',
    'WHAT IS INSIDE',
    '  manifest.json   session summary, signer public key, signature, journal digest',
    '  journal.jsonl   append-only hash-chained event log (source of truth)',
    '  claims.json     claims extracted from the agent output + verdicts + evidence',
    '  objects/<sha256> content-addressed before/after blobs for changed files',
    '',
    'WHAT A VALID BUNDLE PROVES',
    '  - the journal has not been edited, reordered or truncated since it was signed',
    '  - the attached objects match their sha256 names',
    '  - the signer key (fingerprint above) signed this exact journal',
    '',
    'WHAT IT DOES NOT PROVE (read docs/THREAT-MODEL.md)',
    '  - that the signer key belongs to who you think (pin the fingerprint out-of-band)',
    '  - that a same-user root agent could not have re-signed a new journal (use isolation/cosigner)',
    '  - that every action outside the recorded process/workspace was captured',
    '  - that "replay" re-executes anything: it is a faithful record, not a simulation',
    '',
  ];
  return lines.join('\n');
}

/** Verify a portable bundle file (ZIP) offline. */
export function verifyBundle(file) {
  const checks = [];
  const errors = [];
  let entries;
  try {
    entries = readZip(fs.readFileSync(file));
  } catch (e) {
    return { ok: false, kind: 'bundle', file: path.resolve(file), checks: [{ name: 'zip container', ok: false, detail: String(e.message || e) }], errors: ['cannot read bundle: ' + (e.message || e)] };
  }
  const map = new Map(entries.map((e) => [e.name, e.data]));
  const need = ['manifest.json', 'journal.jsonl', 'claims.json'];
  const missing = need.filter((n) => !map.has(n));
  if (missing.length) {
    errors.push('bundle missing entries: ' + missing.join(', '));
    return { ok: false, kind: 'bundle', file: path.resolve(file), checks: [{ name: 'bundle entries', ok: false, detail: 'missing ' + missing.join(', ') }], errors };
  }
  let manifest;
  try { manifest = JSON.parse(map.get('manifest.json').toString('utf8')); } catch (e) { errors.push('manifest.json is not valid JSON'); manifest = {}; }
  checks.push({ name: 'bundle format', ok: manifest.format === BUNDLE_FORMAT, detail: manifest.format === BUNDLE_FORMAT ? manifest.format : `unexpected format: ${manifest.format}` });
  if (manifest.format !== BUNDLE_FORMAT) errors.push('unsupported bundle format: ' + manifest.format);

  const rawJournal = map.get('journal.jsonl');
  const journalText = rawJournal.toString('utf8');
  const events = [];
  let parseBad = 0;
  for (const line of journalText.split('\n')) {
    if (!line.trim()) continue;
    try { events.push(JSON.parse(line)); } catch { parseBad++; }
  }
  if (parseBad) errors.push(`${parseBad} journal line(s) are not valid JSON`);
  const chain = verifyChain(events);
  checks.push({ name: 'journal hash chain', ok: chain.ok && parseBad === 0, detail: chain.ok ? `${chain.count} events linked; head ${chain.head.slice(0, 16)}…` : chain.error.reason });
  if (!chain.ok) errors.push('journal chain: ' + chain.error.reason);

  const digest = sha256Hex(rawJournal);
  const digestOk = manifest.journalSha256 === digest && manifest.verify?.journalSha256 === digest;
  checks.push({ name: 'journal digest', ok: digestOk, detail: digestOk ? digest.slice(0, 16) + '…' : 'journal bytes do not match manifest digest' });
  if (!digestOk) errors.push('journal digest mismatch (bundle was modified)');

  const sigOk = !!manifest.verify && verifySignature(manifest.verify.pubkey, rawJournal, manifest.verify.sig);
  checks.push({ name: 'ed25519 checkpoint signature', ok: sigOk, detail: sigOk ? `signer ${manifest.verify.keyFingerprint}` : 'signature invalid' });
  if (!sigOk) errors.push('ed25519 signature invalid');

  const headOk = chain.ok && manifest.verify?.head === chain.head && manifest.session?.verify?.head === chain.head;
  checks.push({ name: 'manifest matches journal', ok: headOk, detail: headOk ? 'session summary matches the journal head' : 'manifest head does not match the journal' });
  if (!headOk) errors.push('manifest does not match the journal head');

  // objects
  const objectEntries = entries.filter((e) => e.name.startsWith('objects/'));
  let objOk = 0, objBad = 0;
  const present = new Set();
  for (const o of objectEntries) {
    const h = o.name.slice('objects/'.length);
    present.add(h);
    if (sha256Hex(o.data) !== h) { objBad++; errors.push(`object ${h.slice(0, 16)}… does not match its hash`); } else objOk++;
  }
  checks.push({ name: 'content-addressed objects', ok: objBad === 0, detail: `${objOk} objects match their sha256 (${objBad} bad)` });
  const listed = new Set(manifest.objects || []);
  const listedMissing = [...listed].filter((h) => !present.has(h));
  if (listedMissing.length) { errors.push(`${listedMissing.length} listed object(s) missing from bundle`); checks.push({ name: 'object list', ok: false, detail: `${listedMissing.length} listed objects missing` }); }
  else checks.push({ name: 'object list', ok: true, detail: `${listed.size} listed object(s) present${(manifest.objectsOmitted || []).length ? `; ${manifest.objectsOmitted.length} omitted (size cap)` : ''}` });

  // claims.json matches the session summary inside the manifest
  let claimsOk = false;
  try {
    const claimsFile = JSON.parse(map.get('claims.json').toString('utf8'));
    claimsOk = claimsFile.overall === manifest.session?.claims?.overall && (claimsFile.claims || []).length === (manifest.session?.claims?.claims || []).length;
  } catch { /* ignore */ }
  checks.push({ name: 'claims match summary', ok: claimsOk, detail: claimsOk ? 'claims.json agrees with manifest session summary' : 'claims.json disagrees with the manifest' });
  if (!claimsOk) errors.push('claims.json does not match the manifest summary');

  return {
    ok: errors.length === 0,
    kind: 'bundle',
    file: path.resolve(file),
    sessionId: manifest.sessionId || manifest.session?.id || null,
    command: manifest.session?.display || null,
    overall: manifest.session?.claims?.overall || null,
    claims: manifest.session?.claims?.claims || [],
    signer: manifest.verify?.keyFingerprint || null,
    checks,
    errors,
    note: 'Valid means: chain, digest, signature and objects are intact. Pin the signer fingerprint out-of-band to trust who signed it.',
  };
}

export { BUNDLE_FORMAT };
