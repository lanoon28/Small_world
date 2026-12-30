import type { Eco } from './eco.ts';
import type { Kin } from './kin.ts';
import type { Land } from './land.ts';
import type { Market } from './economy.ts';
import type { Guest } from './guest.ts';
import type { Town } from './town.ts';
import type { RngTable } from './rng.ts';
import type { Custom, Laws, Motion } from './laws.ts';
import type { Plan, Will } from './will.ts';
import type { Woe } from './woe.ts';

export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'snow' | 'storm';

export type Action = {
  kind: 'work' | 'overtime' | 'sleep' | 'eat' | 'leisure' | 'meet' | 'buy' | 'wait';
  place: string; activity: string; reason: string;
  /** 도착해서 머무는 시간(분)과, 늦어도 자리를 뜨는 시각 */
  minutes: number; cap: number | null;
  cost: number;
  /** 근무 시작 시각. 일찍 와도 이때부터 급여를 센다. */
  paidFrom: number | null;
  promise: number | null;
  /** 도착한 뒤에 채워진다 */
  begun: number | null; until: number | null; seq: number | null;
  /** 배달처럼 돌아다니는 일의 방문 횟수 */
  stops: number;
  /** LLM의 답을 기다리며 고민하는 중 */
  pondering?: true;
  /** 부업의 시급 */
  side?: number;
  /** 누구의 목표를 위한 일인지 */
  aim?: string;
};

/** 규칙 대신 LLM에게 물어보는 갈림길. 마감까지 답이 없으면 규칙이 고른 fallback을 따른다. */
export type Question = {
  id: number; who: string; kind: 'clash' | 'tired' | 'dayoff' | 'price' | 'hours' | 'rescue' | 'vote' | 'side' | 'help' | 'leave'
    | 'love' | 'accept' | 'marry' | 'wed' | 'part' | 'child' | 'name' | 'path' | 'retire' | 'nurse' | 'ward'
    | 'explore' | 'christen' | 'settle' | 'council'
    | 'aim' | 'invite' | 'repay' | 'rumor' | 'chill' | 'olive' | 'spend'
    | 'motion' | 'assent' | 'custom'
    | 'guard' | 'sow' | 'table' | 'bucket' | 'lodge' | 'covet' | 'plea' | 'grudge' | 'truce';
  /** 같은 갈림길을 두 번 묻지 않기 위한 번호(약속 번호나 날짜) */
  ref: number;
  about: string | null; place: string;
  options: { id: string; label: string }[]; fallback: string;
  facts: string[];
  asked: number; deadline: number;
  answer: string | null; reason: string; thought: boolean;
  /** 이 선택을 남긴 사건 번호. 0이면 남기지 않고 끝남 */
  seq: number | null;
  /** 하던 일을 멈추지 않고 답하는 질문. 답을 받아 일어날 일까지 끝나면 done */
  calm?: true; done?: true;
  data?: Record<string, number | string>;
  /** 스스로 써낸 목표 */
  plan?: Plan;
  /** 스스로 써낸 안건과 풍습 */
  motion?: Motion; custom?: Custom;
};

export type Person = {
  id: string;
  /** 서 있는 칸, 걷는 중이면 출발 칸 */
  x: number; y: number;
  nx: number; ny: number; stepStart: number; stepEnd: number;
  /** 향하는 곳. 도착하면 null */
  goal: string | null; place: string; departedBy: number | null;
  action: Action | null;
  money: number;
  /** 0(좋음)~100(나쁨) */
  hunger: number; fatigue: number; boredom: number; lonely: number;
  /** 지금 모으고 있는 목표의 순번 */
  wish: number;
  /** 건너뛰기로 한 근무의 시작 시각 */
  skipped: number;
  /** 다음 결정에 영향을 준 일 */
  nudge: { reason: string; seq: number } | null;
  /** 약속에 가지 않기로 한 이유 */
  excuse: { reason: string; seq: number } | null;
};

export type Appointment = { id: number; a: string; b: string; place: string; at: number; activity: string };

/** 전부 JSON으로 저장되는 값이다. 여기 없는 숨은 상태를 만들지 않는다. */
export type World = {
  rules: number; seed: string;
  /** 세계가 시작된 unix 초. 현재 시각 = epoch + tick */
  epoch: number; tick: number; eventSeq: number;
  rng: RngTable;
  people: Person[];
  weather: { kind: WeatherKind; temp: number; drift: number; seq: number };
  /** 'aoi|ren' → 친밀도 0~100 */
  bonds: Record<string, number>;
  /** 마지막으로 이야기한 시각 */
  talked: Record<string, number>;
  appointments: Appointment[];
  /** LLM이 답할 수 있는 상태인지. 꺼져 있으면 모든 선택을 규칙이 한다. */
  mind: boolean;
  /** 현실 1초에 마을이 몇 초 흐르는지. 빠를수록 고민하는 시간을 늘려 실제로 생각할 틈을 지킨다 */
  pace: number;
  asked: number;
  questions: Question[];
  /** 다투고 아직 풀지 않은 사이 */
  rifts: Record<string, { seq: number; at: number }>;
  eco: Eco;
  market: Market;
  town: Town;
  /** 나이, 가족, 병과 죽음 */
  kin: Kin;
  /** 마을 바깥에서 찾아낸 땅과 그곳에 사는 사람 */
  land: Land;
  /** 주민이 스스로 품은 목표와, 말이 만든 일들 */
  will: Will;
  /** 주민이 정한 마을 규칙 */
  laws: Laws;
  /** 전염병, 흉년, 큰불, 다툼 */
  woe: Woe;
  /** 이 마을을 직접 걸어 다니는 사람. 들어온 적이 없으면 null */
  guest: Guest | null;
};

export type EventType =
  | 'depart' | 'arrive' | 'activity' | 'deliver' | 'paid' | 'meal' | 'bought' | 'rent'
  | 'talk' | 'promise' | 'met' | 'broken' | 'cancelled' | 'choice' | 'quarrel' | 'makeup'
  | 'skipped' | 'closed' | 'weather' | 'moved'
  // 자연. actor는 동물 번호나 종이다
  | 'arrived' | 'born' | 'died' | 'extinct' | 'variant' | 'species' | 'census' | 'drought'
  // 사람과 자연이 만난 일. actor는 주민이다
  | 'sighting' | 'planted' | 'raid'
  // 경제와 마을 살림
  | 'harvest' | 'damage' | 'price' | 'menu' | 'hours' | 'hired' | 'visitors' | 'market' | 'grant'
  | 'shut' | 'invest' | 'aid' | 'left' | 'farewell' | 'ballot'
  | 'vote' | 'started' | 'built' | 'ruined' | 'share'
  // 사람의 일생. 사람의 태어남과 죽음은 birth와 passed로, 동물의 born, died와 나눈다
  | 'confess' | 'couple' | 'refused' | 'engaged' | 'wedding' | 'parted' | 'expecting' | 'birth' | 'grown' | 'took' | 'retired' | 'adopted' | 'held'
    | 'explored' | 'found' | 'named' | 'settled' | 'council' | 'raised' | 'wrecked' | 'hunger' | 'joined' | 'shipment' | 'letter' | 'deserted' | 'returned' | 'flood'
  | 'sick' | 'healed' | 'passed' | 'mourn' | 'funeral' | 'pension'
  // 스스로 세운 목표와 말이 만든 일
  | 'aimed' | 'achieved' | 'dropped' | 'gathering' | 'teamed' | 'lent' | 'repaid' | 'delayed' | 'dodged' | 'rumor' | 'cleared' | 'spent' | 'stall' | 'labor'
  // 주민이 만든 규칙과 풍습
  | 'proposed' | 'lawed' | 'rejected' | 'repealed' | 'taxed' | 'doled' | 'fined' | 'erected' | 'custom'
  // 큰 시련과 그것을 버티는 일
  | 'plague' | 'plagueend' | 'guarded' | 'blight' | 'blightend' | 'sown' | 'thinned' | 'fed' | 'fire' | 'doused' | 'burned' | 'lost' | 'lodged' | 'turned' | 'rehomed'
  | 'poached' | 'begged' | 'spared' | 'spurned' | 'grudge' | 'feud' | 'truce'
  // 그날 만든 사진과 그림
  | 'picture'
  // 직접 걸어 다니는 사람이 한 일
  | 'chat' | 'gift' | 'did';

export type WorldEvent = {
  seq: number; at: number; type: EventType;
  actor: string; other: string | null; place: string;
  activity: string; reason: string;
  /** 이 사건을 일으킨 앞선 사건 번호 */
  cause: number | null;
  data: Record<string, number | string | boolean> | null;
};

export type Context = { w: World; t: number; emit: (e: WorldEvent) => void };

export const now = (w: World): number => w.epoch + w.tick;
export const bondKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function log(
  c: Context, type: EventType, actor: string, place: string, activity: string, reason: string,
  extra: { other?: string; cause?: number | null; data?: WorldEvent['data'] } = {},
): number {
  const seq = ++c.w.eventSeq;
  if (c.w.market && (type === 'drought' || type === 'raid' || type === 'arrived' || type === 'harvest')) c.w.market.marks[type] = seq;
  c.emit({
    seq, at: c.t, type, actor, other: extra.other ?? null, place, activity, reason,
    cause: extra.cause ?? null, data: extra.data ?? null,
  });
  return seq;
}
