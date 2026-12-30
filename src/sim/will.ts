// 주민이 스스로 품은 뜻: 목표, 만든 것, 모임, 빌린 돈, 소문. 무엇을 바랄지는 주민(LLM)이 자유롭게 쓰고, 마을은 돈과 시간과 거리만 따진다.
import { closer } from './closer.ts';
import * as josa from './josa.ts';
import { arrangeAt, isOpen, RENT, shiftsOn, wishOf } from './life.ts';
import { places } from './map.ts';
import { pose } from './pose.ts';
import { random } from './rng.ts';
import { ageOf, away, bondOf, homeOf, info, self, spouseOf } from './roles.ts';
import { civilDay, DAY, HOUR, midnightOf, weekday } from './time.ts';
import { forgetSpend, resolveSpend, spendDaily, type Stall } from './spend.ts';
import { forgetTies, resolveTies, tiesDaily, type Chill } from './ties.ts';
import { matters } from './matters.ts';
import { ready } from './town.ts';
import { bondKey, log, type Action, type Context, type Person, type Question, type World } from './types.ts';
import { won } from './won.ts';

export const AIMS = { make: '만들기', learn: '배우기', near: '가까워지기', gather: '모임 열기', get: '갖기' } as const;
export type AimKind = keyof typeof AIMS;
/** 주민이 써낸 목표. text와 act와 need는 주민의 말 그대로다 */
export type Plan = { kind: AimKind; text: string; why: string; act: string; place: string; times: number; need: string; cost: number; with: string | null };
export type Goal = Plan & { id: number; at: number; seq: number; paid: boolean; done: number; last: number; helpers: string[]; from: number };
export type Rumor = { id: number; about: string; origin: number | null; first: string; at: number; last: number; by: string;
  /** 들은 사람이 저마다 알고 있는 말 */
  heard: Record<string, { text: string; from: string; hop: number; at: number }> };
export type Will = {
  count: number;
  goals: Record<string, Goal>;
  /** 스스로 목표를 세워 본 사람. 이때부터 미리 적어 둔 물건은 사지 않는다 */
  own: Record<string, true>;
  next: Record<string, number>;
  ended: Record<string, { text: string; how: 'achieved' | 'dropped'; at: number; seq: number }[]>;
  skills: Record<string, string[]>;
  works: { who: string[]; text: string; place: string; at: number; seq: number }[];
  parties: { id: number; host: string; text: string; place: string; at: number; seq: number; yes: string[]; no: string[];
    /** 마을 규칙으로 정한 모임. 연 사람이 없어도 열린다 */
    town?: true;
    /** 다 같이 밭일을 하는 모임 */
    labor?: true }[];
  debts: { id: number; from: string; to: string; amount: number; due: number; put: number; seq: number }[];
  rumors: Rumor[];
  /** 서먹함이 쌓인 사이와, 한동안 피하기로 한 사이가 끝나는 때 */
  chill: Record<string, Chill>; apart: Record<string, number>;
  /** 고친 집과 고친 때, 큰돈을 쓸지 다음에 물을 때, 쉬는 날 여는 좌판 */
  homes: Record<string, number>; spend: Record<string, number>; stalls: Record<string, Stall>;
};
export const createWill = (): Will => ({ count: 0, goals: {}, own: {}, next: {}, ended: {}, skills: {}, works: [], parties: [], debts: [], rumors: [], chill: {}, apart: {}, homes: {}, spend: {}, stalls: {} });

const find = (w: World, id: string): Person | undefined => w.people.find((p) => p.id === id);
const nm = (w: World, id: string): string => info(w, id).name;
const mark = (thought: boolean): { thought?: true } => (thought ? { thought: true } : {});
const SPOTS = ['plaza', 'beach', 'pier', 'station-front', 'flowers', 'forest', 'riverside', 'island', 'library', 'cafe', 'records', 'gallery', 'workshop', 'harbor', 'graves', 'bakery', 'post', 'lighthouse', 'farm'];
/** 목표를 두고 드나들 수 있는 곳 */
export const spots = (w: World): string[] => SPOTS.filter((id) => ready(w, id) && !((id === 'cafe' || id === 'bakery') && w.market.shut[id]));
export const placeName = (id: string): string => (id === 'home' ? '집' : places[id]?.name ?? '');

/** 가까워지기로 한 두 사람이 이만큼 친해지면 이룬 것이다. 이미 친한 사이일수록 더 친해지기 어려워 폭이 좁다 */
export const nearAt = (from: number): number => Math.min(97, from + Math.max(8, Math.round((100 - from) * 0.2)));
/** 누가 상대와 가까워지려고 마음먹은 사이인지. 오늘 이야기를 나눴으면 목표에 하루를 더한다 */
export function reachOut(w: World, a: string, b: string, t: number): boolean {
  let tried = false;
  for (const [who, other] of [[a, b], [b, a]] as const) {
    const g = w.will.goals[who]; if (g?.kind !== 'near' || g.with !== other) continue;
    tried = true; if (g.last !== civilDay(t)) { g.last = civilDay(t); g.done++; }
  }
  return tried;
}

/** 지금 모으는 돈의 쓸 곳. 스스로 세운 목표가 먼저고, 아직 세워 본 적이 없으면 타고난 바람을 따른다 */
export function savingFor(w: World, p: Person): { item: string; cost: number; kind: 'goal' | 'wish' | 'spare' } {
  const g = w.will.goals[p.id];
  if (g && !g.paid) return { item: g.need || g.text, cost: g.cost, kind: 'goal' };
  return w.will.own[p.id] && w.mind ? { item: '비상금', cost: 60000, kind: 'spare' } : { ...wishOf(info(w, p.id), p.wish), kind: 'wish' };
}

// ── 목표를 돌아보는 저녁 ──
export function willEvening(c: Context): void {
  const { w, t } = c, k = w.will;
  for (const d of [...k.debts]) if (t >= d.due) askDebt(c, d);
  if (!w.mind) return; // 목표는 규칙이 대신 세워 주지 않는다
  let n = 0;
  for (const p of w.people) {
    if (ageOf(w, p.id) < 13 || w.town.going[p.id] || away(w, p.id) || w.kin.ill[p.id]) continue;
    k.next[p.id] ??= t + Math.floor(random({}, w.seed, `aim:${p.id}`) * 4) * DAY;
    if (t < k.next[p.id]! || n >= 5) continue;
    if (underway(w, p.id, t)) { k.next[p.id] = t + 4 * DAY; continue; } // 한창 하고 있는 일은 끊지 않는다
    n++; k.next[p.id] = t + DAY; // 답을 못 들으면 내일 다시
    pose(c, { who: p.id, kind: 'aim', ref: t, place: homeOf(w, p.id), minutes: 60, fallback: 'keep', options: [{ id: 'keep', label: '이대로 지내기' }, { id: 'new', label: '새 목표 세우기' }, { id: 'drop', label: '그만두기' }], facts: standing(w, p) });
  }
}
/** 목표가 잘 나아가고 있는지. 나흘 넘게 손을 놓았거나 너무 오래 끌면 다시 생각해 본다 */
export function underway(w: World, id: string, t: number): boolean {
  const g = w.will.goals[id]; if (!g || !g.paid || g.kind === 'get' || !g.done) return false;
  return civilDay(t) - g.last <= 4 && t - g.at < (g.kind === 'near' ? 35 : 10 + g.times * 2.5) * DAY;
}
const COMMON = /^(청사포|마을|나만|기록|담기|담는|담아|하기|만들|남기|함께|새로운)/;
const words = (s: string): string[] => [...new Set(s.replace(/[^가-힣\d ]/g, ' ').split(/\s+/).filter((x) => x && !COMMON.test(x)).map((x) => x.slice(0, 2)))];
/** 말만 조금 바꾼 같은 목표인지. 흔한 말을 뺀 낱말이 절반 넘게 겹치면 같다고 본다 */
export function sameGoal(a: string, b: string): boolean {
  const x = words(a), y = new Set(words(b)), n = Math.min(x.length, y.size); return a === b || n > 0 && x.filter((s) => y.has(s)).length / n >= 0.5;
}
/** 목표를 세울 때 알아야 할 형편 */
function standing(w: World, p: Person): string[] {
  const k = w.will, g = k.goals[p.id], r = self(w, p.id), day = r.blocks.reduce((n, b) => n + b.end - b.start, 0) * r.wage;
  const near = Object.entries(w.bonds).filter(([key]) => key.split('|').includes(p.id)).map(([key, bond]) => ({ id: key.split('|').find((x) => x !== p.id)!, bond })).filter((x) => find(w, x.id)).sort((a, b) => b.bond - a.bond).slice(0, 5);
  const mine = k.debts.filter((d) => d.to === p.id), past = (k.ended[p.id] ?? []).slice(-3);
  return [
    g ? `지금 목표: ${g.text}. ${progress(w, p.id)}` : '지금은 정해 둔 목표가 없다.',
    ...(past.length ? [`지난 목표: ${past.map((x) => `${x.text}(${x.how === 'achieved' ? '이룸' : '그만둠'})`).join(', ')}.`] : []),
    ...(k.skills[p.id]?.length ? [`익힌 것: ${k.skills[p.id]!.join(', ')}.`] : []),
    `지갑에 ${won(p.money)}이 있다. ${day ? `하루 일하면 ${won(day)}쯤 벌고, ` : ''}집세로 매주 ${won(RENT)}이 나간다.`,
    ...(mine.length ? [`${mine.map((d) => `${nm(w, d.from)}에게 ${won(d.amount)}`).join(', ')}을 빌렸다.`] : []),
    ...matters(w).filter((x) => x.weight > 1 && x.about !== p.id).slice(0, 2).map((x) => `지금 마을 형편: ${x.text}.`),
    `외로움은 100 가운데 ${Math.round(p.lonely)}, 지루함은 ${Math.round(p.boredom)}이다.`,
    near.length ? `아는 사람: ${near.map((x) => `${nm(w, x.id)}(친한 정도 ${Math.round(x.bond)})`).join(', ')}.` : '아직 아는 사람이 거의 없다.',
  ];
}
/** 이야기할 때 쓰는 말. 몇 번째인지까지 세어 말하는 사람은 없다 */
export function howFar(w: World, id: string): string {
  const g = w.will.goals[id]; if (!g) return '';
  if (!g.paid) return `${josa.eul(g.need || g.text)} 살 돈을 모으고 있다`;
  if (g.kind === 'near') return g.done > 2 ? '자주 만나 이야기하고 있다' : '아직 몇 번 이야기하지 못했다';
  const n = g.done / g.times; return !g.done ? '아직 시작하지 못했다' : n < 0.35 ? '막 시작했다' : n < 0.75 ? '반쯤 했다' : '거의 다 했다';
}
export function progress(w: World, id: string): string {
  const g = w.will.goals[id], p = find(w, id); if (!g || !p) return '';
  if (g.kind === 'near') return `${josa.gwa(nm(w, g.with!))} 친한 정도가 ${g.from}에서 ${Math.round(bondOf(w, id, g.with!))}이 되었고, ${nearAt(g.from)}이면 이룬 셈이다. ${g.done ? `그동안 ${g.done}일 만나 이야기했다` : '아직 만나 이야기하지 못했다'}`;
  if (!g.paid) return `${josa.eul(g.need || g.text)} 마련할 ${won(g.cost)} 가운데 ${won(Math.min(g.cost, Math.max(0, p.money - RENT)))}을 모았다`;
  return g.kind === 'get' ? '손에 넣었다' : !g.done ? '아직 시작하지 못했다' : `${g.times}번 가운데 ${g.done}번 했다`;
}

/** 써낸 목표가 이 마을에서 해 볼 수 있는 일인지. 이룰 수 있는지는 따지지 않는다 */
export function refusePlan(w: World, who: string, x: Plan): string | null {
  const text = (s: unknown, min: number, max: number) => typeof s === 'string' && s.length >= min && s.length <= max;
  if (!Object.hasOwn(AIMS, x.kind) || !text(x.text, 3, 50) || !text(x.why, 0, 100) || !text(x.act, 2, 30) || !text(x.need, 0, 24)) return '알아볼 수 없는 목표';
  if (x.place !== 'home' && !spots(w).includes(x.place)) return '갈 수 없는 곳';
  if (!Number.isInteger(x.times) || x.times < 1 || x.times > 40 || !Number.isInteger(x.cost) || x.cost < 0 || x.cost > 1_000_000) return '셀 수 없는 수';
  if (x.kind === 'near' && (!x.with || x.with === who || !find(w, x.with))) return '만날 수 없는 사람';
  if (x.cost > 0 && (x.cost < 100 || !x.need) || x.kind === 'get' && !x.cost) return '값이 없는 물건';
  return null;
}

function resolveAim(c: Context, q: Question): void {
  const { w, t } = c, k = w.will, id = q.who, old = k.goals[id];
  if (!q.thought) return;
  k.next[id] = t + (q.answer === 'keep' ? 8 : 10) * DAY;
  if (q.answer === 'keep') return;
  if (old && q.answer === 'new' && q.plan && (q.plan.kind === 'near' || old.kind === 'near' ? q.plan.with === old.with : sameGoal(old.text, q.plan.text))) return; // 말만 바꾼 같은 목표면 하던 것을 이어 간다
  if (old) end(c, id, 'dropped', q.answer === 'new' ? '마음이 다른 데로 옮겨 감' : q.reason, true);
  if (q.answer !== 'new' || !q.plan || refusePlan(w, id, q.plan)) return;
  const x = q.plan, bond = x.with ? Math.round(bondOf(w, id, x.with)) : 0;
  k.own[id] = true;
  k.goals[id] = { ...x, id: ++k.count, at: t, seq: log(c, 'aimed', id, x.place === 'home' ? homeOf(w, id) : x.place, x.text, x.why, { ...(x.with ? { other: x.with } : {}), data: { kind: x.kind, cost: x.cost, times: x.times, thought: true } }), paid: x.cost === 0, done: 0, last: -1, helpers: [], from: bond };
  k.next[id] = t + 10 * DAY; // 옛 목표를 접을 때 내일로 당겨진 것을 되돌린다
}

function end(c: Context, id: string, how: 'achieved' | 'dropped', reason: string, thought = false): number {
  const { w, t } = c, k = w.will, g = k.goals[id]!, place = g.place === 'home' ? homeOf(w, id) : g.place;
  const seq = log(c, how, id, place, g.text, reason, { ...(g.with ? { other: g.with } : {}), cause: g.seq, data: { kind: g.kind, done: g.done, days: Math.round((t - g.at) / DAY), ...mark(thought) } });
  delete k.goals[id];
  k.ended[id] = [...(k.ended[id] ?? []), { text: g.text, how, at: t, seq }].slice(-8);
  k.next[id] = Math.min(k.next[id] ?? Infinity, t + DAY);
  return seq;
}
function achieve(c: Context, id: string): void {
  const { w, t } = c, k = w.will, g = k.goals[id]!, helpers = g.helpers.filter((x) => find(w, x)), p = find(w, id)!;
  const seq = end(c, id, 'achieved', helpers.length ? `${helpers.map((x) => nm(w, x)).join(', ')}의 도움으로` : g.why);
  w.town.strain[id] = Math.max(0, (w.town.strain[id] ?? 0) - 6); p.boredom = Math.max(0, p.boredom - 30);
  for (const x of helpers) { const key = bondKey(id, x); w.bonds[key] = closer(w.bonds[key] ?? 0, 8); }
  if (g.kind === 'make') k.works = [...k.works, { who: [id, ...helpers], text: g.text, place: g.place, at: t, seq }].slice(-200);
  if (g.kind === 'learn') for (const x of [id, ...helpers]) k.skills[x] = [...new Set([...(k.skills[x] ?? []), g.text])].slice(-6);
  if (g.kind === 'gather') invite(c, id, g, seq);
}

// ── 목표를 향해 하루하루 ──
/** 오늘 할 수 있는 한 걸음. 남의 목표를 돕기로 했으면 그것도 */
export function stepsOf(w: World, p: Person, t: number): { goal: Goal; owner: string; place: string; activity: string; reason: string; minutes: number }[] {
  const k = w.will, out: ReturnType<typeof stepsOf> = [];
  for (const [owner, g] of Object.entries(k.goals)) {
    if ((owner !== p.id && !g.helpers.includes(p.id)) || !g.paid || g.kind === 'get') continue;
    if (g.kind === 'near') {
      const q = owner === p.id ? find(w, g.with!) : undefined;
      if (q && !q.goal && q.action?.begun != null && q.action.kind !== 'sleep' && !away(w, q.id) && q.place !== homeOf(w, q.id) && !q.place.startsWith('home-') && q.place !== 'apartment' && isOpen(w, q.place, t) && t - (w.talked[bondKey(p.id, q.id)] ?? 0) > 6 * HOUR)
        out.push({ goal: g, owner, place: q.place, activity: `${josa.eul(nm(w, q.id))} 만나러 가기`, reason: g.text, minutes: 40 });
      continue;
    }
    if (g.last === civilDay(t) && owner === p.id || g.done >= g.times) continue;
    out.push({ goal: g, owner, place: g.place === 'home' ? homeOf(w, owner) : g.place, activity: g.act, reason: owner === p.id ? g.text : `${nm(w, owner)}의 ‘${g.text}’ 돕기`, minutes: 80 });
  }
  return out;
}
/** 목표를 위해 시간을 보내고 났을 때 */
export function stepped(c: Context, p: Person, a: Action): void {
  const g = c.w.will.goals[a.aim!];
  if (!g || g.kind === 'near' || a.begun === null || c.t - a.begun < 30 * 60) return;
  const today = civilDay(c.t);
  if (p.id === a.aim) { if (g.last === today) return; g.last = today; }
  g.done++;
  if (a.place === 'farm') tend(c, 1);
  if (g.done >= g.times && find(c.w, a.aim!)) achieve(c, a.aim!);
}
/** 밭일을 거든 손. 작물이 조금 더 자라고, 병이 든 밭은 조금 일찍 회복한다 */
export function tend(c: Context, n: number): void {
  const { w, t } = c, m = w.market, b = w.woe.blight;
  m.tended = t; m.crop = m.crop.map((g) => Math.min(1000, g + n * 3));
  if (b) b.until -= n * 0.35 * DAY;
}
export function bought(c: Context, p: Person): void { const g = c.w.will.goals[p.id]; if (!g || g.paid) return; g.paid = true; if (g.kind === 'get') achieve(c, p.id); }
/** 새벽마다: 가까워졌는지, 기다리던 사람이 아직 있는지 */
export function willDaily(c: Context): void {
  const { w, t } = c, k = w.will;
  for (const [id, g] of Object.entries(k.goals)) {
    if (g.with && !find(w, g.with)) end(c, id, 'dropped', `${josa.i(nm(w, g.with))} 이제 마을에 없음`);
    else if (g.kind === 'near' && g.done && bondOf(w, id, g.with!) >= nearAt(g.from)) achieve(c, id);
  }
  // 오래된 말은 더 옮기지 않는다. 무슨 말이었는지는 한동안 남겨, 같은 말이 새 소문처럼 다시 돌지 않게 한다
  for (const r of k.rumors) { const gone = w.town.gone.findLast((g) => g.id === r.about); if (t - r.at > 21 * DAY || t - r.last > 14 * DAY || gone && !find(w, r.about) && t - gone.at > 7 * DAY) r.heard = {}; }
  k.rumors = k.rumors.filter((r) => t - r.at < 60 * DAY);
  tiesDaily(w, t); spendDaily(c);
}

// ── 모임 ──
export function invite(c: Context, host: string, g: Pick<Goal, 'text' | 'place' | 'helpers'>, seq: number): void {
  const { w, t } = c, k = w.will, off = [2, 3, 4, 5].find((d) => { const day = civilDay(t) + d; return weekday(day) === self(w, host).off; }) ?? 3;
  const at = midnightOf(civilDay(t) + off) + 15 * HOUR, id = ++k.count, place = g.place === 'home' ? 'plaza' : g.place;
  k.parties.push({ id, host, text: g.text, place, at, seq, yes: [host, ...g.helpers.filter((x) => find(w, x))], no: [] });
  const guests = w.people.filter((p) => p.id !== host && !g.helpers.includes(p.id) && ageOf(w, p.id) >= 13 && bondOf(w, host, p.id) >= 8).sort((a, b) => bondOf(w, host, b.id) - bondOf(w, host, a.id)).slice(0, 10);
  for (const p of guests) {
    const bond = Math.round(bondOf(w, host, p.id)), work = shiftsOn(w, self(w, p.id), civilDay(at)).some((s) => s.from < at + HOUR && s.to > at);
    pose(c, { who: p.id, about: host, kind: 'invite', ref: id, place, minutes: 60, fallback: bond + p.lonely * 0.3 + random(w.rng, w.seed, 'will') * 40 > 45 ? 'go' : 'skip', options: [{ id: 'go', label: '모임에 가기' }, { id: 'skip', label: '가지 않기' }],
      facts: [`${josa.i(nm(w, host))} 모임을 연다며 와 달라고 했다. ${g.text}. ${off}일 뒤 오후 3시, ${placeName(place)}이다.`, `${josa.gwa(nm(w, host))} 친한 정도는 100 가운데 ${bond}이다. 외로움은 ${Math.round(p.lonely)}이다.`, ...(work ? ['그 시간에는 일을 해야 해서, 가겠다고 해도 못 갈 수 있다.'] : [])] });
  }
}
export const partyFor = (w: World, id: string, t: number, travel: (place: string) => number): Will['parties'][number] | null => w.will.parties.find((x) => x.yes.includes(id) && t >= x.at - travel(x.place) - 900 && t < x.at + 90 * 60) ?? null;
export function holdParties(c: Context): void {
  const { w, t } = c, k = w.will;
  for (const x of [...k.parties]) {
    if (t < x.at + 30 * 60) continue;
    k.parties = k.parties.filter((y) => y !== x);
    const here = w.people.filter((p) => p.place === x.place && !p.goal && p.action?.begun != null && !away(w, p.id)), came = here.filter((p) => x.yes.includes(p.id));
    if (x.labor) {
      if (!came.length) { log(c, 'cancelled', x.host, x.place, x.text, '아무도 오지 않음', { cause: x.seq, data: { party: true } }); continue; }
      const sick = w.woe.blight !== null; tend(c, came.length);
      for (const p of came) { p.lonely = Math.max(0, p.lonely - 30); p.fatigue = Math.min(100, p.fatigue + 6); }
      log(c, 'labor', x.host, x.place, x.text, '', { cause: x.seq, data: { n: came.length, who: came.map((p) => p.id).join(','), sick } });
      continue;
    }
    if (x.town ? !came.length : !came.some((p) => p.id === x.host)) { if (find(w, x.host)) log(c, 'cancelled', x.host, x.place, x.text, x.town ? '아무도 오지 않음' : '연 사람이 오지 못함', { cause: x.seq, data: { party: true } }); continue; }
    const seq = log(c, 'gathering', x.host, x.place, x.text, '', { cause: x.seq, data: { n: came.length, who: came.map((p) => p.id).join(','), ...(x.town ? { town: true } : {}) } });
    for (let i = 0; i < came.length; i++) { came[i]!.lonely = Math.max(0, came[i]!.lonely - 50); for (let j = i + 1; j < came.length; j++) { const key = bondKey(came[i]!.id, came[j]!.id); w.bonds[key] = closer(w.bonds[key] ?? 0, 4); } }
    if (came.length === 1 && !x.town) { find(w, x.host)!.nudge = { reason: '모임에 아무도 오지 않음', seq }; w.town.strain[x.host] = (w.town.strain[x.host] ?? 0) + 3; }
  }
}

// ── 말이 만든 일 ──
/** 대화에서 실제로 하기로 한 일 하나. 한 말은 say에 그대로 남는다 */
export type Pact =
  | { kind: 'meet'; place: string; days: number; say: string }
  | { kind: 'lend'; from: string; amount: number; say: string }
  | { kind: 'team'; who: string; say: string }
  | { kind: 'tell'; by: string; about: string; say: string; tone: 'good' | 'bad' | 'plain'; bent: 'same' | 'more' | 'false'; rumor: number | null; origin: number | null };

/** 말한 대로 할 수 있으면 하고 true. 돈이 없거나 시간이 맞지 않으면 말로만 남는다 */
export function applyPact(c: Context, a: string, b: string, place: string, x: Pact, cause: number): boolean {
  const { w, t } = c, k = w.will, pa = find(w, a), pb = find(w, b), other = (id: string) => (id === a ? b : a), key = bondKey(a, b);
  if (!pa || !pb || a === b || typeof x.say !== 'string' || x.say.length > 90) return false;
  switch (x.kind) {
    case 'meet': return places[x.place] !== undefined && x.days >= 0 && x.days <= 7 && arrangeAt(c, a, b, x.place, x.days, x.say, cause);
    case 'lend': {
      if (x.from !== a && x.from !== b) return false;
      const from = x.from === a ? pa : pb, to = from === pa ? pb : pa, amount = Math.round(x.amount / 100) * 100;
      if (!(amount >= 500 && amount <= 200_000) || from.money < amount + 5000 || spouseOf(w, a) === b || k.debts.some((d) => bondKey(d.from, d.to) === key)) return false;
      from.money -= amount; to.money += amount; w.bonds[key] = closer(w.bonds[key] ?? 0, 4);
      k.debts.push({ id: ++k.count, from: from.id, to: to.id, amount, due: t + 14 * DAY, put: 0, seq: log(c, 'lent', from.id, place, '돈을 빌려줌', x.say, { other: to.id, cause, data: { given: amount } }) });
      return true;
    }
    case 'team': {
      const g = k.goals[x.who], friend = other(x.who);
      if (!g || (x.who !== a && x.who !== b) || g.helpers.includes(friend) || g.helpers.length >= 4 || g.kind === 'get' || g.kind === 'near') return false;
      g.helpers.push(friend); w.bonds[key] = closer(w.bonds[key] ?? 0, 4);
      log(c, 'teamed', friend, place, g.text, x.say, { other: x.who, cause, data: { kind: g.kind, thought: true } });
      return true;
    }
    case 'tell': return tell(c, x, a, b, place, cause);
  }
}

const pairs = (s: string): Set<string> => { const x = s.replace(/[^가-힣]/g, ''); return new Set(Array.from({ length: Math.max(0, x.length - 1) }, (_, i) => x.slice(i, i + 2))); };
/** 말투만 다르고 같은 이야기인지. 겹치는 두 글자의 몫으로 본다 */
export function sameTale(a: string, b: string): boolean { const x = pairs(a), y = pairs(b), n = Math.min(x.size, y.size); return n > 0 && [...x].filter((s) => y.has(s)).length / n >= 0.4; }

function tell(c: Context, x: Extract<Pact, { kind: 'tell' }>, a: string, b: string, place: string, cause: number): boolean {
  const { w, t } = c, k = w.will, by = x.by, to = by === a ? b : a;
  if ((by !== a && by !== b) || !find(w, x.about) || x.about === by || x.say.length < 4) return false;
  let r = k.rumors.find((y) => (x.rumor !== null ? y.id === x.rumor : x.origin !== null && y.origin === x.origin) && y.about === x.about)
    ?? k.rumors.find((y) => y.about === x.about && [y.first, ...Object.values(y.heard).map((h) => h.text)].some((s) => sameTale(s, x.say)));
  if (r && (!Object.keys(r.heard).length || r.heard[to])) return false; // 이미 지나간 말이거나 아는 말
  if (!r) { r = { id: ++k.count, about: x.about, origin: x.origin, first: x.say, at: t, last: t, by, heard: { [by]: { text: x.say, from: by, hop: 0, at: t } } }; k.rumors = [...k.rumors, r].slice(-120); }
  const hop = (r.heard[by]?.hop ?? 0) + 1;
  r.heard[to] = { text: x.say, from: by, hop, at: t }; r.last = t;
  const seq = log(c, 'rumor', by, place, x.say, '', { other: to, cause: r.origin ?? cause, data: { about: x.about, id: r.id, hop, tone: x.tone, bent: x.bent } });
  if (to === x.about) { face(c, r, to, by, seq); return true; }
  const key = bondKey(to, x.about), bond = w.bonds[key] ?? 0;
  if (x.tone === 'bad') w.bonds[key] = Math.max(0, Math.round((bond - 4) * 10) / 10); else if (x.tone === 'good') w.bonds[key] = closer(bond, 2);
  return true;
}
/** 자기 이야기를 알게 된 사람 */
function face(c: Context, r: Rumor, who: string, by: string, seq: number): void {
  const { w, t } = c, source = r.by !== who && find(w, r.by) ? r.by : by;
  pose(c, { who, about: source, kind: 'rumor', ref: t, place: homeOf(w, who), minutes: 60, fallback: 'laugh', data: { id: r.id, seq, by: source }, options: [{ id: 'laugh', label: '웃어넘기기' }, { id: 'correct', label: '사람들에게 바로 알리기' }, { id: 'confront', label: `처음 말한 ${nm(w, source)}에게 따지기` }],
    facts: [`마을에 나를 두고 이런 말이 돈다: "${r.heard[who]!.text}"`, ...(r.first !== r.heard[who]!.text ? [`처음에는 이런 말이었다고 한다: "${r.first}"`] : []), `${josa.i(nm(w, source))} 처음 꺼낸 말이고, 지금까지 ${Object.keys(r.heard).length}명이 안다. ${josa.gwa(nm(w, source))} 친한 정도는 100 가운데 ${Math.round(bondOf(w, who, source))}이다.`] });
}
/** 이야기를 나누다가, 친한 사람이 그 사람에 대한 소문을 귀띔해 준다 */
export function whisper(c: Context, a: string, b: string, place: string, cause: number): void {
  const { w, t } = c, k = w.will;
  for (const [from, to] of [[a, b], [b, a]] as const) {
    const r = k.rumors.find((x) => x.about === to && x.heard[from] && !x.heard[to] && x.by !== from);
    if (!r || bondOf(w, from, to) < 30 || random(w.rng, w.seed, 'will') > 0.5) continue;
    const text = r.heard[from]!.text;
    r.heard[to] = { text, from, hop: r.heard[from]!.hop + 1, at: t };
    face(c, r, to, from, log(c, 'rumor', from, place, text, '', { other: to, cause, data: { about: to, id: r.id, hop: r.heard[to]!.hop, tone: 'plain', warn: true } }));
    return;
  }
}

// ── 빌린 돈 ──
function askDebt(c: Context, d: Will['debts'][number]): void {
  const { w, t } = c, p = find(w, d.to), q = find(w, d.from);
  if (!p || !q) { w.will.debts = w.will.debts.filter((x) => x !== d); return; }
  d.due = t + 7 * DAY;
  const able = p.money >= d.amount;
  pose(c, { who: d.to, about: d.from, kind: 'repay', ref: d.id, place: homeOf(w, d.to), minutes: 60, fallback: able && p.money > d.amount + 20000 ? 'pay' : 'delay', options: [...(able ? [{ id: 'pay', label: `${won(d.amount)} 갚기` }] : []), { id: 'delay', label: '한 주만 더 기다려 달라고 하기' }, { id: 'deny', label: '갚지 않기로 하기' }],
    facts: [`${nm(w, d.from)}에게 빌린 ${won(d.amount)}을 갚기로 한 날이다.${d.put ? ` 이미 ${d.put}번 미뤘다.` : ''}`, `지갑에 ${won(p.money)}이 있고 매주 집세로 ${won(RENT)}이 나간다.`, `${josa.gwa(nm(w, d.from))} 친한 정도는 100 가운데 ${Math.round(bondOf(w, d.to, d.from))}이다. 갚지 않으면 사이가 틀어진다.`] });
}

/** 답이 온 뒤 */
export function resolveWill(c: Context, q: Question): void {
  const { w, t } = c, k = w.will, reason = (rule: string) => q.reason || rule;
  switch (q.kind) {
    case 'aim': resolveAim(c, q); return;
    case 'chill': case 'olive': resolveTies(c, q); return;
    case 'spend': resolveSpend(c, q); return;
    case 'invite': { const x = k.parties.find((y) => y.id === q.ref); if (x) (q.answer === 'go' ? x.yes : x.no).push(q.who); return; }
    case 'repay': {
      const d = k.debts.find((x) => x.id === q.ref), p = find(w, q.who)!, lender = d && find(w, d.from);
      if (!d || !lender) return;
      const key = bondKey(d.from, d.to), home = homeOf(w, d.from), done = () => { k.debts = k.debts.filter((x) => x !== d); };
      if (q.answer === 'pay' && p.money >= d.amount) { p.money -= d.amount; lender.money += d.amount; w.bonds[key] = closer(w.bonds[key] ?? 0, 6); log(c, 'repaid', d.to, home, '빌린 돈을 갚음', reason('약속한 날이라서'), { other: d.from, cause: d.seq, data: { given: d.amount, ...mark(q.thought) } }); done(); return; }
      const lower = (n: number) => { w.bonds[key] = Math.max(0, Math.round(((w.bonds[key] ?? 0) - n) * 10) / 10); };
      if (q.answer === 'deny') { lower(25); const seq = log(c, 'dodged', d.to, home, '빌린 돈을 갚지 않기로 함', reason('갚을 길이 없어서'), { other: d.from, cause: d.seq, data: { amount: d.amount, ...mark(q.thought) } }); w.rifts[key] ??= { seq, at: t }; done(); return; }
      d.put++; lower(3); d.due = t + 7 * DAY;
      log(c, 'delayed', d.to, home, '돈 갚는 날을 미룸', reason('아직 돈이 모자라서'), { other: d.from, cause: d.seq, data: { amount: d.amount, put: d.put, ...mark(q.thought) } });
      return;
    }
    case 'rumor': {
      const id = Number(q.data!.id), by = String(q.data!.by), cause = Number(q.data!.seq);
      if (q.answer === 'laugh') { if (q.thought) log(c, 'choice', q.who, q.place, '자기 소문을 웃어넘김', q.reason, { cause, data: { thought: true } }); return; }
      k.rumors = k.rumors.filter((r) => r.id !== id);
      const seq = log(c, 'cleared', q.who, 'plaza', q.answer === 'correct' ? '소문을 바로잡음' : '소문을 따짐', reason('사실과 달라서'), { ...(q.answer === 'confront' ? { other: by } : {}), cause, data: mark(q.thought) as Record<string, true> });
      if (q.answer !== 'confront' || !find(w, by)) return;
      const key = bondKey(q.who, by); w.bonds[key] = Math.max(0, Math.round(((w.bonds[key] ?? 0) - 12) * 10) / 10); w.rifts[key] ??= { seq, at: t };
    }
  }
}

/** 마을을 떠났거나 세상을 떠난 사람의 뜻을 접는다. 남긴 것과 소문은 그대로 둔다 */
export function forgetWill(w: World, id: string): void {
  const k = w.will;
  for (const table of [k.goals, k.own, k.next, k.ended, k.skills]) delete (table as Record<string, unknown>)[id];
  for (const g of Object.values(k.goals)) g.helpers = g.helpers.filter((x) => x !== id);
  k.debts = k.debts.filter((d) => d.from !== id && d.to !== id); k.parties = k.parties.filter((x) => x.host !== id);
  for (const x of k.parties) x.yes = x.yes.filter((y) => y !== id);
  for (const r of k.rumors) if (r.by !== id) delete r.heard[id];
  forgetTies(w, id); forgetSpend(w, id);
}
