// 생태계: 풀과 꽃, 나비, 토끼, 여우. 한 시간에 한 번 진행한다.
// 마을 시간은 현실과 같으므로 동물의 한살이만 실제보다 짧게 잡았다. 누가 살아남을지는 정해 두지 않는다.
import { canBreed, colorName, founder, G, inherit, mingleMarks, mutate, round, SPECIES, speciesName, type Marks, type Species } from './genes.ts';
import { H, places, wildCost as cost, wildTerrain as terrain, WILD_W as W, type Terrain } from './map.ts';
import { random } from './rng.ts';
import { DAY, HOUR, secondOfDay } from './time.ts';
import { log, type Context, type World } from './types.ts';
import { isBad, isDark } from './weather.ts';

export type Animal = {
  id: string; sp: Species; x: number; y: number; sex: 0 | 1;
  born: number; gen: number; e: number; g: number[];
  /** 유전체와, 지금 속한 종(갈라지기 전에는 sp와 같다) */
  m: Marks; k: string;
  /** 태어난(또는 찾아온) 사건 번호 */
  seq: number; mom: string | null; dad: string | null; kids: number;
  /** 새끼를 밴 경우 태어날 시각과 아비 */
  due: number; rest: number; sire: { id: string; g: number[]; m: Marks } | null;
};
/** 갈라져 나온 종. from은 갈라지기 전의 종 */
export type Kind = { sp: Species; name: string; from: string; at: number; seq: number };
/** 한 칸에 한 포기. h 색, w 좋아하는 기온, s 꿀을 만드는 정도, p 받은 꽃가루 */
export type Flower = { c: number; e: number; n: number; g: number[]; p: number[] | null; born: number };
export type Eco = {
  since: number;
  /** 칸마다 풀의 양 0~1000 */
  grass: number[];
  flowers: Flower[]; animals: Animal[];
  /** 흙의 물기 0~1, 쌓인 눈 0~1, 요즘 기온 */
  wet: number; snow: number; warm: number; dry: boolean;
  next: Record<Species, number>;
  /** 이 종이 마지막으로 사라진 시각. 0이면 아직 온 적 없음 */
  gone: Partial<Record<Species, number>>;
  /** 갈라져 나온 종과, 갈라지는 중인지 지켜보는 날수 */
  kinds: Record<string, Kind>; apart: Record<string, number>;
  /** 지금까지 태어난 적 있는 색 */
  colors: string[];
  /** 주민이 마지막으로 동물을 본 날, 밭이 뜯긴 날 */
  saw: Record<string, number>; raid: number;
  /** 밭에 울타리를 둘렀는지 */
  fence?: boolean;
};

const CAP: Partial<Record<Terrain, number>> = { grass: 1000, field: 800, flower: 600, forest: 650, sand: 60 };
const capacity = terrain.map((t, c) => (cost[c] ? CAP[t] ?? 0 : 0));
const LAND = capacity.flatMap((k, c) => (k >= 600 ? [c] : []));
const wild = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && capacity[y * W + x]! > 0;
const TONE: Partial<Record<Terrain, number>> = { forest: 0.75, field: 0.6, grass: 0.5, flower: 0.45, sand: 0.2 };
const PREFIX: Record<Species, string> = { butterfly: 'b', rabbit: 'r', fox: 'f' };
const ADULT: Record<Species, number> = { butterfly: 2, rabbit: 4, fox: 11 };
const LIFE: Record<Species, [number, number]> = { butterfly: [7, 9], rabbit: [18, 26], fox: [45, 60] };

export type Region = 'west' | 'north' | 'south' | 'village';
export const regionName: Record<Region, string> = { west: '서쪽 숲', north: '북쪽 산자락', south: '남쪽 들', village: '마을 안' };
export const regionOf = (x: number, y: number): Region => (y <= 11 && x >= 13 ? 'north' : x <= 12 && y <= 22 ? 'west' : y >= 25 ? 'south' : 'village');

export const age = (a: Animal, t: number): number => (t - a.born) / DAY;
const maturity = (a: Animal): number => ADULT[a.sp] * (a.sp === 'butterfly' ? 1 : 1.2 - 0.4 * a.g[G.burn]!);
export const adult = (a: Animal, t: number): boolean => age(a, t) >= maturity(a);
const span = (a: Animal): number => LIFE[a.sp][0] + LIFE[a.sp][1] * a.g[G.life]!;
const full = (a: Animal): number => 0.7 + 0.6 * a.g[G.size]!;
const far = (ax: number, ay: number, bx: number, by: number): number => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
export const bloom = (f: Flower, warm: number): number => Math.max(0, 1 - Math.abs(warm - f.g[1]! * 32) / 10);
/** 나비가 날 수 있는 가장 낮은 기온 */
const flies = (a: Animal): number => 16 - 12 * a.g[G.hardy]!;
export const count = (eco: Eco, sp: Species): number => eco.animals.reduce((n, a) => n + (a.sp === sp ? 1 : 0), 0);

const dice = (w: World) => () => random(w.rng, w.seed, 'eco');

export function createEco(w: World, t: number): Eco {
  const roll = dice(w), warm = w.weather.temp;
  const eco: Eco = {
    since: t, grass: capacity.map((k) => Math.round(k * (0.55 + roll() * 0.3))), flowers: [], animals: [],
    wet: 0.5, snow: 0, warm, dry: false, next: { butterfly: 1, rabbit: 1, fox: 1 }, gone: {}, kinds: {}, apart: {}, colors: [], saw: {}, raid: 0,
  };
  const taken = new Set<number>();
  for (let i = 0; i < 220; i++) {
    const c = LAND[Math.floor(roll() * LAND.length)]!;
    if (taken.has(c)) continue;
    taken.add(c);
    // 지금 피는 꽃과 다른 철에 피는 꽃이 섞여 있다
    const want = roll() < 0.5 ? warm / 32 + (roll() - 0.5) * 0.25 : roll();
    eco.flowers.push({ c, e: round(0.4 + roll() * 0.4), n: 0.3, g: [round(roll() * 0.45, 100), round(Math.max(0, Math.min(1, want)), 100), round(0.3 + roll() * 0.4, 100)], p: null, born: t - Math.floor(roll() * 60) * DAY });
  }
  return eco;
}

/** 처음 자리 잡거나, 사라진 뒤 산 너머에서 다시 찾아온다 */
function arrive(c: Context, eco: Eco, sp: Species, n: number): void {
  const roll = dice(c.w), north = sp !== 'butterfly' || eco.gone[sp] !== undefined;
  const spots = LAND.filter((k) => { const x = k % W, y = (k - x) / W; return north ? x <= 14 && y >= 6 && y <= 20 : terrain[k] === 'flower' || regionOf(x, y) === 'south'; });
  const color = sp === 'rabbit' ? 0.05 : sp === 'fox' ? 0.5 : 0.2, again = eco.gone[sp] !== undefined;
  const root: Marks = [Math.floor(roll() * 4294967296), Math.floor(roll() * 4294967296)];
  const seq = log(c, 'arrived', sp, north ? 'forest' : 'flowers', again ? '돌아옴' : '자리 잡음', again ? '산 너머에서 건너옴' : north ? '산 너머에서 넘어옴' : '꽃을 따라옴', { data: { species: sp, n } });
  delete eco.gone[sp];
  for (let i = 0; i < n; i++) {
    const k = spots[Math.floor(roll() * spots.length)]!, x = k % W;
    const g = founder(color, sp === 'butterfly' ? 0.3 : 0.1, roll);
    const a: Animal = { id: `${PREFIX[sp]}${eco.next[sp]++}`, sp, x, y: (k - x) / W, sex: i % 2 as 0 | 1, born: 0, gen: 0, e: 0.7, g, m: mutate(root, 0.02, roll), k: sp, seq, mom: null, dad: null, kids: 0, due: 0, rest: 0, sire: null };
    a.born = c.t - Math.round((maturity(a) + roll() * span(a) * 0.3) * DAY);
    eco.animals.push(a);
    const name = `${sp}:${colorName(sp, g[G.color]!)}`;
    if (!eco.colors.includes(name)) eco.colors.push(name);
  }
}

export const settled = (eco: Eco): boolean => eco.next.rabbit > 1;
/** 새로 만들었거나 옛 규칙에서 옮겨 온 마을에 꽃과 나비, 토끼가 자리 잡는다. 여우는 토끼가 늘면 온다. */
export function settle(c: Context): void {
  arrive(c, c.w.eco, 'butterfly', 50);
  arrive(c, c.w.eco, 'rabbit', 40);
}

export function stepEco(c: Context): void {
  const { w, t } = c, eco = w.eco, sky = w.weather, hour = Math.floor(secondOfDay(t) / HOUR);
  const wetter = sky.kind === 'storm' ? 0.08 : sky.kind === 'rain' ? 0.05 : sky.kind === 'snow' ? 0.02 : 0;
  eco.wet = round(eco.wet + (1 - eco.wet) * wetter - eco.wet * (0.0025 + Math.max(0, sky.temp) * 0.00015), 1e4);
  eco.snow = round(Math.max(0, Math.min(1, eco.snow + (sky.kind === 'snow' ? 0.12 : 0) - Math.max(0, sky.temp - 1) * 0.02)));
  eco.warm = round(eco.warm + (sky.temp - eco.warm) / 96);
  if (!settled(eco)) settle(c);
  if (hour === 5) daily(c, eco);
  const dead = new Map<string, string>(), born: Animal[] = [];
  const by: Record<Species, Animal[]> = { butterfly: [], rabbit: [], fox: [] };
  for (const a of eco.animals) by[a.sp].push(a);
  butterflies(c, eco, by.butterfly, dead, born);
  rabbits(c, eco, by.rabbit, by.fox, dead, born);
  foxes(c, eco, by.fox, by.rabbit, dead, born);
  settleDeaths(c, eco, dead);
  for (const a of born) if (!dead.has(a.mom!)) eco.animals.push(birth(c, eco, a));
  if (hour === 12) { watchKinds(c, eco); census(c, eco); }
}

function daily(c: Context, eco: Eco): void {
  const { t, w } = c, roll = dice(w);
  const dry = eco.wet < 0.12;
  if (dry && !eco.dry) log(c, 'drought', 'sky', '', '가뭄이 듦', '비가 오래 오지 않음', { cause: w.weather.seq || null });
  if (eco.dry && eco.wet > 0.3) eco.dry = false; else if (dry) eco.dry = true;
  // 풀: 따뜻하고 젖어 있을수록 빨리 자란다
  const rate = 0.32 * Math.max(0.14, Math.min(1, (eco.warm - 2) / 16)) * Math.max(0.25, Math.min(1, eco.wet * 2.2)) * (1 - eco.snow * 0.8);
  for (let k = 0; k < eco.grass.length; k++) {
    const cap = capacity[k]!;
    if (!cap) continue;
    const g = eco.grass[k]!;
    eco.grass[k] = Math.max(0, Math.min(cap, Math.round(g + rate * g * (1 - g / cap) + rate * cap * 0.02 - (eco.dry ? g * 0.015 : 0))));
  }
  // 꽃: 제철에 기운을 모으고, 꽃가루를 받아야 제대로 씨를 맺는다
  const taken = new Set(eco.flowers.map((f) => f.c)), young: Flower[] = [];
  const room = 1 - eco.flowers.length / 420;
  eco.flowers = eco.flowers.filter((f) => {
    const b = bloom(f, eco.warm), old = (t - f.born) / DAY, x = f.c % W, y = (f.c - x) / W, bed = terrain[f.c] === 'flower';
    f.e = round(f.e + b * 0.1 * Math.min(1, eco.wet * 2.5) - b * 0.025 * (0.5 + f.g[2]!) - 0.0045 - (eco.dry ? 0.008 : 0));
    f.e = Math.min(1, f.e);
    const selfed = !f.p && b > 0.3 && roll() < 0.012;
    if ((f.p || selfed) && f.e > 0.45) {
      const mate = f.p ?? f.g, tries = selfed ? 1 : 3;
      for (let i = 0; i < tries; i++) {
        const nx = x + Math.floor(roll() * 9) - 4, ny = y + Math.floor(roll() * 9) - 4, k = ny * W + nx, luck = roll();
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || capacity[k]! < 600 || taken.has(k)) continue;
        // 풀이 무성하면 싹이 트기 어렵다. 꽃밭은 사람이 가꾸는 땅이라 낫다.
        if (luck > Math.max(0.05, room) * (terrain[k] === 'flower' ? 1 : 1.05 - eco.grass[k]! / 1100)) continue;
        taken.add(k);
        young.push({ c: k, e: 0.3, n: 0, g: inherit(f.g, mate, roll, 0), p: null, born: t });
      }
      f.e = round(f.e - 0.12); f.p = null;
    }
    return f.e > 0 && !(old > 90 && roll() < (bed ? 0.012 : 0.02));
  });
  eco.flowers.push(...young);
  // 사라진 종은 오래 지나면 산 너머에서 다시 올 수 있다. 전에 살던 핏줄은 돌아오지 않는다.
  const absent = (sp: Species) => (count(eco, sp) ? 0 : (t - (eco.gone[sp] ?? eco.since)) / DAY);
  if (absent('butterfly') > 15 && eco.warm > 11 && eco.flowers.length > 30 && roll() < 0.08) arrive(c, eco, 'butterfly', 24);
  if (absent('rabbit') > 20 && roll() < 0.06) arrive(c, eco, 'rabbit', 14);
  if (absent('fox') > (eco.gone.fox ? 25 : 9) && count(eco, 'rabbit') >= 70 && roll() < 0.2) arrive(c, eco, 'fox', 6);
  // 바람에 실려 온 씨앗
  if (roll() < 0.4) {
    const k = LAND[Math.floor(roll() * LAND.length)]!, g = [round(roll(), 100), round(roll(), 100), 0.5];
    if (!eco.flowers.some((f) => f.c === k)) eco.flowers.push({ c: k, e: 0.4, n: 0, g, p: null, born: t });
  }
}

function birth(c: Context, eco: Eco, a: Animal): Animal {
  a.id = `${PREFIX[a.sp]}${eco.next[a.sp]++}`;
  if (a.sp !== 'butterfly') emerge(c, eco, a); // 나비는 애벌레를 지나 날개가 돋을 때 기록한다
  return a;
}

function emerge(c: Context, eco: Eco, a: Animal): void {
  const mom = eco.animals.find((m) => m.id === a.mom);
  const color = colorName(a.sp, a.g[G.color]!), place = nearest(a.x, a.y);
  a.seq = log(c, 'born', a.id, place, `${color} ${speciesName[a.sp]}`, '', { other: a.mom!, cause: mom?.seq || null, data: { dad: a.dad!, gen: a.gen, sex: a.sex, g: a.g.join(' ') } });
  const name = `${a.sp}:${color}`;
  if (!eco.colors.includes(name)) {
    eco.colors.push(name);
    log(c, 'variant', a.id, place, `${color} ${speciesName[a.sp]}`, '부모에게 없던 색이 나타남', { cause: a.seq, data: { species: a.sp, gen: a.gen } });
  }
}

const LAST: Record<string, string> = { 늙음: '늙어 죽음', 굶주림: '굶어 죽음', 병: '병들어 죽음', '추위와 굶주림': '추위 속에 굶어 죽음' };
function settleDeaths(c: Context, eco: Eco, dead: Map<string, string>): void {
  if (!dead.size) return;
  const lost: Animal[] = [];
  eco.animals = eco.animals.filter((a) => { if (dead.has(a.id)) { lost.push(a); return false; } return true; });
  for (const a of lost) {
    if (!a.seq && eco.animals.some((x) => x.sp === a.sp)) continue; // 애벌레의 죽음은 적지 않는다
    const [why, killer] = dead.get(a.id)!.split('|') as [string, string | undefined];
    const seq = log(c, 'died', a.id, nearest(a.x, a.y), `${colorName(a.sp, a.g[G.color]!)} ${speciesName[a.sp]}`, why, { cause: a.seq || null, ...(killer ? { other: killer } : {}), data: { days: Math.floor(age(a, c.t)), kids: a.kids, gen: a.gen } });
    const kind = eco.kinds[a.k];
    if (kind && !eco.animals.some((x) => x.k === a.k) && !lost.slice(lost.indexOf(a) + 1).some((x) => x.k === a.k))
      log(c, 'extinct', a.k, nearest(a.x, a.y), '사라짐', `마지막 한 마리가 ${LAST[why] ?? why}`, { cause: seq || kind.seq, data: { species: a.sp, name: kind.name, gen: a.gen } });
    if (eco.gone[a.sp] === undefined && !eco.animals.some((x) => x.sp === a.sp)) {
      if (lost.slice(lost.indexOf(a) + 1).some((x) => x.sp === a.sp)) continue;
      eco.gone[a.sp] = c.t;
      log(c, 'extinct', a.sp, nearest(a.x, a.y), '사라짐', `마지막 한 마리가 ${LAST[why] ?? why}`, { cause: seq, data: { species: a.sp, gen: a.gen } });
    }
  }
}

const OUTDOOR = ['plaza', 'beach', 'pier', 'station-front', 'farm', 'flowers', 'forest'].map((id) => places[id]!);
/** 가장 가까운 바깥 장소. 사건을 지도에서 찾아갈 때 쓴다. */
function nearest(x: number, y: number): string {
  let best = OUTDOOR[0]!, d = Infinity;
  for (const p of OUTDOOR) { const n = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (n < d) { d = n; best = p; } }
  return best.id;
}

function child(mom: Animal, sire: { id: string; g: number[]; m: Marks }, t: number, roll: () => number): Animal {
  mom.kids++;
  return { id: '', sp: mom.sp, x: mom.x, y: mom.y, sex: roll() < 0.5 ? 0 : 1, born: t, gen: mom.gen + 1, e: 0.55, g: inherit(mom.g, sire.g, roll), m: mingleMarks(mom.m, sire.m, roll), k: mom.k, seq: 0, mom: mom.id, dad: sire.id, kids: 0, due: 0, rest: 0, sire: null };
}

/** 유전체가 너무 멀면 새끼가 생기지 않는다. 까다로운 암컷은 생김새가 닮은 짝을 고른다. */
function accepts(a: Animal, m: Animal, roll: () => number): boolean {
  if (!canBreed(a.m, m.m)) return false;
  const unlike = Math.abs(a.g[G.color]! - m.g[G.color]!) + Math.abs(a.g[G.size]! - m.g[G.size]!);
  return roll() >= a.g[G.choosy]! * Math.min(1, unlike * 1.6);
}

// ── 종 ──
export const kindName = (eco: Eco, k: string): string => eco.kinds[k]?.name ?? speciesName[k as Species];
/** 서로 짝지을 수 있는 사이로 이어진 무리들. 큰 무리부터 */
export function clans(list: Animal[]): Animal[][] {
  const left = new Set(list), out: Animal[][] = [];
  for (const first of list) {
    if (!left.delete(first)) continue;
    const clan = [first];
    for (let i = 0; i < clan.length; i++) for (const b of left) if (canBreed(clan[i]!.m, b.m)) { left.delete(b); clan.push(b); }
    out.push(clan);
  }
  return out.sort((a, b) => b.length - a.length);
}
const HOW: [number, string, string][] = [
  [G.speed, '날쌘', '느긋한'], [G.size, '큰', '작은'], [G.bold, '대담한', '숨은'], [G.hardy, '겨울', '여름'], [G.sight, '눈밝은', '코밝은'], [G.burn, '먹보', '소식'], [G.litter, '다산', '외동'], [G.life, '장수', '짧은'],
];
const mean = (list: Animal[], i: number): number => list.reduce((n, a) => n + a.g[i]!, 0) / list.length;

/** 하루 한 번, 한 종 안에서 서로 짝지을 수 없는 두 무리가 열흘 넘게 이어지면 새 종으로 적는다 */
function watchKinds(c: Context, eco: Eco): void {
  const groups = new Map<string, Animal[]>();
  for (const a of eco.animals) groups.set(a.k, [...(groups.get(a.k) ?? []), a]);
  for (const k of Object.keys(eco.apart)) if (!groups.has(k)) delete eco.apart[k];
  for (const [k, list] of groups) {
    const [old, young] = clans(list);
    if (!young || young.length < 8) { delete eco.apart[k]; continue; }
    eco.apart[k] = (eco.apart[k] ?? 0) + 1;
    if (eco.apart[k]! < 10) continue;
    delete eco.apart[k];
    const sp = young[0]!.sp, id = `${sp}${Object.keys(eco.kinds).length + 2}`;
    // 이름은 원래 무리와 가장 다른 점에서 따온다
    const color = colorName(sp, mean(young, G.color)), traits = HOW.map(([i, more, less]) => ({ d: mean(young, i) - mean(old!, i), more, less })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    const adjectives = [...(color !== colorName(sp, mean(old!, G.color)) ? [color] : []), ...traits.map((x) => (x.d > 0 ? x.more : x.less))];
    const used = Object.values(eco.kinds).map((x) => x.name), pick = adjectives.map((x) => `${x} ${speciesName[sp]}`).find((n) => !used.includes(n)) ?? `${adjectives[0]} ${speciesName[sp]} ${id}`;
    const at = nearest(Math.round(young.reduce((n, a) => n + a.x, 0) / young.length), Math.round(young.reduce((n, a) => n + a.y, 0) / young.length));
    const seq = log(c, 'species', id, at, pick, `${kindName(eco, k)}와 더는 새끼를 낳지 못함`, { cause: young[0]!.seq || null, data: { species: sp, name: pick, from: kindName(eco, k), n: young.length, gen: Math.max(...young.map((a) => a.gen)) } });
    eco.kinds[id] = { sp, name: pick, from: k, at: c.t, seq };
    for (const a of young) a.k = id;
  }
}

// ── 나비 ──
function butterflies(c: Context, eco: Eco, all: Animal[], dead: Map<string, string>, born: Animal[]): void {
  const { w, t } = c, roll = dice(w), temp = w.weather.temp, light = !isDark(t) && !isBad(w.weather.kind);
  const open = eco.flowers.filter((f) => bloom(f, eco.warm) > 0.15);
  for (const f of open) f.n = Math.min(1, round(f.n + 0.045 * (0.4 + f.g[2]!) * bloom(f, eco.warm)));
  for (const a of all) {
    if (temp < flies(a)) { a.born += HOUR; a.e = round(a.e - 0.00015, 1e5); if (a.e <= 0) dead.set(a.id, '굶주림'); continue; } // 추우면 잠든 채 나이도 먹지 않는다
    if (!adult(a, t)) { if (roll() < 0.002 + all.length * 0.00045) dead.set(a.id, '새에게 잡힘'); continue; }
    if (!a.seq) emerge(c, eco, a);
    if (age(a, t) > span(a)) { dead.set(a.id, '늙음'); continue; }
    if (!light) { a.e = round(a.e - 0.002); if (a.e <= 0) dead.set(a.id, '굶주림'); continue; }
    const sight = 4 + Math.round(6 * a.g[G.sight]!);
    let best: Flower | null = null, score = 0.02, tone = 0.45;
    for (const f of open) {
      const x = f.c % W, y = (f.c - x) / W, d = far(a.x, a.y, x, y);
      if (d > sight) continue;
      const s = f.n - d * 0.03 - Math.abs(f.g[0]! - a.g[G.color]!) * 0.35;
      if (s > score) { score = s; best = f; }
    }
    if (best) {
      a.x = best.c % W; a.y = (best.c - a.x) / W; tone = best.g[0]!;
      const sip = Math.min(best.n, 0.35, (full(a) - a.e) / 0.4);
      if (sip > 0) { best.n = round(best.n - sip); a.e = round(a.e + sip * 0.4); }
      if (a.sire && a.sire.id === 'pollen') { best.p ??= a.sire.g; }
      if (a.due === 0) a.sire = { id: 'pollen', g: best.g, m: a.m };
    } else wander(a, 2 + Math.round(3 * a.g[G.speed]!), roll);
    a.e = round(a.e - 0.007 * (0.5 + a.g[G.burn]!) * (0.6 + 0.4 * a.g[G.speed]! + 0.4 * a.g[G.size]!) - 0.004 * a.g[G.hardy]! - 0.003 * a.g[G.sight]!);
    if (a.e <= 0) { dead.set(a.id, '굶주림'); continue; }
    // 새는 꽃과 색이 다른 나비를 쉽게 찾는다. 빠른 나비는 달아난다.
    if (roll() < 0.004 + 0.022 * Math.abs(a.g[G.color]! - tone) * (1.3 - 0.6 * a.g[G.speed]!)) { dead.set(a.id, '새에게 잡힘'); continue; }
    if (a.sex === 0 && a.e > 0.62) {
      const mate = all.find((m) => m.sex === 1 && !dead.has(m.id) && m.e > 0.3 && far(a.x, a.y, m.x, m.y) <= 9 && adult(m, t) && accepts(a, m, roll));
      if (!mate) continue;
      const n = 1 + Math.round(3.5 * a.g[G.litter]! * roll() + 0.3);
      for (let i = 0; i < n; i++) born.push(child(a, mate, t, roll));
      mate.kids += n; a.e = round(a.e - 0.18 - 0.08 * n);
    }
  }
}

function wander(a: Animal, r: number, roll: () => number): void {
  for (let i = 0; i < 3; i++) {
    const x = a.x + Math.floor(roll() * (2 * r + 1)) - r, y = a.y + Math.floor(roll() * (2 * r + 1)) - r;
    if (wild(x, y)) { a.x = x; a.y = y; return; }
  }
}

const upkeep = (a: Animal, base: number, temp: number): number =>
  base * (0.6 + 0.8 * a.g[G.burn]!) * (0.6 + 0.8 * a.g[G.size]!) * (0.8 + 0.3 * a.g[G.speed]! + 0.2 * a.g[G.sight]!)
  + Math.max(0, 10 - 14 * a.g[G.hardy]! - temp) * 0.0005 + Math.max(0, temp - 20) * a.g[G.hardy]! * 0.0004;

/** 새끼를 배고 낳는다 */
function breed(c: Context, a: Animal, all: Animal[], dead: Map<string, string>, born: Animal[], o: { ready: number; days: number; most: number; cost: number; reach: number; rest: number }): void {
  const { t } = c, roll = dice(c.w);
  if (a.sex !== 0) return;
  if (a.due) {
    if (t < a.due) return;
    const n = Math.max(1, Math.round((0.3 + a.g[G.litter]! * 0.9 + roll() * 0.4) * o.most * (1.15 - 0.4 * a.g[G.life]!)));
    for (let i = 0; i < n; i++) born.push(child(a, a.sire!, t, roll));
    const dad = all.find((m) => m.id === a.sire!.id); if (dad) dad.kids += n;
    a.e = round(Math.max(0.05, a.e - o.cost * n)); a.due = 0; a.sire = null; a.rest = t + o.rest * DAY;
    return;
  }
  if (t < a.rest || a.e < o.ready || !adult(a, t) || age(a, t) > span(a) * 0.85) return;
  const mate = all.filter((m) => m.sex === 1 && !dead.has(m.id) && m.e > 0.3 && far(a.x, a.y, m.x, m.y) <= o.reach && adult(m, t) && accepts(a, m, roll));
  if (!mate.length) return;
  const m = mate[Math.floor(roll() * mate.length)]!;
  a.due = t + o.days * DAY; a.sire = { id: m.id, g: m.g, m: m.m };
}

// ── 토끼 ──
function rabbits(c: Context, eco: Eco, all: Animal[], foxes: Animal[], dead: Map<string, string>, born: Animal[]): void {
  const { w, t } = c, roll = dice(w), temp = w.weather.temp;
  const crowd = new Map<number, number>(), block = (x: number, y: number) => (y >> 2) * 16 + (x >> 2);
  for (const a of all) crowd.set(block(a.x, a.y), (crowd.get(block(a.x, a.y)) ?? 0) + 1);
  for (const a of all) {
    if (age(a, t) > span(a)) { dead.set(a.id, '늙음'); continue; }
    const g = a.g, r = 1 + Math.round(2 * g[G.speed]!), eye = (3 + 5 * g[G.sight]!) * (1.25 - 0.7 * g[G.bold]!);
    const threat = foxes.find((f) => far(a.x, a.y, f.x, f.y) <= eye);
    let bx = a.x, by = a.y, best = -9;
    for (let i = 0; i < 6; i++) {
      const x = i ? a.x + Math.floor(roll() * (2 * r + 1)) - r : a.x, y = i ? a.y + Math.floor(roll() * (2 * r + 1)) - r : a.y;
      if (!wild(x, y)) continue;
      const k = y * W + x, d = far(a.x, a.y, x, y);
      let s = Math.min(1, eco.grass[k]! / 500) - d * 0.04 - (crowd.get(block(x, y)) ?? 0) * 0.02 + (terrain[k] === 'forest' ? 0.12 : 0) - (terrain[k] === 'field' ? 0.3 * (1 - g[G.bold]!) + (eco.fence ? 0.45 : 0) : 0);
      if (threat) s += far(x, y, threat.x, threat.y) * 0.3;
      if (s > best) { best = s; bx = x; by = y; }
    }
    a.x = bx; a.y = by;
    if (!threat) {
      const k = by * W + bx, bite = Math.min(Math.max(0, eco.grass[k]! - 90) * 0.3, 13 * (0.5 + g[G.burn]!) * (0.6 + 0.8 * g[G.size]!), (full(a) - a.e) / 0.0015);
      if (bite > 0) { eco.grass[k] = Math.round(eco.grass[k]! - bite); a.e += bite * 0.0015; }
    }
    a.e = round(a.e - upkeep(a, 0.0085, temp));
    if (a.e <= 0) { dead.set(a.id, temp < 10 - 14 * g[G.hardy]! ? '추위와 굶주림' : '굶주림'); continue; }
    // 빽빽하게 모여 살면 병이 돈다
    const near = crowd.get(block(bx, by)) ?? 0;
    if (near > 3 && roll() < (near - 3) * 0.003) { dead.set(a.id, '병'); continue; }
    if (near <= 4 || a.due) breed(c, a, all, dead, born, { ready: 0.65, days: 2, most: 2.6, cost: 0.1, reach: 9, rest: 2.5 });
  }
}

// ── 여우 ──
/** 토끼가 몸을 숨길 굴의 수 */
const BURROWS = 50;
function foxes(c: Context, eco: Eco, all: Animal[], prey: Animal[], dead: Map<string, string>, born: Animal[]): void {
  const { w, t } = c, roll = dice(w), temp = w.weather.temp;
  // 굴이 모자라 밖에 나와 있는 토끼만 눈에 띈다. 토끼가 드물면 굴과 덤불이 넉넉하다
  const out = Math.max(0, prey.length - BURROWS), hidden = (out * out) / (out * out + 5600);
  for (const a of all) {
    if (age(a, t) > span(a)) { dead.set(a.id, '늙음'); continue; }
    const g = a.g, sight = 4 + 7 * g[G.sight]!;
    if (a.e < full(a) * 0.7) {
      let target: Animal | null = null, score = -9;
      for (const p of prey) {
        const d = far(a.x, a.y, p.x, p.y);
        if (d > sight || dead.has(p.id) || t - p.born < 2 * DAY) continue; // 갓 난 새끼는 굴에 있다
        // 둘레와 털색이 다를수록 눈에 띈다
        const tone = eco.snow > 0.3 ? 0 : TONE[terrain[p.y * W + p.x]!] ?? 0.4;
        if (roll() > hidden * (0.08 + 0.9 * Math.abs(p.g[G.color]! - tone))) continue;
        if (-d > score) { score = -d; target = p; }
      }
      if (target) {
        const q = target.g, kit = adult(target, t) ? 0 : 0.12;
        a.x = target.x; a.y = target.y;
        const chance = 0.24 + kit + 0.45 * (g[G.speed]! - q[G.speed]!) + 0.15 * (g[G.size]! - q[G.size]!) + 0.12 * g[G.bold]! - 0.22 * (q[G.sight]! - 0.5) + 0.1 * (q[G.bold]! - 0.5);
        if (roll() < Math.max(0.03, Math.min(0.9, chance))) { dead.set(target.id, `여우에게 잡힘|${a.id}`); a.e = Math.min(full(a), a.e + 0.42 + 0.25 * q[G.size]!); }
        else if (roll() < 0.03 * g[G.bold]!) a.e -= 0.12; // 무리하게 덤비다 다침
      } else wander(a, 3 + Math.round(3 * g[G.speed]!), roll);
      if (roll() < 0.3) a.e += 0.02 * Math.min(1, 4 / all.length); // 들쥐와 열매
    } else wander(a, 1, roll);
    a.e = round(a.e - upkeep(a, 0.0078, temp));
    if (a.e <= 0) { dead.set(a.id, '굶주림'); continue; }
    const rivals = all.reduce((n, f) => n + (far(a.x, a.y, f.x, f.y) <= 10 ? 1 : 0), 0);
    if ((rivals <= 3 && all.length * 25 < prey.length) || a.due) breed(c, a, all, dead, born, { ready: 0.68, days: 6, most: 2, cost: 0.12, reach: 18, rest: 8 });
  }
}

// ── 관측 ──
const b36 = (n: number, len: number): string => n.toString(36).padStart(len, '0');
const shade = (v: number): string => Math.min(35, Math.round(v * 35)).toString(36);

/** 지금 모습을 짧은 글자로 줄인다. 타임랩스 한 장이 된다. */
export function snapshot(eco: Eco): { grass: string; flowers: string; animals: string } {
  let grass = '';
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    let sum = 0, cap = 0;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) { const k = (y + j) * W + x + i; sum += eco.grass[k]!; cap += capacity[k]!; }
    grass += cap ? Math.min(9, Math.floor((sum / cap) * 10)) : '.';
  }
  return {
    grass, flowers: eco.flowers.filter((f) => bloom(f, eco.warm) > 0.15).map((f) => b36(f.c, 3) + shade(f.g[0]!)).join(''),
    animals: eco.animals.filter((a) => a.seq).map((a) => PREFIX[a.sp] + b36(a.y * W + a.x, 3) + shade(a.g[G.color]!)).join(''),
  };
}

export function survey(eco: Eco): Record<string, number | string> {
  const data: Record<string, number | string> = { flower: eco.flowers.length, wet: eco.wet, warm: round(eco.warm, 10) };
  for (const sp of SPECIES) {
    const list = eco.animals.filter((a) => a.sp === sp && a.seq); // 애벌레는 세지 않는다
    data[sp] = list.length;
    if (list.length) {
      data[`${sp}Genes`] = list[0]!.g.map((_, i) => round(list.reduce((n, a) => n + a.g[i]!, 0) / list.length, 100)).join(' ');
      data[`${sp}Gen`] = round(list.reduce((n, a) => n + a.gen, 0) / list.length, 10);
    }
  }
  // 토끼의 털색을 지역별로 센다: 지역=흰,크림,갈색,짙은 갈색
  const table: Record<Region, number[]> = { west: [0, 0, 0, 0], north: [0, 0, 0, 0], south: [0, 0, 0, 0], village: [0, 0, 0, 0] };
  const order = ['흰', '크림색', '갈색', '짙은 갈색'];
  for (const a of eco.animals) if (a.sp === 'rabbit') table[regionOf(a.x, a.y)][order.indexOf(colorName('rabbit', a.g[G.color]!))]!++;
  // 지금 살아 있는 종과 마릿수
  const kinds: Record<string, number> = {};
  for (const a of eco.animals) if (a.seq) kinds[a.k] = (kinds[a.k] ?? 0) + 1;
  data.kinds = Object.entries(kinds).map(([k, n]) => `${k}=${kindName(eco, k)}=${n}`).join(';');
  data.fur = (Object.keys(table) as Region[]).map((r) => `${r}=${table[r].join(',')}`).join(';');
  return { ...data, ...snapshot(eco) };
}
export function census(c: Context, eco: Eco): void { log(c, 'census', 'eco', '', '생태 관측', '', { data: survey(eco) }); }

/** 화면에 그릴 지금 모습 */
export function view(w: World, t: number) {
  const { eco } = w, light = !isDark(t) && !isBad(w.weather.kind);
  return {
    snow: eco.snow, grass: eco.grass.map((g, k) => (capacity[k] ? Math.min(9, Math.floor((g / capacity[k]!) * 10)) : 0)).join(''),
    flowers: eco.flowers.map((f) => [f.c, f.g[0]!, round(bloom(f, eco.warm) * Math.min(1, f.e * 1.6), 10)]),
    animals: eco.animals.filter((a) => a.seq).map((a) => ({ id: a.id, sp: a.sp, x: a.x, y: a.y, color: a.g[G.color]!, size: a.g[G.size]!, young: !adult(a, t), out: a.sp !== 'butterfly' || (light && w.weather.temp >= flies(a)) })),
  };
}
/** 살아 있는 동물 하나의 자세한 모습 */
export function portrait(w: World, id: string) {
  const a = w.eco.animals.find((x) => x.id === id), t = w.epoch + w.tick;
  return a ? { x: a.x, y: a.y, sex: a.sex, age: round(age(a, t), 10), span: Math.round(span(a)), energy: round(a.e / full(a), 100), genes: a.g, gen: a.gen, kids: a.kids, mom: a.mom, dad: a.dad, pregnant: a.due > t, kind: kindName(w.eco, a.k), region: regionName[regionOf(a.x, a.y)], color: colorName(a.sp, a.g[G.color]!) } : null;
}

/** 장소 둘레에서 깨어 있는 동물 */
export function around(w: World, place: string, sp: Species, r = 5): Animal[] {
  const p = places[place]!;
  return w.eco.animals.filter((a) => a.sp === sp && far(a.x, a.y, p.x, p.y) <= r && (sp !== 'butterfly' || (w.weather.temp >= flies(a) && adult(a, w.epoch + w.tick))));
}
/** 꽃이 없는 빈 땅 */
export const barren = (eco: Eco): number[] => { const taken = new Set(eco.flowers.map((f) => f.c)); return LAND.filter((k) => !taken.has(k)); };
export const plantable = (eco: Eco): number[] => { const taken = new Set(eco.flowers.map((f) => f.c)); return LAND.filter((k) => terrain[k] === 'flower' && !taken.has(k)); };
/** 밭의 토끼를 북쪽으로 쫓는다. 쫓은 수를 돌려준다 */
export function chase(eco: Eco, roll: () => number): number {
  const thieves = raiders(eco);
  for (const r of thieves) for (let i = 0; i < 6; i++) {
    const x = r.x + Math.floor(roll() * 17) - 8, y = r.y - 4 - Math.floor(roll() * 8);
    if (x >= 0 && y >= 0 && x < W && cost[y * W + x] && terrain[y * W + x] !== 'field' && terrain[y * W + x] !== 'road') { r.x = x; r.y = y; r.e = Math.max(0.05, round(r.e - 0.04)); break; }
  }
  return thieves.length;
}
/** 밭에 들어온 토끼 */
export const raiders = (eco: Eco): Animal[] => eco.animals.filter((a) => a.sp === 'rabbit' && terrain[a.y * W + a.x] === 'field');
