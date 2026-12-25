export const W = 64;
/** 동물이 사는 옛 마을의 너비. 강 건너와 섬에는 아직 들짐승이 없다. */
export const WILD_W = 44;
export const H = 44;

export type Terrain = 'grass' | 'road' | 'path' | 'plaza' | 'sand' | 'sea' | 'forest' | 'field' | 'rail' | 'pier' | 'flower' | 'river' | 'bridge' | 'garden' | 'ferry';

export type Building = {
  id: string; name: string; kind: 'home' | 'shop' | 'public' | 'station' | 'lighthouse';
  x: number; y: number; w: number; h: number; floors: number;
  /** 문 앞의 걸을 수 있는 칸 */
  door: [number, number];
  /** 마을이 지어야 생기는 건물이면 그 일의 이름 */
  project?: string;
};

export type Place = { id: string; name: string; x: number; y: number; building?: string; outdoor: boolean };

export const buildings: Building[] = [
  { id: 'station', name: '윤슬나루역', kind: 'station', x: 17, y: 6, w: 7, h: 2, floors: 1, door: [20, 8] },
  { id: 'home-aoi', name: '수아의 집', kind: 'home', x: 14, y: 12, w: 2, h: 2, floors: 2, door: [14, 14] },
  { id: 'home-yui', name: '은서의 집', kind: 'home', x: 24, y: 12, w: 2, h: 2, floors: 2, door: [24, 14] },
  { id: 'home-haru', name: '민재의 집', kind: 'home', x: 29, y: 12, w: 2, h: 2, floors: 1, door: [29, 14] },
  { id: 'home-shun', name: '재훈의 집', kind: 'home', x: 33, y: 12, w: 2, h: 2, floors: 2, door: [33, 14] },
  { id: 'home-riku', name: '창수의 집', kind: 'home', x: 37, y: 12, w: 2, h: 2, floors: 1, door: [37, 14] },
  { id: 'home-kai', name: '기태의 집', kind: 'home', x: 41, y: 12, w: 2, h: 2, floors: 1, door: [41, 14] },
  { id: 'empty-1', name: '맥의 집', kind: 'home', x: 9, y: 17, w: 2, h: 2, floors: 1, door: [11, 17] },
  { id: 'home-mio', name: '다혜의 집', kind: 'home', x: 14, y: 22, w: 2, h: 2, floors: 1, door: [14, 24] },
  { id: 'home-hina', name: '소미의 집', kind: 'home', x: 17, y: 22, w: 2, h: 2, floors: 2, door: [17, 24] },
  { id: 'apartment', name: '해변 연립', kind: 'home', x: 20, y: 28, w: 3, h: 3, floors: 2, door: [23, 29] },
  { id: 'library', name: '도서관', kind: 'public', x: 14, y: 16, w: 4, h: 3, floors: 2, door: [18, 17] },
  { id: 'cafe', name: '카페', kind: 'shop', x: 22, y: 22, w: 3, h: 2, floors: 1, door: [23, 24] },
  { id: 'bakery', name: '빵집', kind: 'shop', x: 26, y: 22, w: 3, h: 2, floors: 1, door: [27, 24] },
  { id: 'records', name: '음반점', kind: 'shop', x: 32, y: 22, w: 3, h: 2, floors: 2, door: [33, 24] },
  { id: 'post', name: '우체국', kind: 'public', x: 36, y: 22, w: 3, h: 2, floors: 1, door: [37, 24] },
  { id: 'workshop', name: '공방', kind: 'shop', x: 32, y: 27, w: 3, h: 3, floors: 1, door: [33, 30] },
  { id: 'lighthouse', name: '등대', kind: 'lighthouse', x: 40, y: 19, w: 1, h: 1, floors: 4, door: [40, 20] },
  { id: 'farmhouse', name: '농가', kind: 'home', x: 7, y: 22, w: 3, h: 2, floors: 1, door: [8, 24] },
  { id: 'home-ren', name: '태석의 집', kind: 'home', x: 27, y: 27, w: 2, h: 2, floors: 1, door: [29, 27] },
  { id: 'harbor', name: '수협', kind: 'public', x: 26, y: 31, w: 3, h: 3, floors: 1, door: [29, 32] },
  // 강 건너. 마을이 지어야 생긴다
  { id: 'home-taku', name: '진호의 집', kind: 'home', x: 47, y: 12, w: 2, h: 2, floors: 1, door: [47, 14], project: 'home-taku' },
  { id: 'home-riko', name: '선미의 집', kind: 'home', x: 51, y: 12, w: 2, h: 2, floors: 2, door: [51, 14], project: 'home-riko' },
  { id: 'home-sota', name: '도하의 집', kind: 'home', x: 55, y: 12, w: 2, h: 2, floors: 1, door: [55, 14], project: 'home-sota' },
  { id: 'home-mei', name: '초희의 집', kind: 'home', x: 58, y: 12, w: 2, h: 2, floors: 2, door: [58, 14], project: 'home-mei' },
  { id: 'bath', name: '목욕탕', kind: 'public', x: 48, y: 16, w: 3, h: 2, floors: 1, door: [51, 17], project: 'bath' },
  { id: 'gallery', name: '전시관', kind: 'public', x: 54, y: 16, w: 3, h: 2, floors: 1, door: [55, 18], project: 'gallery' },
];

export const places: Record<string, Place> = Object.fromEntries(
  [
    ...buildings.map((b): Place => ({ id: b.id, name: b.name, x: b.door[0], y: b.door[1], building: b.id, outdoor: false })),
    { id: 'plaza', name: '광장', x: 23, y: 19, outdoor: true },
    { id: 'beach', name: '해변', x: 24, y: 39, outdoor: true },
    { id: 'pier', name: '선착장', x: 30, y: 41, outdoor: true },
    { id: 'station-front', name: '역 앞', x: 21, y: 9, outdoor: true },
    { id: 'farm', name: '밭', x: 9, y: 28, outdoor: true },
    { id: 'flowers', name: '꽃밭', x: 16, y: 29, outdoor: true },
    { id: 'graves', name: '기억의 언덕', x: 4, y: 23, outdoor: true },
    { id: 'forest', name: '숲길', x: 6, y: 15, outdoor: true },
    { id: 'bridge', name: '다리 어귀', x: 43, y: 14, outdoor: true },
    { id: 'riverside', name: '강둑', x: 46, y: 17, outdoor: true },
    { id: 'garden', name: '마을 텃밭', x: 50, y: 10, outdoor: true },
    { id: 'island', name: '작은 섬', x: 52, y: 38, outdoor: true },
    // 짓는 동안 목수가 서 있는 자리
    ...buildings.filter((b) => b.project).map((b): Place => ({ id: `lot-${b.id}`, name: '공사장', x: b.door[0], y: b.door[1], outdoor: true })),
  ].map((p) => [p.id, p]),
);

function terrainAt(x: number, y: number): Terrain {
  const within = (x0: number, x1: number, y0: number, y1: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  if (buildings.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)) return 'grass';
  if (y === 5) return 'rail';
  if (x >= WILD_W) return eastAt(x, y);
  if (y === 41 && x > 30) return 'ferry';
  if (x === 30 && within(30, 30, 35, 42)) return 'pier';
  if ((x === 20 && within(20, 20, 8, 24)) || (x === 30 && within(30, 30, 24, 34))) return 'road';
  if ((y === 24 && within(3, 39, 24, 24)) || (y === 14 && within(12, 43, 14, 14))) return 'road';
  if (x === 12 && within(12, 12, 14, 24)) return 'road';
  if (x === 24 && within(24, 24, 25, 38)) return 'path';
  if (y === 17 && within(18, 19, 17, 17)) return 'path';
  if (x === 29 && (y === 27 || y === 32)) return 'path';
  if ((y === 30 && within(31, 33, 30, 30)) || (x === 23 && y === 29) || (x === 11 && y === 17)) return 'path';
  if ((x === 39 && within(39, 39, 20, 23)) || (x === 40 && y === 20)) return 'path';
  if (y === 15 && within(6, 11, 15, 15)) return 'path';
  if (within(21, 26, 17, 20)) return 'plaza';
  const shore = 66 + Math.round(2 * Math.sin((x - y) * 0.22));
  if (x + y >= shore) return 'sea';
  if (x + y >= shore - 4) return 'sand';
  if (within(4, 12, 26, 33)) return 'field';
  if (within(14, 18, 27, 32)) return 'flower';
  const grain = ((x * 73856093) ^ (y * 19349663)) >>> 0;
  if (within(0, 10, 7, 21) && grain % 10 < 7) return 'forest';
  if (within(30, 43, 7, 11) && grain % 10 < 6) return 'forest';
  if (y < 4 && grain % 10 < 5) return 'forest';
  if (within(37, 43, 16, 22) && grain % 10 < 5) return 'forest';
  return 'grass';
}

/** 강 건너 땅과 작은 섬 */
function eastAt(x: number, y: number): Terrain {
  const within = (x0: number, x1: number, y0: number, y1: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const isle = (x - 52) * (x - 52) + (y - 38) * (y - 38);
  if (isle <= 14) return isle <= 6 ? (x === 52 ? 'path' : 'grass') : 'sand';
  if (y === 41 && x < 52) return 'ferry';
  const shore = 66 + Math.min(14, Math.round((x - 44) * 2)) + Math.round(2 * Math.sin((x - y) * 0.22));
  if (x <= 45 && x + y < shore) return y === 14 ? 'bridge' : 'river';
  if (x + y >= shore) return 'sea';
  if ((y === 14 && x <= 60) || (x === 52 && within(52, 52, 15, 18))) return 'road';
  if ((y === 17 && x === 51) || (y === 18 && within(53, 55, 18, 18)) || (x === 46 && within(46, 46, 15, 17)) || (x === 50 && y === 11) || (x === 50 && within(50, 50, 12, 13))) return 'path';
  if (x + y >= shore - 4) return 'sand';
  if (within(47, 53, 8, 10)) return 'garden';
  const grain = ((x * 73856093) ^ (y * 19349663)) >>> 0;
  return (y < 4 || within(56, 63, 6, 10)) && grain % 10 < 5 ? 'forest' : 'grass';
}

export const terrain: Terrain[] = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) terrain.push(terrainAt(x, y));

/** 한 칸에 들어가는 데 걸리는 초. 0은 지나갈 수 없음 */
const COST: Record<Terrain, number> = {
  road: 3, path: 3, plaza: 3, pier: 3, sand: 4, grass: 5, field: 6, forest: 6, flower: 5, rail: 0, sea: 0,
  river: 0, bridge: 3, garden: 6, ferry: 2,
};
export const cost: number[] = terrain.map((t) => COST[t]);
for (const b of buildings)
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) cost[y * W + x] = 0;

/** 동물이 사는 서쪽 땅만 잘라 낸 지도 */
const west = <T>(list: T[]): T[] => list.filter((_, k) => k % W < WILD_W);
export const wildTerrain: Terrain[] = west(terrain);
export const wildCost: number[] = west(cost);

const NEIGHBORS = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
type Route = { next: Int32Array; seconds: number[] };
const fields = new Map<number, Route>();

/** 목적지까지 가려면 각 칸에서 다음에 밟을 칸과 남은 시간(초). 지도가 고정이라 목적지마다 한 번만 계산한다. */
export function routesTo(placeId: string): Route {
  const goal = places[placeId];
  if (!goal) throw new Error(`없는 장소: ${placeId}`);
  return routeToCell(goal.y * W + goal.x);
}
const KEPT = 120;
export function routeToCell(goalCell: number): Route {
  const cached = fields.get(goalCell);
  if (cached) return cached;
  const dist = new Array<number>(W * H).fill(Infinity);
  const next = new Int32Array(W * H).fill(-1);
  dist[goalCell] = 0;
  next[goalCell] = goalCell;
  const open = new Set([goalCell]);
  while (open.size) {
    let cur = -1;
    for (const c of open) if (cur < 0 || dist[c]! < dist[cur]! || (dist[c] === dist[cur] && c < cur)) cur = c;
    open.delete(cur);
    const cx = cur % W, cy = (cur - cx) / W;
    for (const [dx, dy] of NEIGHBORS) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const n = y * W + x;
      if (!cost[n]) continue;
      const d = dist[cur]! + cost[cur]!;
      if (d < dist[n]!) { dist[n] = d; next[n] = cur; open.add(n); }
    }
  }
  const route = { next, seconds: dist };
  if (fields.size >= KEPT) fields.delete(fields.keys().next().value!); // 다시 계산해도 값은 같다
  fields.set(goalCell, route);
  return route;
}

export const travel = (x: number, y: number, placeId: string): number => routesTo(placeId).seconds[y * W + x]!;
