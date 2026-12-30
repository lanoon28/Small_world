// 쌓인 서먹함, 큰돈 쓰기, 밭 울력, 채소값의 까닭
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyInput, type LoggedInput } from '../src/sim/inputs.ts';
import { lawDaily, MAX_LAWS, MAX_WORDS, refuseMotion, WORD_LIFE, type Law } from '../src/sim/laws.ts';
import { matters, stake } from '../src/sim/matters.ts';
import { DAY } from '../src/sim/time.ts';
import { talkTask, type Scene, type Talk } from '../src/mind/prompts.ts';
import { tend } from '../src/sim/will.ts';
import { bondKey, type Question, type World, type WorldEvent } from '../src/sim/types.ts';
import { advance, clone, createWorld, now, upgrade, worldHash } from '../src/sim/world.ts';
import { replay } from './replay.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000;
const cash = (w: World): number => w.people.reduce((n, p) => n + p.money, 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;

/** 물음마다 pick이 고른 답을 하는 마을. setup은 첫날 아침의 형편이다 */
function live(days: number, setup: (w: World) => void, pick: (q: Question) => string | null, each: (w: World, put: (i: any) => boolean) => void = () => {}) {
  const first = createWorld('life', EPOCH); setup(first);
  const w = clone(first), events: WorldEvent[] = [], inputs: LoggedInput[] = [], emit = (e: WorldEvent) => events.push(e), put = (i: any) => { const tick = w.tick, ok = applyInput(w, i, emit); if (ok) inputs.push({ ...i, tick }); return ok; };
  put({ kind: 'mind', on: true }); const base = cash(w);
  while (w.tick < days * DAY) { advance(w, 600, emit); each(w, put); for (const q of w.questions.filter((x) => x.answer === null)) put({ kind: 'answer', id: q.id, option: pick(q) ?? q.fallback, reason: '그러고 싶어서' }); }
  return { first, w, events, inputs, base, n: (type: string) => events.filter((e) => e.type === type).length };
}
const cold = (a: string, b: string) => { let day = -1; return (w: World, put: (i: any) => boolean) => { const d = Math.floor(w.tick / DAY); if (d === day || d > 3) return; day = d; put({ kind: 'feel', a, b, place: 'cafe', mood: 'cold', reason: '말이 겉돌았다', cause: 1 }); }; };

test('서먹함이 쌓이면 본인이 정하고, 풀거나 다투거나 멀어진다', () => {
  const pair = (w: World) => { w.bonds[bondKey('aoi', 'ren')] = 50; };
  const run = (answer: string, then = 'accept') => live(9, pair, (q) => (q.kind === 'chill' ? answer : q.kind === 'olive' ? then : null), cold('aoi', 'ren')), about = (e: WorldEvent) => ['aoi', 'ren'].includes(e.actor) && ['aoi', 'ren'].includes(e.other ?? '');
  const good = run('reach'), no = run('reach', 'refuse'), ask = run('ask'), avoid = run('avoid'), let_ = run('let'), key = bondKey('aoi', 'ren');
  assert.ok(good.events.some((e) => e.type === 'makeup' && about(e))); assert.ok(!no.events.some((e) => e.type === 'makeup' && about(e))); assert.ok(no.w.bonds[key]! < good.w.bonds[key]!);
  assert.ok(ask.events.some((e) => e.type === 'quarrel' && about(e)));
  const from = avoid.events.find((e) => e.type === 'choice' && /마주치지 않기로/.test(e.activity))!; assert.ok(from); assert.ok(avoid.w.will.apart[key]! > now(avoid.w)); assert.ok(!avoid.events.some((e) => e.type === 'talk' && e.seq > from.seq && about(e)), '피하는 동안에는 말을 섞지 않는다');
  assert.ok(!let_.events.some((e) => ['makeup', 'quarrel'].includes(e.type) && about(e)));
  for (const r of [good, ask, avoid]) assert.equal(worldHash(replay(r.first, r.inputs, r.w.tick).w), worldHash(r.w));
});

test('넉넉하면 큰돈을 쓰고, 그 돈은 새지 않으며, 고르지 않으면 아무 일도 없다', () => {
  const rich = (w: World) => { for (const p of w.people) p.money += 3_000_000; };
  for (const want of ['mend', 'feast', 'stall', 'give']) {
    const r = live(want === 'stall' ? 45 : 24, rich, (q) => (q.kind === 'spend' && q.options.some((o) => o.id === want) ? want : null)), spent = r.events.filter((e) => e.type === 'spent');
    if (want !== 'give') assert.ok(spent.length > 3, `${want} ${spent.length}`);
    for (const e of spent) assert.equal(e.data!.kind, want);
    assert.ok(Math.abs(cash(r.w) - r.base - r.events.filter((e) => e.type === 'moved').reduce((a, e) => a + Number(e.data?.money ?? 0), 0)) < 1, `${want} 돈이 새지 않는다`);
    if (want === 'stall') { const s = r.events.filter((e) => e.type === 'stall'); assert.ok(s.length > 4, `좌판 ${s.length}`); assert.ok(s.some((e) => Number(e.data!.near) > 0)); assert.ok(Object.keys(r.w.will.stalls).length <= 4); }
    if (want === 'feast') assert.ok(r.events.some((e) => e.type === 'gathering' && /동네 잔치/.test(e.activity)));
    assert.equal(worldHash(replay(r.first, r.inputs, r.w.tick).w), worldHash(r.w));
  }
  const none = live(20, rich, () => null); assert.equal(none.n('spent'), 0); assert.equal(none.n('stall'), 0);
});

test('밭 울력에 모인 만큼 병든 밭이 일찍 살아난다', () => {
  const w = createWorld('life', EPOCH), at = now(w); w.woe.blight = { name: '잎마름병', seq: 1, since: at, until: at + 40 * DAY, grow: 0.35 } as World['woe']['blight'];
  const before = w.market.crop[0]!; tend({ w, t: at, emit: () => {} }, 10); assert.ok(w.market.crop[0]! > before || before === 1000); assert.equal(w.woe.blight!.until, at + 36.5 * DAY);
  const r = live(16, (x) => { x.laws.list.push({ id: ++x.laws.count, title: '토요일 밭일 함께 하기', why: '', by: 'sora', at: now(x), seq: 1, yes: 9, no: 0, effect: { kind: 'labor', day: 6 }, next: now(x) + DAY } as Law); }, () => null);
  const done = r.events.filter((e) => e.type === 'labor'); assert.ok(done.length >= 1, '울력이 열린다'); assert.ok(done.every((e) => e.place === 'farm' && Number(e.data!.n) > 0));
});

test('말뿐인 약속은 규칙 자리를 차지하지 않고, 두 달이 지나면 흐지부지된다', () => {
  const w = createWorld('life', EPOCH), t = now(w), add = (effect: Law['effect'], at = t) => w.laws.list.push({ id: ++w.laws.count, title: `규칙 ${w.laws.count}`, why: '', by: 'sora', at, seq: 1, yes: 5, no: 1, effect, next: 0 }), word = { title: '서로 인사하기', why: '', effect: { kind: 'word' as const }, repeal: null }, tax = { ...word, title: '세금 걷기', effect: { kind: 'tax' as const, on: 'wage' as const, percent: 3 } };
  for (let i = 0; i < 5; i++) add({ kind: 'word' }, t - (i < 3 ? WORD_LIFE + DAY : 0)); for (let i = 0; i < 3; i++) add({ kind: 'dole', to: 'poor', amount: 1000 });
  assert.equal(refuseMotion(w, tax), null, '약속이 많아도 실제 규칙은 낼 수 있다'); assert.equal(refuseMotion(w, word), '말뿐인 약속이 이미 많음'); assert.ok(MAX_WORDS < MAX_LAWS);
  const out: WorldEvent[] = []; lawDaily({ w, t, emit: (e) => out.push(e) }); assert.equal(out.filter((e) => e.type === 'repealed' && e.data!.faded).length, 3); assert.equal(refuseMotion(w, word), null);
});

test('채소값은 정말 그렇게 된 까닭을 대고, 마을의 큰일은 겪는 사람에게 닿는다', () => {
  const w = createWorld('life', Date.UTC(2027, 4, 1, 15) / 1000), t = now(w), out: WorldEvent[] = []; advance(w, 10 * DAY, () => {});
  w.woe.blight = { name: '잎마름병', seq: 1, since: now(w), until: now(w) + 60 * DAY, grow: 0.35 } as World['woe']['blight']; w.market.crop = w.market.crop.map(() => 5); w.market.stock.farm = 0; w.market.stock.garden = 0;
  advance(w, 25 * DAY, (e) => out.push(e)); const up = out.filter((e) => e.type === 'price' && Number(e.data!.percent) > 0);
  assert.ok(up.length > 0); assert.ok(up.some((e) => /잎마름병/.test(e.reason)), up.map((e) => e.reason).join()); assert.ok(t < now(w));
  const m = matters(w); assert.ok(m.some((x) => x.id === 'blight')); assert.match(stake(w, 'sora', m.find((x) => x.id === 'blight')!), /농부/);
});

test('옛 저장본에는 빈 칸이 생기고 그대로 살아간다', () => {
  const old = clone(createWorld('life', EPOCH)) as any; old.rules = 14; for (const k of ['chill', 'apart', 'homes', 'spend', 'stalls']) delete old.will[k]; delete old.market.lost.blight;
  const w = upgrade(old as World, () => {}); assert.deepEqual(w.will.chill, {}); assert.deepEqual(w.will.stalls, {}); advance(w, 3 * DAY, () => {});
});

test('마음 상한 말이 없으면 서먹하게 끝나지 않는다', () => {
  const s: Scene = { t: EPOCH, a: 'aoi', b: 'ren', place: 'cafe', activityA: '손님맞이', activityB: '점심', weather: '맑음', bond: 20, first: false, met: null, promise: null, rift: null, grudge: null, topic: '그물', opening: '묻는다', absent: [], heartA: [], heartB: [], memoriesA: [], memoriesB: [] };
  const says = ['그물은 다 고치셨어요?', '아직 멀었어요.', '늦게 시작하셨네요.', '그러게요.'].map((text, i) => ({ who: i % 2 ? '태석' : '수아', text })), read = (hurt: number) => talkTask(s).read({ lines: says, hurt, mood: '서먹함', '수아가 본 태석': '그물을 고치는 중이다', '태석이 본 수아': '바른말을 잘한다' }) as Talk;
  assert.equal(read(0).mood, 'plain'); assert.equal(read(3).mood, 'cold');
});
