// 경제: 밭의 작물, 채소값, 가게와 마을의 금고. 돈은 사람과 금고 사이를 오가고, 밖과 주고받은 돈은 따로 적는다.
import { harm } from './woe.ts';
import * as josa from './josa.ts';
import { terrain, W } from './map.ts';
import { CREW, holder, roleOf, SHOPS } from './roles.ts';
import { random } from './rng.ts';
import { DAY, monthOf } from './time.ts';
import { log, type Context, type World } from './types.ts';
import { G } from './genes.ts';
import { around, raiders } from './eco.ts';

export type Till = 'cafe' | 'bakery' | 'farm' | 'town';
export type Shop = 'cafe' | 'bakery';
/** 가게 장부. 값을 마지막으로 정한 뒤의 성적과, 전에 해 본 값들의 하루 손님 */
export type Book = { days: number; guests: number; gain: number; till: number; asked: number; told: number; tried: { price: number; guests: number }[] };
export type Market = {
  /** 밭 한 칸마다 자란 정도. 1000이면 거둘 수 있다 */
  crop: number[]; garden: number[];
  /** 마지막으로 밭을 돌본 시각 */
  tended: number;
  /** 창고의 채소(묶음). 순희의 밭과 마을 텃밭 몫을 따로 센다 */
  stock: { farm: number; garden: number };
  /** 채소 한 묶음 값(100원 단위로 받는다)과 하루에 팔리는 양의 평균 */
  price: number; demand: number;
  till: Record<Till, number>;
  /** 마을 밖에서 들어온 돈과 나간 돈의 합 */
  flow: { in: number; out: number };
  /** 하루 동안의 셈 */
  today: { sold: number; eaten: number; picked: number; imported: number; open: Record<Shop, number>; guests: Record<Shop, number> };
  /** 요즘 자라지 못한 양을 까닭별로 */
  lost: { rabbit: number; dry: number; cold: number; blight?: number };
  menu: Record<Shop, number>;
  /** 근무를 줄인 정도 0~2와 마지막으로 바꾼 시각, 그 사건 */
  cut: Record<Shop, { level: number; at: number; seq: number }>;
  /** 벌이가 줄어 다른 일을 찾거나(false) 하고 있는(true) 사람 */
  side: Record<string, { hired: boolean; seq: number }>;
  /** 마지막으로 값 소식을 낸 때의 값 */
  told: { price: number; seq: number; damage: number };
  book: Record<Shop, Book>;
  /** 급여도 대기 어려운 날이 이어진 날수, 문을 닫았다면 그때 */
  short: Record<Shop, number>;
  shut: Record<Shop, { at: number; seq: number } | null>;
  /** 원인으로 이어 줄 사건 번호 */
  marks: Record<string, number>;
};

/** 다 자란 한 칸에서 태오는 묶음 */
export const YIELD = 22;
export const BASE_PRICE = 200;
export const USUAL: Record<Shop, number> = { cafe: 850, bakery: 480 };
/** 이 금고에서 급여를 받는 사람. 없으면 마을 밖에 일한 것을 팔아 번다 */
const PAYER: Record<string, Till> = { aoi: 'cafe', mio: 'bakery', yui: 'town', haru: 'town', kai: 'town', hina: 'town', shun: 'town', taku: 'town', riko: 'town', sota: 'town' };
const fieldCells = terrain.flatMap((t, k) => (t === 'field' ? [k] : []));
const gardenCells = terrain.flatMap((t, k) => (t === 'garden' ? [k] : []));
const slot = new Map(fieldCells.map((k, i) => [k, i]));

export const vegPrice = (m: Market): number => Math.round(m.price / 10) * 10;
export const homeMeal = (m: Market): number => 150 + vegPrice(m);
const stocked = (m: Market): number => m.stock.farm + m.stock.garden;
const tenth = (n: number): number => Math.round(n * 10) / 10;

export const newBook = (till: number): Book => ({ days: 0, guests: 0, gain: 0, till, asked: 0, told: 0, tried: [] });
/** 하나를 만드는 데 드는 재료값 */
export const unitCost = (m: Market, shop: Shop): number => (shop === 'cafe' ? vegPrice(m) + 250 : Math.round(vegPrice(m) / 4) + 130);

export function createMarket(): Market {
  const spread = (n: number) => Array.from({ length: n }, (_, i) => Math.round((((i * 37) % n) / n) * 1000));
  return {
    crop: spread(fieldCells.length), garden: spread(gardenCells.length), tended: 0,
    stock: { farm: 400, garden: 0 }, price: BASE_PRICE, demand: 45,
    till: { cafe: 60000, bakery: 60000, farm: 8000, town: 360000 }, flow: { in: 0, out: 0 },
    today: { sold: 0, eaten: 0, picked: 0, imported: 0, open: { cafe: 0, bakery: 0 }, guests: { cafe: 0, bakery: 0 } },
    lost: { rabbit: 0, dry: 0, cold: 0 }, menu: { ...USUAL },
    cut: { cafe: { level: 0, at: 0, seq: 0 }, bakery: { level: 0, at: 0, seq: 0 } }, side: {},
    told: { price: BASE_PRICE, seq: 0, damage: 0 }, marks: {},
    book: { cafe: newBook(60000), bakery: newBook(60000) }, short: { cafe: 0, bakery: 0 }, shut: { cafe: null, bakery: null },
  };
}

// ── 돈의 흐름 ──
const toOutside = (m: Market, n: number): void => { m.flow.out += n; };
/** 금고에 있는 만큼만 낸다 */
export function draw(m: Market, from: Till, n: number): number { const paid = Math.max(0, Math.min(m.till[from], Math.round(n))); m.till[from] -= paid; return paid; }

/** 채소를 산다. 창고가 비면 기차로 들여오고 그 돈은 밖으로 나간다. */
function sellVeg(m: Market, n: number, paid: number): void {
  const farm = Math.min(m.stock.farm, (n * m.stock.farm) / Math.max(1e-9, stocked(m))), garden = Math.min(m.stock.garden, n - farm);
  m.stock.farm = tenth(m.stock.farm - farm); m.stock.garden = tenth(m.stock.garden - garden);
  m.today.sold = tenth(m.today.sold + n); m.today.imported = tenth(m.today.imported + Math.max(0, n - farm - garden));
  const forFarm = Math.round((paid * farm) / n), forTown = Math.min(paid - forFarm, Math.round((paid * garden) / n));
  m.till.farm += forFarm; m.till.town += forTown; toOutside(m, paid - forFarm - forTown);
}
/** 가게가 손님에게 받은 돈에서 재료를 산다 */
function serve(m: Market, shop: Shop, veg: number, other: number): void {
  if (veg) sellVeg(m, veg, draw(m, shop, veg * vegPrice(m)));
  toOutside(m, draw(m, shop, other));
}
/** 주민이 쓴 돈이 갈 곳으로 간다 */
export function receive(m: Market, place: string, kind: string, paid: number): void {
  if (place === 'cafe' || place === 'bakery') {
    m.till[place] += paid; m.today.guests[place]++;
    if (kind === 'eat') place === 'cafe' ? serve(m, 'cafe', 1, 250) : serve(m, 'bakery', 0.25, 130); else serve(m, 'cafe', 0, 100);
  } else if (kind === 'eat') { const veg = Math.min(paid, vegPrice(m)); sellVeg(m, 1, veg); toOutside(m, paid - veg); }
  else if (place === 'bath' || place === 'gallery' || kind === 'rent') m.till.town += paid;
  else toOutside(m, paid);
}
/** 급여를 준다. 농부는 그동안 판 돈을 받고, 가게와 마을은 금고에 있는 만큼만 준다. */
/** who는 사람이 아니라 자리의 이름이다 */
export function wages(m: Market, who: string, due: number, side = false): number {
  if (!side && who === 'sora') return draw(m, 'farm', Infinity);
  const from = side ? undefined : PAYER[who];
  if (from) return draw(m, from, due);
  m.flow.in += due;
  return due;
}

// ── 밭 ──
/** 다 자란 칸을 모두 거둔다 */
export function reap(m: Market, where: 'crop' | 'garden'): number {
  let n = 0;
  m[where] = m[where].map((g) => { if (g < 1000) return g; n += YIELD; return 0; });
  if (n) { const key = where === 'crop' ? 'farm' : 'garden'; m.stock[key] = tenth(m.stock[key] + n); m.today.picked += n; }
  return n;
}

/** 한 시간에 한 번. 밭에 들어온 토끼가 실제로 선 칸의 작물을 뜯는다. */
export function stepMarket(c: Context): void {
  const { w } = c, m = w.market;
  for (const a of raiders(w.eco)) {
    const i = slot.get(a.y * W + a.x)!, bite = Math.min(m.crop[i]!, Math.round(2 + 4 * a.g[G.burn]!));
    m.crop[i]! -= bite; m.today.eaten += bite;
  }
  for (const p of w.people) {
    const act = p.action;
    if (act?.kind !== 'work' || act.begun === null || p.goal) continue;
    if (roleOf(w, p.id) === 'sora' && p.place === 'farm') m.tended = c.t;
    for (const shop of SHOPS) if (CREW[shop] === roleOf(w, p.id) && p.place === shop && !m.shut[shop]) m.today.open[shop]++;
  }
}

// ── 하루 ──
const SKY: Record<string, number> = { clear: 1.15, cloudy: 1, rain: 0.6, snow: 0.6, storm: 0.25 };
const SEASON = [0.8, 0.8, 1.05, 1.2, 1.15, 0.9, 1.2, 1.3, 1, 1.1, 1, 0.85];
const CROWD: Record<Shop, number> = { cafe: 14, bakery: 30 };
const HOURS: Record<Shop, number> = { cafe: 9, bakery: 8.5 };

/** 저녁 6시: 기차로 다녀간 바깥 손님을 셈한다. 비싸면 덜 온다. */
export function visitors(c: Context): void {
  const { w, t } = c, m = w.market, roll = () => random(w.rng, w.seed, 'market');
  for (const shop of SHOPS) {
    if (m.shut[shop]) continue;
    const open = Math.min(1, m.today.open[shop] / HOURS[shop]), dear = USUAL[shop] / m.menu[shop];
    const n = Math.round(CROWD[shop] * open * SKY[w.weather.kind]! * SEASON[monthOf(t) - 1]! * dear * dear * (0.7 + roll() * 0.6));
    if (!n) continue;
    const income = n * m.menu[shop];
    m.flow.in += income; m.till[shop] += income; m.today.guests[shop] += n;
    for (let i = 0; i < n; i++) shop === 'cafe' ? serve(m, shop, 1, 250) : serve(m, shop, 0.25, 130);
    log(c, 'visitors', shop, shop, '바깥 손님', '', { cause: w.weather.seq || null, data: { n, income } });
  }
}

/** 새벽 5시: 작물이 자라고, 어제 장사를 셈해 값을 고친다 */
export function dailyMarket(c: Context): void {
  const { w, t } = c, m = w.market, eco = w.eco, day = m.today;
  // 자라기. 자라지 못한 만큼은 까닭별로 적어 두었다가 값이 오를 때 이유로 쓴다
  const best = 1000 / 22, warm = best * Math.max(0.74, Math.min(1, 0.74 + (0.26 * eco.warm) / 22));
  const damp = (eco.dry ? 0.5 : 1) * (0.75 + 0.25 * Math.min(1, eco.wet * 2.5)), care = t - m.tended > 3 * DAY ? 0.7 : 1;
  const pollen = eco.warm > 12 ? 0.9 + 0.2 * Math.min(1, around(w, 'farm', 'butterfly', 8).length / 8) : 1;
  const grow = warm * damp * pollen * harm(w);
  m.crop = m.crop.map((g) => Math.min(1000, Math.round(g + grow * care)));
  if (w.town.built.garden) m.garden = m.garden.map((g) => Math.min(1000, Math.round(g + grow)));
  const fade = (old: number, add: number) => Math.round(old * 0.92 + add);
  m.lost = { rabbit: fade(m.lost.rabbit, day.eaten), dry: fade(m.lost.dry, warm * (1 - damp) * m.crop.length), cold: fade(m.lost.cold, (best - warm) * m.crop.length), blight: fade(m.lost.blight ?? 0, warm * damp * (1 - harm(w)) * m.crop.length) };
  // 창고: 조금씩 시들고, 넘치면 기차로 내다 판다
  for (const key of ['farm', 'garden'] as const) m.stock[key] = tenth(m.stock[key] * 0.98);
  m.demand = tenth(m.demand * 0.85 + day.sold * 0.15);
  const spare = Math.floor(stocked(m) - m.demand * 18);
  if (spare > 10) {
    const income = Math.round(spare * m.price * 0.4), farm = tenth((spare * m.stock.farm) / stocked(m));
    m.stock.garden = tenth(m.stock.garden - (spare - farm)); m.stock.farm = tenth(m.stock.farm - farm);
    const mine = Math.round((income * farm) / spare);
    m.flow.in += income; m.till.farm += mine; m.till.town += income - mine;
  }
  // 값: 창고에 남은 날수를 보고 조금씩 움직인다
  const days = stocked(m) / Math.max(5, m.demand), ideal = BASE_PRICE * Math.max(0.6, Math.min(w.woe?.blight ? 5 : 3, (8 / Math.max(0.5, days)) ** 0.5));
  m.price = Math.round(m.price + (ideal - m.price) * 0.2);
  damage(c); priceNews(c);
  for (const shop of SHOPS) {
    const b = m.book[shop];
    if (!m.shut[shop] && holder(w, CREW[shop])) { b.days++; b.guests += day.guests[shop]; b.gain += m.till[shop] - b.till; }
    b.till = m.till[shop];
  }
  log(c, 'market', 'market', '', '장부 정리', '', { data: ledger(w) });
  m.today = { sold: 0, eaten: 0, picked: 0, imported: 0, open: { cafe: 0, bakery: 0 }, guests: { cafe: 0, bakery: 0 } };
}

/** 하루치 장부. 경제 화면의 그래프 한 점이 된다. */
export function ledger(w: World): Record<string, number> {
  const m = w.market, d = m.today;
  return {
    price: vegPrice(m), stock: Math.round(stocked(m)), picked: d.picked, eaten: tenth((d.eaten * YIELD) / 1000), sold: Math.round(d.sold), imported: Math.round(d.imported),
    cafe: d.guests.cafe, bakery: d.guests.bakery, tillCafe: m.till.cafe, tillBakery: m.till.bakery, town: m.till.town, menuCafe: m.menu.cafe, menuBakery: m.menu.bakery,
    people: w.people.reduce((n, p) => n + p.money, 0), field: Math.round(m.crop.reduce((a, b) => a + b, 0) / m.crop.length / 10),
  };
}

function damage(c: Context): void {
  const { w, t } = c, m = w.market, n = Math.round((m.today.eaten * YIELD) / 1000);
  if (n < 6 || t - m.told.damage < 5 * DAY) return;
  m.told.damage = t;
  m.marks.damage = log(c, 'damage', 'rabbit', 'farm', '작물 피해', w.eco.dry ? '가뭄으로 숲의 풀이 줄어 밭으로 내려옴' : '밭에 머물며 작물을 뜯음',
    { cause: (w.eco.dry ? m.marks.drought : m.marks.raid) ?? m.marks.arrived ?? null, data: { n } });
}

function priceNews(c: Context): void {
  const m = c.w.market, now = vegPrice(m), before = m.told.price, change = (now - before) / before;
  if (Math.abs(change) < 0.2) return;
  let reason: string, cause: number | undefined;
  if (change > 0) {
    const { rabbit, dry, cold, blight = 0 } = m.lost, ill = c.w.woe?.blight;
    if (blight > 0 && blight >= rabbit && blight >= dry && blight >= cold * 0.6) { reason = ill ? `밭에 ${josa.i(ill.name)} 들어 작물이 자라지 못해서` : '밭의 병이 막 걷혀 거둘 것이 아직 없어서'; cause = ill?.seq; }
    else if (rabbit >= dry && rabbit >= cold * 0.6) { reason = '토끼가 밭을 뜯어 수확이 줄어서'; cause = m.marks.damage; }
    else if (dry > cold * 0.6) { reason = c.w.eco.dry ? '가물어 작물이 더디게 자라서' : '땅이 말라 작물이 더디게 자라서'; cause = m.marks.drought; }
    else { reason = '추워서 작물이 더디게 자라서'; cause = c.w.weather.seq || undefined; }
  } else { reason = '창고에 채소가 넉넉해서'; cause = m.marks.harvest; }
  m.told.price = now;
  m.told.seq = log(c, 'price', 'market', 'farm', change > 0 ? '채소값 오름' : '채소값 내림', reason, { cause: cause ?? null, data: { price: now, before, percent: Math.round(change * 100) } });
}

/** 근무를 바꾼다. 줄면 일하던 사람은 다른 벌이를 찾기 시작한다 */
export function cutHours(c: Context, shop: Shop, who: string, level: number, why: string, mark: Record<string, boolean>): void {
  const { w, t } = c, m = w.market, less = level > m.cut[shop].level;
  if (level < 0 || level > 2) return;
  const seq = log(c, 'hours', who, shop, less ? '근무 줄어듦' : '근무 늘어남', why || (less ? `${josa.i(shop === 'cafe' ? '카페' : '빵집')} 번 돈으로 급여를 대기 어려워서` : '가게 형편이 나아져서'),
    { cause: m.marks[`${less ? 'up' : 'down'}:${shop}`] ?? null, data: { level, till: m.till[shop], ...mark } });
  m.cut[shop] = { level, at: t, seq };
  if (less && !m.side[who]) m.side[who] = { hired: false, seq };
  if (!level && m.side[who]) {
    if (m.side[who]!.hired) log(c, 'hired', who, shop, '부업을 그만둠', '원래 일이 돌아와서', { cause: seq });
    delete m.side[who];
  }
}

/** 월요일마다 가게의 남는 돈은 옆 마을에 사는 주인에게 가고, 마을 금고가 비면 현에서 보조금이 온다 */
export function weeklyMarket(c: Context): void {
  const m = c.w.market;
  for (const shop of SHOPS) { const extra = m.till[shop] - 80000; if (extra > 0) { toOutside(m, draw(m, shop, extra)); m.book[shop].till -= extra; } }
  if (m.till.town < 40000) {
    m.till.town += 200000; m.flow.in += 200000;
    log(c, 'grant', 'town', '', '구청 보조금', '마을 금고가 비어 감', { data: { income: 200000 } });
  }
}

/** 줄어든 근무 시간. 정오 가까운 때를 남긴다 */
export const SHORT: Record<Shop, [number, number][]> = { cafe: [[9, 18], [10, 16], [11, 15]], bakery: [[5, 13.5], [5, 11], [5, 9.5]] };
