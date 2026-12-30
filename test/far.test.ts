// 바깥 지역 화면: 어떤 땅이 발견되어도 자리가 잡히고, 기록에 있는 것이 빠짐없이 그려지는지 본다
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILD } from '../src/sim/land.ts';
import { plot, railway, RING, sheet, type Sheet } from '../src/ground.ts';
import { H, terrain, W } from '../src/sim/map.ts';
import { survey, type Kind } from '../src/sim/terra.ts';

type Cell = [number, number];
type Slot = { kind: string; n: number; x: number; y: number; w: number; h: number; door: Cell; half?: number };
type Place = { land: string[]; W: number; H: number; heart: Cell | null; slots: Slot[]; spots: Record<string, Cell[]>; on: (x: number, y: number) => string; walk: (x: number, y: number) => boolean; taken: (x: number, y: number) => boolean; path: (a: Cell, b: Cell) => Cell[] };
type Seen = { at: Cell; inside: Slot | null; act: string } | null;
const file = '../web/far.js', { lay, woods, settle, whereabouts, dwell, isRegion } = await import(file) as {
  lay: (land: string[], w: number, h: number) => Place; woods: (p: Place, trees: number, wood0: number) => { trees: Cell[]; stumps: Cell[] }; settle: (p: Place, r: object) => Slot[];
  whereabouts: (p: { id: string; age: number }, t: number, o: object) => Seen; dwell: (people: { id: string; hearth?: string }[], sites: Slot[]) => Map<string, Slot>; isRegion: (id: string) => boolean;
};
type Earth = { X: number; Y: number; W: number; H: number; on: (x: number, y: number) => string; out: (x: number, y: number) => number; depth: (x: number, y: number) => number; height: (x: number, y: number) => number };
type Line = { x0: number; x1: number; has: (x: number) => boolean; at: (x: number) => number; up: (x: number) => number };
const files = ['../web/earth.js', '../web/rail.js'], { join, whose } = await import(files[0]!) as { join: (s: object[]) => Earth; whose: (s: object[], x: number, y: number) => { id: string } | null };
const { track, route, timetable, hauled } = await import(files[1]!) as { track: (p: [number, number][], e: Earth) => Line; route: (e: Earth, from: Cell, goal: (x: number, y: number) => boolean, blocked: (x: number, y: number) => boolean) => Cell[]; timetable: (t: number, storm?: boolean) => { x: number; way: number } | null; hauled: (at: number, t: number) => number };
const body = (s: Sheet): string[] => Array.from({ length: s.w * s.h }, (_, k) => s.tiles[(Math.floor(k / s.w) + RING) * (s.w + 2 * RING) + (k % s.w) + RING]!);
const lands: { seed: string; x: number; y: number; name: string; kind: Kind; livable: boolean; wood: number; place: Place }[] = [];
for (const seed of ['a', 'b', 'c']) for (let x = -4; x <= 4; x++) for (let y = -4; y <= 4; y++) if (x || y) { const s = survey(seed, x, y), g = sheet(seed, x, y); lands.push({ seed, x, y, name: `${seed} ${x},${y} ${s.kind}`, kind: s.kind, livable: s.livable, wood: Math.round(s.wood * 100), place: lay(body(g), g.w, g.h) }); }
const around = (seed: string, r = 1) => { const out: (Sheet & { id: string })[] = []; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) out.push({ ...sheet(seed, x, y), id: x || y ? `r${x},${y}` : 'home' }); return out; };
// 스무 명이 사는 마을: 밭 여섯, 집 여덟, 나머지는 하나씩. 더 커지면 땅이 허락하는 만큼만 그린다
const FULL = ['well', 'store', 'link', 'shrine', ...Array<string>(6).fill('field'), ...Array<string>(8).fill('house')];
const people = [{ id: 'hina', age: 24 }, { id: 'n3', age: 40 }, { id: 'n9', age: 9 }, { id: 'n12', age: 2 }];
const region = (more: object) => ({ first: { by: 'hina', at: 0 }, built: [], names: [], people, need: 0, work: 0, making: 'food', ...more });

test('여섯 갈래의 땅이 모두 열린다', () => {
  assert.deepEqual([...new Set(lands.map((l) => l.kind))].sort(), ['isle', 'mountain', 'plain', 'river', 'sea', 'wood']);
  for (const { name, place } of lands) { assert.equal(place.land.length, place.W * place.H, name); assert.ok(place.land.every((k) => 'dsagfhprk'.includes(k)), name); }
  assert.ok(isRegion('r1,-1') && isRegion('r-3,0') && !isRegion('records') && !isRegion('r12') && !isRegion('beach'));
});
test('살 수 있는 곳이면 스무 명이 사는 마을도 겹치지 않고 다 들어선다', () => {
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
test('이웃한 지역의 땅은 경계에서 빈틈도 어긋남도 없이 이어진다', () => {
  for (const seed of ['a', 'b']) {
    const all = around(seed, 2), seen = new Map<string, string>();
    for (const s of all) for (let j = 0; j < s.h + 2 * RING; j++) for (let i = 0; i < s.w + 2 * RING; i++) { const k = `${s.x0 - RING + i},${s.y0 - RING + j}`, t = s.tiles[j * (s.w + 2 * RING) + i]!; if (seen.has(k)) assert.equal(seen.get(k), t, k); seen.set(k, t); }
    for (let x = -2; x < 2; x++) { const a = plot(x, 0), b = plot(x + 1, 0); assert.equal(a.x0 + a.w, b.x0); const c = plot(0, x), d = plot(0, x + 1); assert.equal(c.y0 + c.h, d.y0); }
    const e = join(all); let steep = 0;
    for (let y = e.Y + RING; y < e.Y + e.H - RING; y++) for (let x = e.X + RING; x < e.X + e.W - RING; x++) { assert.equal(e.out(x, y), 0); assert.ok(whose(all, x, y)); steep = Math.max(steep, Math.abs(e.height(x, y) - e.height(x, y + 1))); if (!'hp'.includes(e.on(x, y))) assert.equal(e.height(x, y), 0); }
    assert.ok(steep < 16, `산비탈이 뒤의 땅을 가림 ${steep}`);
  }
});
test('청사포는 그대로이고 바깥과 만나는 가장자리의 뭍과 바다가 이어진다', () => {
  for (const seed of ['a', 'b', 'c']) {
    const s = sheet(seed, 0, 0), at = (x: number, y: number) => s.tiles[(y + RING) * (W + 2 * RING) + x + RING]!, wet = (k: string) => 'dsr'.includes(k); let same = 0, n = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (terrain[y * W + x] === 'sea') assert.equal(at(x, y), 's'); else if (terrain[y * W + x] === 'grass') assert.equal(at(x, y), 'g');
    for (let x = 0; x < W; x++) for (const [a, b] of [[-1, 0], [H, H - 1]] as const) { n++; if (wet(at(x, a)) === wet(at(x, b))) same++; }
    for (let y = 0; y < H; y++) for (const [a, b] of [[-1, 0], [W, W - 1]] as const) { n++; if (wet(at(a, y)) === wet(at(b, y))) same++; }
    assert.ok(same / n > .95, `${seed} ${same}/${n}`);
  }
});
test('철길은 마을에서 동서로 끊기지 않고 이어지고, 열차는 정각에 역에 선다', () => {
  for (const seed of ['a', 'b', 'c']) {
    const y = railway(seed), xs = [...y.keys()].sort((a, b) => a - b); assert.equal(xs.length, xs.at(-1)! - xs[0]! + 1);
    for (let x = 0; x < W; x++) assert.equal(y.get(x), 5); for (const x of xs.slice(1)) assert.ok(Math.abs(y.get(x)! - y.get(x - 1)!) <= 1.01, `${seed} ${x}`);
    const all = around(seed, 2), e = join(all), line = track(all.flatMap((s) => s.rail), e);
    for (let x = e.X + RING; x < e.X + e.W - RING; x++) { assert.ok(line.has(x)); assert.ok('kdsr'.includes(e.on(x, Math.round(line.at(x)))), `${seed} ${x} ${e.on(x, Math.round(line.at(x)))}`); }
  }
  const nine = 1803013200 - ((1803013200 + 32400) % 86400) + 9 * 3600; assert.equal(timetable(nine)!.x, 20.5); assert.equal(timetable(nine, true), null); assert.equal(timetable(nine - 6 * 3600), null);
  assert.equal(hauled(nine - 7200, nine + 600), 10, '새벽에 보낸 짐은 그날 아침에'); assert.equal(hauled(nine + 7200, nine + 86400), 0, '낮에 보낸 짐은 이튿날 아침에 나선다');
  let was = timetable(nine - 1700)!; for (let t = nine - 1690; t < nine + 1700; t += 10) { const now = timetable(t)!; assert.ok((now.x - was.x) * now.way >= 0 && Math.abs(now.x - was.x) < 8); was = now; }
});
test('길은 집을 지나지 않고 정착지에서 마을까지 한 칸씩 이어진다', () => {
  const all = around('a', 2), e = join(all), goal = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && ['road', 'path', 'plaza', 'pier'].includes(terrain[y * W + x]!);
  for (const { x, y, place, name } of lands.filter((l) => l.seed === 'a' && l.livable && Math.abs(l.x) <= 2 && Math.abs(l.y) <= 2)) {
    const p = plot(x, y), way = route(e, [place.heart![0] + p.x0, place.heart![1] + p.y0], goal, (a, b) => place.taken(a - p.x0, b - p.y0)); assert.ok(way.length > 5, name); assert.ok(goal(...way.at(-1)!), name);
    for (let k = 1; k < way.length; k++) { assert.equal(Math.abs(way[k]![0] - way[k - 1]![0]) + Math.abs(way[k]![1] - way[k - 1]![1]), 1); assert.ok(!place.taken(way[k]![0] - p.x0, way[k]![1] - p.y0), name); }
  }
});
