// 바깥 지역 화면: 어떤 땅이 발견되어도 자리가 잡히고, 기록에 있는 것이 빠짐없이 그려지는지 본다
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILD } from '../src/sim/land.ts';
import { survey, type Ground, type Kind } from '../src/sim/terra.ts';

type Cell = [number, number];
type Slot = { kind: string; n: number; x: number; y: number; w: number; h: number; door: Cell; half?: number };
type Place = { land: string[]; height: number[]; heart: Cell | null; slots: Slot[]; spots: Record<string, Cell[]>; on: (x: number, y: number) => string; walk: (x: number, y: number) => boolean; path: (a: Cell, b: Cell) => Cell[] };
type Seen = { at: Cell; inside: Slot | null; act: string } | null;
const file = '../web/far.js', { lay, woods, settle, whereabouts, dwell, isRegion, S } = await import(file) as {
  lay: (tiles: string) => Place; woods: (p: Place, trees: number, wood0: number) => { trees: Cell[]; stumps: Cell[] }; settle: (p: Place, r: object) => Slot[];
  whereabouts: (p: { id: string; age: number }, t: number, o: object) => Seen; dwell: (people: { id: string; hearth?: string }[], sites: Slot[]) => Map<string, Slot>; isRegion: (id: string) => boolean; S: number;
};
const LETTER: Record<Ground, string> = { deep: 'd', sea: 's', sand: 'a', grass: 'g', forest: 'f', hill: 'h', peak: 'p', river: 'r' };
const lands: { name: string; kind: Kind; livable: boolean; wood: number; place: Place; tiles: string }[] = [];
for (const seed of ['a', 'b', 'c']) for (let x = -4; x <= 4; x++) for (let y = -4; y <= 4; y++) if (x || y) { const s = survey(seed, x, y), tiles = s.tiles.map((g) => LETTER[g]).join(''); lands.push({ name: `${seed} ${x},${y} ${s.kind}`, kind: s.kind, livable: s.livable, wood: Math.round(s.wood * 100), place: lay(tiles), tiles }); }
// 규칙이 허락하는 가장 큰 마을: 밭 여섯, 집 여덟, 나머지는 하나씩
const FULL = ['well', 'store', 'link', 'shrine', ...Array<string>(6).fill('field'), ...Array<string>(8).fill('house')];
const people = [{ id: 'hina', age: 24 }, { id: 'n3', age: 40 }, { id: 'n9', age: 9 }, { id: 'n12', age: 2 }];
const region = (more: object) => ({ first: { by: 'hina', at: 0 }, built: [], names: [], people, need: 0, work: 0, making: 'food', ...more });

test('여섯 갈래의 땅이 모두 열린다', () => {
  assert.deepEqual([...new Set(lands.map((l) => l.kind))].sort(), ['isle', 'mountain', 'plain', 'river', 'sea', 'wood']);
  for (const { name, place } of lands) { assert.equal(place.land.length, S * S, name); assert.ok(place.land.every((k) => 'dsagfhpr'.includes(k)), name); }
  assert.ok(isRegion('r1,-1') && isRegion('r-3,0') && !isRegion('records') && !isRegion('r12') && !isRegion('beach'));
});
test('살 수 있는 곳이면 가장 큰 마을도 겹치지 않고 다 들어선다', () => {
  const short: string[] = [];
  for (const { name, place, livable } of lands.filter((l) => l.livable)) {
    assert.ok(livable && place.heart, name);
    const plan = settle(place, region({ built: FULL, names: FULL })), used = new Set<string>();
    if (plan.length < FULL.length + 2) short.push(`${name} ${plan.length}/${FULL.length + 2}`);
    for (const b of plan) {
      for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) { const k = `${b.x + i},${b.y + j}`; assert.ok(!used.has(k), `${name} 겹침`); used.add(k); assert.ok('gfa'.includes(place.on(b.x + i, b.y + j)), `${name} 땅이 아닌 곳`); }
      const way = place.path(place.heart!, b.door); assert.ok(way.length > 1, `${name} ${b.kind}까지 가는 길이 없음`);
    }
  }
  assert.ok(short.length <= 1, `다 들어서지 못한 곳: ${short.join(', ')}`); // 손바닥만 한 산골 하나는 가장 큰 마을을 담지 못한다
});
test('새로 짓거나 무너져도 남은 것은 제자리에 있다', () => {
  const { place } = lands.find((l) => l.livable)!, spot = (built: string[]) => settle(place, region({ built, names: built })).map((b) => `${b.kind}${b.n} ${b.x},${b.y}`);
  const few = spot(['well', 'house']), many = spot(['well', 'house', 'store', 'field', 'house']); for (const s of few) assert.ok(many.includes(s), s);
  const half = settle(place, region({ making: 'house', need: 12, work: 6, built: ['house'], names: ['집'] })).find((b) => b.half !== undefined)!; assert.equal(half.half, 0.5);
  assert.ok(many.includes(`house1 ${half.x},${half.y}`), '짓던 자리에 그대로 선다');
  assert.equal(settle(place, region({ first: null, people: [] })).length, 0, '산 적이 없으면 아무것도 없다');
  for (const b of Object.keys(BUILD)) assert.equal(settle(place, region({ built: [b], names: [b] })).length, 3, b);
  assert.equal(settle(place, region({ built: ['tower'], names: ['망루'] })).length, 3, '나중에 새 건물이 생겨도 그려진다');
});
test('나무는 남은 만큼만 서 있고 가까운 것부터 그루터기가 된다', () => {
  const l = lands.find((x) => x.livable && x.wood > 30)!, [hx, hy] = l.place.heart!, d = ([x, y]: Cell) => Math.hypot(x - hx, y - hy);
  const whole = woods(l.place, l.wood, l.wood), half = woods(l.place, l.wood / 2, l.wood), none = woods(l.place, 0, l.wood), more = woods(l.place, l.wood + 20, l.wood);
  assert.equal(whole.stumps.length, 0); assert.ok(Math.abs(half.trees.length - whole.trees.length / 2) <= 1); assert.equal(none.trees.length, 0); assert.ok(more.trees.length > whole.trees.length);
  assert.ok(Math.max(...half.stumps.map(d)) <= Math.min(...half.trees.map(d)) + 4);
});
test('사람은 언제나 걸을 수 있는 곳에 있고 이틀 내내 끊기지 않고 걷는다', () => {
  for (const { name, place } of lands.filter((l) => l.livable).filter((_, i) => i % 4 === 0)) {
    const sites = settle(place, region({ built: ['well', 'field', 'house'], names: ['우물', '밭', '집'] })), homes = dwell(people, sites), at = new Map<string, Cell>();
    for (const plan of ['food', 'wood', 'plant', 'store']) for (let t = 1803013200; t < 1803013200 + 2 * 86400; t += 1800) people.forEach((p, i) => {
      const s = whereabouts(p, t, { place, sites, homes, plan, storm: false, i })!, was = at.get(p.id), h = ((t + 32400) % 86400) / 3600;
      assert.ok(place.walk(...s.at) , `${name} ${s.act} ${s.at}`); if (h < 6 || h >= 22.5) assert.equal(s.act, 'sleep');
      if (was && `${was}` !== `${s.at}`) { const way = place.path(was, s.at); assert.ok(way.length > 1, `${name} 길이 없음`); for (let k = 1; k < way.length; k++) assert.equal(Math.abs(way[k]![0] - way[k - 1]![0]) + Math.abs(way[k]![1] - way[k - 1]![1]), 1); }
      at.set(p.id, s.at);
    });
    assert.equal(whereabouts(people[0]!, 1803013200, { place, sites, homes, plan: 'food', storm: true, i: 0 })!.act, 'home', '폭풍이면 집에 있다');
  }
});
test('식구는 한집에 살고, 자리가 모자라면 혼자인 사람끼리 함께 산다', () => {
  const { place } = lands.find((l) => l.livable)!, sites = settle(place, region({ built: ['house', 'house'], names: ['집', '집'] })), spot = (s?: Slot) => `${s?.kind}${s?.n}`;
  const homes = dwell([{ id: 'a' }, { id: 'b', hearth: 'b' }, { id: 'c', hearth: 'b' }, { id: 'kid', hearth: 'b' }, { id: 'd' }, { id: 'e' }, { id: 'f' }, { id: 'g' }], sites);
  assert.equal(spot(homes.get('b')), 'house0'); assert.equal(homes.get('b'), homes.get('c')); assert.equal(homes.get('b'), homes.get('kid'));
  const n = new Map<string, number>(); for (const id of ['a', 'd', 'e', 'f', 'g']) { const s = spot(homes.get(id)); assert.notEqual(s, 'house0'); n.set(s, (n.get(s) ?? 0) + 1); }
  assert.ok(Math.max(...n.values()) <= 2); assert.equal(dwell([{ id: 'a' }], []).size, 0);
});
