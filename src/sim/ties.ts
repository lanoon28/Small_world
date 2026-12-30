// 서먹함이 쌓인 사이. 풀지, 따질지, 피할지, 그냥 둘지는 본인이 정한다.
import { closer } from './closer.ts';
import * as josa from './josa.ts';
import { pose } from './pose.ts';
import { random } from './rng.ts';
import { away, homeOf, info } from './roles.ts';
import { DAY } from './time.ts';
import { bondKey, log, type Context, type Question, type World } from './types.ts';

/** n은 요즘 서먹하게 끝난 이야기의 수, why는 마지막에 남은 느낌 */
export type Chill = { n: number; last: number; next: number; why: string };
/** 이만큼 쌓이면 마음을 정한다 */
const FULL = 3, FADE = 21 * DAY, APART = 14 * DAY;

const nm = (w: World, id: string): string => info(w, id).name;
const find = (w: World, id: string) => w.people.find((p) => p.id === id);

export function chilled(w: World, a: string, b: string, why: string, t: number): void {
  if (!find(w, a) || !find(w, b)) return;
  const k = w.will.chill, key = bondKey(a, b), x = k[key];
  k[key] = { n: x && t - x.last < FADE ? x.n + 1 : 1, last: t, next: x?.next ?? 0, why };
}
/** 마음이 통한 이야기는 서먹함을 덜어 낸다 */
export function warmed(w: World, a: string, b: string): void {
  const k = w.will.chill, key = bondKey(a, b), x = k[key]; if (!x) return;
  if (x.n <= 2) delete k[key]; else x.n -= 2;
}
export const apart = (w: World, a: string, b: string, t: number): boolean => (w.will.apart[bondKey(a, b)] ?? 0) > t;
/** 피하기로 한 사람이 그곳에 있는지 */
export const shuns = (w: World, id: string, place: string, t: number): boolean => Object.entries(w.will.apart).some(([key, until]) => {
  if (until <= t) return false;
  const [a, b] = key.split('|') as [string, string]; return (a === id || b === id) && w.people.some((p) => p.id === (a === id ? b : a) && p.place === place && !p.goal);
});

/** 저녁마다 많아야 한 쌍에게 묻는다 */
export function tiesEvening(c: Context): void {
  const { w, t } = c; if (!w.mind) return;
  const free = (id: string) => find(w, id) && !away(w, id) && !w.kin.ill[id] && !w.town.going[id];
  const one = Object.entries(w.will.chill).filter(([key, x]) => x.n >= FULL && t >= x.next && t - x.last < FADE && !w.rifts[key] && (w.will.apart[key] ?? 0) <= t && key.split('|').every(free)).sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1))[0];
  if (!one) return;
  const [key, x] = one, [a, b] = key.split('|') as [string, string], who = random(w.rng, w.seed, 'ties') < 0.5 ? a : b, other = who === a ? b : a, name = nm(w, other), p = find(w, who)!, bond = Math.round(w.bonds[key] ?? 0);
  x.next = t + 10 * DAY;
  pose(c, { who, about: other, kind: 'chill', ref: t, place: homeOf(w, who), minutes: 60, fallback: 'let', data: { n: x.n },
    options: [{ id: 'reach', label: `먼저 ${josa.eul(name)} 찾아가 마음을 터놓기` }, { id: 'ask', label: `${name}에게 왜 그러는지 따지기` }, { id: 'avoid', label: `한동안 ${josa.gwa(name)} 마주치지 않기` }, { id: 'let', label: '그냥 이대로 두기' }],
    facts: [`요즘 ${josa.gwa(name)} 이야기할 때마다 서먹하게 끝난다. 벌써 ${x.n}번째다. 친한 정도는 100 가운데 ${bond}이다.`, ...(x.why ? [`마지막에 남은 느낌: ${x.why}`] : []), `외로움은 100 가운데 ${Math.round(p.lonely)}, 피로는 ${Math.round(p.fatigue)}이다.`, `터놓고 말하면 풀릴 수도 있지만 ${josa.i(name)} 받아 주지 않을 수도 있다. 따지면 다투게 되고, 피하면 편하지만 사이는 멀어진다.`] });
}

const mark = (q: Question): { thought?: true } => (q.thought ? { thought: true } : {});
export function resolveTies(c: Context, q: Question): void {
  const { w, t } = c, k = w.will, other = q.about, name = other && nm(w, other); if (!other || !name || !find(w, other)) return;
  const key = bondKey(q.who, other), x = k.chill[key], home = homeOf(w, q.who), lower = (n: number) => { w.bonds[key] = Math.max(0, Math.round(((w.bonds[key] ?? 0) - n) * 10) / 10); };
  if (q.kind === 'olive') {
    if (q.answer === 'accept') {
      const rift = w.rifts[key]; w.bonds[key] = closer(w.bonds[key] ?? 0, 8); delete k.chill[key]; delete w.rifts[key]; delete k.apart[key];
      log(c, 'makeup', other, home, '화해', q.reason || '서로 마음을 터놓음', { other: q.who, cause: rift?.seq ?? Number(q.data!.seq), data: { bond: w.bonds[key]!, ...mark(q) } });
    } else {
      lower(6); if (x) { x.n = 2; x.next = t + 14 * DAY; }
      log(c, 'choice', q.who, home, `${josa.i(name)} 내민 손을 받지 않음`, q.reason || '아직 마음이 풀리지 않아서', { other, cause: Number(q.data!.seq), data: mark(q) as Record<string, true> });
    }
    return;
  }
  if (q.answer === 'reach') {
    const seq = log(c, 'choice', q.who, homeOf(w, other), `먼저 ${josa.eul(name)} 찾아가 마음을 터놓음`, q.reason || '이대로 두고 싶지 않아서', { other, data: mark(q) as Record<string, true> }), me = nm(w, q.who), bond = Math.round(w.bonds[key] ?? 0);
    pose(c, { who: other, about: q.who, kind: 'olive', ref: t, place: homeOf(w, other), minutes: 60, fallback: bond + random(w.rng, w.seed, 'ties') * 60 > 40 ? 'accept' : 'refuse', data: { seq },
      options: [{ id: 'accept', label: `${me}의 마음을 받아 주고 풀기` }, { id: 'refuse', label: '아직은 풀 마음이 없다고 하기' }],
      facts: [`요즘 ${josa.gwa(me)} 이야기할 때마다 서먹했다. 오늘 ${josa.i(me)} 먼저 찾아와 마음을 터놓았다.${q.reason ? ` "${q.reason}"라는 마음이었다.` : ''}`, `${josa.gwa(me)} 친한 정도는 100 가운데 ${bond}이다.`, ...(x?.why ? [`그동안 남은 느낌: ${x.why}`] : [])] });
    return;
  }
  if (q.answer === 'ask') {
    lower(12); delete k.chill[key];
    w.rifts[key] ??= { seq: log(c, 'quarrel', q.who, homeOf(w, other), '말다툼', q.reason || '쌓인 서먹함을 따지다가', { other, data: { bond: w.bonds[key]!, ...mark(q) } }), at: t };
    return;
  }
  if (x) x.n = 1;
  if (q.answer === 'avoid') k.apart[key] = t + APART;
  // 상대는 모르는 일이라 상대의 기억에는 남기지 않는다
  if (q.thought) log(c, 'choice', q.who, home, q.answer === 'avoid' ? `한동안 ${josa.gwa(name)} 마주치지 않기로 함` : `${josa.gwa(name)} 서먹한 채로 두기로 함`, q.reason, { data: { thought: true } });
}

export function tiesDaily(w: World, t: number): void {
  for (const [key, until] of Object.entries(w.will.apart)) if (until <= t) delete w.will.apart[key];
  for (const [key, x] of Object.entries(w.will.chill)) if (t - x.last > 2 * FADE) delete w.will.chill[key];
}
export function forgetTies(w: World, id: string): void { for (const table of [w.will.chill, w.will.apart]) for (const key of Object.keys(table)) if (key.split('|').includes(id)) delete (table as Record<string, unknown>)[key]; }
