// 평행세계 실험: 원래 마을은 그대로 두고, 바꾼 조건만 다르다
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { CONDITIONS, Lab, METRICS, simulate, type Condition, type Job, type Line } from '../src/parallel.ts';
import { DAY } from '../src/sim/time.ts';
import { advance, clone, createWorld, now, worldHash } from '../src/sim/world.ts';

const base = createWorld('a', Date.UTC(2026, 11, 24, 15) / 1000);
advance(base, 20 * DAY, () => {});
const go = (condition: Condition, run = 0, days = 60): { line: Line; job: Job } => { const job = { id: 'x', world: clone(base), condition, run, days, step: 5 }; return { line: simulate(job).line, job }; };

test('바꾸지 않은 세계는 원래 마을이 규칙대로 흘러간 모습과 같다', () => {
  const w = clone(base); w.mind = false; advance(w, 60 * DAY, () => {});
  assert.equal(worldHash(go('natural').job.world), worldHash(w));
  assert.deepEqual(go('natural').line, go('natural').line);
  assert.notDeepEqual(go('natural', 1).line.series, go('natural').line.series);
});

test('조건은 저마다 정한 것만 바꾸고 끝까지 지켜진다', () => {
  const empty = go('empty'); assert.ok(empty.line.series.people.slice(0).every((n) => n === 0) && empty.line.series.price.every((n) => n === null)); assert.equal(empty.job.world.people.length, 0);
  const foxless = go('foxless', 0, 90); assert.ok(foxless.line.series.fox.slice(1).every((n) => n === 0));
  const dry = go('drought'); assert.ok(dry.job.world.eco.wet < 0.1 && !['rain', 'snow', 'storm'].includes(dry.job.world.weather.kind));
  const rich = go('rich'); assert.ok(rich.job.world.people.every((p) => p.money > 500_000 || !base.people.some((x) => x.id === p.id)), '그날 막 이사 온 사람은 아직 받지 못했다');
  assert.equal(go('bloom').line.series.flower[0]! - go('natural').line.series.flower[0]!, 30);
});

test('실험은 원래 마을을 건드리지 않고, 끝난 기록만 남긴다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aonami-')), lab = new Lab(dir), hash = worldHash(base);
  const x = lab.start(base, 1000, 12, ['drought'], 2, 2);
  assert.throws(() => lab.start(base, 1001, 12, ['empty']));
  while (x.state === 'running') { await new Promise((r) => setTimeout(r, 50)); assert.ok(x.progress >= 0 && x.progress <= 1); }
  assert.equal(x.state, 'done'); assert.equal(x.results.length, 4); assert.equal(x.from, now(base)); assert.equal(worldHash(base), hash);
  const saved = new Lab(dir).get('1000')!; assert.deepEqual(saved.results.map((r) => r.condition).sort(), ['drought', 'drought', 'natural', 'natural']);
  for (const r of saved.results) for (const k of Object.keys(METRICS)) assert.equal(r.line.series[k as keyof typeof METRICS].length, 13);
  // 도중에 멈추면 아무것도 남지 않는다
  const y = lab.start(base, 2000, 3650, Object.keys(CONDITIONS) as Condition[], 1, 2); lab.stop();
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(y.state, 'failed'); assert.deepEqual(readdirSync(dir), ['1000.json']); assert.equal(lab.busy, false);
  rmSync(dir, { recursive: true });
});
