// 마을 시간의 배속: 시계는 끊기지 않고, 껐다 켜도 이어지고, 걷는 동안에는 현실과 같다
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { applyInput } from '../src/sim/inputs.ts';
import { pose } from '../src/sim/pose.ts';
import { DAY } from '../src/sim/time.ts';
import { createWorld, now, worldHash } from '../src/sim/world.ts';
import { Store } from '../src/store.ts';
import { replay } from './replay.ts';
import { kill, ready, start } from './server-process.ts';

test('빨리 흐를수록 고민할 마을 시간을 늘려, 실제로 생각할 틈은 그대로 둔다', () => {
  const span = (speed: number) => { const w = createWorld('a', 1_800_000_000), c = { w, t: now(w), emit: () => {} }; applyInput(w, { kind: 'mind', on: true }, () => {}); if (speed > 1) assert.ok(applyInput(w, { kind: 'pace', speed }, () => {}));
    pose(c, { who: 'aoi', kind: 'leave', ref: 1, place: 'cafe', options: [{ id: 'a', label: '가' }], fallback: 'a', facts: [], minutes: 20 }); return (w.questions[0]!.deadline - w.questions[0]!.asked) / speed; };
  assert.equal(span(1), 1200); for (const s of [30, 60]) assert.ok(span(s) >= 40, `${s}배에서 ${span(s)}초`);
});

test('배속을 바꾸면 그 자리에서 빨라지고, 껐다 켜도 이어지고, 입력만으로 다시 살 수 있다', { timeout: 60000 }, async () => {
  const db = join(mkdtempSync(join(tmpdir(), 'aonami-')), 'p.db'), epoch = Math.floor(Date.now() / 1000) - 100, env = { AONAMI_DB: db, AONAMI_SEED: 'pace', AONAMI_EPOCH: String(epoch), AONAMI_SAVE_SEC: '1', PORT: '4394' }, base = 'http://127.0.0.1:4394';
  const set = (body: object) => fetch(`${base}/api/pace`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), at = () => { const s = new Store(db), w = s.load('main')!; s.close(); return now(w); };
  let p = await start(env); await ready(p); await sleep(1200);
  assert.ok(Math.abs(at() - Date.now() / 1000) < 4, '처음에는 현실과 같은 시각');
  assert.equal((await set({ speed: 7 })).status, 400); assert.equal((await set({ speed: 60 })).status, 200);
  const from = at(), t0 = Date.now(); await sleep(3000); await kill(p, 'SIGTERM');
  const gone = at() - from, real = (Date.now() - t0) / 1000; assert.ok(gone > real * 40 && gone < real * 75 + 120, `${real}초에 ${gone}초`);
  const left = at(), t1 = Date.now(); await sleep(1000); p = await start(env); await ready(p); await sleep(500);
  // 걷는 동안에는 천천히
  assert.equal((await fetch(`${base}/api/guest`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ do: 'come', name: '손님' }) })).status, 200);
  await sleep(1500); const slow = at(), off = (Date.now() - t1) / 1000; assert.ok(slow >= left && slow - left < off * 60 + 60 && slow - left > 60, `꺼진 동안도 배속대로 흐름 ${slow - left}`);
  await sleep(2200); assert.ok(at() - slow < 6, '주민 모드에서는 현실과 같은 속도'); await kill(p, 'SIGTERM');
  const s = new Store(db), w = s.load('main')!, again = replay(createWorld('pace', epoch), s.inputs('main'), w.tick);
  assert.equal(worldHash(again.w), worldHash(w)); s.close();
});

test('오래된 일상만 솎아 내고 큰일과 대화는 남긴다', () => {
  const s = new Store(join(mkdtempSync(join(tmpdir(), 'aonami-')), 't.db')), w = createWorld('a', 1_800_000_000); s.create('main', w);
  const e = (seq: number, type: 'arrive' | 'wedding' | 'activity', at: number, activity = '산책') => ({ seq, at, type, actor: 'aoi', other: null, place: 'cafe', activity, reason: '', cause: null, data: null });
  for (let d = 1; d <= 200; d++) { w.tick = d * DAY; s.save('main', w, d === 1 ? [e(1, 'arrive', now(w)), e(2, 'wedding', now(w)), e(3, 'activity', now(w), '수면')] : d === 199 ? [e(4, 'arrive', now(w))] : [], [], d === 1 ? { kind: 'diary', seq: 3, at: now(w), model: 'm', who: 'aoi', other: null, body: { text: 'a', note: 'b' } } : null); }
  assert.deepEqual(s.events('main', 10).map((x) => x.seq), [4, 3, 2]); assert.equal(s.load('main')!.tick, 200 * DAY); s.close();
});
