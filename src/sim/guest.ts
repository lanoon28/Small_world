// 주민 모드: 화면 앞의 사람이 직접 걸어 다닌다. 모든 행동은 입력으로 들어오고 같은 규칙과 돈을 쓴다.
import { closer } from './closer.ts';
import { chase, plantable, raiders } from './eco.ts';
import { draw, receive } from './economy.ts';
import * as josa from './josa.ts';
import { cost, places, routeToCell, W, H } from './map.ts';
import { random } from './rng.ts';
import { away, holder } from './roles.ts';
import { civilDay, HOUR, secondOfDay } from './time.ts';
import { ready } from './town.ts';
import { bondKey, log, type Context, type World } from './types.ts';
import { isDark } from './weather.ts';

export const YOU = 'you';
export type Guest = {
  /** 지금 마을에 나와 있는지 */
  here: boolean; leaving: boolean; name: string;
  x: number; y: number; nx: number; ny: number; stepStart: number; stepEnd: number;
  /** 향하는 칸과, 그곳이 이름 있는 장소면 그 이름 */
  goal: number | null; to: string | null; place: string | null;
  act: { id: string; begun: number; until: number } | null;
  money: number; bag: { fish: number; veg: number; flower: number };
  /** 집에 들인 물건 */
  home: string[];
  touched: number;
  /** 선물한 날과 마지막으로 말을 건 시각 */
  gave: Record<string, number>; spoke: Record<string, number>;
};
export type GuestInput = { kind: 'guest'; do: 'come' | 'leave' | 'go' | 'visit' | 'act' | 'buy' | 'give' | 'say'; name?: string; x?: number; y?: number; id?: string; to?: string };

export const HOME = 'empty-1';
export const GOODS: Record<string, { name: string; cost: number; shop: string }> = {
  chair: { name: '나무 의자', cost: 3200, shop: 'workshop' }, shelf: { name: '책장', cost: 5800, shop: 'workshop' }, table: { name: '낮은 탁자', cost: 4500, shop: 'workshop' },
  radio: { name: '낡은 라디오', cost: 4800, shop: 'records' }, poster: { name: '바다 포스터', cost: 900, shop: 'records' },
  plant: { name: '작은 화분', cost: 700, shop: 'flowers' }, photo: { name: '나래의 사진', cost: 2600, shop: 'gallery' }, painting: { name: '유나의 그림', cost: 4200, shop: 'gallery' },
};
const GIFT: Record<string, { name: string; love: string[] }> = { fish: { name: '생선', love: ['mio', 'aoi', 'kai', 'riko'] }, veg: { name: '채소', love: ['mio', 'haru', 'shun', 'taku'] }, flower: { name: '꽃', love: ['hina', 'yuna', 'sora', 'mei', 'yui'] } };

type Act = { id: string; label: string; at: string[]; minutes: number; can?: (w: World, g: Guest, t: number) => string | null };
const lit = (t: number) => (isDark(t) ? '어두워서 할 수 없다' : null);
const staffed = (w: World, place: string, role: string) => (w.people.some((p) => p.id === holder(w, role) && p.place === place && !p.goal && p.action?.kind === 'work' && p.action.begun !== null) ? null : '문이 닫혀 있다');
const afford = (g: Guest, n: number) => (g.money >= n ? null : '돈이 모자라다');
const ACTS: Act[] = [
  { id: 'fish', label: '낚시하기', at: ['pier', 'beach', 'island'], minutes: 2, can: (w, g) => (w.weather.kind === 'storm' ? '파도가 높아 할 수 없다' : g.bag.fish >= 10 ? '생선이 가득하다' : null) },
  { id: 'sell', label: '생선 팔기', at: ['harbor'], minutes: 1, can: (_, g) => (g.bag.fish ? null : '팔 생선이 없다') },
  { id: 'farm', label: '밭일 돕기', at: ['farm', 'garden'], minutes: 5, can: (_, __, t) => lit(t) },
  { id: 'chase', label: '토끼 쫓기', at: ['farm'], minutes: 1, can: (w) => (raiders(w.eco).length ? null : '밭에 토끼가 없다') },
  { id: 'pick', label: '꽃 꺾기', at: ['flowers'], minutes: 1, can: (w, g) => (g.bag.flower >= 5 ? '꽃이 가득하다' : w.eco.flowers.length > 60 ? null : '꽃이 너무 적다') },
  { id: 'plant', label: '꽃 심기', at: ['flowers'], minutes: 2, can: (w, _, t) => (plantable(w.eco).length ? lit(t) : '빈자리가 없다') },
  { id: 'cafe', label: '카페 일 돕기', at: ['cafe'], minutes: 10, can: (w) => staffed(w, 'cafe', 'aoi') },
  { id: 'bakery', label: '빵집 일 돕기', at: ['bakery'], minutes: 10, can: (w) => staffed(w, 'bakery', 'mio') },
  { id: 'eat', label: '사 먹기', at: ['cafe', 'bakery'], minutes: 5, can: (w, g) => staffed(w, g.place!, g.place === 'cafe' ? 'aoi' : 'mio') ?? afford(g, w.market.menu[g.place as 'cafe']) },
  { id: 'bath', label: '목욕하기', at: ['bath'], minutes: 5, can: (_, g, t) => { const h = secondOfDay(t) / HOUR; return h >= 15 && h < 21 ? afford(g, 300) : '오후 3시부터 9시까지 연다'; } },
];

/** 지금 자리에서 할 수 있는 일. why가 있으면 지금은 안 된다 */
export function acts(w: World, t: number): { id: string; label: string; why: string | null; minutes: number }[] {
  const g = w.guest;
  if (!g?.here || g.goal !== null || !g.place) return [];
  return ACTS.filter((a) => a.at.includes(g.place!)).map((a) => ({ id: a.id, label: a.label, why: a.can?.(w, g, t) ?? null, minutes: a.minutes }));
}
export const goodsAt = (g: Guest) => Object.entries(GOODS).filter(([, x]) => x.shop === g.place && g.goal === null).map(([id, x]) => ({ id, ...x }));

/** 말을 걸거나 선물할 수 있을 만큼 가까운지 */
export function nearby(w: World, id: string): boolean {
  const g = w.guest, p = w.people.find((q) => q.id === id);
  if (!g?.here || !p || away(w, id) || p.action?.kind === 'sleep' && !p.goal) return false;
  const inside = (place: string | null) => place !== null && places[place]!.building !== undefined;
  if (inside(g.place) && g.goal === null) return !p.goal && p.place === g.place;
  if (!p.goal && inside(p.place)) return false;
  return Math.max(Math.abs(p.x - g.x), Math.abs(p.y - g.y)) <= 3;
}

/** 할 수 없는 까닭. 할 수 있으면 null */
export function refuse(w: World, i: GuestInput, t: number): string | null {
  const g = w.guest;
  if (i.do === 'come') return /^[가-힣a-zA-Z0-9]{1,8}$/.test(i.name ?? '') ? (g?.here && !g.leaving ? '이미 마을에 있다' : null) : '이름은 한글, 영문, 숫자로 여덟 글자까지 쓸 수 있다';
  if (!g?.here || g.leaving) return '마을에 나와 있지 않다';
  switch (i.do) {
    case 'leave': return null;
    case 'go': {
      const { x, y } = i;
      if (!Number.isInteger(x) || !Number.isInteger(y) || x! < 0 || y! < 0 || x! >= W || y! >= H || !cost[y! * W + x!]) return '갈 수 없는 곳이다';
      return closed(w, x!, y!) ? '아직 갈 길이 없다' : null;
    }
    case 'visit': { const p = Object.hasOwn(places, i.to ?? '') ? places[i.to!]! : null; return !p || !ready(w, p.id) || closed(w, p.x, p.y) ? '아직 갈 수 없는 곳이다' : null; }
    case 'act': { const a = acts(w, t).find((x) => x.id === i.id); return a ? g.act ? '하던 일이 끝나야 한다' : a.why : '여기서는 할 수 없다'; }
    case 'buy': { const x = goodsAt(g).find((y) => y.id === i.id); return !x ? '여기서는 팔지 않는다' : g.home.includes(x.id) ? '이미 집에 있다' : afford(g, x.cost); }
    case 'give': {
      if (!Object.hasOwn(GIFT, i.id ?? '') || !g.bag[i.id as 'fish']) return '가진 것이 없다';
      return !nearby(w, i.to ?? '') ? '가까이 있지 않다' : g.gave[i.to!] === civilDay(t) ? '오늘은 이미 선물했다' : null;
    }
    case 'say': return nearby(w, i.to ?? '') ? null : '가까이 있지 않다';
  }
}
/** 다리나 뱃길이 놓이기 전에는 막힌 땅 */
const closed = (w: World, x: number, y: number): boolean => (y > 34 && x > 30 ? w.town.built.ferry === undefined : x > 43 && w.town.built.bridge === undefined);

const befriend = (w: World, id: string, by: number): number => { const key = bondKey(id, YOU); return (w.bonds[key] = closer(w.bonds[key] ?? 0, by)); };

export function guestInput(c: Context, i: GuestInput): boolean {
  const { w, t } = c;
  if (refuse(w, i, t) !== null) return false;
  if (i.do === 'come') {
    if (!w.guest) {
      const at = places['station-front']!;
      w.guest = { here: true, leaving: false, name: i.name!, x: at.x, y: at.y, nx: at.x, ny: at.y, stepStart: 0, stepEnd: 0, goal: null, to: null, place: 'station-front', act: null, money: 10000, bag: { fish: 0, veg: 0, flower: 0 }, home: [], touched: t, gave: {}, spoke: {} };
      w.market.flow.in += 10000;
      log(c, 'did', YOU, 'station-front', '기차에서 내림', '마을에 머물러 옴');
    } else {
      const g = w.guest;
      if (!g.here) log(c, 'did', YOU, g.place ?? HOME, '집을 나섬', '');
      Object.assign(g, { here: true, name: i.name!, touched: t, ...(g.leaving ? { leaving: false, goal: null, to: null } : {}) });
    }
    return true;
  }
  const g = w.guest!;
  g.touched = t;
  const move = (cell: number, to: string | null) => { g.act = null; g.goal = cell; g.to = to; };
  switch (i.do) {
    case 'leave': g.leaving = true; move(places[HOME]!.y * W + places[HOME]!.x, HOME); break;
    case 'go': move(i.y! * W + i.x!, null); break;
    case 'visit': move(places[i.to!]!.y * W + places[i.to!]!.x, i.to!); break;
    case 'act': g.act = { id: i.id!, begun: t, until: t + ACTS.find((a) => a.id === i.id)!.minutes * 60 }; break;
    case 'buy': {
      const x = GOODS[i.id!]!;
      g.money -= x.cost; receive(w.market, g.place!, 'buy', x.cost); g.home.push(i.id!);
      log(c, 'did', YOU, g.place!, `${josa.eul(x.name)} 집에 들임`, '', { data: { spent: x.cost } });
      break;
    }
    case 'give': {
      const what = i.id as 'fish', bond = befriend(w, i.to!, GIFT[what]!.love.includes(i.to!) ? 9 : 5);
      g.bag[what]--; g.gave[i.to!] = civilDay(t);
      log(c, 'gift', YOU, g.place ?? 'plaza', GIFT[what]!.name, '', { other: i.to!, data: { bond } });
      break;
    }
    case 'say': {
      const first = g.spoke[i.to!] === undefined;
      if (first || t - g.spoke[i.to!]! > 3 * HOUR) befriend(w, i.to!, 2);
      g.spoke[i.to!] = t;
      const p = w.people.find((q) => q.id === i.to)!;
      p.lonely = Math.max(0, p.lonely - 10);
      log(c, 'chat', YOU, p.goal ? 'plaza' : p.place, '말을 건넴', '', { other: i.to!, data: { bond: w.bonds[bondKey(i.to!, YOU)] ?? 0, first } });
    }
  }
  return true;
}

export function walkGuest(c: Context, g: Guest): void {
  if (!g.here || (g.goal === null && !g.stepEnd)) return;
  const { t } = c;
  if (g.stepEnd) {
    if (t < g.stepEnd) return;
    g.x = g.nx; g.y = g.ny; g.stepStart = 0; g.stepEnd = 0;
  }
  if (g.goal === null) return;
  const here = g.y * W + g.x;
  if (here === g.goal) {
    const spot = g.to ?? Object.values(places).find((p) => p.outdoor && !p.id.startsWith('lot-') && Math.max(Math.abs(p.x - g.x), Math.abs(p.y - g.y)) <= 2 && ready(c.w, p.id))?.id ?? null;
    g.place = spot; g.goal = null; g.to = null;
    if (g.leaving) { g.here = false; g.leaving = false; log(c, 'did', YOU, HOME, '집으로 돌아감', ''); }
    return;
  }
  const next = routeToCell(g.goal).next[here]!;
  if (next < 0) { g.goal = null; g.to = null; return; }
  g.place = null;
  g.nx = next % W; g.ny = Math.floor(next / W);
  g.stepStart = t; g.stepEnd = t + Math.max(2, Math.ceil(cost[next]! / 2)); // 뛰어다닌다
}

/** 1분에 한 번. 하던 일을 끝내고, 오래 자리를 비우면 집으로 돌아간다 */
export function stepGuest(c: Context, g: Guest): void {
  if (!g.here) return;
  const { t } = c;
  if (g.act && t >= g.act.until) { const { id } = g.act; g.act = null; complete(c, g, id); }
  if (!g.leaving && !g.act && t - g.touched > 20 * 60) { g.leaving = true; g.goal = places[HOME]!.y * W + places[HOME]!.x; g.to = HOME; }
}

function complete(c: Context, g: Guest, id: string): void {
  const { w, t } = c, m = w.market, place = g.place ?? 'plaza', roll = () => random(w.rng, w.seed, 'guest');
  // 그사이 문을 닫거나 토끼가 달아났을 수 있다
  const why = ACTS.find((a) => a.id === id)!.can?.(w, g, t) ?? null;
  const say = (activity: string, reason = '', data: Record<string, number> | null = null) => log(c, 'did', YOU, place, activity, reason, { data });
  if (why) { say('하던 일을 그만둠', why); return; }
  const with_ = (role: string) => { const who = holder(w, role); if (who && nearby(w, who)) befriend(w, who, 3); };
  switch (id) {
    case 'fish': { const got = roll() < (w.weather.kind === 'rain' ? 0.7 : 0.5); if (got) g.bag.fish++; say(got ? '생선 한 마리를 낚음' : '아무것도 낚지 못함'); break; }
    case 'sell': { const n = g.bag.fish, income = n * 320; g.bag.fish = 0; g.money += income; m.flow.in += income; say(`생선 ${n}마리를 팜`, '', { earned: income }); break; }
    case 'farm': {
      const key = place === 'farm' ? 'crop' : 'garden', store = place === 'farm' ? 'farm' : 'garden';
      m[key] = m[key].map((x) => Math.min(1000, x + 4)); if (place === 'farm') m.tended = t;
      const share = m.stock[store] >= 1 ? 1 : 0; m.stock[store] = Math.round((m.stock[store] - share) * 10) / 10; g.bag.veg += share;
      with_(place === 'farm' ? 'sora' : 'taku');
      say('밭일을 도움', share ? '채소 한 묶음을 얻음' : ''); break;
    }
    case 'chase': { const n = chase(w.eco, () => roll()); w.eco.raid = civilDay(t); with_('sora'); say(`밭에서 토끼 ${n}마리를 쫓아냄`); break; }
    case 'pick': { const k = w.eco.flowers.findIndex((f) => { const x = f.c % 44, y = (f.c - x) / 44; return Math.max(Math.abs(x - places.flowers!.x), Math.abs(y - places.flowers!.y)) <= 4; }); if (k < 0) { say('꺾을 꽃을 찾지 못함'); break; } w.eco.flowers.splice(k, 1); g.bag.flower++; say('꽃 한 송이를 꺾음'); break; }
    case 'plant': {
      const free = plantable(w.eco), k = free[Math.floor(roll() * free.length)]!, r2 = (n: number) => Math.round(n * 100) / 100;
      w.eco.flowers.push({ c: k, e: 0.5, n: 0.2, g: [r2(roll()), r2(Math.max(0, Math.min(1, w.eco.warm / 32 + 0.05))), 0.6], p: null, born: t });
      with_('hina'); say('꽃을 심음'); break;
    }
    case 'cafe': case 'bakery': { const earned = draw(m, id, 200); g.money += earned; with_(id === 'cafe' ? 'aoi' : 'mio'); say(`${josa.eul(id === 'cafe' ? '카페 일' : '빵집 일')} 도움`, '', { earned }); break; }
    case 'eat': { const spent = m.menu[place as 'cafe']; g.money -= spent; receive(m, place, 'eat', spent); with_(place === 'cafe' ? 'aoi' : 'mio'); say(place === 'cafe' ? '따뜻한 한 끼를 먹음' : '갓 구운 빵을 먹음', '', { spent }); break; }
    case 'bath': g.money -= 300; receive(m, 'bath', 'leisure', 300); say('목욕을 함', '', { spent: 300 });
  }
}
