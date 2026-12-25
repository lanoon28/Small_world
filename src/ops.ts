// 마을이 사는 집, 곧 이 Mac의 상태. 마을 규칙은 이 값을 읽지 않는다.
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import { cpus, loadavg, totalmem, uptime } from 'node:os';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const GOAL = 7 * 86400;
/** 이보다 짧은 끊김(재시작)은 연속 가동을 깨지 않는다. 마을은 그 사이를 따라잡는다. */
export const TOLERANCE = 120;
export type Gap = { from: number; to: number; kind: 'stop' | 'crash' | 'sleep' | 'stall' };
export type Sample = { at: number; server: number; model: number; used: number; load: number; free: number };

/** 끊김 목록에서 지금 이어지는 구간의 시작과 가장 길었던 구간을 구한다 */
export function streak(born: number, gaps: Gap[], t: number): { since: number; longest: number; resets: Gap[] } {
  const resets = gaps.filter((g) => g.to - g.from > TOLERANCE);
  let since = born, longest = 0;
  for (const g of resets) { longest = Math.max(longest, g.from - since); since = g.to; }
  return { since, longest: Math.max(longest, t - since), resets };
}

export class Ops {
  private db: DatabaseSync;
  private id = 0;
  private last = 0;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY, started INTEGER NOT NULL, beat INTEGER NOT NULL, ended INTEGER) STRICT;
      CREATE TABLE IF NOT EXISTS gaps (start INTEGER NOT NULL, stop INTEGER NOT NULL, kind TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS samples (at INTEGER PRIMARY KEY, server INTEGER NOT NULL, model INTEGER NOT NULL,
        used INTEGER NOT NULL, load REAL NOT NULL, free INTEGER NOT NULL) STRICT;
    `);
  }

  /** 켜질 때 한 번. 지난번에 어떻게 꺼졌는지에 따라 빈 시간을 적는다. */
  begin(t: number): void {
    const before = this.db.prepare('SELECT beat, ended FROM runs ORDER BY id DESC LIMIT 1').get() as { beat: number; ended: number | null } | undefined;
    if (before) this.gap(before.ended ?? before.beat, t, before.ended === null ? 'crash' : 'stop');
    this.id = Number(this.db.prepare('INSERT INTO runs (started, beat) VALUES (?, ?)').run(t, t).lastInsertRowid);
    this.last = t;
  }
  /** 1초마다. 30초 넘게 건너뛰었고 그 사이에 Mac이 깨어났으면 잠든 것이고, 아니면 서버가 멈칫한 것이다. */
  tick(t: number, woke: () => number = wokeAt): void {
    if (t - this.last >= 30) this.gap(this.last, t, woke() >= this.last ? 'sleep' : 'stall');
    this.last = t;
  }
  beat(t: number): void { this.db.prepare('UPDATE runs SET beat = ? WHERE id = ?').run(t, this.id); }
  end(t: number): void { this.db.prepare('UPDATE runs SET beat = ?1, ended = ?1 WHERE id = ?2').run(t, this.id); this.db.close(); }
  private gap(from: number, to: number, kind: Gap['kind']): void { if (to > from) this.db.prepare('INSERT INTO gaps VALUES (?, ?, ?)').run(from, to, kind); }

  record(s: Sample): void {
    this.db.prepare('INSERT OR REPLACE INTO samples VALUES (?, ?, ?, ?, ?, ?)').run(s.at, s.server, s.model, s.used, s.load, s.free);
    this.db.prepare('DELETE FROM samples WHERE at < ?').run(s.at - 60 * 86400);
  }

  report(t: number) {
    const born = Number(this.db.prepare('SELECT min(started) AS t FROM runs').get()!.t ?? t);
    const gaps = this.db.prepare('SELECT start AS "from", stop AS "to", kind FROM gaps ORDER BY start').all() as unknown as Gap[];
    const { since, longest, resets } = streak(born, gaps, t);
    const day = this.db.prepare('SELECT max(server) AS server, max(model) AS model, max(used) AS used, count(*) AS n FROM samples WHERE at >= ?').get(t - 86400)!;
    return {
      now: t, since, longest, goal: GOAL, reached: longest >= GOAL,
      restarts: gaps.filter((g) => g.from >= since && g.to - g.from <= TOLERANCE).length,
      gaps: resets.slice(-5).reverse(), peak: Number(day.n) ? { server: Number(day.server), model: Number(day.model), used: Number(day.used) } : null,
    };
  }
  close(): void { this.db.close(); }
}

/** Mac이 마지막으로 잠에서 깬 시각 */
export function wokeAt(): number {
  try { return Number(/sec = (\d+)/.exec(execFileSync('/usr/sbin/sysctl', ['-n', 'kern.waketime'], { encoding: 'utf8' }))?.[1] ?? 0); } catch { return 0; }
}
/** vm_stat에서 활성 상태 보기의 "사용한 메모리"와 같은 값을 구한다 */
export function usedMemory(vmStat: string): number {
  const page = Number(/page size of (\d+)/.exec(vmStat)?.[1] ?? 16384);
  const n = (key: string) => Number(new RegExp(`${key}:\\s+(\\d+)`).exec(vmStat)?.[1] ?? 0);
  return (n('Anonymous pages') - n('Pages purgeable') + n('Pages wired down') + n('Pages occupied by compressor')) * page;
}
/** 모델을 돌리는 프로세스가 쓰는 메모리 */
export const modelMemory = (ps: string): number => ps.split('\n').filter((l) => /\/(ollama|llama-server)( |$)/.test(l))
  .reduce((n, l) => n + Number(l.trim().split(/\s+/)[0]) * 1024, 0);

export async function measure(t: number, dir: string): Promise<Sample> {
  const [vm, ps, disk] = await Promise.all([run('/usr/bin/vm_stat'), run('/bin/ps', ['-axo', 'rss=,command='], { maxBuffer: 1 << 24 }), statfs(dir)]);
  return {
    at: t, server: process.memoryUsage().rss, model: modelMemory(ps.stdout), used: usedMemory(vm.stdout),
    load: Math.round((loadavg()[0]! / cpus().length) * 100) / 100, free: disk.bavail * disk.bsize,
  };
}
export const machine = () => ({ memory: totalmem(), cores: cpus().length, chip: cpus()[0]?.model ?? '', uptime: Math.floor(uptime()) });
