// 진짜 launchd에 시험용 이름으로 설치해, 죽여도 되살아나는지와 백업으로 되돌아가는지 본다.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { listBackups, makeBackup } from '../src/backup.ts';
import { createWorld } from '../src/sim/world.ts';
import { Store } from '../src/store.ts';

const run = promisify(execFile), root = fileURLToPath(new URL('..', import.meta.url));

test('설치, 강제 종료 뒤 되살아남, 백업으로 되돌리기', { timeout: 120000, skip: process.platform !== 'darwin' }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'aonami-')), label = `town.aonami.test${process.pid}`, from = join(dir, 'old.db'), base = 'http://127.0.0.1:4398';
  const env = { ...process.env, AONAMI_HOME: join(dir, 'home & town'), AONAMI_LABEL: label, AONAMI_FROM: from, AONAMI_MODEL: '', AONAMI_OLLAMA: '', AONAMI_AWAKE: '0', PORT: '4398' };
  const town = (...args: string[]) => run(process.execPath, [`${root}src/service.ts`, ...args], { env });
  const pid = async () => Number(/\bpid = (\d+)/.exec((await run('/bin/launchctl', ['print', `gui/${process.getuid!()}/${label}`])).stdout)?.[1]);
  const health = async () => (await fetch(`${base}/api/health`)).json() as Promise<{ managed: boolean; behind: number; restarts: number; town: { tick: number } }>;
  t.after(() => town('uninstall').catch(() => {}));

  const old = new Store(from), epoch = Math.floor(Date.now() / 1000) - 3600;
  old.create('main', createWorld('service', epoch)); old.close();
  await town('install');
  let h = await health();
  assert.ok(h.managed && h.town.tick >= 3600, '있던 마을을 이어받는다');

  const s = new Store(join(env.AONAMI_HOME, 'data/aonami.db'));
  const b = makeBackup(s, join(env.AONAMI_HOME, 'backups'), Math.floor(Date.now() / 1000)); s.close();

  const first = await pid();
  process.kill(first, 'SIGKILL');
  for (let i = 0; i < 60; i++) { await sleep(500); if (await health().then(() => true, () => false)) break; }
  h = await health();
  assert.notEqual(await pid(), first);
  assert.ok(h.behind < 5 && h.restarts === 1);

  await town('restore', b.name.slice(7, 17));
  h = await health();
  assert.ok(h.behind < 5, '되돌린 뒤에도 현실 시각까지 따라온다');
  assert.ok(readdirSync(join(env.AONAMI_HOME, 'data')).some((n) => n.includes('before-restore')));
  assert.equal(listBackups(join(env.AONAMI_HOME, 'backups')).length, 1);
  await town('uninstall');
  await assert.rejects(health());
});
