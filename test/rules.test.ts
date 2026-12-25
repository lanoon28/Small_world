// 주민이 만드는 규칙과 풍습: 마을은 그대로 시행하고, 돈은 새지 않고, 입력만으로 똑같이 다시 산다
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { removePerson } from '../src/sim/decisions.ts';
import { applyInput, type Input, type LoggedInput } from '../src/sim/inputs.ts';
import { banned, customs, has, lawDaily, lawWeek, MAX_LAWS, refuseCustom, refuseMotion, resolveCustom, restsOn, terms, withhold, WAYS, type Effect, type Law, type Motion, type Way } from '../src/sim/laws.ts';
import { random } from '../src/sim/rng.ts';
import { civilDay, DAY, HOUR, midnightOf, weekday } from '../src/sim/time.ts';
import type { Question, World, WorldEvent } from '../src/sim/types.ts';
import { advance, clone, createWorld, now, upgrade, worldHash } from '../src/sim/world.ts';
import { replay } from './replay.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000;
const cash = (w: World): number => w.people.reduce((n, p) => n + p.money, 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;
const motion = (effect: Effect, title = '새 규칙'): Motion => ({ title, why: '그러면 좋겠어서', effect, repeal: null });
const law = (w: World, effect: Effect, title = '새 규칙'): Law => { const l: Law = { id: ++w.laws.count, title, why: '', by: w.people[0]!.id, at: now(w), seq: 1, yes: 5, no: 1, effect, next: 0 }; w.laws.list.push(l); return l; };
const MENU: Effect[] = [
  { kind: 'tax', on: 'wage', percent: 10 }, { kind: 'dole', to: 'all', amount: 800 }, { kind: 'ban', place: 'beach', from: 8, to: 23, fine: 1500 }, { kind: 'feast', place: 'plaza', every: 7, cost: 3000 },
  { kind: 'levy', amount: 500 }, { kind: 'thing', place: 'plaza', cost: 20000 }, { kind: 'cap', shop: 'cafe', price: 700 }, { kind: 'rest', day: 3 }, { kind: 'word' }, { kind: 'tax', on: 'rich', percent: 5 },
];

/** 모델 대신 차례로 안건을 내고, 대체로 찬성하는 마을 */
function live(seed: string, days: number, from: number) {
  const first = createWorld(seed, EPOCH), w = clone(first), events: WorldEvent[] = [], inputs: LoggedInput[] = [], emit = (e: WorldEvent) => events.push(e); let k = from, rolls = 0, shy = false;
  const roll = () => random({}, seed, `r${rolls++}`), put = (i: Input) => { const tick = w.tick; if (applyInput(w, i, emit)) inputs.push({ ...i, tick }); };
  put({ kind: 'mind', on: true }); const base = cash(w);
  while (w.tick < days * DAY) {
    advance(w, 600, emit);
    for (const q of w.questions.filter((x) => x.answer === null)) {
      if (q.kind === 'motion') {
        const old = w.laws.list[0], drop = !!old && k % 5 === 4;
        if (k % 3 === 1 && !shy) { shy = true; put({ kind: 'answer', id: q.id, option: 'none', reason: '바라는 것이 없어서' }); continue; }
        shy = false;
        put({ kind: 'answer', id: q.id, option: drop ? 'repeal' : 'new', reason: '바라는 것', motion: drop ? { ...motion({ kind: 'word' }, old.title), repeal: old.id } : motion(MENU[k % MENU.length]!, `규칙 ${k}번`) }); k++;
      } else if (q.kind === 'assent') put({ kind: 'answer', id: q.id, option: w.laws.motion!.title !== '규칙 6번' && roll() < 0.72 ? 'yes' : 'no', reason: '내 생각' });
      else put({ kind: 'answer', id: q.id, option: q.fallback, reason: '그러고 싶어서' });
    }
  }
  return { first, w, events, inputs, base };
}
const runs = [live('a', 70, 0), live('b', 70, 4)];

test('안건을 내고, 모두가 표를 던지고, 정해진 대로 시행하고, 다시 없앤다', () => {
  const all = runs.flatMap((r) => r.events), n = (type: string) => all.filter((e) => e.type === type).length;
  for (const type of ['proposed', 'lawed', 'rejected', 'repealed', 'taxed', 'doled', 'fined', 'erected']) assert.ok(n(type) > 0 , `${type} 없음`);
  assert.ok(runs[0]!.inputs.some((i, j, list) => i.kind === 'answer' && i.option === 'none' && i.reason === '바라는 것이 없어서' && list.slice(j).some((x) => x.kind === 'answer' && !!x.motion && x.tick - i.tick < 4 * HOUR)), '앞사람이 내지 않으면 다음 사람에게 묻는다');
  assert.ok(all.some((e) => e.type === 'gathering' && e.data?.town), '정한 날에 모이지 않음');
  for (const e of all.filter((x) => x.type === 'lawed' || x.type === 'rejected' || x.type === 'repealed')) {
    const votes = runs.flatMap((r) => (r.events.includes(e) ? r.events.filter((x) => x.type === 'ballot' && x.data?.law === e.cause) : [])), yes = votes.filter((v) => v.data!.vote === 'yes').length;
    assert.equal(Number(e.data!.yes), yes + 1, `낸 사람은 찬성으로 친다 ${JSON.stringify([e.type, e.activity, e.data, votes.length, e.actor])}`); assert.equal(Number(e.data!.no), votes.length - yes);
    assert.equal(e.type === 'rejected', Number(e.data!.yes) <= Number(e.data!.no));
  }
});
test('입력만으로 똑같이 다시 살고, 마을의 돈은 새지 않는다', () => {
  for (const { first, w, events, inputs, base } of runs) {
    const again = replay(first, inputs, w.tick); assert.equal(worldHash(again.w), worldHash(w)); assert.deepEqual(again.events, events);
    const brought = events.filter((e) => e.type === 'moved').reduce((s, e) => s + Number(e.data?.money ?? 0), 0);
    assert.ok(Math.abs(cash(w) - base - brought) < 1, `${cash(w) - base - brought}(10원) 어긋남`);
  }
});
test('할 수 없는 안건만 돌려보내고, 마을에 해로운 안건은 막지 않는다', () => {
  const w = createWorld('a', EPOCH);
  assert.equal(refuseMotion(w, motion({ kind: 'tax', on: 'wage', percent: 50 })), null); assert.equal(refuseMotion(w, motion({ kind: 'cap', shop: 'cafe', price: 500 })), null, '가게가 망할 값도 막지 않는다');
  const bad: Effect[] = [{ kind: 'tax', on: 'wage', percent: 99 }, { kind: 'levy', amount: 0.5 }, { kind: 'dole', to: 'me' as 'all', amount: 500 }, { kind: 'feast', place: 'gallery', every: 7, cost: 0 }, { kind: 'ban', place: 'beach', from: 5, to: 5, fine: 0 }, { kind: 'rest', day: 9 }, { kind: 'cap', shop: 'cafe', price: 10 }, { kind: 'thing', place: 'nowhere', cost: 9000 }, { kind: 'magic' } as never];
  for (const e of bad) assert.ok(refuseMotion(w, motion(e)), JSON.stringify(e));
  assert.ok(refuseMotion(w, { ...motion({ kind: 'word' }), repeal: 7 })); assert.ok(refuseMotion(w, motion({ kind: 'word' }, '')));
  law(w, { kind: 'levy', amount: 500 }, '회비'); assert.ok(refuseMotion(w, motion({ kind: 'word' }, '회비')), '같은 이름'); assert.ok(refuseMotion(w, motion({ kind: 'levy', amount: 500 }, '다른 이름')), '같은 내용');
  for (let i = 1; i < MAX_LAWS; i++) law(w, { kind: 'word' }, `약속 ${i}`);
  assert.ok(refuseMotion(w, motion({ kind: 'word' }, '하나 더')));
});
test('세금은 걷은 만큼만 금고로 가고, 금고가 비면 나누지 못한다', () => {
  const w = createWorld('a', EPOCH), events: WorldEvent[] = [], c = { w, t: now(w), emit: (e: WorldEvent) => { events.push(e); } };
  law(w, { kind: 'tax', on: 'wage', percent: 10 }); const purse = w.market.till.town; assert.equal(withhold(w, 1005), 100); assert.equal(w.market.till.town, purse + 100);
  law(w, { kind: 'dole', to: 'all', amount: 1000 }); w.market.till.town = 2500; const sum = cash(w); lawWeek(c); assert.equal(cash(w), sum); assert.equal(w.market.till.town, 500);
  const given = events.find((e) => e.type === 'doled')!; assert.equal(given.data!.n, 2); assert.ok(Number(given.data!.short) > 0);
});
test('쉬는 날과 금지 시간은 자정을 넘겨도 맞게 센다', () => {
  const w = createWorld('a', EPOCH), day = civilDay(now(w)), at = (h: number) => midnightOf(day) + h * HOUR; law(w, { kind: 'ban', place: 'beach', from: 22, to: 5, fine: 0 }); law(w, { kind: 'rest', day: weekday(day) });
  assert.ok(banned(w, 'beach', at(23)) && banned(w, 'beach', at(2))); assert.equal(banned(w, 'beach', at(12)), null); assert.equal(banned(w, 'plaza', at(23)), null); assert.ok(restsOn(w, day)); assert.ok(!restsOn(w, day + 1));
  for (const e of MENU) assert.ok(terms(e).length > 5);
});
test('돈이 모여야 세우고, 낸 사람이 떠나도 규칙은 남는다', () => {
  const w = createWorld('a', EPOCH), c = { w, t: now(w), emit: () => {} }; law(w, { kind: 'thing', place: 'plaza', cost: 30000 }, '광장 종'); w.market.till.town = 1000; lawDaily(c); assert.equal(w.laws.things.length, 0);
  w.market.till.town = 40000; lawDaily(c); assert.equal(w.laws.things.length, 1); assert.equal(w.laws.list.length, 0); assert.equal(w.market.till.town, 10000);
  law(w, { kind: 'levy', amount: 300 }); const p = w.people[0]!; w.laws.motion = { ...motion({ kind: 'word' }), by: p.id, at: c.t, seq: 5, asked: false, votes: { [p.id]: 'yes' } }; removePerson(c, p, { seq: 1, how: 'left', age: 30 });
  assert.equal(w.laws.list.length, 1); assert.deepEqual(w.laws.motion!.votes, {}); advance(w, 8 * DAY, () => {}); assert.equal(w.laws.motion, null);
});
test('바깥 정착지는 저마다 풍습을 만들고, 어긋나는 풍습은 새것이 밀어낸다', () => {
  const w = createWorld('a', EPOCH), t = now(w), who = w.people.slice(0, 3).map((p) => p.id), r = { id: 'r1', x: 1, y: 0, name: '새터', found: { by: who[0]!, at: t, seq: 1 }, first: { by: who[0]!, at: t - 40 * DAY }, empty: null, people: who.map((id) => ({ id, since: t, money: 0, friend: null })), food: 80, wood: 0, trees: 60, fields: 1, built: [], work: 0, plan: 'food', seq: 1, hungry: 0 };
  w.land.found.push(r); const c = { w, t, emit: () => {} }; customs(c, r, []); assert.equal(w.questions.filter((q) => q.kind === 'custom').length, 0, '생각하는 모델이 없으면 묻지 않는다');
  w.mind = true; customs(c, r, []); customs(c, r, []); assert.equal(w.questions.filter((q) => q.kind === 'custom').length, 1);
  const put = (title: string, way: Way) => resolveCustom(c, { ...w.questions.at(-1)!, answer: 'new', custom: { title, why: '그해 겨울부터', way } } as Question), here = w.land.found[0]!;
  put('첫눈 오면 문 열어 두기', 'welcome'); assert.ok(has(here, 'welcome')); put('낯선 배 돌려보내기', 'closed'); assert.ok(has(here, 'closed') && !has(here, 'welcome'));
  put('달마다 솥 하나로 먹기', 'feast'); put('큰 나무에 이름 붙이기', 'word'); put('이른 아침 바다에 인사하기', 'word'); assert.equal(here.customs!.length, 3);
  assert.ok(refuseCustom(here, { title: '달마다 솥 하나로 먹기', why: '', way: 'share' })); assert.ok(refuseCustom(here, { title: '마법 부리기', why: '', way: 'magic' as Way })); assert.equal(Object.keys(WAYS).length, 7);
});
test('옛 마을에는 빈 규칙집이 생긴다', () => {
  const old = clone(createWorld('a', EPOCH)) as Partial<World>; old.rules = 10; delete old.laws; const up = upgrade(old as World, () => {}); assert.deepEqual(up.laws.list, []); advance(up, DAY, () => {});
});
