import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { describe as tell } from '../src/describe.ts';
import { dayRange, publishAt } from '../src/newspaper.ts';
import { DAY, planDay } from '../src/sim/time.ts';
import { advance, createWorld, now, RULES_VERSION, upgrade, worldHash, type World, type WorldEvent } from '../src/sim/world.ts';
import { Store } from '../src/store.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000;
function live(s: Store, id: string, w: World, days: number, step = DAY): void {
  for (let left = days * DAY; left > 0; left -= step) {
    const ev: WorldEvent[] = [];
    advance(w, Math.min(step, left), (e) => ev.push(e));
    s.save(id, w, ev); s.publish(id, w);
  }
}
const papersOf = (s: Store, id: string, w: World) => {
  const list = [];
  for (let d = planDay(w.epoch) - 1; publishAt(d) <= now(w); d++) { const p = s.paper(id, d); if (p) list.push(p); }
  return list;
};

test('매일 한 부씩 나오고, 모든 기사는 그날까지의 실제 사건을 근거로 댄다', () => {
  const s = new Store(':memory:'), w = createWorld('a', EPOCH);
  s.create('main', w); live(s, 'main', w, 60);
  const papers = papersOf(s, 'main', w);
  assert.ok(papers.length >= 59);
  papers.forEach((p, i) => {
    assert.equal(p.issue, i + 1);
    assert.ok(p.articles.length > 0);
    const [from, to] = dayRange(p.day);
    for (const a of p.articles) {
      assert.ok(a.events.length > 0, a.title);
      const found = s.eventsBySeq('main', a.events);
      assert.equal(found.length, a.events.length);
      assert.ok(found.some((e) => e.at >= from && e.at < to), a.title);
      assert.ok(found.every((e) => e.at < to), a.title);
    }
    const day = s.eventsBetween('main', from, to);
    assert.equal(p.stats.earned, day.reduce((n, e) => n + Number(e.data?.pay ?? 0), 0));
  });
  assert.doesNotMatch(JSON.stringify(papers[0]), /전날/, '비교할 자료가 없으면 비교하지 않는다');
  assert.match(JSON.stringify(papers.slice(2)), /전날보다/);
  for (const e of s.events('main', 1e6)) assert.doesNotMatch(tell(e), /undefined|NaN|null/);
  s.close();
});

test('나눠서 발행해도, 되돌렸다가 다시 살아도 같은 신문이 나온다', () => {
  const a = new Store(':memory:'), b = new Store(':memory:');
  const wa = createWorld('a', EPOCH), wb = createWorld('a', EPOCH);
  a.create('main', wa); b.create('main', wb);
  live(a, 'main', wa, 12); live(b, 'main', wb, 7, 5000);
  const back = b.load('main')!;
  live(b, 'main', wb, 2); 
  b.rewindTo('main', back);
  live(b, 'main', back, 5, 40000);
  assert.equal(worldHash(back), worldHash(wa));
  assert.deepEqual(papersOf(b, 'main', back), papersOf(a, 'main', wa));
  a.close(); b.close();
});

test('1단계 마을은 시계와 위치를 지킨 채 옮겨지고, 이사 소식이 첫 신문에 실린다', () => {
  const v1 = JSON.parse(readFileSync(new URL('./fixtures/world-v1.json', import.meta.url), 'utf8'));
  const s = new Store(':memory:'), events: WorldEvent[] = [];
  s.create('main', v1);
  const w = upgrade(structuredClone(v1), (e) => events.push(e));
  assert.equal(w.rules, RULES_VERSION);
  assert.deepEqual([w.epoch, w.tick, w.seed], [v1.epoch, v1.tick, v1.seed]);
  assert.equal(w.people.length, 12);
  assert.equal(events.filter((e) => e.type === 'moved').length, 9);
  for (const old of v1.people) { const p = w.people.find((q) => q.id === old.id)!; assert.deepEqual([p.x, p.y, p.place], [old.x, old.y, old.place]); }
  s.save('main', w, events);
  live(s, 'main', w, 3);
  const first = papersOf(s, 'main', w)[0]!;
  assert.equal(first.issue, 1);
  assert.match(first.articles[0]!.title, /새 이웃 아홉 명/);
  s.close();
});
