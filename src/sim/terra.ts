// 마을 바깥의 땅. 세계의 고유 번호와 좌표만으로 정해지므로 언제 다시 가도 같은 곳이 있다. 상태를 갖지 않는다.
import { random } from './rng.ts';

/** 한 지역은 가로세로 24칸. 청사포가 (0,0)이고 북쪽은 y가 작다 */
export const CELL = 24;
export type Ground = 'deep' | 'sea' | 'sand' | 'grass' | 'forest' | 'hill' | 'peak' | 'river';
export type Kind = 'sea' | 'isle' | 'mountain' | 'river' | 'wood' | 'plain';
export type Survey = {
  kind: Kind; tiles: Ground[];
  /** 0~1. 흙이 기름진 정도, 물고기, 숲, 험한 정도 */
  soil: number; fish: number; wood: number; rough: number;
  /** 마실 물이 있는지 */
  water: boolean;
  /** 사람이 살 수 있는지 */
  livable: boolean;
};
export const KIND: Record<Kind, string> = { sea: '먼바다', isle: '섬', mountain: '산골', river: '강가', wood: '깊은 숲', plain: '들판' };

const smooth = (t: number): number => t * t * (3 - 2 * t);
const corner = (seed: string, layer: string, x: number, y: number): number => random({}, seed, `land:${layer}:${x}:${y}`);
/** 이웃한 지역의 산줄기와 해안선이 경계에서 이어지도록 온 세계가 하나의 결을 함께 쓴다 */
function grain(seed: string, layer: string, gx: number, gy: number, size: number, memo: Map<string, number>): number {
  const x = gx / size, y = gy / size, x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0);
  const at = (i: number, j: number): number => { const k = `${layer}:${i}:${j}`; let v = memo.get(k); if (v === undefined) memo.set(k, (v = corner(seed, layer, i, j))); return v; };
  const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx, low = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
  return top * (1 - fy) + low * fy;
}

/** 온 세계에서 이어지는 높이와 물기와 물길. 칸 사이의 점도 물을 수 있다 */
export function relief(seed: string, gx: number, gy: number, memo: Map<string, number>): { height: number; wet: number; stream: number } {
  const g = (layer: string, size: number) => grain(seed, layer, gx, gy, size, memo);
  // 북쪽으로 갈수록 높아지고 남쪽은 바다다
  const height = (g('a', 30) - 0.5) * 1.5 + (g('b', 13) - 0.5) * 0.6 + (g('c', 5) - 0.5) * 0.18 - Math.max(-1.4 * 0.42, Math.min(1.1 * 0.34, ((gy - CELL / 2) / CELL) * 0.4)), wet = g('d', 11) * 0.7 + g('e', 4) * 0.3;
  return { height, wet, stream: Math.abs(g('r', 21) - 0.5) };
}
export const groundOf = (height: number, wet: number, stream: number, width = 0.022): Ground =>
  height < -0.28 ? 'deep' : height < 0 ? 'sea' : height < 0.05 ? 'sand' : height > 0.86 ? 'peak' : stream < width ? 'river' : height > 0.58 ? 'hill' : wet > 0.53 ? 'forest' : 'grass';

const kept = new Map<string, Survey>();
export function survey(seed: string, x: number, y: number): Survey {
  const key = `${seed}|${x}|${y}`, had = kept.get(key);
  if (had) return had;
  const memo = new Map<string, number>(), tiles: Ground[] = [], n: Record<Ground, number> = { deep: 0, sea: 0, sand: 0, grass: 0, forest: 0, hill: 0, peak: 0, river: 0 };
  let damp = 0;
  for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
    const { height, wet, stream } = relief(seed, x * CELL + i, y * CELL + j, memo), t = groundOf(height, wet, stream);
    tiles.push(t); n[t]++; if (height > 0.05 && height < 0.58) damp += wet;
  }
  const all = CELL * CELL, land = all - n.deep - n.sea, share = (k: Ground) => n[k] / all, low = n.grass + n.forest;
  const kind: Kind = land < all * 0.04 ? 'sea' : land < all * 0.55 ? 'isle' : n.hill + n.peak > land * 0.42 ? 'mountain' : n.river > 26 ? 'river' : n.forest > land * 0.5 ? 'wood' : 'plain';
  const wetness = low ? damp / low : 0, cap = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;
  const water = n.river > 4 || (wetness > 0.46 && low > 60);
  const s: Survey = {
    kind, tiles, soil: cap((low / all) * (0.45 + wetness) + share('river') * 2), fish: cap(Math.min(share('sea') + share('deep') * 0.5, 0.5) * 1.5 + share('river') * 4), wood: cap(share('forest') * 2), rough: cap(share('hill') + share('peak') * 2 + share('deep') * 0.8),
    water, livable: land > all * 0.12 && water && low > 40,
  };
  if (kept.size > 400) kept.clear();
  kept.set(key, s);
  return s;
}

const FIRST = ['달빛', '솔바람', '흰모래', '물총새', '안개', '노을', '별', '도토리', '하늘', '은빛', '반딧불', '조약돌', '억새', '동백', '여우비', '갈매기', '구름', '첫눈', '메아리', '산호', '느티', '초록', '고요', '바람개비'];
const LAST: Record<Kind, string[]> = { sea: ['바다', '여'], isle: ['섬', '섬', '바위섬'], mountain: ['골', '고개', '재'], river: ['여울', '나루', '내'], wood: ['숲', '수풀'], plain: ['들', '벌', '언덕'] };
/** 발견한 사람이 고를 이름 몇 가지 */
export function namesFor(seed: string, x: number, y: number, used: Set<string>): string[] {
  const { kind } = survey(seed, x, y), pool = [...FIRST], out: string[] = [], table = {};
  while (out.length < 4 && pool.length) {
    const roll = () => random(table, seed, `call:${x}:${y}`), name = pool.splice(Math.floor(roll() * pool.length), 1)[0]! + LAST[kind][Math.floor(roll() * LAST[kind].length)]!;
    if (!used.has(name)) out.push(name);
  }
  return out;
}
export const bearing = (x: number, y: number): string => {
  const ns = y < 0 ? '북' : y > 0 ? '남' : '', ew = x > 0 ? '동' : x < 0 ? '서' : '';
  return `${ns && ew ? ew + ns : ns || ew}쪽`;
};
