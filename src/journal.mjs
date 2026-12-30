// Append-only, hash-chained event journal (journal.jsonl).
// Each event: { seq, ts, type, data, prev, hash }
// hash = sha256(prev + "\n" + canonical({seq, ts, type, data}))
import fs from 'node:fs';
import path from 'node:path';
import { GENESIS, canonicalize, sha256Hex } from './util.mjs';

export function eventHash(prev, body) {
  return sha256Hex(prev + '\n' + canonicalize(body));
}

export class Journal {
  constructor(file, events = []) {
    this.file = file;
    this.events = events;
  }

  static create(file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '');
    return new Journal(file, []);
  }

  append(type, data, ts = Date.now()) {
    const prev = this.events.length ? this.events[this.events.length - 1].hash : GENESIS;
    const seq = this.events.length + 1;
    const body = { seq, ts, type, data };
    const hash = eventHash(prev, body);
    const ev = { ...body, prev, hash };
    fs.appendFileSync(this.file, JSON.stringify(ev) + '\n');
    this.events.push(ev);
    return ev;
  }

  get head() {
    return this.events.length ? this.events[this.events.length - 1].hash : GENESIS;
  }
}

export function readJournal(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const events = [];
  const parseErrors = [];
  const lines = raw.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    try {
      const ev = JSON.parse(line);
      events.push(ev);
    } catch (e) {
      parseErrors.push({ line: i + 1, error: String(e.message || e) });
    }
  }
  return { events, parseErrors, raw };
}

/** Verify sequence numbers, prev links and hashes of a list of events. */
export function verifyChain(events) {
  if (!Array.isArray(events)) return { ok: false, error: { seq: 0, reason: 'journal has no events array' } };
  if (events.length === 0) return { ok: false, error: { seq: 0, reason: 'journal is empty' } };
  let prev = GENESIS;
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (!ev || typeof ev !== 'object') return { ok: false, error: { seq: i + 1, reason: 'event is not an object' } };
    if (ev.seq !== i + 1) return { ok: false, error: { seq: i + 1, reason: `expected seq ${i + 1}, found ${ev.seq}` } };
    if (ev.prev !== prev) return { ok: false, error: { seq: ev.seq, reason: `prev hash mismatch (chain broken before seq ${ev.seq})` } };
    const expected = eventHash(prev, { seq: ev.seq, ts: ev.ts, type: ev.type, data: ev.data });
    if (ev.hash !== expected) return { ok: false, error: { seq: ev.seq, reason: `hash mismatch at seq ${ev.seq} (event was modified)` } };
    prev = ev.hash;
  }
  return { ok: true, head: prev, count: events.length };
}

export function journalDigest(raw) {
  return sha256Hex(raw);
}
