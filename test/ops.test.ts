import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { backupDay, expired, listBackups, makeBackup, verify } from '../src/backup.ts';
import { GOAL, measure, modelMemory, Ops, streak, usedMemory } from '../src/ops.ts';
import { advance, createWorld, worldHash, type WorldEvent } from '../src/sim/world.ts';
import { Store } from '../src/store.ts';

const T = 1798000000;
const folder = () => mkdtempSync(join(tmpdir(), 'aonami-'));

test('짧은 재시작은 연속 가동을 깨지 않고, 긴 끊김은 깬다', () => {
  const ops = new Ops(join(folder(), 'ops.db'));
  ops.begin(T); ops.beat(T + 100);
  ops.begin(T + 112); // 갑자기 죽고 12초 뒤에 살아남
  let r = ops.report(T + 1000);
  assert.deepEqual([r.since, r.restarts, r.gaps.length, r.reached], [T, 1, 0, false]);
  for (let t = T + 112; t <= T + 1001; t++) ops.tick(t, () => 0);
  ops.tick(T + 5000, () => T + 4999); // Mac이 잠들었다 깸
  ops.tick(T + 5200, () => T + 4999); // 깨어 있는데 멈칫함
  r = ops.report(T + 6000);
  assert.deepEqual(r.gaps.map((g) => [g.kind, g.to - g.from]), [['stall', 200], ['sleep', 3999]]);
  assert.equal(r.since, T + 5200);
  assert.equal(ops.report(T + 5200 + GOAL).reached, true);
  ops.close();
});

test('7일을 채운 기록은 나중에 끊겨도 남는다', () => {
  const gaps = [{ from: T + GOAL + 5, to: T + GOAL + 5000, kind: 'stop' as const }];
  assert.equal(streak(T, gaps, T + GOAL + 6000).longest, GOAL + 5);
  assert.equal(streak(T, gaps, T + GOAL + 6000).since, T + GOAL + 5000);
});

test('메모리 읽기', async () => {
  const vm = 'Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages wired down: 10.\nPages purgeable: 4.\nAnonymous pages: 100.\nPages occupied by compressor: 20.\n';
  assert.equal(usedMemory(vm), 126 * 16384);
  assert.equal(modelMemory(' 100 /a/ollama serve\n 200 /b/llama-server --model x\n 900 /usr/bin/vim ollama.txt\n'), 300 * 1024);
  const s = await measure(T, tmpdir());
  assert.ok(s.used > 1e9 && s.used < 64e9 && s.free > 1e9 && s.server > 1e7);
});

test('백업은 최근 14일과 달마다 하나씩 1년치를 남긴다', () => {
  const names = Array.from({ length: 800 }, (_, i) => `aonami-${new Date((T - i * 86400) * 1000).toISOString().slice(0, 10)}.db`);
  const gone = new Set(expired([...names, 'ops.db'])), kept = names.filter((n) => !gone.has(n));
  assert.ok(names.slice(0, 14).every((n) => kept.includes(n)));
  assert.ok(kept.length >= 24 && kept.length <= 26, String(kept.length));
  assert.ok(!gone.has('ops.db'));
});

test('백업은 켜진 채로 만들고, 열어서 확인하고, 손상되면 거부한다', () => {
  const dir = folder(), store = new Store(join(dir, 'a.db')), w = createWorld('b', T), events: WorldEvent[] = [];
  store.create('main', w);
  advance(w, 86400, (e) => events.push(e));
  store.save('main', w, events);
  const b = makeBackup(store, join(dir, 'b'), T + 86400), path = join(dir, 'b', b.name);
  assert.equal(verify(path), T + 86400);
  assert.equal(b.name, `aonami-${backupDay(T + 86400)}.db`);
  const copy = new Store(path);
  assert.equal(worldHash(copy.load('main')!), worldHash(w));
  assert.equal(copy.events('main', 1e6).length, events.length);
  copy.close(); store.close();
  assert.ok(!readdirSync(join(dir, 'b')).some((n) => n.endsWith('.partial')));
  assert.equal(listBackups(join(dir, 'b')).length, 1);
  const bytes = readFileSync(path); bytes.fill(7, 8192, Math.floor(bytes.length / 2)); writeFileSync(path, bytes);
  assert.throws(() => verify(path));
});
