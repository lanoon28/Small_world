import { createHash } from 'node:crypto';
import { bedtime, begin, cellOf, decide, finish, live, mingle, newPerson, nextStop, settleAppointments } from './life.ts';
import { createMarket, dailyMarket, stepMarket, visitors, weeklyMarket } from './economy.ts';
import { dailyPeople, departures, evening, rentDay, settle as settleQuestions } from './decisions.ts';
import { arrivals, build, createTown, dailyTown, openPoll, wear } from './town.ts';
import { createLand, landDaily, travel } from './land.ts';
import { createKin, holdRites, kinHour, PENSION, setAge } from './kin.ts';
import { away, homeOf, self } from './roles.ts';
import { stepGuest, walkGuest } from './guest.ts';
import { createEco, settle, stepEco } from './eco.ts';
import { encounters } from './nature.ts';
import * as josa from './josa.ts';
import { closeMotion, createLaws, lawDaily, lawEvening, lawWeek } from './laws.ts';
import { createWoe, fireOut, woeHour } from './woe.ts';
import { createWill, holdParties, willDaily, willEvening } from './will.ts';
import { spendEvening } from './spend.ts';
import { tiesEvening } from './ties.ts';
import { healRifts } from './inputs.ts';
import { cost, places, routesTo, W } from './map.ts';
import { byId, residents, type Resident } from './residents.ts';
import { DAY, DAY_START, HOUR, planDay, secondOfDay, weekday } from './time.ts';
import { log, now, type Context, type Person, type World, type WorldEvent } from './types.ts';
import { isBad, updateWeather, weatherName } from './weather.ts';

export { now, type Person, type World, type WorldEvent } from './types.ts';

/** 같은 저장본이 다른 결과를 낼 수 있는 규칙 변경을 할 때 올린다. */
export const RULES_VERSION = 16;

export function createWorld(seed: string, epoch: number): World {
  const w = {
    rules: RULES_VERSION, seed, epoch, tick: 0, eventSeq: 0, rng: {},
    people: [] as Person[],
    weather: { kind: 'clear', temp: 5, drift: 0, seq: 0 },
    bonds: {}, talked: {}, appointments: [],
    mind: false, pace: 1, asked: 0, questions: [], rifts: {}, market: createMarket(), town: createTown(), kin: createKin(), land: createLand(), will: createWill(), laws: createLaws(), woe: createWoe(), guest: null,
  } as unknown as World;
  for (const r of residents) { setAge(w, r.id); w.people.push(newPerson(w, r.id, epoch)); }
  w.eco = createEco(w, epoch);
  return w;
}

/** 옛 규칙의 저장본을 지금 규칙으로 옮긴다. 시계, 기록, 살던 사람의 위치는 그대로 둔다. */
export function upgrade(old: { rules: number }, emit: (e: WorldEvent) => void): World {
  if (old.rules === RULES_VERSION) return old as World;
  const w = older(old, emit);
  w.land ??= createLand(); w.pace ??= 1; w.will = { ...createWill(), ...w.will }; w.laws ??= createLaws(); w.woe ??= createWoe();
  // 살던 사람들에게 나이와 가족 칸이 생긴다. 이미 빈집에 들어와 살던 사람은 그 집에 그대로 산다
  if (!w.kin || !Object.keys(w.kin.born).length) { w.kin = createKin(); for (const p of w.people) setAge(w, p.id); }
  return w;
}
function older(old: { rules: number }, emit: (e: WorldEvent) => void): World {
  if (old.rules >= 7 && old.rules < RULES_VERSION) return { ...(old as World), rules: RULES_VERSION };
  if (old.rules === 6) return { ...(old as World), rules: RULES_VERSION, town: { ...createTown(), ...(old as World).town } };
  // 있던 살림은 그대로 두고 새로 생긴 칸만 채운다
  if (old.rules === 5) {
    const w = old as World, market = { ...createMarket(), ...w.market };
    for (const shop of ['cafe', 'bakery'] as const) { market.book[shop].till = market.till[shop]; market.book[shop].told = market.told.seq; }
    return { ...w, rules: RULES_VERSION, market, town: { ...createTown(), ...w.town } };
  }
  if (old.rules === 4) return { ...(old as World), rules: RULES_VERSION, market: createMarket(), town: createTown(), guest: null };
  if (old.rules === 2 || old.rules === 3) {
    const w = { ...(old.rules === 2 ? { mind: false, asked: 0, questions: [], rifts: {} } : {}), ...(old as World), rules: RULES_VERSION, market: createMarket(), town: createTown(), guest: null };
    w.eco = createEco(w, now(w));
    settle({ w, t: now(w), emit });
    return w;
  }
  if (old.rules !== 1) throw new Error(`알 수 없는 규칙 버전: ${old.rules}`);
  const v1 = old as unknown as { seed: string; epoch: number; tick: number; eventSeq: number; rng: World['rng']; people: { id: string; x: number; y: number; place: string }[] };
  const t = v1.epoch + v1.tick;
  const w: World = { ...createWorld(v1.seed, t), epoch: v1.epoch, tick: v1.tick, eventSeq: v1.eventSeq, rng: v1.rng };
  w.eco = createEco(w, t);
  const c: Context = { w, t, emit };
  for (const p of w.people) {
    const before = v1.people.find((q) => q.id === p.id);
    if (before) { p.x = p.nx = before.x; p.y = p.ny = before.y; p.place = before.place; }
    else log(c, 'moved', p.id, byId[p.id]!.home, '이사 옴', `${josa.ro(byId[p.id]!.job)} 살기 시작함`);
  }
  // 먼저 살던 세 사람은 이미 아는 사이다
  const ids = v1.people.map((p) => p.id);
  for (const a of ids) for (const b of ids) if (a < b) w.bonds[`${a}|${b}`] = 10;
  settle(c);
  return w;
}

/** 사람 없이 날씨와 생태계만 진행한다. 먼 앞날을 빨리 내다볼 때 쓴다. */
export function advanceNature(w: World, hours: number, emit: (e: WorldEvent) => void): void {
  w.tick += (HOUR - (now(w) % HOUR)) % HOUR;
  for (let i = 0; i < hours; i++) {
    w.tick += HOUR;
    const c: Context = { w, t: now(w), emit };
    if (secondOfDay(c.t) % (3 * HOUR) === 0) updateWeather(c);
    stepEco(c);
  }
}

/** 세계를 n초 진행한다. 한 번에 하든 나눠서 하든 결과가 같다. */
export function advance(w: World, n: number, emit: (e: WorldEvent) => void = () => {}): void {
  const c: Context = { w, t: now(w), emit };
  for (let i = 0; i < n; i++) {
    w.tick++;
    c.t = now(w);
    if (c.t % 60 === 0) everyMinute(c);
    for (const p of w.people) if (p.goal || p.stepEnd) walk(c, p);
    if (w.guest) walkGuest(c, w.guest);
  }
}

function everyMinute(c: Context): void {
  const { w, t } = c, s = secondOfDay(t);
  if (s % (3 * HOUR) === 0 && updateWeather(c)) {
    // 날씨가 나빠지면 밖에 있던 사람은 다시 생각한다
    for (const p of w.people) {
      const a = p.action;
      if (!a || a.begun === null || p.goal || away(w, p.id) || !places[p.place]!.outdoor || !isBad(w.weather.kind)) continue;
      const stops = self(w, p.id).blocks.find((b) => b.activity === a.activity)?.stops?.includes(w.weather.kind);
      if (a.kind === 'leisure' || (a.kind === 'work' && stops)) {
        finish(c, p);
        p.nudge = { reason: `${josa.i(weatherName[w.weather.kind])} 와서 자리를 옮김`, seq: w.weather.seq };
      }
    }
  }
  if (s % HOUR === 0) {
    stepEco(c); encounters(c); stepMarket(c); build(c); wear(c); kinHour(c); woeHour(c);
    if (s === 5 * HOUR) { dailyMarket(c); dailyTown(c); dailyPeople(c); landDaily(c); willDaily(c); lawDaily(c); }
    if (s === 9 * HOUR) arrivals(c, (id) => {
      const p = newPerson(w, id, t), gate = places['station-front']!;
      return { ...p, x: gate.x, y: gate.y, nx: gate.x, ny: gate.y, place: 'station-front', fatigue: 30 };
    });
    if (s === 18 * HOUR) visitors(c);
    if (s === 19 * HOUR) { evening(c); willEvening(c); lawEvening(c); tiesEvening(c); spendEvening(c); }
    if (s === 20 * HOUR && weekday(planDay(t)) === 0) openPoll(c);
  }
  settleQuestions(c);
  closeMotion(c);
  if (w.woe.fire) fireOut(c);
  if (w.will.parties.length) holdParties(c);
  if (s === 6 * HOUR || s === 15 * HOUR)
    log(c, 'weather', 'sky', '', '기상 관측', '', { cause: w.weather.seq || null, data: { kind: w.weather.kind, temp: w.weather.temp, observed: true } });
  if (s === DAY_START) {
    w.questions = w.questions.filter((q) => t - q.asked < DAY);
    healRifts(c);
  }
  if (s === DAY_START && weekday(planDay(t)) === 1) {
    // 만나지 않으면 조금씩 멀어진다
    for (const key of Object.keys(w.bonds)) w.bonds[key] = Math.round(w.bonds[key]! * 0.94 * 10) / 10;
    for (const id of Object.keys(w.kin.retired)) { const p = w.people.find((q) => q.id === id)!; p.money += PENSION; w.market.flow.in += PENSION; log(c, 'pension', id, homeOf(w, id), '연금', '', { data: { pay: PENSION } }); }
    rentDay(c);
    weeklyMarket(c); lawWeek(c);
  }
  for (const p of w.people) {
    live(c, p);
    if (p.goal || p.stepEnd) continue;
    if (p.action?.until != null && t >= p.action.until) finish(c, p);
    if (!p.action) decide(c, p);
    else nextStop(c, p);
  }
  departures(c); travel(c);
  if (w.guest) stepGuest(c, w.guest);
  settleAppointments(c);
  holdRites(c);
  if (s % 600 === 0) mingle(c);
}

function walk(c: Context, p: Person): void {
  const { t } = c;
  if (p.stepEnd) {
    if (t < p.stepEnd) return;
    p.x = p.nx; p.y = p.ny; p.stepStart = 0; p.stepEnd = 0;
  }
  if (!p.goal) return;
  const goal = places[p.goal]!;
  if (p.x === goal.x && p.y === goal.y) {
    const cause = p.departedBy, a = p.action!;
    p.place = p.goal; p.goal = null; p.departedBy = null;
    if (a.begun === null) begin(c, p, cause, true);
    else log(c, 'deliver', p.id, p.place, '우편물을 전함', '', { cause });
    return;
  }
  const next = routesTo(p.goal).next[cellOf(p)]!;
  if (next < 0) throw new Error(`${p.id}: (${p.x},${p.y})에서 ${p.goal}(으)로 가는 길이 없음`);
  p.nx = next % W; p.ny = Math.floor(next / W);
  p.stepStart = t; p.stepEnd = t + cost[next]!;
}

export const clone = (w: World): World => structuredClone(w);
export const hashOf = (json: string): string => createHash('sha256').update(json).digest('hex');
export const worldHash = (w: World): string => hashOf(JSON.stringify(w));
