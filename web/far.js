// 큰 지도에 이어진 바깥 지역. 땅, 남은 나무, 지은 것, 사는 사람은 서버의 기록 그대로이고, 어디에 지었는지와 하루의 움직임은 여기서만 정해 그린다.
export const isRegion = (id) => /^r-?\d+,-?\d+$/.test(id ?? '');
import { CARS, car, hauled, lay as sleeper, LONG, route, timetable, track } from './rail.js';
const noise = (x, y) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 97;
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const AROUND = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** 지을 수 있는 차례와 크기. 자리는 짓기 전부터 정해 두어, 무엇이 늘거나 무너져도 나머지는 제자리에 있다 */
const FORM = { hut: [1, 1, 3], well: [1, 1, 2], store: [2, 2, 3], house: [2, 1, 4], field: [3, 3, 6], shrine: [1, 1, 9], link: [1, 1, 4] };
/** 땅이 좁을 때 차례로 줄여 보는 크기 */
const SMALL = { field: [[2, 2], [2, 1], [1, 1]], house: [[1, 1]], store: [[2, 1], [1, 1]] };
const ORDER = ['hut', 'hut', 'well', 'store', 'field', 'house', 'house', 'field', 'link', 'shrine', 'house', 'house', 'field', 'house', 'house', 'field', 'house', 'house', 'field', 'field',
  // 인구에 한도가 없으니 땅이 허락하는 만큼 더 들어선다. 앞의 자리는 바뀌지 않는다
  'house', 'house', 'field', 'house', 'house', 'field', 'house', 'house', 'field', 'house', 'house', 'field', 'house', 'house', 'field'];

/** 지역 하나의 터: 땅, 마을의 한가운데, 지을 자리, 일하는 자리. 같은 땅이면 언제나 같다 */
export function lay(land, W, H) {
  const on = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 'x' : land[y * W + x]);
  const walk = (x, y) => 'gfak'.includes(on(x, y)), soil = (x, y) => 'gf'.includes(on(x, y)), wet = (x, y) => 'rsd'.includes(on(x, y));
  const reach = (starts, ok) => { const far = new Int16Array(W * H).fill(-1), q = [...starts]; for (const k of q) far[k] = 0; for (let i = 0; i < q.length; i++) { const x = q[i] % W, y = (q[i] - x) / W; for (const [dx, dy] of AROUND) { const a = x + dx, b = y + dy, k = b * W + a; if (a >= 0 && b >= 0 && a < W && b < H && far[k] < 0 && ok(a, b)) { far[k] = far[q[i]] + 1; q.push(k); } } } return far; };
  // 가장 넓게 이어진 땅
  let main = null, most = 0; const seen = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) if (!seen[k] && walk(k % W, Math.floor(k / W))) { const f = reach([k], walk); let n = 0; f.forEach((d, i) => { if (d >= 0) { seen[i] = 1; n++; } }); if (n > most) { most = n; main = f; } }
  const mine = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !!main && main[y * W + x] >= 0;
  const water = []; for (let k = 0; k < W * H; k++) if (wet(k % W, Math.floor(k / W))) water.push(k);
  const shore = reach(water, () => true);

  let heart = null, best = -1e9;
  for (let y = 5; y < H - 5; y++) for (let x = 5; x < W - 5; x++) if (soil(x, y) && mine(x, y)) {
    let room = 0; for (let j = -8; j <= 8; j += 2) for (let i = -8; i <= 8; i += 2) if (soil(x + i, y + j) && mine(x + i, y + j)) room++;
    const d = shore[y * W + x], v = room - (d < 0 ? 4 : Math.abs(d - 7)) - Math.hypot(x - W / 2, y - H / 2) * .35 + (on(x, y) === 'g' ? 2 : 0);
    if (v > best) { best = v; heart = [x, y]; }
  }
  const slots = [], taken = new Uint8Array(W * H), spots = { fish: [], wood: [], open: [] };
  if (heart) {
    const [hx, hy] = heart, near = []; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (mine(x, y)) near.push([x, y, Math.hypot(x - hx, y - hy)]);
    near.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
    const free = (x, y) => mine(x, y) && !taken[y * W + x], nth = {};
    for (const kind of ORDER) {
      const [w0, h0, least] = FORM[kind]; let got = null;
      // 되도록 한 칸씩 띄우고, 땅이 좁으면 붙이거나 작게 짓는다. 물이 닿지 않는 곳의 정기선은 길목의 이정표가 된다
      for (const [w, h, loose, dry] of [[w0, h0, false, false], [w0, h0, true, false], ...(SMALL[kind] ?? []).map(([a, b]) => [a, b, true, false]), ...(kind === 'link' ? [[w0, h0, false, true], [w0, h0, true, true]] : [])]) {
        for (const [x, y, d] of near) {
          if (d < (loose ? 1.5 : least)) continue;
          let ok = true;
          for (let j = 0; j < h && ok; j++) for (let i = 0; i < w && ok; i++) ok = free(x + i, y + j) && (soil(x + i, y + j) || (kind === 'link' && on(x + i, y + j) === 'a')) && !(x + i === hx && y + j === hy);
          if (kind === 'link' && !dry) ok &&= shore[y * W + x] === 1;
          const door = [x + (w > 2 ? 1 : 0), y + h]; ok &&= free(...door) && on(...door) !== 'k';
          if (ok && !loose) for (let j = -1; j <= h && ok; j++) for (let i = -1; i <= w && ok; i++) if (x + i >= 0 && x + i < W && y + j >= 0 && y + j < H && taken[(y + j) * W + x + i]) ok = false;
          if (!ok) continue;
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) taken[(y + j) * W + x + i] = 1;
          const open = reach([hy * W + hx], free), fits = open[door[1] * W + door[0]] >= 0 && slots.every((s) => open[s.door[1] * W + s.door[0]] >= 0);
          if (fits) { got = { kind, x, y, w, h, door }; break; }
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) taken[(y + j) * W + x + i] = 0;
        }
        if (got) break;
      }
      if (got) { slots.push({ ...got, n: nth[kind] ?? 0 }); nth[kind] = (nth[kind] ?? 0) + 1; }
    }
    const open = reach([hy * W + hx], free);
    for (const [x, y] of near) if (open[y * W + x] >= 0) {
      if (AROUND.some(([dx, dy]) => wet(x + dx, y + dy))) spots.fish.push([x, y]); else if (on(x, y) === 'f') spots.wood.push([x, y]); else if (on(x, y) === 'g') spots.open.push([x, y]);
    }
    for (const k of Object.keys(spots)) spots[k] = spots[k].slice(0, 24);
  }
  /** 막힌 곳을 돌아가는 길 */
  const path = (from, to) => {
    const ok = (x, y) => (mine(x, y) && !taken[y * W + x]) || (x === from[0] && y === from[1]) || (x === to[0] && y === to[1]), far = reach([to[1] * W + to[0]], ok), out = [from];
    if (far[from[1] * W + from[0]] < 0) return [to];
    for (let [x, y] = from; far[y * W + x] > 0;) { const next = AROUND.map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => a >= 0 && b >= 0 && a < W && b < H && far[b * W + a] === far[y * W + x] - 1); [x, y] = next[noise(x, y) % next.length]; out.push([x, y]); }
    return out;
  };
  return { land, W, H, heart, slots, spots, on, taken: (x, y) => x >= 0 && y >= 0 && x < W && y < H && !!taken[y * W + x], walk: (x, y) => mine(x, y) && !taken[y * W + x], path };
}

/** 지금 서 있는 나무와 그루터기. 마을에서 가까운 나무부터 베었고, 처음보다 늘었으면 숲 가까운 풀밭으로 번진다 */
export function woods(place, trees, wood0, busy = () => false) {
  const { land, heart, W, H } = place, [hx, hy] = heart ?? [W / 2, H / 2], list = (k) => { const out = []; for (let i = 0; i < W * H; i++) if (land[i] === k && noise(i % W, Math.floor(i / W)) < 62) out.push([i % W, Math.floor(i / W)]); return out; };
  const by = ([x, y]) => Math.hypot(x - hx, y - hy) + noise(x, y) / 30, forest = list('f').sort((a, b) => by(b) - by(a)), stand = Math.round(forest.length * Math.min(1, trees / Math.max(1, wood0)));
  const extra = Math.max(0, trees - Math.max(1, wood0)) * 7, edge = ([x, y]) => { let n = 9; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (land[(y + j) * W + x + i] === 'f' && x + i >= 0 && x + i < W) n = Math.min(n, Math.abs(i) + Math.abs(j)); return n + noise(x, y) / 60; };
  const grown = extra < 1 ? [] : list('g').map((c) => [c, edge(c)]).sort((a, b) => a[1] - b[1]).map(([c]) => c).filter(([x, y]) => Math.hypot(x - hx, y - hy) > 3).slice(0, Math.round(extra));
  const clear = ([x, y]) => !busy(x, y);
  return { trees: [...forest.slice(0, stand), ...grown].filter(clear), stumps: forest.slice(stand).filter(clear) };
}

/** 지은 것 목록을 자리에 앉힌다. 사람이 산 적이 있는 곳에는 임시 오두막 두 채가 있다 */
export function settle(place, r) {
  const n = {}, out = [], put = (kind, extra = {}) => { const i = n[kind] = (n[kind] ?? -1) + 1, slot = place.slots.find((s) => s.kind === kind && s.n === i) ?? (FORM[kind] ? null : place.slots.find((s) => s.kind === 'house' && !out.some((o) => o.x === s.x && o.y === s.y))); if (slot) out.push({ ...slot, kind, ...extra }); };
  if (r.first) { put('hut'); put('hut'); }
  r.built.forEach((b, i) => put(b, { name: r.names[i] }));
  if (r.people.length && r.need && r.work > 0) put(r.making, { half: Math.min(1, r.work / r.need), name: '짓는 중' });
  return out;
}

const LIVE = new Set(['hut', 'house']);
/** 누가 어느 집에 사는지. 식구가 있으면 한집을 쓰고, 혼자인 사람은 둘씩 함께 산다. 집이 먼저 차고 오두막은 나중이다 */
export function dwell(people, sites) {
  const homes = sites.filter((s) => LIVE.has(s.kind) && !s.half).sort((a, b) => (a.kind === 'hut') - (b.kind === 'hut')), sets = new Map(), out = new Map();
  for (const p of people) sets.set(p.hearth ?? p.id, [...(sets.get(p.hearth ?? p.id) ?? []), p.id]);
  const all = [...sets.values()], one = all.filter((s) => s.length === 1).flat(), groups = [...all.filter((s) => s.length > 1).sort((a, b) => b.length - a.length)];
  const left = Math.max(1, homes.length - groups.length), pack = one.length > left ? 2 : 1; for (let i = 0; i < one.length; i += pack) groups.push(one.slice(i, i + pack));
  if (homes.length) groups.forEach((g, i) => { for (const id of g) out.set(id, homes[i % homes.length]); });
  return out;
}
/** t(unix)에 그 사람이 있는 곳. 이번 주에 하는 일을 따르며, 기록이 아니라 보여 주기 위한 것이다 */
export function whereabouts(p, t, { place, sites, homes, plan, storm, i }) {
  const h = (((t + 32400) % 86400) / 3600), day = Math.floor((t + 32400) / 86400), k = hash(p.id), late = (k % 40) / 60, roof = homes.get(p.id);
  const home = { at: roof?.door ?? place.heart, inside: roof ?? null, act: 'home' }, pick = (list, act, step) => (list.length ? { at: list[hash(`${p.id}:${day}:${step}`) % Math.min(list.length, 12)], inside: null, act } : null);
  if (!place.heart) return null;
  if (h < 6.4 + late || h >= 21.4 + late) return { ...home, act: 'sleep' };
  if (storm || h < 7.3 + late || (h >= 12 && h < 12.8 + late) || h >= 19.6 || p.age < 5) return home;
  const [hx, hy] = place.heart, ring = [[1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [0, 2], [-2, 0], [0, -2]].map(([x, y]) => [hx + x, hy + y]).filter(([x, y]) => place.walk(x, y)), rest = { at: ring[i % Math.max(1, ring.length)] ?? place.heart, inside: null, act: 'rest' };
  if (h >= 18) return rest;
  const step = Math.floor(h / 2.3), { fish, wood, open } = place.spots, fields = sites.filter((s) => s.kind === 'field' && !s.half).map((s) => s.door), work = sites.find((s) => s.half !== undefined);
  if (p.age < 15) return pick([...ring, ...open], 'play', step) ?? rest;
  const food = () => [fish.length && (() => pick(fish, 'fish', step)), wood.length && (() => pick(wood, 'gather', step)), fields.length && (() => pick(fields, 'field', step))].filter(Boolean), some = food();
  if (step % 2 === 0 || plan === 'food') return some.length ? some[(k + step + day) % some.length]() : pick(open, 'gather', step) ?? rest;
  if (work) return { at: work.door, inside: null, act: 'build' };
  return pick(wood, 'wood', step) ?? pick(open, 'gather', step) ?? rest;
}

const FOG = 0x7d929e;
/** 땅 한 칸의 빛깔과 무늬. 청사포 둘레와 바깥 지역이 같은 붓을 쓴다. (x, y)는 온 세계의 자리, (i, j)는 그릴 그림 안의 자리 */
function cell(g, kit, look, earth, x, y, i, j, path = false, fade = 0) {
  const { at, quad, shade, mix } = kit, { pal, white, month } = look, k = earth.on(x, y), z = earth.height(x, y), n = noise(x + 4096, y + 4096), wet = 'dsr'.includes(k), tint = (v) => (fade ? mix(v, FOG, fade) : v);
  let c = k === 'r' ? 0x5f9bae : wet ? mix(0x5f9bae, 0x2f5f80, earth.depth(x, y)) : k === 'a' ? 0xe2d2a6 : k === 'k' ? 0x9b8f7c : k === 'h' ? mix(shade(pal.grass[0], .8), 0x8c8461, Math.min(1, z / 40)) : k === 'p' ? mix(0x9f9b90, 0xc4c2ba, Math.min(1, z / 130)) : mix(mix(0xb09c6c, pal.grass[(x + y) & 1], .45), pal.grass[(x + y) & 1], .8);
  if (k === 'f') c = shade(c, .93); if (k === 'h' && n < 30) c = shade(c, .94); if (path) c = k === 'r' ? 0xa9835a : 0xc2ab82;
  if (!wet) { if (white > .05) c = mix(c, 0xf3f5f7, Math.min(.85, white)); if (k === 'p') c = mix(c, 0xf6f8fa, Math.min(1, z / 90) * (month <= 4 || month >= 11 ? .85 : .3)); }
  g.poly([...at(i - .5, j - .5, z), ...at(i + .52, j - .5, z), ...at(i + .52, j + .52, z), ...at(i - .5, j + .52, z)]).fill(tint(c));
  if (z) { // 산비탈의 앞면
    const a = earth.height(x, y + 1), b = earth.height(x + 1, y);
    if (a < z) quad(g, tint(shade(c, .8)), at(i - .5, j + .5, z), at(i + .5, j + .5, z), at(i + .5, j + .5, a), at(i - .5, j + .5, a));
    if (b < z) quad(g, tint(shade(c, .66)), at(i + .5, j + .5, z), at(i + .5, j - .5, z), at(i + .5, j - .5, b), at(i + .5, j + .5, b));
  }
  if (fade > .5) return;
  const [sx, sy] = at(i, j, z);
  if (k === 'r' && n < 40) g.rect(sx - 8, sy - 2, 12, 2).fill({ color: 0xffffff, alpha: .25 });
  else if ((k === 's' || k === 'd') && n < 14) g.rect(sx - 10, sy, 14, 2).fill({ color: 0xffffff, alpha: .22 });
  else if (k === 'g' && n < 12 && !path) g.rect(sx - 4, sy - 2, 2, 4).rect(sx + 2, sy, 2, 4).fill(tint(shade(pal.grass[0], .8)));
  else if (k === 'h' && n < 16) g.poly([sx - 7, sy + 2, sx - 3, sy - 6, sx + 4, sy - 5, sx + 8, sy + 2]).fill(tint(0x9a958a)).poly([sx - 3, sy - 6, sx + 4, sy - 5, sx + 1, sy - 2]).fill(tint(0xb9b4a8));
}
function tree(g, kit, look, x, y, fade = 0) {
  const { at, shade, mix } = kit, n = noise(x, y), [sx, sy] = at(x + ((n % 5) - 2) * .08, y + ((n % 7) - 3) * .06), c = fade ? mix(look.pal.leaf[n % 3], FOG, fade) : look.pal.leaf[n % 3], tall = 26 + (n % 4) * 5;
  g.ellipse(sx, sy, 13, 6).fill({ color: 0x1d2a22, alpha: .22 * (1 - fade) }).rect(sx - 2, sy - 12, 4, 12).fill(fade ? mix(0x5e4836, FOG, fade) : 0x5e4836);
  if (n % 3 === 1) g.poly([sx - 14, sy - 9, sx + 14, sy - 9, sx, sy - tall]).fill(c).poly([sx - 10, sy - 21, sx + 10, sy - 21, sx, sy - tall - 10]).fill(shade(c, 1.14 - .14 * fade));
  else g.circle(sx, sy - tall + 6, 13).fill(shade(c, .86 + .14 * fade)).circle(sx - 3, sy - tall + 2, 10).fill(c).circle(sx - 5, sy - tall - 1, 5).fill(shade(c, 1.14 - .14 * fade));
}

/** 지역 하나의 그림. 좌표는 모두 그 지역의 왼쪽 위에서 센다 */
function region(kit, sheet, first) {
  const { Container, Graphics, iso, at, quad, shade, mix, tileRoof, figure, make } = kit, { x0, y0, w: W, h: H } = sheet, across = W + sheet.ring * 2;
  const scene = new Container(), ground = new Graphics(), things = new Container({ sortableChildren: true }), lights = new Container(), labels = make('div', 'labels');
  scene.addChild(ground, things); scene.position.set(...iso(x0, y0)); lights.position.set(...iso(x0, y0)); labels.hidden = true;
  const own = Array.from({ length: W * H }, (_, k) => sheet.tiles[(Math.floor(k / W) + sheet.ring) * across + (k % W) + sheet.ring]), place = lay(own, W, H), folk = new Map(), signs = [];
  let here = first, sites = [], homes = new Map(), key = '', fire = null, last = null, pal = null, white = 0, month = 1;
  const text = (cls, s) => { const e = make('span', cls, s); labels.append(e); return e; }, title = text('place land open', first.name);

  function drawGround(paths, earth, { trail, line }) {
    ground.clear(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) cell(ground, kit, { pal, white, month }, earth, x + x0, y + y0, x, y, paths.has(`${x},${y}`) || (trail.has(`${x + x0},${y + y0}`) && !'sd'.includes(place.on(x, y))));
    for (let x = x0; x < x0 + W; x++) { const y = Math.round(line.at(x)); if (line.has(x) && y >= y0 && y < y0 + H) sleeper(ground, kit, line, x, x0, y0, 0, FOG); }
  }
  /** 벽과 지붕. 빈 마을은 지붕이 내려앉고 빛이 바랜다 */
  function build(b, ruin) {
    const g = new Graphics({ label: 'made' }), glow = new Graphics(), x0 = b.x - .42, x1 = b.x + b.w - .58, y0 = b.y - .42, y1 = b.y + b.h - .58, xm = (x0 + x1) / 2, ym = (y0 + y1) / 2, old = (c) => (ruin ? mix(c, 0x6f6a5e, .55) : c), wood = old(0x8a6242);
    const walls = (c, z) => { quad(g, old(c), at(x0, y1), at(x1, y1), at(x1, y1, z), at(x0, y1, z)); quad(g, old(shade(c, .78)), at(x1, y1), at(x1, y0), at(x1, y0, z), at(x1, y1, z)); };
    const open = (u, wide, z0, z1, c, into = g) => quad(into, c, at(u - wide, y1, z0), at(u + wide, y1, z0), at(u + wide, y1, z1), at(u - wide, y1, z1));
    let top = 20;
    if (b.half !== undefined && b.kind !== 'field') { // 짓는 중: 기둥이 품만큼 올라간다
      top = 34; const z = 8 + 26 * b.half; quad(g, 0xa58a63, at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1));
      for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) { const [sx, sy] = at(x, y); g.rect(sx - 2, sy - z, 4, z).fill(0xc79a65); }
      for (let h = 10; h <= z; h += 12) { quad(g, 0xb58752, at(x0, y1, h), at(x1, y1, h), at(x1, y1, h - 3), at(x0, y1, h - 3)); quad(g, 0x9b7044, at(x1, y1, h), at(x1, y0, h), at(x1, y0, h - 3), at(x1, y1, h - 3)); }
    } else if (b.kind === 'field') {
      top = 4; const grow = ruin ? 0 : month < 4 || month > 10 ? 0 : month < 6 ? .4 : month < 9 ? .8 : 1, c = b.half !== undefined ? mix(pal.grass[0], 0x9c7f55, b.half) : old(0x9c7f55), crop = month >= 9 ? 0xd3ac4b : 0x6f9a48;
      quad(g, c, at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1));
      for (let v = y0 + .22; v < y1; v += .42) { quad(g, shade(c, .84), at(x0, v - .07), at(x1, v - .07), at(x1, v + .07), at(x0, v + .07)); if (grow && b.half === undefined) for (let u = x0 + .2; u < x1; u += .3) { const [sx, sy] = at(u, v); g.rect(sx - 2, sy - 3 - grow * 9, 4, 4 + grow * 9).fill(shade(crop, noise(Math.round(u * 10), Math.round(v * 10)) % 2 ? 1 : .88)); } }
      if (white > .3) quad(g, { color: 0xf3f5f7, alpha: Math.min(.6, white * .7) }, at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1));
    } else if (b.kind === 'well') {
      const [sx, sy] = at(b.x, b.y); top = 34;
      g.ellipse(sx, sy, 17, 9).fill(old(0x8b8f8e)).rect(sx - 17, sy - 11, 34, 11).fill(old(0xa3a7a5)).ellipse(sx, sy - 11, 17, 9).fill(old(0xbfc3bf)).ellipse(sx, sy - 11, 12, 6).fill(0x2c4653).rect(sx - 16, sy - 34, 3, 25).rect(sx + 13, sy - 34, 3, 25).fill(wood);
      if (!ruin) g.poly([sx - 22, sy - 31, sx, sy - 44, sx + 22, sy - 31, sx, sy - 25]).fill(0xc2a45f);
    } else if (b.kind === 'link' && !AROUND.some(([dx, dy]) => 'rsd'.includes(place.on(b.x + dx, b.y + dy)))) { // 길목의 이정표
      const [sx, sy] = at(b.x, b.y); top = 40;
      g.ellipse(sx, sy, 9, 4).fill({ color: 0x1d2a22, alpha: .25 }).rect(sx - 2, sy - 38, 4, 38).fill(shade(wood, .8)).poly([sx - 16, sy - 36, sx + 14, sy - 36, sx + 20, sy - 31, sx + 14, sy - 26, sx - 16, sy - 26]).fill(old(0xd9c08e));
    } else if (b.kind === 'link') { // 나루터의 말뚝과 배
      top = 24; const way = AROUND.find(([dx, dy]) => 'rsd'.includes(place.on(b.x + dx, b.y + dy))) ?? [1, 0], end = [b.x + way[0] * 2, b.y + way[1] * 2], [px, py] = [Math.abs(way[1]) * .32, Math.abs(way[0]) * .32];
      quad(g, wood, at(b.x - px, b.y - py, 5), at(b.x + px, b.y + py, 5), at(end[0] + px, end[1] + py, 5), at(end[0] - px, end[1] - py, 5));
      for (const [x, y] of [[end[0] - px, end[1] - py], [end[0] + px, end[1] + py]]) { const [sx, sy] = at(x, y); g.rect(sx - 2, sy - 14, 4, 18).fill(shade(wood, .8)); }
      if (!ruin) { const [sx, sy] = at(end[0] + way[0] * .9, end[1] + way[1] * .9); g.poly([sx - 28, sy - 8, sx + 28, sy - 8, sx + 18, sy + 8, sx - 18, sy + 8]).fill(0x7a5236).poly([sx - 28, sy - 8, sx + 28, sy - 8, sx + 24, sy - 3, sx - 24, sy - 3]).fill(0xe8e2d2).rect(sx - 1, sy - 40, 3, 34).fill(0x5e4836).poly([sx + 3, sy - 38, sx + 20, sy - 16, sx + 3, sy - 13]).fill(0xf4f1e8); }
    } else {
      const style = { hut: [0xcdb38a, 22], store: [0xf0e3c8, 30], shrine: [0xb5483a, 26] }[b.kind] ?? [0xf0eadc, 28], z = style[1]; walls(style[0], z); top = z + 22;
      const dx = b.door[0]; for (let i = 0; i < b.w; i++) if (b.x + i !== dx) { open(b.x + i, .24, 9, 20, 0x5b7383); open(b.x + i, .24, 9, 20, 0xffce73, glow); }
      open(dx, .2, 0, 18, old(0x6a4a35)); open(dx, .14, 11, 16, 0xffce73, glow);
      quad(glow, 0xe9b35c, at(x1, ym + .22, 9), at(x1, ym - .22, 9), at(x1, ym - .22, 19), at(x1, ym + .22, 19)); quad(g, 0x4c6170, at(x1, ym + .22, 9), at(x1, ym - .22, 9), at(x1, ym - .22, 19), at(x1, ym + .22, 19));
      if (ruin) { for (const u of [x0 + .1, xm, x1 - .1]) quad(g, 0x574b3d, at(u - .04, y1, z), at(u + .04, y1, z), at(u + .04, ym, top - 6), at(u - .04, ym, top - 6)); }
      else if (b.kind === 'hut') { // 초가지붕
        const e = .2, c = 0xc2a45f, peak = at(xm, ym, top); g.poly([...at(x0 - e, y0 - e, z), ...at(x1 + e, y0 - e, z), ...peak]).fill(shade(c, .72)); quad(g, shade(c, .8), at(x1 + e, y1 + e, z - 3), at(x1 + e, y0 - e, z - 3), at(x1 - .1, ym - .1, top - 4), peak); quad(g, c, at(x0 - e, y1 + e, z - 3), at(x1 + e, y1 + e, z - 3), peak, at(x0 + .1, ym + .1, top - 5));
        for (const f of [.25, .5, .75]) g.moveTo(...at(x0 - e + (x1 - x0 + 2 * e) * f, y1 + e, z - 3)).lineTo(...peak).stroke({ width: 2, color: shade(c, .86) });
      } else tileRoof(g, x0, x1, y0, y1, z, top);
      if (b.kind === 'store' && !ruin) quad(g, 0x2f6d73, at(x0, y1, 24), at(x1, y1, 24), at(x1, y1 + .3, 19), at(x0, y1 + .3, 19));
    }
    // 지붕에 앉은 눈은 땅빛으로 짐작하게 두고, 그림자만 깐다
    b.z = b.x + (b.w - 1) / 2 + b.y + (b.h - 1) / 2; g.zIndex = b.kind === 'field' ? -1 : b.z; things.addChild(g); glow.visible = false; lights.addChild(glow);
    return { ...b, glow, top };
  }

  function draw(earth, ways) {
    for (const c of [...things.children]) if (c.label === 'made') c.destroy();
    for (const s of sites) s.glow?.destroy(); fire?.g.destroy(); fire?.glow.destroy(); fire = null;
    for (const s of signs) s.el.remove(); signs.length = 0;
    const plans = settle(place, here), ruin = !here.people.length, busy = new Set(), paths = new Set();
    for (const b of plans) for (let j = 0; j <= b.h; j++) for (let i = 0; i < b.w; i++) busy.add(`${b.x + i},${b.y + j}`);
    if (plans.length && place.heart) { const [hx, hy] = place.heart; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (place.walk(hx + i, hy + j)) paths.add(`${hx + i},${hy + j}`); if (!ruin) for (const b of plans) for (const [x, y] of place.path(b.door, place.heart)) paths.add(`${x},${y}`); }
    drawGround(paths, earth, ways); for (const k of ways.trail) { const [x, y] = k.split(',').map(Number); busy.add(`${x - x0},${y - y0}`); }
    sites = plans.map((b) => build(b, ruin)); homes = dwell(here.people, sites);
    // 같은 줄의 나무는 한 장에 그린다
    const rows = new Map(), row = (n) => { let g = rows.get(n); if (!g) { rows.set(n, g = new Graphics({ label: 'made' })); g.zIndex = n; things.addChild(g); } return g; }, w = woods(place, here.trees, here.wood0, (x, y) => busy.has(`${x},${y}`) || paths.has(`${x},${y}`));
    for (const [x, y] of w.trees) tree(row(x + y), kit, { pal }, x, y);
    for (const [x, y] of w.stumps) { const [sx, sy] = at(x, y); row(x + y).ellipse(sx, sy, 7, 3).fill({ color: 0x1d2a22, alpha: .2 }).rect(sx - 4, sy - 6, 8, 6).fill(0x6d5338).ellipse(sx, sy - 6, 4, 2).fill(0xc9a87a); }
    if (place.heart && !ruin) { // 저녁마다 모이는 모닥불
      const [sx, sy] = at(...place.heart), g = new Graphics({ label: 'made' }), glow = new Graphics();
      g.ellipse(sx, sy, 11, 5).fill(0x5a544e).poly([sx - 9, sy, sx + 9, sy - 4, sx + 9, sy - 1, sx - 9, sy + 3]).poly([sx - 9, sy - 4, sx + 9, sy, sx + 9, sy + 3, sx - 9, sy - 1]).fill(0x5e4030); g.zIndex = place.heart[0] + place.heart[1]; things.addChild(g);
      for (const [r, a] of [[54, .08], [34, .12], [18, .2]]) glow.ellipse(sx, sy - 4, r * 1.6, r * .8).fill({ color: 0xffb35c, alpha: a });
      glow.poly([sx - 7, sy - 1, sx - 3, sy - 15, sx + 1, sy - 8, sx + 5, sy - 19, sx + 8, sy - 1]).fill(0xf08a3c).poly([sx - 3, sy - 1, sx, sy - 9, sx + 4, sy - 1]).fill(0xffe08a); glow.visible = false; lights.addChild(glow); fire = { g, glow };
    }
    for (const s of sites) if (s.kind !== 'hut' || !ruin) signs.push({ s, el: text('place', s.name ?? '오두막') });
  }

  function people(t, storm) {
    const ids = new Set(here.people.map((p) => p.id));
    for (const [id, v] of folk) if (!ids.has(id)) { v.g.destroy({ children: true }); v.el.remove(); folk.delete(id); }
    here.people.forEach((p, i) => {
      let v = folk.get(p.id), to = whereabouts(p, t, { place, sites, homes, plan: here.making, storm, i }); if (!to) return;
      if (v && v.age !== p.age) { v.g.destroy({ children: true }); v.el.remove(); folk.delete(p.id); v = null; }
      if (!v) { const f = figure(p); things.addChild(f.g); const rod = new Graphics(); rod.moveTo(5, -16).lineTo(24, -34).stroke({ width: 2, color: 0x6d5338 }).moveTo(24, -34).lineTo(28, 2).stroke({ width: 1, color: 0xe8edf0 }); f.g.addChild(rod); f.boat.visible = false; v = { ...f, rod, age: p.age, el: text('who', p.name), x: to.at[0], y: to.at[1], way: [], to }; folk.set(p.id, v); }
      if (v.to.at[0] !== to.at[0] || v.to.at[1] !== to.at[1]) v.way = place.path([Math.round(v.x), Math.round(v.y)], to.at);
      v.to = to;
    });
  }

  const middle = place.heart ?? [W / 2, H / 2];
  return {
    id: first.id, place, things, x0, y0, scene, lights, labels, title, centre: iso(x0 + middle[0], y0 + middle[1]),
    /** 화면에서 차지하는 네모 */
    box: [(x0 - y0 - H) * 32, (x0 + y0) * 16 - 220, (x0 + W - y0) * 32, (x0 + y0 + W + H) * 16],
    get here() { return here; },
    /** 새 기록이나 철이 땅의 그림을 바꾸는지 */
    stale: (r, season, n) => key !== JSON.stringify([r.built, r.first, r.empty, r.making, r.need && Math.floor((r.work / r.need) * 8), Math.round(r.trees), r.people.map((p) => [p.id, p.hearth]), season.name, season.month, Math.round(season.snow * 12), n]),
    show(r, season, n, earth, ways) { here = r; key = JSON.stringify([r.built, r.first, r.empty, r.making, r.need && Math.floor((r.work / r.need) * 8), Math.round(r.trees), r.people.map((p) => [p.id, p.hearth]), season.name, season.month, Math.round(season.snow * 12), n]); pal = season.palette; white = season.snow; month = season.month; draw(earth, ways); },
    hit(wx, wy) { const [ox, oy] = iso(x0, y0); return [...folk].find(([, v]) => v.g.visible && Math.abs(v.g.x + ox - wx) < 12 && wy - oy < v.g.y + 4 && wy - oy > v.g.y - 40)?.[0] ?? null; },
    /** 화면 한 장. t는 매끄럽게 흐르는 마을의 시각이다 */
    animate(t, { dark, sky, put: over, zoom }) {
      const [bx, by] = iso(x0, y0), put = (el, x, y) => over(el, x + bx, y + by), near = zoom >= .35;
      const step = last === null || t < last ? 0 : t - last, wet = ['rain', 'storm', 'snow'].includes(sky), hour = ((t + 32400) % 86400) / 3600, crowd = new Map(); last = t;
      people(t, sky === 'storm');
      let around = 0;
      for (const v of folk.values()) {
        let go = step / 8; // 한 칸에 8초
        while (go > 0 && v.way.length) { const [nx, ny] = v.way[0], d = Math.hypot(nx - v.x, ny - v.y); if (d <= go) { [v.x, v.y] = v.way.shift(); go -= d; } else { v.x += ((nx - v.x) / d) * go; v.y += ((ny - v.y) / d) * go; go = 0; } }
        const moving = v.way.length > 0, inside = !moving && !!v.to.inside; if (!moving && v.to.act === 'rest') around++;
        const spot = `${Math.round(v.x)},${Math.round(v.y)}`, n = moving || inside ? 0 : crowd.get(spot) ?? 0; if (!moving && !inside) crowd.set(spot, n + 1);
        const [ox, oy] = [[0, 0], [20, 5], [-20, 7], [4, 16], [22, 20]][n % 5], [sx, sy] = at(v.x, v.y), busy = !moving && ['build', 'wood', 'field'].includes(v.to.act);
        v.inside = inside; v.g.visible = !inside; v.umbrella.visible = wet; v.rod.visible = !moving && v.to.act === 'fish' && !wet;
        v.g.position.set(sx + ox, sy + oy - (moving ? Math.abs(Math.sin(performance.now() / 110)) * 3 : busy ? Math.max(0, Math.sin(performance.now() / 260)) * 2 : 0));
        let z = v.x + v.y; for (const b of sites) if (b.kind !== 'field' && Math.abs(v.x - v.y - (b.x + (b.w - 1) / 2 - b.y - (b.h - 1) / 2)) < (b.w + b.h) / 2 + .6 && (v.x >= b.x + b.w - .5 || v.y >= b.y + b.h - .5)) z = Math.max(z, Math.abs(b.z - (v.x + v.y)) < 4 ? b.z + .1 : z);
        v.g.zIndex = z + oy / 40; v.el.hidden = inside || !near; if (!v.el.hidden) put(v.el, v.g.x, v.g.y - 36 * v.g.scale.y);
      }
      if (fire) fire.glow.visible = !wet && around > 0 && hour >= 17.5;
      for (const s of sites) s.glow.visible = [...folk.values()].some((v) => v.inside && v.to.inside.x === s.x && v.to.inside.y === s.y && v.to.act !== 'sleep');
      lights.alpha = dark;
      for (const { s, el } of signs) {
        const names = [...folk].filter(([, v]) => v.inside && v.to.inside.x === s.x && v.to.inside.y === s.y).map(([id]) => here.people.find((p) => p.id === id)?.name), name = s.name ?? '오두막', line = names.length ? `${name} · ${names.join(', ')}` : name;
        if (el.textContent !== line) el.textContent = line; el.hidden = zoom < .5 || (LIVE.has(s.kind) && zoom < (names.length ? .45 : .9));
        if (!el.hidden) put(el, ...at(s.x + (s.w - 1) / 2, s.y + (s.h - 1) / 2, s.top + 4));
      }
      const name = here.people.length ? `${here.name} · ${here.people.length}명` : here.empty ? `${here.name} · 빈 마을` : here.name; title.hidden = zoom >= (sites.length ? .5 : 1.1); if (title.textContent !== name) title.textContent = name; if (!title.hidden) put(title, ...at(...middle, 60));
    },
  };
}

/** 청사포를 가운데 두고 이어지는 온 세계. 가 보지 않은 곳은 안개로 남는다 */
export function faraway(kit) {
  const { Container, Graphics, iso, stage, home, join, whose, load } = kit, scene = new Container(), skirt = new Graphics(), cells = new Container({ sortableChildren: true }), lights = new Container();
  scene.addChild(skirt, cells); cells.addChild(home);
  const sheets = new Map(), all = new Map(); let known = [], trail = new Set(), roads = [], home0 = null, roadKey = '', earth = null, line = null, whole = 0, alone = null, open = true, season = null, edge = '', asked = 0;
  const cars = Array.from({ length: CARS }, () => ({ g: new Graphics(), glow: new Graphics() })), loads = [new Graphics(), new Graphics(), new Graphics()], mist = new Container(); scene.addChildAt(mist, 1); for (const c of cars) lights.addChild(c.glow);
  /** 그 자리의 그림에 끼워 넣는다. 안개 속이면 맨 아래에 둔다 */
  const host = (g, x, y) => { const s = whose([...sheets.values()], x, y), v = s && (s.id === 'home' ? { things: kit.homeThings, x0: 0, y0: 0 } : open && all.get(s.id)), into = v ? v.things : mist; if (g.parent !== into) into.addChild(g); return v || { x0: 0, y0: 0 }; };
  const born = (r) => { let v = all.get(r.id); if (v) return v; const s = sheets.get(r.id); v = region(kit, s, r); all.set(r.id, v); v.scene.zIndex = r.x + r.y; cells.addChild(v.scene); lights.addChild(v.lights); stage.append(v.labels); v.title.onpointerdown = (e) => { e.stopPropagation(); kit.go(r.id); }; return v; };
  /** 정착지와 청사포를 잇는 길. 그곳 사람들이 짓기로 정했을 때만 나고, 짓는 동안에는 일한 만큼만 뻗는다 */
  function pave() {
    const list = open ? known.map((r) => [r, r.built.includes('link') ? 1 : r.making === 'link' && r.need && r.people.length ? Math.min(1, r.work / r.need) : 0]).filter(([, f]) => f > 0) : [], key = `${whole}|${list.map(([r, f]) => r.id + Math.floor(f * 12))}`;
    if (key === roadKey) return; roadKey = key; trail = new Set(); roads = [];
    const shut = (x, y) => { const s = whose([...sheets.values()], x, y); return s?.id === 'home' ? kit.blocked(x, y) : !!(s && all.get(s.id)?.place.taken(x - s.x0, y - s.y0)); };
    for (const [r] of list) born(r);
    for (const [r, f] of list) { const v = born(r), h = v.place.heart; if (!h) continue; const way = route(earth, [h[0] + v.x0, h[1] + v.y0], (x, y) => x >= 0 && y >= 0 && x < home0.w && y < home0.h && kit.street(x, y), shut); if (f >= 1) roads.push({ r, way }); for (const [x, y] of way.slice(0, Math.ceil(way.length * f))) trail.add(`${x},${y}`); }
    edge = ''; whole++; roadKey = `${whole}|${list.map(([r, f]) => r.id + Math.floor(f * 12))}`; kit.onTrail();
  }
  /** 둘레의 안개. 가 본 땅에서 멀어질수록 묻힌다 */
  function drawSkirt(world) {
    const look = { pal: season.palette, white: season.snow, month: season.month }; skirt.clear();
    const fade = (x, y, o) => Math.min(1, (o - .6 + noise(x + 4096, y + 4096) / 97) / world.ring), rows = [...world.skirt].sort((a, b) => a[0] + a[1] - b[0] - b[1]);
    for (const [x, y, o] of rows) { const f = fade(x, y, o); if (f < 1) cell(skirt, kit, look, world, x, y, x, y, trail.has(`${x},${y}`) && !'sd'.includes(world.on(x, y)), f); }
    for (let x = line.x0; x <= line.x1; x++) { const o = world.out(x, Math.round(line.at(x))), f = fade(x, Math.round(line.at(x)), o); if (line.has(x) && o > 0 && f < 1) sleeper(skirt, kit, line, x, 0, 0, f, FOG); }
    for (const [x, y, o] of rows) { const f = fade(x, y, o); if (f < .8 && world.on(x, y) === 'f' && noise(x + 4096, y + 4096) < 62 && !trail.has(`${x},${y}`)) tree(skirt, kit, look, x, y, f); }
  }
  return {
    scene, lights, fog: FOG, get trail() { return trail; }, get earth() { return open ? earth : alone; }, get sheets() { return open ? [...sheets.values()] : [sheets.get('home')].filter(Boolean); }, regions: () => known,
    /** 찾아낸 곳의 목록. 처음 보는 곳이면 땅을 받아 와 이어 붙인다 */
    async learn(list) {
      const n = ++asked, need = ['home', ...list.map((r) => r.id)].filter((id) => !sheets.has(id)), got = await Promise.all(need.map(load)); if (n !== asked) return false;
      got.forEach((s, i) => sheets.set(need[i], { ...s, id: need[i] })); known = list;
      if (need.length || !earth) { earth = join([...sheets.values()]); alone ??= join([sheets.get('home')]); home0 = sheets.get('home'); line = track([...sheets.values()].flatMap((s) => s.rail), earth); whole++; edge = ''; }
      pave();
      return need.length > 0;
    },
    get: (id) => all.get(id) ?? null,
    centre: (id) => all.get(id)?.centre ?? null,
    /** 지난 장면과 미리보기에서는 바깥 지역의 기록이 없으므로 안개로 덮는다 */
    veil(on) { if (open === !on) return; open = !on; edge = ''; if (earth) pave(); },
    dress(next) { season = next; },
    hit(wx, wy) { if (open) for (const v of all.values()) if (v.scene.visible) { const id = v.hit(wx, wy); if (id) return { id, region: v.here }; } return null; },
    /** 화면 한 장. view는 지금 보이는 네모이고, 다시 그리는 일은 한 장에 한 곳씩만 한다 */
    animate(t, view, air) {
      if (!earth || !season) return;
      const world = open ? earth : alone, look = `${open}|${whole}|${season.name}|${season.month}|${Math.round(season.snow * 12)}`; let busy = false;
      if (look !== edge) { edge = look; drawSkirt(world); busy = true; }
      const mid = [(view[0] + view[2]) / 2, (view[1] + view[3]) / 2], far = (r) => { const c = all.get(r.id)?.centre; return c ? Math.hypot(c[0] - mid[0], c[1] - mid[1]) : 0; };
      if (open && !busy) for (const r of [...known].sort((a, b) => far(a) - far(b))) {
        const v = born(r);
        if (v.stale(r, season, whole)) { v.show(r, season, whole, earth, { trail, line }); break; }
      }
      for (const v of all.values()) {
        const [a, b, c, d] = v.box, seen = open && c > view[0] && a < view[2] && d > view[1] && b < view[3];
        v.scene.visible = v.lights.visible = seen; v.labels.hidden = !seen; if (seen) v.animate(t, air);
      }
      // 열차. 아는 땅을 벗어나면 안개 속으로 사라진다
      const run = timetable(t, air.sky === 'storm');
      cars.forEach((c, i) => {
        const x = run ? run.x - run.way * (i - (CARS - 1) / 2) * LONG : NaN, y = run ? line.at(x) : 0, o = run && line.has(Math.floor(x)) ? world.out(Math.round(x), Math.round(y)) : 255, f = Math.min(1, o / world.ring); c.g.visible = c.glow.visible = f < 1; if (f >= 1) return;
        const v = host(c.g, x, y), [bx, by] = iso(x, y); car(c.g, c.glow, kit, line, x, i ? 0 : run.way, air.dark, f, FOG); c.g.position.set(...iso(x - v.x0, y - v.y0)); c.glow.position.set(bx, by); c.g.alpha = 1 - f; c.g.zIndex = x - v.x0 + y - v.y0 + .2;
      });
      for (const c of cars) c.glow.alpha = air.dark;
      // 이어진 길로 고향에 보내는 짐. 기록에 있는 날에만 다닌다
      loads.forEach((g, i) => {
        const going = roads.flatMap(({ r, way }) => r.news.filter((e) => e.type === 'shipment').map((e) => ({ way, k: hauled(e.at, t) }))).filter((m) => m.k >= 0 && m.k < m.way.length - 1)[i];
        g.visible = !!going; if (!going) return;
        const n = Math.floor(going.k), [ax, ay] = going.way[n], [bx, by] = going.way[n + 1], x = ax + (bx - ax) * (going.k - n), y = ay + (by - ay) * (going.k - n), sail = 'sd'.includes(earth.on(ax, ay)), v = host(g, x, y); g.clear();
        if (sail) g.poly([-26, -7, 26, -7, 17, 8, -17, 8]).fill(0x7a5236).poly([-26, -7, 26, -7, 22, -2, -22, -2]).fill(0xe8e2d2).rect(-1, -38, 3, 32).fill(0x5e4836).poly([3, -36, 20, -15, 3, -12]).fill(0xf4f1e8).rect(-16, -14, 11, 8).fill(0xb58752);
        else g.ellipse(0, 0, 15, 6).fill({ color: 0x141c26, alpha: .28 }).rect(-13, -15, 24, 9).fill(0x8a6242).rect(-11, -22, 9, 8).fill(0x7fa66f).rect(-1, -21, 9, 7).fill(0xc9695a).circle(-7, -5, 5).circle(6, -5, 5).fill(0x4f3d2d).rect(14, -20, 8, 13).fill(0x4f7f8f).rect(14, -28, 8, 8).fill(0xf0cba8).rect(13, -30, 10, 4).fill(0xc2a45f);
        g.scale.x = bx - ax - (by - ay) < 0 ? -1 : 1; g.position.set(...iso(x - v.x0, y - v.y0)); g.zIndex = x - v.x0 + y - v.y0 + .3;
      });
    },
  };
}
