import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canBreed, G, GENES, inherit, kinship, SPECIES, type Marks } from '../src/sim/genes.ts';
import { count, snapshot } from '../src/sim/eco.ts';
import { H, wildCost as cost, wildTerrain as terrain, WILD_W as W } from '../src/sim/map.ts';
import { DAY } from '../src/sim/time.ts';
import { advance, advanceNature, clone, createWorld, now, worldHash, type World, type WorldEvent } from '../src/sim/world.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000;
const w = createWorld('nature', EPOCH), events: WorldEvent[] = [];
for (let d = 0; d < 400; d++) {
  advanceNature(w, 24, (e) => events.push(e));
  const { eco } = w;
  assert.equal(new Set(eco.flowers.map((f) => f.c)).size, eco.flowers.length, '한 칸에 꽃 하나');
  assert.ok(eco.grass.every((g) => Number.isInteger(g) && g >= 0 && g <= 1000));
  for (const a of eco.animals) {
    const k = a.y * W + a.x;
    assert.ok(a.x >= 0 && a.x < W && a.y >= 0 && a.y < H && cost[k]! > 0 && terrain[k] !== 'road', `${a.id} 갈 수 없는 칸`);
    assert.ok(a.e > 0 && a.g.length === GENES.length && a.g.every((v) => v >= 0 && v <= 1));
  }
}

test('태어나고 온 수에서 죽은 수를 빼면 지금 수와 같다', () => {
  for (const sp of SPECIES) {
    const p = sp === 'butterfly' ? 'b' : sp[0]!, of = (t: string) => events.filter((e) => e.type === t && new RegExp(`^${p}\\d+$`).test(e.actor)).length;
    const came = events.filter((e) => e.type === 'arrived' && e.actor === sp).reduce((n, e) => n + Number(e.data!.n), 0);
    assert.equal(came + of('born') - of('died'), w.eco.animals.filter((a) => a.sp === sp && a.seq).length, sp);
  }
});

test('모든 동물은 살아 있던 부모에게서 태어나고, 유전자는 부모 것이거나 돌연변이다', () => {
  const life = new Map<string, { born: number; died: number; g: string[] | null }>();
  for (const e of events) if (e.type === 'born') life.set(e.actor, { born: e.at, died: Infinity, g: String(e.data!.g).split(' ') });
  for (const e of events) if (e.type === 'died') { const x = life.get(e.actor); if (x) x.died = e.at; }
  let same = 0, all = 0;
  for (const e of events) {
    if (e.cause !== null) assert.ok(e.cause < e.seq);
    if (e.type !== 'born' || e.actor[0] !== 'r') continue;
    const mom = life.get(e.other!); if (!mom) continue;
    assert.ok(mom.born < e.at && mom.died >= e.at, `${e.actor}의 어미`);
    const dad = life.get(String(e.data!.dad)); if (!dad) continue;
    String(e.data!.g).split(' ').forEach((v, i) => { all++; if (v === mom.g![i] || v === dad.g![i]) same++; });
  }
  assert.ok(all > 5000 && same / all > 0.86 && same / all < 0.95, `물려받은 비율 ${same / all}`);
});

test('유전은 어느 쪽도 편들지 않는다', () => {
  let s = 1; const roll = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const a = Array(GENES.length).fill(0.5), sums = Array(GENES.length).fill(0);
  for (let i = 0; i < 20000; i++) inherit(a, a, roll).forEach((v, k) => { sums[k] += v; });
  for (const x of sums) assert.ok(Math.abs(x / 20000 - 0.5) < 0.005, String(x / 20000));
});

test('마지막 한 마리가 죽을 때만 멸종이라 적고, 돌아온 무리는 새 핏줄이다', () => {
  const lost = events.filter((e) => e.type === 'extinct');
  for (const e of lost) assert.equal(events.find((x) => x.seq === e.cause)!.type, 'died');
  for (const sp of SPECIES) {
    const line = events.filter((e) => e.actor === sp && (e.type === 'arrived' || e.type === 'extinct')).map((e) => e.type);
    line.forEach((t, i) => assert.equal(t, i % 2 ? 'extinct' : 'arrived'));
  }
});

test('갈색 털은 여우가 있을 때 더 퍼진다', () => {
  const color = (seed: string, foxes: boolean) => {
    const x = createWorld(seed, EPOCH); let sum = 0, n = 0;
    for (let d = 0; d < 500; d++) {
      if (!foxes) x.eco.since = now(x); // 여우가 올 때가 되지 않는다
      advanceNature(x, 24, () => {});
      const r = x.eco.animals.filter((a) => a.sp === 'rabbit');
      if (d > 300 && r.length > 20) { n++; sum += r.reduce((k, a) => k + a.g[G.color]!, 0) / r.length; }
    }
    if (!foxes) assert.equal(x.eco.next.fox, 1);
    return n ? sum / n : 0;
  };
  const seeds = ['ctl0', 'ctl1', 'ctl2', 'ctl3', 'ctl4', 'ctl5'], mean = (f: boolean) => seeds.reduce((n, s) => n + color(s, f), 0) / seeds.length;
  const [withFox, without] = [mean(true), mean(false)];
  assert.ok(withFox > without + 0.1, `여우 있음 ${withFox.toFixed(2)}, 없음 ${without.toFixed(2)}`);
});

test('새 종은 원래 무리와 정말로 새끼를 낳을 수 없을 때만 적는다', () => {
  const same: Marks = [0xf0f0f0f0, 0x12345678];
  assert.equal(kinship(same, same), 1);
  assert.equal(kinship([0, 0], [0xffffffff, 0xffffffff]), -1);
  assert.equal(canBreed([0, 0], [0b111111111, 0]), true); // 64자리 가운데 9자리 다름
  assert.equal(canBreed([0, 0], [0b1111111111, 0]), false);
  let found = 0;
  for (const seed of ['kin0', 'kin1']) {
    const x = createWorld(seed, EPOCH);
    for (let d = 0; d < 360; d++) advanceNature(x, 24, (e) => {
      if (e.type !== 'species') return;
      found++;
      const parent = x.eco.animals.filter((a) => a.sp === e.data!.species);
      // 이 순간 두 무리는 아직 나뉘어 표시되기 전이라, 서로 이어지지 않은 짝이 실제로 있는지 본다
      const cut = parent.filter((a) => parent.filter((b) => canBreed(a.m, b.m)).length <= Number(e.data!.n));
      assert.ok(Number(e.data!.n) >= 8 && cut.length >= 8 && cut.length < parent.length, `${e.activity} ${cut.length}/${parent.length}`);
    });
    for (const a of x.eco.animals) assert.ok(a.k === a.sp || x.eco.kinds[a.k]!.sp === a.sp);
  }
  assert.ok(found >= 1, '두 마을에서 1년 사이 한 번은 갈라진다');
});

test('사람과 함께 살아도 저장했다 이어 가면 같고, 본 동물은 정말 거기 있었다', () => {
  const x = createWorld('meet', EPOCH), seen: WorldEvent[] = [];
  advance(x, 3 * DAY + 1234, (e) => seen.push(e));
  const y = JSON.parse(JSON.stringify(x)) as World;
  advance(x, 20 * DAY, (e) => {
    seen.push(e);
    if (e.type === 'sighting') assert.ok(x.eco.animals.some((a) => a.id === e.data!.animal));
  });
  for (let i = 0; i < 20 * 24; i++) advance(y, 3600);
  assert.equal(worldHash(y), worldHash(x));
  assert.ok(seen.some((e) => e.type === 'sighting') && seen.filter((e) => e.type === 'census').length >= 22);
  assert.ok(count(x.eco, 'rabbit') > 0 && snapshot(clone(x).eco).grass.length === 484);
});
