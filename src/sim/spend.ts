// 넉넉히 모은 돈을 크게 쓰는 일. 집을 고치고, 잔치를 열고, 마을 일에 보태고, 쉬는 날 좌판을 연다. 쓸지 말지는 본인이 정한다.
import { pose } from './pose.ts';
import { random } from './rng.ts';
import { adults, away, holder, homeOf, roleOf, self, SHOPS } from './roles.ts';
import { DAY, HOUR, monthOf } from './time.ts';
import { projectOf } from './town.ts';
import { log, type Action, type Context, type Person, type Question, type World } from './types.ts';
import { DAYS } from './laws.ts';
import { invite } from './will.ts';
import { won } from './won.ts';

export type Stall = { item: string; at: number; seq: number; last: number };
const RICH = 250_000, MEND = 150_000, PARTY = 60_000, STALL = 60_000, PRICE = 1200, STUFF = 500, MENDED = 360 * DAY;
export const STAND = '좌판 열기';
/** 하던 일의 솜씨로 만들어 팔 만한 것 */
const CRAFT: Record<string, string> = { aoi: '사진엽서', ren: '말린 생선', yui: '손수 엮은 공책', sora: '들나물과 모종', haru: '우표 묶음', mio: '쑥떡과 약과', riku: '나무 그릇', nana: '바다 사진', kai: '조개 장식', yuna: '그림엽서', hina: '꽃다발', shun: '손글씨 액자', taku: '씨앗 봉투', riko: '쑥 비누', sota: '나무 배 모형', mei: '손바느질 인형' };

const mark = (q: Question): { thought?: true } => (q.thought ? { thought: true } : {});
export const mended = (w: World, home: string, t: number): boolean => t - (w.will.homes[home] ?? -1e12) < MENDED;

/** 저녁마다 많아야 한 사람에게 묻는다 */
export function spendEvening(c: Context): void {
  const { w, t } = c, k = w.will; if (!w.mind) return;
  const due = adults(w).filter((p) => p.money >= RICH && !away(w, p.id) && !w.kin.ill[p.id] && !w.town.going[p.id]);
  for (const p of due) k.spend[p.id] ??= t + Math.floor(random({}, w.seed, `spend:${p.id}`) * 14) * DAY;
  const p = due.filter((x) => t >= k.spend[x.id]!).sort((a, b) => k.spend[a.id]! - k.spend[b.id]! || b.money - a.money)[0]; if (!p) return;
  k.spend[p.id] = t + 28 * DAY;
  const home = homeOf(w, p.id), plan = w.town.plan, lack = plan?.state === 'saving' ? projectOf(plan.id).cost - Math.max(0, w.market.till.town - 120_000) : 0, give = Math.floor(Math.min(lack, p.money * 0.4, 200_000) / 1000) * 1000, item = CRAFT[roleOf(w, p.id)] ?? '손수 만든 물건', off = self(w, p.id).off, works = self(w, p.id).blocks.length > 0;
  const options = [
    ...(home !== 'apartment' && !mended(w, home, t) ? [{ id: 'mend', label: `${won(MEND)}을 들여 낡은 집을 고치기` }] : []),
    ...(k.parties.some((x) => x.host === p.id) ? [] : [{ id: 'feast', label: `${won(PARTY)}을 들여 이웃을 모두 불러 잔치 열기` }]),
    ...(plan && give >= 10_000 && plan.id !== 'share' ? [{ id: 'give', label: `마을이 돈을 모으는 ${projectOf(plan.id).name}에 ${won(give)} 보태기` }] : []),
    ...(!k.stalls[p.id] && Object.keys(k.stalls).length < 4 ? [{ id: 'stall', label: `${won(STALL)}을 들여 쉬는 날마다 광장에 ${item} 좌판 열기` }] : []),
    { id: 'save', label: '쓰지 않고 계속 모으기' },
  ];
  pose(c, { who: p.id, kind: 'spend', ref: t, place: home, minutes: 60, fallback: 'save', data: { give, project: plan?.id ?? '', item }, options,
    facts: [`지갑에 ${won(p.money)}이 모였다. 매주 집세를 내고도 넉넉해, 큰돈을 한번 쓸 수 있다.`, `외로움은 100 가운데 ${Math.round(p.lonely)}, 지루함은 ${Math.round(p.boredom)}, 피로는 ${Math.round(p.fatigue)}이다.`, `집을 고치면 잠을 더 푹 잔다. 잔치를 열면 이웃과 가까워진다.${options.some((o) => o.id === 'give') ? ' 마을 일에 보태면 그 일이 빨리 이루어진다.' : ''}${options.some((o) => o.id === 'stall') ? ` 좌판은 ${works ? `쉬는 ${DAYS[off]}마다` : '일주일에 한 번'} 열고, 본전을 찾는 데 몇 달은 걸린다.` : ''}`] });
}

export function resolveSpend(c: Context, q: Question): void {
  const { w, t } = c, m = w.market, k = w.will, p = w.people.find((x) => x.id === q.who)!, home = homeOf(w, p.id), pay = (n: number) => { if (p.money < n + 30_000) return false; p.money -= n; return true; };
  const note = (kind: string, cost: number, place: string, activity: string, rule: string, extra: Record<string, string | number> = {}, cause: number | null = null) => log(c, 'spent', p.id, place, activity, q.reason || rule, { cause, data: { kind, cost, ...extra, ...mark(q) } });
  switch (q.answer) {
    case 'mend': {
      if (home === 'apartment' || !pay(MEND)) return;
      // 마을 목수가 있으면 품삯이 마을 안에 남는다
      const id = holder(w, 'riku'), hand = w.people.find((x) => x.id === id && x !== p && !w.kin.ill[x.id]), wage = hand ? MEND * 0.4 : 0;
      if (hand) hand.money += wage; m.flow.out += MEND - wage; k.homes[home] = t; w.town.strain[p.id] = Math.max(0, (w.town.strain[p.id] ?? 0) - 4);
      note('mend', MEND, home, '낡은 집을 고침', '오래 살 집이라서', hand ? { by: hand.id, wage } : {}); return;
    }
    case 'feast': {
      if (!pay(PARTY)) return;
      const open = SHOPS.filter((s) => !m.shut[s]); for (const s of open) m.till[s] += PARTY * 0.3; m.flow.out += PARTY - open.length * PARTY * 0.3;
      const seq = note('feast', PARTY, 'plaza', '이웃을 부르는 잔치를 준비함', '모두와 한 상에 앉고 싶어서');
      invite(c, p.id, { text: '한 상 차리는 동네 잔치', place: 'plaza', helpers: [] }, seq); return;
    }
    case 'give': {
      const plan = w.town.plan, give = Number(q.data!.give); if (!plan || plan.id !== q.data!.project || plan.state !== 'saving' || !pay(give)) return;
      m.till.town += give; w.town.strain[p.id] = Math.max(0, (w.town.strain[p.id] ?? 0) - 2);
      note('give', give, projectOf(plan.id).site, `${projectOf(plan.id).name}에 돈을 보탬`, '마을에 필요한 일이라서', { project: plan.id }, plan.seq); return;
    }
    case 'stall': {
      if (k.stalls[p.id] || !pay(STALL)) return;
      const item = String(q.data!.item); m.flow.out += STALL;
      k.stalls[p.id] = { item, at: t, last: t, seq: note('stall', STALL, 'plaza', `${item} 좌판을 차림`, '손수 만든 것을 팔아 보고 싶어서', { item }) };
    }
  }
}

const SKY: Record<string, number> = { clear: 1.2, cloudy: 1, rain: 0, snow: 0.4, storm: 0 }, SEASON = [0.6, 0.6, 1, 1.2, 1.2, 0.9, 1.3, 1.4, 1, 1.2, 1, 0.8];
/** 좌판을 걷을 때 그날 판 것을 셈한다. 이웃이 사면 그 돈은 이웃의 지갑에서 나온다 */
export function sell(c: Context, p: Person, a: Action): void {
  const { w, t } = c, s = w.will.stalls[p.id], hours = (t - a.begun!) / HOUR, roll = () => random(w.rng, w.seed, 'spend'); if (!s || hours < 0.5) return;
  const out = Math.round(9 * SKY[w.weather.kind]! * SEASON[monthOf(t) - 1]! * (0.5 + roll()) * Math.min(1, hours / 3)); s.last = t; let near = 0;
  for (const q of adults(w)) { if (q === p || away(w, q.id) || w.kin.ill[q.id] || q.money < 80_000 || roll() > 0.12 + (w.bonds[p.id < q.id ? `${p.id}|${q.id}` : `${q.id}|${p.id}`] ?? 0) / 300) continue; q.money -= PRICE; near++; }
  const n = out + near, income = n * (PRICE - STUFF); p.money += income; w.market.flow.in += out * PRICE; w.market.flow.out += n * STUFF;
  log(c, 'stall', p.id, 'plaza', s.item, '', { cause: a.seq, data: { n, near, income } });
}
/** 오래 열지 못한 좌판은 접는다 */
export function spendDaily(c: Context): void {
  const { w, t } = c;
  for (const [id, s] of Object.entries(w.will.stalls)) if (t - s.last > 45 * DAY) { delete w.will.stalls[id]; log(c, 'choice', id, homeOf(w, id), `${s.item} 좌판을 접음`, '오래 열지 못해서', { cause: s.seq }); }
}
export const forgetSpend = (w: World, id: string): void => { delete w.will.stalls[id]; delete w.will.spend[id]; };
export const stallOf = (w: World, id: string): Stall | undefined => w.will.stalls[id];
