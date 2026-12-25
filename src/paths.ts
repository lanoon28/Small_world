import { homedir } from 'node:os';
/** 진짜 마을은 한 곳에만 산다. 코드를 어디서 실행하든 같은 기록을 본다. */
export const HOME = process.env.AONAMI_HOME ?? `${homedir()}/Library/Application Support/Aonami`;
export const DB = process.env.AONAMI_DB ?? `${HOME}/data/aonami.db`;
export const BACKUPS = process.env.AONAMI_BACKUPS ?? `${HOME}/backups`;
export const LOG = `${HOME}/logs/town.log`;
export const LABEL = process.env.AONAMI_LABEL ?? 'town.aonami';
export const PORT = Number(process.env.PORT ?? 4311);

/** 라디오에 넣을 자기 음원을 두는 곳 */
export const MUSIC = `${HOME}/music`;
