// 주민의 결정과 되돌릴 수 없는 일: 폐업, 이주, 이어받기
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { personas } from '../src/mind/personas.ts';
import { writePaper } from '../src/newspaper.ts';
import { applyInput, type Input, type LoggedInput } from '../src/sim/inputs.ts';
import { byId, wanderers } from '../src/sim/residents.ts';
import { random } from '../src/sim/rng.ts';
import { everyone } from '../src/sim/land.ts';
import { holder, roleOf, self } from '../src/sim/roles.ts';
import type { Question, World, WorldEvent } from '../src/sim/types.ts';
import { advance, clone, createWorld, now, RULES_VERSION, upgrade, worldHash } from '../src/sim/world.ts';
import { replay } from './replay.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000, DAY = 86400;
const wealth = (w: World) => w.people.reduce((n, p) => n + p.money, 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;

/** 정한 방식대로 답하는 마을 */
function live(seed: string, days: number, pick: (q: Question, roll: () => number) => string, begin: (w: World) => void = () => {}) {
  const w = createWorld(seed, EPOCH); begin(w); const first = clone(w), events: WorldEvent[] = [], inputs: LoggedInput[] = [], rng = {}, bad: string[] = [];
  const emit = (e: WorldEvent) => events.push(e), roll = () => random(rng, seed, 'way');
  const give = (i: Input) => { if (applyInput(w, i, emit)) inputs.push({ ...i, tick: w.tick }); };
  let whole = wealth(w), read = 0;
  give({ kind: 'mind', on: true });
  for (let i = 0; i < days * 288; i++) {
    advance(w, 300, emit);
    for (; read < events.length; read++) {
      const e = events[read]!; if (e.type === 'moved') whole += Number(e.data!.money);
      // 약속은 나눈 말에서 나온다
      if (e.type === 'talk' && roll() < 0.15) give({ kind: 'feel', a: e.actor, b: e.other!, place: e.place, mood: 'plain', reason: '', cause: e.seq, pact: { kind: 'meet', place: roll() < 0.5 ? 'plaza' : 'beach', days: Math.floor(roll() * 4), say: '같이 봐요' } });
    }
    if (wealth(w) !== whole) { bad.push(`${i / 288}일 ${wealth(w) - whole}(10원)`); whole = wealth(w); }
    for (const q of w.questions.filter((x) => x.answer === null)) give({ kind: 'answer', id: q.id, option: pick(q, roll), reason: '그러고 싶어서' });
  }
  return { w, first, events, inputs, bad };
}
const wild = ['a', 'c'].map((seed) => live(seed, 240, (q, roll) => (q.calm ? q.options[Math.floor(roll() * q.options.length)]!.id : q.fallback)));

test('아무렇게나 정해도 돈은 맞고, 폐업과 이주가 실제로 일어난다', () => {
  for (const r of wild) { assert.deepEqual(r.bad, []); assert.ok(everyone(r.w) >= 8); }
  const all = wild.flatMap((r) => r.events);
  for (const type of ['shut', 'left', 'farewell', 'ballot', 'aid'] as const) assert.ok(all.some((e) => e.type === type), type);
  assert.ok(all.some((e) => e.type === 'moved' && wanderers.some((x) => x.id === e.actor)), '빈자리를 이어받은 사람이 있다');
});

test('떠난 사람은 다시 나타나지 않고, 흔적은 기록에만 남는다', () => {
  for (const { w, events } of wild) for (const g of w.town.gone.filter((x) => x.how !== 'moved')) {
    assert.ok(!events.some((e) => e.seq > g.seq && !['farewell', 'mourn', 'funeral', 'parted'].includes(e.type) && (e.actor === g.id || e.other === g.id)), g.id);
    assert.ok(!w.people.some((p) => p.id === g.id) && !JSON.stringify([w.bonds, w.rifts, w.talked, w.appointments, w.questions, w.market.side, w.town.owed, w.town.strain]).replaceAll(`home-${g.id}`, '').includes(g.id), `${g.id} 남은 상태`);
  }
});

test('한 자리에는 한 사람만 있고, 문 닫은 가게에서는 아무도 사 먹지 못한다', () => {
  for (const { w, events } of wild) {
    const roles = w.people.map((p) => roleOf(w, p.id));
    assert.equal(new Set(roles).size, roles.length);
    for (const p of w.people) assert.ok(self(w, p.id).home, p.id);
    for (const shop of ['cafe', 'bakery']) {
      let shut = false;
      for (const e of events) {
        if (e.type === 'shut' && e.place === shop) shut = true;
        if (e.type === 'built' && e.data!.project === `reopen-${shop}`) shut = false;
        if (shut && e.place === shop && e.type !== 'vote') assert.ok(!e.data?.cost && e.type !== 'visitors' && e.type !== 'menu', `${shop} ${e.seq} ${e.type}`);
      }
    }
  }
});

test('표는 온 사람 수만큼이고, 투표 결과는 표를 센 것과 같다', () => {
  for (const { events } of wild) for (const v of events.filter((e) => e.type === 'vote')) {
    const cast = events.filter((e) => e.type === 'ballot' && e.seq < v.seq && v.at - e.at <= 3700), tally: Record<string, number> = {};
    for (const b of cast) tally[String(b.data!.project)] = (tally[String(b.data!.project)] ?? 0) + 1;
    assert.equal(new Set(cast.map((b) => b.actor)).size, cast.length);
    assert.equal(tally[String(v.data!.project)], v.data!.n);
    assert.equal(Math.max(...Object.values(tally)), v.data!.n);
  }
});

test('기록된 답만으로 폐업과 이주까지 똑같이 다시 만들 수 있다', () => {
  const r = wild[0]!, again = replay(r.first, r.inputs, r.w.tick);
  assert.equal(worldHash(again.w), worldHash(r.w));
});

test('고집을 부리면 가게가 망하고, 형편에 맞추면 버틴다', () => {
  // 카페 금고가 얇은 채로 시작한다. 정한 것만 다르고 나머지는 같다
  const thin = (w: World) => { w.market.till.cafe = Math.round(w.market.till.cafe * 0.35); }, seeds = ['a', 'b', 'f'];
  const shut = (pick: Parameters<typeof live>[2]) => seeds.filter((s) => live(s, 90, pick, thin).events.some((e) => e.type === 'shut')).length;
  const still = shut((q) => (q.kind === 'price' ? q.options.find((o) => /그대로/.test(o.label))!.id : q.options.find((o) => ['keep', 'hold', 'stay'].includes(o.id))?.id ?? q.fallback)), fit = shut((q) => q.fallback);
  assert.ok(still > fit, `고집 ${still}곳, 맞춤 ${fit}곳`);
});

test('목수가 떠나도 정해진 공사는 이웃 마을 목수가 마친다', () => {
  const w = createWorld('a', EPOCH), events: WorldEvent[] = [];
  while (w.town.plan?.state !== 'building') advance(w, 3600, (e) => events.push(e));
  w.town.going.riku = { at: now(w), seq: w.eventSeq, reason: '시험' };
  advance(w, 40 * DAY, (e) => events.push(e));
  assert.equal(holder(w, 'riku') === 'riku', false);
  assert.ok(events.some((e) => e.type === 'left' && e.actor === 'riku') && events.some((e) => e.type === 'built' && e.actor !== 'riku'));
});

test('7단계 마을을 옮기면 살던 그대로이고 새 칸만 생긴다', () => {
  const w = createWorld('old', EPOCH); advance(w, 25 * DAY);
  const old = clone(w) as unknown as { rules: number; market: Record<string, unknown>; town: Record<string, unknown> };
  old.rules = 5;
  for (const k of ['book', 'short', 'shut']) delete old.market[k];
  for (const k of ['poll', 'roles', 'empty', 'gone', 'going', 'strain', 'owed', 'asked']) delete old.town[k];
  const next = upgrade(old as unknown as World, () => {});
  assert.equal(next.rules, RULES_VERSION);
  for (const k of ['people', 'eco', 'bonds', 'questions'] as const) assert.deepEqual(next[k], w[k]);
  assert.deepEqual(next.market.till, w.market.till); assert.deepEqual(next.town.built, w.town.built);
  advance(next, 30 * DAY);
});

test('폐업과 이주는 신문 머리에 실리고, 근거 사건이 딸려 있다', () => {
  const { w, events } = wild[0]!, e = events.find((x) => x.type === 'left')!, day = Math.floor((e.at + 32400) / DAY);
  const paper = writePaper(day, events.filter((x) => Math.abs(x.at - e.at) < DAY / 2), null, { issue: 1, population: w.people.length, startedAt: EPOCH });
  const story = paper.articles.find((a) => a.events.includes(e.seq))!;
  assert.match(story.title, /청사포를 떠나/);
  assert.ok(paper.articles.indexOf(story) < 3);
  const vote = events.find((x) => x.type === 'vote')!;
  assert.equal(writePaper(0, [vote], null, { issue: 1, population: 12, startedAt: 0 }).stats.spent, 0, '투표한 공사비는 주민이 쓴 돈이 아니다');
});

test('마을에 살 수 있는 사람은 모두 성격과 말투가 있다', () => {
  for (const id of Object.keys(byId)) assert.ok(personas[id]?.nature && personas[id]?.voice, id);
});
