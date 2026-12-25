import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { HOUR, secondOfDay } from '../src/sim/time.ts';
import { kill, matchesUninterrupted, ready, start } from './server-process.ts';

type Frame = { t: number; people: { goal: string | null; x: number; y: number }[]; events: unknown[] };

async function frames(url: string, ms: number): Promise<Frame[]> {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
  let text = '';
  try { for await (const c of res.body!) text += Buffer.from(c).toString(); } catch { /* 시간이 다 되면 끊는다 */ }
  return text.split('\n\n').filter((l) => l.startsWith('data: ')).flatMap((l) => {
    try { return [JSON.parse(l.slice(6)) as Frame]; } catch { return []; }
  });
}

test('실시간은 1초에 1초씩, 미리보기는 빠르게 흐르고 원래 마을에 영향을 주지 않는다', { timeout: 60000 }, async () => {
  const epoch = Math.floor(Date.now() / 1000) - 86400;
  const db = join(mkdtempSync(join(tmpdir(), 'aonami-')), 's.db');
  const p = await start({ AONAMI_DB: db, AONAMI_SEED: 'crash', AONAMI_EPOCH: String(epoch), PORT: '4393' });
  await ready(p);
  const base = 'http://127.0.0.1:4393';
  const [live, preview] = await Promise.all([
    frames(`${base}/api/stream?mode=live`, 3500), frames(`${base}/api/stream?mode=preview`, 3500),
  ]);
  assert.ok(live.length >= 3 && live.at(-1)!.t - live[0]!.t <= 4);
  assert.ok(Math.abs(live.at(-1)!.t - Date.now() / 1000) < 3);
  assert.ok(preview.length > 20);
  const s = secondOfDay(preview[0]!.t);
  assert.ok(s >= 6.5 * HOUR && s <= 21 * HOUR, '미리보기는 사람들이 깨어 있는 시간에서 시작한다');
  for (let i = 1; i < preview.length; i++) {
    const a = preview[i - 1]!, b = preview[i]!;
    assert.ok(b.t > a.t);
    for (const [k, q] of b.people.entries()) assert.ok(Math.hypot(q.x - a.people[k]!.x, q.y - a.people[k]!.y) <= 2, '걷는 모습이 끊기지 않는다');
  }
  await kill(p, 'SIGTERM');
  matchesUninterrupted(db, epoch);
});
