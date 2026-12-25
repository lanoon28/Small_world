// 사람과 자리를 나눈다. 누가 떠나면 그 일이 비고, 나중에 온 사람이나 자란 아이가 이어받는다. 나이와 집, 가족도 여기서 읽는다.
import type { Shop } from './economy.ts';
import type { Kin } from './kin.ts';
import { byId, type Block, type Resident } from './residents.ts';
import { DAY } from './time.ts';
import { bondKey, now, type World } from './types.ts';

/** 타고난 그 사람. 표에 있거나, 마을에서 태어났다 */
export const info = (w: World, id: string): Resident => w.kin?.folk[id] ?? byId[id]!;
/** 자리의 이름은 처음 그 일을 하던 사람의 이름이다. 맡은 자리가 없으면 free:로 시작한다 */
export const roleOf = (w: World, id: string): string => w.town?.roles[id] ?? (w.kin?.folk[id] ? `free:${id}` : id);
/** 지금 그 자리에 있는 사람 */
export const holder = (w: World, role: string): string | null => w.people.find((p) => roleOf(w, p.id) === role)?.id ?? null;

export const CREW: Record<Shop, string> = { cafe: 'aoi', bakery: 'mio' };
export const SHOPS = ['cafe', 'bakery'] as const;
const SHOP_OF: Record<string, Shop> = { aoi: 'cafe', mio: 'bakery' };
export const shopOf = (w: World, id: string): Shop | undefined => SHOP_OF[roleOf(w, id)];
/** 맡은 가게가 문을 닫아 일이 없는지 */
export const jobless = (w: World, id: string): boolean => { const shop = shopOf(w, id); return shop !== undefined && w.market?.shut[shop] != null; };

// ── 나이 ──
/** 사람은 한 달(30일)에 한 살씩 먹는다 */
export const YEAR = 30 * DAY;
export const ADULT = 18;
export const ageOf = (w: World, id: string): number => (w.kin?.born[id] === undefined ? 30 : Math.floor((now(w) - w.kin.born[id]!) / YEAR));
export const grown = (w: World, id: string): boolean => ageOf(w, id) >= ADULT;
export const adults = (w: World): World['people'] => w.people.filter((p) => grown(w, p.id));

// ── 가족 ──
const kinOf = (w: World): Kin => w.kin;
export const loveOf = (w: World, id: string): { other: string; key: string; love: Kin['love'][string] } | null => {
  for (const [key, love] of Object.entries(kinOf(w).love)) { const [a, b] = key.split('|') as [string, string]; if (a === id || b === id) return { other: a === id ? b : a, key, love }; }
  return null;
};
export const spouseOf = (w: World, id: string): string | null => { const l = loveOf(w, id); return l?.love.wed != null ? l.other : null; };
/** 길을 떠나 마을에 없는 사람인지 */
export const away = (w: World, id: string): boolean => w.land?.trip?.who === id && w.land.trip.out;
const alive = (w: World, id: string): boolean => w.people.some((p) => p.id === id);
export const childrenOf = (w: World, id: string): string[] => w.people.filter((p) => kinOf(w).parents[p.id]?.includes(id)).map((p) => p.id);
/** 아이를 돌보는 어른. 부모가 없으면 맡아 키우는 사람 */
export function guardianOf(w: World, id: string): string | null {
  const k = kinOf(w), list = [...(k.parents[id] ?? []), ...(k.ward[id] ? [k.ward[id]!] : [])].filter((x) => alive(w, x));
  return list.find((x) => homeOf(w, x) === homeOf(w, id)) ?? list[0] ?? null;
}
const before = (w: World, id: string): string[] => { const p = kinOf(w).parents[id] ?? []; return [...p, ...p.flatMap((x) => kinOf(w).parents[x] ?? [])]; };
/** 부모, 형제, 조부모, 사촌이면 피붙이다 */
export const related = (w: World, a: string, b: string): boolean => { const x = [a, ...before(w, a)], y = [b, ...before(w, b)]; return x.some((id) => y.includes(id)); };
export const isFamily = (w: World, a: string, b: string): boolean => spouseOf(w, a) === b || related(w, a, b) || kinOf(w).ward[a] === b || kinOf(w).ward[b] === a;
export const homeOf = (w: World, id: string): string => kinOf(w)?.home[id] ?? byId[roleOf(w, id)]?.home ?? 'apartment';
/** 한집에 살며 살림을 함께하는 어른들 */
export const household = (w: World, id: string): string[] => adults(w).filter((p) => p.id === id || (homeOf(w, p.id) === homeOf(w, id) && isFamily(w, p.id, id))).map((p) => p.id);
export const bondOf = (w: World, a: string, b: string): number => w.bonds[bondKey(a, b)] ?? 0;

// ── 지금의 그 사람 ──
const SCHOOL: Block[] = [{ place: 'library', start: 9.5, end: 14, activity: '공부', reason: '마을 아이들은 도서관에서 배운다' }];
const HARBOR: Block[] = [{ place: 'harbor', start: 9, end: 16, activity: '어협 일', reason: '맡은 자리가 없어 어협에서 일한다' }];
type Shape = Partial<Resident>;
const none: Shape = { blocks: [], wage: 0, off: 0, freelance: undefined, staffMeal: undefined, overtime: undefined };
function shapeOf(w: World, id: string, role: string): [string, Shape] {
  const age = ageOf(w, id), post = byId[role];
  if (age < 3) return ['baby', { ...none, job: '아기', wake: 7, sleep: 11 }];
  if (age < 6) return ['small', { ...none, job: '어린아이', wake: 7.5, sleep: 10.5 }];
  if (age < 15) return ['child', { ...none, job: '학생', blocks: SCHOOL, wake: 7.5, sleep: 9.5 }];
  if (age < ADULT) return ['teen', { ...none, job: '학생', blocks: SCHOOL, wake: 7.5, sleep: 8 }];
  if (post) {
    const { job, off, blocks, wage, wake, sleep, freelance, staffMeal, overtime } = post, idle = jobless(w, id) ? (w.market.side[id]?.hired ? 'side' : 'none') : '';
    return [`post${idle}`, { job, off, blocks, wage, wake, sleep, freelance, staffMeal, overtime, ...(idle ? { job: idle === 'side' ? '어협 일꾼' : '일자리를 찾는 사람', blocks: [], staffMeal: false, overtime: undefined } : {}) }];
  }
  const old = w.kin?.retired[id];
  return old ? [`old${old}`, { ...none, job: `은퇴한 ${old}`, wake: 7, sleep: 7.5 }] : ['free', { ...none, job: '어협 일꾼', blocks: HARBOR, wage: 900, wake: 7.5, sleep: 7.5 }];
}
const made = new Map<string, { base: Resident; r: Resident }>();
/** 지금의 집과 일까지 합친 그 사람 */
export function self(w: World, id: string): Resident {
  const base = info(w, id), role = roleOf(w, id), home = homeOf(w, id), [kind, shape] = shapeOf(w, id, role);
  if (role === id && home === base.home && kind === 'post') return base;
  const key = `${id}|${role}|${kind}|${home}`, known = made.get(key);
  if (known?.base === base) return known.r;
  const r: Resident = { ...base, ...shape, role, home };
  made.set(key, { base, r });
  return r;
}
