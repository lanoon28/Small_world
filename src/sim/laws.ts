// 주민이 스스로 만드는 규칙과 풍습. 이름과 까닭과 숫자는 주민이 쓰고, 마을은 가진 돈과 시간 안에서 그대로 시행한다.
import { draw, vegPrice, type Shop } from './economy.ts';
import * as josa from './josa.ts';
import type { Region } from './land.ts';
import { places } from './map.ts';
import { pose } from './pose.ts';
import { random } from './rng.ts';
import { adults, ageOf, away, childrenOf, grown, homeOf, info, self, SHOPS } from './roles.ts';
import { civilDay, DAY, HOUR, midnightOf, secondOfDay, weekday } from './time.ts';
import { placeName, spots } from './will.ts';
import { matters } from './matters.ts';
import { log, type Context, type Person, type Question, type World } from './types.ts';
import { won } from './won.ts';

export const DAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
/** 규칙이 실제로 하는 일. 숫자는 모두 주민이 정한다 */
export type Effect =
  | { kind: 'tax'; on: 'wage' | 'rich'; percent: number }
  | { kind: 'levy'; amount: number }
  | { kind: 'dole'; to: 'poor' | 'old' | 'kids' | 'all'; amount: number }
  | { kind: 'feast'; place: string; every: 7 | 14 | 28; cost: number }
  | { kind: 'ban'; place: string; from: number; to: number; fine: number }
  | { kind: 'rest'; day: number }
  | { kind: 'cap'; shop: Shop; price: number }
  | { kind: 'thing'; place: string; cost: number }
  | { kind: 'labor'; day: number }
  | { kind: 'word' };
export type Motion = { title: string; why: string; effect: Effect; repeal: number | null };
export type Law = { id: number; title: string; why: string; by: string; at: number; seq: number; yes: number; no: number; effect: Effect; next: number };
export type Laws = {
  count: number; list: Law[];
  motion: (Motion & { by: string; at: number; seq: number; asked: boolean; votes: Record<string, 'yes' | 'no'> }) | null;
  /** 주민이 세운 것 */
  things: { title: string; place: string; at: number; by: string; seq: number }[];
  past: { title: string; how: 'rejected' | 'repealed'; at: number }[];
  /** 이번 주에 걷은 세금 */
  taken: number;
  /** 앞사람이 안건을 내지 않으면 이어서 물을 사람 */
  line: string[];
};
export const createLaws = (): Laws => ({ count: 0, list: [], motion: null, things: [], past: [], taken: 0, line: [] });
/** 실제로 하는 일이 있는 규칙의 수와, 벌 없는 약속의 수. 약속은 두 달이 지나면 흐지부지된다 */
export const MAX_LAWS = 8, MAX_WORDS = 3, WORD_LIFE = 60 * DAY;
const LIMIT: Record<Shop, [number, number]> = { cafe: [500, 2000], bakery: [300, 1200] };
const RICH = 200_000, POOR = 40_000;

const mark = (q: { thought: boolean }): { thought?: true } => (q.thought ? { thought: true } : {});
const of = <K extends Effect['kind']>(w: World, kind: K): (Law & { effect: Extract<Effect, { kind: K }> })[] => (w.laws?.list ?? []).filter((l) => l.effect.kind === kind) as never;
const clock = (h: number): string => `${h}시`;

/** 규칙이 무엇을 하는지 한 문장 */
export function terms(e: Effect): string {
  switch (e.kind) {
    case 'tax': return e.on === 'wage' ? `번 돈에서 ${e.percent}%를 걷어 마을 금고에 넣는다` : `${won(RICH)}이 넘게 가진 사람에게서 넘는 돈의 ${e.percent}%를 매주 걷는다`;
    case 'levy': return `어른마다 매주 ${won(e.amount)}씩 마을 금고에 낸다`;
    case 'dole': return `매주 ${{ poor: `가진 돈이 ${won(POOR)}이 안 되는 사람`, old: '일흔 살이 넘은 사람', kids: '아이를 키우는 집', all: '모든 어른' }[e.to]}에게 마을 금고에서 ${won(e.amount)}씩 준다`;
    case 'feast': return `${{ 7: '매주', 14: '두 주마다', 28: '네 주마다' }[e.every]} 토요일 저녁 ${placeName(e.place)}에 모두 모인다${e.cost ? `. 한 번에 마을 돈 ${won(e.cost)}을 쓴다` : ''}`;
    case 'ban': return `${clock(e.from)}부터 ${clock(e.to)}까지 ${placeName(e.place)}에 놀러 가지 않는다${e.fine ? `. 들키면 ${won(e.fine)}을 낸다` : ''}`;
    case 'rest': return `${DAYS[e.day]}에는 온 마을이 일을 쉰다`;
    case 'cap': return `${placeName(e.shop)}의 ${e.shop === 'cafe' ? '식사' : '빵'} 값을 ${won(e.price)}보다 비싸게 받지 않는다`;
    case 'thing': return `마을 돈 ${won(e.cost)}을 들여 ${placeName(e.place)}에 세운다`;
    case 'labor': return `매주 ${DAYS[e.day]} 저녁 6시에 모두 밭에 나가 농사일을 함께 한다`;
    case 'word': return '벌은 없고 서로 지키기로 약속한다';
  }
}

/** 돈이나 때만 다를 뿐 같은 일을 하는 규칙이 이미 있는지. 주민이 비슷한 안건을 되풀이하지 않게 묻는 쪽에서만 쓴다 */
export function sameAim(w: World, e: Effect): boolean {
  const aim = (x: Effect) => [x.kind, 'on' in x ? x.on : 'to' in x && x.kind === 'dole' ? x.to : 'shop' in x ? x.shop : 'place' in x ? x.place : ''].join();
  return e.kind !== 'word' && e.kind !== 'thing' && w.laws.list.some((l) => aim(l.effect) === aim(e));
}
export function refuseMotion(w: World, x: Motion): string | null {
  const text = (s: unknown, min: number, max: number) => typeof s === 'string' && s.length >= min && s.length <= max, int = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi, e = x.effect;
  if (!text(x.title, 3, 40) || !text(x.why, 0, 100)) return '알아볼 수 없는 안건';
  if (x.repeal !== null) return w.laws.list.some((l) => l.id === x.repeal) ? null : '없는 규칙';
  const words = w.laws.list.filter((l) => l.effect.kind === 'word').length;
  if (e.kind === 'word' ? words >= MAX_WORDS : e.kind !== 'thing' && w.laws.list.length - words >= MAX_LAWS) return e.kind === 'word' ? '말뿐인 약속이 이미 많음' : '규칙이 너무 많음';
  if (w.laws.things.some((y) => y.title === x.title)) return '이미 세운 것';
  if (w.laws.list.some((l) => l.title === x.title || JSON.stringify(l.effect) === JSON.stringify(e) && e.kind !== 'word')) return '이미 있는 규칙';
  if ('place' in e && !spots(w).includes(e.place)) return '갈 수 없는 곳';
  switch (e.kind) {
    case 'tax': return ['wage', 'rich'].includes(e.on) && int(e.percent, 1, 50) ? null : '걷을 수 없는 세금';
    case 'levy': return int(e.amount, 100, 50_000) ? null : '걷을 수 없는 돈';
    case 'dole': return ['poor', 'old', 'kids', 'all'].includes(e.to) && int(e.amount, 100, 50_000) ? null : '줄 수 없는 돈';
    case 'feast': return [7, 14, 28].includes(e.every) && int(e.cost, 0, 200_000) ? null : '열 수 없는 모임';
    case 'ban': return int(e.from, 0, 23) && int(e.to, 0, 24) && e.from !== e.to && int(e.fine, 0, 50_000) ? null : '정할 수 없는 시간';
    case 'rest': return int(e.day, 0, 6) && !of(w, 'rest').length ? null : '쉴 수 없는 날';
    case 'cap': return !SHOPS.includes(e.shop) || !int(e.price, ...LIMIT[e.shop]) ? '정할 수 없는 값' : e.price > w.market.menu[e.shop] * 1.25 ? '지금 값보다 훨씬 높아 아무것도 바꾸지 않는 값' : null;
    case 'thing': return int(e.cost, 5000, 1_000_000) ? null : '정할 수 없는 값';
    case 'labor': return int(e.day, 0, 6) && !of(w, 'labor').length ? null : '정할 수 없는 날';
    case 'word': return null;
    default: return '모르는 규칙';
  }
}

// ── 안건 내기와 투표 ──
/** 수요일 저녁 한 사람이 안건을 떠올리고, 목요일 저녁 모두가 찬반을 적는다 */
export function lawEvening(c: Context): void {
  const { w, t } = c, k = w.laws, day = weekday(civilDay(t));
  if (day === 4 && k.motion && !k.motion.asked) { k.motion.asked = true; for (const p of adults(w)) if (!away(w, p.id)) askVote(c, p); return; }
  if (day !== 3 || !w.mind || k.motion) return;
  // 요즘 힘들었던 사람일수록 먼저 떠올린다
  const list = adults(w).filter((p) => !away(w, p.id) && !w.kin.ill[p.id] && !w.town.going[p.id]).map((p) => ({ p, s: random(w.rng, w.seed, 'laws') * 12 + Math.min(10, w.town.strain[p.id] ?? 0) })).sort((a, b) => b.s - a.s);
  k.line = list.slice(0, 3).map(({ p }) => p.id);
  nextVoice(c);
}
export function nextVoice(c: Context): void {
  const { w, t } = c, id = w.laws.line.shift(), p = w.people.find((x) => x.id === id);
  if (p) pose(c, { who: p.id, kind: 'motion', ref: t, place: homeOf(w, p.id), minutes: 90, fallback: 'none', options: [{ id: 'none', label: '내지 않는다' }, { id: 'new', label: '새 안건' }, { id: 'repeal', label: '있는 규칙 없애기' }], facts: townState(w, p) });
}
function townState(w: World, p: Person): string[] {
  const all = adults(w), poor = all.filter((x) => x.money < POOR), lonely = all.filter((x) => x.lonely > 60), old = w.people.filter((x) => ageOf(w, x.id) >= 70), kids = w.people.filter((x) => !grown(w, x.id)), m = w.market;
  const now = matters(w).filter((x) => x.weight > 1).slice(0, 4);
  return [
    ...(now.length ? [`지금 마을이 겪는 어려움: ${now.map((x) => x.text).join('. ')}.`] : []),
    `마을에는 ${w.people.length}명이 산다. 어른이 ${all.length}명${kids.length ? `, 아이가 ${kids.length}명` : ''}${old.length ? `, 일흔이 넘은 이가 ${old.length}명` : ''}이다. 마을 금고에는 ${won(m.till.town)}이 있다.`,
    ...(poor.length ? [`집세도 빠듯한 사람이 ${poor.length}명이다.`] : []), ...(lonely.length > 1 ? [`요즘 외로워 보이는 사람이 ${lonely.length}명이다.`] : []), ...(m.lost.rabbit > 900 ? ['토끼가 밭을 많이 뜯었다.'] : []),
    ...(w.woe.blight ? ['여럿이 밭일을 거들면 병든 밭이 조금 일찍 살아난다.'] : []), ...(w.woe.plague?.known ? ['같은 자리에 있으면 병이 옮는다.'] : []),
    ...SHOPS.map((s) => (m.shut[s] ? `${josa.i(places[s]!.name)} 문을 닫았다.` : `${placeName(s)} ${s === 'cafe' ? '식사는' : '빵은'} ${won(m.menu[s])}이다.`)),
    ...(Object.keys(w.rifts).length ? [`다투고 풀지 않은 사이가 ${Object.keys(w.rifts).length}쌍 있다.`] : []),
    `나는 ${self(w, p.id).job}이고, 하루에 ${won(self(w, p.id).blocks.reduce((n, b) => n + b.end - b.start, 0) * self(w, p.id).wage)}쯤 번다. 지갑에 ${won(p.money)}이 있고, 피로가 100 가운데 ${Math.round(p.fatigue)}, 외로움이 ${Math.round(p.lonely)}, 지루함이 ${Math.round(p.boredom)}이다.`,
    `내가 좋아하는 곳은 ${Object.entries(self(w, p.id).tastes).filter(([id, n]) => n >= 3 && places[id]).map(([id]) => places[id]!.name).join(', ') || '집'}이다.${Object.keys(w.rifts).filter((x) => x.split('|').includes(p.id)).map((x) => ` ${josa.gwa(info(w, x.split('|').find((y) => y !== p.id)!).name)} 다툰 채다.`).join('')}`,
    w.laws.list.length ? `지금 있는 규칙: ${w.laws.list.map((l) => `${l.title}(${terms(l.effect)})`).join('. ')}.` : '아직 마을에서 정한 규칙이 하나도 없다.',
    ...(w.laws.past.length ? [`전에 부결되거나 없앤 것: ${w.laws.past.slice(-4).map((x) => x.title).join(', ')}.`] : []),
  ];
}
/** 이 사람에게 어떤 일이 생기는지 */
function mine(w: World, p: Person, e: Effect): string {
  const r = self(w, p.id), week = r.blocks.reduce((n, b) => n + b.end - b.start, 0) * r.wage * 6;
  switch (e.kind) {
    case 'tax': return e.on === 'wage' ? (week ? `나는 한 주에 ${won(Math.round((week * e.percent) / 100))}쯤 내게 된다.` : '나는 번 돈이 없어 내지 않는다.') : p.money > RICH ? `나는 매주 ${won(Math.round(((p.money - RICH) * e.percent) / 100))}쯤 내게 된다.` : '나는 가진 돈이 그만큼 안 되어 내지 않는다.';
    case 'dole': return deserves(w, p, e.to) ? '나는 받는 쪽이다.' : '나는 받지 않는다.';
    case 'cap': return r.blocks[0]?.place === e.shop ? '내가 일하는 가게의 값이다. 재료값이 오르면 버티기 어려울 수 있다.' : '나는 사 먹는 쪽이다.';
    case 'ban': case 'feast': case 'thing': { const n = r.tastes[e.place] ?? 0; return n >= 4 ? `${josa.eun(placeName(e.place))} 내가 가장 좋아하는 곳이다.` : n >= 2 ? `${josa.eun(placeName(e.place))} 내가 가끔 가는 곳이다.` : `${josa.eun(placeName(e.place))} 나는 잘 가지 않는 곳이다.`; }
    case 'rest': return r.off === e.day ? '나는 원래 그날 쉰다.' : week ? `나는 하루 벌이 ${won(Math.round(week / 6))}을 못 벌게 된다.` : '나는 일이 없어 달라지는 것이 없다.';
    case 'labor': return r.role === 'sora' || r.id === 'sora' ? '내가 맡은 밭이다. 일손이 늘면 한결 낫다.' : `나도 저녁에 나가 몸을 써야 한다. 지금 피로는 100 가운데 ${Math.round(p.fatigue)}이다.`;
    default: return '';
  }
}
/** 답이 없을 때 규칙이 고르는 쪽. 자기 형편만 본다 */
function leaning(w: World, p: Person, x: Motion): number {
  const e = x.effect, r = self(w, p.id), s = ((): number => { switch (e.kind) {
    case 'tax': return (e.on === 'wage' ? -e.percent / 20 : p.money > RICH ? -1 : 0.4) + r.duty * 0.12;
    case 'levy': return r.duty * 0.15 - e.amount / Math.max(8000, p.money) * 6;
    case 'dole': return deserves(w, p, e.to) ? 1 : r.duty * 0.12 - 0.2;
    case 'feast': case 'thing': return p.lonely / 80 + (r.tastes[e.place] ?? 0.5) / 5 - 0.4;
    case 'ban': return 0.3 - (r.tastes[e.place] ?? 0.5) / 4;
    case 'rest': return p.fatigue / 70 - 0.4;
    case 'cap': return r.blocks[0]?.place === e.shop ? -1 : 0.6;
    case 'labor': return r.duty * 0.15 - p.fatigue / 160 + (w.woe.blight ? 0.3 : 0);
    case 'word': return 0.3;
  } })();
  return x.repeal !== null ? -s : s;
}
function askVote(c: Context, p: Person): void {
  const { w } = c, x = w.laws.motion!;
  if (p.id === x.by) return;
  pose(c, { who: p.id, about: x.by, kind: 'assent', ref: x.seq, place: homeOf(w, p.id), minutes: 90, fallback: leaning(w, p, x) + (random(w.rng, w.seed, 'laws') - 0.5) * 0.8 > 0 ? 'yes' : 'no', options: [{ id: 'yes', label: '찬성' }, { id: 'no', label: '반대' }],
    facts: [x.repeal === null ? `${josa.i(info(w, x.by).name)} 마을 회의에 안건을 냈다. ${x.title}: ${terms(x.effect)}.` : `${josa.i(info(w, x.by).name)} 지금 있는 규칙을 없애자고 했다. ${x.title}: ${terms(x.effect)}.`, ...(x.why ? [`낸 까닭: ${x.why}`] : []), (x.repeal === null ? '' : '규칙이 있는 지금은 이렇다. ') + mine(w, p, x.effect), `나는 지갑에 ${won(p.money)}이 있다. 마을 금고에는 ${won(w.market.till.town)}이 있다. 남의 눈치를 보지 않고 내 형편과 생각대로 정한다.`].filter(Boolean) });
}
export function resolveLaw(c: Context, q: Question): void {
  const { w, t } = c, k = w.laws;
  if (q.kind === 'motion') {
    const x = q.motion;
    if (q.answer === 'none' && q.thought) { nextVoice(c); return; }
    if (q.answer === 'none' || !x || k.motion || refuseMotion(w, x)) return;
    const old = k.list.find((l) => l.id === x.repeal), what: Motion = old ? { ...x, title: old.title, effect: old.effect } : x;
    k.motion = { ...what, by: q.who, at: t, asked: false, votes: { [q.who]: 'yes' }, seq: log(c, 'proposed', q.who, 'plaza', what.title, x.why, { cause: old?.seq ?? null, data: { terms: terms(what.effect), kind: what.effect.kind, ...(old ? { repeal: true } : {}), ...mark(q) } }) };
    return;
  }
  if (k.motion?.seq !== q.ref) return;
  k.motion.votes[q.who] = q.answer as 'yes' | 'no';
  log(c, 'ballot', q.who, 'plaza', k.motion.title, q.reason, { cause: k.motion.seq, data: { law: k.motion.seq, vote: q.answer!, ...mark(q) } });
}
/** 모두 적어 냈으면 센다. 찬성이 더 많아야 한다 */
export function closeMotion(c: Context): void {
  const { w, t } = c, k = w.laws, x = k.motion;
  if (!x?.asked || w.questions.some((q) => q.kind === 'assent' && !q.done)) return;
  const all = Object.values(x.votes), yes = all.filter((v) => v === 'yes').length, no = all.length - yes, pass = yes > no, data = { yes, no, terms: terms(x.effect), kind: x.effect.kind };
  k.motion = null;
  if (!pass) { log(c, 'rejected', x.by, 'plaza', x.title, `찬성 ${yes}, 반대 ${no}`, { cause: x.seq, data: { ...data, ...(x.repeal !== null ? { repeal: true } : {}) } }); if (x.repeal === null) k.past = [...k.past, { title: x.title, how: 'rejected' as const, at: t }].slice(-12); return; }
  if (x.repeal !== null) {
    k.list = k.list.filter((l) => l.id !== x.repeal); k.past = [...k.past, { title: x.title, how: 'repealed' as const, at: t }].slice(-12);
    log(c, 'repealed', x.by, 'plaza', x.title, `찬성 ${yes}, 반대 ${no}`, { cause: x.seq, data }); return;
  }
  const seq = log(c, 'lawed', x.by, 'plaza', x.title, `찬성 ${yes}, 반대 ${no}`, { cause: x.seq, data }), e = x.effect;
  k.list.push({ id: ++k.count, title: x.title, why: x.why, by: x.by, at: t, seq, yes, no, effect: e, next: e.kind === 'feast' ? nextOn(t, 6) : e.kind === 'labor' ? nextOn(t, e.day) : 0 });
  if (e.kind === 'cap' && !w.market.shut[e.shop] && w.market.menu[e.shop] > e.price) {
    const before = w.market.menu[e.shop]; w.market.menu[e.shop] = e.price;
    log(c, 'menu', e.shop, e.shop, '값 내림', `${x.title} 규칙에 따라`, { cause: seq, data: { price: e.price, before } });
  }
}
/** 다음번 그 요일 저녁 6시 */
const nextOn = (t: number, day: number): number => { const d = civilDay(t); return midnightOf(d + ((day - weekday(d) + 7) % 7 || 7)) + 18 * HOUR; };

// ── 규칙이 하는 일 ──
/** 번 돈에서 떼는 세금. 금고에 넣고, 뗀 돈이 얼마인지 알려 준다 */
export function withhold(w: World, pay: number): number {
  const percent = Math.min(80, of(w, 'tax').filter((l) => l.effect.on === 'wage').reduce((n, l) => n + l.effect.percent, 0)), tax = Math.floor((pay * percent) / 100);
  w.market.till.town += tax; if (tax) w.laws.taken += tax;
  return tax;
}
export const capOf = (w: World, shop: Shop): number => Math.min(Infinity, ...of(w, 'cap').filter((l) => l.effect.shop === shop).map((l) => l.effect.price));
export const restsOn = (w: World, day: number): boolean => of(w, 'rest').some((l) => l.effect.day === weekday(day));
export function banned(w: World, place: string, t: number): (Law & { effect: Extract<Effect, { kind: 'ban' }> }) | null {
  const h = secondOfDay(t) / HOUR;
  return of(w, 'ban').find((l) => l.effect.place === place && (l.effect.from < l.effect.to ? h >= l.effect.from && h < l.effect.to : h >= l.effect.from || h < l.effect.to)) ?? null;
}
/** 책임감이 덜한 사람은 가끔 어긴다. 하루에 한 번 마음이 정해진다 */
export const dares = (w: World, id: string, law: Law, t: number): boolean => random({}, w.seed, `dare:${law.id}:${id}:${civilDay(t)}`) < 0.32 - self(w, id).duty * 0.055;
/** 금지된 곳에 가 있는 것을 누가 보면 벌금을 낸다 */
export function caught(c: Context, p: Person): void {
  const { w, t } = c, law = banned(w, p.place, t);
  if (!law || !grown(w, p.id)) return;
  const seen = w.people.find((q) => q !== p && q.place === p.place && !q.goal && q.action?.begun != null);
  if (!seen && random(w.rng, w.seed, 'laws') > 0.35) return;
  const paid = Math.min(p.money, law.effect.fine); p.money -= paid; w.market.till.town += paid;
  log(c, 'fined', p.id, p.place, law.title, seen ? `${info(w, seen.id).name}의 눈에 띔` : '지나던 사람이 봄', { ...(seen ? { other: seen.id } : {}), cause: law.seq, data: { fine: paid } });
}
const deserves = (w: World, p: Person, to: 'poor' | 'old' | 'kids' | 'all'): boolean => (to === 'all' ? true : to === 'poor' ? p.money < POOR : to === 'old' ? ageOf(w, p.id) >= 70 : childrenOf(w, p.id).some((k) => !grown(w, k) && homeOf(w, k) === homeOf(w, p.id)));

/** 월요일 새벽: 걷고 나눈다 */
export function lawWeek(c: Context): void {
  const { w } = c, m = w.market, all = adults(w);
  for (const l of w.laws.list) {
    const e = l.effect;
    if (e.kind === 'levy' || e.kind === 'tax' && e.on === 'rich') {
      let sum = 0, n = 0;
      for (const p of all) { const due = e.kind === 'levy' ? Math.min(p.money, e.amount) : Math.floor((Math.max(0, p.money - RICH) * e.percent) / 100); if (due) { p.money -= due; m.till.town += due; sum += due; n++; } }
      if (sum) log(c, 'taxed', 'town', 'plaza', l.title, terms(e), { cause: l.seq, data: { income: sum, n } });
    } else if (e.kind === 'dole') {
      let sum = 0, n = 0; const list = all.filter((p) => deserves(w, p, e.to));
      for (const p of list) { const got = draw(m, 'town', e.amount); if (got < e.amount) { m.till.town += got; break; } p.money += got; sum += got; n++; }
      if (list.length) log(c, 'doled', 'town', 'plaza', l.title, n < list.length ? '마을 금고가 비어 모두에게 주지 못함' : terms(e), { cause: l.seq, data: { given: sum, n, short: list.length - n } });
    }
  }
  const wage = of(w, 'tax').find((l) => l.effect.on === 'wage');
  if (w.laws.taken && wage) log(c, 'taxed', 'town', 'plaza', wage.title, terms(wage.effect), { cause: wage.seq, data: { income: w.laws.taken, n: all.length } });
  w.laws.taken = 0;
}
/** 새벽마다: 다가오는 모임날을 잡고, 돈이 모이면 세우기로 한 것을 세운다 */
export function lawDaily(c: Context): void {
  const { w, t } = c, k = w.laws, m = w.market;
  for (const l of [...k.list]) {
    const e = l.effect;
    if (e.kind === 'feast' && l.next - t < DAY * 1.5) {
      const cost = Math.min(e.cost, m.till.town); m.till.town -= cost; m.flow.out += cost;
      if (spots(w).includes(e.place) && l.next > t) w.will.parties.push({ id: ++w.will.count, host: l.by, text: l.title, place: e.place, at: l.next, seq: l.seq, yes: w.people.filter((p) => ageOf(w, p.id) >= 6).map((p) => p.id), no: [], town: true });
      l.next += e.every * DAY;
    } else if (e.kind === 'labor' && l.next - t < DAY * 1.5) {
      if (l.next > t) w.will.parties.push({ id: ++w.will.count, host: l.by, text: l.title, place: 'farm', at: l.next, seq: l.seq, yes: adults(w).filter((p) => ageOf(w, p.id) < 80).map((p) => p.id), no: [], town: true, labor: true });
      l.next += 7 * DAY;
    } else if (e.kind === 'word' && t - l.at > WORD_LIFE) {
      k.list = k.list.filter((x) => x !== l); k.past = [...k.past, { title: l.title, how: 'repealed' as const, at: t }].slice(-12);
      log(c, 'repealed', 'town', 'plaza', l.title, '말로만 한 약속이라 두 달이 지나 흐지부지됨', { cause: l.seq, data: { faded: true, terms: terms(e), kind: 'word' } });
    } else if (e.kind === 'thing' && m.till.town >= e.cost) {
      m.till.town -= e.cost; m.flow.out += e.cost; k.list = k.list.filter((x) => x !== l);
      k.things.push({ title: l.title, place: e.place, at: t, by: l.by, seq: log(c, 'erected', l.by, e.place, l.title, l.why, { cause: l.seq, data: { cost: e.cost } }) });
    }
  }
}
/** 주민이 세운 것이 있는 곳은 조금 더 발길이 간다 */
export const charm = (w: World, place: string, t: number): number => Math.min(8, w.laws.things.filter((x) => x.place === place).reduce((n, x) => n + 2 + Math.max(0, 6 - (6 * (t - x.at)) / (21 * DAY)), 0));

// ── 바깥 정착지의 풍습 ──
export const WAYS = {
  share: '먹을 것을 똑같이 나눈다', thrift: '아껴 먹는다', trees: '나무를 함부로 베지 않는다', welcome: '떠도는 사람을 반긴다', closed: '바깥사람을 들이지 않는다', feast: '거둔 것으로 잔치를 연다', word: '마음가짐으로만 지킨다',
} as const;
export type Way = keyof typeof WAYS;
export type Custom = { title: string; why: string; way: Way };
export const refuseCustom = (r: Region | undefined, x: Custom): string | null => (!r ? '없는 곳' : typeof x.title !== 'string' || x.title.length < 3 || x.title.length > 40 || typeof x.why !== 'string' || x.why.length > 100 || !Object.hasOwn(WAYS, x.way) ? '알아볼 수 없는 풍습' : (r.customs ?? []).some((y) => y.title === x.title) ? '이미 있는 풍습' : null);
export const has = (r: Region, way: Way): boolean => (r.customs ?? []).some((x) => x.way === way);
/** 자리 잡은 지 두 주가 지나면 달마다 한 번, 그곳 사람이 풍습을 떠올린다. 셋까지 두고 오래된 것부터 잊힌다 */
export function customs(c: Context, r: Region, facts: string[]): void {
  const { w, t } = c, crew = r.people.filter((s) => ageOf(w, s.id) >= 15), last = r.customs?.at(-1)?.at ?? (r.first?.at ?? t) - 16 * DAY;
  if (!w.mind || crew.length < 2 || t - last < 30 * DAY || w.questions.some((q) => q.kind === 'custom' && q.place === r.id && !q.done)) return;
  const one = crew[Math.floor(random(w.rng, w.seed, 'laws') * crew.length)]!;
  pose(c, { who: one.id, kind: 'custom', ref: t, place: r.id, minutes: 90, fallback: 'none', options: [{ id: 'none', label: '두지 않는다' }, { id: 'new', label: '풍습을 만든다' }], facts: [...facts, r.customs?.length ? `이곳의 풍습: ${r.customs.map((x) => `${x.title}(${WAYS[x.way]})`).join(', ')}.` : '이곳에는 아직 풍습이 없다.'] });
}
export function resolveCustom(c: Context, q: Question): void {
  const { w, t } = c, r = w.land.found.find((x) => x.id === q.place), x = q.custom;
  if (q.answer !== 'new' || !r || !x || !r.people.some((s) => s.id === q.who) || refuseCustom(r, x)) return;
  const seq = log(c, 'custom', q.who, r.id, x.title, x.why, { cause: r.seq || null, data: { region: r.id, way: WAYS[x.way], ...mark(q) } });
  // 서로 어긋나는 풍습은 새것이 옛것을 밀어낸다
  const foe: Partial<Record<Way, Way>> = { welcome: 'closed', closed: 'welcome', feast: 'thrift', thrift: 'feast' };
  r.customs = [...(r.customs ?? []).filter((y) => y.way !== foe[x.way] && (x.way === 'word' || y.way !== x.way)), { ...x, by: q.who, at: t, seq }].slice(-3);
}
export function forgetLaw(w: World, id: string): void { const x = w.laws.motion; w.laws.line = w.laws.line.filter((y) => y !== id); if (x) delete x.votes[id]; }
