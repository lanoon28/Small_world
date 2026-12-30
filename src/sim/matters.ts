// 지금 마을이 겪는 큰일. 주민이 무엇을 이야기하고, 바라고, 안건으로 낼지 정할 때 같은 사실을 본다.
import { BASE_PRICE, vegPrice } from './economy.ts';
import * as josa from './josa.ts';
import { places } from './map.ts';
import { CREW, info, roleOf, SHOPS } from './roles.ts';
import { DAY } from './time.ts';
import { projectOf } from './town.ts';
import { now, type World } from './types.ts';
import { won } from './won.ts';

/** weight는 얼마나 큰일인지(1~4), about은 그 일을 겪는 사람 */
export type Matter = { id: string; text: string; weight: number; about: string | null };

const TIMES = ['', '', '두 배', '세 배', '네 배', '다섯 배'];
const nm = (w: World, id: string): string => info(w, id).name;
const days = (t: number, at: number): number => Math.max(1, Math.floor((t - at) / DAY));

export function matters(w: World): Matter[] {
  const t = now(w), m = w.market, x = w.woe, out: Matter[] = [], price = vegPrice(m), stock = m.stock.farm + m.stock.garden, thin = Object.entries(x.thin).filter(([id, until]) => until > t && w.people.some((p) => p.id === id)).map(([id]) => id);
  const add = (id: string, weight: number, text: string, about: string | null = null) => out.push({ id, weight, text, about });
  if (x.blight) add('blight', t - x.blight.since < 12 * DAY ? 4 : 2, `밭에 ${josa.i(x.blight.name)} 든 지 ${days(t, x.blight.since)}일째다. 작물이 제대로 자라지 못해 거둘 것이 거의 없다`);
  if (price >= BASE_PRICE * 1.6) add('price', price >= BASE_PRICE * 3 ? 4 : 2, `채소값이 평소의 ${TIMES[Math.min(5, Math.round(price / BASE_PRICE))]} 가까이 올라 한 묶음에 ${won(price)}이다${stock < 20 ? '. 마을 창고가 비어 밖에서 비싸게 사 온다' : ''}`);
  if (thin.length) add('thin', 3, `먹을 것이 비싸서 ${thin.map((id) => nm(w, id)).join(', ')} ${thin.length > 1 ? '모두 ' : ''}끼니를 줄이며 지낸다`);
  if (x.plague?.known) add('plague', 4, `마을에 ${josa.i(x.plague.name)} 돈다. 지금까지 ${x.plague.hit.length}명이 앓았다${x.plague.dead ? `. ${x.plague.dead}명이 세상을 떠났다` : ''}`);
  for (const [id, ill] of Object.entries(w.kin.ill)) if (ill.grave) add(`ill:${id}`, 3, `${josa.i(nm(w, id))} 크게 앓아누웠다`, id);
  if (x.burnt.length) add('burnt', 3, `불에 탄 집 ${x.burnt.length}채가 아직 그대로다`);
  for (const s of SHOPS) {
    if (m.shut[s]) add(`shut:${s}`, 2, `${josa.i(places[s]!.name)} 문을 닫아 비어 있다`);
    else if (m.short[s] >= 5) add(`short:${s}`, 3, `${places[s]!.name} 금고가 비어 ${m.short[s]}일째 급여를 제대로 대지 못한다. 이대로면 문을 닫는다`);
    else if (m.cut[s].level) add(`cut:${s}`, 1, `${josa.i(places[s]!.name)} 형편이 어려워 일찍 문을 닫는다`);
  }
  if (x.feuds.some((f) => f.open)) add('feud', 2, '이웃 정착지와 먹을 것 때문에 등을 지고 지낸다');
  const plan = w.town.plan;
  if (plan) { const p = projectOf(plan.id); add('plan', 1, plan.state === 'saving' ? `마을이 ${p.name}에 쓸 ${josa.eul(won(p.cost))} 모으는 중이다. 금고에는 ${won(m.till.town)}이 있다` : `${josa.i(p.name)} 한창 공사 중이다`); }
  return out.sort((a, b) => b.weight - a.weight);
}

/** 그 일이 이 사람에게 어떻게 닿는지. 닿지 않으면 빈 글 */
export function stake(w: World, who: string, x: Matter): string {
  const role = roleOf(w, who), name = nm(w, who), p = w.people.find((q) => q.id === who);
  if (x.about === who) return '';
  if (role === 'sora' && ['blight', 'price', 'thin'].includes(x.id)) return `${josa.i(name)} 그 밭을 맡은 농부다`;
  if ((x.id === 'price' || x.id === 'blight') && SHOPS.some((s) => CREW[s] === role)) return `${josa.eun(name)} 가게 재료값이 올라 걱정이다`;
  if ((x.id === 'price' || x.id === 'thin') && (w.woe.thin[who] ?? 0) > now(w)) return `${josa.eun(name)} 끼니를 줄이고 있다`;
  if ((x.id === 'price' || x.id === 'thin') && p && p.money < 60000) return `${josa.eun(name)} 지갑이 얇아 장보기가 버겁다`;
  if (x.id.includes(':') && SHOPS.some((s) => x.id.endsWith(s) && CREW[s] === role)) return `${josa.i(name)} 그 가게를 맡고 있다`;
  if (x.about && (w.bonds[who < x.about ? `${who}|${x.about}` : `${x.about}|${who}`] ?? 0) >= 40) return `${josa.eun(name)} ${josa.gwa(nm(w, x.about))} 가까운 사이다`;
  return '';
}
