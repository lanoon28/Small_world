// 주민이 스스로 정하는 일: 가게 값, 근무, 폐업, 부업, 이웃 돕기, 떠나기. 마을은 형편을 알려 줄 뿐 답을 정하지 않는다.
import { closer } from './closer.ts';
import { cutHours, receive, SHORT, unitCost, USUAL, vegPrice, type Book, type Shop } from './economy.ts';
import * as josa from './josa.ts';
import { finish, RENT } from './life.ts';
import { pose } from './pose.ts';
import { random } from './rng.ts';
import { byId } from './residents.ts';
import { forget, kinDaily, kinEvening, pack, resolveKin } from './kin.ts';
import { adults, ageOf, away, childrenOf, grown, guardianOf, holder, household, info, jobless, loveOf, roleOf, self, shopOf, SHOPS, spouseOf } from './roles.ts';
import { civilDay, DAY, HOUR, midnightOf, weekday } from './time.ts';
import { landEvening, resettle, resolveLand } from './land.ts';
import { capOf, forgetLaw, resolveCustom, resolveLaw } from './laws.ts';
import { forgetWoe, resolveWoe, WOE } from './woe.ts';
import { forgetWill, resolveWill, savingFor } from './will.ts';
import { castBallot, closePoll } from './town.ts';
import { bondKey, log, type Context, type Person, type Question, type World } from './types.ts';
import { won } from './won.ts';

const nameOf = (shop: Shop): string => (shop === 'cafe' ? '카페' : '빵집');
const what = (shop: Shop): string => (shop === 'cafe' ? '식사' : '빵');
const find = (w: World, id: string): Person | undefined => w.people.find((p) => p.id === id);
export const cool = (c: Context, key: string, days: number): boolean => { const at = c.w.town.asked[key]; if (at !== undefined && c.t - at < days * DAY - HOUR) return false; c.w.town.asked[key] = c.t; return true; };

/** 저녁 7시: 정할 일이 생긴 사람에게 묻는다 */
export function evening(c: Context): void {
  const monday = weekday(civilDay(c.t)) === 1;
  for (const shop of SHOPS) if (!c.w.market.shut[shop]) shopTalk(c, shop, monday);
  if (monday) neighbours(c);
  for (const p of adults(c.w)) { if (!monday) evict(c, p); leaving(c, p); }
  kinEvening(c); landEvening(c);
}

// ── 가게 ──
const LIMIT: Record<Shop, [number, number]> = { cafe: [500, 2000], bakery: [300, 1200] };
const flowing = (gain: number): string => (gain >= 0 ? `하루에 ${won(gain)}씩 남았다` : `하루에 ${won(-gain)}씩 모자랐다`);

/** 지금까지 해 본 값의 성적표. 남는 돈은 지금 재료값으로 다시 셈한다. 어떻게 하라고는 하지 않는다 */
function ledgerOf(shop: Shop, book: Book, cur: number, unit: number): string[] {
  const now = book.days ? [{ price: cur, guests: Math.round(book.guests / book.days) }] : [], tried = book.tried.filter((x) => x.price !== cur || !now.length);
  if (!tried.length) return [];
  return [`장부에 적힌, 해 본 ${what(shop)} 값과 하루 성적: ${[...tried, ...now].sort((x, y) => x.price - y.price).map((x) => `${won(x.price)}일 때 손님 ${x.guests}명, 남은 돈 ${won(x.guests * (x.price - unit))}`).join('. ')}.`];
}

function shopTalk(c: Context, shop: Shop, monday: boolean): void {
  const { w, t } = c, m = w.market, who = holder(w, shop === 'cafe' ? 'aoi' : 'mio');
  if (!who) return;
  const book = m.book[shop], till = m.till[shop], cur = m.menu[shop], cut = m.cut[shop], unit = unitCost(m, shop), p = find(w, who)!;
  const lately = book.days ? [`요즘 ${book.days}일 동안 손님은 하루 평균 ${Math.round(book.guests / book.days)}명이고, 가게 돈은 ${flowing(book.gain / book.days)}.`] : [];
  // 오래 버티지 못할 때
  if (m.short[shop] >= 10 && cool(c, `rescue:${shop}`, 7)) {
    const put = 50000, able = p.money >= put + 20000;
    pose(c, {
      who, kind: 'rescue', ref: t, place: shop, minutes: 40, data: { shop, put }, fallback: able && p.money > 120000 ? 'invest' : m.short[shop] >= 24 ? 'close' : 'hold',
      options: [{ id: 'hold', label: '조금 더 버텨 보기' }, ...(able ? [{ id: 'invest', label: `내 돈 ${won(put)}을 가게에 넣기` }] : []), { id: 'close', label: '가게 문을 아주 닫기' }],
      facts: [`내가 맡은 ${josa.i(nameOf(shop))} ${m.short[shop]}일째 급여도 대기 어렵다. 금고에 ${won(till)}이 남았다.`, ...lately, `내 지갑에는 ${won(p.money)}이 있다. 매주 집세 ${won(RENT)}을 내야 한다.`, '문을 닫으면 나는 일자리를 잃고, 마을에는 밥 먹을 곳이 하나 줄어든다. 이대로 한 달 넘게 가면 주인이 문을 닫게 한다.'],
    });
    return;
  }
  // 값: 월요일마다, 그리고 채소값이 크게 움직였을 때
  const news = book.told !== m.told.seq;
  if (monday || (news && t - book.asked >= 3 * DAY - HOUR)) {
    const [lo, most] = LIMIT[shop], hi = Math.max(lo, Math.min(most, capOf(w, shop))), last = book.tried.at(-1)?.price, list = [...new Set([...[0.9, 1, 1.1, 1.2].map((k) => Math.max(lo, Math.min(hi, Math.round((cur * k) / 10) * 10))), ...(last && last <= hi ? [last] : [])])];
    const want = USUAL[shop] + (vegPrice(m) - 200) * (shop === 'cafe' ? 1.5 : 0.5);
    const near = [...list].sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0]!;
    pose(c, {
      who, kind: 'price', ref: t, place: shop, minutes: 30, data: { shop }, fallback: `p${Math.abs(want - cur) < cur * 0.08 ? cur : near}`,
      options: list.map((n) => ({ id: `p${n}`, label: n === cur ? `${won(n)} 그대로 두기` : n === last ? `전에 받던 ${won(n)}으로 되돌리기` : n > cur ? `${won(n)}으로 올리기` : `${won(n)}으로 내리기` })),
      facts: [
        `내가 맡은 ${nameOf(shop)}의 ${what(shop)} 값은 지금 ${won(cur)}이다. 재료값이 하나에 ${won(unit)} 들어서, 하나 팔면 ${won(cur - unit)}이 남는다.`,
        ...(news ? [`채소값이 한 묶음에 ${won(vegPrice(m))}으로 바뀌었다.`] : []), ...lately,
        ...ledgerOf(shop, book, cur, unit),
        ...(hi < most ? [`마을 규칙에 따라 ${won(hi)}보다 비싸게 받을 수 없다.`] : []),
        `금고에는 ${won(till)}이 있다. 값을 올리면 손님이 줄고, 내리면 손님이 는다.`,
      ],
    });
    book.told = m.told.seq; book.asked = t;
  }
  // 근무
  const low = till < 32000 && cut.level < 2, back = till > 62000 && cut.level > 0;
  if ((low || back) && t - cut.at >= 7 * DAY && cool(c, `hours:${shop}`, 3)) {
    const span = (level: number) => { const [a, b] = SHORT[shop][level]!; return b - a; }, pay = self(w, who).wage;
    pose(c, {
      who, kind: 'hours', ref: t, place: shop, minutes: 30, data: { shop }, fallback: back ? 'more' : till < 15000 || cut.level === 0 ? 'less' : 'keep',
      options: [
        ...(cut.level < 2 ? [{ id: 'less', label: `근무를 하루 ${span(cut.level + 1)}시간으로 줄이기` }] : []), { id: 'keep', label: `하루 ${span(cut.level)}시간 그대로 두기` },
        ...(cut.level > 0 ? [{ id: 'more', label: `근무를 하루 ${span(cut.level - 1)}시간으로 늘리기` }] : []),
      ],
      facts: [`내가 맡은 ${nameOf(shop)}의 금고에 ${won(till)}이 있다. 여기서 내 급여로 하루 ${won(span(cut.level) * pay)}이 나간다.`, ...lately, `근무를 줄이면 가게 돈은 아끼지만 내 벌이가 줄고 손님도 준다.`, `내 지갑에는 ${won(p.money)}이 있다.`],
    });
  }
}

/** 가게가 아주 문을 닫는다. 다시 열려면 마을이 나서야 한다. */
export function closeShop(c: Context, shop: Shop, reason: string, thought = false): void {
  const { w, t } = c, m = w.market, who = holder(w, shop === 'cafe' ? 'aoi' : 'mio'), crew = who ? find(w, who)! : null;
  // 마지막 날의 급여는 문을 닫기 전에 셈한다
  if (crew?.action?.place === shop && crew.action.begun !== null && !crew.goal) finish(c, crew);
  const seq = log(c, 'shut', who ?? 'town', shop, `${nameOf(shop)} 폐업`, reason, { cause: m.cut[shop].seq || m.marks[`up:${shop}`] || m.told.seq || null, data: { left: m.till[shop], ...(thought ? { thought: true } : {}) } });
  m.flow.out += m.till[shop]; m.till[shop] = 0;
  m.shut[shop] = { at: t, seq }; m.cut[shop] = { level: 0, at: t, seq }; m.short[shop] = 0;
  if (!who) return;
  m.side[who] ??= { hired: false, seq }; m.side[who]!.seq = seq;
}

// ── 이웃 돕기 ──
function neighbours(c: Context): void {
  const { w, t } = c;
  for (const p of w.people) {
    const owed = w.town.owed[p.id] ?? 0;
    if (!owed) continue;
    const friend = adults(w).filter((q) => q !== p && q.money >= 90000 && !w.town.going[q.id] && (w.bonds[bondKey(p.id, q.id)] ?? 0) >= 20)
      .sort((a, b) => (w.bonds[bondKey(p.id, b.id)] ?? 0) - (w.bonds[bondKey(p.id, a.id)] ?? 0))[0];
    if (!friend) continue;
    const bond = Math.round(w.bonds[bondKey(p.id, friend.id)] ?? 0), name = info(w, p.id).name;
    pose(c, {
      who: friend.id, about: p.id, kind: 'help', ref: t, place: self(w, friend.id).home, minutes: 40, data: { give: 30000 },
      fallback: bond + random(w.rng, w.seed, 'town') * 40 > 55 ? 'give' : 'keep',
      options: [{ id: 'give', label: `${name}에게 ${won(30000)} 보태 주기` }, { id: 'keep', label: '모른 척 지켜보기' }],
      facts: [`${josa.i(name)} 이번 주 집세를 다 내지 못했다.${owed > 1 ? ` 벌써 ${owed}주째다.` : ''} ${jobless(w, p.id) ? '일자리도 잃었다.' : ''}`.trim(), `${josa.gwa(name)} 친한 정도는 100 가운데 ${bond}이다.`, `내 지갑에는 ${won(friend.money)}이 있고, ${josa.eul(savingFor(w, friend).item)} 사려고 모으고 있다. 준 돈은 돌려받지 못한다.`],
    });
  }
}

// ── 떠나기 ──
/** 새벽 5시: 저마다의 형편이 하루만큼 쌓이거나 풀린다 */
export function dailyPeople(c: Context): void {
  const { w } = c, m = w.market;
  for (const p of adults(w)) {
    const hard = (p.money < 15000 ? 1 : 0) + (jobless(w, p.id) ? 1 : 0) + (w.town.owed[p.id] ? 0.5 : 0) + (p.lonely > 90 ? 0.5 : 0);
    w.town.strain[p.id] = hard ? (w.town.strain[p.id] ?? 0) + hard : Math.max(0, (w.town.strain[p.id] ?? 0) - 1);
  }
  kinDaily(c);
  for (const shop of SHOPS) {
    if (m.shut[shop]) continue;
    m.short[shop] = m.till[shop] < 8000 ? m.short[shop] + 1 : m.till[shop] > 20000 ? 0 : m.short[shop];
    if (m.short[shop] >= 35) closeShop(c, shop, '한 달 넘게 급여를 대지 못해 주인이 문을 닫게 함');
  }
}

const EVICTED = 4;
function leaving(c: Context, p: Person): void {
  const { w, t } = c, strain = w.town.strain[p.id] ?? 0, owed = w.town.owed[p.id] ?? 0;
  if (w.town.going[p.id] || strain < 14 || !cool(c, `leave:${p.id}`, 10)) return;
  const r = self(w, p.id), friends = Object.entries(w.bonds).filter(([k, b]) => b >= 20 && k.split('|').includes(p.id)).sort((a, b) => b[1] - a[1]).map(([k]) => k.split('|').find((x) => x !== p.id)!).filter((x) => find(w, x) && x !== spouseOf(w, p.id) && !childrenOf(w, p.id).includes(x)).slice(0, 2), lost = w.kin.lost[p.id]?.at(-1), mate = spouseOf(w, p.id);
  pose(c, {
    who: p.id, kind: 'leave', ref: t, place: r.home, minutes: 60, fallback: strain + random(w.rng, w.seed, 'town') * 30 - friends.length * 5 > 42 ? 'leave' : 'stay',
    options: [{ id: 'stay', label: '청사포에 남아 더 해 보기' }, { id: 'leave', label: '짐을 싸서 마을을 떠나기' }],
    facts: [
      `요즘 사는 일이 힘들다. 지갑에 ${won(p.money)}이 있고 매주 집세로 ${won(RENT)}이 나간다.`,
      ...(owed ? [`집세를 ${owed}주째 다 내지 못했다. ${EVICTED}주가 되면 집을 비워야 한다.`] : []),
      ...(jobless(w, p.id) ? [w.market.side[p.id]?.hired ? '맡았던 가게가 문을 닫아 수협 일을 거들며 지낸다.' : '맡았던 가게가 문을 닫아 일자리가 없다.'] : []),
      ...(p.lonely > 70 ? ['마을에서 외롭다고 느낀다.'] : []),
      friends.length ? `마을에서 가까운 사람은 ${friends.map((x) => info(w, x).name).join(', ')}이다.` : '마을에 가까운 사람이 없다.',
      ...(lost ? [`${josa.eul(info(w, lost).name)} 떠나보낸 뒤로 마음이 무겁다.`] : []),
      ...(!mate && loveOf(w, p.id) ? [`사귀는 사람인 ${josa.i(info(w, loveOf(w, p.id)!.other).name)} 마을에 있다. 떠나면 헤어지게 된다.`] : []),
      ...(mate ? [`배우자 ${josa.i(info(w, mate).name)} 있다.${childrenOf(w, p.id).some((x) => !grown(w, x)) ? ' 아이도 있다.' : ''} 떠나면 식구가 함께 간다.`] : []),
      '한번 떠나면 다시 돌아오지 못한다.',
    ],
  });
}
/** 한집에 어른이 한 사람 늘 때마다 더 내는 돈 */
const EXTRA = 10000;
/** 월요일마다 집세를 낸다. 한집 식구는 나눠 내고, 모자란 사람의 몫은 여유 있는 식구가 채운다. 못 낸 주는 세어 둔다. */
export function rentDay(c: Context): void {
  const { w } = c, done = new Set<string>();
  for (const p of adults(w)) {
    if (done.has(p.id)) continue;
    const house = household(w, p.id).filter((id) => !done.has(id)).map((id) => find(w, id)!), due = Math.ceil((RENT + EXTRA * (house.length - 1)) / house.length);
    const paid = house.map((q) => { const n = Math.min(q.money, due); q.money -= n; return n; }), short = paid.map((n) => due - n);
    for (let i = 0; i < house.length; i++) for (let j = 0; short[i]! > 0 && j < house.length; j++) {
      const more = Math.min(house[j]!.money, short[i]!);
      house[j]!.money -= more; paid[j]! += more; short[i]! -= more;
    }
    house.forEach((q, i) => {
      done.add(q.id);
      if (paid[i]) receive(w.market, self(w, q.id).home, 'rent', paid[i]!);
      if (short[i]) w.town.owed[q.id] = (w.town.owed[q.id] ?? 0) + 1; else delete w.town.owed[q.id];
      log(c, 'rent', q.id, self(w, q.id).home, '집세와 공과금', short[i] ? '돈이 모자라 일부만 냄' : '매주 월요일', { data: { cost: paid[i]!, short: short[i]! } });
    });
  }
}
function evict(c: Context, p: Person): void {
  const { w, t } = c;
  if ((w.town.owed[p.id] ?? 0) < EVICTED || w.town.going[p.id]) return;
  pack(c, p, '집세를 네 번 잇따라 내지 못함', w.market.side[p.id]?.seq ?? null, false, '집을 비우게 됨');
}

/** 떠나기로 한 사람이 역에서 기차를 탄다 */
export function departures(c: Context): void {
  const { w, t } = c;
  for (const [id, trip] of Object.entries(w.town.going)) {
    const p = find(w, id), a = p?.action;
    if (!p) { delete w.town.going[id]; continue; }
    if (ageOf(w, id) < 3) { if (!guardianOf(w, id)) depart(c, p, trip); continue; } // 아기는 식구의 품에 안겨 간다
    if ((a?.activity === FAREWELL && a.begun !== null && t >= a.begun + 1200) || t > trip.at + 2 * DAY) depart(c, p, trip);
  }
}
export const FAREWELL = '떠나는 기차 기다리기';

/** 못 지키게 된 약속을 상대에게 알린다 */
export function cancelPlans(c: Context, id: string, reason: string, cause: number, until = Infinity): void {
  const { w } = c, off = w.appointments.filter((y) => (y.a === id || y.b === id) && y.at < until);
  for (const x of off) {
    const seq = log(c, 'cancelled', x.a, x.place, x.activity, reason, { other: x.b, cause });
    for (const one of [x.a, x.b]) {
      const q = find(w, one)!;
      q.excuse = null;
      if (one !== id) q.nudge = { reason: '약속이 취소됨', seq };
      if (q.action?.promise === x.id && q.action.begun !== null) q.action = null;
    }
  }
  w.appointments = w.appointments.filter((x) => !off.includes(x));
}

function depart(c: Context, p: Person, trip: World['town']['going'][string]): void {
  if (trip.to) { resettle(c, p, trip); return; }
  const { w } = c, id = p.id, role = roleOf(w, id), town = w.town;
  cancelPlans(c, id, `${josa.i(info(w, id).name)} 마을을 떠나서`, trip.seq);
  const seq = log(c, 'left', id, 'station-front', '마을을 떠남', trip.reason, { cause: trip.seq, data: { money: p.money, role, age: ageOf(w, id), ...(trip.thought ? { thought: true } : {}) } });
  const friends = w.people.filter((q) => q !== p && !town.going[q.id] && ageOf(w, q.id) >= 6).map((q) => ({ q, bond: w.bonds[bondKey(id, q.id)] ?? 0 })).filter((x) => x.bond >= 20).sort((a, b) => b.bond - a.bond).slice(0, 4);
  for (const { q, bond } of friends) {
    q.lonely = Math.min(100, q.lonely + 30);
    town.strain[q.id] = (town.strain[q.id] ?? 0) + (bond >= 50 ? 5 : 2);
    log(c, 'farewell', q.id, 'station-front', '떠나는 이웃을 배웅함', '', { other: id, cause: seq, data: { bond } });
  }
  w.market.flow.out += p.money;
  removePerson(c, p, { seq, how: 'left', age: ageOf(w, id) });
}

/** 마을에서 없어진 사람의 자리와 관계를 정리한다. 기록과 이름은 남는다 */
export function removePerson(c: Context, p: Person, how: { seq: number; how: 'left' | 'passed' | 'moved'; age: number }, together = false): void {
  const { w, t } = c, id = p.id, role = roleOf(w, id), town = w.town, mine = (key: string) => key.split('|').includes(id), bound = loveOf(w, id), left = bound && find(w, bound.other);
  // 연인을 두고 떠나면 두 사람은 헤어진다. 함께 떠나는 길이면 그렇지 않다
  if (left && how.how !== 'passed' && !together && !town.going[left.id]) {
    log(c, 'parted', id, 'station-front', bound.love.wed === null ? '헤어짐' : '이혼함', `${josa.i(info(w, id).name)} 마을을 떠나서`, { other: left.id, cause: how.seq, data: { wed: bound.love.wed !== null, away: true } });
    left.lonely = Math.min(100, left.lonely + 30); town.strain[left.id] = (town.strain[left.id] ?? 0) + 5;
  }
  cancelPlans(c, id, `${josa.i(info(w, id).name)} 세상을 떠나서`, how.seq);
  w.people = w.people.filter((q) => q !== p);
  w.questions = w.questions.filter((q) => q.who !== id && q.about !== id);
  for (const table of [w.bonds, w.talked, w.rifts]) for (const key of Object.keys(table)) if (mine(key)) delete table[key];
  for (const table of [town.owed, town.strain, town.going, town.roles, w.market.side, w.eco.saw]) delete (table as Record<string, unknown>)[id];
  if (w.guest) { delete w.guest.gave[id]; delete w.guest.spoke[id]; }
  if (byId[role]) town.empty[role] = t;
  town.gone.push({ id, at: t, role, ...how });
  forget(w, id); forgetWill(w, id); forgetLaw(w, id); forgetWoe(w, id, how.how);
}

// ── 답이 온 뒤 ──
/** 답이 왔거나 마감이 지난 질문을 매듭짓는다 */
export function settle(c: Context): void {
  const { w, t } = c;
  for (const q of [...w.questions]) {
    if (!q.calm || q.done || (q.answer === null && t < q.deadline)) continue;
    q.answer ??= q.fallback; q.done = true;
    if (WOE.has(q.kind)) resolveWoe(c, q); else if (q.kind === 'custom') resolveCustom(c, q); else if (LAND.has(q.kind)) resolveLand(c, q); else if (find(w, q.who)) { if (WILL.has(q.kind)) resolveWill(c, q); else if (q.kind === 'motion' || q.kind === 'assent') resolveLaw(c, q); else resolve(c, q); }
  }
  if (w.town.poll && !w.questions.some((q) => q.kind === 'vote' && !q.done)) closePoll(c);
}

const WILL = new Set<Question['kind']>(['aim', 'invite', 'repay', 'rumor', 'chill', 'olive', 'spend']);
const LAND = new Set<Question['kind']>(['explore', 'christen', 'settle', 'council']);
const KIN = new Set<Question['kind']>(['love', 'accept', 'marry', 'wed', 'part', 'child', 'name', 'path', 'retire', 'nurse', 'ward']);
function resolve(c: Context, q: Question): void {
  if (KIN.has(q.kind)) { resolveKin(c, q); return; }
  const { w } = c, m = w.market, p = find(w, q.who)!, shop = q.data?.shop as Shop | undefined, mark: Record<string, boolean> = q.thought ? { thought: true } : {};
  if (shop && (m.shut[shop] || shopOf(w, q.who) !== shop)) return;
  switch (q.kind) {
    case 'vote': castBallot(c, q); return;
    case 'price': {
      const price = Number(q.answer!.slice(1)), before = m.menu[shop!], book = m.book[shop!], up = price > before;
      if (price !== before) {
        m.menu[shop!] = price;
        if (book.days) book.tried = [...book.tried.filter((x) => x.price !== before), { price: before, guests: Math.round(book.guests / book.days) }].slice(-4);
        m.marks[`${up ? 'up' : 'down'}:${shop}`] = log(c, 'menu', shop!, shop!, up ? '값 올림' : '값 내림', q.reason || (up ? '재료값이 올라서' : '재료값이 내려서'), { other: q.who, cause: m.told.seq || null, data: { price, before, ...mark } });
      }
      book.days = book.guests = book.gain = 0;
      return;
    }
    case 'hours': if (q.answer !== 'keep') cutHours(c, shop!, q.who, m.cut[shop!].level + (q.answer === 'less' ? 1 : -1), q.reason, mark); return;
    case 'rescue': {
      if (q.answer === 'close') { closeShop(c, shop!, q.reason || '급여를 댈 돈이 없어서', q.thought); return; }
      const put = Number(q.data!.put);
      if (q.answer === 'invest' && p.money >= put) {
        p.money -= put; m.till[shop!] += put; m.book[shop!].till += put;
        log(c, 'invest', p.id, shop!, `${nameOf(shop!)}에 자기 돈을 넣음`, q.reason || '가게를 닫고 싶지 않아서', { cause: m.cut[shop!].seq || null, data: { put, ...mark } });
      }
      return;
    }
    case 'side': {
      const side = m.side[p.id];
      if (!side || side.hired || q.answer !== 'take') return;
      side.hired = true;
      side.seq = log(c, 'hired', p.id, 'harbor', '수협 일손 돕기 시작', q.reason || (jobless(w, p.id) ? '가게가 문을 닫아 새 일을 구함' : `${self(w, p.id).job} 일이 줄어 부업을 구함`), { cause: side.seq, data: q.thought ? { thought: true } : null });
      return;
    }
    case 'help': {
      if (away(w, q.who)) return; // 답을 기다리는 사이 먼 길을 나섰다
      const other = find(w, q.about ?? ''), give = Number(q.data!.give);
      if (q.answer !== 'give' || !other || away(w, other.id) || p.money < give) return;
      p.money -= give; other.money += give;
      delete w.town.owed[other.id]; w.town.strain[other.id] = Math.max(0, (w.town.strain[other.id] ?? 0) - 7);
      const key = bondKey(p.id, other.id), bond = (w.bonds[key] = closer(w.bonds[key] ?? 0, 10));
      log(c, 'aid', p.id, self(w, other.id).home, '집세를 보태 줌', q.reason || '이웃이 어려워 보여서', { other: other.id, data: { given: give, bond, ...mark } });
      return;
    }
    case 'leave': {
      const cause = w.market.side[p.id]?.seq ?? null;
      if (q.answer === 'stay') { if (q.thought) log(c, 'choice', p.id, q.place, '마을에 남기로 함', q.reason, { cause, data: { thought: true } }); return; }
      pack(c, p, q.reason || '살림이 어려워 다른 곳에서 새로 시작하려고', cause, q.thought);
      return;
    }
  }
}

/** 게시판을 보러 간 날, 맞는 일이 있으면 할지 정한다 */
export function jobHunt(c: Context, p: Person): void {
  const { w, t } = c, m = w.market, side = m.side[p.id];
  if (!side || side.hired || random(w.rng, w.seed, 'market') > 0.45) return;
  pose(c, {
    who: p.id, kind: 'side', ref: t, place: 'post', minutes: 20, fallback: 'take',
    options: [{ id: 'take', label: '수협 일손 돕기를 시작하기' }, { id: 'wait', label: '다른 일이 나올 때까지 기다리기' }],
    facts: [jobless(w, p.id) ? '맡았던 가게가 문을 닫아 벌이가 없다.' : '가게 근무가 줄어 벌이가 모자란다.', '우체국 게시판에 수협에서 사람을 구한다는 쪽지가 붙었다. 한 시간에 ${won(900)}이다.', `지갑에 ${won(p.money)}이 있고 매주 집세로 ${won(RENT)}이 나간다.`],
  });
}
