// 매일 한 번 마을 전체를 복사하고, 복사본이 정말 열리는지 확인한 뒤에만 백업으로 친다.
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { hashOf, type World } from './sim/world.ts';
import type { Store } from './store.ts';

const NAME = /^aonami-(\d{4}-\d{2}-\d{2})\.db$/;
const DAILY = 14, MONTHLY = 12;
export type Backup = { name: string; at: number; size: number };

/** 백업 날짜. 새벽 4시에 바뀐다. */
export const backupDay = (unix: number): string => new Date((unix + 32400 - 4 * 3600) * 1000).toISOString().slice(0, 10);

/** 열리고, 손상이 없고, 가장 최근 저장본의 해시까지 맞아야 한다. 마을의 시각을 돌려준다. */
export function verify(path: string): number {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const check = db.prepare('PRAGMA integrity_check').get()!.integrity_check;
    if (check !== 'ok') throw new Error(`손상된 파일: ${check}`);
    const row = db.prepare("SELECT state, hash FROM snapshots WHERE world = 'main' ORDER BY tick DESC LIMIT 1").get();
    if (!row || hashOf(row.state as string) !== row.hash) throw new Error('마지막 저장본을 읽을 수 없음');
    const w = JSON.parse(row.state as string) as World;
    return w.epoch + w.tick;
  } finally { db.close(); }
}

export function listBackups(dir: string): Backup[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => NAME.test(n)).sort().reverse()
    .map((name) => { const s = statSync(`${dir}/${name}`); return { name, at: Math.floor(s.mtimeMs / 1000), size: s.size }; });
}

/** 최근 14일치와, 그보다 오래된 것은 달마다 마지막 하나씩 1년치를 남긴다 */
export function expired(names: string[]): string[] {
  const sorted = names.filter((n) => NAME.test(n)).sort().reverse(), keep = new Set(sorted.slice(0, DAILY)), months = new Set<string>();
  for (const n of sorted) {
    const month = n.slice(7, 14);
    if (!months.has(month) && months.size < MONTHLY) { months.add(month); keep.add(n); }
  }
  return sorted.filter((n) => !keep.has(n));
}

export function makeBackup(store: Store, dir: string, unix: number): Backup {
  mkdirSync(dir, { recursive: true });
  const name = `aonami-${backupDay(unix)}.db`, path = `${dir}/${name}`, partial = `${path}.partial`;
  rmSync(partial, { force: true });
  try {
    store.backup(partial);
    verify(partial);
    const fd = openSync(partial, 'r+'); try { fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(partial, path);
  } catch (e) { rmSync(partial, { force: true }); throw e; }
  for (const old of expired(readdirSync(dir))) rmSync(`${dir}/${old}`);
  return { name, at: Math.floor(statSync(path).mtimeMs / 1000), size: statSync(path).size };
}
