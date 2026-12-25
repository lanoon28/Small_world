import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acts, GOODS, refuse, type GuestInput } from '../src/sim/guest.ts';
import { applyInput, type Input, type LoggedInput } from '../src/sim/inputs.ts';
import { places, W } from '../src/sim/map.ts';
import { random } from '../src/sim/rng.ts';
import { advance, clone, createWorld, now, worldHash, type World, type WorldEvent } from '../src/sim/world.ts';
import { replay } from './replay.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000;
const g = (x: Omit<GuestInput, 'kind'>): GuestInput => ({ kind: 'guest', ...x });
const wealth = (w: World) => w.people.reduce((n, p) => n + p.money, 0) + (w.guest?.money ?? 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;
const none = () => {};
const goTo = (w: World, to: string) => { assert.ok(applyInput(w, g({ do: 'visit', to }), none)); for (let i = 0; i < 900 && w.guest!.goal !== null; i++) advance(w, 1); assert.equal(w.guest!.place, to); };

test('할 수 없는 일은 까닭을 말하고 아무것도 바꾸지 않는다', () => {
  const w = createWorld('g', EPOCH); advance(w, 9 * 3600);
  const no = (x: Omit<GuestInput, 'kind'>, why: RegExp) => { const before = worldHash(w); assert.match(refuse(w, g(x), now(w)) ?? '', why); assert.equal(applyInput(w, g(x), none), false); assert.equal(worldHash(w), before); };
  no({ do: 'go', x: 20, y: 10 }, /나와 있지 않다/);
  for (const name of ['', '아홉글자가넘는이름', '<b>', '가 나']) no({ do: 'come', name }, /이름은/);
  assert.ok(applyInput(w, g({ do: 'come', name: '민준' }), none));
  no({ do: 'come', name: '민준' }, /이미/);
  no({ do: 'visit', to: 'gallery' }, /아직/); no({ do: 'visit', to: 'constructor' }, /아직/); no({ do: 'visit', to: 'riverside' }, /아직/);
  no({ do: 'go', x: 50, y: 14 }, /길이 없다/); no({ do: 'go', x: -1, y: 3 }, /갈 수 없는/); no({ do: 'go', x: 1.5, y: 3 }, /갈 수 없는/);
  no({ do: 'act', id: 'fish' }, /여기서는/); no({ do: 'buy', id: 'chair' }, /팔지 않는다/);
  no({ do: 'give', to: 'aoi', id: 'fish' }, /가진 것이 없다/); no({ do: 'say', to: 'nobody' }, /가까이/);
});

test('걷고, 낚고, 팔고, 가구를 산다. 돈은 그만큼만 움직인다', () => {
  const w = createWorld('g', EPOCH); advance(w, 9 * 3600);
  applyInput(w, g({ do: 'come', name: '민준' }), none);
  const whole = wealth(w);
  goTo(w, 'pier');
  for (let i = 0; i < 12 && !w.guest!.bag.fish; i++) { assert.ok(applyInput(w, g({ do: 'act', id: 'fish' }), none)); assert.equal(applyInput(w, g({ do: 'act', id: 'fish' }), none), false, '한 번에 하나씩'); advance(w, 180); }
  assert.ok(w.guest!.bag.fish > 0);
  goTo(w, 'harbor'); assert.ok(applyInput(w, g({ do: 'act', id: 'sell' }), none)); advance(w, 120);
  assert.equal(w.guest!.bag.fish, 0); assert.ok(w.guest!.money > 10000);
  goTo(w, 'workshop'); const had = w.guest!.money;
  assert.ok(applyInput(w, g({ do: 'buy', id: 'chair' }), none)); assert.equal(applyInput(w, g({ do: 'buy', id: 'chair' }), none), false);
  assert.equal(w.guest!.money, had - GOODS.chair!.cost); assert.deepEqual(w.guest!.home, ['chair']);
  assert.equal(wealth(w), whole);
  advance(w, 25 * 60); assert.ok(w.guest!.leaving || !w.guest!.here); advance(w, 3600); assert.equal(w.guest!.here, false, '오래 자리를 비우면 집으로 간다');
});

test('마구잡이로 움직여도 규칙이 지켜지고, 기록된 입력만으로 똑같이 되살아난다', () => {
  const w = createWorld('fuzz', EPOCH), first = clone(w), events: WorldEvent[] = [], inputs: LoggedInput[] = [], rng = {}, roll = () => random(rng, 'fuzz', 'guest');
  const emit = (e: WorldEvent) => { events.push(e); };
  const some = <T>(list: T[]): T => list[Math.floor(roll() * list.length)]!;
  const whole = wealth(w), did = new Set<string>();
  for (let i = 0; i < 6000; i++) {
    advance(w, 1 + Math.floor(roll() * 120), emit);
    const here = w.guest?.here ? acts(w, now(w)).filter((a) => !a.why).map((a) => a.id) : [];
    const input: Input = !w.guest?.here ? g({ do: 'come', name: '민준' }) : some([
      g({ do: 'visit', to: some(Object.keys(places)) }), g({ do: 'go', x: Math.floor(roll() * W), y: Math.floor(roll() * 44) }), ...(here.length ? Array.from({ length: 6 }, () => g({ do: 'act', id: some(here) })) : []),
      g({ do: 'buy', id: some(Object.keys(GOODS)) }), g({ do: 'give', to: some(w.people).id, id: some(['fish', 'veg', 'flower']) }), g({ do: 'say', to: some(w.people).id }), ...(roll() < 0.02 ? [g({ do: 'leave' })] : []),
    ]);
    if (applyInput(w, input, emit)) { inputs.push({ ...input, tick: w.tick }); did.add(input.kind === 'guest' ? input.do : ''); }
    const v = w.guest!; assert.ok(v.money >= 0 && Object.values(v.bag).every((n) => n >= 0));
  }
  assert.equal(wealth(w), whole);
  for (const x of ['come', 'visit', 'go', 'act', 'give', 'say', 'buy']) assert.ok(did.has(x), x);
  const again = replay(first, inputs, w.tick);
  assert.equal(worldHash(again.w), worldHash(w)); assert.deepEqual(again.events, events);
});

test('화면 앞의 사람과는 말다툼이 남지 않고 친밀도만 변한다', () => {
  const w = createWorld('g', EPOCH); advance(w, 13 * 3600); applyInput(w, g({ do: 'come', name: '민준' }), none);
  assert.equal(applyInput(w, { kind: 'feel', a: 'you', b: 'aoi', place: 'cafe', mood: 'quarrel', reason: '', cause: 1 }, none), false);
  assert.ok(applyInput(w, { kind: 'feel', a: 'you', b: 'aoi', place: 'cafe', mood: 'warm', reason: '', cause: 1 }, none));
  assert.ok(!Object.keys(w.rifts).some((k) => k.includes('you')));
});
