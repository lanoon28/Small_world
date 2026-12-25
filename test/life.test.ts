import assert from 'node:assert/strict';
import { test } from 'node:test';
import { places } from '../src/sim/map.ts';
import { residents } from '../src/sim/residents.ts';
import { ageOf, away, info, self } from '../src/sim/roles.ts';
import { DAY, HOUR } from '../src/sim/time.ts';
import type { World, WorldEvent } from '../src/sim/types.ts';
import { advance, createWorld } from '../src/sim/world.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000;
const DAYS = 120;
const runs = ['a', 'b', 'c'].map((seed) => {
  const w = createWorld(seed, EPOCH), events: WorldEvent[] = [], minutes: { t: number; w: World }[] = [];
  const asleep: Record<string, number> = {}, here: Record<string, number> = {}, worst: Record<string, number> = {};
  for (let i = 0; i < DAYS * 144; i++) {
    advance(w, 600, (e) => events.push(e));
    for (const p of w.people) {
      if (away(w, p.id)) continue;
      here[p.id] = (here[p.id] ?? 0) + 10;
      if (p.action?.kind === 'sleep' && !p.goal) asleep[p.id] = (asleep[p.id] ?? 0) + 10;
      if (i > 3 * 144) worst[p.id] = Math.max(worst[p.id] ?? 0, p.hunger);
      assert.ok(p.money >= 0, `${p.id} 돈이 음수`);
      for (const n of [p.hunger, p.fatigue, p.boredom, p.lonely]) assert.ok(n >= 0 && n <= 100);
    }
  }
  return { seed, w, events, asleep, here, worst, minutes };
});

test('LLM 없이 120일을 살아도 모두 충분히 자고 먹는다', () => {
  // 마을에 있던 날만 센다. 열흘이 안 되면 재지 않는다
  for (const r of runs) for (const { id } of r.w.people) {
    const days = r.here[id]! / 1440;
    assert.ok(residents.some((x) => x.id === id) || r.events.some((e) => e.actor === id && ['moved', 'returned', 'birth'].includes(e.type)));
    if (days < 10 || ageOf(r.w, id) < 6) continue; // 아기는 하루의 반을 잔다
    const hours = r.asleep[id]! / 60 / days;
    assert.ok(hours > 6.5 && hours < 9.5, `${r.seed} ${id} 하루 ${hours}시간 수면`);
    assert.ok(r.worst[id]! < 97, `${r.seed} ${id} 배고픔 ${r.worst[id]}`);
  }
});

test('돈은 기록된 수입과 지출만큼만 변한다', () => {
  for (const r of runs) for (const p of r.w.people) {
    // 바깥땅에 살다 돌아온 사람은 들고 온 돈에서부터 센다
    const back = r.events.findLast((e) => e.type === 'returned' && e.actor === p.id), since = back?.seq ?? 0, all = r.events.filter((e) => e.seq > since), mine = all.filter((e) => e.actor === p.id);
    const add = (list: WorldEvent[], key: string) => list.reduce((n, e) => n + Number(e.data?.[key] ?? 0), 0), sum = (key: string) => add(mine.filter((e) => !e.data?.by), key);
    const kin = add(all.filter((e) => e.type === 'passed' && String(e.data!.heirs).split(',').includes(p.id)), 'each') - add(all.filter((e) => e.data?.by === p.id), 'cost');
    assert.equal(p.money, (back ? Number(back.data!.money) : info(r.w, p.id).money) + sum('pay') - sum('cost') - sum('put') - sum('given') + kin + all.filter((e) => (e.type === 'aid' || e.type === 'fed') && e.other === p.id).reduce((n, e) => n + Number(e.data!.given), 0), `${r.seed} ${p.id}`);
  }
});

test('모든 원인은 먼저 일어난 실제 사건이다', () => {
  for (const r of runs) {
    r.events.forEach((e, i) => assert.equal(e.seq, i + 1));
    for (const e of r.events) if (e.cause !== null) assert.ok(e.cause > 0 && e.cause < e.seq, `${e.seq} ← ${e.cause}`);
  }
});

test('약속은 지켜지거나 어긋나거나 취소되고, 만났다면 둘 다 그 자리에 있었다', () => {
  for (const r of runs) {
    const promises = r.events.filter((e) => e.type === 'promise');
    const ends = r.events.filter((e) => ['met', 'broken', 'cancelled'].includes(e.type));
    assert.equal(promises.length, ends.length + r.w.appointments.length);
    assert.ok(ends.some((e) => e.type === 'met') && ends.some((e) => e.type === 'broken') && ends.some((e) => e.type === 'cancelled'), r.seed);
    const where = new Map<string, string>();
    for (const e of r.events) {
      if (e.type === 'arrive' || e.type === 'activity') where.set(e.actor, e.place);
      if (e.type === 'depart') where.delete(e.actor);
      if (e.type === 'met') for (const id of [e.actor, e.other!]) assert.equal(where.get(id), e.place, `${r.seed} ${e.seq} ${id}`);
    }
  }
});

test('비가 오면 바깥 나들이가 줄고, 밖에서 일하는 사람은 쉰다', () => {
  let wet = 0, dry = 0, wetOut = 0, dryOut = 0;
  for (const r of runs) {
    let kind = 'clear';
    for (const e of r.events) {
      if (e.type === 'weather') kind = String(e.data!.kind);
      if (e.type !== 'depart' || e.cause !== null) continue;
      const out = Number(places[e.place]!.outdoor && !(self(r.w, e.actor) ?? info(r.w, e.actor)).blocks.some((b) => b.activity === e.activity));
      if (kind === 'rain' || kind === 'storm') { wet++; wetOut += out; } else { dry++; dryOut += out; }
    }
    for (const e of r.events.filter((x) => x.type === 'skipped')) assert.match(e.reason, /비|눈|폭풍/);
  }
  assert.ok(wet > 200);
  assert.ok(wetOut / wet < (dryOut / dry) * 0.4, `${wetOut / wet} / ${dryOut / dry}`);
});

test('가게는 일하는 사람이 있을 때만 손님을 받는다', () => {
  for (const r of runs) {
    let open = false;
    for (const e of r.events) {
      if (e.actor === 'aoi') {
        if (e.type === 'depart') open = false;
        if (e.type === 'arrive' || e.type === 'activity') open = e.place === 'cafe' && (e.activity === '카페 근무' || e.activity === '추가 근무');
      } else if (e.place === 'cafe' && e.data?.cost) assert.ok(open, `${r.seed} ${e.seq}`);
    }
  }
});

test('일한 시간만큼만 번다', () => {
  for (const r of runs) for (const e of r.events.filter((x) => x.type === 'paid')) {
    const start = r.events[e.cause! - 1]!;
    assert.equal(start.actor, e.actor);
    assert.ok(Number(e.data!.hours) <= (e.at - start.at) / HOUR + 0.06);
  }
});
