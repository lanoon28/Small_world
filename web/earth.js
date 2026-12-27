// 온 세계를 한 장으로 잇는 바탕. 지역마다 받은 땅을 한 좌표에 펼치고, 바다의 깊이와 산의 높이를 경계 없이 셈한다.
const AROUND = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const WET = 'dsr';
const dot = (x, y) => { const h = Math.imul(Math.imul(x + 911, 374761393) ^ Math.imul(y + 577, 668265263), 1274126177); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
/** 매끄러운 기복 0~1 */
const ridge = (x, y) => { const a = Math.floor(x), b = Math.floor(y), e = (t) => t * t * (3 - 2 * t), u = e(x - a), v = e(y - b); return (dot(a, b) * (1 - u) + dot(a + 1, b) * u) * (1 - v) + (dot(a, b + 1) * (1 - u) + dot(a + 1, b + 1) * u) * v; };
/** sheets: [{ id, x0, y0, w, h, ring, tiles }]. 청사포가 (0,0)에서 시작한다 */
export function join(sheets) {
  const X = Math.min(...sheets.map((s) => s.x0 - s.ring)), Y = Math.min(...sheets.map((s) => s.y0 - s.ring)), W = Math.max(...sheets.map((s) => s.x0 + s.w + s.ring)) - X, H = Math.max(...sheets.map((s) => s.y0 + s.h + s.ring)) - Y;
  const land = new Array(W * H).fill(''), out = new Uint8Array(W * H).fill(255), ring = Math.max(...sheets.map((s) => s.ring)), skirt = [];
  for (const s of sheets) { const w = s.w + s.ring * 2; for (let j = 0; j < s.h + s.ring * 2; j++) for (let i = 0; i < w; i++) {
    const k = (s.y0 - s.ring - Y + j) * W + s.x0 - s.ring - X + i, o = Math.ceil(Math.hypot(Math.max(0, s.ring - i, i - s.ring - s.w + 1), Math.max(0, s.ring - j, j - s.ring - s.h + 1)));
    land[k] = s.tiles[j * w + i]; if (o < out[k]) out[k] = o;
  } }
  for (let k = 0; k < W * H; k++) if (out[k] > 0 && out[k] <= ring) skirt.push([k % W + X, Math.floor(k / W) + Y, out[k]]);
  const reach = (from, over, most) => { const far = new Uint8Array(W * H), q = []; for (let k = 0; k < W * H; k++) if (land[k] && from(land[k])) q.push(k); const seen = new Uint8Array(W * H); for (const k of q) seen[k] = 1;
    for (let i = 0; i < q.length; i++) { const k = q[i], x = k % W, y = (k - x) / W; if (far[k] >= most) continue; for (const [dx, dy] of AROUND) { const a = x + dx, b = y + dy, n = b * W + a; if (a < 0 || b < 0 || a >= W || b >= H || seen[n] || !land[n] || !over(land[n])) continue; seen[n] = 1; far[n] = far[k] + 1; q.push(n); } }
    return { far, seen }; };
  const sea = reach((c) => !WET.includes(c), (c) => WET.includes(c), 30), rise = reach((c) => !'hp'.includes(c), (c) => 'hp'.includes(c), 40);
  const at = (x, y) => (x < X || y < Y || x >= X + W || y >= Y + H ? -1 : (y - Y) * W + x - X);
  return {
    X, Y, W, H, ring, skirt,
    on: (x, y) => land[at(x, y)] ?? '',
    /** 가 본 땅에서 몇 칸 떨어졌는지. 0이면 가 본 땅 */
    out: (x, y) => out[at(x, y)] ?? 255,
    /** 바다가 뭍에서 떨어진 정도 0~1 */
    depth(x, y) { const k = at(x, y); return k < 0 || !sea.seen[k] ? 1 : Math.min(1, sea.far[k] / 15); },
    /** 산의 높이. 기슭은 한 칸에 9씩 오르고 안쪽은 능선과 골짜기가 진다. 비탈이 16보다 가파르지 않아 뒤에 있는 평지를 가리지 않는다 */
    height(x, y) {
      const k = at(x, y); if (k < 0 || !'hp'.includes(land[k] || '-')) return 0;
      const d = rise.seen[k] ? rise.far[k] : 40, inner = Math.min(1, Math.max(0, d - 2) / 10); return Math.round((Math.min(d, 4) * 9 + inner * 62 * ridge(x / 9, y / 9) + Math.max(0, Math.min(d, 24) - 4) * 1.6) * Math.max(0, 1 - out[k] / (ring + 1)));
    },
  };
}
/** 화면의 한 점이 어느 곳 위인지 */
export const whose = (sheets, x, y) => sheets.find((s) => x >= s.x0 - .5 && y >= s.y0 - .5 && x < s.x0 + s.w - .5 && y < s.y0 + s.h - .5) ?? null;
