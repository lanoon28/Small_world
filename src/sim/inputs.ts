// 마을 밖(LLM)에서 들어오는 입력. 규칙과 이 입력만 있으면 같은 마을을 다시 만들 수 있다.
import { closer } from './closer.ts';
import { guestInput, YOU, type GuestInput } from './guest.ts';
import { refuseCustom, refuseMotion, type Custom, type Motion } from './laws.ts';
import { self } from './roles.ts';
import { applyPact, refusePlan, type Pact, type Plan } from './will.ts';
import { chilled, warmed } from './ties.ts';
import { bondKey, log, now, type Context, type World, type WorldEvent } from './types.ts';

export type Mood = 'warm' | 'plain' | 'cold' | 'quarrel' | 'makeup';
export type Input =
  | { kind: 'mind'; on: boolean }
  | { kind: 'pace'; speed: number }
  | { kind: 'answer'; id: number; option: string; reason: string; plan?: Plan; motion?: Motion; custom?: Custom }
  | { kind: 'feel'; a: string; b: string; place: string; mood: Mood; reason: string; cause: number; pact?: Pact }
  | GuestInput;
export type LoggedInput = Input & { tick: number };

/** 입력을 받아들였으면 true. 늦었거나 맞지 않는 입력은 아무것도 바꾸지 않는다. */
export function applyInput(w: World, input: Input, emit: (e: WorldEvent) => void): boolean {
  const c: Context = { w, t: now(w), emit };
  if (input.kind === 'guest') return guestInput(c, input);
  if (input.kind === 'mind') {
    if (w.mind === input.on) return false;
    w.mind = input.on;
    if (!input.on) for (const q of w.questions) if (q.answer === null) { q.deadline = c.t; wake(w, q.who, c.t); }
    return true;
  }
  if (input.kind === 'pace') { if (w.pace === input.speed || !(input.speed >= 1)) return false; w.pace = input.speed; return true; }
  if (input.kind === 'answer') {
    const q = w.questions.find((x) => x.id === input.id);
    if (!q || q.answer !== null || c.t >= q.deadline || !q.options.some((o) => o.id === input.option)) return false;
    if (q.kind === 'aim' && input.option === 'new') { if (!input.plan || refusePlan(w, q.who, input.plan)) return false; q.plan = input.plan; }
    if (q.kind === 'motion' && input.option !== 'none') { if (!input.motion || (input.option === 'repeal') !== (input.motion.repeal !== null) || refuseMotion(w, input.motion)) return false; q.motion = input.motion; }
    if (q.kind === 'custom' && input.option === 'new') { if (!input.custom || refuseCustom(w.land.found.find((r) => r.id === q.place), input.custom)) return false; q.custom = input.custom; }
    q.answer = input.option; q.reason = input.reason; q.thought = true;
    wake(w, q.who, c.t);
    return true;
  }
  // 그사이 마을을 떠난 사람과의 일은 남기지 않는다
  if ([input.a, input.b].some((id) => id !== YOU && !w.people.some((p) => p.id === id))) return false;
  // 화면 앞의 사람과는 다투지 않는다. 서먹해질 뿐이다
  if ((input.a === YOU || input.b === YOU) && (input.mood === 'quarrel' || input.mood === 'makeup')) return false;
  const felt = feel(c, input), did = input.pact !== undefined && applyPact(c, input.a, input.b, input.place, input.pact, input.cause);
  return felt || did;
}

/** 이야기를 나눈 뒤 달라진 사이 */
function feel(c: Context, input: Extract<Input, { kind: 'feel' }>): boolean {
  const { w } = c, key = bondKey(input.a, input.b), bond = w.bonds[key] ?? 0, rift = w.rifts[key];
  const lower = (by: number) => { w.bonds[key] = Math.max(0, Math.round((bond - by) * 10) / 10); };
  switch (input.mood) {
    case 'plain': return false;
    case 'warm': w.bonds[key] = closer(bond, 2); warmed(w, input.a, input.b); return true;
    case 'cold': lower(4); if (!rift) chilled(w, input.a, input.b, input.reason, c.t); return true;
    case 'quarrel': {
      if (rift) return false;
      lower(12);
      const seq = log(c, 'quarrel', input.a, input.place, '말다툼', input.reason, { other: input.b, cause: input.cause, data: { bond: w.bonds[key]! } });
      w.rifts[key] = { seq, at: c.t }; delete w.will.chill[key];
      return true;
    }
    case 'makeup':
      if (!rift) return false;
      w.bonds[key] = closer(bond, 8);
      delete w.rifts[key];
      log(c, 'makeup', input.a, input.place, '화해', input.reason, { other: input.b, cause: input.cause, data: { bond: w.bonds[key]! } });
      return true;
  }
}

/** 고민을 끝내고 다음 분에 다시 고르게 한다 */
function wake(w: World, who: string, t: number): void {
  const a = w.people.find((p) => p.id === who)?.action;
  if (a?.pondering) a.until = t;
}

/** 답해 줄 LLM이 없는 복제본을 만들 때 쓴다 */
export function silence(w: World): World { applyInput(w, { kind: 'mind', on: false }, () => {}); return w; }

/** 오래 지난 다툼은 저절로 풀린다. 모델이 꺼져 있어도 영영 남지 않는다. */
export function healRifts(c: Context): void {
  for (const [key, rift] of Object.entries(c.w.rifts)) {
    if (c.t - rift.at < 10 * 86400) continue;
    const [a, b] = key.split('|') as [string, string];
    delete c.w.rifts[key];
    log(c, 'makeup', a, self(c.w, a).home, '화해', '시간이 지나 마음이 풀림', { other: b, cause: rift.seq, data: { bond: c.w.bonds[key] ?? 0 } });
  }
}
