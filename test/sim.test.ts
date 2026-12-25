import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildings, cost, places, routesTo, W } from '../src/sim/map.ts';
import { random } from '../src/sim/rng.ts';
import { DAY, HOUR, sun, weekday, planDay } from '../src/sim/time.ts';
import { advance, clone, createWorld, worldHash, type WorldEvent } from '../src/sim/world.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15, 0, 0) / 1000; // 12월 25일 0시(일본)
const run = (seed: string, days: number) => { const w = createWorld(seed, EPOCH); advance(w, days * DAY); return w; };
const history = (seed: string) => { const ev: WorldEvent[] = []; advance(createWorld(seed, EPOCH), 30 * DAY, (e) => ev.push(e)); return ev; };

test('같은 시드는 같은 30일을, 다른 시드는 다른 30일을 만든다', () => {
  assert.equal(worldHash(run('a', 30)), worldHash(run('a', 30)));
  assert.deepEqual(history('a'), history('a'));
  assert.notDeepEqual(history('a'), history('b'));
});

test('한 번에 진행하든 잘게 나눠 저장하며 진행하든 같다', () => {
  let w = createWorld('a', EPOCH);
  const events: WorldEvent[] = [];
  for (let left = 5 * DAY, i = 0; left > 0; i++) {
    const n = Math.min(left, 1 + ((i * 7919) % 1500));
    advance(w, n, (e) => events.push(e));
    w = JSON.parse(JSON.stringify(w));
    left -= n;
  }
  const whole: WorldEvent[] = [];
  const ref = createWorld('a', EPOCH);
  advance(ref, 5 * DAY, (e) => whole.push(e));
  assert.equal(worldHash(w), worldHash(ref));
  assert.deepEqual(events, whole);
});

test('다른 시스템이 난수를 더 써도 주민의 하루는 그대로다', () => {
  const a = createWorld('a', EPOCH), b = clone(a);
  for (let i = 0; i < 1000; i++) random(b.rng, b.seed, 'flowers');
  advance(a, 10 * DAY); advance(b, 10 * DAY);
  assert.deepEqual(a.people, b.people);
});

test('복제본을 진행해도 원본은 바뀌지 않는다', () => {
  const a = run('a', 2), before = worldHash(a), b = clone(a);
  advance(b, DAY);
  assert.equal(worldHash(a), before);
  advance(a, DAY);
  assert.equal(worldHash(a), worldHash(b));
});

test('모든 장소는 서로 걸어서 갈 수 있다', () => {
  for (const b of buildings) assert.ok(cost[b.door[1] * W + b.door[0]], `${b.id} 문 앞이 막힘`);
  for (const to of Object.keys(places)) {
    const { next } = routesTo(to);
    for (const from of Object.values(places)) {
      let c = from.y * W + from.x, steps = 0;
      const goal = places[to]!.y * W + places[to]!.x;
      while (c !== goal) { c = next[c]!; assert.ok(c >= 0 && cost[c] && ++steps < 500, `${from.id} → ${to}`); }
    }
  }
});

test('30일 동안 막힌 칸을 밟거나 순간이동하지 않는다', () => {
  const w = createWorld('a', EPOCH);
  for (let i = 0; i < 30 * DAY; i++) {
    const before = w.people.map((p) => [p.x, p.y] as const);
    advance(w, 1);
    for (const [k, p] of w.people.entries()) {
      if (!cost[p.y * W + p.x]) assert.fail(`${p.id} 막힌 칸`);
      if (Math.abs(p.x - before[k]![0]) + Math.abs(p.y - before[k]![1]) > 1) assert.fail(`${p.id} 순간이동`);
    }
  }
});

test('요일과 해 뜨는 시각', () => {
  assert.equal(weekday(planDay(EPOCH + 12 * HOUR)), 5); // 금요일
  const near = (a: number, h: number, m: number) => assert.ok(Math.abs(a - (h * HOUR + m * 60)) < 6 * 60, `${a / HOUR}`);
  const winter = sun(EPOCH), summer = sun(Date.UTC(2026, 5, 21, 3) / 1000);
  near(winter.rise, 6, 48); near(winter.set, 16, 33);
  near(summer.rise, 4, 27); near(summer.set, 18, 59);
});
