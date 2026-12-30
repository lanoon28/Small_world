// 대시보드 한 장에 쓰는 자료. 이미 있는 기록과 지금 상태를 모을 뿐, 마을에는 영향을 주지 않는다.
import * as josa from './sim/josa.ts';
import { store as larder } from './sim/land.ts';
import { adults, info } from './sim/roles.ts';
import { DAY } from './sim/time.ts';
import { projectOf } from './sim/town.ts';
import { whose } from './sim/woe.ts';
import { now, type World, type WorldEvent } from './sim/world.ts';

/** 지금 살필 일 하나. go는 눌렀을 때 열 곳: 주민, 장소나 지역, 탭 */
export type Notice = { level: 'grave' | 'warn' | 'note'; text: string; more: string; go: { person?: string; place?: string; tab?: string } };

const SHUT_AFTER = 35;
const names = (w: World, ids: string[]): string => ids.map((id) => info(w, id).name).join(', ');

const village = (w: World, id: string): string => (id === 'home' ? '청사포' : w.land.found.find((r) => r.id === id)?.name ?? '');

/** 급한 것부터. 아직 아무도 모르는 병은 싣지 않는다 */
export function notices(w: World, sold: number): Notice[] {
  const out: Notice[] = [], t = now(w), x = w.woe, m = w.market, add = (level: Notice['level'], text: string, more: string, go: Notice['go']) => { out.push({ level, text, more, go }); };
  if (x.fire) add('grave', `${whose(w, x.fire.place)}에 불이 남`, x.fire.run.length ? `불을 끄러 간 사람 ${x.fire.run.length}명` : '', { place: x.fire.place });
  const grave = w.people.filter((p) => w.kin.ill[p.id]?.grave).map((p) => p.id);
  if (x.plague?.known) {
    const down = w.people.filter((p) => x.plague!.carry[p.id]?.down).length;
    add('grave', `${josa.i(x.plague.name)} 도는 중`, `주민 ${w.people.length}명 가운데 ${down}명이 앓음${x.plague.dead ? `, ${x.plague.dead}명이 세상을 떠남` : ''}`, { tab: 'people' });
  }
  if (grave.length) add('grave', '크게 앓는 사람', names(w, grave), { person: grave[0]! });
  for (const [id, name] of [['cafe', '카페'], ['bakery', '빵집']] as const) {
    if (m.shut[id]) add('warn', `${josa.i(name)} 문을 닫음`, `${Math.floor((t - m.shut[id]!.at) / DAY)}일째`, { place: id });
    else if (m.short[id] > 0) add(m.short[id] >= SHUT_AFTER - 10 ? 'grave' : 'warn', `${name} 급여가 ${m.short[id]}일째 모자람`, `${SHUT_AFTER - m.short[id]}일 더 이어지면 문을 닫음`, { place: id });
  }
  if (x.blight) add('warn', `${josa.i(x.blight.name)} 번지는 중`, '밭의 작물이 상함', { place: 'farm' });
  const left = m.stock.farm + m.stock.garden, days = sold > 0 ? Math.floor(left / sold) : Infinity;
  if (days <= 3) add('warn', left < 1 ? '창고에 채소가 없음' : `창고 채소가 ${Math.max(1, days)}일치 남음`, '모자란 만큼 비싸게 사 옴', { tab: 'economy' });
  for (const r of w.land.found) if (r.people.length && (r.hungry > 0 || r.food < r.people.length * 3)) add(r.hungry > 0 ? 'grave' : 'warn', `${r.name}에 먹을 것이 모자람`, `${r.people.length}명이 삶`, { place: r.id });
  for (const f of x.feuds) if (f.open) add('warn', '이웃한 마을과 다투는 중', `${josa.gwa(village(w, f.a))} ${village(w, f.b)}`, { tab: 'atlas' });
  for (const id of Object.keys(w.town.going)) add('warn', `${info(w, id).name}의 이사 준비`, w.town.going[id]!.reason, { person: id });
  if (w.laws.motion) add('note', `안건 ‘${w.laws.motion.title}’`, `${info(w, w.laws.motion.by).name} 제안, ${w.laws.motion.asked ? '표를 모으는 중' : '목요일 저녁 7시에 투표'}`, { tab: 'economy' });
  if (w.town.plan) { const p = projectOf(w.town.plan.id); add('note', p.name, w.town.plan.state === 'saving' ? '자재값을 모으는 중' : `짓는 중, ${p.hours}시간 가운데 ${w.town.plan.hours}시간`, { place: p.site }); }
  if (w.land.trip) add('note', `${info(w, w.land.trip.who).name}의 먼 길`, w.land.trip.out ? '새로운 땅을 찾으러 나감' : '떠날 채비를 하는 중', { tab: 'atlas' });
  const rank = { grave: 0, warn: 1, note: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

type Ledger = { at: number; sold?: number } & Record<string, unknown>;
export function dashboard(w: World, days: Ledger[], censuses: WorldEvent[], news: object[], moods: { now: Record<string, number>; before: Record<string, number> }) {
  const t = now(w), week = days.slice(-7), sold = week.length ? week.reduce((n, d) => n + Number(d.sold ?? 0), 0) / week.length : 0;
  return {
    t, epoch: w.epoch, days,
    nature: censuses.map((e) => ({ at: e.at, flower: Number(e.data!.flower), butterfly: Number(e.data!.butterfly), rabbit: Number(e.data!.rabbit), fox: Number(e.data!.fox) })),
    notices: notices(w, sold), news, moods,
    bonds: w.bonds, grown: adults(w).map((p) => p.id),
    lands: w.land.found.filter((r) => r.people.length).map((r) => ({ id: r.id, name: r.name, people: r.people.map((p) => info(w, p.id).name), food: Math.floor(r.food), room: Math.round(larder(r)), built: r.built.length, since: Math.min(...r.people.map((p) => p.since)) })),
    found: w.land.found.length,
  };
}
