// 스스로 세운 목표와 말이 만든 일: 규칙은 돈과 시간과 거리만 따지고, 입력만으로 똑같이 다시 살 수 있다
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { removePerson } from '../src/sim/decisions.ts';
import { applyInput, type Input, type LoggedInput } from '../src/sim/inputs.ts';
import { random } from '../src/sim/rng.ts';
import { civilDay, DAY } from '../src/sim/time.ts';
import { bondKey, type World, type WorldEvent } from '../src/sim/types.ts';
import { nearAt, reachOut, refusePlan, sameGoal, sameTale, spots, underway, willDaily, type Pact, type Plan } from '../src/sim/will.ts';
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
    for (const g of Object.values(w.will.goals)) assert.ok(g.kind === 'near' || g.done < g.times || !g.paid);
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
  const w = createWorld('a', EPOCH), id = w.people[0]!.id, asked: number[] = [], WHAT = ['책장', '우산꽂이', '나무 새', '물레방아', '연']; applyInput(w, { kind: 'mind', on: true }, () => {});
  while (w.tick < 40 * DAY) {
    advance(w, 600, () => {});
    for (const q of w.questions.filter((x) => x.kind === 'aim' && x.answer === null)) { if (q.who === id) asked.push(q.asked); applyInput(w, { kind: 'answer', id: q.id, option: 'new', reason: '', plan: plan({ text: `${WHAT[asked.length % 5]} 만들기`, times: 30, need: '좋은 나무', cost: 900_000 }) }, () => {}); }
  }
  assert.ok(asked.length >= 3); for (let i = 1; i < asked.length; i++) assert.ok(asked[i]! - asked[i - 1]! >= 10 * DAY, `${(asked[i]! - asked[i - 1]!) / DAY}일 만에 다시 물음`);
});

test('나아가고 있는 목표는 묻지 않고, 말만 바꾼 목표는 하던 것으로 본다', () => {
  assert.ok(sameGoal('청사포의 빛을 담은 사진첩 만들기', '나만의 빛을 담은 사진첩 남기기')); assert.ok(!sameGoal('작은 책장 만들기', '기타 배우기'));
  const w = createWorld('a', EPOCH), id = w.people[0]!.id, g = { ...plan({ times: 10 }), id: 1, at: now(w), seq: 1, paid: true, done: 4, last: civilDay(now(w)), helpers: [], from: 0 }; w.will.goals[id] = g;
  assert.ok(underway(w, id, now(w) + DAY)); assert.ok(!underway(w, id, now(w) + 6 * DAY), '손을 놓은 지 오래면 다시 묻는다');
  g.last += 40; assert.ok(!underway(w, id, now(w) + 40 * DAY), '너무 오래 끌면 다시 묻는다'); g.last -= 40; g.paid = false; assert.ok(!underway(w, id, now(w) + DAY), '돈을 못 모으는 중이면 묻는다');
});

test('사람이 떠나면 목표와 빚도 정리되고, 옛 마을에는 빈 칸이 생긴다', () => {
  const { w } = runs[0]!, x = clone(w), p = x.people[0]!; removePerson({ w: x, t: now(x), emit: () => {} }, p, { seq: 1, how: 'left', age: 30 });
  const k = x.will; assert.equal(k.goals[p.id], undefined); assert.ok(!k.debts.some((d) => d.from === p.id || d.to === p.id)); assert.ok(Object.values(k.goals).every((g) => !g.helpers.includes(p.id))); assert.ok(k.parties.every((y) => y.host !== p.id && !y.yes.includes(p.id)));
  advance(x, 5 * DAY, () => {});
  const old = clone(createWorld('a', EPOCH)) as Partial<World>; old.rules = 9; delete old.will; const up = upgrade(old as World, () => {}); assert.deepEqual(up.will.goals, {}); advance(up, DAY, () => {});
});

test('가까워지기는 여러 날 만나 실제로 친해져야 이룬다', () => {
  const w = createWorld('a', EPOCH), [a, b] = [w.people[0]!.id, w.people[1]!.id], key = bondKey(a, b), events: WorldEvent[] = [], c = { w, t: now(w), emit: (e: WorldEvent) => { events.push(e); } };
  w.bonds[key] = 40; w.will.goals[a] = { ...plan({ kind: 'near', with: b }), id: 1, at: c.t, seq: 1, paid: true, done: 0, last: -1, helpers: [], from: 40 };
  w.bonds[key] = 90; willDaily(c); assert.ok(w.will.goals[a], '만나 보지도 않고 이루지는 못한다'); w.bonds[key] = 40;
  assert.ok(reachOut(w, b, a, c.t)); assert.ok(reachOut(w, a, b, c.t)); assert.equal(w.will.goals[a]!.done, 1, '하루에 한 번만 센다'); assert.ok(!reachOut(w, a, w.people[2]!.id, c.t));
  w.bonds[key] = nearAt(40) - 1; willDaily(c); assert.ok(w.will.goals[a]); w.bonds[key] = nearAt(40); willDaily(c); assert.equal(w.will.goals[a], undefined); assert.ok(events.some((e) => e.type === 'achieved'));
  for (const n of [0, 30, 60, 85]) assert.ok(nearAt(n) > n && nearAt(n) <= 97); assert.ok(nearAt(10) - 10 > nearAt(80) - 80, '친할수록 폭이 좁다');
});

test('말투만 바꾼 같은 소문은 새 소문이 되지 않고, 오래된 말은 그친다', () => {
  assert.ok(sameTale('소미 씨가 태석 씨한테 청사포 비밀 파헤치려 한다던 거 들었어?', '혹시 소미 씨가 태석 씨한테 청사포 비밀 같은 거 파헤치려 한다고 들은 적은 없어?'));
  assert.ok(!sameTale('유나가 기태 일 돕는다며 많이 달라졌다던데', '진짜? 나도 우체국에서 유나 씨가 뭔가 중요한 걸 처리 중이라고 들었는데'));
  const w = createWorld('a', EPOCH), ids = w.people.map((p) => p.id), tell = (a: string, b: string, say: string) => applyInput(w, { kind: 'feel', a, b, place: 'cafe', mood: 'plain', reason: '', cause: 1, pact: { kind: 'tell', by: a, about: ids[4]!, say, tone: 'plain', bent: 'same', rumor: null, origin: null } }, () => {});
  assert.ok(tell(ids[0]!, ids[1]!, '그 사람이 등대에 보물을 숨겼대')); assert.ok(tell(ids[1]!, ids[2]!, '있잖아 그 사람이 등대에 보물을 숨겼다던데')); assert.equal(w.will.rumors.length, 1);
  assert.equal(tell(ids[2]!, ids[0]!, '그 사람이 등대에 보물을 숨겼다네'), false, '이미 아는 말');
  const c = { w, t: now(w) + 22 * DAY, emit: () => {} }; w.will.rumors[0]!.last = c.t; willDaily(c); assert.deepEqual(w.will.rumors[0]!.heard, {});
  assert.equal(tell(ids[0]!, ids[3]!, '그 사람이 등대에 보물을 숨겼대'), false, '지나간 말은 다시 돌지 않는다'); assert.ok(tell(ids[0]!, ids[3]!, '새벽마다 빵 굽는 냄새가 난다더라'));
});

test('연인을 두고 떠나면 헤어진 기록이 남고, 함께 가거나 세상을 떠난 때는 그렇지 않다', () => {
  const run = (how: 'left' | 'moved' | 'passed', together = false, both = false) => {
    const w = createWorld('a', EPOCH), [p, q] = [w.people[0]!, w.people[1]!], events: WorldEvent[] = []; w.kin.love[bondKey(p.id, q.id)] = { since: now(w), wed: null, seq: 7 };
    if (both) w.town.going[q.id] = { at: now(w), seq: 1, reason: '' }; const lonely = q.lonely; removePerson({ w, t: now(w), emit: (e) => { events.push(e); } }, p, { seq: 1, how, age: 30 }, together);
    assert.deepEqual(w.kin.love, {}); const e = events.filter((x) => x.type === 'parted'); if (e.length) { assert.equal(e[0]!.other, q.id); assert.ok(q.lonely > lonely); } return e.length;
  };
  assert.deepEqual([run('left'), run('moved'), run('passed'), run('moved', true), run('left', false, true)], [1, 1, 0, 0, 0]);
});
