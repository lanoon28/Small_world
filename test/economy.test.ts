import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ready, projectOf } from '../src/sim/town.ts';
import { newcomers } from '../src/sim/residents.ts';
import { roleOf } from '../src/sim/roles.ts';
import { applyInput } from '../src/sim/inputs.ts';
import { DAY } from '../src/sim/time.ts';
import type { World, WorldEvent } from '../src/sim/types.ts';
import { advance, createWorld, now, RULES_VERSION, upgrade } from '../src/sim/world.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000, DAYS = 200;
const wealth = (w: World) => w.people.reduce((n, p) => n + p.money, 0) + (w.guest?.money ?? 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;
const runs = ['a', 'c'].map((seed) => {
  const w = createWorld(seed, EPOCH), events: WorldEvent[] = [], lost: string[] = [], wrong: string[] = [];
  let whole = wealth(w);
  for (let h = 0; h < DAYS * 24; h++) {
    advance(w, 3600, (e) => {
      events.push(e);
      if (e.type === 'moved') whole += Number(e.data!.money);
      if (['depart', 'arrive', 'activity'].includes(e.type) && e.place && !ready(w, e.place) && !(roleOf(w, e.actor) === 'riku' && w.town.plan?.id === e.place)) wrong.push(`${e.actor} → ${e.place}`);
    });
    if (wealth(w) !== whole) { lost.push(`${h}시간째 ${wealth(w) - whole}(10원)`); whole = wealth(w); }
    for (const x of [...Object.values(w.market.till), ...Object.values(w.market.stock)]) assert.ok(x >= 0, `${seed} ${h}시간째 음수`);
    assert.ok(w.market.crop.every((x) => x >= 0 && x <= 1000));
  }
  return { seed, w, events, lost, wrong };
});

test('돈은 사람, 가게, 금고, 바깥 사이를 오갈 뿐 저절로 생기거나 사라지지 않는다', () => {
  for (const r of runs) assert.deepEqual(r.lost, [], r.seed);
});

test('토끼가 없으면 채소값이 덜 오르고, 카페가 덜 쉰다', () => {
  const live = (seed: string, bare: boolean) => {
    const w = createWorld(seed, EPOCH); let price = 0, top = 0, cafe = 0, blamed = 0;
    for (let d = 0; d < 120; d++) {
      if (bare) { w.eco.animals = w.eco.animals.filter((a) => a.sp !== 'rabbit'); w.eco.gone.rabbit = now(w); }
      advance(w, 86400, (e) => { if (e.type === 'market') { price += Number(e.data!.price); top = Math.max(top, Number(e.data!.price)); cafe += Number(e.data!.cafe); } if (e.type === 'price' && /토끼/.test(e.reason)) blamed++; });
    }
    return { price, top, cafe, blamed };
  };
  for (const seed of ['a', 'c']) {
    const has = live(seed, false), none = live(seed, true);
    assert.ok(has.price > none.price * 1.05 && has.top > none.top, `${seed} 값 ${has.price} ${none.price}`);
    assert.ok(has.cafe < none.cafe, `${seed} 손님 ${has.cafe} ${none.cafe}`);
    assert.ok(has.blamed > 0 && none.blamed === 0);
  }
});

test('토끼 피해에서 값, 차림표, 근무, 부업까지 원인이 이어진다', () => {
  let chains = 0;
  for (const r of runs) {
    const by = new Map(r.events.map((e) => [e.seq, e]));
    for (const e of r.events) if (e.cause !== null) assert.ok(e.cause < e.seq && by.has(e.cause), `${r.seed} ${e.type} ${e.seq}`);
    for (const e of r.events.filter((x) => x.type === 'price' && /토끼/.test(x.reason))) assert.equal(by.get(e.cause!)?.type, 'damage');
    for (const e of r.events.filter((x) => x.type === 'hired')) {
      const types: string[] = [];
      for (let x: WorldEvent | undefined = e; x; x = x.cause === null ? undefined : by.get(x.cause)) types.push(x.type);
      if (types.includes('hours') && types.includes('damage')) chains++;
    }
  }
  assert.ok(chains > 0);
});

test('마을은 투표하고, 모으고, 지은 만큼만 넓어진다', () => {
  for (const r of runs) {
    assert.deepEqual(r.wrong, [], '짓지 않은 곳에는 아무도 가지 않는다');
    const built = r.events.filter((e) => e.type === 'built'), at = (id: string) => built.find((e) => e.data!.project === id)?.seq ?? Infinity;
    assert.ok(built.length >= 4);
    for (const e of built) {
      const x = projectOf(String(e.data!.project));
      assert.ok(Number(e.data!.hours) >= x.hours);
      if (x.needs) assert.ok(at(x.needs) < e.seq, `${x.id}보다 ${x.needs} 먼저`);
    }
    for (const n of newcomers) {
      const came = r.events.find((e) => e.type === 'moved' && e.actor === n.id);
      assert.equal(came !== undefined, r.w.people.some((p) => p.id === n.id));
      if (came) assert.ok(at(n.home) < came.seq);
      assert.ok(!r.events.some((e) => e.actor === n.id && e.seq < (came?.seq ?? Infinity)), '오기 전에는 아무 일도 하지 않는다');
    }
    for (const e of r.events.filter((x) => x.type === 'vote')) assert.equal(String(e.data!.votes).split(';').reduce((n, v) => n + Number(v.split('=')[1]), 0), Number(e.reason.split('명')[0]));
  }
});

test('4단계 규칙의 마을을 옮기면 사람과 자연은 그대로이고 경제가 시작된다', () => {
  const w = createWorld('old', EPOCH); advance(w, 20 * 86400);
  const old = structuredClone(w) as unknown as Record<string, unknown>;
  delete old.market; delete old.town; delete old.guest; old.rules = 4;
  const next = upgrade(old as unknown as World, () => {});
  assert.equal(next.rules, RULES_VERSION);
  assert.deepEqual(next.people.map((p) => [p.id, p.x, p.y, p.money]), w.people.map((p) => [p.id, p.x, p.y, p.money]));
  assert.deepEqual(next.eco.animals, w.eco.animals);
  advance(next, 10 * 86400);
});

test('지갑이 넉넉한 사람만 일터에서 점심을 시켜 먹고, 그 돈은 가게로 간다', () => {
  const live = (rich: boolean) => {
    const w = createWorld('a', Date.UTC(2026, 11, 24, 15) / 1000), events: WorldEvent[] = []; applyInput(w, { kind: 'mind', on: true }, () => {}); for (const p of w.people) { p.money = rich ? 400000 : 40000; w.will.own[p.id] = true; }
    const cash = () => w.people.reduce((n, p) => n + p.money, 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out, before = cash(); advance(w, 14 * DAY, (e) => events.push(e));
    assert.ok(Math.abs(cash() - before - events.filter((e) => e.type === 'moved').reduce((n, e) => n + Number(e.data!.money), 0)) < 1); return events.filter((e) => e.type === 'meal' && e.data?.from);
  };
  const rich = live(true); assert.ok(rich.length > 5, `${rich.length}번`); const poor = live(false).length; assert.ok(poor * 4 < rich.length, `넉넉할 때 ${rich.length}번, 빠듯할 때 ${poor}번`);
  assert.equal(new Set(rich.map((e) => `${e.actor}${Math.floor((e.at + 32400) / DAY)}`)).size, rich.length, '하루에 한 번뿐이다');
});
