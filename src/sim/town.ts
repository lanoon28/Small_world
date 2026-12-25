// 마을이 스스로 넓어지는 일. 주민 투표로 고르고, 금고의 돈으로 짓고, 빈집에는 새 이웃이 온다.
import * as josa from './josa.ts';
import { barren } from './eco.ts';
import { BASE_PRICE, draw, newBook, USUAL, vegPrice, type Shop } from './economy.ts';
import { savingFor } from './will.ts';
import { buildings, places } from './map.ts';
import { isBurnt, restore } from './woe.ts';
import { pose } from './pose.ts';
import { byId, newcomers, wanderers } from './residents.ts';
import { random } from './rng.ts';
import { stranger } from './folk.ts';
import { setAge, vacancy } from './kin.ts';
import { adults, ageOf, CREW, grown, holder, homeOf, info, roleOf, self, SHOPS } from './roles.ts';
import { DAY, civilDay, HOUR, secondOfDay, weekday } from './time.ts';
import { bondKey, log, type Context, type Person, type Question, type World } from './types.ts';
import { isBad } from './weather.ts';

export type Project = {
  id: string; name: string; cost: number;
  /** 목수가 일해야 하는 시간 */
  hours: number; site: string; needs?: string;
  /** 다 지었을 때 한 줄 */
  done: string;
  /** 짓는 일이 아니라 여러 번 할 수 있는 일 */
  again?: true;
};
export type Town = {
  /** 지은 것과 다 지은 시각 */
  built: Record<string, number>;
  plan: { id: string; seq: number; state: 'saving' | 'building'; from: number; hours: number; votes: string } | null;
  /** 열려 있는 투표와 지금까지 나온 표 */
  poll: { at: number; list: string[]; votes: Record<string, string> } | null;
  /** 이어받은 자리(사람 → 자리)와 빈 자리(자리 → 빈 때) */
  roles: Record<string, string>; empty: Record<string, number>;
  /** 떠난 사람들 */
  gone: { id: string; at: number; seq: number; role: string; how?: 'left' | 'passed' | 'moved'; age?: number }[];
  /** 떠나기로 한 사람과 기차 시각 */
  going: Record<string, { at: number; seq: number; reason: string; thought?: true; to?: string }>;
  /** 힘든 날이 쌓인 정도와 집세가 밀린 주 */
  strain: Record<string, number>; owed: Record<string, number>;
  /** 같은 일을 너무 자주 묻지 않기 위한 시각 */
  asked: Record<string, number>;
};
export const projects: Project[] = [
  { id: 'fence', name: '밭 울타리', cost: 160000, hours: 16, site: 'farm', done: '토끼가 밭에 들어오기 어려워졌다' },
  { id: 'bridge', name: '강 다리', cost: 520000, hours: 44, site: 'bridge', done: '강 건너로 걸어갈 수 있다' },
  { id: 'ferry', name: '나루와 뱃길', cost: 520000, hours: 32, site: 'pier', done: '작은 섬에 배가 다닌다' },
  { id: 'garden', name: '마을 텃밭', cost: 260000, hours: 20, site: 'garden', needs: 'bridge', done: '강 건너에서도 채소를 기른다' },
  { id: 'bath', name: '목욕탕', cost: 560000, hours: 44, site: 'lot-bath', needs: 'bridge', done: '피로를 풀 곳이 생겼다' },
  { id: 'gallery', name: '전시관', cost: 420000, hours: 36, site: 'lot-gallery', needs: 'bridge', done: '나나의 사진과 유나의 그림이 걸린다' },
  { id: 'share', name: '살림 지원금', cost: 480000, hours: 0, site: 'plaza', done: '남은 돈을 고르게 나누었다', again: true },
  { id: 'bulbs', name: '꽃 심기', cost: 120000, hours: 4, site: 'flowers', done: '마을 곳곳에 꽃 서른 포기를 심었다', again: true },
  { id: 'reopen-cafe', name: '카페 다시 열기', cost: 300000, hours: 12, site: 'cafe', done: '카페에 다시 불이 켜졌다', again: true },
  { id: 'reopen-bakery', name: '빵집 다시 열기', cost: 300000, hours: 12, site: 'bakery', done: '빵집에 다시 불이 켜졌다', again: true },
  ...buildings.filter((b) => b.kind === 'home' && b.id !== 'apartment' && b.id !== 'empty-1').map((b): Project => ({ id: `mend-${b.id}`, name: '불탄 집 다시 짓기', cost: 240000, hours: 24, site: b.id, done: '새 기둥이 섰다', again: true })),
  ...newcomers.map((r): Project => ({ id: r.home, name: '새 집', cost: 360000, hours: 36, site: `lot-${r.home}`, needs: 'bridge', done: '새 이웃을 기다린다' })),
];
export const projectOf = (id: string): Project => projects.find((p) => p.id === id)!;
/** 짓기 전에는 갈 수 없는 곳 */
const GATE: Record<string, string> = { riverside: 'bridge', garden: 'garden', island: 'ferry', bath: 'bath', gallery: 'gallery' };
export const ready = (w: World, place: string): boolean => {
  const gate = GATE[place] ?? (byId[places[place]?.building ?? ''] ? undefined : places[place]?.building?.startsWith('home-') && projects.some((p) => p.id === place) ? place : undefined);
  return !isBurnt(w, place) && (!gate || w.town.built[gate] !== undefined);
};
export const createTown = (): Town => ({ built: {}, plan: null, poll: null, roles: {}, empty: {}, gone: [], going: {}, strain: {}, owed: {}, asked: {} });
/** 금고에 늘 남겨 두는 돈 */
const KEEP = 120000;

/** 지금 고를 수 있는 일. 집은 와서 할 일이 있는 사람 것부터 하나만 */
function choices(w: World): Project[] {
  const open = (p: Project) => w.town.built[p.id] === undefined && (!p.needs || w.town.built[p.needs] !== undefined);
  const home = newcomers.find((r) => open(projectOf(r.home)) && (!r.waits || w.town.built[r.waits] !== undefined));
  return projects.filter((p) => open(p) && (!p.id.startsWith('mend-') || isBurnt(w, p.id.slice(5))) && (p.id !== 'bulbs' || w.eco.flowers.length < 260) && (!p.id.startsWith('reopen-') || w.market.shut[p.id.slice(7) as Shop] !== null) && (!p.id.startsWith('home-') || p.id === home?.home));
}

/** 한 사람이 그 일을 얼마나 바라는지. 자기 형편과 취향만 본다. */
function wants(w: World, p: Person, x: Project): number {
  const r = info(w, p.id), role = roleOf(w, p.id), like = (id: string) => (r.tastes[id] ?? 0.5) / 5, m = w.market, dear = vegPrice(m) / BASE_PRICE - 1;
  switch (x.id) {
    case 'share': return Math.max(0, 1.5 - p.money / 150000);
    case 'bulbs': return (like('flowers') + like('plaza')) * 0.8 + Math.max(0, 1 - w.eco.flowers.length / 250) * 2;
    case 'fence': return Math.min(2.5, m.lost.rabbit / 900) + Math.max(0, dear) + (role === 'sora' ? 1.2 : 0) - (role === 'hina' ? 0.8 : 0);
    case 'garden': return Math.max(0, dear) * 3 + (role === 'mio' || role === 'aoi' ? 0.6 : 0.2);
    case 'bridge': return 0.8 + like('forest') * 0.8 + like('station-front') * 0.6 + p.boredom / 120;
    case 'ferry': return 0.2 + (like('pier') + like('beach')) * 0.9 + p.boredom / 140;
    case 'bath': return 0.3 + p.fatigue / 45;
    case 'gallery': return 0.2 + (like('records') + like('library')) * 0.7 + (role === 'nana' || role === 'yuna' ? 1.5 : 0);
    case 'reopen-cafe': case 'reopen-bakery': return 1.6 + like(x.id.slice(7)) + (role === CREW[x.id.slice(7) as Shop] ? 2 : 0);
    default: if (x.id.startsWith('mend-')) return 1.4 + Math.max(0, ...(w.woe.burnt.find((b) => b.id === x.id.slice(5))?.who ?? []).map((id) => (id === p.id ? 200 : w.bonds[bondKey(id, p.id)] ?? 0))) / 50; return 0.6 + p.lonely / 45 + like('plaza') * 0.7;
  }
}

/** 일요일 저녁 8시 주민 투표. 저마다 까닭을 생각해 한 표를 적어 낸다. */
export function openPoll(c: Context): void {
  const { w, t } = c, m = w.market;
  if (w.town.plan || w.town.poll) return;
  const list = choices(w);
  if (!list.length) return;
  w.town.poll = { at: t, list: list.map((x) => x.id), votes: {} };
  for (const p of adults(w)) {
    const r = self(w, p.id), best = list.map((x) => ({ x, s: wants(w, p, x) + random(w.rng, w.seed, 'town') * 0.8 })).sort((a, b) => b.s - a.s)[0]!.x;
    const love = Object.entries(r.tastes).filter(([id, n]) => n >= 4 && places[id]).map(([id]) => places[id]!.name);
    pose(c, {
      who: p.id, kind: 'vote', ref: t, place: r.home, minutes: 60, fallback: best.id,
      options: list.map((x) => ({ id: x.id, label: `${x.name}. ${x.id.startsWith('home-') ? '새 이웃이 한 사람 늘 수 있다' : x.id.startsWith('mend-') ? `불에 집을 잃은 ${(w.woe.burnt.find((b) => b.id === x.id.slice(5))?.who ?? []).map((id) => info(w, id).name).join(', ') || '이웃'}의 집을 다시 세운다` : PITCH[x.id]}` })),
      facts: [
        '마을 회의에서 다음에 할 일 하나를 투표로 정한다. 돈은 마을 금고에서 나오고, 모자라면 모일 때까지 기다리면 된다. 남들 생각보다 내 형편과 취향에 맞는 것을 고른다.',
        `나는 지갑에 ${p.money.toLocaleString('ko-KR')}엔이 있고, 피로가 100 가운데 ${Math.round(p.fatigue)}, 외로움이 ${Math.round(p.lonely)}, 지루함이 ${Math.round(p.boredom)}이다.${love.length ? ` 좋아하는 곳은 ${love.join(', ')}이다.` : ''}${savingFor(w, p).item ? ` 요즘 바라는 것은 ${savingFor(w, p).item}이다.` : ''}`,
        `채소값은 한 묶음 ${vegPrice(m)}엔이다. 평소에는 ${BASE_PRICE}엔쯤 한다.${m.lost.rabbit > 900 ? ' 토끼가 밭을 많이 뜯었다.' : ''}`,
        ...SHOPS.filter((x) => m.shut[x]).map((x) => `${josa.i(places[x]!.name)} 문을 닫아 비어 있다.`),
      ],
    });
  }
}
const PITCH: Record<string, string> = {
  fence: '토끼가 밭에 못 들어온다', bridge: '강 건너 땅이 열린다', ferry: '작은 섬에 갈 수 있다', garden: '채소를 더 기른다', bath: '피로를 풀 곳이 생긴다', gallery: '사진과 그림을 건다',
  share: '모두에게 똑같이 나눠 준다', bulbs: '꽃과 나비가 는다', 'reopen-cafe': '카페가 다시 문을 연다', 'reopen-bakery': '빵집이 다시 문을 연다',
};
export function castBallot(c: Context, q: Question): void {
  const poll = c.w.town.poll;
  if (!poll || q.ref !== poll.at) return;
  const x = projectOf(q.answer!);
  poll.votes[q.who] = x.id;
  log(c, 'ballot', q.who, x.site, x.name, q.reason, { data: { project: x.id, ...(q.thought ? { thought: true } : {}) } });
}
export function closePoll(c: Context): void {
  const { w } = c, poll = w.town.poll!, all = Object.values(poll.votes), tally = new Map<string, number>();
  w.town.poll = null;
  for (const id of all) tally.set(id, (tally.get(id) ?? 0) + 1);
  // 표가 같으면 적은 돈으로 할 수 있는 일이 먼저다
  const ranked = [...tally].sort((a, b) => b[1] - a[1] || projectOf(a[0]).cost - projectOf(b[0]).cost), top = ranked[0];
  if (!top) return;
  const [id, n] = top, x = projectOf(id), votes = ranked.map(([k, v]) => `${k}=${v}`).join(';');
  const seq = log(c, 'vote', 'town', x.site, x.name, `${all.length}명 가운데 ${n}명이 고름`, {
    cause: (id === 'fence' ? w.market.marks.damage : id === 'garden' ? w.market.told.seq : id.startsWith('reopen-') ? w.market.shut[id.slice(7) as Shop]?.seq : 0) || null, data: { project: id, n, votes, cost: x.cost },
  });
  w.town.plan = { id, seq, state: 'saving', from: 0, hours: 0, votes };
}

/** 새벽 5시: 돈이 모였으면 다음 날부터 공사를 시작하고, 빈집에 새 이웃이 온다 */
export function dailyTown(c: Context): void {
  const { w, t } = c, plan = w.town.plan, m = w.market;
  if (plan?.state === 'saving') {
    const x = projectOf(plan.id);
    if (m.till.town - KEEP >= x.cost) {
      m.till.town -= x.cost;
      if (x.id === 'share') { // 모두에게 똑같이 나눈다
        const all = adults(w), each = Math.floor(x.cost / Math.max(1, all.length));
        m.till.town += x.cost - each * all.length;
        for (const p of all) { p.money += each; log(c, 'share', p.id, self(w, p.id).home, x.name, '주민 투표로 정함', { cause: plan.seq, data: { pay: each } }); }
        w.town.plan = null;
        return;
      }
      m.flow.out += x.cost;
      plan.state = 'building'; plan.from = civilDay(t) + 1;
      plan.seq = log(c, 'started', holder(w, 'riku') ?? 'builder', x.site, x.name, `자재값 ${x.cost.toLocaleString('ko-KR')}엔이 모임`, { cause: plan.seq, data: { project: x.id, spent: x.cost } });
    }
  }
}

/** 목수가 현장에서 일한 만큼만 지어진다 */
export function build(c: Context): void {
  const { w, t } = c, plan = w.town.plan;
  if (plan?.state !== 'building') return;
  const x = projectOf(plan.id), who = holder(w, 'riku'), riku = w.people.find((p) => p.id === who);
  // 마을에 목수가 없으면 이웃 마을 목수가 평일 낮에 드나든다
  const hour = secondOfDay(t) / HOUR;
  if (!riku ? hour < 10 || hour > 16 || weekday(civilDay(t)) === 0 || isBad(w.weather.kind) || civilDay(t) < plan.from : riku.goal || riku.place !== x.site || riku.action?.begun == null || (riku.action.kind !== 'work' && riku.action.kind !== 'overtime')) return;
  if (++plan.hours < x.hours) return;
  if (!x.again) w.town.built[x.id] = t;
  if (x.id === 'bulbs') scatter(w, t);
  if (x.id === 'fence') w.eco.fence = true;
  if (x.id.startsWith('mend-')) restore(c, x.id.slice(5), plan.seq);
  if (x.id.startsWith('reopen-')) {
    const shop = x.id.slice(7) as Shop, m = w.market, crew = holder(w, CREW[shop]);
    m.shut[shop] = null; m.menu[shop] = USUAL[shop]; m.till[shop] += draw(m, 'town', 60000); m.book[shop] = newBook(m.till[shop]);
    m.cut[shop] = { level: 0, at: t, seq: plan.seq };
    if (crew) delete m.side[crew];
  }
  log(c, 'built', who ?? 'builder', x.site, x.name, x.done, { cause: plan.seq, data: { project: x.id, hours: plan.hours } });
  w.town.plan = null;
}

/** 빈 땅에 요즘 기온에 맞는 꽃을 심는다 */
function scatter(w: World, t: number): void {
  const roll = () => random(w.rng, w.seed, 'town'), r2 = (n: number) => Math.round(n * 100) / 100;
  for (let i = 0; i < 30; i++) {
    const free = barren(w.eco), k = free[Math.floor(roll() * free.length)];
    if (k === undefined) return;
    w.eco.flowers.push({ c: k, e: 0.5, n: 0.2, g: [r2(roll()), r2(Math.max(0, Math.min(1, w.eco.warm / 32 + (roll() - 0.4) * 0.3))), 0.6], p: null, born: t });
  }
}
/** 폭풍이 부는 동안 울타리는 한 시간마다 무너질 수 있다 */
export function wear(c: Context): void {
  const { w } = c;
  if (w.weather.kind !== 'storm' || w.town.built.fence === undefined || random(w.rng, w.seed, 'town') > 0.04) return;
  delete w.town.built.fence; w.eco.fence = false;
  log(c, 'ruined', 'town', 'farm', '밭 울타리', '폭풍이 몰아침', { cause: w.weather.seq || null });
}

/** 아침 9시: 빈집이 있으면 기차로 새 이웃이 온다 */
export function arrivals(c: Context, move: (id: string) => Person): void {
  const { w } = c;
  for (const r of newcomers) {
    if (w.town.built[r.home] === undefined || w.people.some((p) => p.id === r.id) || w.town.gone.some((g) => g.id === r.id)) continue;
    if (random(w.rng, w.seed, 'town') > 0.3) return;
    setAge(w, r.id);
    const home = vacancy(w, r.home);
    if (home !== r.home) w.kin.home[r.id] = home;
    w.people.push(move(r.id));
    log(c, 'moved', r.id, home, '이사 옴', `${josa.ro(r.job)} 살기 시작함`, { cause: null, data: { money: r.money, age: r.age } });
    return;
  }
  // 떠난 사람의 빈자리. 문 닫은 가게 자리에는 가게가 다시 열려야 온다
  for (const [role, at] of Object.entries(w.town.empty)) {
    if (c.t - at < 10 * DAY || SHOPS.some((x) => CREW[x] === role && w.market.shut[x]) || random(w.rng, w.seed, 'town') > 0.08) continue;
    let next = wanderers.find((r) => !w.people.some((p) => p.id === r.id) && !w.town.gone.some((g) => g.id === r.id));
    if (!next) { const f = stranger(w); w.kin.folk[f.id] = f; next = f; }
    setAge(w, next.id);
    w.town.roles[next.id] = role; delete w.town.empty[role];
    w.kin.home[next.id] = vacancy(w, byId[role]!.home);
    w.people.push(move(next.id));
    log(c, 'moved', next.id, homeOf(w, next.id), '이사 옴', `새로 짐을 풀고 ${josa.ro(byId[role]!.job)} 살기 시작함`, { cause: w.town.gone.findLast((g) => g.role === role)?.seq ?? null, data: { money: next.money, age: next.age } });
    return;
  }
}

/** 목수가 오늘 일할 곳 */
export const worksite = (w: World, day: number): string | null => (w.town?.plan?.state === 'building' && day >= w.town.plan.from ? projectOf(w.town.plan.id).site : null);
/** 새로 생긴 곳에는 한동안 구경하러 간다 */
export const novelty = (w: World, place: string, t: number): number => { const at = w.town.built[GATE[place] ?? '']; return at === undefined ? 0 : Math.max(0, 14 - (14 * (t - at)) / (21 * DAY)); };
