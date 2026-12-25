// 사람의 일생: 나이 듦, 사랑, 결혼, 아이, 은퇴, 병과 죽음. 마음을 정하는 것은 주민이고, 몸의 일은 확률이 정한다.
import { closer } from './closer.ts';
import { cancelPlans, cool, removePerson } from './decisions.ts';
import { childOf, freeNames, type Folk } from './folk.ts';
import * as josa from './josa.ts';
import { finish, newPerson } from './life.ts';
import { buildings, places } from './map.ts';
import { pose } from './pose.ts';
import { byId } from './residents.ts';
import { random } from './rng.ts';
import { ADULT, adults, ageOf, away, bondOf, childrenOf, CREW, grown, guardianOf, homeOf, household, info, isFamily, loveOf, related, roleOf, self, SHOPS, spouseOf, YEAR } from './roles.ts';
import { civilDay, DAY, HOUR, midnightOf, weekday } from './time.ts';
import { ready } from './town.ts';
import { bondKey, log, now, type Context, type Person, type Question, type World } from './types.ts';
import { won } from './won.ts';

export type Kin = {
  /** 지금까지 새로 생긴 사람 수. 번호로 쓴다 */
  count: number;
  /** 마을에서 태어났거나 표에 없는 사람. 세상을 떠나도 남긴다 */
  folk: Record<string, Folk>;
  born: Record<string, number>;
  /** 맡은 자리의 집이 아닌 곳에 사는 사람 */
  home: Record<string, string>;
  parents: Record<string, [string, string]>;
  /** 부모를 잃은 아이를 맡아 키우는 사람 */
  ward: Record<string, string>;
  /** 'a|b' → 사귀기 시작한 때와 결혼한 때 */
  love: Record<string, { since: number; seq: number; wed: number | null }>;
  /** 전하기로 마음먹었지만 아직 만나지 못한 말 */
  heart: Record<string, { to: string; kind: 'confess' | 'propose'; at: number; reason: string; thought: boolean; softly?: true }>;
  due: { a: string; b: string; at: number; seq: number; name: string | null; asked: boolean }[];
  rites: { kind: 'wedding' | 'funeral'; who: string[]; at: number; seq: number; place: string }[];
  ill: Record<string, { until: number; seq: number; grave: boolean; care: number }>;
  /** 돌보는 사람 → 아픈 사람 */
  care: Record<string, string>;
  /** 은퇴한 사람과 하던 일 */
  retired: Record<string, string>;
  /** 떠나보낸 사람들 */
  lost: Record<string, string[]>;
};
export const createKin = (): Kin => ({ count: 0, folk: {}, born: {}, home: {}, parents: {}, ward: {}, love: {}, heart: {}, due: [], rites: [], ill: {}, care: {}, retired: {}, lost: {} });
/** 마을에 온 사람의 생일을 정한다 */
export function setAge(w: World, id: string): void { w.kin.born[id] = Math.round(now(w) - (info(w, id).age + random({}, w.seed, `birthday:${id}`)) * YEAR); }

const CROWDED = 40;
const roll = (w: World): number => random(w.rng, w.seed, 'kin');
const find = (w: World, id: string): Person | undefined => w.people.find((p) => p.id === id);
const nm = (w: World, id: string): string => info(w, id).name;
const names = (w: World, ids: string[]): string => ids.map((id) => nm(w, id)).join(', ');
const mark = (q: { thought: boolean }): { thought?: true } => (q.thought ? { thought: true } : {});
const sad = (w: World, id: string, lonely: number, strain: number): void => { const p = find(w, id); if (p) p.lonely = Math.min(100, p.lonely + lonely); w.town.strain[id] = (w.town.strain[id] ?? 0) + strain; };
const busy = (w: World, id: string): boolean => w.kin.ill[id] !== undefined || w.town.going[id] !== undefined || w.land.trip?.who === id;
const minors = (w: World, id: string): string[] => childrenOf(w, id).filter((x) => !grown(w, x));

/** 사람마다 다르게 느끼는 끌림 0~1. 이유는 아무도 모른다 */
export const spark = (w: World, a: string, b: string): number => random({}, w.seed, `spark:${a}:${b}:${w.kin.born[a]}`);
const feeling = (w: World, a: string, b: string): string => { const s = spark(w, a, b), name = nm(w, b), bond = bondOf(w, a, b); if (loveOf(w, a)?.other === b) return bond >= 75 ? `${josa.eul(name)} 깊이 사랑한다.` : bond >= 55 ? `${josa.i(name)} 소중하고, 함께 있으면 마음이 놓인다.` : `${josa.eul(name)} 좋아하지만 요즘은 서로 바빠 마음이 멀게 느껴진다.`; return s > 0.65 ? `${josa.gwa(name)} 함께 있으면 마음이 설렌다.` : s > 0.35 ? `${josa.i(name)} 편하고 좋다. 이것이 사랑인지는 아직 잘 모르겠다.` : `${josa.eun(name)} 좋은 사람이지만 친구로만 느껴진다.`; };
const about = (w: World, id: string): string => `${josa.eun(nm(w, id))} ${ageOf(w, id)}살이고 ${self(w, id).job}이다.`;
/** 평소에 품고 있는 바람. 타고나는 것이라 사람마다 다르고 평생 그대로다 */
const hopes = (w: World, id: string, of: 'home' | 'kids'): string => { const s = random({}, w.seed, `${of}:${id}`);
  return of === 'home' ? (s > 0.45 ? '나는 예전부터 마음 맞는 사람과 가정을 이루고 싶었다.' : s > 0.2 ? '결혼은 좋은 사람을 만나면 하겠다고 생각해 왔다.' : '나는 혼자 지내는 시간이 무엇보다 소중하다.')
    : s > 0.45 ? '나는 예전부터 아이를 키워 보고 싶었다.' : s > 0.2 ? '아이에 대해서는 되는대로 맡기자고 생각해 왔다.' : '나는 아이를 키울 자신이 없다.'; };
/** 이 마을에서는 서른 날에 한 살을 먹는다 */
const together = (days: number): string => `${days}일이 지났고, ${days < 30 ? '둘은 아직 같은 나이를 지나고 있다' : `그사이 둘 다 나이를 ${['', '한', '두', '세', '네', '다섯'][Math.floor(days / 30)] ?? Math.floor(days / 30)} 살 더 먹었다`}`;
const familyFact = (w: World, id: string): string[] => { const s = spouseOf(w, id), kids = childrenOf(w, id); return s || kids.length ? [`내 가족은 ${[...(s ? [`배우자 ${nm(w, s)}`] : []), ...kids.map((k) => `아이 ${nm(w, k)}(${ageOf(w, k)}살)`)].join(', ')}이다.`] : []; };

// ── 집 ──
const HOMES = buildings.filter((b) => b.kind === 'home' && b.id !== 'empty-1' && b.id !== 'apartment').map((b) => b.id);
/** 비어 있는 집. 없으면 해변 연립의 방 */
export function vacancy(w: World, wish?: string): string {
  const taken = new Set(w.people.map((p) => homeOf(w, p.id))), list = HOMES.filter((h) => !taken.has(h) && ready(w, h));
  return wish && (wish === 'apartment' || list.includes(wish)) ? wish : list[0] ?? 'apartment';
}
function settleIn(w: World, id: string, home: string): void {
  const kids = minors(w, id).filter((k) => homeOf(w, k) === homeOf(w, id));
  for (const x of [id, ...kids]) { w.kin.home[x] = home; if (ageOf(w, x) < 3) carry(w, x); }
}
/** 아직 걷지 못하는 아기는 집에 안겨 간다 */
function carry(w: World, id: string): void {
  const p = find(w, id)!, h = places[homeOf(w, id)]!;
  Object.assign(p, { x: h.x, y: h.y, nx: h.x, ny: h.y, stepStart: 0, stepEnd: 0, goal: null, place: h.id, action: null, departedBy: null });
}

// ── 저녁 7시: 마음을 정할 일이 있는 사람에게 묻는다 ──
export function kinEvening(c: Context): void {
  const { w, t } = c;
  for (const [id, h] of Object.entries(w.kin.heart)) if (t - h.at > 40 * DAY) delete w.kin.heart[id];
  for (const p of adults(w)) if (!busy(w, p.id)) { courting(c, p); path(c, p); elder(c, p); }
  for (const key of Object.keys(w.kin.love)) if (key.split('|').every((x) => find(w, x))) couple(c, key);
  for (const d of w.kin.due) if (!d.asked && d.at - t < 2 * DAY) naming(c, d);
}

/** 배우자를 떠나보낸 뒤 한동안은 새 사람을 만나지 않는다 */
const grieving = (w: World, id: string, t: number): boolean => t - (w.town.asked[`widow:${id}`] ?? -1e12) < 60 * DAY;
function courting(c: Context, p: Person): void {
  const { w, t } = c, k = w.kin, id = p.id;
  if (loveOf(w, id) || k.heart[id] || grieving(w, id, t)) return;
  const one = adults(w).filter((q) => q !== p && !busy(w, q.id) && !loveOf(w, q.id) && !grieving(w, q.id, t) && !related(w, id, q.id) && k.ward[id] !== q.id && k.ward[q.id] !== id && Math.abs(ageOf(w, id) - ageOf(w, q.id)) <= 12
    && bondOf(w, id, q.id) >= 45 && !w.rifts[bondKey(id, q.id)] && spark(w, id, q.id) >= 0.45 && t - (w.town.asked[`no:${id}|${q.id}`] ?? -1e12) > 90 * DAY)
    .map((q) => ({ q, s: bondOf(w, id, q.id) + spark(w, id, q.id) * 50 })).sort((a, b) => b.s - a.s)[0]?.q;
  if (!one || !cool(c, `love:${id}`, 12)) return;
  const bond = Math.round(bondOf(w, id, one.id)), name = nm(w, one.id);
  pose(c, {
    who: id, about: one.id, kind: 'love', ref: t, place: homeOf(w, id), minutes: 40, fallback: bond + spark(w, id, one.id) * 40 > 88 ? 'tell' : 'hide',
    options: [{ id: 'tell', label: `다음에 만나면 ${name}에게 좋아한다고 말하기` }, { id: 'hide', label: '지금처럼 친구로 지내기' }],
    facts: [`나는 ${ageOf(w, id)}살이고 사귀는 사람이 없다. ${about(w, one.id)}`, `${josa.gwa(name)} 친한 정도는 100 가운데 ${bond}이다. ${feeling(w, id, one.id)}`, `말하면 연인이 될 수도 있고, 거절당하면 사이가 서먹해질 수도 있다. 말하지 않으면 ${josa.eun(name)} 내 마음을 모른다.`],
  });
}

function couple(c: Context, key: string): void {
  const { w, t } = c, k = w.kin, love = k.love[key]!, pair = key.split('|') as [string, string];
  if (pair.some((x) => busy(w, x))) return;
  const [one, other] = roll(w) < 0.5 ? pair : [pair[1], pair[0]], bond = Math.round(w.bonds[key] ?? 0), name = nm(w, other), days = Math.floor((t - love.since) / DAY);
  const both = household(w, one).includes(other) ? find(w, one)!.money + find(w, other)!.money : find(w, one)!.money;
  if (bond < 35 || (w.rifts[key] && t - w.rifts[key].at > 5 * DAY)) {
    if (!cool(c, `part:${key}`, 14)) return;
    pose(c, {
      who: one, about: other, kind: 'part', ref: t, place: homeOf(w, one), minutes: 60, fallback: bond < 22 ? 'part' : 'stay',
      options: [{ id: 'stay', label: `${josa.gwa(name)}의 사이를 다시 이어 보기` }, { id: 'part', label: `${josa.gwa(name)} 헤어지기` }],
      facts: [`${josa.gwa(name)} ${love.wed === null ? `사귄 지 ${days}일이 되었다` : '부부로 산다'}. 요즘 사이가 멀어졌다. 친한 정도는 100 가운데 ${bond}이다.`, ...(w.rifts[key] ? ['다툰 뒤 아직 화해하지 못했다.'] : []), ...familyFact(w, one)],
    });
    return;
  }
  if (love.wed === null) {
    if (days < 30 || bond < 58 || k.heart[one] || k.heart[other] || k.rites.some((r) => r.who.includes(one)) || !cool(c, `marry:${key}`, 15)) return;
    pose(c, {
      who: one, about: other, kind: 'marry', ref: t, place: homeOf(w, one), minutes: 60, fallback: bond > 66 ? 'propose' : 'wait',
      options: [{ id: 'propose', label: `다음에 만나면 ${name}에게 결혼하자고 하기` }, { id: 'hint', label: `결혼하고 싶은 마음이 있는지 ${name}에게 조심스럽게 물어보기` }, { id: 'wait', label: '지금처럼 연인으로 지내기' }],
      facts: [`${josa.gwa(name)} 사귄 지 ${together(days)}. 친한 정도는 100 가운데 ${bond}이다. ${feeling(w, one, other)}`, `나는 ${ageOf(w, one)}살이다. ${about(w, other)}`, `내 지갑에는 ${won(find(w, one)!.money)}이 있다. 결혼하면 한집에 살며 살림을 함께하고, 집세도 나눠 낸다.`, hopes(w, one, 'home'), ...familyFact(w, one)],
    });
    return;
  }
  const kids = childrenOf(w, one).filter((x) => k.parents[x]!.includes(other)), young = pair.every((x) => ageOf(w, x) >= 20 && ageOf(w, x) <= 43);
  if (young && t - love.wed > 20 * DAY && kids.filter((x) => !grown(w, x)).length < 3 && kids.every((x) => ageOf(w, x) >= 2) && !k.due.some((d) => d.a === one || d.b === one) && both >= 80000 && w.people.length < CROWDED && cool(c, `child:${key}`, 20)) askChild(c, one, other, 1);
}
function askChild(c: Context, one: string, other: string, turn: number): void {
  const { w, t } = c, name = nm(w, other), kids = childrenOf(w, one), money = find(w, one)!.money + find(w, other)!.money, want = random({}, w.seed, `kids:${one}`), wed = Math.floor((t - loveOf(w, one)!.love.wed!) / DAY);
  pose(c, {
    who: one, about: other, kind: 'child', ref: t, place: homeOf(w, one), minutes: 60, data: { turn }, fallback: want * 3 > kids.length + 0.6 ? 'yes' : 'no',
    options: [{ id: 'yes', label: '아이를 갖기로 하기' }, { id: 'no', label: kids.length ? '지금 식구로 지내기' : '지금은 둘이서 지내기' }],
    facts: [turn === 1 ? `배우자 ${josa.gwa(name)} 아이를 가질지 생각해 본다.` : `배우자 ${josa.i(name)} 아이를 갖고 싶다고 말했다. 내 생각을 정한다.`, `나는 ${ageOf(w, one)}살, ${josa.eun(name)} ${ageOf(w, other)}살이다. 결혼하고 ${together(wed)}. 둘이 가진 돈은 ${won(money)}이다.`, hopes(w, one, 'kids'), kids.length ? `이미 아이 ${names(w, kids)}${josa.i(nm(w, kids.at(-1)!)).slice(nm(w, kids.at(-1)!).length)} 있다.` : '아직 아이가 없다.', '아이를 키우면 밥값이 들고 손이 많이 간다. 대신 식구가 는다. 마흔셋이 넘으면 아이를 가질 수 없다.'],
  });
}
function naming(c: Context, d: Kin['due'][number]): void {
  const { w, t } = c, list = freeNames(w, 4), who = [d.a, d.b].filter((x) => find(w, x));
  d.asked = true;
  if (!who.length || !list.length) return;
  const one = who[Math.floor(roll(w) * who.length)]!;
  pose(c, { who: one, kind: 'name', ref: d.seq, place: homeOf(w, one), minutes: 60, fallback: list[0]!, options: list.map((n) => ({ id: n, label: n })), facts: ['곧 아이가 태어난다. 식구들과 이름을 몇 가지 골라 두었다. 아이에게 붙일 이름 하나를 정한다.', ...familyFact(w, one)] });
}

/** 맡은 자리가 없는 어른에게 할 일을 묻는다 */
function path(c: Context, p: Person): void {
  const { w, t } = c, id = p.id, k = w.kin;
  if (byId[roleOf(w, id)] || k.retired[id]) return;
  if (ageOf(w, id) >= 70) { retire(c, p, '이제 쉬기로 함'); return; }
  const open = Object.keys(w.town.empty).filter((role) => byId[role] && !SHOPS.some((x) => CREW[x] === role && w.market.shut[x])).slice(0, 4), first = w.town.asked[`path:${id}`] === undefined;
  if ((!open.length && !first) || !cool(c, `path:${id}`, 10)) return;
  const free = !spouseOf(w, id) && !minors(w, id).length;
  pose(c, {
    who: id, kind: 'path', ref: t, place: homeOf(w, id), minutes: 60, fallback: open[0] ? `job:${open[0]}` : first && random({}, w.seed, `roam:${id}`) < 0.2 ? 'roam' : 'harbor',
    options: [...open.map((role) => ({ id: `job:${role}`, label: `비어 있는 ${byId[role]!.job} 일을 이어받기` })), { id: 'harbor', label: first ? '수협에서 일하며 마을에 살기' : '수협 일을 계속하기' }, ...(free ? [{ id: 'roam', label: '마을을 떠나 넓은 곳에서 살아 보기' }] : [])],
    facts: [first && k.parents[id] ? `나는 ${ADULT}살이 되어 어른이 되었다. 앞으로 무엇을 하며 살지 정한다.` : `나는 ${ageOf(w, id)}살이고 수협에서 일한다. 마을에 빈자리가 났다.`, ...(open.length ? [`지금 마을에서 비어 있는 일은 ${open.map((r) => byId[r]!.job).join(', ')}이다.`] : ['지금 마을에는 비어 있는 자리가 없다.']),
      ...(k.parents[id] ? [`부모는 ${names(w, k.parents[id]!)}이다.`] : []), ...familyFact(w, id), `좋아하는 곳은 ${Object.entries(info(w, id).tastes).sort((a, b) => b[1] - a[1]).filter(([x]) => x !== 'home' && places[x]).slice(0, 2).map(([x]) => places[x]!.name).join(', ')}이다.`, '마을을 떠나면 다시 돌아오지 못한다.'].filter((x) => free || !x.startsWith('마을을 떠나면')),
  });
}

/** 예순다섯이 넘으면 가끔 은퇴를 생각한다 */
function elder(c: Context, p: Person): void {
  const { w, t } = c, id = p.id, age = ageOf(w, id), job = self(w, id).job;
  if (age < 65 || !byId[roleOf(w, id)] || !cool(c, `retire:${id}`, 45)) return;
  pose(c, {
    who: id, kind: 'retire', ref: t, place: homeOf(w, id), minutes: 60, fallback: age > 66 + random({}, w.seed, `rest:${id}`) * 12 ? 'stop' : 'keep',
    options: [{ id: 'keep', label: `${job} 일을 계속하기` }, { id: 'stop', label: '일을 내려놓고 쉬기' }],
    facts: [`나는 ${age}살이다. ${job}로 일해 왔다. 피로가 100 가운데 ${Math.round(p.fatigue)}이다.`, `지갑에 ${won(p.money)}이 있다. 일을 그만두면 연금으로 매주 ${won(PENSION)}을 받는다.`, '내가 그만두면 그 자리는 마을의 다른 사람이 이어받을 수 있고, 다시 맡을 수는 없다.', ...familyFact(w, id)],
  });
}
export const PENSION = 40000;
function retire(c: Context, p: Person, reason: string, extra: { thought?: true } = {}): void {
  const { w, t } = c, id = p.id, role = roleOf(w, id), job = self(w, id).job;
  downTools(c, p);
  w.kin.home[id] = homeOf(w, id); w.kin.retired[id] = job; w.town.roles[id] = `free:${id}`;
  if (byId[role]) w.town.empty[role] = t;
  delete w.market.side[id];
  log(c, 'retired', id, homeOf(w, id), `${job} 일을 내려놓음`, reason, { data: { age: ageOf(w, id), ...extra } });
}

/** 자리가 바뀌기 전에 하던 일을 마치고 그만큼의 급여를 받는다 */
function downTools(c: Context, p: Person): void {
  const a = p.action;
  if (a?.kind !== 'work' && a?.kind !== 'overtime') return;
  if (a.begun !== null && !p.goal) finish(c, p);
  else Object.assign(a, { kind: 'wait', activity: '잠시 쉬기', reason: '하던 일이 바뀜', minutes: 10, cap: null, paidFrom: null });
}

// ── 만났을 때 ──
/** 전할 말이 있는 두 사람이 실제로 마주쳤다 */
export function hearts(c: Context, a: string, b: string, place: string, cause: number): void {
  const { w } = c, k = w.kin;
  for (const [x, y] of [[a, b], [b, a]] as const) {
    const h = k.heart[x];
    if (!h || h.to !== y) continue;
    delete k.heart[x];
    const love = loveOf(w, x), bond = Math.round(bondOf(w, x, y)), name = nm(w, x);
    if (h.kind === 'confess' ? love || loveOf(w, y) || grieving(w, y, c.t) : love?.other !== y || love.love.wed !== null) return;
    if (k.heart[y]?.to === x) delete k.heart[y];
    const asks = h.kind === 'confess', seq = log(c, 'confess', x, place, asks ? '좋아한다고 말함' : h.softly ? '결혼할 마음이 있는지 물어봄' : '결혼하자고 말함', h.reason, { other: y, cause, data: { propose: !asks, ...mark(h) } });
    pose(c, {
      who: y, about: x, kind: asks ? 'accept' : 'wed', ref: seq, place, minutes: 20, fallback: asks ? (bond + spark(w, y, x) * 60 > 80 ? 'yes' : 'no') : bond > 60 ? 'yes' : 'no',
      options: asks ? [{ id: 'yes', label: `나도 좋아한다고 답하고 ${josa.gwa(name)} 사귀기` }, ...(spark(w, y, x) > 0.35 ? [{ id: 'try', label: `놀랐지만 ${josa.gwa(name)} 천천히 만나 보기로 하기` }] : []), { id: 'no', label: '거절하고 친구로 지내자고 하기' }] : [{ id: 'yes', label: `${josa.gwa(name)} 곧 결혼하기로 하기` }, { id: 'later', label: '결혼을 약속하되, 준비할 시간을 한 달 두기' }, { id: 'no', label: '거절하고 연인으로 지내자고 하기' }],
      facts: [`방금 ${places[place]!.name}에서 ${josa.i(name)} 나에게 ${asks ? '좋아한다고 말했다' : h.softly ? '결혼할 마음이 있는지 조심스럽게 물었다' : '결혼하자고 말했다'}.`, `나는 ${ageOf(w, y)}살이다. ${about(w, x)}`, `${josa.gwa(name)} 친한 정도는 100 가운데 ${bond}이다. ${feeling(w, y, x)}`, ...(asks ? ['거절하면 사이가 서먹해질 수 있고, 받아들이면 연인이 된다.'] : [`사귄 지 ${together(Math.floor((c.t - love!.love.since) / DAY))}. 결혼하면 한집에 살며 살림을 함께한다.`, hopes(w, y, 'home')]), ...familyFact(w, y)],
    });
    return;
  }
}

// ── 답이 온 뒤 ──
export function resolveKin(c: Context, q: Question): void {
  const { w, t } = c, k = w.kin, id = q.who, other = q.about ?? '', p = find(w, id)!, key = bondKey(id, other), thought = mark(q);
  if (q.about && !find(w, other)) return;
  switch (q.kind) {
    case 'love': case 'marry': {
      if (q.answer === 'hide' || q.answer === 'wait') return;
      k.heart[id] = { to: other, kind: q.kind === 'love' ? 'confess' : 'propose', at: t, reason: q.reason, thought: q.thought, ...(q.answer === 'hint' ? { softly: true as const } : {}) };
      return;
    }
    case 'accept':
      if (loveOf(w, id) || loveOf(w, other)) return;
      if (q.answer !== 'no') {
        w.bonds[key] = closer(w.bonds[key] ?? 0, q.answer === 'yes' ? 12 : 4);
        k.love[key] = { since: t, wed: null, seq: log(c, 'couple', id, q.place, q.answer === 'yes' ? '연인이 됨' : '천천히 만나 보기로 함', q.reason, { other, cause: q.ref, data: { bond: w.bonds[key]!, ...thought } }) };
        for (const x of [id, other]) find(w, x)!.lonely = 0;
      } else {
        w.bonds[key] = Math.max(0, Math.round(((w.bonds[key] ?? 0) - 8) * 10) / 10);
        w.town.asked[`no:${other}|${id}`] = t; sad(w, other, 25, 2);
        log(c, 'refused', id, q.place, '마음을 받아들이지 않음', q.reason, { other, cause: q.ref, data: { bond: w.bonds[key]!, propose: false, ...thought } });
      }
      return;
    case 'wed': {
      if (!k.love[key] || k.love[key].wed !== null) return;
      if (q.answer === 'no') { sad(w, other, 15, 1); log(c, 'refused', id, q.place, '결혼은 아직이라고 말함', q.reason, { other, cause: q.ref, data: { bond: w.bonds[key]!, propose: true, ...thought } }); return; }
      let day = civilDay(t) + (q.answer === 'later' ? 28 : 3); while (weekday(day) !== 0) day++;
      const at = midnightOf(day) + 11 * HOUR;
      k.rites.push({ kind: 'wedding', who: [id, other], at, place: 'plaza', seq: log(c, 'engaged', id, q.place, '결혼하기로 함', q.reason, { other, cause: q.ref, data: { when: at, ...thought } }) });
      return;
    }
    case 'part': {
      const love = k.love[key];
      if (!love || q.answer === 'stay') { if (love && q.thought) w.bonds[key] = closer(w.bonds[key] ?? 0, 6); return; }
      log(c, 'parted', id, q.place, love.wed === null ? '헤어짐' : '이혼함', q.reason, { other, cause: love.seq, data: { wed: love.wed !== null, ...thought } });
      delete k.love[key]; k.rites = k.rites.filter((r) => r.kind !== 'wedding' || !r.who.includes(id));
      for (const x of [id, other]) { delete k.heart[x]; sad(w, x, 20, love.wed === null ? 3 : 7); }
      w.town.asked[`no:${id}|${other}`] = w.town.asked[`no:${other}|${id}`] = t;
      // 아이는 살던 집에 남는다
      if (homeOf(w, id) === homeOf(w, other) && homeOf(w, id) !== 'apartment') k.home[id] = vacancy(w);
      return;
    }
    case 'child':
      if (q.answer !== 'yes' || spouseOf(w, id) !== other) return;
      if (q.data!.turn === 1) { askChild(c, other, id, 2); return; }
      k.due.push({ a: other, b: id, at: t + 22 * DAY + Math.floor(roll(w) * 4 * DAY), name: null, asked: false, seq: log(c, 'expecting', other, q.place, '아이를 기다림', q.reason, { other: id, data: { ...thought } }) });
      return;
    case 'name': { const d = k.due.find((x) => x.seq === q.ref); if (d) d.name = q.answer; return; }
    case 'path': {
      if (byId[roleOf(w, id)]) return;
      if (q.answer === 'roam') { pack(c, p, q.reason || '넓은 곳에서 살아 보려고', null, q.thought); return; }
      const role = q.answer!.slice(4);
      if (!q.answer!.startsWith('job:') || w.town.empty[role] === undefined) return;
      const seat = w.town.gone.findLast((g) => g.role === role)?.seq ?? null, was = homeOf(w, id), parents = k.parents[id]?.some((x) => find(w, x) && homeOf(w, x) === was);
      downTools(c, p);
      w.town.roles[id] = role; delete w.town.empty[role];
      k.home[id] = (parents || was === 'apartment') && !spouseOf(w, id) ? vacancy(w, byId[role]!.home) : was;
      if (k.home[id] !== was) settleIn(w, id, k.home[id]!);
      log(c, 'took', id, byId[role]!.blocks[0]!.place, `${byId[role]!.job} 일을 이어받음`, q.reason, { cause: seat, data: { role, ...thought } });
      return;
    }
    case 'retire': if (q.answer === 'stop') retire(c, p, q.reason, thought); return;
    case 'nurse': if (q.answer === 'stay' && k.ill[other]) { k.care[id] = other; if (p.action?.begun && p.action.kind !== 'sleep') p.action.until = t; } return;
    case 'ward':
      if (guardianOf(w, other) || grown(w, other)) return;
      if (q.answer === 'take') takeIn(c, id, other, q.reason, thought); else { w.town.asked[`ward:${other}:${id}`] = t; orphan(c, other); }
      return;
  }
}

/** 식구가 함께 짐을 싼다 */
export function pack(c: Context, p: Person, reason: string, cause: number | null, thought: boolean, what = '마을을 떠나기로 함'): void {
  const { w, t } = c, s = spouseOf(w, p.id), seq = log(c, 'choice', p.id, homeOf(w, p.id), what, reason, { cause, data: thought ? { thought: true } : null });
  const crew = [p.id, ...(s ? [s] : [])], kids = w.people.filter((x) => !grown(w, x.id) && crew.includes(guardianOf(w, x.id) ?? '')).map((x) => x.id);
  for (const id of [...crew, ...kids]) w.town.going[id] = { at: midnightOf(civilDay(t) + 1) + 8 * HOUR, seq, reason: id === p.id ? reason : `${josa.gwa(nm(w, p.id))} 함께 떠나려고`, ...(thought && id === p.id ? { thought: true as const } : {}) };
}

// ── 돌볼 사람을 잃은 아이 ──
function orphan(c: Context, child: string): void {
  const { w, t } = c, k = w.kin, close = (id: string) => bondOf(w, id, child) + (related(w, id, child) ? 60 : 0) + (k.parents[child] ?? []).reduce((n, x) => n + ((k.lost[id] ?? []).includes(x) ? 25 : 0), 0);
  const list = adults(w).filter((x) => !busy(w, x.id)).map((x) => ({ id: x.id, s: close(x.id) })).sort((a, b) => b.s - a.s), next = list.slice(0, 3).find((x) => w.town.asked[`ward:${child}:${x.id}`] === undefined);
  if (!list.length || w.questions.some((q) => q.kind === 'ward' && q.about === child && !q.done)) return;
  if (!next) { takeIn(c, list[0]!.id, child, '맡아 줄 사람이 없어서'); return; }
  pose(c, {
    who: next.id, about: child, kind: 'ward', ref: t, place: homeOf(w, next.id), minutes: 40, fallback: next.s >= 20 || find(w, next.id)!.money > 150000 ? 'take' : 'pass',
    options: [{ id: 'take', label: `${josa.eul(nm(w, child))} 집에 데려와 키우기` }, { id: 'pass', label: '다른 사람에게 맡기기' }],
    facts: [`${ageOf(w, child)}살 ${josa.i(nm(w, child))} 돌봐 줄 사람을 잃었다.`, `내 지갑에는 ${won(find(w, next.id)!.money)}이 있다.`, ...familyFact(w, next.id)],
  });
}
function takeIn(c: Context, id: string, child: string, reason: string, extra: { thought?: true } = {}): void {
  const { w } = c;
  w.kin.ward[child] = id; w.kin.home[child] = homeOf(w, id);
  if (ageOf(w, child) < 3) carry(w, child);
  const key = bondKey(id, child); w.bonds[key] = closer(w.bonds[key] ?? 0, 30);
  log(c, 'adopted', id, homeOf(w, id), '아이를 맡아 키우기로 함', reason, { other: child, data: extra });
}

// ── 몸의 일 ──
/** 한 해 동안 세상을 떠날 위험. 실제 사람처럼 나이가 들수록 가파르게 커진다(곰페르츠 곡선, 가장 흔한 나이 84살) */
export const hazard = (age: number): number => 0.1 * Math.exp(0.1 * (age - 84));

/** 새벽 5시: 자라고, 아프고, 어른이 된다 */
export function kinDaily(c: Context): void {
  const { w, t } = c, k = w.kin;
  for (const p of [...w.people]) {
    const age = ageOf(w, p.id);
    if (k.parents[p.id] && age >= ADULT && w.town.asked[`grown:${p.id}`] === undefined) comeOfAge(c, p);
    if (!grown(w, p.id) && !guardianOf(w, p.id)) orphan(c, p.id);
    if (k.ill[p.id] || away(w, p.id)) continue;
    const weak = 1 + Math.max(0, age - 50) / 15 + Math.max(0, p.fatigue - 70) / 30 + (w.weather.temp < 4 ? 0.6 : 0) + (p.lonely > 90 ? 0.3 : 0) + (age < 7 ? 0.8 : 0) + (w.woe.thin[p.id] ? 0.8 : 0), r = roll(w), grave = (hazard(age) / 30) * 1.8;
    if (r < grave) sicken(c, p, true); else if (r < grave + 0.0022 * weak) sicken(c, p, false);
  }
  for (const [key, love] of Object.entries(k.love)) { const [a, b] = key.split('|') as [string, string]; if (love.wed !== null && find(w, a) && find(w, b) && homeOf(w, a) === homeOf(w, b) && !w.rifts[key]) w.bonds[key] = closer(w.bonds[key] ?? 0, 1.2); }
  for (const child of w.people) for (const x of k.parents[child.id] ?? []) if (find(w, x) && homeOf(w, x) === homeOf(w, child.id)) { const key = bondKey(x, child.id); w.bonds[key] = closer(w.bonds[key] ?? 0, 1.2); }
}

function comeOfAge(c: Context, p: Person): void {
  const { w, t } = c, from = guardianOf(w, p.id), rich = from && find(w, from), gift = rich ? Math.min(60000, Math.floor(rich.money * 0.25)) : 0;
  w.town.asked[`grown:${p.id}`] = t;
  if (rich) { rich.money -= gift; p.money += gift; }
  log(c, 'grown', p.id, homeOf(w, p.id), '어른이 됨', '', { ...(from ? { other: from } : {}), data: { age: ageOf(w, p.id), gift } });
}

export function sicken(c: Context, p: Person, grave: boolean, from?: { name: string; cause: number | null }): void {
  const { w, t } = c, id = p.id, k = w.kin, days = grave ? 4 + roll(w) * 5 : 1.5 + roll(w) * 3;
  const seq = log(c, 'sick', id, homeOf(w, id), grave ? '크게 앓아누움' : from ? '앓아누움' : '몸살로 앓아누움', from ? from.name : ageOf(w, id) >= 65 ? '나이가 들어 몸이 약해짐' : p.fatigue > 75 ? '무리해서 지침' : w.weather.temp < 4 ? '추운 날씨에 몸이 상함' : '', { cause: from?.cause ?? null, data: { grave } });
  k.ill[id] = { until: t + Math.floor((days * DAY) / HOUR) * HOUR, seq, grave, care: 0 };
  delete k.care[id];
  cancelPlans(c, id, `${josa.i(nm(w, id))} 아파서`, seq, k.ill[id].until);
  if (p.action && p.action.begun !== null && p.action.kind !== 'sleep' && !p.goal) p.action.until = t;
  if (!grave) return;
  const near = adults(w).filter((q) => q !== p && !busy(w, q.id)).map((q) => ({ q, s: bondOf(w, id, q.id) + (isFamily(w, id, q.id) ? 100 : 0) })).filter((x) => x.s >= 50).sort((a, b) => b.s - a.s).slice(0, 3);
  for (const { q, s } of near) pose(c, {
    who: q.id, about: id, kind: 'nurse', ref: seq, place: homeOf(w, q.id), minutes: 60, fallback: s > 95 ? 'stay' : 'work',
    options: [{ id: 'stay', label: `일을 쉬고 ${nm(w, id)} 곁을 지키며 돌보기` }, { id: 'work', label: '하던 일을 하며 소식을 기다리기' }],
    facts: [`${isFamily(w, id, q.id) ? '가족인' : '가까운 이웃인'} ${josa.i(nm(w, id))} 크게 앓아누웠다. ${ageOf(w, id)}살이다. 이대로 일어나지 못할 수도 있다.`, `곁에서 돌보면 나을 가망이 커진다. 대신 며칠 동안 ${self(w, q.id).job} 일을 쉬어 벌이가 준다.`, `내 지갑에는 ${won(q.money)}이 있다. ${josa.gwa(nm(w, id))} 친한 정도는 100 가운데 ${Math.round(bondOf(w, id, q.id))}이다.`],
  });
}

/** 한 시간마다: 태어나고, 낫고, 세상을 떠난다 */
export function kinHour(c: Context): void {
  const { w, t } = c, k = w.kin;
  for (const d of [...k.due]) if (t >= d.at) { k.due = k.due.filter((x) => x !== d); birth(c, d); }
  for (const [nurse, sick] of Object.entries(k.care)) {
    const p = find(w, nurse), ill = k.ill[sick];
    if (!p || !ill) { delete k.care[nurse]; continue; }
    if (p.place === homeOf(w, sick) && !p.goal && p.action?.activity === '간호') ill.care++;
  }
  for (const [id, ill] of Object.entries(k.ill)) {
    if (t < ill.until) continue;
    delete k.ill[id];
    const p = find(w, id)!;
    if (ill.grave && roll(w) < 0.75 - Math.min(0.4, ill.care * 0.008)) { pass(c, p, ill); continue; }
    if (p.action?.activity === '앓아누움') p.action.until = t;
    p.fatigue = Math.min(p.fatigue, 40);
    log(c, 'healed', id, homeOf(w, id), '자리에서 일어남', ill.care ? '곁에서 돌봐 준 덕분에' : '푹 쉬고 나서', { cause: ill.seq, data: { grave: ill.grave, care: ill.care } });
  }
  // 예식에 갈 사람은 한 시간 전에 하던 일을 놓는다
  for (const r of k.rites) if (r.at - t === HOUR) for (const p of w.people) if (hosts(w, r, p.id) && !busy(w, p.id) && p.action?.begun != null && !p.goal && p.action.kind !== 'wait') finish(c, p);
}

function birth(c: Context, d: Kin['due'][number]): void {
  const { w } = c, k = w.kin, here = [d.a, d.b].filter((x) => find(w, x));
  if (!here.length) return;
  const child = childOf(w, d.a, d.b, d.name ?? freeNames(w, 1)[0] ?? '아가'), home = homeOf(w, here[0]!);
  k.folk[child.id] = child; k.parents[child.id] = [d.a, d.b]; k.born[child.id] = c.t; k.home[child.id] = home;
  w.people.push(newPerson(w, child.id, c.t));
  for (const x of here) { w.bonds[bondKey(x, child.id)] = 60; find(w, x)!.lonely = 0; w.town.strain[x] = 0; }
  const seq = log(c, 'birth', child.id, home, '태어남', '', { other: here[0]!, cause: d.seq, data: { name: child.name, a: d.a, b: d.b } });
  for (const x of here) log(c, 'held', x, home, '아이를 처음 안아 봄', '', { other: child.id, cause: seq });
}

function pass(c: Context, p: Person, ill: Kin['ill'][string]): void {
  const { w, t } = c, k = w.kin, id = p.id, age = ageOf(w, id), home = homeOf(w, id), s = spouseOf(w, id), kids = childrenOf(w, id);
  const near = w.people.filter((q) => q !== p && ageOf(w, q.id) >= 6 && (isFamily(w, id, q.id) || bondOf(w, id, q.id) >= 20)).map((q) => ({ id: q.id, bond: Math.round(bondOf(w, id, q.id)), family: isFamily(w, id, q.id) })).sort((a, b) => Number(b.family) - Number(a.family) || b.bond - a.bond).slice(0, 8);
  // 남긴 돈은 배우자, 다 자란 아이, 아이를 맡은 사람 차례로 가고, 아무도 없으면 마을 금고로 간다
  const heirs = s ? [s] : kids.filter((x) => grown(w, x)).length ? kids.filter((x) => grown(w, x)) : [];
  const each = heirs.length ? Math.floor(p.money / heirs.length) : 0;
  for (const x of heirs) find(w, x)!.money += each;
  w.market.till.town += p.money - each * heirs.length;
  const seq = log(c, 'passed', id, home, '세상을 떠남', age >= 75 ? '오래 살고 눈을 감음' : '병을 이기지 못함', { cause: ill.seq, data: { age, left: p.money, each, heirs: heirs.join(','), role: roleOf(w, id) } });
  p.money = 0;
  if (s) w.town.asked[`widow:${s}`] = t;
  removePerson(c, p, { seq, how: 'passed', age });
  for (const x of near) {
    sad(w, x.id, x.family ? 40 : 20, x.family ? 9 : x.bond >= 50 ? 4 : 1);
    if (x.family || x.bond >= 50) (k.lost[x.id] ??= []).push(id);
    log(c, 'mourn', x.id, homeOf(w, x.id), '슬픈 소식을 들음', '', { other: id, cause: seq, data: { bond: x.bond, family: x.family } });
  }
  k.rites.push({ kind: 'funeral', who: [id], at: midnightOf(civilDay(t) + 1) + 10 * HOUR, seq, place: 'graves' });
  for (const x of w.people) if (!grown(w, x.id) && !guardianOf(w, x.id)) orphan(c, x.id);
}

/** 사람이 마을에서 없어질 때 가족 쪽에 남은 것을 정리한다. 부모가 누구였는지는 남긴다 */
export function forget(w: World, id: string): void {
  const k = w.kin, love = loveOf(w, id);
  if (love) delete k.love[love.key];
  for (const table of [k.home, k.heart, k.ill, k.care, k.retired, k.lost, k.ward] as Record<string, unknown>[]) delete table[id];
  for (const [x, h] of Object.entries(k.heart)) if (h.to === id) delete k.heart[x];
  for (const table of [k.care, k.ward]) for (const [x, y] of Object.entries(table)) if (y === id) delete table[x];
  k.rites = k.rites.filter((r) => !r.who.includes(id));
  k.due = k.due.filter((d) => find(w, d.a) || find(w, d.b));
  for (const key of Object.keys(w.town.asked)) if (key.split(/[:|]/).slice(1).includes(id)) delete w.town.asked[key];
}

// ── 결혼식과 장례 ──
type Rite = Kin['rites'][number];
const hosts = (w: World, r: Rite, id: string): boolean => (r.kind === 'wedding' ? r.who.includes(id) : (w.kin.lost[id] ?? []).includes(r.who[0]!)) && ageOf(w, id) >= 6;
const invited = (w: World, r: Rite, id: string): boolean => hosts(w, r, id) || (ageOf(w, id) >= 6 && (r.kind === 'funeral' ? (w.kin.lost[id] ?? []).length > 0 : r.who.some((x) => bondOf(w, x, id) >= 25)));
/** 지금 나서야 할 예식 */
export function riteFor(w: World, id: string, t: number, travel: (place: string) => number): { place: string; host: boolean; activity: string; reason: string; until: number } | null {
  const r = w.kin.rites.find((x) => t >= x.at - (hosts(w, x, id) ? HOUR : travel(x.place) + 900) && t < x.at + HOUR && invited(w, x, id));
  if (!r) return null;
  const host = hosts(w, r, id), who = names(w, r.who);
  return { place: r.place, host, until: r.at + 1.5 * HOUR, activity: r.kind === 'wedding' ? (host ? '결혼식' : '결혼식 축하하기') : '장례식', reason: r.kind === 'wedding' ? (host ? '두 사람이 정한 날' : `${who}의 결혼식`) : `${josa.eul(who)} 떠나보내는 날` };
}
/** 정한 시각에 실제로 모인 사람만 센다 */
export function holdRites(c: Context): void {
  const { w, t } = c, k = w.kin;
  for (const r of [...k.rites]) {
    if (t < r.at + 1200) continue;
    const here = w.people.filter((p) => p.place === r.place && !p.goal && p.action?.begun != null && /결혼식|장례식/.test(p.action.activity)).map((p) => p.id);
    if (r.kind === 'wedding' && !r.who.every((x) => here.includes(x))) {
      if (t < r.at + 2 * HOUR) continue;
      r.at += 7 * DAY; // 한 사람이 못 왔으면 다음 주로 미룬다
      continue;
    }
    if (r.kind === 'funeral' && !here.length && t < r.at + 2 * HOUR) continue;
    k.rites = k.rites.filter((x) => x !== r);
    const guests = here.filter((x) => !r.who.includes(x)), data = { n: guests.length, guests: guests.join(',') };
    if (r.kind === 'funeral') { log(c, 'funeral', r.who[0]!, r.place, '장례를 치름', '', { cause: r.seq, data }); continue; }
    const [a, b] = r.who as [string, string], love = k.love[bondKey(a, b)];
    if (!love) continue;
    // 빈집이 있으면 새로 얻고, 없으면 연립이 아닌 쪽의 집에 산다. 아이가 이미 있는 집을 먼저 본다
    const own = [a, b].map((x) => homeOf(w, x)).filter((h) => h !== 'apartment' && !w.people.some((p) => grown(w, p.id) && !r.who.includes(p.id) && homeOf(w, p.id) === h)), home = own[0] ?? vacancy(w);
    love.wed = t;
    for (const x of [a, b]) { settleIn(w, x, home); w.town.strain[x] = 0; find(w, x)!.lonely = 0; }
    w.bonds[bondKey(a, b)] = closer(w.bonds[bondKey(a, b)] ?? 0, 20);
    love.seq = log(c, 'wedding', a, r.place, '결혼식', '', { other: b, cause: r.seq, data: { ...data, home } });
  }
}
