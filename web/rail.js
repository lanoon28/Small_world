// 온 세계를 지나는 철길과 열차, 주민이 이은 길을 오가는 짐. 보기만 하는 것이라 규칙에는 닿지 않는다.
const STOP = 20.5, HALT = 200, PACE = 1.6, SLOW = 9; // 역의 자리, 서 있는 초, 한 칸에 걸리는 초, 속도를 늦추는 칸 수
/** 철길의 y와 다리의 높이. 물 위에서는 다리로 올라선다 */
export function track(points, earth) {
  const y = new Map(points), x0 = Math.min(...y.keys()), x1 = Math.max(...y.keys());
  const at = (x) => { const a = Math.floor(x), p = y.get(a) ?? y.get(a + 1) ?? 5, q = y.get(a + 1) ?? p; return p + (q - p) * (x - a); };
  const wet = (x) => 'dsr'.includes(earth.on(x, Math.round(at(x))) || '-') && !(x >= 0 && x < 64), lift = new Map(); for (let x = x0; x <= x1; x++) { let n = 0; for (let k = -3; k <= 3; k++) n += wet(x + k) ? 1 : 0; lift.set(x, x >= -1 && x <= 64 ? 0 : (n / 7) * 9); }
  const up = (x) => { const a = Math.floor(x), p = lift.get(a) ?? 0, q = lift.get(a + 1) ?? p; return p + (q - p) * (x - a); };
  return { x0, x1, has: (x) => y.has(x), at, up, wet };
}
/** 한 칸만큼의 철길. (ox, oy)는 그림이 시작하는 자리 */
export function lay(g, kit, line, x, ox, oy, fade, fog) {
  const { at, quad, shade, mix } = kit, tint = (c) => (fade ? mix(c, fog, fade) : c), P = (u, d, z = 0) => at(u - ox, line.at(u) + d - oy, line.up(u) + z), a = x - .5, b = x + .5, deep = line.wet(x), z = line.up(x);
  if (z > .5) { // 다리의 옆면과 기둥
    if (deep && x % 3 === 0) { const [sx, sy] = P(x, .3); quad(g, tint(0x6f6a60), [sx - 4, sy], [sx + 4, sy], [sx + 4, sy + z + 7], [sx - 4, sy + z + 7]); }
    quad(g, tint(deep ? 0x7c7568 : 0x86755a), P(a, .5), P(b, .5), at(b - ox, line.at(b) + .5 - oy, deep ? line.up(b) - 5 : 0), at(a - ox, line.at(a) + .5 - oy, deep ? line.up(a) - 5 : 0));
  }
  quad(g, tint(0x8b8378), P(a, -.5), P(b, -.5), P(b, .5), P(a, .5));
  for (const o of [-.33, 0, .33]) quad(g, tint(0x5d4d40), P(x + o - .06, -.35), P(x + o + .06, -.35), P(x + o + .06, .35), P(x + o - .06, .35));
  for (const o of [-.2, .2]) quad(g, tint(shade(0xc9c9c4, 1)), P(a, o - .04), P(b, o - .04), P(b, o + .04), P(a, o + .04));
}
/** 아침 6시부터 밤 10시까지 한 시간에 한 번, 갈마들며 동서로 지난다. 정각에 청사포역에 선다. 머리 쪽 자리와 방향을 준다 */
export function timetable(t, storm = false) {
  if (storm) return null;
  const s = (t + 32400) % 86400, near = Math.round(s / 3600), off = s - near * 3600; if (near < 6 || near > 22) return null;
  const way = near % 2 ? 1 : -1, k = Math.abs(off), run = k <= HALT / 2 ? 0 : (k - HALT / 2) / PACE, d = run - SLOW * (1 - Math.exp(-run / SLOW));
  return { x: STOP + way * Math.sign(off) * d, way };
}
export const CARS = 3, LONG = 3.1;
/** 열차 한 칸. 방향에 맞추어 상자로 그린다 */
export function car(g, glow, kit, line, x, lead, dark, fade, fog) {
  const { at, quad, shade, mix } = kit, r = LONG / 2 - .12, tint = (c) => (fade ? mix(c, fog, fade) : c), z0 = line.up(x) + 4, y = line.at(x), slope = (line.at(x + r) - line.at(x - r)) / (2 * r), n = Math.hypot(1, slope), u = [1 / n, slope / n], v = [-u[1], u[0]];
  const p = (a, b, z) => at(a * u[0] + b * v[0], a * u[1] + b * v[1], z0 + z), wide = .4, body = 0xf1ede2, band = 0x2f7f86; g.clear(); glow.clear();
  const front = u[0] + u[1] > 0 ? r : -r;
  quad(g, { color: 0x141c26, alpha: .25 * (1 - fade) }, p(-r, wide + .12, -4), p(r, wide + .12, -4), p(r, -wide, -4), p(-r, -wide, -4));
  quad(g, tint(shade(body, .8)), p(front, -wide, 0), p(front, wide, 0), p(front, wide, 22), p(front, -wide, 22)); quad(g, tint(shade(band, .8)), p(front, -wide, 3), p(front, wide, 3), p(front, wide, 9), p(front, -wide, 9)); quad(g, tint(0x4c6170), p(front, -wide + .1, 12), p(front, wide - .1, 12), p(front, wide - .1, 19), p(front, -wide + .1, 19));
  quad(g, tint(body), p(-r, wide, 0), p(r, wide, 0), p(r, wide, 22), p(-r, wide, 22)); quad(g, tint(band), p(-r, wide, 3), p(r, wide, 3), p(r, wide, 9), p(-r, wide, 9));
  for (let a = -r + .25; a < r - .3; a += .55) { quad(g, tint(0x5b7383), p(a, wide, 12), p(a + .36, wide, 12), p(a + .36, wide, 18), p(a, wide, 18)); if (dark > .15 && fade < .5) quad(glow, 0xffdf9a, p(a, wide, 12), p(a + .36, wide, 12), p(a + .36, wide, 18), p(a, wide, 18)); }
  quad(g, tint(0xcfd3d0), p(-r, -wide, 22), p(r, -wide, 22), p(r, wide, 22), p(-r, wide, 22)); quad(g, tint(0xb3b8b5), p(-r + .5, -.18, 24), p(r - .5, -.18, 24), p(r - .5, .18, 24), p(-r + .5, .18, 24));
  if (lead && dark > .15 && fade < .5) { const q = p(lead * r, 0, 6); glow.ellipse(q[0] + lead * 26, q[1] + lead * 13, 34, 15).fill({ color: 0xffe9a8, alpha: .22 }); }
  return y;
}

/** 기록에 남은 짐이 길의 몇 번째 칸에 있는지. 이튿날까지 가운데 먼저 오는 아침 9시에 나서서 한 칸에 1분씩 간다 */
export const hauled = (at, t) => { const s = (at + 32400) % 86400; return (t - (at - s + 9 * 3600 + (s > 9 * 3600 ? 86400 : 0))) / 60; };

/** 정착지의 한가운데에서 마을 길까지. 뭍은 걷고 물은 배로 건넌다. 막힌 데가 있으면 돌아간다 */
export function route(earth, from, goal, blocked) {
  const { X, Y, W, H } = earth, COST = { g: 1, a: 1, k: 1.2, f: 1.4, h: 4, p: 12, r: 4, s: 1.5, d: 1.5 }, far = new Float64Array(W * H).fill(Infinity), back = new Int32Array(W * H).fill(-1), heap = [], start = (from[1] - Y) * W + from[0] - X;
  const push = (d, k) => { let i = heap.length; heap.push([d, k]); while (i) { const u = (i - 1) >> 1; if (heap[u][0] <= heap[i][0]) break; [heap[u], heap[i]] = [heap[i], heap[u]]; i = u; } };
  const pop = () => { const top = heap[0], end = heap.pop(); if (heap.length) { heap[0] = end; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return top; };
  far[start] = 0; push(0, start);
  while (heap.length) {
    const [d, k] = pop(); if (d > far[k]) continue; const x = k % W + X, y = Math.floor(k / W) + Y;
    if (goal(x, y)) { const out = []; for (let n = k; n >= 0; n = back[n]) out.push([n % W + X, Math.floor(n / W) + Y]); return out.reverse(); }
    const was = earth.on(x, y);
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const a = x + dx, b = y + dy, c = earth.on(a, b); if (!c || a < X || a >= X + W || (blocked(a, b) && !goal(a, b))) continue; const n = (b - Y) * W + a - X, v = d + COST[c] + ('sd'.includes(c) !== 'sd'.includes(was) ? 9 : 0) + ((a * 7 + b * 13) % 5) * .04; if (v < far[n]) { far[n] = v; back[n] = k; push(v, n); } }
  }
  return [];
}
