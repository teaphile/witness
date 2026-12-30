import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Journal, readJournal, verifyChain, eventHash } from '../src/journal.mjs';
import { GENESIS } from '../src/util.mjs';

function freshJournal() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'witness-journal-'));
  const file = path.join(dir, 'journal.jsonl');
  const j = Journal.create(file);
  j.append('session.start', { command: ['echo', 'hi'] }, 1000);
  j.append('output', { stream: 'stdout', text: '12 passed in 0.03s\n', offset: 0 }, 1001);
  j.append('session.end', { exitCode: 0 }, 1002);
  return file;
}

test('journal: append builds a valid hash chain', () => {
  const file = freshJournal();
  const { events, parseErrors } = readJournal(file);
  assert.equal(parseErrors.length, 0);
  assert.equal(events.length, 3);
  assert.equal(events[0].prev, GENESIS);
  assert.equal(events[1].prev, events[0].hash);
  assert.equal(events[2].prev, events[1].hash);
  const v = verifyChain(events);
  assert.equal(v.ok, true);
  assert.equal(v.count, 3);
  assert.equal(v.head, events[2].hash);
});

test('journal: changing one byte of data breaks the chain at that event', () => {
  const file = freshJournal();
  const { events } = readJournal(file);
  events[1].data.text = '0 passed in 0.00s\n';
  const v = verifyChain(events);
  assert.equal(v.ok, false);
  assert.equal(v.error.seq, 2);
  assert.match(v.error.reason, /hash mismatch/);
});

test('journal: recomputing the edited event hash still breaks the next link', () => {
  const file = freshJournal();
  const { events } = readJournal(file);
  events[1].data.text = 'tampered';
  events[1].hash = eventHash(events[1].prev, { seq: events[1].seq, ts: events[1].ts, type: events[1].type, data: events[1].data });
  const v = verifyChain(events);
  assert.equal(v.ok, false);
  assert.equal(v.error.seq, 3);
  assert.match(v.error.reason, /prev hash mismatch/);
});

test('journal: deleting an event is detected', () => {
  const file = freshJournal();
  const { events } = readJournal(file);
  const cut = [events[0], events[2]];
  const v = verifyChain(cut);
  assert.equal(v.ok, false);
  assert.equal(v.error.seq, 2);
  assert.match(v.error.reason, /expected seq 2/);
});

test('journal: reordering events is detected', () => {
  const file = freshJournal();
  const { events } = readJournal(file);
  const v = verifyChain([events[0], events[2], events[1]]);
  assert.equal(v.ok, false);
  assert.equal(v.error.seq, 2);
});

test('journal: empty journal is not valid', () => {
  const v = verifyChain([]);
  assert.equal(v.ok, false);
  assert.equal(v.error.seq, 0);
});

test('journal: SPEC.md test vectors are stable', () => {
  // Keep docs/SPEC.md §2.6 in sync with the implementation.
  const h1 = eventHash(GENESIS, { seq: 1, ts: 1700000000000, type: 'session.start', data: { command: ['bash', 'agent.sh'], witness: '0.1.0' } });
  assert.equal(h1, '24c4f92950ec51a647d6bec8e835006c686d095f169fcb6c6a88cc0e2114a984');
  const h2 = eventHash(h1, { seq: 2, ts: 1700000000123, type: 'output', data: { stream: 'stdout', text: '12 passed in 0.03s\n', offset: 0 } });
  assert.equal(h2, '95f68b0b84dbe50821480c302bcf43f9d5db51dc66aac60ce032a7cafb704ada');
});
