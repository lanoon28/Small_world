// 주민에게 던지는 질문. 기다리는 동안 하던 일을 계속하고, 마감까지 답이 없으면 규칙이 고른 쪽을 따른다.
import { random } from './rng.ts';
import type { Context, Question } from './types.ts';

export function pose(c: Context, q: Pick<Question, 'who' | 'kind' | 'ref' | 'place' | 'options' | 'fallback' | 'facts'> & { about?: string; minutes: number; data?: Question['data'] }): void {
  const { w, t } = c, { minutes, about, ...rest } = q;
  if (w.land.trip?.who === q.who && w.land.trip.out) return; // 먼 길을 떠난 사람에게는 물을 수 없다
  const id = ++w.asked;
  // 앞에 놓인 답을 고르는 버릇에 휘둘리지 않게 순서를 섞는다
  const order = rest.options.map((o) => ({ o, k: random({}, w.seed, `order:${id}:${o.id}`) })).sort((a, b) => a.k - b.k).map((x) => x.o);
  w.questions.push({ id, ...rest, options: order, about: about ?? null, asked: t, deadline: w.mind ? t + Math.max(minutes, w.pace * 1.5) * 60 : t, answer: null, reason: '', thought: false, seq: null, calm: true });
}
