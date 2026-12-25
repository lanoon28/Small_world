// 큰 시련: 전염병, 흉년, 큰불, 정착지끼리의 다툼. 여기에는 일어날 조건과 결과만 있고, 어떻게 버틸지는 주민이 정한다.
import { closer } from './closer.ts';
import { cancelPlans, closeShop } from './decisions.ts';
import { vegPrice, type Shop } from './economy.ts';
import * as josa from './josa.ts';
import { sicken } from './kin.ts';
import { eats } from './land.ts';
import { buildings, places } from './map.ts';
import { pose } from './pose.ts';
import { random } from './rng.ts';
import { adults, ageOf, away, grown, holder, homeOf, info, isFamily, self, SHOPS } from './roles.ts';
import { civilDay, DAY, HOUR, monthOf, secondOfDay, weekday } from './time.ts';
import { bondKey, log, type Context, type Person, type Question, type World } from './types.ts';
import { won } from './won.ts';

export type Woe = {
  /** 도는 병. carry는 옮은 사람과 앓아눕기까지 남은 때 */
  plague: { name: string; seq: number; since: number; spread: number; harsh: number; known: boolean; carry: Record<string, { at: number; down: boolean }>; hit: string[]; dead: number } | null;
  /** 앓고 나면 한동안 다시 걸리지 않는다 */
  immune: Record<string, number>;
  /** 병이 도는 동안, 또 양식이 귀한 동안 저마다 정한 것 */
  guard: Record<string, { how: 'home' | 'careful'; until: number; seq: number }>; thin: Record<string, number>;
  blight: { name: string; seq: number; since: number; until: number; grow: number; asked: number } | null;
  fire: { place: string; at: number; seq: number; run: string[]; dry: boolean } | null;
  /** 불타서 쓸 수 없는 집과 거기 살던 사람 */
  burnt: { id: string; at: number; seq: number; who: string[] }[];
  /** 정착지 사이의 앙금. 마을은 home이다 */
  feuds: { a: string; b: string; heat: number; open: boolean; seq: number; since: number }[];
  /** 지나간 때. 같은 시련이 곧바로 되풀이되지 않게 한다 */
  last: Record<string, number>;
};
export const createWoe = (): Woe => ({ plague: null, immune: {}, guard: {}, thin: {}, blight: null, fire: null, burnt: [], feuds: [], last: {} });

const roll = (w: World): number => random(w.rng, w.seed, 'woe');
const find = (w: World, id: string): Person | undefined => w.people.find((p) => p.id === id);
const nm = (w: World, id: string): string => info(w, id).name;
const mark = (q: { thought: boolean }): { thought?: true } => (q.thought ? { thought: true } : {});
const quiet = (w: World, key: string, days: number, t: number): boolean => t - (w.woe.last[key] ?? -1e12) >= days * DAY;
const bond = (w: World, a: string, b: string): number => w.bonds[bondKey(a, b)] ?? 0;
const warmTo = (w: World, a: string, b: string, n: number): void => { const k = bondKey(a, b); w.bonds[k] = n < 0 ? Math.max(0, (w.bonds[k] ?? 0) + n) : closer(w.bonds[k] ?? 0, n); };

export function woeHour(c: Context): void {
  spread(c); ignite(c);
  if (secondOfDay(c.t) === 5 * HOUR) { outbreak(c); blight(c); }
  if (secondOfDay(c.t) === 19 * HOUR) { lean(c); if (weekday(civilDay(c.t)) === 6) covet(c); }
}

// ── 전염병 ──
const NAMES = ['목쉰 기침', '붉은 열병', '바닷바람 고뿔', '사흘 열', '마른기침'];
/** 바깥사람이 드나드는 마을에는 언젠가 병이 묻어 온다. 추울수록, 드나드는 사람이 많을수록 잦다 */
function outbreak(c: Context): void {
  const { w, t } = c, x = w.woe; if (x.plague || !quiet(w, 'plague', 70, t)) return;
  const cold = w.weather.temp < 8 ? 2.2 : 1, open = SHOPS.filter((s) => !w.market.shut[s]).length;
  if (roll(w) > 0.005 * cold * (1 + open)) return;
  const near = w.people.filter((p) => !away(w, p.id) && !w.kin.ill[p.id] && ageOf(w, p.id) >= 6), front = near.filter((p) => ['cafe', 'bakery', 'post', 'harbor', 'records'].includes(self(w, p.id).blocks[0]?.place ?? '')), pool = front.length ? front : near, one = pool[Math.floor(roll(w) * pool.length)];
  if (!one) return;
  x.plague = { name: NAMES[Math.floor(roll(w) * NAMES.length)]!, seq: 0, since: t, spread: 0.06 + roll(w) * 0.12, harsh: 0.03 + roll(w) ** 2 * 0.17, known: false, carry: { [one.id]: { at: t + (1 + roll(w) * 2) * DAY, down: false } }, hit: [one.id], dead: 0 };
}
/** 병이 옮는 것은 실제로 같은 자리에 있을 때뿐이다 */
function spread(c: Context): void {
  const { w, t } = c, x = w.woe, g = x.plague;
  for (const [id, y] of Object.entries(x.guard)) if (y.until <= t) delete x.guard[id];
  if (!g) return;
  for (const [id, y] of Object.entries(g.carry)) {
    const p = find(w, id); if (!p) { delete g.carry[id]; continue; }
    if (y.down) { if (!w.kin.ill[id]) { delete g.carry[id]; x.immune[id] = t + 220 * DAY; } }
    else if (t >= y.at && !away(w, id)) {
      if (!w.kin.ill[id]) { const age = ageOf(w, id), weak = (age >= 60 ? 1 + (age - 60) / 10 : age < 7 ? 2 : 1) * (p.fatigue > 70 ? 1.5 : 1) * (x.thin[id] ? 1.4 : 1); sicken(c, p, roll(w) < Math.min(0.6, g.harsh * weak), { name: g.name, cause: g.seq || null }); }
      y.down = true;
    }
  }
  for (const id of Object.keys(g.carry)) {
    const p = find(w, id); if (!p || p.goal || away(w, id)) continue;
    for (const q of w.people) {
      if (q === p || q.place !== p.place || q.goal || g.carry[q.id] || (x.immune[q.id] ?? 0) > t || away(w, q.id)) continue;
      const care = (x.guard[id] ? 0.4 : 1) * (x.guard[q.id] ? 0.4 : 1) * (places[p.place]!.outdoor ? 0.3 : 1);
      if (roll(w) >= g.spread * care) continue;
      g.carry[q.id] = { at: t + (1 + roll(w) * 2.5) * DAY, down: false }; g.hit.push(q.id);
    }
  }
  const down = Object.values(g.carry).filter((y) => y.down).length;
  if (!g.known && down >= 2) { g.known = true; g.seq = log(c, 'plague', 'town', 'plaza', g.name, '앓는 사람이 잇따라 나옴', { data: { n: down } }); x.last.guard = t; heed(c); }
  else if (g.known && secondOfDay(t) === 19 * HOUR && quiet(w, 'guard', 7, t)) { x.last.guard = t; heed(c); }
  if (Object.keys(g.carry).length) return;
  x.last.plague = t; x.plague = null; x.guard = {};
  if (g.known) log(c, 'plagueend', 'town', 'plaza', g.name, '더 앓는 사람이 없음', { cause: g.seq, data: { hit: g.hit.length, dead: g.dead, days: Math.round((t - g.since) / DAY) } });
}
/** 병이 도는 것을 알게 되면 저마다 어떻게 지낼지 정한다 */
function heed(c: Context): void {
  const { w } = c, g = w.woe.plague!, down = Object.entries(g.carry).filter(([, y]) => y.down).map(([id]) => id);
  for (const p of adults(w)) {
    if (w.kin.ill[p.id] || away(w, p.id)) continue;
    const r = self(w, p.id), kin = down.filter((id) => isFamily(w, id, p.id)), day = r.blocks.reduce((n, b) => n + b.end - b.start, 0) * r.wage, scare = g.harsh * 6 + g.dead * 0.5 + Math.max(0, ageOf(w, p.id) - 55) / 25 + p.money / 400000 - r.duty * 0.12;
    pose(c, { who: p.id, kind: 'guard', ref: g.seq, place: homeOf(w, p.id), minutes: 60, fallback: scare + roll(w) * 0.8 > 1.2 ? 'home' : scare + roll(w) > 0.7 ? 'careful' : 'usual',
      options: [{ id: 'home', label: '이레 동안 일도 쉬고 집에만 머물기' }, { id: 'careful', label: '일은 하되 사람들과 떨어져 지내기' }, { id: 'usual', label: '평소처럼 지내기' }],
      facts: [`마을에 ${josa.i(g.name)} 돈다. 지금 ${down.length}명이 앓아누웠고${g.dead ? `, 벌써 ${g.dead}명이 세상을 떠났다` : ''}. 같은 자리에 있으면 옮는다.`, ...(kin.length ? [`앓는 사람 가운데 ${kin.map((id) => nm(w, id)).join(', ')}은 내 가족이다.`] : []), `나는 ${ageOf(w, p.id)}살 ${r.job}이다. 지갑에 ${won(p.money)}이 있고, 매주 집세를 내야 한다.${day ? ` 쉬면 하루 ${won(day)}을 못 번다.` : ''}`, '집에 머물면 옮을 일이 적지만 외롭고, 내가 맡은 일은 멈춘다.'] });
  }
}
export const shutIn = (w: World, id: string, t: number): boolean => { const g = w.woe?.guard[id]; return g?.how === 'home' && g.until > t; };

// ── 흉년 ──
/** 습하고 더운 날이 이어지거나 가뭄이 들면 밭에 탈이 난다 */
function blight(c: Context): void {
  const { w, t } = c, x = w.woe, m = w.market, month = monthOf(t), b = x.blight;
  for (const [id, until] of Object.entries(x.thin)) if (until <= t) delete x.thin[id];
  if (b) {
    if (t >= b.until) { x.blight = null; x.last.blight = t; log(c, 'blightend', 'town', 'farm', b.name, '새싹이 다시 고르게 올라옴', { cause: b.seq, data: { days: Math.round((t - b.since) / DAY), price: vegPrice(m) } }); }
    return;
  }
  if (month < 4 || month > 10 || !quiet(w, 'blight', 120, t)) return;
  const damp = !w.eco.dry && w.eco.wet > 0.55 && w.eco.warm > 14;
  if (roll(w) > (w.eco.dry ? 0.025 : damp ? 0.011 : 0.0015)) return;
  const name = w.eco.dry ? '타들어 가는 밭' : '잎마름병', left = 0.15 + roll(w) * 0.4, before = m.crop.reduce((n, g) => n + g, 0);
  m.crop = m.crop.map((g) => Math.round(g * left * (0.6 + roll(w) * 0.8))); m.garden = m.garden.map((g) => Math.round(g * left));
  const lost = Math.round((1 - m.crop.reduce((n, g) => n + g, 0) / Math.max(1, before)) * 100);
  const seq = log(c, 'blight', 'town', 'farm', name, w.eco.dry ? '비가 오래 오지 않음' : damp ? '습하고 더운 날이 이어짐' : '묵은 씨앗에서 번짐', { cause: w.eco.dry ? m.marks.drought ?? null : w.weather.seq || null, data: { lost } });
  x.blight = { name, seq, since: t, until: t + (35 + roll(w) * 40) * DAY, grow: 0.35, asked: 0 };
  const who = holder(w, 'sora'), p = who ? find(w, who) : undefined; if (!p) return;
  pose(c, { who: p.id, kind: 'sow', ref: seq, place: 'farm', minutes: 60, fallback: p.money > 120000 && lost > 70 ? 'replant' : p.fatigue < 60 ? 'pick' : 'hold',
    options: [...(p.money >= 45000 ? [{ id: 'replant', label: `모두 갈아엎고 ${won(30000)}어치 새 씨를 뿌리기` }] : []), { id: 'pick', label: '성한 포기만 골라내며 밤낮으로 돌보기' }, { id: 'hold', label: '손대지 않고 지나가기를 기다리기' }],
    facts: [`내가 맡은 밭에 탈이 났다. ${name}. 작물의 ${lost}%를 잃었다.`, `갈아엎으면 남은 것도 버리지만 두세 주 뒤에는 밭이 살아난다. 골라내면 몸이 고되고 조금 낫다. 기다리면 두 달까지도 갈 수 있다.`, `창고에는 ${Math.round(m.stock.farm + m.stock.garden)}묶음이 남았다. 채소값은 한 묶음 ${won(vegPrice(m))}이다. 마을 사람들이 이 밭의 채소를 먹는다.`, `내 지갑에는 ${won(p.money)}이 있고, 피로가 100 가운데 ${Math.round(p.fatigue)}이다.`] });
}
/** 밭이 자라는 정도 */
export const harm = (w: World): number => w.woe?.blight?.grow ?? 1;
/** 먹을 것이 아주 비싸지면 저마다 밥상을 어떻게 할지 정한다 */
function lean(c: Context): void {
  const { w, t } = c, x = w.woe, price = vegPrice(w.market);
  if (price < 380 || !quiet(w, 'lean', 14, t)) return;
  x.last.lean = t;
  for (const p of adults(w)) {
    if (away(w, p.id)) continue;
    const poor = adults(w).filter((q) => q !== p && !away(w, q.id) && q.money < 50000 && !isFamily(w, p.id, q.id)).sort((a, b) => a.money - b.money)[0], rich = p.money >= 90000 && poor;
    pose(c, { who: p.id, ...(rich ? { about: poor.id } : {}), kind: 'table', ref: x.blight?.seq ?? w.market.told.seq, place: homeOf(w, p.id), minutes: 60, fallback: p.money < 60000 ? 'thin' : rich && bond(w, p.id, poor.id) + roll(w) * 50 > 60 ? 'share' : 'usual',
      options: [{ id: 'thin', label: '두 주 동안 하루 한 끼는 묽은 죽으로 때우기' }, ...(rich ? [{ id: 'share', label: `${nm(w, poor.id)}에게 먹을 것 ${won(12000)}어치 나눠 주기` }] : []), { id: 'usual', label: '비싸도 평소처럼 먹기' }],
      facts: [`채소 한 묶음이 ${won(price)}이다. 평소에는 ${won(200)}쯤 했다.${x.blight ? ` 밭에 탈이 났다(${x.blight.name}).` : ''}`, `내 지갑에는 ${won(p.money)}이 있고 매주 집세를 낸다.`, ...(rich ? [`${josa.eun(nm(w, poor.id))} 지갑에 ${won(poor.money)}밖에 없다. 친한 정도는 100 가운데 ${Math.round(bond(w, p.id, poor.id))}이다.`] : []), '끼니를 줄이면 돈은 아끼지만 쉽게 지치고 병에 약해진다.'] });
  }
}

// ── 큰불 ──
const BURN = new Set(buildings.filter((b) => b.kind === 'home' && b.id !== 'apartment').map((b) => b.id).concat(SHOPS));
export const isBurnt = (w: World, id: string): boolean => w.woe?.burnt.some((b) => b.id === id) ?? false;
/** 불은 사람이 불을 쓰는 곳에서 난다. 마르고 추울수록 잦다 */
function ignite(c: Context): void {
  const { w, t } = c, x = w.woe, sky = w.weather; if (x.fire || !quiet(w, 'fire', 30, t)) return;
  const dry = w.eco.dry || w.eco.wet < 0.25, wet = sky.kind === 'rain' || sky.kind === 'snow', risk = 0.00022 * (dry ? 3 : 1) * (sky.temp < 8 ? 2 : 1) * (wet ? 0.2 : 1) * (sky.kind === 'storm' ? 3 : 1);
  if (roll(w) > risk) return;
  const inside = [...new Set(w.people.filter((p) => !p.goal && BURN.has(p.place) && !away(w, p.id) && !(SHOPS.includes(p.place as Shop) && w.market.shut[p.place as Shop])).map((p) => p.place))].sort(), place = inside[Math.floor(roll(w) * inside.length)];
  if (place) burnAt(c, place, sky.kind === 'storm' ? '벼락이 떨어짐' : sky.temp < 8 ? '난로 불씨가 옮겨붙음' : '부엌에서 불이 번짐', dry);
}
export function burnAt(c: Context, place: string, reason: string, dry: boolean): void {
  const { w, t } = c, name = whose(w, place), seq = log(c, 'fire', 'town', place, '불이 남', reason, { cause: dry ? w.market.marks.drought ?? null : null, data: { dry } }), h = places[place]!;
  w.woe.last.fire = t; w.woe.fire = { place, at: t, seq, run: [], dry };
  for (const p of w.people) if (p.place === place && !p.goal && !away(w, p.id)) {
    const asleep = p.action?.kind === 'sleep'; p.nudge = { reason: '불이 나서 뛰쳐나옴', seq };
    if (!w.kin.ill[p.id] && roll(w) < (asleep ? 0.14 : 0.04)) sicken(c, p, roll(w) < 0.4, { name: '불에 데고 연기를 마심', cause: seq });
  }
  const near = adults(w).filter((p) => !w.kin.ill[p.id] && !away(w, p.id)).map((p) => ({ p, d: Math.abs(p.x - h.x) + Math.abs(p.y - h.y) })).sort((a, b) => a.d - b.d).slice(0, 6);
  const live = lodgers(w, place);
  for (const { p, d } of near) {
    const mine = live.includes(p.id) || homeOf(w, p.id) === place, tie = Math.max(0, ...live.filter((id) => id !== p.id).map((id) => bond(w, p.id, id)));
    pose(c, { who: p.id, kind: 'bucket', ref: seq, place, minutes: 25, fallback: mine || self(w, p.id).duty * 12 + tie * 0.6 - p.fatigue * 0.4 - d * 0.4 + roll(w) * 40 > 45 ? 'run' : 'stay',
      options: [{ id: 'run', label: '물통을 들고 달려가 불을 끄기' }, ...(mine ? [{ id: 'save', label: '돈과 아끼는 물건부터 챙겨 나오기' }] : []), { id: 'stay', label: '위험하니 멀찍이서 지켜보기' }],
      facts: [`${name}에 불이 났다. ${reason}.${dry ? ' 오래 비가 오지 않아 바싹 말라 있다.' : ''}`, mine ? '내가 사는 곳이거나 내가 일하는 곳이다.' : live.length ? `${live.map((id) => nm(w, id)).join(', ')}의 자리다.${tie ? ` 가장 가까운 이와 친한 정도는 100 가운데 ${Math.round(tie)}이다.` : ''}` : '누구의 집도 아니다.', `여럿이 서둘러 물을 나르면 막을 수 있지만, 손이 모자라면 다 타고 옆으로 옮겨붙을 수도 있다. 끄다가 다칠 수도 있다.`, `나는 ${d < 12 ? '바로 가까이' : d < 30 ? '걸어서 조금 떨어진 곳' : '꽤 먼 곳'}에 있고, 피로가 100 가운데 ${Math.round(p.fatigue)}이다.`] });
  }
}
/** 그 집에 사는 사람, 또는 그 가게를 맡은 사람 */
function lodgers(w: World, place: string): string[] { return SHOPS.includes(place as Shop) ? [holder(w, place === 'cafe' ? 'aoi' : 'mio')].filter((x): x is string => !!x) : w.people.filter((p) => homeOf(w, p.id) === place).map((p) => p.id); }
export const whose = (w: World, place: string): string => { const who = SHOPS.includes(place as Shop) ? undefined : lodgers(w, place).find((id) => grown(w, id)); return who ? `${nm(w, who)}의 집` : places[place]?.name ?? '빈집'; };

/** 달려온 사람이 넉넉하면 꺼지고, 모자라면 다 탄다 */
export function fireOut(c: Context): void {
  const { w, t } = c, f = w.woe.fire; if (!f || w.questions.some((q) => q.kind === 'bucket' && !q.done)) return;
  w.woe.fire = null;
  const live = lodgers(w, f.place), run = f.run.filter((id) => find(w, id)), wet = w.weather.kind === 'rain' || w.weather.kind === 'snow', power = run.length + (wet ? 1.5 : 0) + roll(w) * 1.5, need = 2.6 + (f.dry ? 1.2 : 0) + (w.weather.kind === 'storm' ? 0.8 : 0), name = whose(w, f.place);
  for (const id of run) {
    const p = find(w, id)!; p.fatigue = Math.min(100, p.fatigue + 22);
    for (const x of live) if (x !== id) warmTo(w, id, x, 9);
    if (!w.kin.ill[id] && roll(w) < (power >= need ? 0.03 : 0.1)) sicken(c, p, roll(w) < 0.35, { name: '불에 데고 연기를 마심', cause: f.seq });
  }
  const data = { n: run.length, who: run.join(','), name };
  if (power >= need) { log(c, 'doused', run[0] ?? 'town', f.place, '불을 끔', run.length ? `${run.length}명이 물을 나름` : '비가 쏟아짐', { cause: f.seq, data }); return; }
  raze(c, f.place, f.seq, data);
  // 손이 거의 없고 바싹 마른 날에는 옆 건물로 옮겨붙는다
  if (run.length > 1 || !f.dry || wet || roll(w) > 0.5) return;
  const h = places[f.place]!, next = [...BURN].filter((id) => id !== f.place && !isBurnt(w, id) && lodgers(w, id).length && !(SHOPS.includes(id as Shop) && w.market.shut[id as Shop]) && Math.abs(places[id]!.x - h.x) + Math.abs(places[id]!.y - h.y) <= 9).sort()[0];
  if (next) raze(c, next, f.seq, { n: run.length, who: run.join(','), name: whose(w, next), spread: true });
}
function raze(c: Context, place: string, cause: number, data: Record<string, string | number | boolean>): void {
  const { w, t } = c, m = w.market, live = lodgers(w, place), seq = log(c, 'burned', live[0] ?? 'town', place, '다 타 버림', data.spread ? '옆에서 불이 옮겨붙음' : Number(data.n) ? '손이 모자라 막지 못함' : '아무도 달려오지 않음', { cause, data });
  if (SHOPS.includes(place as Shop)) { closeShop(c, place as Shop, '불에 타서'); return; }
  w.woe.burnt.push({ id: place, at: t, seq, who: live });
  const grownups = live.filter((id) => grown(w, id));
  for (const id of live) {
    const p = find(w, id)!, saved = w.woe.last[`save:${id}`] === cause, lost = Math.min(250_000, Math.round(p.money * (saved ? 0.08 : 0.4))); p.money -= lost; m.flow.out += lost;
    w.kin.home[id] = 'apartment'; w.town.strain[id] = (w.town.strain[id] ?? 0) + 5; p.nudge = { reason: '집이 타 버려서', seq };
    if (p.place === place && !p.goal) { const g = places.apartment!; if (ageOf(w, id) < 3) Object.assign(p, { x: g.x, y: g.y, nx: g.x, ny: g.y, place: 'apartment' }); if (p.action?.begun != null) p.action.until = t; }
    if (lost) log(c, 'lost', id, place, '살림이 탐', '', { cause: seq, data: { cost: lost } });
  }
  // 가장 가까운 이웃에게 신세를 져도 되는지 묻는다
  const host = adults(w).filter((q) => !live.includes(q.id) && !away(w, q.id) && homeOf(w, q.id) !== 'apartment' && !isBurnt(w, homeOf(w, q.id))).map((q) => ({ q, s: Math.max(0, ...grownups.map((id) => bond(w, id, q.id) + (isFamily(w, id, q.id) ? 60 : 0))) })).sort((a, b) => b.s - a.s)[0];
  const lead = grownups[0]; if (!host || !lead || host.s < 12) return;
  pose(c, { who: host.q.id, about: lead, kind: 'lodge', ref: seq, place: homeOf(w, host.q.id), minutes: 60, data: { from: place }, fallback: host.s > 40 ? 'take' : 'no',
    options: [{ id: 'take', label: `집을 다시 지을 때까지 우리 집에서 함께 지내자고 하기` }, { id: 'no', label: '안됐지만 셋방으로 가게 두기' }],
    facts: [`${nm(w, lead)}의 집이 불에 타 버렸다. ${live.length > 1 ? `식구가 모두 ${live.length}명이다.` : '혼자 산다.'}`, `${josa.gwa(nm(w, lead))} 친한 정도는 100 가운데 ${Math.round(bond(w, lead, host.q.id))}이다.`, '집을 다시 지으려면 마을 회의에서 정하고 돈을 모아야 해서 몇 달이 걸릴 수도 있다. 함께 지내면 집이 좁아지고 조용히 쉬기 어렵다.', `내 피로는 100 가운데 ${Math.round(host.q.fatigue)}, 외로움은 ${Math.round(host.q.lonely)}이다.`] });
}
/** 다시 지은 집으로 살던 사람이 돌아간다 */
export function restore(c: Context, home: string, cause: number): void {
  const { w } = c, b = w.woe.burnt.find((x) => x.id === home); if (!b) return;
  w.woe.burnt = w.woe.burnt.filter((x) => x !== b);
  const back = b.who.filter((id) => find(w, id)); if (w.people.some((p) => homeOf(w, p.id) === home)) return;
  for (const id of back) { w.kin.home[id] = home; if (ageOf(w, id) < 3) { const g = places[home]!; Object.assign(find(w, id)!, { x: g.x, y: g.y, nx: g.x, ny: g.y, place: home }); } }
  if (back.length) log(c, 'rehomed', back.find((id) => grown(w, id)) ?? back[0]!, home, '제집으로 돌아감', '', { cause, data: { n: back.length } });
}

// ── 정착지끼리의 다툼 ──
type Side = { id: string; name: string; food: number; mouths: number; x: number; y: number };
const sides = (w: World): Side[] => [{ id: 'home', name: '윤슬나루', food: w.market.stock.farm, mouths: w.people.length, x: 0, y: 0 }, ...w.land.found.filter((r) => r.people.length).map((r) => ({ id: r.id, name: r.name, food: r.food, mouths: eats(w, r), x: r.x, y: r.y }))];
const side = (w: World, id: string): Side | undefined => sides(w).find((s) => s.id === id);
export const feudOf = (w: World, a: string, b: string) => w.woe.feuds.find((f) => (f.a === a && f.b === b) || (f.a === b && f.b === a));
const speaker = (w: World, id: string): string | undefined => {
  if (id === 'home') return holder(w, 'sora') ?? adults(w)[0]?.id;
  const list = w.land.found.find((r) => r.id === id)?.people.filter((s) => ageOf(w, s.id) >= 18) ?? []; return list[Math.floor(roll(w) * list.length)]?.id;
};
const carry = (w: World, from: string, to: string, n: number): number => {
  const give = (id: string, d: number) => { if (id === 'home') w.market.stock.farm = Math.max(0, Math.round((w.market.stock.farm + d) * 10) / 10); else { const r = w.land.found.find((x) => x.id === id)!; r.food = Math.max(0, Math.round((r.food + d) * 10) / 10); } };
  const got = Math.round(Math.min(n, side(w, from)?.food ?? 0) * 10) / 10; give(from, -got); give(to, got); return got;
};
/** 토요일 저녁: 먹을 것이 달리는 곳에서 이웃을 어떻게 할지 정한다 */
function covet(c: Context): void {
  const { w, t } = c, x = w.woe, all = sides(w);
  x.feuds = x.feuds.filter((f) => side(w, f.a) && side(w, f.b));
  for (const f of x.feuds) if (f.open && !w.questions.some((q) => q.kind === 'truce' && !q.done)) {
    const me = roll(w) < 0.5 ? f.a : f.b, foe = me === f.a ? f.b : f.a, who = speaker(w, me);
    if (who) pose(c, { who, kind: 'truce', ref: f.seq, place: me, minutes: 60, data: { me, foe }, fallback: roll(w) < 0.25 ? 'offer' : 'hold', options: [{ id: 'offer', label: `${side(w, foe)!.name}에 먼저 화해하자고 하기` }, { id: 'hold', label: '저쪽이 굽힐 때까지 버티기' }], facts: [`우리 ${josa.gwa(side(w, me)!.name)} ${josa.eun(side(w, foe)!.name)} ${Math.max(1, Math.round((t - f.since) / DAY))}일째 등을 지고 산다.`, '등진 동안에는 먹을 것도 사람도 오가지 않는다.', `우리 곳간에는 ${Math.floor(side(w, me)!.food / Math.max(0.5, side(w, me)!.mouths))}일 치가 있다.`] });
  }
  for (const r of w.land.found) {
    if (!r.people.length || r.food > eats(w, r) * 8 && !r.hungry) continue;
    const near = all.filter((s) => s.id !== r.id && Math.abs(s.x - r.x) + Math.abs(s.y - r.y) <= 3 && s.food > s.mouths * 6 && s.food > 15).sort((a, b) => b.food - a.food)[0], who = near && speaker(w, r.id);
    if (!near || !who) continue;
    const f = feudOf(w, r.id, near.id);
    pose(c, { who, kind: 'covet', ref: r.seq, place: r.id, minutes: 60, data: { to: near.id }, fallback: f?.open ? 'bear' : self(w, who).duty * 0.15 + roll(w) > 0.75 ? 'ask' : r.hungry > 3 ? 'take' : 'bear',
      options: [{ id: 'take', label: `밤에 몰래 ${near.name}의 먹을 것을 가져오기` }, ...(f?.open ? [] : [{ id: 'ask', label: `${near.name}에 가서 나눠 달라고 부탁하기` }]), { id: 'bear', label: '우리끼리 어떻게든 버티기' }],
      facts: [`나는 ${r.name}에 산다. ${r.hungry ? `먹을 것이 떨어져 ${r.hungry}일째 배를 곯는다.` : `먹을 것이 ${Math.floor(r.food / Math.max(0.5, eats(w, r)))}일 치밖에 없다.`} 모두 ${r.people.length}명이다.`, `이웃 ${near.name}에는 먹을 것이 ${Math.floor(near.food / Math.max(0.5, near.mouths))}일 치 쌓여 있다.`, f ? (f.open ? `${josa.gwa(near.name)} 등을 지고 지낸다.` : `${josa.gwa(near.name)} 전에도 안 좋은 일이 있었다.`) : `${josa.gwa(near.name)} 아직 다툰 적이 없다.`, '몰래 가져오다 들키면 두 곳 사이가 틀어진다. 부탁하면 거절당할 수도 있다.'] });
  }
}
function heat(c: Context, a: string, b: string, by: number, seq: number, bar = false): void {
  const { w, t } = c, x = w.woe; let f = feudOf(w, a, b);
  if (!f) { if (by <= 0) return; x.feuds.push(f = { a, b, heat: 0, open: false, seq, since: t }); }
  f.heat = Math.max(0, f.heat + by);
  if (!f.open && (bar || f.heat >= 3)) { f.open = true; f.since = t; f.seq = log(c, 'feud', 'town', a === 'home' ? b : a, `${side(w, a)!.name}, ${side(w, b)!.name}`, bar ? '오가는 길을 끊음' : '빼앗고 빼앗기는 일이 되풀이됨', { cause: seq, data: { a, b } }); }
  else if (!f.open && f.heat <= 0) x.feuds = x.feuds.filter((y) => y !== f);
}
/** 등진 사이에는 물건이 오가지 않는다 */
export const barred = (w: World, a: string, b: string): boolean => feudOf(w, a, b)?.open ?? false;

// ── 답이 정해졌을 때 ──
export const WOE = new Set<Question['kind']>(['guard', 'sow', 'table', 'bucket', 'lodge', 'covet', 'plea', 'grudge', 'truce']);
export function resolveWoe(c: Context, q: Question): void {
  const { w, t } = c, x = w.woe, p = away(w, q.who) ? undefined : find(w, q.who), extra: { cause: number | null; data: Record<string, number | boolean> } = { cause: q.ref || null, data: mark(q) as Record<string, boolean> };
  switch (q.kind) {
    case 'guard': {
      if (!p || !x.plague || q.answer === 'usual') { if (p && q.thought && x.plague) log(c, 'guarded', q.who, homeOf(w, q.who), '평소처럼 지내기로 함', q.reason, extra); return; }
      const seq = log(c, 'guarded', q.who, homeOf(w, q.who), q.answer === 'home' ? '집에 머물기로 함' : '사람들과 떨어져 지내기로 함', q.reason, extra); x.guard[q.who] = { how: q.answer as 'home' | 'careful', until: t + 7 * DAY, seq };
      if (q.answer === 'home') { cancelPlans(c, q.who, `${josa.i(nm(w, q.who))} 병을 피해 집에 머물러서`, seq, t + 7 * DAY); if (p.action?.begun != null && p.action.kind !== 'sleep' && !p.goal) p.action.until = t; }
      return;
    }
    case 'sow': {
      const b = x.blight; if (!p || !b || b.seq !== q.ref) return;
      if (q.answer === 'replant') { const cost = Math.min(p.money, 30000); p.money -= cost; w.market.flow.out += cost; extra.data = { ...extra.data, cost }; w.market.crop = w.market.crop.map(() => 0); b.until = t + 12 * DAY; b.grow = 0.8; }
      else if (q.answer === 'pick') { b.grow = 0.6; b.until -= (b.until - t) * 0.3; p.fatigue = Math.min(100, p.fatigue + 25); }
      log(c, 'sown', q.who, 'farm', { replant: '밭을 갈아엎고 새로 뿌림', pick: '성한 포기만 골라냄', hold: '지나가기를 기다리기로 함' }[q.answer!]!, q.reason, extra); return;
    }
    case 'table': {
      if (!p || q.answer === 'usual') return;
      if (q.answer === 'thin') { x.thin[q.who] = t + 14 * DAY; log(c, 'thinned', q.who, homeOf(w, q.who), '끼니를 줄이기로 함', q.reason, extra); return; }
      const other = q.about ? find(w, q.about) : undefined, n = 12000; if (!other || away(w, other.id) || p.money < n) return;
      p.money -= n; other.money += n; warmTo(w, p.id, other.id, 8); log(c, 'fed', q.who, homeOf(w, other.id), '먹을 것을 나눔', q.reason, { other: other.id, cause: q.ref || null, data: { given: n, ...mark(q) } }); return;
    }
    case 'bucket': if (!p || x.fire?.seq !== q.ref) return; if (q.answer === 'run') x.fire.run.push(q.who); else if (q.answer === 'save') x.last[`save:${q.who}`] = q.ref; if (q.thought) log(c, 'choice', q.who, q.place, { run: '불을 끄러 달려감', save: '아끼는 것부터 챙김', stay: '멀찍이서 지켜봄' }[q.answer!]!, q.reason, extra); return;
    case 'lodge': {
      const b = x.burnt.find((y) => y.id === q.data?.from), home = p && homeOf(w, p.id); if (!p || !b || !home || isBurnt(w, home)) return;
      const who = b.who.filter((id) => find(w, id) && homeOf(w, id) === 'apartment'); if (!who.length) return;
      if (q.answer !== 'take') { log(c, 'turned', q.who, home, '함께 지내자는 말을 하지 못함', q.reason, { other: q.about!, ...extra }); return; }
      for (const id of who) { w.kin.home[id] = home; warmTo(w, id, p.id, 10); if (ageOf(w, id) < 3) { const g = places[home]!; Object.assign(find(w, id)!, { x: g.x, y: g.y, nx: g.x, ny: g.y, place: home }); } }
      log(c, 'lodged', q.who, home, '집을 잃은 이웃을 들임', q.reason, { other: q.about!, cause: q.ref, data: { n: who.length, ...mark(q) } }); return;
    }
  }
  // 정착지 사이의 일
  const me = String(q.data?.me ?? q.place), foe = String(q.data?.foe ?? q.data?.to ?? ''), mine = side(w, me), other = side(w, foe); if (!mine || !other) return;
  const data = (n?: number) => ({ from: foe, to: me, name: other.name, ...(n === undefined ? {} : { n }), ...mark(q) });
  if (q.kind === 'covet') {
    if (q.answer === 'take') {
      const n = carry(w, foe, me, Math.min(18, other.food * 0.3)), seq = log(c, 'poached', q.who, foe, '밤에 먹을 것을 가져감', q.reason, { cause: q.ref, data: { ...data(n), by: mine.name } });
      if (roll(w) > 0.65) return; // 들키지 않았다
      const who = speaker(w, foe); if (!who) return; heat(c, me, foe, 1, seq);
      pose(c, { who, about: q.who, kind: 'grudge', ref: seq, place: foe, minutes: 60, data: { me: foe, foe: me, n }, fallback: self(w, who).duty > 3 ? 'demand' : roll(w) < 0.3 ? 'revenge' : roll(w) < 0.4 ? 'forgive' : 'bar',
        options: [{ id: 'forgive', label: '배가 고팠으려니 하고 눈감아 주기' }, { id: 'demand', label: '찾아가 따지고 절반이라도 돌려받기' }, { id: 'revenge', label: `똑같이 ${mine.name}의 것을 가져오기` }, { id: 'bar', label: '길을 끊고 다시는 오가지 않기' }],
        facts: [`${josa.i(mine.name)} 밤에 우리 먹을 것 ${n}묶음을 몰래 가져갔다. ${josa.i(nm(w, q.who))} 한 짓이다.`, `${josa.eun(mine.name)} ${Math.floor(mine.food / Math.max(0.5, mine.mouths)) < 6 ? '먹을 것이 거의 떨어졌다고 한다' : '형편이 아주 나쁘지는 않다고 한다'}.`, `우리에게는 이제 ${Math.floor((side(w, foe)?.food ?? 0) / Math.max(0.5, other.mouths))}일 치가 남았다.`] });
    } else if (q.answer === 'ask') {
      const who = speaker(w, foe); if (!who) return; const seq = log(c, 'begged', q.who, foe, '먹을 것을 부탁하러 감', q.reason, { cause: q.ref, data: { ...data(), by: mine.name } });
      pose(c, { who, about: q.who, kind: 'plea', ref: seq, place: foe, minutes: 60, data: { me: foe, foe: me }, fallback: other.food > other.mouths * 15 || roll(w) < 0.4 ? 'give' : 'refuse', options: [{ id: 'give', label: '먹을 것을 덜어 주기' }, { id: 'refuse', label: '우리도 모자란다고 돌려보내기' }],
        facts: [`${josa.i(nm(w, q.who))} ${mine.name}에서 찾아와 먹을 것을 나눠 달라고 한다.${q.reason ? ` "${q.reason}"` : ''}`, `우리에게는 ${Math.floor(other.food / Math.max(0.5, other.mouths))}일 치가 있고 모두 ${Math.round(other.mouths)}명이 먹는다.`, '덜어 주면 우리 곳간도 그만큼 준다.'] });
    }
  } else if (q.kind === 'plea') {
    if (q.answer === 'give') { const n = carry(w, me, foe, Math.min(20, mine.food * 0.3)); heat(c, me, foe, -2, log(c, 'spared', q.who, foe, '먹을 것을 나눠 줌', q.reason, { ...(q.about ? { other: q.about } : {}), cause: q.ref, data: { ...data(n), by: mine.name } })); }
    else heat(c, me, foe, 1, log(c, 'spurned', q.who, foe, '부탁을 거절함', q.reason, { ...(q.about ? { other: q.about } : {}), cause: q.ref, data: { ...data(), by: mine.name } }));
  } else if (q.kind === 'grudge') {
    const n = q.answer === 'demand' ? carry(w, foe, me, Number(q.data?.n ?? 0) / 2) : q.answer === 'revenge' ? carry(w, foe, me, Math.min(18, other.food * 0.4)) : 0;
    const seq = log(c, 'grudge', q.who, me, { forgive: '눈감아 줌', demand: '찾아가 돌려받음', revenge: '똑같이 가져옴', bar: '길을 끊음' }[q.answer!]!, q.reason, { ...(q.about ? { other: q.about } : {}), cause: q.ref, data: { ...data(n), by: mine.name } });
    heat(c, me, foe, { forgive: -1, demand: 0, revenge: 2, bar: 0 }[q.answer!]!, seq, q.answer === 'bar');
  } else if (q.kind === 'truce') {
    const f = feudOf(w, me, foe); if (!f?.open || q.answer === 'hold') return;
    if (q.data?.second) { w.woe.feuds = x.feuds.filter((y) => y !== f); log(c, 'truce', q.who, me === 'home' ? foe : me, `${mine.name}, ${other.name}`, q.reason, { cause: f.seq, data: { ...data(), days: Math.round((t - f.since) / DAY) } }); return; }
    const who = speaker(w, foe); if (!who) return;
    pose(c, { who, about: q.who, kind: 'truce', ref: f.seq, place: foe, minutes: 60, data: { me: foe, foe: me, second: 1 }, fallback: roll(w) < 0.6 ? 'offer' : 'hold', options: [{ id: 'offer', label: '손을 맞잡고 지난 일을 묻기' }, { id: 'hold', label: '아직은 믿을 수 없다고 돌려보내기' }], facts: [`등지고 지내던 ${mine.name}에서 먼저 화해하자고 한다.${q.reason ? ` "${q.reason}"` : ''}`, '받아들이면 먹을 것과 사람이 다시 오간다.'] });
  }
}
/** 사람이 없어질 때 */
export function forgetWoe(w: World, id: string, how: string): void {
  const x = w.woe, g = x.plague; if (g?.carry[id]) { if (how === 'passed' && g.carry[id]!.down) g.dead++; delete g.carry[id]; }
  delete x.immune[id]; delete x.guard[id]; delete x.thin[id]; delete x.last[`save:${id}`];
  if (x.fire) x.fire.run = x.fire.run.filter((y) => y !== id);
  for (const b of x.burnt) b.who = b.who.filter((y) => y !== id);
}
