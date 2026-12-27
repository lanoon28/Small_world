// 화면에 펼칠 한 장의 땅. 청사포(64×44칸)를 가운데 두고 바깥 지역을 빈틈없이 잇는다. 기록과 규칙에는 닿지 않는다.
import { LETTER } from './atlas.ts';
import { H, terrain, W, type Terrain } from './sim/map.ts';
import { CELL, groundOf, relief } from './sim/terra.ts';

/** 바깥 지역 한 변의 칸 수. 청사포와 같은 줄에 있는 지역은 청사포의 너비와 높이를 따른다 */
const SIDE = 48;
/** 가 본 곳의 가장자리 너머로 어렴풋이 보이는 칸 수 */
export const RING = 12;
/** 청사포의 둘레가 바깥 지형으로 바뀌어 가는 거리 */
const BLEND = 17;

const from = (n: number, home: number): number => (n <= 0 ? n * SIDE : home + (n - 1) * SIDE);
/** 지역이 온 세계에서 차지하는 자리. (0,0)이 청사포 */
export const plot = (x: number, y: number) => ({ x0: from(x, W), y0: from(y, H), w: x ? SIDE : W, h: y ? SIDE : H });
/** 화면의 칸이 바깥땅의 결에서 어디인지 */
function onGrain(v: number, home: number): number {
  const cell = v < 0 ? Math.floor(v / SIDE) : v < home ? 0 : 1 + Math.floor((v - home) / SIDE);
  return (cell + (v - from(cell, home) + 0.5) / (cell ? SIDE : home)) * CELL - 0.5;
}
const HOME: Partial<Record<Terrain, string>> = { forest: 'f', sand: 'a', sea: 's', ferry: 's', pier: 's', river: 'r', bridge: 'r', rail: 'k' };
const LEVEL: Record<string, number> = { s: -0.2, r: 0.2, a: 0.03, g: 0.27, f: 0.27, k: 0.27 };
const homeAt = (x: number, y: number): string => HOME[terrain[y * W + x]!] ?? 'g';
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const ease = (t: number): number => t * t * (3 - 2 * t);
const speck = (x: number, y: number): number => ((((x * 73856093) ^ (y * 19349663)) >>> 0) % 97) / 97;

/** 청사포 둘레의 높이. 가장 가까운 가장자리를 멀수록 넓게 고른다 */
function brim(x: number, y: number, far: number): number {
  const cx = clamp(x, 0, W - 1), cy = clamp(y, 0, H - 1), r = Math.round(far * 0.45); let sum = 0, n = 0;
  for (let k = -r; k <= r; k++) { const a = y < 0 || y >= H ? clamp(cx + k, 0, W - 1) : cx, b = x < 0 || x >= W ? clamp(cy + k, 0, H - 1) : cy; sum += LEVEL[homeAt(a, b)]!; n++; }
  return sum / n;
}
/** 규칙이 정한 그대로의 땅. 철길을 놓기 전이다 */
function bare(seed: string, x: number, y: number, memo: Map<string, number>): string {
  const far = Math.hypot(x - clamp(x, 0, W - 1), y - clamp(y, 0, H - 1)), near = far >= BLEND ? 0 : 1 - ease(far / BLEND);
  const at = relief(seed, onGrain(x, W), onGrain(y, H), memo), height = near ? at.height * (1 - near) + brim(x, y, far) * near : at.height;
  const t = LETTER[groundOf(height, at.wet, at.stream, 0.022 * (1 - Math.min(1, near * 1.6)))];
  // 마을을 지나는 강은 북쪽에서 내려온다. 거슬러 오르면 점점 가늘어진다
  if (y < 0 && y > -38 && 'gfa'.includes(t)) { const up = -y, course = 44.5 + Math.min(1, up / 7) * (3 * Math.sin(up * 0.17) + 2 * Math.sin(up * 0.07 + 1)); if (Math.abs(x - course) <= (up < 24 ? 1 : 0.55)) return 'r'; }
  // 풀밭과 숲의 경계를 마을 둘레에서는 드문드문하게
  return t === 'g' && near > 0.35 && speck(x, y) < 0.3 && at.wet > 0.4 ? 'f' : t;
}

/** 마을의 철길은 동서로 끝없이 이어진다. 물과 산을 되도록 피하고, 피할 수 없으면 다리를 놓거나 산을 깎는다 */
const RAIL = 5, REACH = SIDE * 6, LOW = -30, SPAN = 69, STRAIGHT = 6;
const HARD: Record<string, number> = { d: 3.2, s: 2.6, r: 1.6, h: 2.4, p: 7 };
const lines = new Map<string, Map<number, number>>();
/** 칸마다 철길이 지나는 y */
export function railway(seed: string): Map<number, number> {
  const had = lines.get(seed); if (had) return had;
  const out = new Map<number, number>(), memo = new Map<string, number>();
  for (let x = 0; x < W; x++) out.set(x, RAIL);
  for (const way of [-1, 1]) {
    const start = way < 0 ? -1 : W, back: Int8Array[] = []; let best = new Float64Array(SPAN).fill(Infinity); best[RAIL - LOW] = 0;
    for (let i = 0; i < REACH; i++) {
      const next = new Float64Array(SPAN).fill(Infinity), turn = new Int8Array(SPAN);
      for (let k = 0; k < SPAN; k++) {
        if (i < STRAIGHT && k !== RAIL - LOW) continue;
        for (const d of [0, -1, 1]) { const v = (best[k + d] ?? Infinity) + (d ? 0.7 : 0); if (v < next[k]!) { next[k] = v; turn[k] = d; } }
        if (next[k]! < Infinity) next[k]! += (HARD[bare(seed, start + i * way, k + LOW, memo)] ?? 1) + Math.abs(k + LOW - RAIL) * 0.012;
      }
      back.push(turn); best = next;
    }
    let k = best.indexOf(Math.min(...best)); const ys = new Array<number>(REACH);
    for (let i = REACH - 1; i >= 0; i--) { ys[i] = k + LOW; k += back[i]![k]!; }
    // 꺾인 곳을 둥글린다
    for (let i = 0; i < REACH; i++) { let sum = 0, n = 0; for (let j = -5; j <= 5; j++) { sum += ys[i + j] ?? (i + j < 0 ? RAIL : ys[REACH - 1]!); n++; } out.set(start + i * way, Math.round((sum / n) * 100) / 100); }
  }
  if (lines.size > 20) lines.clear(); lines.set(seed, out); return out;
}
/** 온 세계의 한 칸. d 깊은 바다, s 바다, a 모래, g 풀, f 숲, h 산, p 봉우리, r 강, k 철길 */
function tileAt(seed: string, x: number, y: number, memo: Map<string, number>, rail: Map<number, number>): string {
  if (x >= 0 && y >= 0 && x < W && y < H) return homeAt(x, y);
  const t = bare(seed, x, y, memo), off = Math.abs(y - (rail.get(x) ?? Infinity));
  if ('dsr'.includes(t) || off > 1.6) return t;
  return off <= 0.8 ? 'k' : 'hpf'.includes(t) ? 'g' : t;
}

export type Sheet = { x0: number; y0: number; w: number; h: number; ring: number; tiles: string; rail: [number, number][] };
const kept = new Map<string, Sheet>();
/** 지역 하나와 그 둘레. 같은 세계면 언제나 같다 */
export function sheet(seed: string, x: number, y: number): Sheet {
  const key = `${seed}|${x}|${y}`, had = kept.get(key); if (had) return had;
  const p = plot(x, y), memo = new Map<string, number>(), rail = railway(seed); let tiles = '';
  for (let j = -RING; j < p.h + RING; j++) for (let i = -RING; i < p.w + RING; i++) tiles += tileAt(seed, p.x0 + i, p.y0 + j, memo, rail);
  const s = { ...p, ring: RING, tiles, rail: [...rail].filter(([a, b]) => a >= p.x0 - RING && a < p.x0 + p.w + RING && b >= p.y0 - RING && b < p.y0 + p.h + RING).sort((a, b) => a[0] - b[0]) }; if (kept.size > 200) kept.clear(); kept.set(key, s); return s;
}
