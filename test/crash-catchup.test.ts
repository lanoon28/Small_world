import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { DAY } from '../src/sim/time.ts';
import { Store } from '../src/store.ts';
import { kill, matchesUninterrupted, ready, start } from './server-process.ts';

test('밀린 시간을 따라잡는 도중에 강제 종료해도 이어진다', { timeout: 60000 }, async () => {
  const epoch = Math.floor(Date.now() / 1000) - 150 * DAY;
  const db = join(mkdtempSync(join(tmpdir(), 'aonami-')), 'c.db');
  const env = { AONAMI_DB: db, AONAMI_SEED: 'crash', AONAMI_EPOCH: String(epoch), PORT: '4392' };
  const p = await start(env);
  const watch = new Store(db);
  while ((watch.load('main')?.tick ?? 0) < 10 * DAY) await sleep(10);
  await kill(p, 'SIGKILL');
  watch.close();
  const partial = matchesUninterrupted(db, epoch);
  assert.ok(partial > 0 && partial < 150 * DAY, `중간에 죽지 않음: ${partial / DAY}일`);
  const q = await start(env);
  await ready(q);
  await kill(q, 'SIGTERM');
  assert.ok(matchesUninterrupted(db, epoch) >= 150 * DAY);
});
