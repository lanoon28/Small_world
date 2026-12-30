import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dashboard, notices } from '../src/dashboard.ts';
import { DAY } from '../src/sim/time.ts';
import { advance, createWorld, now, worldHash, type WorldEvent } from '../src/sim/world.ts';
import { Store } from '../src/store.ts';

const EPOCH = 1798124400;

test('살필 일은 급한 것부터 나오고, 아직 아무도 모르는 병은 알리지 않는다', () => {
  const w = createWorld('board', EPOCH), t = now(w);
  assert.deepEqual(notices(w, 0), [], '첫날에는 살필 일이 없다');
  w.woe.plague = { name: '붉은 열병', seq: 1, since: t, spread: 1, harsh: 1, known: false, carry: { ren: { at: t, down: true } }, hit: ['ren'], dead: 0 } as typeof w.woe.plague;
  assert.equal(notices(w, 0).length, 0, '숨은 병은 화면에도 숨긴다');
  w.woe.plague!.known = true; w.market.short.bakery = 5; w.market.short.cafe = 30;
  w.laws.motion = { title: '소문 금지', why: '', effect: { kind: 'word' }, repeal: null, by: 'ren', at: t, seq: 2, asked: false, votes: {} } as unknown as typeof w.laws.motion;
  const list = notices(w, 0);
  assert.deepEqual(list.map((n) => n.level), ['grave', 'grave', 'warn', 'note']);
  assert.match(list[0]!.text, /붉은 열병이 도는 중/); assert.match(list[0]!.more, /1명이 앓음/);
  assert.match(list[1]!.text, /카페 급여가 30일째/); assert.match(list[2]!.more, /^30일 더/);
});

test('창고에 며칠치가 남았는지는 요즘 팔린 양으로 셈한다', () => {
  const w = createWorld('board', EPOCH); w.market.stock.farm = 90; w.market.stock.garden = 0;
  assert.equal(notices(w, 20).length, 0); assert.match(notices(w, 40)[0]!.text, /2일치/);
  w.market.stock.farm = 0; assert.match(notices(w, 40)[0]!.text, /채소가 없음/);
});

test('대시보드는 기록과 지금 상태를 모으기만 하고 마을을 바꾸지 않는다', () => {
  const s = new Store(':memory:'), w = createWorld('board', EPOCH), ev: WorldEvent[] = [];
  s.create('main', w); advance(w, 4 * DAY, (e) => ev.push(e));
  const talk = ev.find((e) => e.type === 'talk')!;
  s.save('main', w, ev, [], { seq: talk.seq, kind: 'talk', who: talk.actor, other: talk.other, at: talk.at, model: 'm', body: { mood: 'warm', lines: [{ who: talk.actor, text: '안녕' }] } } as Parameters<Store['save']>[4]);
  assert.deepEqual(s.moods('main', EPOCH, now(w)), { warm: 1 }); assert.deepEqual(s.moods('main', now(w), now(w) + DAY), {});
  const was = worldHash(w), days = s.ledgers('main', 400).map((e) => ({ at: e.at, ...e.data })), d = dashboard(w, days, s.censuses('main', 400), [], { now: {}, before: {} });
  assert.equal(worldHash(w), was); assert.ok(d.days.length >= 3 && d.nature.length >= 3);
  assert.ok(d.nature.every((n) => [n.flower, n.rabbit, n.fox, n.butterfly].every(Number.isFinite))); assert.deepEqual(d.lands, []);
  s.close();
});
