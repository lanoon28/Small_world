// 스스로 넓어지는 세계: 탐험, 이름, 이주, 정착지의 살림
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { atlas } from '../src/atlas.ts';
import { describe, learnTown } from '../src/describe.ts';
import { choiceTask } from '../src/mind/prompts.ts';
import { writePaper } from '../src/newspaper.ts';
import { applyInput, type Input, type LoggedInput } from '../src/sim/inputs.ts';
import { forecast, frontier } from '../src/sim/land.ts';
import { random } from '../src/sim/rng.ts';
import { away, childrenOf, grown, guardianOf, spouseOf } from '../src/sim/roles.ts';
import { CELL, survey } from '../src/sim/terra.ts';
import { DAY } from '../src/sim/time.ts';
import type { Question, World, WorldEvent } from '../src/sim/types.ts';
import { advance, clone, createWorld, now, RULES_VERSION, upgrade, worldHash } from '../src/sim/world.ts';
import { replay } from './replay.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000;
const wealth = (w: World) => w.people.reduce((n, p) => n + p.money, 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;

/** 떠나 보자는 말에 절반쯤 응하는 마을 */
function settlers(seed: string, days: number) {
  const w = createWorld(seed, EPOCH), first = clone(w), events: WorldEvent[] = [], inputs: LoggedInput[] = [], asked: Question[] = [], bad: string[] = [], rng = {};
  let whole = wealth(w);
  const emit = (e: WorldEvent) => {
    if (e.type === 'moved') whole += Number(e.data!.money);
    // 길을 떠나 있는 사람은 마을에서 아무 일도 겪지 않는다
    const trip = w.land.trip;
    if (trip?.out && (e.actor === trip.who || (e.other === trip.who && !['depart', 'arrive', 'deliver'].includes(e.type))) && !['explored', 'letter', 'mourn', 'farewell', 'rent', 'pension', 'share', 'cancelled'].includes(e.type)) bad.push(`길에서 ${e.type}`);
    events.push(e);
  };
  const give = (i: Input) => { if (applyInput(w, i, emit)) inputs.push({ ...i, tick: w.tick }); };
  give({ kind: 'mind', on: true });
  for (let i = 0; i < days * 288; i++) {
    advance(w, 300, emit);
    for (const q of w.questions.filter((x) => x.answer === null)) {
      asked.push(structuredClone(q));
      give({ kind: 'answer', id: q.id, option: ['settle', 'explore'].includes(q.kind) ? q.options[Math.floor(random(rng, seed, 'way') * q.options.length)]!.id : q.fallback, reason: '그러고 싶어서' });
    }
    if (i % 288) continue;
    if (wealth(w) !== whole) { bad.push(`${i / 288}일 ${wealth(w) - whole}(10원)`); whole = wealth(w); }
    const ids = [...w.people, ...w.land.found.flatMap((r) => r.people)].map((p) => p.id);
    if (new Set(ids).size !== ids.length) bad.push('한 사람이 두 곳에 있음');
    for (const r of w.land.found) { if (r.food < 0 || r.wood < 0 || r.trees < 0 || r.trees > 100) bad.push(`${r.name} 셈이 어긋남`); if (r.people.length && !r.people.some((s) => grown(w, s.id))) bad.push('아이만 남은 정착지'); }
    for (const p of w.people) if (!grown(w, p.id) && !guardianOf(w, p.id) && !w.questions.some((q) => q.kind === 'ward')) bad.push(`${p.id} 돌볼 사람 없음`);
  }
  return { w, first, events, inputs, asked, bad };
}
const run = settlers('a', 300), of = (type: WorldEvent['type']) => run.events.filter((e) => e.type === type);

test('땅은 좌표만으로 정해지고 이웃한 곳과 이어진다', () => {
  assert.deepEqual(survey('x', 2, -1), survey('x', 2, -1));
  let same = 0, all = 0;
  const wet = (g: string) => g === 'sea' || g === 'deep';
  for (let y = -3; y < 3; y++) for (let x = -3; x < 3; x++) { const a = survey('x', x, y), b = survey('x', x + 1, y); for (let j = 0; j < CELL; j++) { all++; if (wet(a.tiles[j * CELL + CELL - 1]!) === wet(b.tiles[j * CELL]!)) same++; } }
  assert.ok(same / all > 0.95, `해안선이 ${Math.round((same / all) * 100)}%만 이어짐`);
});

test('가 본 곳만 지도에 생기고, 다녀온 사람이 이름을 붙인다', () => {
  assert.equal(createWorld('a', EPOCH).land.found.length, 0);
  assert.ok(of('found').length >= 3);
  assert.equal(of('found').length, run.w.land.found.length);
  for (const f of of('found')) {
    const went = run.events.find((e) => e.seq === f.cause)!, name = of('named').find((e) => e.cause === f.seq);
    assert.equal(went.type, 'explored'); assert.equal(went.actor, f.actor);
    assert.ok(f.at - went.at >= DAY / 2);
    if (now(run.w) - f.at > DAY) assert.equal(name?.actor, f.actor);
  }
  const near = frontier(createWorld('a', EPOCH));
  assert.equal(near.length, 4);
  assert.ok(frontier(run.w).every((s) => !run.w.land.found.some((r) => r.x === s.x && r.y === s.y)));
});

test('길을 떠난 사람은 마을에 없고, 사람과 돈은 어긋나지 않는다', () => assert.deepEqual(run.bad, []));

test('옮겨 간 사람은 식구와 함께 정착지에서 살아간다', () => {
  assert.ok(of('settled').length >= 5 && of('raised').length >= 3);
  for (const r of run.w.land.found) for (const s of r.people) {
    const mate = spouseOf(run.w, s.id);
    if (mate) assert.ok(r.people.some((x) => x.id === mate), '부부가 떨어져 산다');
    assert.ok(!run.w.people.some((p) => p.id === s.id));
  }
  for (const p of run.w.people) for (const k of childrenOf(run.w, p.id)) assert.ok(run.w.people.some((x) => x.id === k));
  // 배우자에게도 따로 묻는다
  for (const q of run.asked.filter((x) => x.kind === 'settle' && !x.about)) if (q.facts.some((f) => f.includes('배우자가 싫다고 하면'))) assert.ok(run.asked.some((x) => x.kind === 'settle' && x.about === q.who) || !of('settled').some((e) => e.actor === q.who && e.at - q.asked < 2 * DAY && e.at > q.asked));
});

test('먹을 것이 떨어진 정착지는 빈 마을이 되고, 사람은 돌아온다', () => {
  const w = clone(run.w), r = w.land.found.find((x) => x.people.length > 1)!, folk = r.people.map((p) => p.id), before = wealth(w), events: WorldEvent[] = [];
  r.food = 0; r.fields = 0; r.trees = 0; r.hungry = 29;
  const poor = { ...survey(w.seed, r.x, r.y) };
  Object.assign(survey(w.seed, r.x, r.y), { soil: 0, fish: 0 });
  advance(w, 2 * DAY, (e) => events.push(e));
  Object.assign(survey(w.seed, r.x, r.y), poor);
  assert.equal(r.people.length, 0); assert.notEqual(r.empty, null);
  assert.ok(events.some((e) => e.type === 'deserted' && e.place === r.id));
  for (const id of folk) assert.ok(w.people.some((p) => p.id === id) || w.town.gone.some((g) => g.id === id && g.how === 'passed'));
  assert.equal(wealth(w), before + events.filter((e) => e.type === 'moved').reduce((n, e) => n + Number(e.data!.money), 0));
});

test('같은 입력을 다시 넣으면 같은 세계가 된다', () => assert.equal(worldHash(replay(run.first, run.inputs, run.w.tick).w), worldHash(run.w)));

test('지난 규칙의 마을은 가 본 땅이 없는 채로 이어진다', () => {
  const old = JSON.parse(JSON.stringify(run.first)); old.rules = 7; delete old.land;
  const w = upgrade(old, () => {});
  assert.equal(w.rules, RULES_VERSION); assert.deepEqual(w.land.found, []);
  advance(w, 30 * DAY, () => {});
});

test('화면, 신문, 주민의 말에 바깥땅이 바르게 나온다', () => {
  learnTown(run.w);
  const view = atlas(run.w, () => [], (seq) => run.events.find((e) => e.seq === seq));
  assert.equal(view.regions.length, run.w.land.found.length);
  for (const r of view.regions) { assert.equal(r.tiles.length, CELL * CELL); assert.ok(!/undefined|NaN/.test(JSON.stringify(r))); }
  const far = run.events.filter((e) => ['explored', 'found', 'named', 'settled', 'council', 'raised', 'joined', 'letter', 'shipment', 'returned', 'deserted', 'hunger', 'wrecked', 'flood'].includes(e.type));
  for (const e of far) assert.ok(!/undefined|NaN|\br-?\d+,/.test(describe(e)), describe(e));
  const day = of('found')[0]!, paper = writePaper(1, run.events.filter((e) => Math.abs(e.at - day.at) < DAY / 2), null, { issue: 1, population: 13, startedAt: EPOCH });
  assert.ok(paper.articles.some((a) => a.section === '바깥땅'));
  for (const kind of ['explore', 'christen', 'settle', 'council'] as const) {
    const q = run.asked.find((x) => x.kind === kind)!, task = choiceTask(q, q.asked, []);
    assert.ok(q.options.length >= 2 && !/undefined|NaN/.test(task.system + task.user), kind);
  }
  assert.ok(!away(run.w, 'nobody'));
});

test('정착지의 일은 며칠쯤 걸리고 먹을 것이 얼마나 남는지 셈해서 알려 준다', () => {
  const w = createWorld('a', EPOCH), t = now(w), id = w.people[0]!.id, spot = [[1, 0], [0, 1], [1, 1], [-1, 0], [0, -1], [2, 0]].find(([x, y]) => survey(w.seed, x!, y!).livable)!;
  const r: World['land']['found'][number] = { id: 'r1', x: spot[0]!, y: spot[1]!, name: '새터', found: { by: id, at: t, seq: 1 }, first: { by: id, at: t - 30 * DAY }, empty: null, people: [{ id, since: t, money: 0, friend: null }], food: 40, wood: 6, trees: 40, fields: 0, built: [], work: 0, plan: 'food', seq: 1, hungry: 0 };
  const food = forecast(w, r, 'food', t), well = forecast(w, r, 'well', t), store = forecast(w, r, 'store', t);
  assert.equal(food.days, null); assert.ok(food.gain > well.gain, '짓는 동안은 덜 거둔다'); assert.ok(well.days! > 3 && well.days! < 40 && store.days! > well.days!);
  assert.ok(forecast(w, { ...r, people: [...r.people, { id: w.people[1]!.id, since: t, money: 0, friend: null }] }, 'well', t).days! < well.days!, '둘이면 더 빠르다');
});
