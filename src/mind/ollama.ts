import type { Task } from './prompts.ts';

export const OLLAMA = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';
export type Reply<T> = { value: T | null; problem: string | null; seconds: number; tokens: number; speed: number; load: number };

/** 이 모델로 답할 수 있는지 */
export async function has(model: string): Promise<boolean> {
  try {
    const r = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(3000) });
    const { models } = await r.json() as { models: { name: string }[] };
    return r.ok && models.some((m) => m.name === model);
  } catch { return false; }
}

/** 모델은 한 번에 하나만 쓴다. 주민의 생각과 사무실의 일이 서로 기다린다 */
let line: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> { const mine = line.then(work); line = mine.catch(() => {}); return mine; }

export type Message = { role: 'system' | 'user' | 'assistant'; content: string };
/** 글자가 태오는 대로 넘겨주며 길게 쓴다. cut은 길이 제한에 걸렸다는 뜻이다 */
export const write = (model: string, messages: Message[], o: { limit: number; seed: number; signal: AbortSignal; hear: (text: string) => void; begin?: () => void }): Promise<{ cut: boolean }> => inTurn(async () => {
  o.signal.throwIfAborted(); o.begin?.();
  const r = await fetch(`${OLLAMA}/api/chat`, { method: 'POST', signal: AbortSignal.any([o.signal, AbortSignal.timeout(180_000)]), body: JSON.stringify({ model, stream: true, think: false, keep_alive: '3m', messages, options: { temperature: 0.7, seed: o.seed, num_ctx: 4096, num_predict: o.limit } }) });
  if (!r.ok || !r.body) throw new Error(`Ollama ${r.status}: ${(await r.text()).slice(0, 200)}`);
  let rest = ''; const text = new TextDecoder();
  for await (const chunk of r.body) {
    rest += text.decode(chunk, { stream: true }); const lines = rest.split('\n'); rest = lines.pop()!;
    for (const l of lines) { if (!l.trim()) continue; const d = JSON.parse(l) as { message?: { content: string }; done?: boolean; done_reason?: string; error?: string }; if (d.error) throw new Error(`Ollama: ${d.error}`); if (d.message?.content) o.hear(d.message.content); if (d.done) return { cut: d.done_reason === 'length' }; }
  }
  throw new Error('모델의 답이 도중에 끊겼다');
});

/** 한 번 묻는다. 연결이 안 되면 예외를 던지고, 답이 쓸 만하지 않으면 problem에 이유를 담는다. */
export const ask = <T>(model: string, task: Task<T>, seed: number, timeout = 60000): Promise<Reply<T>> => inTurn(async () => {
  const begun = performance.now();
  const r = await fetch(`${OLLAMA}/api/chat`, {
    method: 'POST', signal: AbortSignal.timeout(timeout),
    body: JSON.stringify({
      model, stream: false, think: false, format: task.schema, keep_alive: '3m',
      messages: [{ role: 'system', content: task.system }, { role: 'user', content: task.user }],
      options: { temperature: 0.8, seed, num_ctx: 4096, num_predict: task.limit },
    }),
  });
  if (!r.ok) throw new Error(`Ollama ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const d = await r.json() as { message: { content: string }; eval_count: number; eval_duration: number; load_duration: number };
  const base = { seconds: (performance.now() - begun) / 1000, tokens: d.eval_count, speed: d.eval_count / (d.eval_duration / 1e9), load: d.load_duration / 1e9 };
  let raw: unknown;
  try { raw = JSON.parse(d.message.content); } catch { return { ...base, value: null, problem: 'JSON 아님' }; }
  const value = task.read(raw);
  return typeof value === 'string' ? { ...base, value: null, problem: value } : { ...base, value, problem: null };
});
