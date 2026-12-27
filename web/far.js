// 바깥 지역을 큰 지도에서 보는 화면. 땅, 남은 나무, 지은 것, 사는 사람은 서버의 기록 그대로이고, 어디에 지었는지와 하루의 움직임은 여기서만 정해 그린다.
export const N = 24, S = 48; // 기록은 한 변 24칸, 화면은 그 두 배로 곱게 편다
const RING = 9; // 가장자리 너머로 안개에 묻히는 칸 수
export const isRegion = (id) => /^r-?\d+,-?\d+$/.test(id ?? '');
const noise = (x, y) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 97;
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const AROUND = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** 지을 수 있는 차례와 크기. 자리는 짓기 전부터 정해 두어, 무엇이 늘거나 무너져도 나머지는 제자리에 있다 */
const FORM = { hut: [1, 1, 3], well: [1, 1, 2], store: [2, 2, 3], house: [2, 1, 4], field: [3, 3, 6], shrine: [1, 1, 9], link: [1, 1, 4] };
/** 땅이 좁을 때 차례로 줄여 보는 크기 */
const SMALL = { field: [[2, 2], [2, 1], [1, 1]], house: [[1, 1]], store: [[2, 1], [1, 1]] };
const ORDER = ['hut', 'hut', 'well', 'store', 'field', 'house', 'house', 'field', 'link', 'shrine', 'house', 'house', 'field', 'house', 'house', 'field', 'house', 'house', 'field', 'field'];

/** 칸을 두 배로 펴면서 비스듬한 경계를 둥글린다 */
function widen(tiles) {
  const t = (x, y) => tiles[Math.max(0, Math.min(N - 1, y)) * N + Math.max(0, Math.min(N - 1, x))], out = new Array(S * S);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const p = t(x, y), a = t(x, y - 1), b = t(x + 1, y), c = t(x - 1, y), d = t(x, y + 1), k = y * 2 * S + x * 2;
    out[k] = c === a && c !== d && a !== b ? a : p; out[k + 1] = a === b && a !== c && b !== d ? b : p;
    out[k + S] = d === c && d !== b && c !== a ? c : p; out[k + S + 1] = b === d && b !== a && d !== c ? d : p;
  }
  return out;
}

/** 지역 하나의 터: 넓힌 땅, 마을의 한가운데, 지을 자리, 일하는 자리. 같은 땅이면 언제나 같다 */
export function lay(tiles) {
  const land = widen(tiles), on = (x, y) => (x < 0 || y < 0 || x >= S || y >= S ? 'x' : land[y * S + x]);
  const walk = (x, y) => 'gfa'.includes(on(x, y)), soil = (x, y) => 'gf'.includes(on(x, y)), wet = (x, y) => 'rsd'.includes(on(x, y));
  const reach = (starts, ok) => { const far = new Int16Array(S * S).fill(-1), q = [...starts]; for (const k of q) far[k] = 0; for (let i = 0; i < q.length; i++) { const x = q[i] % S, y = (q[i] - x) / S; for (const [dx, dy] of AROUND) { const a = x + dx, b = y + dy, k = b * S + a; if (a >= 0 && b >= 0 && a < S && b < S && far[k] < 0 && ok(a, b)) { far[k] = far[q[i]] + 1; q.push(k); } } } return far; };
  // 가장 넓게 이어진 땅
  let main = null, most = 0; const seen = new Uint8Array(S * S);
  for (let k = 0; k < S * S; k++) if (!seen[k] && walk(k % S, Math.floor(k / S))) { const f = reach([k], walk); let n = 0; f.forEach((d, i) => { if (d >= 0) { seen[i] = 1; n++; } }); if (n > most) { most = n; main = f; } }
  const mine = (x, y) => x >= 0 && y >= 0 && x < S && y < S && !!main && main[y * S + x] >= 0;
  // 높이: 산은 가장자리에서 안으로 갈수록 높다. 한 칸에 9씩이라 뒤에 있는 것을 가리지 않는다
  const flat = []; for (let k = 0; k < S * S; k++) if (!'hp'.includes(land[k])) flat.push(k);
  const deep = reach(flat, () => true), height = Array.from(deep, (d, k) => ('hp'.includes(land[k]) ? Math.min(8, d < 0 ? 8 : d) * 9 : 0));
  const water = []; for (let k = 0; k < S * S; k++) if (wet(k % S, Math.floor(k / S))) water.push(k);
  const shore = reach(water, () => true);

  let heart = null, best = -1e9;
  for (let y = 5; y < S - 5; y++) for (let x = 5; x < S - 5; x++) if (soil(x, y) && mine(x, y)) {
    let room = 0; for (let j = -8; j <= 8; j += 2) for (let i = -8; i <= 8; i += 2) if (soil(x + i, y + j) && mine(x + i, y + j)) room++;
    const d = shore[y * S + x], v = room - (d < 0 ? 4 : Math.abs(d - 7)) - Math.hypot(x - S / 2, y - S / 2) * .35 + (on(x, y) === 'g' ? 2 : 0);
    if (v > best) { best = v; heart = [x, y]; }
  }
  const slots = [], taken = new Uint8Array(S * S), spots = { fish: [], wood: [], open: [] };
  if (heart) {
    const [hx, hy] = heart, near = []; for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) if (mine(x, y)) near.push([x, y, Math.hypot(x - hx, y - hy)]);
    near.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
    const free = (x, y) => mine(x, y) && !taken[y * S + x], nth = {};
    for (const kind of ORDER) {
      const [w0, h0, least] = FORM[kind]; let got = null;
      // 되도록 한 칸씩 띄우고, 땅이 좁으면 붙이거나 작게 짓는다. 물이 닿지 않는 곳의 정기선은 길목의 이정표가 된다
      for (const [w, h, loose, dry] of [[w0, h0, false, false], [w0, h0, true, false], ...(SMALL[kind] ?? []).map(([a, b]) => [a, b, true, false]), ...(kind === 'link' ? [[w0, h0, false, true], [w0, h0, true, true]] : [])]) {
        for (const [x, y, d] of near) {
          if (d < (loose ? 1.5 : least)) continue;
          let ok = true;
          for (let j = 0; j < h && ok; j++) for (let i = 0; i < w && ok; i++) ok = free(x + i, y + j) && (kind === 'link' || soil(x + i, y + j)) && !(x + i === hx && y + j === hy);
          if (kind === 'link' && !dry) ok &&= shore[y * S + x] === 1;
          const door = [x + (w > 2 ? 1 : 0), y + h]; ok &&= free(...door);
          if (ok && !loose) for (let j = -1; j <= h && ok; j++) for (let i = -1; i <= w && ok; i++) if (x + i >= 0 && x + i < S && y + j >= 0 && y + j < S && taken[(y + j) * S + x + i]) ok = false;
          if (!ok) continue;
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) taken[(y + j) * S + x + i] = 1;
          const open = reach([hy * S + hx], free), fits = open[door[1] * S + door[0]] >= 0 && slots.every((s) => open[s.door[1] * S + s.door[0]] >= 0);
          if (fits) { got = { kind, x, y, w, h, door }; break; }
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) taken[(y + j) * S + x + i] = 0;
        }
        if (got) break;
      }
      if (got) { slots.push({ ...got, n: nth[kind] ?? 0 }); nth[kind] = (nth[kind] ?? 0) + 1; }
    }
    const open = reach([hy * S + hx], free);
    for (const [x, y] of near) if (open[y * S + x] >= 0) {
      if (AROUND.some(([dx, dy]) => wet(x + dx, y + dy))) spots.fish.push([x, y]); else if (on(x, y) === 'f') spots.wood.push([x, y]); else if (on(x, y) === 'g') spots.open.push([x, y]);
    }
    for (const k of Object.keys(spots)) spots[k] = spots[k].slice(0, 24);
  }
  /** 막힌 곳을 돌아가는 길 */
  const path = (from, to) => {
    const ok = (x, y) => (mine(x, y) && !taken[y * S + x]) || (x === from[0] && y === from[1]) || (x === to[0] && y === to[1]), far = reach([to[1] * S + to[0]], ok), out = [from];
    if (far[from[1] * S + from[0]] < 0) return [to];
    for (let [x, y] = from; far[y * S + x] > 0;) { const next = AROUND.map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => a >= 0 && b >= 0 && a < S && b < S && far[b * S + a] === far[y * S + x] - 1); [x, y] = next[noise(x, y) % next.length]; out.push([x, y]); }
    return out;
  };
  return { land, height, heart, slots, spots, on, walk: (x, y) => mine(x, y) && !taken[y * S + x], path };
}

/** 지금 서 있는 나무와 그루터기. 마을에서 가까운 나무부터 베었고, 처음보다 늘었으면 숲 가까운 풀밭으로 번진다 */
export function woods(place, trees, wood0, busy = () => false) {
  const { land, heart } = place, [hx, hy] = heart ?? [S / 2, S / 2], list = (k) => { const out = []; for (let i = 0; i < S * S; i++) if (land[i] === k && noise(i % S, Math.floor(i / S)) < 62) out.push([i % S, Math.floor(i / S)]); return out; };
  const by = ([x, y]) => Math.hypot(x - hx, y - hy) + noise(x, y) / 30, forest = list('f').sort((a, b) => by(b) - by(a)), stand = Math.round(forest.length * Math.min(1, trees / Math.max(1, wood0)));
  const extra = Math.max(0, trees - Math.max(1, wood0)) * 7, edge = ([x, y]) => { let n = 9; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (land[(y + j) * S + x + i] === 'f' && x + i >= 0 && x + i < S) n = Math.min(n, Math.abs(i) + Math.abs(j)); return n + noise(x, y) / 60; };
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
export function faraway({ Container, Graphics, iso, at, quad, shade, mix, tileRoof, figure, make, stage, onPerson }) {
  const scene = new Container(), ground = new Graphics(), things = new Container({ sortableChildren: true }), lights = new Container(), labels = make('div', 'labels');
  scene.addChild(ground, things); scene.visible = lights.visible = false; labels.hidden = true; stage.append(labels);
  let here = null, place = null, sites = [], homes = new Map(), key = '', fire = null, last = null, pal = null, white = 0, month = 1;
  const folk = new Map(), signs = [];
  const text = (cls, s) => { const e = make('span', cls, s); labels.append(e); return e; };
  const diamond = (g, x, y, z, c) => g.poly([...at(x - .5, y - .5, z), ...at(x + .52, y - .5, z), ...at(x + .52, y + .52, z), ...at(x - .5, y + .52, z)]).fill(c);

  function drawGround(paths) {
    ground.clear();
    const flat = { d: 0x2f5f80, s: 0x4f8ea6, r: 0x5f9bae, a: 0xe2d2a6 }, cap = (v) => Math.max(0, Math.min(S - 1, v)), z0 = (x, y) => { const o = Math.max(0, -x, -y, x - S + 1, y - S + 1); return place.height[cap(y) * S + cap(x)] * Math.max(0, 1 - o / RING); };
    for (let y = -RING; y < S + RING; y++) for (let x = -RING; x < S + RING; x++) {
      const out = Math.max(0, -x, -y, x - S + 1, y - S + 1), k = place.land[cap(y) * S + cap(x)], z = z0(x, y), n = noise(x + 40, y + 40), wet = 'dsr'.includes(k);
      let c = flat[k] ?? (k === 'h' ? mix(shade(pal.grass[0], .8), 0x8c8461, Math.min(1, z / 40)) : k === 'p' ? 0xb4b1a8 : k === 'f' ? shade(pal.grass[0], .84) : pal.grass[(x + y) & 1]);
      if (k === 'h' && n < 30) c = shade(c, .94);
      if (paths.has(`${x},${y}`)) c = 0xc2ab82;
      if (!wet) { if (white > .05) c = mix(c, 0xf3f5f7, Math.min(.85, white)); if (k === 'p') c = mix(c, 0xf6f8fa, month <= 4 || month >= 11 ? .75 : .25); }
      const fade = Math.min(1, (out + (out ? n / 97 : 0)) / RING), tint = (v) => (fade ? mix(v, FOG, fade) : v);
      diamond(ground, x, y, z, tint(c));
      if (z) { // 산비탈의 앞면
        const a = z0(x, y + 1), b = z0(x + 1, y);
        if (a < z) quad(ground, tint(shade(c, .8)), at(x - .5, y + .5, z), at(x + .5, y + .5, z), at(x + .5, y + .5, a), at(x - .5, y + .5, a));
        if (b < z) quad(ground, tint(shade(c, .66)), at(x + .5, y + .5, z), at(x + .5, y - .5, z), at(x + .5, y - .5, b), at(x + .5, y + .5, b));
      }
      if (out) continue;
      const [sx, sy] = at(x, y, z);
      if (k === 'r' && n < 40) ground.rect(sx - 8, sy - 2, 12, 2).fill({ color: 0xffffff, alpha: .25 });
      else if ((k === 's' || k === 'd') && n < 12) ground.rect(sx - 10, sy, 14, 2).fill({ color: 0xffffff, alpha: .2 });
      else if (k === 'g' && n < 12 && !paths.has(`${x},${y}`)) ground.rect(sx - 4, sy - 2, 2, 4).rect(sx + 2, sy, 2, 4).fill(shade(pal.grass[0], .8));
      else if (k === 'h' && n < 16) ground.poly([sx - 7, sy + 2, sx - 3, sy - 6, sx + 4, sy - 5, sx + 8, sy + 2]).fill(0x9a958a).poly([sx - 3, sy - 6, sx + 4, sy - 5, sx + 1, sy - 2]).fill(0xb9b4a8);
    }
  }
  function tree(g, x, y) {
    const n = noise(x, y), [sx, sy] = at(x + ((n % 5) - 2) * .08, y + ((n % 7) - 3) * .06), c = pal.leaf[n % 3], tall = 26 + (n % 4) * 5;
    g.ellipse(sx, sy, 13, 6).fill({ color: 0x1d2a22, alpha: .22 }).rect(sx - 2, sy - 12, 4, 12).fill(0x5e4836);
    if (n % 3 === 1) g.poly([sx - 14, sy - 9, sx + 14, sy - 9, sx, sy - tall]).fill(c).poly([sx - 10, sy - 21, sx + 10, sy - 21, sx, sy - tall - 10]).fill(shade(c, 1.14));
    else g.circle(sx, sy - tall + 6, 13).fill(shade(c, .86)).circle(sx - 3, sy - tall + 2, 10).fill(c).circle(sx - 5, sy - tall - 1, 5).fill(shade(c, 1.14));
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

  function draw() {
    for (const c of [...things.children]) if (c.label === 'made') c.destroy();
    for (const s of sites) s.glow?.destroy(); fire?.g.destroy(); fire?.glow.destroy(); fire = null;
    for (const s of signs) s.el.remove(); signs.length = 0;
    const plans = settle(place, here), ruin = !here.people.length, busy = new Set(), paths = new Set();
    for (const b of plans) for (let j = 0; j <= b.h; j++) for (let i = 0; i < b.w; i++) busy.add(`${b.x + i},${b.y + j}`);
    if (plans.length && place.heart) { const [hx, hy] = place.heart; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (place.walk(hx + i, hy + j)) paths.add(`${hx + i},${hy + j}`); if (!ruin) for (const b of plans) for (const [x, y] of place.path(b.door, place.heart)) paths.add(`${x},${y}`); }
    drawGround(paths);
    sites = plans.map((b) => build(b, ruin)); homes = dwell(here.people, sites);
    // 같은 줄의 나무는 한 장에 그린다
    const rows = new Map(), row = (n) => { let g = rows.get(n); if (!g) { rows.set(n, g = new Graphics({ label: 'made' })); g.zIndex = n; things.addChild(g); } return g; }, w = woods(place, here.trees, here.wood0, (x, y) => busy.has(`${x},${y}`) || paths.has(`${x},${y}`));
    for (const [x, y] of w.trees) tree(row(x + y), x, y);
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

  function render(season) { pal = season.palette; white = season.snow; month = season.month; draw(); }
  return {
    scene, lights, labels, fog: FOG,
    get here() { return here; },
    /** 지역의 새 기록을 받는다. 달라진 것이 없으면 그대로 둔다 */
    show(r, season) {
      const fresh = here?.id !== r.id, next = JSON.stringify([r.id, r.built, r.first, r.making, r.need && Math.floor((r.work / r.need) * 8), Math.round(r.trees), r.people.map((p) => [p.id, p.hearth]), season.name, season.month, Math.round(season.snow * 8)]);
      if (fresh) { for (const v of folk.values()) { v.g.destroy({ children: true }); v.el.remove(); } folk.clear(); place = lay(r.tiles); last = null; }
      here = r; if (next !== key || fresh) { key = next; render(season); }
      scene.visible = lights.visible = true; labels.hidden = false;
    },
    hide() { here = null; key = ''; scene.visible = lights.visible = false; labels.hidden = true; },
    centre: () => iso(...(place.heart ?? [S / 2, S / 2])),
    hit(wx, wy) { const who = [...folk].find(([, v]) => v.g.visible && Math.abs(v.g.x - wx) < 12 && wy < v.g.y + 4 && wy > v.g.y - 40); if (who) onPerson(who[0]); return !!who; },
    /** 화면 한 장. t는 매끄럽게 흐르는 마을의 시각이다 */
    animate(t, { dark, sky, put, zoom }) {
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
        v.g.zIndex = z + oy / 40; v.el.hidden = inside; if (!inside) put(v.el, v.g.x, v.g.y - 36 * v.g.scale.y);
      }
      if (fire) fire.glow.visible = !wet && around > 0 && hour >= 17.5;
      for (const s of sites) s.glow.visible = [...folk.values()].some((v) => v.inside && v.to.inside.x === s.x && v.to.inside.y === s.y && v.to.act !== 'sleep');
      lights.alpha = dark;
      for (const { s, el } of signs) {
        const names = [...folk].filter(([, v]) => v.inside && v.to.inside.x === s.x && v.to.inside.y === s.y).map(([id]) => here.people.find((p) => p.id === id)?.name), name = s.name ?? '오두막', line = names.length ? `${name} · ${names.join(', ')}` : name;
        if (el.textContent !== line) el.textContent = line; el.hidden = LIVE.has(s.kind) && zoom < (names.length ? .45 : .9);
        put(el, ...at(s.x + (s.w - 1) / 2, s.y + (s.h - 1) / 2, s.top + 4));
      }
    },
  };
}
