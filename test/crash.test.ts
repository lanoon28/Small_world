import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { DAY } from '../src/sim/time.ts';
import { kill, matchesUninterrupted, ready, start } from './server-process.ts';

test('저장 사이에 강제 종료해도 이어진다', { timeout: 60000 }, async () => {
  const epoch = Math.floor(Date.now() / 1000) - 10 * DAY;
  const db = join(mkdtempSync(join(tmpdir(), 'aonami-')), 'c.db');
  const env = { AONAMI_DB: db, AONAMI_SEED: 'crash', AONAMI_EPOCH: String(epoch), AONAMI_SAVE_SEC: '3', PORT: '4391' };
  let last = 0;
  for (let i = 0; i < 3; i++) {
    const p = await start(env);
    await ready(p);
    await sleep(1300 + i * 300); // 3초마다 저장하므로 저장되지 않은 진행분이 있는 상태
    await kill(p, 'SIGKILL');
    const tick = matchesUninterrupted(db, epoch);
    assert.ok(tick > last); last = tick;
  }
  const p = await start(env);
  await ready(p);
  await sleep(1200);
  await kill(p, 'SIGTERM');
  assert.ok(Math.abs(epoch + matchesUninterrupted(db, epoch) - Date.now() / 1000) < 3, '정상 종료는 끄는 순간까지 저장한다');
});
