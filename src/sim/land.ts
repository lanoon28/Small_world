// 스스로 넓어지는 세계: 탐험, 이름 짓기, 이주, 멀리 있는 정착지의 살림. 가 보지 않은 땅은 만들지 않는다.
import { removePerson, cancelPlans, cool } from './decisions.ts';
import { childOf, stranger, freeNames } from './folk.ts';
import * as josa from './josa.ts';
import { barred } from './woe.ts';
import { customs, has, WAYS, type Custom } from './laws.ts';
import { hazard, setAge, sicken, vacancy } from './kin.ts';
import { newPerson } from './life.ts';
import { places } from './map.ts';
import { pose } from './pose.ts';
import { byId } from './residents.ts';
import { random } from './rng.ts';
import { ADULT, adults, ageOf,  childrenOf, grown, guardianOf, household, homeOf, info, isFamily, jobless, loveOf, roleOf, self, spouseOf } from './roles.ts';
import { bearing, KIND, namesFor, survey, type Survey } from './terra.ts';
import { civilDay, DAY, HOUR, midnightOf, monthOf, weekday } from './time.ts';
import { bondKey, log, type Context, type Person, type Question, type World } from './types.ts';
import { won } from './won.ts';

export type Settler = { id: string; since: number; money: number; friend: string | null };
export type Region = {
  id: string; x: number; y: number; name: string;
  found: { by: string; at: number; seq: number };
  /** 처음 자리 잡은 사람과 때. 아무도 산 적이 없으면 null */
  first: { by: string; at: number } | null;
  /** 모두 떠나 비게 된 때 */
  empty: number | null;
  people: Settler[];
  food: number; wood: number;
  /** 남아 있는 나무 0~100 */
  trees: number;
  fields: number; built: string[]; work: number;
  /** 다음 한 주의 일 */
  plan: string; seq: number;
  /** 먹을 것이 모자란 날이 이어진 수 */
  hungry: number;
  /** 그곳 사람들이 만든 풍습 */
  customs?: (Custom & { by: string; at: number; seq: number })[];
};
export type Land = {
  found: Region[];
  /** 지금 길을 나섰거나 나설 사람 */
  trip: { who: string; x: number; y: number; at: number; out: boolean; back: number; seq: number; reason: string; thought: boolean } | null;
  asked: Record<string, number>;
};
export const createLand = (): Land => ({ found: [], trip: null, asked: {} });

const roll = (w: World): number => random(w.rng, w.seed, 'land');
const find = (w: World, id: string): Person | undefined => w.people.find((p) => p.id === id);
const nm = (w: World, id: string): string => info(w, id).name;
const region = (w: World, id: string): Region | undefined => w.land.found.find((r) => r.id === id);
export const regionOf = (w: World, who: string): Region | undefined => w.land.found.find((r) => r.people.some((s) => s.id === who));
/** 길을 떠나 마을에 없는 사람인지 */
export const look = (w: World, r: { x: number; y: number }): Survey => survey(w.seed, r.x, r.y);
const far = (r: { x: number; y: number }): number => Math.abs(r.x) + Math.abs(r.y);
const every = (w: World, key: string, days: number, t: number): boolean => { if (t - (w.land.asked[key] ?? -1e12) < days * DAY - HOUR) return false; w.land.asked[key] = t; return true; };
const mark = (q: { thought: boolean }): { thought?: true } => (q.thought ? { thought: true } : {});

/** 아는 땅과 맞닿은, 아직 가 보지 않은 좌표 */
export function frontier(w: World): { x: number; y: number }[] {
  const known = new Set(['0,0', ...w.land.found.map((r) => `${r.x},${r.y}`)]), out = new Map<string, { x: number; y: number }>();
  for (const k of known) { const [x, y] = k.split(',').map(Number) as [number, number]; for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) { const n = `${x + dx},${y + dy}`; if (!known.has(n) && Math.abs(x + dx) <= 6 && Math.abs(y + dy) <= 6) out.set(n, { x: x + dx, y: y + dy }); } }
  return [...out.values()];
}
const daysTo = (r: { x: number; y: number }): number => Math.min(6, far(r) + 1);

// ── 저녁 7시 ──
export function landEvening(c: Context): void {
  const { w, t } = c, day = weekday(civilDay(t));
  if (day === 3) dream(c);
  if (day === 5) move(c);
  if (day === 6) for (const r of w.land.found) if (r.people.length) council(c, r);
}

/** 가 보지 않은 곳이 궁금한 사람에게 묻는다 */
function dream(c: Context): void {
  const { w, t } = c, l = w.land;
  if (l.trip || !every(w, 'dream', 20 + l.found.length * 2, t)) return;
  const spots = frontier(w), who = adults(w).filter((p) => ageOf(w, p.id) <= 65 && p.money >= 30000 && !w.kin.ill[p.id] && !w.kin.care[p.id] && !w.town.going[p.id] && !childrenOf(w, p.id).some((x) => ageOf(w, x) < 6) && !w.kin.rites.some((r) => r.who.includes(p.id)) && t - (l.asked[`dream:${p.id}`] ?? -1e12) > 60 * DAY)
    .map((p) => ({ p, s: random({}, w.seed, `curious:${p.id}`) + p.boredom / 200 + (w.town.strain[p.id] ?? 0) / 40 + roll(w) * 0.5 })).sort((a, b) => b.s - a.s)[0]?.p;
  if (!who || !spots.length) return;
  l.asked[`dream:${who.id}`] = t;
  const pick = Array.from({ length: Math.min(3, spots.length) }, () => spots.splice(Math.floor(roll(w) * spots.length), 1)[0]!), near = (s: { x: number; y: number }) => w.land.found.find((r) => Math.abs(r.x - s.x) + Math.abs(r.y - s.y) === 1);
  const label = (s: { x: number; y: number }) => { const n = near(s), n0 = far(s) === 1 ? '마을에서' : n ? `${n.name}에서` : '마을에서', b = n && far(s) > 1 ? bearing(s.x - n.x, s.y - n.y) : bearing(s.x, s.y); return `${n0} ${b}으로 더 가 보기 (${daysTo(s)}일, ${won(daysTo(s) * 4000)})`; };
  pose(c, {
    who: who.id, kind: 'explore', ref: t, place: homeOf(w, who.id), minutes: 60, fallback: random({}, w.seed, `curious:${who.id}`) > 0.45 ? `${pick[0]!.x},${pick[0]!.y}` : 'home',
    options: [...pick.map((s) => ({ id: `${s.x},${s.y}`, label: label(s) })), { id: 'home', label: '이번에는 가지 않기' }],
    facts: [w.land.found.length ? `지금까지 마을 사람들이 찾아낸 곳은 ${w.land.found.slice(-4).map((r) => `${bearing(r.x, r.y)}의 ${r.name}(${KIND[look(w, r).kind]})`).join(', ')}이다.` : '마을 바깥에 무엇이 있는지 아는 사람이 아무도 없다. 북쪽은 산, 남쪽은 바다다.', '가 보지 않은 곳에 처음 다녀오면 그곳의 이름을 지을 수 있다.', `떠난다면 내일 아침에 떠난다. 그동안 일을 쉰다. 험한 곳에서는 다치거나 앓아누울 수도 있다. 지갑에는 ${won(who.money)}이 있다.`,
      ...(l.asked[`went:${who.id}`] ? ['나는 전에도 먼 길을 다녀온 적이 있다.'] : [])],
  });
}

/** 살 곳이나 일이 마땅치 않은 사람에게 옮겨 갈지 묻는다 */
function move(c: Context): void {
  const { w, t } = c, spots = w.land.found.filter((r) => look(w, r).livable && (r.empty === null || t - r.empty > 60 * DAY) && r.people.length < rooms(r));
  if (!spots.length || adults(w).length < 8 || !every(w, 'move', 6, t)) return;
  const press = (p: Person): { n: number; why: string[] } => {
    const id = p.id, why: string[] = [], up = w.kin.parents[id]?.some((x) => find(w, x) && homeOf(w, x) === homeOf(w, id)); let n = 0;
    if (!byId[roleOf(w, id)] && !w.kin.retired[id]) { n += 0.45; why.push('마을에 맡은 일자리가 없어 수협 일을 거들며 산다.'); }
    if (jobless(w, id)) { n += 0.5; why.push('맡았던 가게가 문을 닫았다.'); }
    if (up) { n += 0.25; why.push('다 자랐지만 아직 부모 집에 산다.'); }
    if (homeOf(w, id) === 'apartment') { n += 0.12; why.push('해변 연립의 방 한 칸에 산다.'); }
    if ((w.town.strain[id] ?? 0) > 4) { n += 0.2; why.push('요즘 마음이 힘들다.'); }
    const there = spots.flatMap((r) => r.people.filter((s) => s.friend === id || isFamily(w, s.id, id)).map((s) => ({ s, r })))[0];
    if (there) { n += 0.35; why.push(`${there.r.name}에 먼저 간 ${josa.i(nm(w, there.s.id))} 놀러 오라고 한다.`); }
    if (w.land.found.some((r) => r.found.by === id && spots.includes(r))) { n += 0.3; why.push('내가 찾아낸 곳이다.'); }
    const love = loveOf(w, id); if (love && love.love.wed === null && find(w, love.other)) { n -= 0.3; why.push(`사귀는 사람인 ${josa.i(nm(w, love.other))} 청사포에 산다. 혼자 옮겨 가면 헤어지게 된다.`); }
    return { n, why };
  };
  const one = adults(w).filter((p) => ageOf(w, p.id) < 62 && p.money >= 45000 && !w.kin.ill[p.id] && !w.town.going[p.id] && w.land.trip?.who !== p.id && !w.kin.due.some((d) => d.a === p.id || d.b === p.id) && !w.kin.rites.some((r) => r.who.includes(p.id)) && t - (w.land.asked[`move:${p.id}`] ?? -1e12) > 60 * DAY)
    .map((p) => ({ p, ...press(p) })).map((x) => ({ ...x, s: x.n + random({}, w.seed, `curious:${x.p.id}`) * 0.3 + roll(w) * 0.2 })).sort((a, b) => b.s - a.s)[0];
  if (!one) return;
  const p = one.p, id = p.id, mate = spouseOf(w, id), kids = childrenOf(w, id).filter((x) => !grown(w, x)), live = [...spots].sort((a, b) => b.people.length - a.people.length || far(a) - far(b)).slice(0, 3);
  w.land.asked[`move:${id}`] = t;
  pose(c, {
    who: id, kind: 'settle', ref: t, place: homeOf(w, id), minutes: 60, fallback: one.n > 0.42 ? live[0]!.id : 'stay',
    options: [...live.map((r) => ({ id: r.id, label: r.people.length ? `${josa.ro(r.name)} 옮겨 가 먼저 간 이웃들과 살기` : `아무도 살지 않는 ${r.name}에 처음으로 자리 잡기` })), { id: 'stay', label: '청사포에 그대로 살기' }],
    facts: [...one.why, ...live.map((r) => `${r.name}: ${bearing(r.x, r.y)}으로 ${far(r)}일 거리의 ${KIND[look(w, r).kind]}.${pad(traits(look(w, r)))} ${r.people.length ? `지금 ${r.people.length}명이 산다. ${r.hungry > 3 ? '먹을 것이 모자라다고 한다.' : r.built.length > 3 ? '제법 마을 꼴을 갖추었다.' : '아직 집 몇 채뿐이다.'}` : '집도 밭도 없다.'}`),
      `옮기는 데 한 사람에 ${won(MOVE)}이 든다. 지갑에는 ${won(p.money)}이 있다. 지금 하는 일과 집은 내놓아야 한다.`, ...(mate || kids.length ? [`${[mate, ...kids].filter((x): x is string => !!x).map((x) => nm(w, x)).join(', ')}도 함께 가야 한다. 배우자가 싫다고 하면 가지 않는다.`] : [])],
  });
}
const MOVE = 30000;
const pad = (s: string): string => (s ? ` ${s}` : '');
export const traits = (s: Survey): string => [s.soil > 0.6 ? '흙이 기름지다.' : s.soil < 0.25 ? '흙이 메마르다.' : '', s.fish > 0.6 ? '물고기가 많다.' : '', s.wood > 0.5 ? '나무가 울창하다.' : s.wood < 0.1 ? '나무가 거의 없다.' : '', s.rough > 0.4 ? '땅이 험하다.' : '', s.water ? '' : '마실 물이 없다.'].filter(Boolean).join(' ');

// ── 답이 온 뒤 ──
export function resolveLand(c: Context, q: Question): void {
  const { w, t } = c, l = w.land;
  if (q.kind === 'explore') {
    const p = find(w, q.who);
    if (!p || q.answer === 'home' || l.trip || w.kin.ill[q.who]) return;
    const [x, y] = q.answer!.split(',').map(Number) as [number, number], cost = Math.min(p.money, daysTo({ x, y }) * 4000), at = midnightOf(civilDay(t) + 1) + 8 * HOUR;
    p.money -= cost; w.market.flow.out += cost;
    const seq = log(c, 'choice', q.who, homeOf(w, q.who), '먼 길을 나서기로 함', q.reason, { data: { cost, kind: 'trip', ...mark(q) } });
    l.trip = { who: q.who, x, y, at, out: false, back: 0, seq, reason: q.reason, thought: q.thought };
    cancelPlans(c, q.who, `${josa.i(nm(w, q.who))} 먼 길을 떠나서`, seq, at + (daysTo({ x, y }) + 1) * DAY);
  } else if (q.kind === 'christen') {
    const r = region(w, q.place);
    if (r) { r.name = q.options.find((o) => o.id === q.answer)!.label; log(c, 'named', q.who, r.id, r.name, q.reason, { cause: r.found.seq, data: { region: r.id, ...mark(q) } }); }
  } else if (q.kind === 'settle') {
    const r = region(w, q.answer!), p = find(w, q.who);
    const mate = spouseOf(w, q.who);
    if (!r || !p || [q.who, mate].some((x) => x && (w.town.going[x] || l.trip?.who === x || w.kin.due.some((d) => d.a === x || d.b === x)))) return;
    if (mate && !q.about) { // 부부는 둘 다 가겠다고 해야 간다
      pose(c, { who: mate, about: q.who, kind: 'settle', ref: t, place: homeOf(w, mate), minutes: 40, fallback: (w.bonds[bondKey(q.who, mate)] ?? 0) > 55 ? r.id : 'stay',
        options: [{ id: r.id, label: `함께 ${josa.ro(r.name)} 가서 살기` }, { id: 'stay', label: '청사포에 남자고 말하기' }],
        facts: [`${josa.i(nm(w, q.who))} ${josa.ro(r.name)} 옮겨 가 살자고 한다.${q.reason ? ` 까닭은 "${q.reason}"이다.` : ''}`, `${r.name}: ${KIND[look(w, r).kind]}.${pad(traits(look(w, r)))} ${r.people.length ? `지금 ${r.people.length}명이 산다.` : '아무도 살지 않는다.'}`, `나는 마을에서 ${self(w, mate).job}${jobless(w, mate) ? '였지만 지금은 일이 없다' : '로 산다'}. 지갑에는 ${won(find(w, mate)!.money)}이 있다.`] });
      return;
    }
    const crew = [q.who, ...(mate ? [mate] : [])], kids = w.people.filter((x) => !grown(w, x.id) && crew.includes(guardianOf(w, x.id) ?? '')).map((x) => x.id);
    const seq = log(c, 'choice', q.who, homeOf(w, q.who), `${josa.ro(r.name)} 옮겨 가기로 함`, q.reason, { ...(q.about ? { other: q.about } : {}), data: mark(q) });
    for (const id of [...crew, ...kids]) w.town.going[id] = { at: midnightOf(civilDay(t) + 1) + 8 * HOUR, seq, reason: q.reason || '새로운 곳에서 살아 보려고', to: r.id, ...(q.thought && id === q.who ? { thought: true as const } : {}) };
  } else if (q.kind === 'council') {
    const r = regionOf(w, q.who);
    if (!r) return;
    if (q.answer === 'leave') { abandon(c, r, q.reason, mark(q)); return; }
    if (q.answer !== r.plan) r.work = 0;
    r.plan = q.answer!;
    r.seq = log(c, 'council', q.who, r.id, PLAN[r.plan] ?? BUILD[r.plan]!.name, q.reason, { data: { region: r.id, plan: r.plan, ...mark(q) } });
  }
}

// ── 1분마다: 길을 나서고 돌아온다 ──
export const SET_OUT = '길 떠날 채비';
export function travel(c: Context): void {
  const { w, t } = c, trip = w.land.trip;
  if (!trip) return;
  const p = find(w, trip.who), a = p?.action;
  if (!p || w.town.going[trip.who]) { w.land.trip = null; return; }
  if (!trip.out) {
    if (w.kin.ill[p.id] || t > trip.at + 2 * DAY) { w.land.trip = null; return; }
    if (a?.activity !== SET_OUT || a.begun === null || p.goal || t < a.begun + 600) return;
    trip.out = true; trip.back = midnightOf(civilDay(t) + daysTo(trip)) + 16 * HOUR;
    trip.seq = log(c, 'explored', p.id, 'station-front', '먼 길을 나섬', trip.reason, { cause: trip.seq, data: { x: trip.x, y: trip.y, days: daysTo(trip), ...(trip.thought ? { thought: true } : {}) } });
    p.action = { kind: 'leisure', place: 'station-front', activity: '탐험', reason: trip.reason, minutes: 1e6, cap: null, cost: 0, paidFrom: null, promise: null, begun: t, until: null, seq: trip.seq, stops: 0 };
    return;
  }
  if (t < trip.back) return;
  w.land.trip = null; w.land.asked[`went:${p.id}`] = t;
  p.action = null; p.fatigue = 78; p.boredom = 5; p.hunger = 60; w.town.strain[p.id] = Math.max(0, (w.town.strain[p.id] ?? 0) - 4);
  const id = `r${trip.x},${trip.y}`, s = look(w, trip);
  if (!region(w, id)) {
    const seq = log(c, 'found', p.id, id, `${bearing(trip.x, trip.y)}의 ${KIND[s.kind]}`, traits(s), { cause: trip.seq, data: { region: id, x: trip.x, y: trip.y, kind: s.kind, livable: s.livable } });
    w.land.found.push({ id, x: trip.x, y: trip.y, name: `${bearing(trip.x, trip.y)} ${KIND[s.kind]}`, found: { by: p.id, at: t, seq }, first: null, empty: null, people: [], food: 0, wood: 0, trees: Math.round(s.wood * 100), fields: 0, built: [], work: 0, plan: 'food', seq, hungry: 0 });
    const list = namesFor(w.seed, trip.x, trip.y, new Set(w.land.found.map((r) => r.name)));
    pose(c, { who: p.id, kind: 'christen', ref: seq, place: id, minutes: 60, fallback: list[0]!, options: list.map((x) => ({ id: x, label: x })), facts: [`나는 아무도 가 본 적 없는 ${bearing(trip.x, trip.y)}의 ${josa.eul(KIND[s.kind])} 처음 보고 돌아왔다.${pad(traits(s))}`, `${s.livable ? '사람이 살 수 있을 만한 곳이다.' : '사람이 살기는 어려워 보인다.'} 지도에 적을 이름을 정한다.`] });
  }
  if (roll(w) < s.rough * 0.22 + (w.weather.kind === 'storm' ? 0.15 : 0)) sicken(c, p, roll(w) < 0.12);
}

// ── 옮겨 가기 ──
/** 역 앞에서 떠난 사람이 정착지에 닿는다. 마을 사람 표에서 빠지는 것과 저쪽에 드는 것이 한 번에 일어난다 */
export function resettle(c: Context, p: Person, trip: World['town']['going'][string]): void {
  const { w, t } = c, id = p.id, r = region(w, trip.to!)!, k = w.kin, love = loveOf(w, id), together = love && (w.town.going[love.other]?.to === r.id || r.people.some((s) => s.id === love.other)) ? love : null, ward = k.ward[id];
  const friend = w.people.filter((q) => q !== p && !w.town.going[q.id] && ageOf(w, q.id) >= 6).map((q) => ({ id: q.id, s: (w.bonds[bondKey(id, q.id)] ?? 0) + (isFamily(w, id, q.id) ? 60 : 0) })).sort((a, b) => b.s - a.s)[0];
  const fee = Math.min(p.money, grown(w, id) ? MOVE : 0), money = p.money - fee, age = ageOf(w, id);
  cancelPlans(c, id, `${josa.i(nm(w, id))} ${josa.ro(r.name)} 떠나서`, trip.seq);
  const seq = log(c, 'settled', id, r.id, `${josa.ro(r.name)} 옮겨 감`, trip.reason, { cause: trip.seq, data: { region: r.id, money: p.money, role: roleOf(w, id), age, ...(r.first ? {} : { pioneer: true }), ...(trip.thought ? { thought: true } : {}) } });
  w.market.flow.out += p.money;
  removePerson(c, p, { seq, how: 'moved', age }, !!together);
  if (together) k.love[together.key] = together.love;
  if (ward) k.ward[id] = ward;
  r.people.push({ id, since: t, money, friend: friend && friend.s >= 20 ? friend.id : null });
  if (!r.first) { r.first = { by: id, at: t }; r.food = 24; r.wood = 6; r.plan = 'well'; r.work = 0; }
  else if (grown(w, id)) r.food += 10; // 짐에 양식을 지고 온다
  r.empty = null;
  if (friend && friend.s >= 20) { const q = find(w, friend.id)!; q.lonely = Math.min(100, q.lonely + 25); log(c, 'farewell', q.id, 'station-front', '떠나는 이웃을 배웅함', '', { other: id, cause: seq, data: { bond: Math.round(friend.s) } }); }
}

// ── 멀리 있는 정착지: 하루에 한 번 셈한다 ──
export const BUILD: Record<string, { name: string; wood: number; work: number; why: string }> = {
  well: { name: '우물', wood: 4, work: 5, why: '물을 긷느라 버리는 시간이 준다' },
  field: { name: '밭', wood: 2, work: 7, why: '거두는 식량이 는다' },
  house: { name: '집', wood: 12, work: 12, why: '두 사람이 더 살 수 있다' },
  store: { name: '가게', wood: 18, work: 18, why: '먹을 것을 더 오래 쌓아 두고 바깥사람이 찾아온다' },
  link: { name: '정기선과 길', wood: 26, work: 28, why: '청사포와 사람과 물건이 오간다' },
  shrine: { name: '작은 사당', wood: 14, work: 16, why: '모여서 쉬고 비는 곳이 생긴다' },
};
export const PLAN: Record<string, string> = { food: '먹을 것 마련하기', wood: '나무 베기', plant: '나무 심기' };
const houses = (r: Region): number => r.built.filter((b) => b === 'house').length;
/** 살 수 있는 사람 수. 처음에는 임시 오두막 두 채 */
export const rooms = (r: Region): number => 4 + houses(r) * 2;
export const store = (r: Region): number => 60 + (r.built.includes('store') ? 120 : 0) + r.people.length * 12;
const crewOf = (w: World, r: Region): Settler[] => r.people.filter((s) => ageOf(w, s.id) >= 15 && ageOf(w, s.id) < 78);
export const eats = (w: World, r: Region): number => r.people.reduce((n, s) => n + (ageOf(w, s.id) < 12 ? 0.5 : 1), 0);
/** 어느 해에는 풍년이 들고 어느 해에는 흉년이 든다. 아흔 날마다, 곳마다 다르다 */
const luck = (w: World, r: Region, t: number): number => 0.45 + random({}, w.seed, `luck:${r.id}:${Math.floor(civilDay(t) / 90)}`) * 0.95;
/** 품 n으로 하루에 얻는 먹을 것. 바다와 숲은 여럿이 달려들수록 한 사람 몫이 줄고, 겨울 밭은 거의 내주지 않는다 */
function harvest(w: World, r: Region, t: number, n: number): number {
  const s = look(w, r), warm = 0.5 - 0.5 * Math.cos(((monthOf(t) - 1) / 12) * 2 * Math.PI), field = (0.25 + s.soil) * (0.3 + warm * 4) * luck(w, r, t), wild = s.fish * 1.9 + (r.trees / 100) * 1.1 + 0.4 + s.soil * 0.6 * warm;
  const yields = (hands: number): number => hands * field + Math.max(0, n - hands) ** 0.7 * wild, hands = Math.min(n * 0.8, r.fields * 2);
  return Math.max(yields(0), yields(hands / 2), yields(hands)) * (r.built.includes('well') ? 1.12 : 0.9);
}

export function landDaily(c: Context): void {
  for (const r of c.w.land.found) if (r.people.length) oneDay(c, r); else r.trees = Math.min(Math.round(look(c.w, r).wood * 100), Math.round((r.trees + 0.08) * 100) / 100);
  flood(c);
}
function oneDay(c: Context, r: Region): void {
  const { w, t } = c, s = look(w, r), n = crewOf(w, r).length, r1 = (x: number) => Math.round(x * 10) / 10;
  // 품의 절반은 끼니에, 나머지는 한 주의 일에 쓴다. 곳간이 비면 모두 끼니에 매달린다
  const lean = r.food < eats(w, r) * 10, toFood = r.plan === 'food' ? 0.95 : lean ? 0.9 : 0.55, spare = n * (1 - toFood);
  r.food = r1(Math.min(store(r), r.food * 0.992 + harvest(w, r, t, n * toFood) * (0.7 + roll(w) * 0.6) * (r.hungry > 6 ? 0.8 : 1) - eats(w, r) * (has(r, 'thrift') ? 0.88 : 1) - (has(r, 'feast') && weekday(civilDay(t)) === 0 ? eats(w, r) : 0)));
  if (w.weather.kind === 'storm') storm(c, r);
  if (r.plan === 'wood') { const cut = Math.min(r.trees, spare * (has(r, 'trees') ? 0.5 : 1.1)); r.trees = r1(r.trees - cut); r.wood = r1(Math.min(80, r.wood + cut * 2)); }
  else if (r.plan === 'plant') r.trees = r1(Math.min(100, r.trees + spare * 0.9));
  else if (BUILD[r.plan]) {
    const b = BUILD[r.plan]!;
    if (r.work === 0 && r.wood < b.wood) { const cut = Math.min(r.trees, spare * 0.8); r.trees = r1(r.trees - cut); r.wood = r1(r.wood + cut * 2 + spare * 0.12); }
    else { if (r.work === 0) r.wood = r1(r.wood - b.wood); r.work = r1(r.work + spare * (0.8 + s.soil * 0.1) + 0.05); }
    if (r.work >= b.work) {
      r.built.push(r.plan); if (r.plan === 'field') r.fields++;
      r.seq = log(c, 'raised', r.people[0]!.id, r.id, b.name, b.why, { cause: r.seq, data: { region: r.id, build: r.plan, n: r.people.length } });
      r.work = 0; r.plan = 'food';
    }
  }
  r.trees = r1(Math.min(100, r.trees + 0.06 * (1 - r.trees / 130)));
  if (r.food < 0) { r.food = 0; r.hungry++; } else r.hungry = Math.max(0, r.hungry - 2);
  if (r.hungry === 8) r.seq = log(c, 'hunger', r.people[0]!.id, r.id, '먹을 것이 떨어짐', s.fish > 0.5 ? '고기가 잡히지 않음' : '거둔 것이 모자람', { cause: r.seq, data: { region: r.id, n: r.people.length } });
  if (r.hungry >= 12 && r.hungry % 6 === 0) thinOut(c, r);
  if (r.hungry >= 30) { abandon(c, r, '먹을 것이 모자라 더 버틸 수 없어서'); return; }

  // 태어나고, 늙고, 죽는 것은 어디서나 같다
  for (const one of [...r.people]) {
    const age = ageOf(w, one.id);
    if (roll(w) >= (hazard(age) / 30) * (1.35 + r.hungry * (has(r, 'share') ? 0.15 : 0.25))) continue;
    r.people = r.people.filter((x) => x !== one);
    const love = loveOf(w, one.id); if (love) delete w.kin.love[love.key];
    const seq = log(c, 'passed', one.id, r.id, '세상을 떠남', age >= 75 ? '오래 살고 눈을 감음' : '병을 이기지 못함', { cause: null, data: { age, region: r.id, left: 0, each: 0, heirs: '' } });
    const g = w.town.gone.findLast((x) => x.id === one.id); if (g) Object.assign(g, { how: 'passed', age, at: t, seq }); else w.town.gone.push({ id: one.id, at: t, seq, role: '', how: 'passed', age });
    for (const q of w.people) if (q.id === one.friend || isFamily(w, q.id, one.id)) { q.lonely = Math.min(100, q.lonely + 30); w.town.strain[q.id] = (w.town.strain[q.id] ?? 0) + 5; log(c, 'mourn', q.id, homeOf(w, q.id), '슬픈 소식을 들음', '', { other: one.id, cause: seq, data: { bond: 50, family: isFamily(w, q.id, one.id) } }); }
  }
  if (!r.people.some((x) => ageOf(w, x.id) >= 15)) { if (r.people.length) abandon(c, r, '돌볼 어른이 없어서'); else close(c, r, '마지막 사람이 세상을 떠남'); return; }
  for (const [key, love] of Object.entries(w.kin.love)) {
    const [a, b] = key.split('|') as [string, string];
    if (love.wed === null || !r.people.some((x) => x.id === a) || !r.people.some((x) => x.id === b) || [a, b].some((x) => ageOf(w, x) > 42 || ageOf(w, x) < 20) || r.people.length >= rooms(r) || r.food < 20) continue;
    if (roll(w) > 1 / 110) continue;
    const child = childOf(w, a, b, freeNames(w, 1)[0] ?? '아가');
    w.kin.folk[child.id] = child; w.kin.parents[child.id] = [a, b]; w.kin.born[child.id] = t;
    r.people.push({ id: child.id, since: t, money: 0, friend: null });
    log(c, 'birth', child.id, r.id, '태어남', '', { other: a, cause: love.seq, data: { name: child.name, a, b, region: r.id } });
  }
  // 정착지에서 짝을 만나기도 한다. 날마다 보는 사이라 따로 묻지 않는다
  const lone = r.people.filter((x) => ageOf(w, x.id) >= 20 && ageOf(w, x.id) < 60 && !loveOf(w, x.id));
  if (lone.length > 1 && roll(w) < (has(r, 'feast') ? 1 / 30 : 1 / 60)) {
    const [a, b] = [lone[Math.floor(roll(w) * lone.length)]!.id, lone[Math.floor(roll(w) * lone.length)]!.id];
    if (a !== b && !isFamily(w, a, b) && Math.abs(ageOf(w, a) - ageOf(w, b)) <= 12) w.kin.love[bondKey(a, b)] = { since: t, wed: t, seq: log(c, 'wedding', a, r.id, '결혼식', '', { other: b, cause: null, data: { n: r.people.length - 2, region: r.id, guests: '', home: r.id } }) };
  }
  if (!has(r, 'closed') && (r.built.includes('store') || has(r, 'welcome')) && r.people.length < rooms(r) && r.food > 30 && roll(w) < 1 / 45) {
    const f = stranger(w); w.kin.folk[f.id] = f; setAge(w, f.id);
    r.people.push({ id: f.id, since: t, money: f.money, friend: null });
    log(c, 'joined', f.id, r.id, '이사 옴', has(r, 'welcome') ? '떠도는 사람을 반긴다는 말을 듣고' : '가게와 빈방이 있다는 말을 듣고', { cause: r.seq, data: { region: r.id, n: r.people.length } });
  }
  // 길이 이어지면 남는 것을 고향에 보내고, 그리운 사람에게 편지를 쓴다
  if (r.built.includes('link') && !barred(w, r.id, 'home') && weekday(civilDay(t)) === 2 && r.food > eats(w, r) * 25) {
    const n = Math.min(30, Math.floor(r.food * 0.3));
    r.food = r1(r.food - n); w.market.stock.farm = r1(w.market.stock.farm + n); w.market.today.picked += n;
    log(c, 'shipment', r.people[0]!.id, r.id, '먹을 것을 고향에 보냄', '곳간에 남아서', { cause: r.seq, data: { region: r.id, n } });
  }
  if (weekday(civilDay(t)) === 0 && roll(w) < (r.built.includes('link') ? 0.6 : 0.2)) {
    const from = r.people.filter((x) => x.friend && find(w, x.friend) && ageOf(w, x.id) >= 8); const one = from[Math.floor(roll(w) * from.length)];
    if (one) { const q = find(w, one.friend!)!; q.lonely = Math.max(0, q.lonely - 25); log(c, 'letter', one.id, homeOf(w, q.id), '편지를 보냄', r.hungry > 3 ? '먹을 것이 모자라 힘들다고 함' : r.built.length ? `${josa.i(BUILD[r.built.at(-1)!]!.name)} 생겼다고 함` : '잘 지낸다고 함', { other: q.id, cause: r.seq, data: { region: r.id } }); }
  }
}

/** 폭풍은 지은 것을 무너뜨리고 곳간을 적신다 */
function storm(c: Context, r: Region): void {
  const { w } = c;
  r.food = Math.round(r.food * 9) / 10;
  if (!r.built.length || roll(w) > 0.12 + look(w, r).rough * 0.2) return;
  const k = Math.floor(roll(w) * r.built.length), what = r.built[k]!;
  if (what === 'well') return;
  r.built.splice(k, 1); if (what === 'field') r.fields--;
  r.seq = log(c, 'wrecked', r.people[0]!.id, r.id, BUILD[what]!.name, '폭풍이 몰아침', { cause: w.weather.seq || r.seq, data: { region: r.id, build: what } });
}

/** 지금 일손과 철로 하루에 먹을 것이 얼마나 늘거나 주는지, 이 일을 마치는 데 며칠쯤 걸리는지 어림한다 */
export function forecast(w: World, r: Region, plan: string, t: number): { gain: number; days: number | null } {
  const s = look(w, r), n = crewOf(w, r).length, b = BUILD[plan], toFood = plan === 'food' ? 0.95 : 0.55, spare = n * (1 - toFood);
  const gain = Math.round((harvest(w, r, t, n * toFood) - eats(w, r) * (has(r, 'thrift') ? 0.88 : 1)) * 10) / 10;
  if (!b) return { gain, days: null };
  const wood = Math.max(0, b.wood - r.wood), cut = Math.min(spare * 0.8, r.trees) * 2 + spare * 0.12;
  return { gain, days: Math.ceil(wood / Math.max(0.01, cut) + b.work / (spare * (0.8 + s.soil * 0.1) + 0.05)) };
}
/** 토요일 저녁마다 한 사람이 다음 한 주의 일을 정한다 */
function council(c: Context, r: Region): void {
  { const s = look(c.w, r); customs(c, r, [`나는 ${bearing(r.x, r.y)}의 ${KIND[s.kind]} ${r.name}에 산다. 모두 ${r.people.length}명이고, 처음 자리 잡은 지 ${Math.floor((c.t - (r.first?.at ?? c.t)) / DAY)}일이 되었다.`, `먹을 것은 ${Math.floor(r.food / Math.max(0.5, eats(c.w, r)))}일 치, 나무는 숲의 ${Math.round(r.trees)}%가 남았다.${r.hungry ? ` 요즘 ${r.hungry}일째 배를 곯는다.` : ''}`, r.built.length ? `그동안 ${[...new Set(r.built)].map((b) => BUILD[b]!.name).join(', ')} 따위를 지었다.` : '아직 임시 오두막뿐이다.']); }
  const { w, t } = c, crew = crewOf(w, r).filter((s) => ageOf(w, s.id) >= ADULT), one = crew[Math.floor(roll(w) * crew.length)], s = look(w, r);
  const eat = eats(w, r);
  if (!one || (BUILD[r.plan] && r.work > 0 && r.food > eat * 10)) return; // 짓던 것은 마저 짓되, 먹을 것이 달리면 다시 모인다
  const days = Math.floor(r.food / Math.max(0.5, eat)), full = r.people.length >= rooms(r), can = Object.keys(BUILD).filter((b) => (b === 'field' ? r.fields < 6 && s.soil > 0.08 : b === 'house' ? houses(r) < 8 : !r.built.includes(b)) && (b !== 'link' || r.built.includes('store')) && (b !== 'store' || r.fields > 0 || s.fish > 0.5));
  const month = monthOf(t), reap = month >= 7 && month <= 11 && days < Math.min(45, (store(r) / Math.max(1, eat)) * 0.85);
  const fallback = days < 8 || r.hungry ? 'food' : !r.built.includes('well') ? 'well' : r.fields * 2 < crew.length * 0.8 && can.includes('field') && month < 10 ? 'field' : reap ? 'food' : r.wood < 12 && r.trees > 20 ? 'wood' : can.includes('store') ? 'store' : full && can.includes('house') ? 'house' : can.includes('link') ? 'link' : r.trees < 25 ? 'plant' : can.includes('shrine') ? 'shrine' : 'food';
  // 한 주 뒤에 몇 일치가 남는지까지 셈해 준다. 무엇을 고를지는 그 사람의 몫이다
  const later = (plan: string) => Math.max(0, Math.floor((r.food + forecast(w, r, plan, t).gain * 7) / Math.max(0.5, eat)));
  const list = [...can.map((b) => ({ id: b, label: `${josa.eul(BUILD[b]!.name)} ${b === 'field' ? '일구기' : b === 'well' ? '파기' : '짓기'}. ${BUILD[b]!.why}. 나무 ${BUILD[b]!.wood}만큼 쓰고 ${forecast(w, r, b, t).days}일쯤 걸린다. 한 주 뒤 먹을 것은 ${later(b)}일치` })), { id: 'food', label: `한 주 동안 먹을 것 마련에 힘쓰기. 한 주 뒤 먹을 것은 ${later('food')}일치` }, ...(r.trees > 6 ? [{ id: 'wood', label: '숲의 나무를 베어 쌓아 두기' }] : []), ...(r.trees < 60 ? [{ id: 'plant', label: '나무를 심어 숲을 되살리기' }] : []), ...(r.hungry > 5 ? [{ id: 'leave', label: '모두 짐을 싸서 이곳을 떠나기' }] : [])];
  pose(c, {
    who: one.id, kind: 'council', ref: t, place: r.id, minutes: 60, fallback, options: list,
    facts: [...(r.customs?.length ? [`이곳의 풍습: ${r.customs.map((x) => `${x.title}(${WAYS[x.way]})`).join(', ')}.`] : []), `나는 ${bearing(r.x, r.y)}의 ${KIND[s.kind]} ${r.name}에 산다. 이번 주에 다 함께 할 일을 내가 정한다.`, `사람은 ${r.people.length}명이고 ${rooms(r)}명까지 살 수 있다. 일할 사람은 ${crew.length}명이다.`, `지금은 ${month}월이다. 겨울에는 밭에서 거둘 것이 거의 없고, 곳간에는 ${Math.floor(store(r) / Math.max(0.5, eat))}일치까지 쌓을 수 있다.`, `먹을 것은 ${days}일치 남았다.${days >= 20 ? ' 한동안은 굶을 걱정이 없다.' : days < 8 ? ' 곧 떨어진다.' : ''}${r.hungry ? ` 끼니를 거른 날이 ${r.hungry}일째 이어진다.` : ''} 쌓아 둔 나무는 ${Math.round(r.wood)}, 숲은 처음을 ${Math.round(s.wood * 100)}이라 하면 지금 ${Math.round(r.trees)}이다.`, `지금까지 지은 것: ${r.built.length ? [...new Set(r.built)].map((b) => `${BUILD[b]!.name}${r.built.filter((x) => x === b).length > 1 ? ` ${r.built.filter((x) => x === b).length}곳` : ''}`).join(', ') : '임시 오두막 두 채뿐이다'}.${!r.built.length && r.first && t - r.first.at > 14 * DAY ? ` 자리 잡은 지 ${Math.floor((t - r.first.at) / DAY)}일이 되도록 아무것도 짓지 못했다.` : ''}`, ...(s.kind === 'river' || s.kind === 'mountain' ? ['숲을 많이 베면 큰비에 물이 불어 아랫마을까지 넘칠 수 있다.'] : [])],
  });
}

function close(c: Context, r: Region, reason: string, extra: Record<string, boolean> = {}): void {
  r.empty = c.t; r.people = []; r.plan = 'food'; r.work = 0; r.hungry = 0; r.food = 0;
  r.seq = log(c, 'deserted', r.first!.by, r.id, r.name, reason, { cause: r.seq, data: { region: r.id, days: Math.floor((c.t - r.first!.at) / DAY), ...extra } });
}
/** 정착지를 버린다. 모두 청사포로 돌아온다 */
function abandon(c: Context, r: Region, reason: string, extra: Record<string, boolean> = {}): void {
  const folk = [...r.people];
  close(c, r, reason, extra);
  comeBack(c, r, folk, reason);
}
/** 배를 곯으면 가장 늦게 온 집부터 짐을 싼다. 입이 줄면 남은 사람은 버틸 수도 있다 */
function thinOut(c: Context, r: Region): void {
  const { w } = c, last = r.people.filter((s) => grown(w, s.id)).sort((a, b) => b.since - a.since || b.id.localeCompare(a.id))[0]!, mate = spouseOf(w, last.id);
  const folk = r.people.filter((s) => s === last || s.id === mate || (!grown(w, s.id) && w.kin.parents[s.id]?.includes(last.id)));
  if (folk.length >= r.people.length) return;
  r.people = r.people.filter((s) => !folk.includes(s));
  comeBack(c, r, folk, '먹을 입을 덜려고');
}
function comeBack(c: Context, r: Region, folk: Settler[], reason: string): void {
  const { w, t } = c, gate = places['station-front']!, home = new Map<string, string>();
  for (const s of folk) {
    // 한집에 살던 식구는 한집으로 돌아온다
    const kin = folk.find((x) => home.has(x.id) && isFamily(w, x.id, s.id)), where = (kin && home.get(kin.id)) ?? vacancy(w);
    home.set(s.id, where); w.kin.home[s.id] = where; w.town.roles[s.id] = `free:${s.id}`;
    w.town.gone = w.town.gone.filter((g) => g.id !== s.id);
    const p = newPerson(w, s.id, t);
    w.people.push({ ...p, x: gate.x, y: gate.y, nx: gate.x, ny: gate.y, place: 'station-front', money: s.money, fatigue: 70 });
    log(c, 'returned', s.id, 'station-front', '청사포로 돌아옴', reason, { cause: r.seq, data: { region: r.id, money: s.money } });
    w.market.flow.in += s.money;
  }
}

/** 상류의 숲이 사라진 채 폭풍이 오면 아랫마을 밭이 물에 잠긴다 */
function flood(c: Context): void {
  const { w, t } = c;
  if (w.weather.kind !== 'storm') return;
  const up = w.land.found.find((r) => r.y < 0 && Math.abs(r.x) <= 1 && r.first && look(w, r).wood > 0.15 && r.trees < look(w, r).wood * 45 && look(w, r).tiles.filter((x) => x === 'river').length > 6);
  if (!up || !every(w, 'flood', 20, t)) return;
  const before = w.market.crop.reduce((a, b) => a + b, 0);
  w.market.crop = w.market.crop.map((g) => Math.round(g * 0.6));
  w.market.marks.damage = log(c, 'flood', 'town', 'farm', '밭이 물에 잠김', `${up.name}의 숲을 많이 베어 물이 불어남`, { cause: up.seq, data: { region: up.id, lost: Math.round((before * 0.4) / 1000) } });
}
/** 지금 온 세계에 사는 사람 수. 청사포와 정착지를 더한다 */
export const everyone = (w: World): number => w.people.length + w.land.found.reduce((n, r) => n + r.people.length, 0);
