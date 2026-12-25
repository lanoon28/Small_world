// 실제 서버 프로세스를 kill -9로 죽이고, 한 번도 죽지 않은 세계와 비교하는 도구
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DAY } from '../src/sim/time.ts';
import { advance, createWorld, worldHash, type WorldEvent } from '../src/sim/world.ts';
import { Store } from '../src/store.ts';

const server = fileURLToPath(new URL('../src/server.ts', import.meta.url));

export async function start(env: Record<string, string>): Promise<ChildProcess> {
  const p = spawn(process.execPath, [server], { env: { ...process.env, AONAMI_MODEL: '', AONAMI_OLLAMA: '', AONAMI_AWAKE: '0', AONAMI_PACE: '1', AONAMI_HOME: dirname(env.AONAMI_DB!), ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  return p;
}
export async function ready(p: ChildProcess): Promise<void> {
  for await (const chunk of p.stdout!) if (String(chunk).includes('http://')) return;
  throw new Error('서버가 시작되지 않음');
}
export async function kill(p: ChildProcess, signal: NodeJS.Signals): Promise<void> {
  const gone = once(p, 'exit'); p.kill(signal); await gone;
}

export function matchesUninterrupted(db: string, epoch: number): number {
  const s = new Store(db), w = s.load('main')!;
  const ref = createWorld('crash', epoch), events: WorldEvent[] = [];
  advance(ref, w.tick, (e) => events.push(e));
  assert.equal(worldHash(w), worldHash(ref));
  assert.deepEqual(s.events('main', 1e7).reverse().map((e) => ({ ...e })), events);
  s.close();
  return w.tick;
}
