// 일생과 세대: 사랑, 결혼, 아이, 은퇴, 병과 죽음
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describe, learnTown, nameOf, placeOf, tieOf } from '../src/describe.ts';
import { choiceTask } from '../src/mind/prompts.ts';
import { writePaper } from '../src/newspaper.ts';
import { applyInput, type Input, type LoggedInput } from '../src/sim/inputs.ts';
import { hazard } from '../src/sim/kin.ts';
import { random } from '../src/sim/rng.ts';
import { ageOf, grown, guardianOf, homeOf, loveOf, related, roleOf, self, spouseOf, YEAR } from '../src/sim/roles.ts';
import { DAY, HOUR, planDay } from '../src/sim/time.ts';
import type { Question, World, WorldEvent } from '../src/sim/types.ts';
import { advance, clone, createWorld, now, RULES_VERSION, upgrade, worldHash } from '../src/sim/world.ts';
import { replay } from './replay.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000;
const wealth = (w: World) => w.people.reduce((n, p) => n + p.money, 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;

/** 가족에 관한 일에는 되도록 응하고, 나머지는 규칙을 따르는 마을 */
function family(seed: string, days: number) {
  const w = createWorld(seed, EPOCH);
  // 짧은 시험에서도 한 세대를 보려고 두 사람의 나이를 올리고, 한 사람은 맡은 일 없이 시작한다
  w.kin.born.riku = EPOCH - 88 * YEAR; w.kin.born.sora = EPOCH - 84 * YEAR;
  w.town.roles.kai = 'free:kai'; w.town.empty.kai = EPOCH;
  const first = clone(w), events: WorldEvent[] = [], inputs: LoggedInput[] = [], asked: Question[] = [], bad: string[] = [], rng = {};
  const give = (i: Input) => { if (applyInput(w, i, emit)) inputs.push({ ...i, tick: w.tick }); };
  let whole = wealth(w);
  const emit = (e: WorldEvent) => {
    events.push(e);
    if (e.type === 'moved') whole += Number(e.data!.money);
    if (['couple', 'engaged', 'wedding'].includes(e.type) && (related(w, e.actor, e.other!) || !grown(w, e.actor) || !grown(w, e.other!))) bad.push(`${e.type} ${e.actor} ${e.other}`);
    if (e.type === 'wedding') for (const id of [e.actor, e.other!]) if (w.people.find((p) => p.id === id)!.place !== 'plaza') bad.push(`${id} 결혼식에 없음`);
    if (['ballot', 'rent', 'share', 'paid'].includes(e.type) && !grown(w, e.actor)) bad.push(`아이가 ${e.type}`);
  };
  give({ kind: 'mind', on: true });
  for (let i = 0; i < days * 288; i++) {
    advance(w, 300, emit);
    for (const q of w.questions.filter((x) => x.answer === null)) {
      asked.push(q);
      if (!grown(w, q.who) && q.kind !== 'dayoff') bad.push(`아이에게 물음 ${q.kind}`);
      const yes = q.options.find((o) => ['tell', 'yes', 'propose', 'hint', 'stay', 'take'].includes(o.id));
      give({ kind: 'answer', id: q.id, option: yes && random(rng, seed, 'way') < 0.8 ? yes.id : q.fallback, reason: '그러고 싶어서' });
    }
    if (i % 288 === 0) {
      if (wealth(w) !== whole) { bad.push(`${i / 288}일 ${wealth(w) - whole}(10원)`); whole = wealth(w); }
      const roles = w.people.map((p) => roleOf(w, p.id));
      if (new Set(roles).size !== roles.length) bad.push('한 자리에 두 사람');
      const paired = Object.keys(w.kin.love).flatMap((k) => k.split('|'));
      if (new Set(paired).size !== paired.length) bad.push('한 사람이 두 사람과 사귐');
      for (const p of w.people) {
        if (p.money < 0) bad.push(`${p.id} 돈이 음수`);
        if (!self(w, p.id).home) bad.push(`${p.id} 집이 없음`);
      }
    }
  }
  return { w, first, events, inputs, asked, bad };
}
const run = family('b', 360), of = (type: WorldEvent['type']) => run.events.filter((e) => e.type === type);

test('세대가 이어진다: 사랑하고, 결혼하고, 태어나고, 자라고, 세상을 떠난다', () => {
  assert.deepEqual(run.bad, []);
  for (const type of ['confess', 'couple', 'engaged', 'wedding', 'expecting', 'birth', 'held', 'sick', 'healed', 'passed', 'mourn', 'funeral', 'took'] as const) assert.ok(of(type).length, type);
  assert.ok(run.w.people.length >= 10);
});

test('아이는 두 사람이 모두 원할 때만 생기고, 부모의 집에서 자란다', () => {
  for (const e of of('expecting')) {
    const yes = run.asked.filter((q) => q.kind === 'child' && q.answer === 'yes' && [e.actor, e.other].includes(q.who) && Math.abs(q.asked - e.at) < DAY);
    assert.equal(new Set(yes.map((q) => q.who)).size, 2);
  }
  for (const e of of('birth')) {
    const wait = run.events[e.cause! - 1]!;
    assert.equal(wait.type, 'expecting');
    assert.ok(e.at - wait.at > 21 * DAY && e.at - wait.at < 28 * DAY);
  }
  for (const p of run.w.people.filter((x) => !grown(run.w, x.id))) assert.equal(homeOf(run.w, p.id), homeOf(run.w, guardianOf(run.w, p.id)!));
});

test('고백은 실제로 만난 자리에서 하고, 대답은 상대가 정한다', () => {
  for (const e of of('confess')) assert.ok(['talk', 'met'].includes(run.events[e.cause! - 1]!.type));
  for (const e of [...of('couple'), ...of('refused'), ...of('engaged')]) { const said = run.events[e.cause! - 1]!; assert.equal(said.type, 'confess'); assert.equal(said.actor, e.other); }
});

test('세상을 떠난 사람은 다시 나타나지 않고, 남긴 돈은 가족에게 간다', () => {
  for (const e of of('passed')) {
    assert.ok(!run.events.some((x) => x.seq > e.seq && !['mourn', 'funeral'].includes(x.type) && (x.actor === e.actor || x.other === e.actor)));
    const heirs = String(e.data!.heirs).split(',').filter(Boolean);
    assert.ok(Number(e.data!.each) * heirs.length <= Number(e.data!.left));
    assert.equal(run.w.town.gone.find((g) => g.id === e.actor)!.how, 'passed');
    assert.notEqual(nameOf(e.actor), '');
  }
});

test('나이는 30일에 한 살이고, 세상을 떠날 위험은 나이가 들수록 커진다', () => {
  const w = createWorld('a', EPOCH), before = ageOf(w, 'riku');
  assert.equal(before, 62);
  advance(w, 30 * DAY, () => {});
  if (w.people.some((p) => p.id === 'riku')) assert.equal(ageOf(w, 'riku'), 63);
  for (let a = 0; a < 100; a += 10) assert.ok(hazard(a + 10) > hazard(a));
  assert.ok(hazard(30) < 0.001 && hazard(84) > 0.09);
});

test('기록된 답만으로 태어난 아이까지 똑같이 다시 만들 수 있다', () => {
  const short = family('b', 200);
  assert.ok(short.events.some((e) => e.type === 'wedding'));
  assert.equal(worldHash(replay(short.first, short.inputs, short.w.tick).w), worldHash(short.w));
});

test('일생에 관한 물음은 모두 모델에게 건넬 수 있다', () => {
  learnTown(run.w);
  const seen = new Set(run.asked.map((q) => q.kind));
  for (const kind of ['love', 'accept', 'marry', 'wed', 'child', 'name', 'nurse', 'path'] as const) assert.ok(seen.has(kind), kind);
  for (const q of run.asked) {
    const task = choiceTask(q, q.asked, []);
    assert.doesNotMatch(task.user + task.system, /undefined|NaN|null/);
    assert.ok(q.options.some((o) => o.id === q.fallback), `${q.kind} ${q.fallback}`);
    for (const o of q.options) assert.ok(typeof task.read({ reason: '그렇게 하고 싶다', option: o.id }) === 'object');
  }
});

test('부부와 부모 자식 사이를 이름으로 알 수 있다', () => {
  learnTown(run.w);
  for (const p of run.w.people) { const s = spouseOf(run.w, p.id); if (s) { assert.match(tieOf(p.id, s), /부부/); assert.equal(loveOf(run.w, s)!.other, p.id); assert.match(placeOf(homeOf(run.w, p.id)), /./); } }
  const kid = run.w.people.find((p) => run.w.kin.parents[p.id]?.some((x) => run.w.people.some((q) => q.id === x)));
  if (kid) assert.match(tieOf(kid.id, run.w.kin.parents[kid.id]!.find((x) => run.w.people.some((q) => q.id === x))!), /아이다/);
});

test('태어남, 결혼, 부고는 신문에 실리고 근거가 딸려 있다', () => {
  for (const [type, section] of [['birth', '사회'], ['wedding', '사회'], ['passed', '부고']] as const) {
    const e = of(type)[0]!, day = planDay(e.at), list = run.events.filter((x) => planDay(x.at) === day), paper = writePaper(day, list, null, { issue: 1, population: 15, startedAt: EPOCH });
    const a = paper.articles.find((x) => x.section === section && x.events.includes(e.seq));
    assert.ok(a, type);
    assert.doesNotMatch(a.title + a.body, /undefined|k\d/);
    assert.ok(describe(e).length > 5);
  }
});

test('8단계 마을을 옮기면 살던 그대로이고 나이와 가족 칸만 생긴다', () => {
  const w = createWorld('c', EPOCH); advance(w, 100 * DAY + 5 * HOUR, () => {});
  const old = clone(w) as unknown as { rules: number; kin?: unknown }; old.rules = 6; delete old.kin;
  const moved = upgrade(clone(old as never) as never, () => assert.fail('옮길 때 일어난 일은 없다'));
  assert.equal(moved.rules, RULES_VERSION);
  assert.deepEqual({ ...moved, kin: null, rules: 0 }, { ...old, kin: null, rules: 0 });
  assert.equal(Object.keys(moved.kin.born).length, moved.people.length);
  for (const p of moved.people) assert.ok(self(moved, p.id).home && ageOf(moved, p.id) >= 18);
  const n = now(moved); advance(moved, 3 * DAY, () => {}); assert.equal(now(moved), n + 3 * DAY);
});
