import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { DAY } from '../src/sim/time.ts';
import { advance, createWorld, worldHash, type WorldEvent } from '../src/sim/world.ts';
import { Store } from '../src/store.ts';

const EPOCH = 1798124400;
const temp = () => join(mkdtempSync(join(tmpdir(), 'aonami-')), 't.db');
const live = (s: Store, id: string, days: number) => {
  const w = s.load(id)!;
  for (let i = 0; i < days; i++) { const ev: WorldEvent[] = []; advance(w, DAY, (e) => ev.push(e)); s.save(id, w, ev); }
  return w;
};

test('저장하고 다시 열면 상태와 사건이 그대로다', () => {
  const path = temp(), a = new Store(path);
  a.create('main', createWorld('a', EPOCH));
  const w = live(a, 'main', 3);
  a.close();
  const b = new Store(path);
  assert.equal(worldHash(b.load('main')!), worldHash(w));
  assert.equal(b.events('main', 1e6).length, w.eventSeq);
  b.close();
});

test('복제한 세계는 따로 흐르고, 같은 시각에는 원본과 같다', () => {
  const s = new Store(':memory:');
  s.create('main', createWorld('a', EPOCH));
  live(s, 'main', 2);
  const before = s.list().find((x) => x.id === 'main')!.hash;
  s.fork('main', 'b');
  const b = live(s, 'b', 5);
  assert.equal(s.list().find((x) => x.id === 'main')!.hash, before);
  assert.equal(worldHash(live(s, 'main', 5)), worldHash(b));
  assert.deepEqual(s.events('main', 1e6), s.events('b', 1e6));
  assert.throws(() => s.fork('main', 'b'));
  s.close();
});

test('마지막 저장본이 손상되면 그 전 저장본에서 똑같이 되살아난다', () => {
  const path = temp(), s = new Store(path);
  s.create('main', createWorld('a', EPOCH));
  const w = live(s, 'main', 4), events = s.events('main', 1e6);
  s.close();
  const raw = new DatabaseSync(path);
  raw.prepare("UPDATE snapshots SET state = replace(state, 'aoi', 'xxx') WHERE tick = ?").run(w.tick);
  raw.close();
  const again = new Store(path), old = again.load('main')!;
  assert.equal(old.tick, w.tick - DAY);
  again.rewindTo('main', old);
  assert.equal(worldHash(live(again, 'main', 1)), worldHash(w));
  assert.deepEqual(again.events('main', 1e6), events);
  again.close();
});
