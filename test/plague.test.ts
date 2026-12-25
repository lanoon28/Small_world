// 큰 시련: 조건이 맞을 때만 오고, 사람들이 고른 대로 버티고, 입력만으로 똑같이 다시 산다
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { removePerson, settle } from '../src/sim/decisions.ts';
import { applyInput, type Input, type LoggedInput } from '../src/sim/inputs.ts';
import { random } from '../src/sim/rng.ts';
import { homeOf } from '../src/sim/roles.ts';
import { DAY, HOUR } from '../src/sim/time.ts';
import { ready } from '../src/sim/town.ts';
import type { Context, World, WorldEvent } from '../src/sim/types.ts';
import { barred, burnAt, fireOut, harm, isBurnt, resolveWoe, restore, shutIn, WOE } from '../src/sim/woe.ts';
import { advance, clone, createWorld, now, upgrade, worldHash } from '../src/sim/world.ts';
import { replay } from './replay.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000;
const cash = (w: World): number => w.people.reduce((n, p) => n + p.money, 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;
const at = (w: World, events: WorldEvent[] = []): Context => ({ w, t: now(w), emit: (e) => { events.push(e); } });
const sick = (w: World, who: string, spread = 0.2, harsh = 0.1) => { w.woe.plague = { name: '붉은 열병', seq: 0, since: now(w), spread, harsh, known: false, carry: { [who]: { at: now(w) + 2 * DAY, down: false } }, hit: [who], dead: 0 }; };

/** 모델 대신 아무 쪽이나 고르는 마을. 시련을 일부러 심는다 */
function live(seed: string, days: number) {
  const first = createWorld(seed, EPOCH); sick(first, first.people[2]!.id, 0.3, 0.2); first.woe.blight = { name: '잎마름병', seq: 0, since: EPOCH, until: EPOCH + 30 * DAY, grow: 0.1, asked: 0 }; first.market.crop = first.market.crop.map(() => 0); first.market.stock.farm = 0; first.market.price = 700;
  const w = clone(first), events: WorldEvent[] = [], inputs: LoggedInput[] = [], emit = (e: WorldEvent) => events.push(e), put = (i: Input) => { const tick = w.tick; if (applyInput(w, i, emit)) inputs.push({ ...i, tick }); }; let n = 0;
  put({ kind: 'mind', on: true });
  while (w.tick < days * DAY) {
    advance(w, 600, emit);
    for (const q of w.questions.filter((x) => x.answer === null)) put({ kind: 'answer', id: q.id, option: WOE.has(q.kind) ? q.options[Math.floor(random({}, seed, `w${n++}`) * q.options.length)]!.id : q.fallback, reason: '그러고 싶어서' });
  }
  return { first, w, events, inputs };
}
const runs = ['a', 'b'].map((s) => live(s, 45));

test('병과 흉년을 저마다 다르게 버티고, 입력만으로 똑같이 다시 산다', () => {
  const all = runs.flatMap((r) => r.events), n = (type: string) => all.filter((e) => e.type === type).length;
  for (const type of ['plague', 'plagueend', 'guarded', 'thinned', 'blightend']) assert.ok(n(type) > 0, `${type} 없음`);
  for (const { first, w, events, inputs } of runs) { const again = replay(first, inputs, w.tick); assert.equal(worldHash(again.w), worldHash(w)); assert.deepEqual(again.events, events); }
});
test('시련이 와도 마을의 돈은 까닭 없이 생기거나 사라지지 않는다', () => {
  for (const { first, w, events } of runs) { const brought = events.filter((e) => e.type === 'moved').reduce((s, e) => s + Number(e.data?.money ?? 0), 0); assert.ok(Math.abs(cash(w) - cash(first) - brought) < 1, `${cash(w) - cash(first) - brought}(10원) 어긋남`); }
});
test('병은 같은 자리에 있던 사람에게만 옮고, 앓고 나면 한동안 걸리지 않는다', () => {
  const w = createWorld('a', EPOCH); sick(w, w.people[0]!.id, 0, 0); const events: WorldEvent[] = []; advance(w, 20 * DAY, (e) => events.push(e));
  assert.equal(w.woe.plague, null); assert.ok(w.woe.immune[w.people[0]!.id]); assert.equal(events.filter((e) => e.type === 'plague').length, 0, '한 사람만 앓으면 아무도 모른다');
  const v = createWorld('a', EPOCH); sick(v, v.people[0]!.id, 1, 0); advance(v, 12 * DAY, () => {}); assert.ok((v.woe.plague?.hit.length ?? 99) > 3 || Object.keys(v.woe.immune).length > 3);
});
test('집에 머물기로 한 사람은 일도 놀이도 쉰다', () => {
  const w = createWorld('a', EPOCH); advance(w, 6 * HOUR); const p = w.people[0]!; sick(w, w.people[5]!.id, 0, 0); w.woe.plague!.carry[w.people[5]!.id]!.at = now(w) + 30 * DAY; w.woe.guard[p.id] = { how: 'home', until: now(w) + 5 * DAY, seq: 1 };
  assert.ok(shutIn(w, p.id, now(w))); advance(w, 3 * HOUR); for (let i = 0; i < 60; i++) { advance(w, HOUR); if (!p.goal) assert.equal(w.people.find((x) => x.id === p.id)!.place, homeOf(w, p.id)); }
});
test('손이 넉넉하면 불이 꺼지고, 아무도 오지 않으면 다 탄다', () => {
  const start = () => { const w = createWorld('a', EPOCH); advance(w, 12 * HOUR); w.mind = true; w.weather.kind = 'clear'; return w; };
  const w = start(), events: WorldEvent[] = [], c = at(w, events), home = homeOf(w, w.people[0]!.id); burnAt(c, home, '난로 불씨가 옮겨붙음', false);
  const asked = w.questions.filter((q) => q.kind === 'bucket'); assert.ok(asked.length >= 4); for (const q of asked) q.answer = 'run'; settle(c); fireOut(c);
  assert.ok(events.some((e) => e.type === 'doused')); assert.equal(isBurnt(w, home), false); assert.equal(w.woe.fire, null);
  const v = start(), seen: WorldEvent[] = [], d = at(v, seen), who = v.people[0]!, sum = cash(v), rich = who.money, place = homeOf(v, who.id); burnAt(d, place, '난로 불씨가 옮겨붙음', false);
  for (const q of v.questions.filter((x) => x.kind === 'bucket')) q.answer = 'stay'; settle(d); fireOut(d);
  assert.ok(isBurnt(v, place)); assert.equal(ready(v, place), false); assert.equal(homeOf(v, who.id), 'apartment'); assert.ok(who.money < rich); assert.equal(cash(v), sum, '탄 살림은 밖으로 나간 돈으로 적는다');
  advance(v, 2 * DAY, () => {}); restore(d, place, 1); assert.equal(homeOf(v, who.id), place); assert.equal(isBurnt(v, place), false);
});
test('가게에 불이 나면 문을 닫고, 마을이 나서야 다시 연다', () => {
  const w = createWorld('a', EPOCH); advance(w, 12 * HOUR); w.mind = true; w.weather.kind = 'clear'; const c = at(w); burnAt(c, 'cafe', '부엌에서 불이 번짐', true); for (const q of w.questions.filter((x) => x.kind === 'bucket')) q.answer = 'stay'; settle(c); fireOut(c);
  assert.ok(w.market.shut.cafe); advance(w, 3 * DAY, () => {});
});
test('몰래 가져가고 되갚는 일이 쌓이면 등을 지고, 둘 다 손을 내밀어야 풀린다', () => {
  const w = createWorld('a', EPOCH), who = w.people.slice(0, 4).map((p) => p.id), t = now(w), land = (id: string, x: number, two: string[], food: number) => ({ id, x, y: 0, name: id, found: { by: who[0]!, at: t, seq: 1 }, first: { by: who[0]!, at: t }, empty: null, people: two.map((z) => ({ id: z, since: t, money: 0, friend: null })), food, wood: 0, trees: 50, fields: 1, built: [], work: 0, plan: 'food', seq: 1, hungry: 0 });
  w.land.found.push(land('r1', 1, who.slice(0, 2), 5), land('r2', 2, who.slice(2), 90)); w.mind = true; const events: WorldEvent[] = [], c = at(w, events), foods = () => w.land.found.reduce((n, r) => n + r.food, 0), sum = foods();
  const q = (kind: string, me: string, foe: string, answer: string, extra = {}) => ({ id: 1, who: who[me === 'r1' ? 0 : 2]!, kind, ref: 1, about: null, place: me, options: [], fallback: answer, facts: [], asked: t, deadline: t, answer, reason: '배가 고파서', thought: true, seq: null, data: { me, foe, ...extra } }) as never;
  resolveWoe(c, q('plea', 'r2', 'r1', 'give')); assert.ok(Math.abs(foods() - sum) < 0.2); assert.ok(w.land.found[0]!.food > 5); assert.equal(w.woe.feuds.length, 0);
  resolveWoe(c, q('grudge', 'r2', 'r1', 'revenge')); assert.equal(barred(w, 'r1', 'r2'), false); resolveWoe(c, q('plea', 'r2', 'r1', 'refuse')); assert.ok(barred(w, 'r2', 'r1')); assert.ok(events.some((e) => e.type === 'feud'));
  resolveWoe(c, q('truce', 'r1', 'r2', 'offer')); assert.ok(barred(w, 'r1', 'r2'), '한쪽만 내밀어서는 풀리지 않는다'); resolveWoe(c, q('truce', 'r2', 'r1', 'offer', { second: 1 })); assert.equal(barred(w, 'r1', 'r2'), false); assert.ok(Math.abs(foods() - sum) < 0.3);
});
test('사람이 떠나면 시련의 기록에서도 빠지고, 옛 마을에는 빈 칸이 생긴다', () => {
  const w = createWorld('a', EPOCH), p = w.people[0]!; sick(w, p.id); w.woe.plague!.carry[p.id]!.down = true; w.woe.guard[p.id] = { how: 'home', until: 9e9, seq: 1 }; w.woe.thin[p.id] = 9e9; w.woe.burnt.push({ id: 'home-x', at: 1, seq: 1, who: [p.id] });
  removePerson(at(w), p, { seq: 1, how: 'passed', age: 40 }); assert.deepEqual(w.woe.plague!.carry, {}); assert.equal(w.woe.plague!.dead, 1); assert.deepEqual([w.woe.guard, w.woe.thin, w.woe.burnt[0]!.who], [{}, {}, []]);
  const old = clone(createWorld('a', EPOCH)) as Partial<World>; old.rules = 11; delete old.woe; const up = upgrade(old as World, () => {}); assert.deepEqual(up.woe.burnt, []); assert.equal(harm(up), 1); advance(up, DAY, () => {});
});
