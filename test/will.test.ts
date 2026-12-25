// 스스로 세운 목표와 말이 만든 일: 규칙은 돈과 시간과 거리만 따지고, 입력만으로 똑같이 다시 살 수 있다
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { removePerson } from '../src/sim/decisions.ts';
import { applyInput, type Input, type LoggedInput } from '../src/sim/inputs.ts';
import { random } from '../src/sim/rng.ts';
import { DAY } from '../src/sim/time.ts';
import type { World, WorldEvent } from '../src/sim/types.ts';
import { refusePlan, spots, type Pact, type Plan } from '../src/sim/will.ts';
import { advance, clone, createWorld, now, upgrade, worldHash } from '../src/sim/world.ts';
import { replay } from './replay.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000;
const plan = (x: Partial<Plan> = {}): Plan => ({ kind: 'make', text: '작은 책장 만들기', why: '책이 쌓여서', act: '나무 다듬기', place: 'workshop', times: 3, need: '', cost: 0, with: null, ...x });
const cash = (w: World): number => w.people.reduce((n, p) => n + p.money, 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;

/** 모델 대신 정해진 순서로 목표를 세우고 약속하고 빌려주고 소문내는 마을 */
function live(seed: string, days: number) {
  const first = createWorld(seed, EPOCH), w = clone(first), events: WorldEvent[] = [], inputs: LoggedInput[] = [], emit = (e: WorldEvent) => events.push(e);
  const roll = () => random({}, seed, `t${inputs.length}:${w.tick}:${rolls++}`); let rolls = 0;
  const put = (i: Input) => { const tick = w.tick; const ok = applyInput(w, i, emit); if (ok) inputs.push({ ...i, tick }); return ok; };
  put({ kind: 'mind', on: true }); let read = 0;
  const kinds = ['make', 'learn', 'near', 'gather', 'get'] as const, base = cash(w); let brought = 0;
  while (w.tick < days * DAY) {
    advance(w, 600, emit);
    for (const q of w.questions.filter((x) => x.answer === null)) {
      if (q.kind === 'aim') {
        const kind = kinds[Math.floor(roll() * 5)]!, others = w.people.filter((p) => p.id !== q.who), made = plan({ kind, times: 1 + Math.floor(roll() * 5), place: ['home', ...spots(w)][Math.floor(roll() * 5)]!, ...(kind === 'near' ? { with: others[Math.floor(roll() * others.length)]!.id } : {}), ...(kind === 'get' || roll() < 0.4 ? { need: '연장', cost: 1500 } : {}) });
        const option = roll() < 0.8 ? 'new' : 'keep'; put({ kind: 'answer', id: q.id, option, reason: '하고 싶어서', ...(option === 'new' ? { plan: made } : {}) });
      } else put({ kind: 'answer', id: q.id, option: q.options[Math.floor(roll() * q.options.length)]!.id, reason: '그러고 싶어서' });
    }
    for (; read < events.length; read++) {
      const e = events[read]!; if (e.type === 'moved') brought += Number(e.data?.money ?? 0);
      if (e.type !== 'talk' || !w.people.some((p) => p.id === e.actor) || !w.people.some((p) => p.id === e.other)) continue;
      const about = w.people.find((p) => p.id !== e.actor && p.id !== e.other)!.id, x = roll(), old = w.will.rumors.find((r) => r.heard[e.actor] && !r.heard[e.other!]);
      const pact: Pact = x < 0.25 ? { kind: 'meet', place: 'plaza', days: 1, say: '내일 광장에서 봐요' } : x < 0.5 ? { kind: 'lend', from: e.actor, amount: 5000, say: '빌려줄게' } : x < 0.7 ? { kind: 'team', who: e.other!, say: '도와줄게' }
        : { kind: 'tell', by: e.actor, about: old?.about ?? about, say: `들은 이야기 ${e.seq}`, tone: x < 0.8 ? 'bad' : 'plain', bent: 'same', rumor: old?.id ?? null, origin: old ? null : e.seq };
      put({ kind: 'feel', a: e.actor, b: e.other!, place: e.place, mood: x < 0.06 ? 'quarrel' : 'plain', reason: '이야기', cause: e.seq, pact });
    }
  }
  return { first, w, events, inputs, base, brought };
}
const runs = ['a', 'b'].map((s) => live(s, 45));

test('목표, 약속, 빚, 소문이 생겼다가 매듭지어지고, 입력만으로 똑같이 다시 산다', () => {
  for (const { first, w, events, inputs } of runs) {
    const n = (type: string) => events.filter((e) => e.type === type).length;
    for (const type of ['aimed', 'achieved', 'teamed', 'lent', 'rumor', 'promise', 'gathering']) assert.ok(n(type) > 0, `${type} 없음`);
    assert.ok(n('repaid') + n('delayed') + n('dodged') > 0, '빌린 돈의 뒷일');
    const again = replay(first, inputs, w.tick);
    assert.equal(worldHash(again.w), worldHash(w)); assert.deepEqual(again.events, events);
    for (const g of Object.values(w.will.goals)) assert.ok(g.done < g.times || !g.paid);
  }
});

test('빌려주고 갚아도 마을의 돈은 늘거나 줄지 않는다', () => {
  for (const { w, base, brought } of runs) assert.ok(Math.abs(cash(w) - base - brought) < 1, `${cash(w) - base - brought}(10원) 어긋남`);
  const w = createWorld('m', EPOCH), [a, b] = [w.people[0]!, w.people[1]!], sum = a.money + b.money, rich = a.money; const feel = (pact: Pact): Input => ({ kind: 'feel', a: a.id, b: b.id, place: 'cafe', mood: 'plain', reason: '', cause: 1, pact });
  assert.ok(applyInput(w, feel({ kind: 'lend', from: a.id, amount: 5000, say: '빌려줄게' }), () => {})); assert.equal(a.money, rich - 5000); assert.equal(a.money + b.money, sum);
  assert.equal(applyInput(w, feel({ kind: 'lend', from: a.id, amount: 5000, say: '또' }), () => {}), false, '갚기 전에 또 빌리지 못한다');
  const v = createWorld('m', EPOCH); assert.equal(applyInput(v, feel({ kind: 'lend', from: a.id, amount: 199_000, say: '전부' }), () => {}), v.people[0]!.money >= 204_000);
});

test('할 수 없는 목표만 돌려보내고, 이루지 못할 목표는 그대로 둔다', () => {
  const w = createWorld('a', EPOCH), id = w.people[0]!.id;
  assert.equal(refusePlan(w, id, plan()), null); assert.equal(refusePlan(w, id, plan({ kind: 'get', need: '큰 배', cost: 900_000 })), null, '비싸도 막지 않는다');
  for (const bad of [plan({ place: 'gallery' }), plan({ kind: 'near', with: id }), plan({ kind: 'near', with: 'nobody' }), plan({ times: 0 }), plan({ cost: 5000 }), plan({ text: '' })]) assert.ok(refusePlan(w, id, bad), JSON.stringify(bad));
});

test('목표를 바꾸면 열흘은 다시 묻지 않는다', () => {
  const w = createWorld('a', EPOCH), id = w.people[0]!.id, asked: number[] = []; applyInput(w, { kind: 'mind', on: true }, () => {});
  while (w.tick < 40 * DAY) {
    advance(w, 600, () => {});
    for (const q of w.questions.filter((x) => x.kind === 'aim' && x.answer === null)) { if (q.who === id) asked.push(q.asked); applyInput(w, { kind: 'answer', id: q.id, option: 'new', reason: '', plan: plan({ times: 40 }) }, () => {}); }
  }
  assert.ok(asked.length >= 3); for (let i = 1; i < asked.length; i++) assert.ok(asked[i]! - asked[i - 1]! >= 10 * DAY, `${(asked[i]! - asked[i - 1]!) / DAY}일 만에 다시 물음`);
});

test('사람이 떠나면 목표와 빚도 정리되고, 옛 마을에는 빈 칸이 생긴다', () => {
  const { w } = runs[0]!, x = clone(w), p = x.people[0]!; removePerson({ w: x, t: now(x), emit: () => {} }, p, { seq: 1, how: 'left', age: 30 });
  const k = x.will; assert.equal(k.goals[p.id], undefined); assert.ok(!k.debts.some((d) => d.from === p.id || d.to === p.id)); assert.ok(Object.values(k.goals).every((g) => !g.helpers.includes(p.id))); assert.ok(k.parties.every((y) => y.host !== p.id && !y.yes.includes(p.id)));
  advance(x, 5 * DAY, () => {});
  const old = clone(createWorld('a', EPOCH)) as Partial<World>; old.rules = 9; delete old.will; const up = upgrade(old as World, () => {}); assert.deepEqual(up.will.goals, {}); advance(up, DAY, () => {});
});
