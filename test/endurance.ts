// 7일(또는 적어 준 일수)을 1분에 돌려 메모리가 계속 늘어나는지, 결과가 정확한지 본다. 실제 7일 가동을 대신하지는 않는다.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { kill, matchesUninterrupted, ready, start } from './server-process.ts';

const days = Number(process.argv[2] ?? 7);
const epoch = Math.floor(Date.now() / 1000), db = join(mkdtempSync(join(tmpdir(), 'aonami-')), 'e.db'), base = 'http://127.0.0.1:4399';
const p = await start({ AONAMI_DB: db, AONAMI_SEED: 'crash', AONAMI_EPOCH: String(epoch), AONAMI_SPEED: String(Math.round(days * 1543)), AONAMI_TICK_MS: '10', PORT: '4399' });
await ready(p);
const viewer = new AbortController();
void fetch(`${base}/api/stream`, { signal: viewer.signal }).then(async (r) => { for await (const _ of r.body!); }).catch(() => {});
for (let i = 0; i < 7; i++) {
  await sleep(8000);
  const h = await (await fetch(`${base}/api/health`)).json() as { town: { tick: number; events: number; size: number }; machine: unknown };
  const { execFileSync } = await import('node:child_process');
  const rss = Number(execFileSync('/bin/ps', ['-o', 'rss=', '-p', String(p.pid)], { encoding: 'utf8' })) / 1024;
  console.log(`${(h.town.tick / 86400).toFixed(1)}일  사건 ${h.town.events}  서버 ${Math.round(rss)}MB  DB ${(h.town.size / 1048576).toFixed(1)}MB`);
}
viewer.abort();
await kill(p, 'SIGTERM');
console.log(`한 번도 끊기지 않은 마을과 같음: ${(matchesUninterrupted(db, epoch) / 86400).toFixed(1)}일`);
