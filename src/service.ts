// 마을을 Mac의 백그라운드 서비스(launchd)로 설치하고 돌본다.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { listBackups, verify } from './backup.ts';
import { BACKUPS, DB, HOME, LABEL, LOG, PORT } from './paths.ts';
import { Store } from './store.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const APP = `${HOME}/app`;
// 시험용으로 다른 곳에 설치할 때는 로그인 항목에 남기지 않는다
const PLIST = `${process.env.AONAMI_HOME ? HOME : `${homedir()}/Library/LaunchAgents`}/${LABEL}.plist`;
const domain = `gui/${process.getuid!()}`;
const date = (unix: number) => new Date(unix * 1000).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
const fail = (message: string): never => { throw new Error(message); };

const launchctl = (...args: string[]) => execFileSync('/bin/launchctl', args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
const loaded = () => { try { launchctl('print', `${domain}/${LABEL}`); return true; } catch { return false; } };
type Health = { behind: number; since: number; managed: boolean };
const health = () => fetch(`http://127.0.0.1:${PORT}/api/health`, { signal: AbortSignal.timeout(2000) }).then((r) => (r.ok ? r.json() as Promise<Health> : null), () => null);
const answering = () => fetch(`http://127.0.0.1:${PORT}/`, { signal: AbortSignal.timeout(2000) }).then(() => true, () => false);

async function stop(): Promise<void> {
  if (loaded()) launchctl('bootout', `${domain}/${LABEL}`);
  for (let i = 0; i < 80 && (loaded() || await answering()); i++) await sleep(500);
  if (loaded()) fail('서비스가 아직 끝나지 않았습니다. 잠시 뒤 다시 해 주세요.');
  if (await answering()) fail(`포트 ${PORT}에서 다른 마을 서버가 돌고 있습니다. 먼저 끄고 다시 해 주세요.`);
}

async function begin(): Promise<void> {
  launchctl('bootstrap', domain, PLIST);
  for (let i = 0; i < 120; i++) {
    const h = await health();
    if (h && h.behind < 5) { console.log(`마을이 켜졌습니다. http://localhost:${PORT}`); return; }
    await sleep(500);
  }
  fail(`1분 안에 켜지지 않았습니다. 로그를 확인하세요: ${LOG}`);
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function plist(): string {
  const link = `${homedir()}/.local/node/bin/node`, node = existsSync(link) ? link : process.execPath;
  const env: Record<string, string> = { AONAMI_MANAGED: '1' };
  for (const [k, v] of Object.entries(process.env)) if ((/^AONAMI_/.test(k) || k === 'PORT' || k === 'OLLAMA_URL') && v !== undefined) env[k] = v;
  const vars = Object.entries(env).map(([k, v]) => `<key>${xml(k)}</key><string>${xml(v)}</string>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${xml(LABEL)}</string>
  <key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(APP)}/src/server.ts</string></array>
  <key>WorkingDirectory</key><string>${xml(APP)}</string>
  <key>EnvironmentVariables</key><dict>${vars}</dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ExitTimeOut</key><integer>30</integer>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>${xml(LOG)}</string>
  <key>StandardErrorPath</key><string>${xml(LOG)}</string>
</dict></plist>
`;
}

/** 새 코드를 옆에 다 복사한 뒤 한 번에 바꿔 넣는다 */
function copyCode(): void {
  if (root === `${APP}/`) return;
  const next = `${APP}.next`, old = `${APP}.old`;
  for (const d of [next, old]) rmSync(d, { recursive: true, force: true });
  for (const p of ['src', 'web', 'package.json', 'README.md', 'node_modules/pixi.js/dist/pixi.min.mjs']) {
    mkdirSync(dirname(`${next}/${p}`), { recursive: true });
    cpSync(`${root}${p}`, `${next}/${p}`, { recursive: true });
  }
  if (existsSync(APP)) renameSync(APP, old);
  renameSync(next, APP);
  rmSync(old, { recursive: true, force: true });
}

/** 저장 중인 내용(WAL)까지 합쳐서 옮긴다. 원래 파일은 그대로 둔다. */
function copyTown(from: string): void {
  const partial = `${DB}.partial`;
  mkdirSync(dirname(DB), { recursive: true });
  rmSync(partial, { force: true });
  const s = new Store(from);
  try { s.backup(partial); } finally { s.close(); }
  const at = verify(partial);
  renameSync(partial, DB);
  console.log(`마을을 옮겼습니다. ${date(at)}까지의 기록입니다.`);
}

const commands: Record<string, (arg?: string) => Promise<void>> = {
  async install() {
    await stop();
    mkdirSync(dirname(LOG), { recursive: true });
    copyCode();
    const here = process.env.AONAMI_FROM ?? `${root}data/aonami.db`;
    if (!existsSync(DB) && existsSync(here)) copyTown(here);
    mkdirSync(dirname(PLIST), { recursive: true });
    writeFileSync(PLIST, plist());
    await begin();
  },
  async uninstall() {
    await stop();
    rmSync(PLIST, { force: true });
    console.log(`자동 시작을 껐습니다. 마을의 기록은 ${HOME}에 남아 있습니다.`);
  },
  async stop() { await stop(); console.log('마을을 껐습니다. 다음 로그인이나 start 때 다시 켜집니다.'); },
  async start() { if (!existsSync(PLIST)) fail('먼저 install을 실행하세요.'); if (loaded()) { console.log('이미 켜져 있습니다.'); return; } await begin(); },
  async status() {
    const h = await health();
    console.log(`자동 시작: ${loaded() ? '켜짐' : '꺼짐'}\n마을: ${h ? `${date(h.since)}부터 이어서 가동 중` : '응답 없음'}`);
    const list = listBackups(BACKUPS);
    console.log(`백업 ${list.length}개${list.length ? `\n${list.map((b) => `  ${b.name}  ${date(b.at)}`).join('\n')}` : ''}`);
  },
  async restore(name) {
    const list = listBackups(BACKUPS);
    const b = list.find((x) => x.name === name || x.name === `aonami-${name}.db`) ?? fail(`되돌릴 백업의 날짜를 적으세요.\n${list.map((x) => `  ${x.name.slice(7, 17)}`).join('\n') || '  (백업이 없습니다)'}`);
    const path = `${BACKUPS}/${b.name}`, at = verify(path), was = loaded();
    await stop();
    if (existsSync(DB)) {
      const aside = `${DB}.before-restore-${Math.floor(Date.now() / 1000)}`;
      for (const ext of ['', '-wal', '-shm']) if (existsSync(DB + ext)) renameSync(DB + ext, aside + ext);
      console.log(`지금까지의 마을은 여기에 남겨 두었습니다: ${aside}`);
    }
    cpSync(path, `${DB}.partial`); renameSync(`${DB}.partial`, DB);
    console.log(`${date(at)}의 마을로 되돌렸습니다.`);
    if (was) await begin();
  },
};

const [name, arg] = process.argv.slice(2);
try {
  await (commands[name ?? ''] ?? (async () => fail(`사용법:
  npm run town install          설치하거나 새 코드로 바꾸고 켜기
  npm run town status           상태와 백업 목록
  npm run town stop / start     끄기 / 켜기
  npm run town restore <날짜>    백업으로 되돌리기 (예: 2026-12-25)
  npm run town uninstall        자동 시작 끄기 (기록은 남김)`)))(arg);
} catch (e) { console.error((e as Error).message); process.exitCode = 1; }
