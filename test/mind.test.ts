import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recall } from '../src/mind/memory.ts';
import { badText, mixedSpeech } from '../src/mind/prompts.ts';
import { applyInput, type Input, type LoggedInput } from '../src/sim/inputs.ts';
import { random } from '../src/sim/rng.ts';
import { DAY } from '../src/sim/time.ts';
import { learnTown } from '../src/describe.ts';
import { Mind } from '../src/mind/mind.ts';
import { Store } from '../src/store.ts';
import { advance, clone, createWorld, now, upgrade, worldHash, type World, type WorldEvent } from '../src/sim/world.ts';
import { replay } from './replay.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000;

/** 아무렇게나 답하는 모델. seed가 같으면 같은 답을 한다. */
function liveWithGuesses(seed: string, days: number, slow = 40) {
  const w = createWorld('mind', EPOCH), first = clone(w), events: WorldEvent[] = [], inputs: LoggedInput[] = [], rng = {};
  const emit = (e: WorldEvent) => events.push(e), roll = () => random(rng, seed, 'model');
  const give = (input: Input) => { if (applyInput(w, input, emit)) inputs.push({ ...input, tick: w.tick }); };
  give({ kind: 'mind', on: true });
  let read = 0;
  for (let i = 0; i < (days * DAY) / slow; i++) {
    advance(w, slow, emit);
    const q = w.questions.find((x) => x.answer === null);
    if (q && roll() < 0.7) give({ kind: 'answer', id: q.id, option: q.options[Math.floor(roll() * q.options.length)]!.id, reason: '그러고 싶어서' });
    for (; read < events.length; read++) {
      const e = events[read]!;
      if (e.type === 'talk') give({ kind: 'feel', a: e.actor, b: e.other!, place: e.place, cause: e.seq, reason: '그런 날', mood: (['warm', 'plain', 'cold', 'quarrel', 'makeup'] as const)[Math.floor(roll() * 5)]!, ...(roll() < 0.2 ? { pact: { kind: 'meet', place: 'plaza', days: Math.floor(roll() * 4), say: '광장에서 봐요' } } : {}) });
    }
  }
  return { w, first, events, inputs };
}
const guessed = liveWithGuesses('g', 40);

test('모델이 아무렇게나 답해도 마을은 무너지지 않는다', () => {
  const { w, events } = guessed;
  for (const p of w.people) { assert.ok(p.money >= 0); assert.ok(p.hunger < 97 && p.fatigue < 100, p.id); }
  for (const b of Object.values(w.bonds)) assert.ok(b >= 0 && b <= 100);
  const chosen = events.filter((e) => e.type === 'choice' && e.data?.thought);
  assert.ok(chosen.some((e) => e.activity.startsWith('쉬는 날')) && chosen.some((e) => /약속/.test(e.activity)));
  for (const e of chosen) assert.equal(e.reason, '그러고 싶어서');
  events.forEach((e, i) => { assert.equal(e.seq, i + 1); if (e.cause !== null) assert.ok(e.cause > 0 && e.cause < e.seq); });
  // 다툰 채 한 사람이 마을을 떠나면 그 일은 화해 없이 끝난다
  const went = new Set(events.filter((e) => ['left', 'settled', 'passed'].includes(e.type)).map((e) => e.actor)), stayed = (e: WorldEvent) => !went.has(e.actor) && !went.has(e.other!);
  assert.equal(events.filter((e) => e.type === 'quarrel' && stayed(e)).length, events.filter((e) => e.type === 'makeup' && stayed(e) && events[e.cause! - 1]!.type !== 'choice').length + Object.keys(w.rifts).filter((k) => !k.split('|').some((x) => went.has(x))).length);
  assert.ok(w.questions.length < 40, '지난 질문은 치운다');
});

test('규칙과 기록된 입력만으로 같은 마을을 다시 만들 수 있다', () => {
  const again = replay(guessed.first, guessed.inputs, guessed.w.tick);
  assert.equal(worldHash(again.w), worldHash(guessed.w));
  assert.deepEqual(again.events, guessed.events);
});

test('답이 오지 않으면 3분 뒤 규칙대로 움직이고, 늦은 답은 버린다', () => {
  const w = createWorld('mind', EPOCH), emit = () => {};
  applyInput(w, { kind: 'mind', on: true }, emit);
  let q;
  for (let i = 0; !q; i++) { assert.ok(i < 7 * 1440); advance(w, 60, emit); q = w.questions.find((x) => x.answer === null); }
  const p = w.people.find((x) => x.id === q!.who)!;
  assert.ok(p.action!.pondering);
  advance(w, 240, emit);
  assert.equal(q.answer, q.fallback);
  assert.ok(!p.action?.pondering);
  const before = worldHash(w), other = q.options.find((o) => o.id !== q!.fallback)!.id;
  assert.equal(applyInput(w, { kind: 'answer', id: q.id, option: other, reason: '늦음' }, emit), false);
  assert.equal(worldHash(w), before);
});

test('고민하던 중에 모델이 꺼지면 곧바로 규칙이 이어받는다', () => {
  const w = createWorld('mind', EPOCH), emit = () => {};
  applyInput(w, { kind: 'mind', on: true }, emit);
  while (!w.people.some((p) => p.action?.pondering)) advance(w, 60, emit);
  applyInput(w, { kind: 'mind', on: false }, emit);
  advance(w, 60, emit);
  assert.ok(!w.people.some((p) => p.action?.pondering));
});

test('3단계 마을을 옮겨도 살던 그대로다', () => {
  const w = createWorld('a', EPOCH); advance(w, 3 * DAY);
  const { mind: _m, asked: _a, questions: _q, rifts: _r, eco: _e, ...old } = clone(w);
  const events: WorldEvent[] = [], next = upgrade({ ...clone(old as World), rules: 2 }, (e) => events.push(e));
  // 자연이 들어온 것 말고는 달라진 것이 없다
  assert.deepEqual(events.map((e) => [e.type, e.actor]), [['arrived', 'butterfly'], ['arrived', 'rabbit']]);
  for (const k of ['people', 'bonds', 'talked', 'appointments', 'weather', 'epoch', 'tick'] as const) assert.deepEqual(next[k], w[k], k);
  assert.equal(next.eventSeq, w.eventSeq + 2);
});

test('기억은 무거울수록 오래가고, 상대에 관한 일이 먼저 떠오른다', () => {
  const at = (days: number) => EPOCH - days * DAY;
  const light = { seq: 1, at: at(20), text: '가벼운 일', about: 'ren', weight: 1.5 }, heavy = { seq: 2, at: at(20), text: '다툼', about: 'ren', weight: 6 };
  const other = { seq: 3, at: at(1), text: '남과의 일', about: 'mio', weight: 3 };
  assert.deepEqual(recall([light, heavy, other], EPOCH, 'ren', 2).map((m) => m.seq), [2, 3]);
  assert.deepEqual(recall([{ ...heavy, at: EPOCH + 5 }], EPOCH, null, 5), [], '아직 일어나지 않은 일은 기억하지 못한다');
});

test('다른 문자가 섞이거나 말높이가 뒤섞인 글은 걸러낸다', () => {
  assert.equal(badText('오늘은 바다가 맑았다… "좋다"고 했다.', 5, 90), null);
  for (const bad of ['새 낚싯竿을 샀다', 'とても 좋다', '오늘은 good이다', '', '가'.repeat(100), '...!!']) assert.ok(badText(bad, 1, 90), bad);
  assert.equal(mixedSpeech(['바다 좋네요.', '그렇죠?', '아, 맞다.', '내일 또 봐요!'], true), false);
  assert.equal(mixedSpeech(['바다 좋네.', '그렇지요?', '내일 또 봐요!', '그래.'], false), true);
});

test('서운한 일은 실제로 있었던 일에서만 나오고, 다투거나 화해하면 지난 일이 된다', () => {
  const store = new Store(':memory:'), w = createWorld('mind', EPOCH), t = now(w) + 5 * DAY, [a, b, c] = w.people.map((p) => p.id) as [string, string, string]; store.create('main', w); learnTown(w);
  const mind = new Mind({ id: 'main', store, world: () => w, commit: () => {} }, 'm'), e = (seq: number, at: number, type: WorldEvent['type'], actor: string, other: string | null, data: WorldEvent['data'] = null, reason = '까닭'): WorldEvent => ({ seq, at, type, actor, place: 'plaza', activity: '쓰레기 줍기', reason, cause: null, other, data });
  assert.equal(mind.grudge(a, b, t), null);
  store.save('main', w, [e(9001, t - 2 * DAY, 'proposed', a, null), e(9002, t - DAY, 'ballot', b, null, { law: 9001, vote: 'no' }), e(9003, t - DAY, 'ballot', c, null, { law: 9001, vote: 'yes' })]);
  assert.match(mind.grudge(a, b, t)!, /안건 ‘쓰레기 줍기’에 .+ 반대했다/); assert.equal(mind.grudge(b, a, t), mind.grudge(a, b, t)); assert.equal(mind.grudge(a, c, t), null);
  w.will.rumors.push({ id: 1, about: a, origin: null, first: '밤마다 몰래 나간대', at: t - DAY, last: t, by: c, heard: { [a]: { text: '밤마다 나간대', from: b, hop: 2, at: t - 100 } } });
  store.save('main', w, [e(9006, t - DAY, 'rumor', c, b, { id: 1, about: a, tone: 'good' })]); assert.equal(mind.grudge(a, c, t), null, '좋게 옮긴 말은 서운하지 않다');
  store.save('main', w, [e(9007, t - DAY, 'rumor', c, b, { id: 1, about: a, tone: 'bad' })]); assert.match(mind.grudge(a, c, t)!, /밤마다 몰래 나간대/);
  store.save('main', w, [e(9004, t - 50, 'quarrel', a, c), e(9005, t - 40, 'makeup', a, b)]); assert.equal(mind.grudge(a, c, t), null); assert.equal(mind.grudge(a, b, t), null); store.close();
});
