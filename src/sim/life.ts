// 주민의 하루: 욕구, 근무, 돈, 약속을 견주어 다음 행동을 고른다.
import { closer } from './closer.ts';
import * as josa from './josa.ts';
import { places, travel, W } from './map.ts';
import { byId, type Block, type Resident } from './residents.ts';
import { hearts, riteFor } from './kin.ts';
import { SET_OUT } from './land.ts';
import { ageOf, away, grown, guardianOf, homeOf, info, isFamily, jobless, loveOf, roleOf, self, shopOf, SHOPS } from './roles.ts';
import { random } from './rng.ts';
import { civilDay, HOUR, midnightOf, secondOfDay, weekday } from './time.ts';
import { bondKey, log, type Action, type Appointment, type Context, type Person, type Question, type World } from './types.ts';
import { around } from './eco.ts';
import { FAREWELL, jobHunt } from './decisions.ts';
import { homeMeal, reap, receive, SHORT, wages } from './economy.ts';
import { novelty, ready, worksite } from './town.ts';
import { banned, caught, charm, dares, restsOn, withhold } from './laws.ts';
import { shutIn } from './woe.ts';
import { mended, sell, STAND } from './spend.ts';
import { apart, shuns } from './ties.ts';
import { bought, partyFor, reachOut, savingFor, stepped, stepsOf, whisper } from './will.ts';
import { isBad, isDark, weatherName } from './weather.ts';
import { won } from './won.ts';

const MIN = 60;
/** 매주 월요일에 나가는 집세와 공과금 */
export const RENT = 30000;
/** 다음 집세는 남겨 두고 목표를 산다 */
const RESERVE = RENT;

type Shift = Block & { from: number; to: number };

/** 그날의 근무. 가게 형편으로 줄어들거나, 부업이 붙거나, 공사장으로 바뀌기도 한다. */
export function shiftsOn(w: World, r: Resident, day: number): Shift[] {
  if (weekday(day) === r.off || w.kin?.ill[r.id] || restsOn(w, day) || w.woe && shutIn(w, r.id, midnightOf(day) + 12 * HOUR)) return [];
  const base = midnightOf(day), shop = w.people && r.blocks.length ? shopOf(w, r.id) : undefined, level = shop && w.market ? w.market.cut[shop].level : 0;
  let blocks = r.blocks;
  if (level) {
    const [start, end] = SHORT[shop!][level]!, side = w.market.side[r.id];
    blocks = [{ ...r.blocks[0]!, start, end }];
    if (side?.hired) blocks.push({ place: 'harbor', start: Math.max(13, end + 1), end: Math.max(13, end + 1) + 1 + level, activity: '수협 일손 돕기', reason: '줄어든 벌이를 메우려고', side: 900 });
    else if (side) blocks.push({ place: 'post', start: end + 0.75, end: end + 1.5, activity: '일자리 알아보기', reason: '우체국 게시판에 일자리가 붙는다', side: 0 });
  }
  if (w.market && jobless(w, r.id)) blocks = w.market.side[r.id]?.hired
    ? [{ place: 'harbor', start: 9, end: 16, activity: '수협 일손 돕기', reason: '가게가 문을 닫아 구한 일', side: 900 }]
    : [{ place: 'post', start: 10, end: 11, activity: '일자리 알아보기', reason: '우체국 게시판에 일자리가 붙는다', side: 0 }];
  const site = (r.role ?? r.id) === 'riku' ? worksite(w, day) : null;
  if (site) blocks = r.blocks.map((b) => ({ ...b, place: site, activity: '공사', reason: '마을이 정한 공사', stops: ['rain', 'snow', 'storm'] }));
  return blocks.map((b) => ({ ...b, from: base + b.start * HOUR, to: base + b.end * HOUR }));
}

/** 날짜마다 정해지는 작은 흔들림. 몇 번을 물어도 같은 값이라 저장할 필요가 없다. */
const wobble = (w: World, name: string): number => random({}, w.seed, name) * 2 - 1;

function wakeOn(w: World, r: Resident, day: number): number {
  const usual = midnightOf(day) + r.wake * HOUR;
  const first = shiftsOn(w, r, day)[0];
  const home = places[r.home]!;
  const base = first ? Math.min(usual, first.from - travel(home.x, home.y, first.place) - 75 * MIN) : usual;
  return Math.round(base + wobble(w, `wake:${r.id}:${day}`) * 8 * MIN);
}
export function nextWake(w: World, r: Resident, t: number): number {
  for (let d = civilDay(t); ; d++) { const at = wakeOn(w, r, d); if (at > t + HOUR) return at; }
}
export const bedtime = (w: World, r: Resident, t: number): number => nextWake(w, r, t) - r.sleep * HOUR;

export function isOpen(w: World, placeId: string, t: number): boolean {
  const hour = secondOfDay(t) / HOUR;
  if (!ready(w, placeId) || (placeId === 'cafe' || placeId === 'bakery') && w.market.shut[placeId]) return false;
  if (placeId === 'bath') return hour >= 15 && hour < 21;
  if (placeId === 'gallery') return hour >= 10 && hour < 18;
  if (placeId === 'records') return hour >= 11 && hour < 19; // 주인은 옆 마을에서 출퇴근한다
  if (placeId === 'bakery' && hour < 7) return false;
  if (!['cafe', 'bakery', 'library', 'post'].includes(placeId)) return true;
  return w.people.some((p) => p.place === placeId && !p.goal && p.action?.begun != null &&
    (p.action.kind === 'work' || p.action.kind === 'overtime') && p.action.place === placeId);
}

const stopped = (w: World, b: Block): boolean => b.stops?.includes(w.weather.kind) ?? false;
const appointmentsOf = (w: World, id: string): Appointment[] => w.appointments.filter((a) => a.a === id || a.b === id);

/** 그 시간에 둘 다 비어 있는지 볼 때 쓴다 */
function isFree(w: World, id: string, from: number, to: number): boolean {
  const r = self(w, id), day = civilDay(from);
  if (w.town.going[id] || w.kin.ill[id] || w.kin.care[id] || w.land.trip?.who === id) return false;
  if (shiftsOn(w, r, day).some((s) => s.from - 40 * MIN < to && s.to + 15 * MIN > from)) return false;
  if (appointmentsOf(w, id).some((a) => civilDay(a.at) === day) || w.will.parties.some((x) => x.yes.includes(id) && civilDay(x.at) === day)) return false;
  if (from < wakeOn(w, r, day) + HOUR) return false;
  return to <= bedtime(w, r, from) - 30 * MIN;
}

type Option = {
  kind: Action['kind']; place: string; activity: string; reason: string; minutes: number;
  score: number; cost?: number; cap?: number; paidFrom?: number; promise?: number; atLeast?: number; side?: number; aim?: string;
};

const LEISURE: { place: string; activity: string; minutes: number }[] = [
  { place: 'beach', activity: '바닷가 산책', minutes: 50 }, { place: 'plaza', activity: '벤치에서 쉬기', minutes: 40 },
  { place: 'library', activity: '책 읽기', minutes: 75 }, { place: 'records', activity: '음반 구경', minutes: 45 },
  { place: 'station-front', activity: '기차 구경', minutes: 35 }, { place: 'flowers', activity: '꽃밭 구경', minutes: 40 },
  { place: 'forest', activity: '숲길 산책', minutes: 60 }, { place: 'pier', activity: '바다 구경', minutes: 50 },
  { place: 'cafe', activity: '차 마시기', minutes: 50 },
  { place: 'riverside', activity: '강둑 산책', minutes: 50 }, { place: 'gallery', activity: '사진과 그림 보기', minutes: 45 },
  { place: 'bath', activity: '목욕', minutes: 60 }, { place: 'island', activity: '섬 둘러보기', minutes: 80 },
];

/** 규칙이 정하기 전에 LLM에게 물어본다. 기다려야 하면 null이고, 그동안 제자리에서 고민한다. */
function ask(c: Context, p: Person, q: Pick<Question, 'kind' | 'ref' | 'about' | 'place' | 'options' | 'fallback' | 'facts'>): Pick<Question, 'answer' | 'reason' | 'thought' | 'seq'> | null {
  const { w, t } = c;
  let found = w.questions.find((x) => x.who === p.id && x.kind === q.kind && x.ref === q.ref);
  if (!found) {
    if (!w.mind) return { answer: q.fallback, reason: '', thought: false, seq: null };
    found = { id: ++w.asked, who: p.id, ...q, asked: t, deadline: t + Math.max(3, Math.ceil(w.pace / 2)) * MIN, answer: null, reason: '', thought: false, seq: null };
    w.questions.push(found);
  }
  if (found.answer === null && t < found.deadline) {
    p.action = {
      kind: 'wait', place: p.place, activity: '고민 중', reason: q.options.map((o) => o.label).slice(0, 2).join(', 아니면 '),
      minutes: 3, cap: null, cost: 0, paidFrom: null, promise: null, begun: t, until: found.deadline, seq: null, stops: 0, pondering: true,
    };
    return null;
  }
  found.answer ??= found.fallback;
  return found;
}

export function decide(c: Context, p: Person): void {
  const { w, t } = c, r = self(w, p.id);
  const roll = () => random(w.rng, w.seed, `resident:${p.id}`);
  const go = (place: string) => travel(p.x, p.y, place);
  const between = (from: string, to: string) => { const a = places[from]!; return travel(a.x, a.y, to); };
  const options: Option[] = [];

  // ── 아픈 날과 아기 ──
  const ill = w.kin.ill[p.id], age = ageOf(w, p.id);
  if (age < 3 && !ill) { // 아기는 집을 나서지 않는다. 날마다의 일은 적지 않는다
    const h = places[r.home]!, night = secondOfDay(t) / HOUR < 7 || secondOfDay(t) / HOUR >= 20;
    Object.assign(p, { x: h.x, y: h.y, nx: h.x, ny: h.y, place: r.home, hunger: 20, fatigue: 20, boredom: 20, lonely: 10 });
    p.action = { kind: night ? 'sleep' : 'wait', place: r.home, activity: night ? '새근새근 자기' : '집에서 놀기', reason: '아직 어려서', minutes: 60, cap: null, cost: 0, paidFrom: null, promise: null, begun: t, until: t + HOUR, seq: null, stops: 0 };
    return;
  }
  if (ill) options.push({ kind: 'sleep', place: r.home, activity: '앓아누움', reason: '몸이 아픔', minutes: 1e6, score: 1000, cap: ill.until });
  const rite = ill ? null : riteFor(w, p.id, t, go);
  if (rite) options.push({ kind: 'leisure', place: rite.place, activity: rite.activity, reason: rite.reason, minutes: 160, cap: rite.until, score: rite.host ? 1000 : 190 });
  const patient = w.kin.care[p.id];
  if (patient && !ill && w.kin.ill[patient] && t < bedtime(w, r, t) - HOUR && p.fatigue < 85) options.push({ kind: 'leisure', place: homeOf(w, patient), activity: '간호', reason: `${josa.i(info(w, patient).name)} 앓고 있음`, minutes: 180, score: p.hunger > 60 ? 60 : 205, cap: bedtime(w, r, t) });

  const indoors = shutIn(w, p.id, t), party = ill || indoors ? null : partyFor(w, p.id, t, go);
  if (party) options.push({ kind: 'leisure', place: party.place, activity: party.labor ? '밭 울력' : party.host === p.id ? '모임 열기' : '모임에 가기', reason: party.text, minutes: 120, cap: party.at + 90 * MIN, score: party.host === p.id ? 215 : 160 });

  // ── 먼 길을 나서는 날 ──
  const far = w.land.trip;
  if (far?.who === p.id && !far.out && t >= far.at && !ill) options.push({ kind: 'leisure', place: 'station-front', activity: SET_OUT, reason: far.reason || '가 보지 않은 곳이 궁금함', minutes: 120, score: 900 });

  // ── 떠나는 날 ──
  const trip = w.town.going[p.id];
  if (trip && t >= trip.at) options.push({ kind: 'wait', place: 'station-front', activity: FAREWELL, reason: trip.reason, minutes: 40, score: 1000, cap: t + 6 * HOUR });

  // ── 정해진 일: 근무와 약속 ──
  const today = [...shiftsOn(w, r, civilDay(t) - 1), ...shiftsOn(w, r, civilDay(t)), ...shiftsOn(w, r, civilDay(t) + 1)].filter((s) => s.to > t);
  const commitments: { place: string; at: number; promise?: number }[] = [];
  for (const s of today) {
    if (p.skipped === s.from) continue;
    if (stopped(w, s)) {
      if (t >= s.from - 30 * MIN) {
        p.skipped = s.from;
        const reason = `${weatherName[w.weather.kind]} 때문에`;
        p.nudge = { reason: `${reason} ${josa.eul(s.activity)} 쉼`, seq: log(c, 'skipped', p.id, s.place, s.activity, reason, { cause: w.weather.seq || null }) };
      }
      continue;
    }
    if (t >= s.from - go(s.place) - 12 * MIN) {
      if (s.to - t < 20 * MIN) continue;
      options.push({ kind: 'work', place: s.place, activity: s.activity, reason: s.reason, minutes: 1e6, cap: s.to, paidFrom: s.from, score: 200, ...(s.side === undefined ? {} : { side: s.side }) });
    } else commitments.push({ place: s.place, at: s.from });
  }
  // 날씨로 쉬다가 다시 갤 때
  if (p.skipped && p.skipped <= t) {
    const s = today.find((x) => x.from === p.skipped);
    if (s && !stopped(w, s) && s.to - t > HOUR) options.push({ kind: 'work', place: s.place, activity: s.activity, reason: '날씨가 나아져 다시 일하러 감', minutes: 1e6, cap: s.to, paidFrom: s.from, score: 200 });
  }
  const mine = appointmentsOf(w, p.id);
  for (const a of mine) {
    if (p.excuse && a.at - t < 3 * HOUR) continue; // 이미 가지 않기로 했다
    if (t >= a.at - go(a.place) - 10 * MIN) {
      const other = info(w, a.a === p.id ? a.b : a.a).name;
      const close = w.bonds[bondKey(a.a, a.b)] ?? 0;
      if (p.fatigue > 60) {
        const who = a.a === p.id ? a.b : a.a, rule = p.fatigue * 0.8 + roll() * 35 > 62 + close * 0.4 + r.duty * 2;
        // 쓰러질 만큼 지치면 마음먹기에 달린 일이 아니다
        const q = p.fatigue > 90 ? { answer: rule ? 'rest' : 'go', reason: '', thought: false, seq: null as number | null } : ask(c, p, {
          kind: 'tired', ref: a.id, about: who, place: a.place, fallback: rule ? 'rest' : 'go',
          options: [{ id: 'go', label: `${josa.gwa(other)}의 약속에 가기` }, { id: 'rest', label: '집에서 쉬기' }],
          facts: [`${josa.gwa(other)} ${places[a.place]!.name}에서 만나기로 했다. ${a.activity}.`, `피로가 100 가운데 ${Math.round(p.fatigue)}이다. ${p.fatigue > 80 ? '서 있기도 힘들다.' : '꽤 지쳤다.'}`],
        });
        if (!q) return;
        if (q.answer === 'rest') {
          const seq = log(c, 'choice', p.id, a.place, '약속에 가지 않음', q.reason || '너무 지쳐서 쉬기로 함', { other: who, cause: a.id, data: q.thought ? { thought: true } : null });
          q.seq = seq;
          p.excuse = { reason: '너무 지쳐서 쉬기로 함', seq };
          continue;
        }
        if (q.thought && q.seq === null) {
          q.seq = log(c, 'choice', p.id, a.place, '지쳤지만 약속에 가기로 함', q.reason, { other: who, cause: a.id, data: { thought: true } });
          p.nudge = { reason: q.reason, seq: q.seq };
        }
      }
      options.push({ kind: 'meet', place: a.place, activity: a.activity, reason: `${josa.gwa(other)}의 약속`, minutes: 95, promise: a.id, score: 150 });
    } else commitments.push({ place: a.place, at: a.at, promise: a.id });
  }
  const bed = bedtime(w, r, t);

  /** 다음 일정에 늦지 않게 그 장소를 떠나야 하는 시각 */
  const leaveBy = (place: string, ignore?: number): number =>
    Math.min(...commitments.filter((x) => x.promise === undefined || x.promise !== ignore).map((x) => x.at - between(place, x.place) - 5 * MIN), Infinity);

  // ── 추가 근무 ──
  const wish = savingFor(w, p);
  const last = shiftsOn(w, r, civilDay(t)).at(-1);
  if (r.overtime && !w.market.cut[shopOf(w, r.id) ?? 'cafe'].level && last && p.place === last.place && t >= last.to && t < last.to + 10 * MIN && p.money < wish.cost + RESERVE && p.fatigue < 74 && p.hunger < 75) {
    const until = midnightOf(civilDay(t)) + r.overtime.until * HOUR;
    const clash = mine.find((a) => a.at < until + 20 * MIN && a.at > t);
    const urge = 40 + r.duty * 8 + roll() * 45;
    const pull = clash ? 62 + (w.bonds[bondKey(clash.a, clash.b)] ?? 0) * 0.5 + roll() * 20 : 65;
    let stay = urge > pull, thought = '', asked: ReturnType<typeof ask> = null;
    const short = wish.cost + RESERVE - p.money;
    if (clash) {
      const other = clash.a === p.id ? clash.b : clash.a, name = info(w, other).name;
      asked = ask(c, p, {
        kind: 'clash', ref: clash.id, about: other, place: last.place, fallback: stay ? 'work' : 'promise',
        options: [{ id: 'work', label: '추가 근무 하기' }, { id: 'promise', label: `${josa.gwa(name)}의 약속에 가기` }],
        facts: [
          `방금 근무가 끝났다. 지금부터 추가 근무를 하면 ${won(r.overtime.pay)}을 번다.`,
          `${josa.gwa(name)} 오늘 ${places[clash.place]!.name}에서 만나기로 했다. 추가 근무를 하면 약속에 못 간다.`,
          `사고 싶은 ${wish.item} 값이 ${won(short)} 모자란다.`,
        ],
      });
      if (!asked) return;
      stay = asked.answer === 'work'; thought = asked.reason;
      const reason = thought || (stay ? `${wish.item} 값이 아직 모자라서` : `${josa.gwa(info(w, other).name)}의 약속이 더 중요해서`);
      const seq = log(c, 'choice', p.id, last.place, stay ? '약속 대신 추가 근무를 고름' : '추가 근무 대신 약속을 고름', reason,
        { other, cause: clash.id, data: { work: Math.round(urge), promise: Math.round(pull), short, ...(asked.thought ? { thought: true } : {}) } });
      if (stay) p.excuse = { reason: '추가 근무를 함', seq };
      p.nudge = { reason, seq };
    }
    if (stay) options.push({
      kind: 'overtime', place: last.place, activity: '추가 근무', reason: `${wish.item} 값을 모으는 중`,
      minutes: (until - t) / MIN, cap: until, paidFrom: t, score: 180,
    });
  }

  // ── 잠 ──
  if (t >= bed) options.push({ kind: 'sleep', place: r.home, activity: '수면', reason: '잘 시간', minutes: 1e6, cap: nextWake(w, r, t), score: 170 });
  else if (p.fatigue > 88) options.push({ kind: 'sleep', place: r.home, activity: '낮잠', reason: '몹시 지침', minutes: 90, score: 100, atLeast: 30 });

  // ── 끼니 ──
  // 곧 일하러 가야 하면 조금 덜 고파도 미리 먹는다
  const beforeWork = commitments.some((x) => x.promise === undefined && x.at - t < 2 * HOUR);
  if (p.hunger > (beforeWork ? 18 : 40)) {
    // 모으는 돈을 빼고도 지갑이 넉넉하면 한 끼 값과 가는 길이 덜 아깝다
    const thrift = p.money < wish.cost ? 1.3 : 0.8, ease = easeOf(w, p);
    // 평소보다 비싸진 가게는 발길이 뜸해진다
    const meal = (place: string, activity: string, minutes: number, cost: number, bonus: number, dear = 0) => {
      if (place !== r.home && indoors) return;
      if (place !== r.home && (p.money < cost + 3000 || !isOpen(w, place, t + go(place)))) return;
      options.push({
        kind: 'eat', place, activity, minutes, cost, atLeast: 15,
        reason: p.hunger <= 40 ? (grown(w, p.id) ? '일하러 가기 전에 먹어 둠' : '공부하러 가기 전에 먹어 둠') : place === r.home ? '배가 고픔' : `배가 고프고 ${josa.i(places[place]!.name)} 열려 있음`,
        score: (beforeWork ? 62 : 30) + p.hunger * 1.2 + bonus + (place === r.home ? 0 : ease * 14) - (cost / 100) * thrift * (1 - ease * 0.5) - (go(place) / 30) * (1 - ease * 0.5) + roll() * 16 - (dear > 0 ? (dear / 100) * 3 : 0),
      });
    };
    const hour = secondOfDay(t) / HOUR;
    meal(r.home, hour < 10 ? '아침 식사' : hour < 16 ? '점심 식사' : '저녁 식사', 30, Math.round(homeMeal(w.market) * (w.woe.thin[p.id] ? 0.5 : 1)), 0);
    meal('cafe', '카페에서 식사', 40, w.market.menu.cafe, 4 + (r.tastes.cafe ?? 1) * 2 + p.lonely * 0.12, w.market.menu.cafe - 850);
    meal('bakery', '빵 사 먹기', 20, w.market.menu.bakery, 3 + (r.tastes.bakery ?? 1) * 2, w.market.menu.bakery - 480);
  }

  // ── 모은 돈으로 사기 ──
  if (wish.kind === 'spare') { /* 살 것을 정하지 않았으면 모아 둔다 */ }
  else if (p.money >= wish.cost + RESERVE && isOpen(w, 'post', t + go('post')))
    options.push({ kind: 'buy', place: 'post', activity: `${wish.item} 받기`, reason: '모은 돈으로 주문한 물건', minutes: 15, cost: wish.cost, score: 95, atLeast: 10 });
  else if (p.money >= wish.cost + RESERVE * 1.6 && secondOfDay(t) >= 18 * HOUR) // 우체국 시간에 늘 일하는 사람
    options.push({ kind: 'buy', place: r.home, activity: `${wish.item} 받기`, reason: '우체국에 갈 틈이 없어 집으로 주문함', minutes: 15, cost: wish.cost, score: 85, atLeast: 10 });

  // ── 여가 ──
  const sky = w.weather, dark = isDark(t);
  for (const l of LEISURE) {
    const place = places[l.place]!;
    if (indoors) break; // 병을 피해 집에 머문다
    if (!isOpen(w, l.place, t + go(l.place))) continue;
    if (age < 15 && (dark || ['forest', 'pier', 'island', 'riverside'].includes(l.place) || (age < 6 && !['plaza', 'flowers'].includes(l.place)))) continue; // 아이는 어두워지면 나가지 않는다
    const taste = r.tastes[l.place] ?? 0.5, law = banned(w, l.place, t + go(l.place));
    if (law && !dares(w, p.id, law, t)) continue;
    let score = 14 + p.boredom * 0.45 + taste * 7 + p.lonely * 0.12 - go(l.place) / 40 + roll() * 26 - p.fatigue * 0.15;
    const why: string[] = law ? ['안 되는 줄 알지만'] : [], fresh = novelty(w, l.place, t);
    score += charm(w, l.place, t);
    if (fresh > 0) { score += fresh; if (fresh > 4) why.push('새로 생긴 곳'); }
    if (l.place === 'bath') { if (p.money < 5000) continue; score += p.fatigue * 0.4; if (p.fatigue > 45) why.push('뜨거운 물에 몸을 풀고 싶음'); }
    if (place.outdoor) {
      if (sky.kind === 'storm') continue;
      if (sky.kind === 'rain') score -= 45;
      if (sky.kind === 'snow') score -= 12;
      if (sky.temp <= 4) score -= 12;
      if (sky.temp >= 32) score -= 14;
      if (dark) score -= 26;
      if (sky.kind === 'clear' && !dark) { score += 6; why.push('날이 맑음'); }
    } else if (isBad(sky.kind)) { score += 8; why.push(`${josa.eul(weatherName[sky.kind])} 피해`); }
    const guests = dark ? 0 : l.place === 'flowers' ? around(w, 'flowers', 'butterfly').length : l.place === 'forest' ? around(w, 'forest', 'rabbit').length : 0;
    if (guests >= 4) { score += Math.min(5, guests * 0.5); why.push(l.place === 'flowers' ? '나비가 많이 날아다님' : '토끼가 자주 보임'); }
    if (l.place === 'cafe') { if (p.money < 8000) continue; score -= 8; }
    if (shuns(w, p.id, l.place, t)) score -= 30; // 피하는 사람이 있는 곳은 가지 않는다
    if (taste >= 4) why.unshift('좋아하는 곳');
    else if (p.lonely > 60) why.unshift('사람이 보고 싶음');
    options.push({
      kind: 'leisure', place: l.place, activity: r.hobbies[l.place] ?? l.activity, minutes: Math.round(l.minutes * (0.7 + roll() * 0.6)),
      reason: why.join(', ') || (p.boredom > 50 ? '기분 전환' : '시간이 남음'), score, cost: l.place === 'cafe' ? 450 : l.place === 'bath' ? 300 : l.place === 'gallery' ? 200 : 0, atLeast: 15,
    });
  }
  // ── 스스로 세운 목표를 향한 한 걸음 ──
  for (const s of stepsOf(w, p, t)) {
    if (indoors && s.place !== r.home || !isOpen(w, s.place, t + go(s.place)) || age < 15 && dark || places[s.place]!.outdoor && (sky.kind === 'storm' || sky.kind === 'rain')) continue;
    options.push({ kind: 'leisure', place: s.place, activity: s.activity, reason: s.reason, minutes: s.minutes, atLeast: 32, aim: s.owner, score: (s.owner === p.id ? 62 : 48) + roll() * 18 - p.fatigue * 0.2 - go(s.place) / 60 });
  }
  const stall = w.will.stalls[p.id], hourStall = secondOfDay(t) / HOUR;
  if (stall && !indoors && !ill && weekday(civilDay(t)) === r.off && hourStall >= 10 && hourStall < 14 && civilDay(stall.last) !== civilDay(t) && !['rain', 'storm'].includes(sky.kind)) options.push({ kind: 'leisure', place: 'plaza', activity: STAND, reason: `${stall.item} 팔기`, minutes: 180, atLeast: 60, score: 120 });
  const missed = w.kin.lost[p.id]?.at(-1);
  if (missed && !indoors && !dark && !isBad(sky.kind)) options.push({ kind: 'leisure', place: 'graves', activity: `${josa.eul(info(w, missed).name)} 찾아가기`, reason: '보고 싶어서', minutes: 30, atLeast: 15, score: 6 + p.lonely * 0.25 + roll() * 34 - go('graves') / 40 });
  options.push({
    kind: 'leisure', place: r.home, activity: (roll() < 0.6 ? r.hobbies.home : undefined) ?? '집에서 쉬기', minutes: Math.round(40 + roll() * 50),
    reason: isBad(sky.kind) ? `${josa.i(weatherName[sky.kind])} 와서 집에 머묾` : p.fatigue > 55 ? '피곤함' : dark ? '저녁 시간' : '집이 편함',
    score: 16 + p.fatigue * 0.35 + (r.tastes.home ?? 1) * 6 + (dark ? 14 : 0) + roll() * 20, atLeast: 15,
  });

  // ── 쉬는 날에 무엇을 할지는 아침에 한 번 스스로 정한다 ──
  const hourNow = secondOfDay(t) / HOUR;
  if (w.mind && age >= 15 && !ill && !rite && !patient && hourNow >= 8 && hourNow < 15 && p.hunger <= 40 && !shiftsOn(w, r, civilDay(t)).length && !commitments.some((x) => x.at - t < 2 * HOUR)) {
    const ideas = options.filter((o) => o.kind === 'leisure').sort((a, b) => b.score - a.score).filter((o, i, all) => all.findIndex((x) => x.place === o.place) === i).slice(0, 4);
    const q = ask(c, p, {
      kind: 'dayoff', ref: civilDay(t), about: null, place: p.place, fallback: ideas[0]!.place,
      options: ideas.map((o) => ({ id: o.place, label: o.activity.startsWith('집에서') ? o.activity : `${o.place === r.home ? '집' : places[o.place]!.name}에서 ${o.activity}` })),
      facts: ['오늘은 쉬는 날이다. 아침을 먹었고 아직 아무 계획이 없다.', `${wish.kind === 'spare' ? '' : `모으는 돈은 ${wish.item} 값이고 `}지갑에 ${won(p.money)}이 있다.`],
    });
    if (!q) return;
    if (q.seq === null) {
      const pick = options.find((o) => o.kind === 'leisure' && o.place === q.answer);
      q.seq = 0;
      if (pick && q.thought) {
        q.seq = log(c, 'choice', p.id, pick.place, `쉬는 날 계획을 ${josa.ro(pick.activity)} 정함`, q.reason, { data: { thought: true } });
        pick.score += 200; pick.reason = q.reason;
        p.nudge = { reason: q.reason, seq: q.seq };
      }
    }
  }

  // ── 고르기 ──
  let best: Option | null = null, bestCap = 0;
  for (const o of options) {
    let cap = o.cap ?? Infinity;
    if (o.score === 1000) { best = o; bestCap = cap; break; }
    if (o.kind === 'overtime') cap = Math.min(cap, leaveBy(o.place, p.excuse ? mine.find((a) => a.at > t)?.id : undefined));
    else if (o.kind !== 'work' && o.kind !== 'sleep' || o.activity === '낮잠') cap = Math.min(cap, leaveBy(o.place));
    if (o.kind === 'leisure') cap = Math.min(cap, Math.max(bed, t + 10 * MIN));
    if (cap - (t + go(o.place)) < (o.atLeast ?? 0) * MIN) continue;
    if (!best || o.score > best.score) { best = o; bestCap = cap; }
  }
  best ??= { kind: 'wait', place: nearest(p), activity: '잠시 쉬기', reason: '다음 일정까지 시간이 조금 남음', minutes: 10, score: 0 };
  if (best.kind === 'wait') bestCap = Infinity;

  const nudge = p.nudge;
  p.nudge = null;
  p.action = {
    kind: best.kind, place: best.place, activity: best.activity,
    reason: nudge && best.kind !== 'sleep' && nudge.reason !== best.reason ? `${nudge.reason}. ${best.reason}` : best.reason,
    minutes: best.minutes, cap: bestCap === Infinity ? null : bestCap, cost: best.cost ?? 0,
    paidFrom: best.paidFrom ?? null, promise: best.promise ?? null, begun: null, until: null, seq: null, stops: 0, ...(best.side === undefined ? {} : { side: best.side }), ...(best.aim === undefined ? {} : { aim: best.aim }),
  };
  const goal = places[best.place]!;
  const cause = nudge?.seq ?? best.promise ?? null;
  if (p.x === goal.x && p.y === goal.y) { p.place = best.place; begin(c, p, cause); }
  else { p.goal = best.place; p.departedBy = log(c, 'depart', p.id, best.place, best.activity, p.action.reason, { cause }); }
}

/** 지금 서 있는 곳. 길 위라면 마지막 장소로 돌아간다. */
const nearest = (p: Person): string => p.place;

/** 도착해서 행동을 시작한다. 고를 때와 사정이 달라졌는지 여기서 다시 확인한다. */
export function begin(c: Context, p: Person, cause: number | null, arrived = false): void {
  const { w, t } = c, a = p.action!, r = self(w, p.id);
  const type = arrived ? 'arrive' : 'activity';
  if ((a.kind === 'eat' || a.kind === 'leisure' || a.kind === 'buy') && a.place !== r.home && !isOpen(w, a.place, t)) {
    p.nudge = { reason: `${places[a.place]!.name} 문이 닫혀 있었음`, seq: log(c, 'closed', p.id, a.place, a.activity, '문이 닫혀 있음', { cause }) };
    p.action = null;
    return;
  }
  if (a.promise !== null && !w.appointments.some((x) => x.id === a.promise)) { p.action = null; return; }
  // 아이가 쓰는 돈은 돌보는 어른이 낸다
  const keeper = grown(w, p.id) ? null : guardianOf(w, p.id), payer = w.people.find((q) => q.id === keeper) ?? p, cost = Math.min(a.cost, payer.money);
  if (a.kind === 'buy' && cost < a.cost) { p.action = null; return; }
  payer.money -= cost;
  if (cost) receive(w.market, a.place, a.kind, cost);
  a.begun = t;
  if (a.kind === 'leisure' && w.laws.list.length) caught(c, p);
  a.until = Math.max(t + MIN, Math.min(t + a.minutes * MIN, a.cap ?? Infinity));
  if (a.kind === 'buy') {
    const saving = savingFor(w, p), item = a.activity.replace(/ 받기$/, '');
    a.seq = log(c, 'bought', p.id, a.place, item, a.reason, { cause, data: { cost, item } });
    if (saving.kind === 'goal') bought(c, p); else p.wish++;
  } else a.seq = log(c, type, p.id, a.place, a.activity, a.reason, { cause, data: cost ? { cost, kind: a.kind, ...(payer === p ? {} : { by: payer.id }) } : null });
}

/** 행동을 마치거나 도중에 그만둔다 */
export function finish(c: Context, p: Person): void {
  const { w, t } = c, a = p.action!, r = self(w, p.id);
  p.action = null;
  if (a.begun === null) return;
  if (a.kind === 'work' && a.paidFrom !== null) {
    const hours = Math.max(0, t - Math.max(a.begun, a.paidFrom)) / HOUR;
    const luck = r.freelance ? 0.5 + random(w.rng, w.seed, `resident:${p.id}`) : 1;
    if (a.place === 'farm' || a.place === 'garden') {
      const n = ['sora', 'taku'].includes(roleOf(w, p.id)) ? reap(w.market, a.place === 'farm' ? 'crop' : 'garden') : 0;
      if (n) log(c, 'harvest', p.id, a.place, '채소 거두기', '', { cause: a.seq, data: { n } });
    }
    if (a.activity === '일자리 알아보기') { jobHunt(c, p); return; }
    const pay = wages(w.market, roleOf(w, p.id), Math.round(((a.side ?? r.wage) * hours * luck) / 10) * 10, a.side !== undefined);
    if (['nana', 'yuna'].includes(roleOf(w, p.id)) && hours > 1) picture(c, p, a);
    if (pay > 0) { const tax = withhold(w, pay); p.money += pay - tax; log(c, 'paid', p.id, a.place, a.activity, '', { cause: a.seq, data: { pay, hours: Math.round(hours * 10) / 10, ...(tax ? { tax } : {}) } }); }
  } else if (a.kind === 'overtime') {
    const pay = wages(w.market, roleOf(w, p.id), Math.round(((r.overtime?.pay ?? 0) * Math.min(1, (t - a.begun) / (a.minutes * MIN))) / 10) * 10);
    const tax = withhold(w, pay); p.money += pay - tax;
    log(c, 'paid', p.id, a.place, a.activity, '', { cause: a.seq, data: { pay, hours: Math.round(((t - a.begun) / HOUR) * 10) / 10, ...(tax ? { tax } : {}) } });
  } else if (a.activity === '앓아누움') return;
  else if (a.kind === 'eat') { const thin = w.woe.thin[p.id] !== undefined && a.place === r.home; if (thin) p.fatigue = Math.min(100, p.fatigue + 5); p.hunger = Math.max(0, p.hunger - (thin ? 55 : 85) * Math.min(1, (t - a.begun) / (15 * MIN))); }
  else if (a.activity === STAND) sell(c, p, a);
  else if (a.aim) stepped(c, p, a);
  else if (a.kind === 'sleep') { if (ageOf(w, p.id) >= 3) log(c, 'activity', p.id, a.place, a.activity === '낮잠' ? '낮잠에서 깸' : '일어남', shiftsOn(w, r, civilDay(t)).length ? (grown(w, p.id) ? '일하는 날' : '공부하는 날') : '쉬는 날', { cause: a.seq }); }
}

/** 그날 본 것을 사진이나 그림으로 남긴다. 화면은 여기 적힌 사실만으로 그림을 다시 그린다. */
/** 그 자리에 실제로 있던 것 가운데 하나를 담는다. 나래의 아침 사진만 늘 같은 구도의 바다다. */
function picture(c: Context, p: Person, a: Action): void {
  const { w } = c, near = (sp: 'butterfly' | 'rabbit' | 'fox') => around(w, a.place, sp, 7).length;
  const sum = w.people.filter((q) => q !== p && !q.goal && q.place === a.place && q.action?.begun != null).map((q) => q.id).slice(0, 4);
  const flowers = w.eco.flowers.filter((f) => Math.abs((f.c % 44) - places[a.place]!.x) <= 7 && Math.abs(Math.floor(f.c / 44) - places[a.place]!.y) <= 7).length;
  const nana = roleOf(w, p.id) === 'nana', beach = a.place === 'beach';
  const found = [...(near('rabbit') ? ['rabbit'] : []), ...(near('fox') ? ['fox'] : []), ...(near('butterfly') ? ['butterfly'] : []), ...(flowers > 4 ? ['flower'] : []), ...sum.map((id) => `who:${id}`)];
  const list = [...found, ...(beach ? ['gull', 'shell', ...(w.weather.kind === 'clear' ? ['sun'] : [])] : ['plaza', 'roofs'])];
  const view = nana && a.activity === '바다 촬영' ? 'sea' : list[Math.floor(random(w.rng, w.seed, 'picture') * list.length)]!, who = view.startsWith('who:') ? view.slice(4) : null;
  const title = who ? info(w, who).name : { sea: '바다', rabbit: '토끼', fox: '여우', butterfly: '나비', flower: '꽃', gull: '갈매기', shell: '조개', sun: '기우는 해', plaza: '광장', roofs: '지붕' }[view]!;
  log(c, 'picture', p.id, a.place, `${title} ${nana ? '사진' : '그림'}`, '', {
    cause: a.seq, data: { view: who ? 'who' : view, who: who ?? '', kind: w.weather.kind, temp: w.weather.temp, snow: Math.round(w.eco.snow * 100), butterfly: near('butterfly'), rabbit: near('rabbit'), fox: near('fox'), flowers, people: sum.join(',') },
  });
}

/** 모으는 돈을 빼고도 지갑이 얼마나 넉넉한지 0~1 */
function easeOf(w: World, p: Person): number {
  const wish = savingFor(w, p); return grown(w, p.id) ? Math.max(0, Math.min(1, (p.money - (wish.kind === 'spare' ? 0 : wish.cost) - 60000) / 200000)) : 0;
}
/** 일터를 비울 수 없는 점심때, 지갑이 넉넉하면 문을 연 가게에서 시켜 먹기도 한다. 시킬지는 날마다 한 번 마음이 정해진다 */
function lunch(c: Context, p: Person): void {
  const { w, t } = c, hour = secondOfDay(t) / HOUR, a = p.action!;
  if (hour < 11 || hour >= 14 || p.hunger <= 30 || w.woe.thin[p.id]) return;
  const mood = random({}, w.seed, `lunch:${p.id}:${civilDay(t)}`), ease = easeOf(w, p); if (mood >= ease * 0.25) return;
  const open = SHOPS.filter((s) => s !== a.place && isOpen(w, s, t) && p.money >= w.market.menu[s] + 3000); if (!open.length) return;
  const shop = open[Math.floor((mood / (ease * 0.25)) * open.length)]!, cost = w.market.menu[shop];
  p.money -= cost; p.hunger = 5; receive(w.market, shop, 'eat', cost);
  log(c, 'meal', p.id, a.place, shop === 'cafe' ? '카페 점심 시켜 먹기' : '빵집 빵 시켜 먹기', '일터를 비울 틈이 없어서', { cause: a.seq, data: { cost, from: shop } });
}

/** 1분마다 욕구가 변한다 */
export function live(c: Context, p: Person): void {
  if (away(c.w, p.id)) return;
  const a = p.goal ? null : p.action, kind = a?.kind;
  const add = (key: 'hunger' | 'fatigue' | 'boredom' | 'lonely', perHour: number) => { p[key] = Math.max(0, Math.min(100, p[key] + perHour / 60)); };
  const asleep = kind === 'sleep', working = kind === 'work' || kind === 'overtime';
  add('hunger', asleep ? 3 : 8);
  add('fatigue', asleep ? (mended(c.w, a!.place, c.t) ? -15 : -13) : a?.activity === '목욕' ? -14 : kind === 'leisure' && a!.place === self(c.w, p.id).home ? 1 : working ? 6.5 : 4.5);
  add('boredom', kind === 'leisure' || kind === 'meet' ? -30 : asleep ? -2 : working ? 6 : 3);
  add('lonely', asleep ? 0 : 2.5);
  // 앓아누운 사람은 머리맡에 놓인 죽을 조금씩 먹는다
  if (a?.activity === '앓아누움' && a.begun !== null) p.hunger = Math.min(p.hunger, 55);
  if (ageOf(c.w, p.id) < 6) p.lonely = Math.min(p.lonely, 40); // 어린아이는 늘 식구가 곁에 있다
  if (working && a!.side === undefined && self(c.w, p.id).staffMeal && p.hunger > 45) {
    p.hunger = 5;
    log(c, 'meal', p.id, a!.place, '직원 식사', '일하는 중에 끼니를 해결함', { cause: a!.seq });
  } else if (working && !self(c.w, p.id).staffMeal) lunch(c, p);
}

/** 배달: 15분쯤마다 다른 집으로 간다 */
export function nextStop(c: Context, p: Person): void {
  const a = p.action!;
  if (a.kind !== 'work' || a.activity !== '우편 배달' || a.begun === null || p.goal) return;
  if (c.t < a.begun + a.stops * 14 * MIN || a.until! - c.t < 10 * MIN) return;
  const people = c.w.people.filter((q) => q.id !== p.id && grown(c.w, q.id));
  if (!people.length) return;
  const to = people[(civilDay(c.t) * 7 + a.stops) % people.length]!;
  a.stops++;
  if (self(c.w, to.id).home === p.place) return;
  p.goal = self(c.w, to.id).home;
  p.departedBy = log(c, 'depart', p.id, p.goal, '우편 배달', `${info(c.w, to.id).name}에게 온 우편물`, { other: to.id, cause: a.seq });
}

/** 정해 둔 목표를 다 이루면 집을 고친다 */
export const wishOf = (r: Resident, n: number): { item: string; cost: number } =>
  r.wishes[n] ?? { item: '집 고칠 자재', cost: 250000 + (n - r.wishes.length) * 100000 };


// ── 만남과 약속 ─────────────────────────────────────────
const homes = new Set(Object.values(byId).map((r) => r.home));
const SLOTS = [9.5, 10.5, 14, 15, 17, 18.5, 19, 19.5];
const DATES: Record<string, string> = {
  beach: '함께 바닷가 걷기', plaza: '광장에서 이야기하기', records: '함께 음반 고르기', flowers: '함께 꽃 보기',
  forest: '함께 숲길 걷기', 'station-front': '함께 기차 보기', pier: '함께 바다 보기',
  riverside: '함께 강둑 걷기', island: '함께 섬 둘러보기',
};

export function mingle(c: Context): void {
  const { w, t } = c, roll = () => random(w.rng, w.seed, 'social');
  const around = w.people.filter((p) => !p.goal && p.action?.begun != null && p.action.kind !== 'sleep' && ageOf(w, p.id) >= 6 && !away(w, p.id)), crowd: Record<string, number> = {};
  for (const p of around) crowd[p.place!] = (crowd[p.place!] ?? 0) + 1;
  for (let i = 0; i < around.length; i++) for (let j = i + 1; j < around.length; j++) {
    const a = around[i]!, b = around[j]!;
    if (a.place !== b.place) continue;
    const key = bondKey(a.id, b.id), home = homes.has(a.place), told = w.kin.heart[a.id]?.to === b.id || w.kin.heart[b.id]?.to === a.id;
    // 집에서는 식구끼리 하루에 한 번쯤 이야기한다
    if (home && (homeOf(w, a.id) !== a.place || homeOf(w, b.id) !== a.place || !isFamily(w, a.id, b.id))) continue;
    if (t - (w.talked[key] ?? -Infinity) < (home ? 20 : 3) * HOUR) continue;
    if (!told && !home && apart(w, a.id, b.id, t)) continue; // 한동안 마주치지 않기로 했다
    // 사람이 북적여도 한 사람이 나눌 수 있는 이야기는 그만큼 늘지 않는다
    const busy = Number(a.action!.kind === 'work') + Number(b.action!.kind === 'work');
    if (!told && roll() > (busy === 2 ? 0.08 : busy === 1 ? 0.12 : 0.25) * Math.min(1, 6 / (crowd[a.place!]! - 1)) ** 2) continue;
    const first = w.talked[key] === undefined && w.bonds[key] === undefined;
    const rift = w.rifts[key]; // 다툰 사이는 말을 섞어도 가까워지지 않는다
    const bond = (w.bonds[key] = closer(w.bonds[key] ?? 0, rift ? 0 : reachOut(w, a.id, b.id, t) ? 4 : 3)); // 가까워지려고 마음먹은 사이는 더 살갑게 군다
    w.talked[key] = t;
    a.lonely = Math.max(0, a.lonely - 35); b.lonely = Math.max(0, b.lonely - 35);
    const seq = log(c, 'talk', a.id, a.place, '이야기를 나눔', first ? '처음으로 말을 나눔' : '마주침', { other: b.id, cause: b.action!.seq, data: { bond, first } });
    hearts(c, a.id, b.id, a.place, seq);
    whisper(c, a.id, b.id, a.place, seq);
    // 생각할 수 있는 마을에서는 약속도 나눈 말에서 나온다
    if (!w.mind && !home && grown(w, a.id) && grown(w, b.id) && roll() < 0.04 + bond / 400 + (loveOf(w, a.id)?.other === b.id ? 0.25 : 0) && !rift) arrange(c, a.id, b.id, seq, roll);
  }
}

function arrange(c: Context, a: string, b: string, cause: number, roll: () => number): void {
  const { w, t } = c;
  if (w.appointments.some((x) => bondKey(x.a, x.b) === bondKey(a, b))) return;
  for (let i = 0; i < 12; i++) {
    const at = midnightOf(civilDay(t) + Math.floor(roll() * 4)) + SLOTS[Math.floor(roll() * SLOTS.length)]! * HOUR;
    const pick = Object.keys(DATES).filter((id) => ready(w, id)).map((id) => ({
      id, score: (info(w, a).tastes[id] ?? 0) + (info(w, b).tastes[id] ?? 0) + roll() * 4 - (places[id]!.outdoor && isDark(at) ? 3 : 0),
    })).sort((x, y) => y.score - x.score)[0]!;
    if (at < t + 90 * MIN || !isFree(w, a, at, at + 90 * MIN) || !isFree(w, b, at, at + 90 * MIN)) continue;
    if (pick.id === 'records' && secondOfDay(at) / HOUR > 18) continue;
    const id = log(c, 'promise', a, pick.id, DATES[pick.id]!, '이야기하다 약속을 잡음', { other: b, cause, data: { when: at } });
    w.appointments.push({ id, a, b, place: pick.id, at, activity: DATES[pick.id]! });
    return;
  }
}

/** 대화에서 정한 대로 약속을 잡는다. 둘 다 비는 시간이 없으면 말로만 끝난다 */
export function arrangeAt(c: Context, a: string, b: string, place: string, days: number, say: string, cause: number): boolean {
  const { w, t } = c;
  if (!ready(w, place) || banned(w, place, midnightOf(civilDay(t)) + 15 * HOUR) || !grown(w, a) || !grown(w, b) || w.appointments.some((x) => bondKey(x.a, x.b) === bondKey(a, b))) return false;
  for (const d of [days, days + 1, days + 2, days + 3]) for (const slot of [15, 17, 18.5, 14, 10.5, 19, 9.5]) {
    const at = midnightOf(civilDay(t) + d) + slot * HOUR;
    if (at < t + 90 * MIN || !isFree(w, a, at, at + 90 * MIN) || !isFree(w, b, at, at + 90 * MIN) || (['records', 'gallery', 'library', 'cafe', 'bakery', 'post'].includes(place) && slot > 17) || (place === 'records' && slot < 11)) continue;
    const activity = DATES[place] ?? `${places[place]!.name}에서 만나기`;
    w.appointments.push({ id: log(c, 'promise', a, place, activity, say, { other: b, cause, data: { when: at, said: true } }), a, b, place, at, activity });
    return true;
  }
  return false;
}

/** 약속 시각 전후로 취소, 만남, 어긋남을 판정한다. 실제로 그 자리에 있어야 만난 것이다. */
export function settleAppointments(c: Context): void {
  const { w, t } = c;
  for (const x of [...w.appointments]) {
    if (t < x.at - 45 * MIN) continue;
    const a = w.people.find((p) => p.id === x.a)!, b = w.people.find((p) => p.id === x.b)!;
    const key = bondKey(x.a, x.b), here = (p: Person) => p.action?.promise === x.id && p.action.begun !== null;
    const close = () => { w.appointments = w.appointments.filter((y) => y !== x); a.excuse = null; b.excuse = null; };
    const release = (p: Person, reason: string, seq: number) => { p.nudge = { reason, seq }; if (here(p)) { p.action = null; } };
    if (t < x.at && places[x.place]!.outdoor && (w.weather.kind === 'rain' || w.weather.kind === 'storm')) {
      const seq = log(c, 'cancelled', x.a, x.place, x.activity, `${weatherName[w.weather.kind]} 때문에`, { other: x.b, cause: w.weather.seq || x.id });
      close();
      for (const p of [a, b]) release(p, '약속이 날씨로 취소됨', seq);
    } else if (t >= x.at && here(a) && here(b)) {
      const bond = (w.bonds[key] = closer(w.bonds[key] ?? 0, 9));
      a.lonely = 0; b.lonely = 0; w.talked[key] = t;
      const met = log(c, 'met', x.a, x.place, x.activity, '약속을 지킴', { other: x.b, cause: x.id, data: { bond } });
      close();
      hearts(c, x.a, x.b, x.place, met);
      // 약속은 끝났지만 함께 있는 시간은 이어진다
      a.action!.promise = null; b.action!.promise = null;
    } else if (t >= x.at + 20 * MIN) {
      const waiting = here(a) ? a : here(b) ? b : null;
      if (waiting) {
        const absent = waiting === a ? b : a;
        const bond = (w.bonds[key] = Math.max(0, Math.round((w.bonds[key] ?? 0) - 10)));
        const reason = absent.excuse?.reason ?? '제시간에 오지 못함';
        const seq = log(c, 'broken', absent.id, x.place, x.activity, reason, { other: waiting.id, cause: absent.excuse?.seq ?? x.id, data: { bond } });
        close();
        release(waiting, `${josa.i(info(w, absent.id).name)} 오지 않음`, seq);
      } else {
        log(c, 'cancelled', x.a, x.place, x.activity, '둘 다 오지 못함', { other: x.b, cause: x.id });
        close();
      }
    }
  }
}

export const cellOf = (p: Person): number => p.y * W + p.x;

export function newPerson(w: World, id: string, t: number): Person {
  const r = self(w, id), home = places[r.home]!;
  // 잘 시간이면 그때부터 자고 있었던 것으로, 아니면 아침부터 깨어 있던 것으로 친다
  const slept = (t - bedtime({ seed: w.seed } as World, r, t)) / HOUR, fatigue = slept >= 0 ? 85 - slept * 11 : 85 + Math.max(-16, slept) * 5;
  return {
    id, x: home.x, y: home.y, nx: home.x, ny: home.y, stepStart: 0, stepEnd: 0,
    goal: null, place: r.home, departedBy: null, action: null, money: r.money,
    hunger: 35, fatigue: Math.max(5, fatigue), boredom: 30, lonely: 30,
    wish: 0, skipped: 0, nudge: null, excuse: null,
  };
}
