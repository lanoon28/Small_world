import { sagas } from '/saga.js';
import { words } from '/words.js';
import { Application, Container, Graphics, Rectangle } from '/pixi.mjs';
import { ecology, isAnimal, animalName } from '/eco.js';
import { economy } from '/economy.js';
import { laws } from '/laws.js';
import { atlas } from '/atlas.js';
import { faraway, isRegion } from '/far.js';
import { join, whose } from '/earth.js';
import { board as dashboard } from '/board.js';
import { parallel } from '/parallel.js';
import { mac } from '/office.js';
import { chronicle, shop } from '/records.js';
import { face, interior, picture } from '/art.js';
import { radio } from '/radio.js';
import { visitor } from '/visit.js';

const TW = 32, TH = 16; // 타일 반너비, 반높이
const PIXEL = 2; // 도트 하나의 화면 크기
const $ = (id) => document.getElementById(id);
const map = await (await fetch('/api/map')).json();
const iso = (x, y) => [(x - y) * TW, (x + y) * TH];

const app = new Application();
await app.init({ resizeTo: $('stage'), resolution: 1 / PIXEL, antialias: false, background: 0x3b6e8c, preference: 'webgl' });
$('stage').prepend(app.canvas);

// ── 색 ────────────────────────────────────────────────
const seasonOf = (month) => (month >= 3 && month <= 5 ? '봄' : month >= 6 && month <= 8 ? '여름' : month >= 9 && month <= 11 ? '가을' : '겨울');
const PALETTES = {
  봄: { grass: [0x8fb268, 0x87aa61], field: 0x9c7f55, leaf: [0xf0bccb, 0x5c8a52, 0xe5a5b9], bloom: [0xf3a6bd, 0xf7e08a, 0xffffff, 0xd98ad0] },
  여름: { grass: [0x6fa253, 0x68994d], field: 0x7f9148, leaf: [0x4c8344, 0x3f7440, 0x5b9148], bloom: [0xf6c945, 0xef7d57, 0xffffff, 0x8c7ae0] },
  가을: { grass: [0xa9a45c, 0xa19b55], field: 0xb8934c, leaf: [0xc9713a, 0x5d7d47, 0xd79a3f], bloom: [0xd96f9b, 0xe9b04a, 0xc24f3b, 0xf4ead2] },
  겨울: { grass: [0x9da37c, 0x959b74], field: 0x86715a, leaf: [0x7d7462, 0x476b50, 0x6d7d62], bloom: [0xfdfaf0, 0xf4d55c, 0xfdfaf0, 0xd34d5a] },
};
const shade = (c, f) => {
  const ch = (s) => Math.min(255, Math.round(((c >> s) & 255) * f));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
const mix = (a, b, f) => {
  const ch = (s) => Math.round(((a >> s) & 255) * (1 - f) + ((b >> s) & 255) * f);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
const noise = (x, y) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 97;

// ── 장면 ──────────────────────────────────────────────
const world = new Container();
const ground = new Graphics();
const things = new Container({ sortableChildren: true });
const night = new Graphics({ blendMode: 'multiply' });
const lights = new Container();
const lit = new Container();
lights.addChild(lit);
world.addChild(ground, things);
const mark = new Graphics();
lights.addChild(mark);
const falling = new Graphics();
const earth = new Container(); // 청사포와 바깥 지역을 한데 담는다
app.stage.addChild(earth, night, lights, falling);

const diamond = (g, x, y, color) => {
  const [sx, sy] = iso(x, y);
  g.poly([sx, sy - TH, sx + TW + 1, sy, sx, sy + TH + 1, sx - TW - 1, sy]).fill(color);
};
/** 타일 좌표 (x, y)와 높이 z의 화면 위치. 칸의 모서리는 ±0.5 */
const at = (x, y, z = 0) => { const [sx, sy] = iso(x, y); return [sx, sy - z]; };
const quad = (g, color, ...pts) => g.poly(pts.flat()).fill(color);

/** 마을이 지은 것과 짓는 중인 것. 강 건너와 섬은 길이 놓이기 전까지 풀밭으로 남아 있다 */
let town = { built: [], things: [], burnt: [], plan: null }, grown = 50;
const has = (id) => town.built.includes(id);
const island = (x, y) => x >= 47 && y >= 33;
const hazy = (x, y) => x >= map.wild && !has(island(x, y) ? 'ferry' : 'bridge');

function drawGround(p) {
  ground.clear();
  const flat = { road: 0xb9b2a2, path: 0xc2ab82, plaza: 0xcfc5b0, sand: 0xe2d2a6, sea: 0x3b6e8c, rail: 0x8b8378, pier: 0x3b6e8c };
  for (let y = 0; y < map.H; y++) for (let x = 0; x < map.W; x++) {
    let t = map.terrain[y * map.W + x];
    if (t === 'ferry') t = 'sea'; else if (t === 'bridge' && !has('bridge')) t = 'river'; else if ((t === 'garden' && !has('garden')) || (['road', 'path', 'garden'].includes(t) && hazy(x, y))) t = 'grass';
    const lush = eco.ground().grass, fur = lush && x < map.wild ? Number(lush[y * map.wild + x]) / 9 : .8;
    let c = t === 'field' || t === 'garden' ? mix(p.field, 0x6f9a48, grown / 130) : t === 'flower' ? shade(p.grass[0], .84) : flat[t] ?? p.grass[(x + y) % 2];
    if (t === 'grass' || t === 'forest' || t === 'flower') c = mix(mix(0xb09c6c, c, .45), c, fur);
    if (!['sea', 'pier', 'river', 'bridge'].includes(t) && eco.ground().snow > .05) c = mix(c, 0xf3f5f7, Math.min(.85, eco.ground().snow));
    if (t === 'sea') { c = mix(0x5f9bae, 0x2f5f80, far.earth ? far.earth.depth(x, y) : Math.min(1, Math.max(0, (x + y - 64) / 16))); }
    if (t === 'river' || t === 'bridge') c = 0x5f9bae;
    if (['grass', 'flower', 'forest', 'sand', 'field'].includes(t) && far.trail.has(`${x},${y}`)) c = 0xc2ab82;
    diamond(ground, x, y, c);
    const [sx, sy] = iso(x, y);
    if (t === 'river' && noise(x, y) < 40) ground.rect(sx - 8, sy - 2, 12, 2).fill({ color: 0xffffff, alpha: .25 });
    if (t === 'bridge') {
      quad(ground, 0x6d5338, at(x - .5, y + .4, -4), at(x + .5, y + .4, -4), at(x + .5, y + .4, 4), at(x - .5, y + .4, 4));
      quad(ground, 0xb08a60, at(x - .5, y - .4, 4), at(x + .5, y - .4, 4), at(x + .5, y + .4, 4), at(x - .5, y + .4, 4));
      for (const o of [-.25, 0, .25]) quad(ground, 0x8d6b48, at(x + o - .04, y - .4, 4), at(x + o + .04, y - .4, 4), at(x + o + .04, y + .4, 4), at(x + o - .04, y + .4, 4));
      quad(ground, 0x7a5c3e, at(x - .5, y - .42, 14), at(x + .5, y - .42, 14), at(x + .5, y - .42, 11), at(x - .5, y - .42, 11));
    }
    if (t === 'field' || t === 'garden') for (const o of [-.25, .25]) quad(ground, shade(p.field, y % 3 ? .82 : 1.18), at(x - .5, y + o - .07), at(x + .5, y + o - .07), at(x + .5, y + o + .07), at(x - .5, y + o + .07));
    if (t === 'rail') {
      for (const o of [-.3, 0, .3]) quad(ground, 0x5d4d40, at(x + o - .06, y - .35), at(x + o + .06, y - .35), at(x + o + .06, y + .35), at(x + o - .06, y + .35));
      for (const o of [-.2, .2]) quad(ground, 0xc9c9c4, at(x - .5, y + o - .04), at(x + .5, y + o - .04), at(x + .5, y + o + .04), at(x - .5, y + o + .04));
    }
    if (t === 'pier') {
      quad(ground, 0x6d5338, at(x + .4, y - .5, -4), at(x + .4, y + .5, -4), at(x + .4, y + .5, 4), at(x + .4, y - .5, 4));
      quad(ground, 0xa9835a, at(x - .4, y - .5, 4), at(x + .4, y - .5, 4), at(x + .4, y + .5, 4), at(x - .4, y + .5, 4));
      quad(ground, 0x8d6b48, at(x - .4, y - .05, 4), at(x + .4, y - .05, 4), at(x + .4, y + .05, 4), at(x - .4, y + .05, 4));
    }
    if (t === 'sea' && noise(x, y) < 14) ground.rect(sx - 10, sy, 14, 2).fill({ color: 0xffffff, alpha: .22 });
    if (t === 'grass' && noise(x, y) < 12) ground.rect(sx - 4, sy - 2, 2, 4).rect(sx + 2, sy, 2, 4).fill(shade(p.grass[0], .8));
  }
}

const WALLS = { home: [0xe9dcc3, 0xe3cdb4, 0xd9d8cc], shop: [0xf0e3c8, 0xe9d3b0, 0xc9d6d4], public: [0xd8d2c4, 0xcfd3d2, 0xddd0b9], station: [0xe4ddce] };
const ROOFS = { home: [0x4f6277, 0x7c4a3e, 0x5a6b5c], shop: [0xa9533f, 0xc08a3e, 0x3f6b74], public: [0x475a6b, 0x6b5b4b, 0x506b78], station: [0x3e5a56] };

/** 단층집과 도서관은 기와지붕, 이층집은 초록 방수를 칠한 옥상, 나머지는 여느 지붕 */
const styleOf = (b) => (b.id === 'library' || (b.kind === 'home' && b.floors === 1 && b.id !== 'empty-1') ? 'tile' : b.kind === 'home' && b.floors > 1 ? 'flat' : 'plain');
const TILE = 0x4d555e, RIDGE = 0xd9d6cc;
/** 처마 끝이 살짝 들린 기와지붕. 기왓골은 처마에서 용마루로 올라간다 */
function tileRoof(g, x0, x1, y0, y1, z, top) {
  const e = .24, up = 6, xm = (x0 + x1) / 2, ym = (y0 + y1) / 2, wide = x1 - x0 >= y1 - y0, lift = (f) => up * (2 * f - 1) ** 2;
  const a = wide ? [x0 + .3, ym] : [xm, y0 + .3], b = wide ? [x1 - .3, ym] : [xm, y1 - .3], steps = 8;
  // 한 면: 처마의 두 끝과, 그 위로 맞닿는 용마루의 두 끝
  const face = (c, [ax, ay], [bx, by], p, q) => {
    const eave = (f) => at(ax + (bx - ax) * f, ay + (by - ay) * f, z - 1 + lift(f)), ridge = (f) => at(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, top);
    quad(g, c, ...Array.from({ length: steps + 1 }, (_, i) => eave(i / steps)), ridge(1), ridge(0));
    const rows = Math.max(4, Math.round(Math.hypot(bx - ax, by - ay) * 4));
    for (let i = 1; i < rows; i++) { const f = i / rows; g.moveTo(...eave(f)).lineTo(...ridge(f)).stroke({ width: 2, color: shade(c, .8) }); }
    for (let i = 0; i < steps; i++) g.moveTo(...eave(i / steps)).lineTo(...eave((i + 1) / steps)).stroke({ width: 3, color: shade(c, 1.45) });
  };
  const nw = [x0 - e, y0 - e], ne = [x1 + e, y0 - e], se = [x1 + e, y1 + e], sw = [x0 - e, y1 + e];
  if (wide) { face(shade(TILE, .75), nw, ne, a, b); face(shade(TILE, .82), se, ne, b, b); face(TILE, sw, se, a, b); }
  else { face(shade(TILE, 1.1), nw, sw, a, b); face(TILE, sw, se, b, b); face(shade(TILE, .82), se, ne, b, a); }
  g.moveTo(...at(...a, top + 1)).lineTo(...at(...b, top + 1)).stroke({ width: 5, color: RIDGE });
  for (const c of [a, b]) { const [sx, sy] = at(...c, top); g.rect(sx - 3, sy - 7, 6, 7).fill(shade(RIDGE, .86)); }
}
/** 난간을 두른 옥상과 물탱크 */
function flatRoof(g, wall, n, x0, x1, y0, y1, z) {
  const h = z + 6, d = .12;
  quad(g, shade(wall, 1.06), at(x0, y0, h), at(x1, y0, h), at(x1, y1, h), at(x0, y1, h));
  quad(g, n % 2 ? 0x4f8f68 : 0x5b9a78, at(x0 + d, y0 + d, h - 1), at(x1 - d, y0 + d, h - 1), at(x1 - d, y1 - d, h - 1), at(x0 + d, y1 - d, h - 1));
  quad(g, shade(wall, 1.02), at(x0, y1, z), at(x1, y1, z), at(x1, y1, h), at(x0, y1, h)); quad(g, shade(wall, .82), at(x1, y1, z), at(x1, y0, z), at(x1, y0, h), at(x1, y1, h));
  const c = n % 3 ? 0xe0b640 : 0x3f7fb5, [sx, sy] = at(x0 + .5, y0 + .5, h);
  g.ellipse(sx, sy, 10, 5).fill(shade(c, .7)).rect(sx - 10, sy - 13, 20, 13).fill(c).rect(sx + 3, sy - 13, 7, 13).fill(shade(c, .82)).ellipse(sx, sy - 13, 10, 5).fill(shade(c, 1.15));
}

function drawBuilding(b) {
  const g = new Graphics(), glow = new Graphics();
  const n = noise(b.x, b.y);
  const style = styleOf(b), wall = style === 'tile' ? 0xf0eadc : WALLS[b.kind][n % WALLS[b.kind].length], roof = ROOFS[b.kind][n % ROOFS[b.kind].length];
  const x0 = b.x - .42, x1 = b.x + b.w - .58, y0 = b.y - .42, y1 = b.y + b.h - .58, z = 26 * b.floors + 4;
  quad(g, wall, at(x0, y1), at(x1, y1), at(x1, y1, z), at(x0, y1, z));
  quad(g, shade(wall, .78), at(x1, y1), at(x1, y0), at(x1, y0, z), at(x1, y1, z));
  if (style === 'tile') { // 흰 회벽에 나무 기둥
    for (let i = 0; i <= b.w; i++) { const u = x0 + (x1 - x0) * i / b.w; quad(g, 0x7a5a40, at(u - .04, y1), at(u + .04, y1), at(u + .04, y1, z), at(u - .04, y1, z)); }
    for (let i = 0; i <= b.h; i++) { const v = y0 + (y1 - y0) * i / b.h; quad(g, 0x644a35, at(x1, v + .04), at(x1, v - .04), at(x1, v - .04, z), at(x1, v + .04, z)); }
  }
  // 지붕은 긴 쪽을 따라 용마루를 둔다
  const e = .14, top = z + (style === 'flat' ? 20 : 22), ym = (y0 + y1) / 2, xm = (x0 + x1) / 2;
  if (style === 'tile') tileRoof(g, x0, x1, y0, y1, z, top);
  else if (style === 'flat') flatRoof(g, wall, n, x0, x1, y0, y1, z);
  else if (b.w >= b.h) {
    quad(g, shade(roof, .75), at(x0 - e, y0 - e, z), at(x1 + e, y0 - e, z), at(x1 - .3, ym, top), at(x0 + .3, ym, top));
    quad(g, shade(roof, .8), at(x1 + e, y0 - e, z), at(x1 + e, y1 + e, z), at(x1 - .3, ym, top));
    quad(g, roof, at(x0 - e, y1 + e, z), at(x1 + e, y1 + e, z), at(x1 - .3, ym, top), at(x0 + .3, ym, top));
  } else {
    quad(g, shade(roof, 1.1), at(x0 - e, y0 - e, z), at(x0 - e, y1 + e, z), at(xm, y1 - .3, top), at(xm, y0 + .3, top));
    quad(g, roof, at(x0 - e, y1 + e, z), at(x1 + e, y1 + e, z), at(xm, y1 - .3, top));
    quad(g, shade(roof, .8), at(x1 + e, y1 + e, z), at(x1 + e, y0 - e, z), at(xm, y0 + .3, top), at(xm, y1 - .3, top));
  }
  // 앞면(+y)과 옆면(+x)의 창과 문
  const front = (u0, u1, z0, z1) => [at(u0, y1, z0), at(u1, y1, z0), at(u1, y1, z1), at(u0, y1, z1)];
  const side = (v0, v1, z0, z1) => [at(x1, v1, z0), at(x1, v0, z0), at(x1, v0, z1), at(x1, v1, z1)];
  const [dx, dy] = b.door, doorInFront = dy >= b.y + b.h;
  for (let f = 0; f < b.floors; f++) {
    const z0 = 9 + f * 26, z1 = 21 + f * 26;
    for (let i = 0; i < b.w; i++) {
      const c = b.x + i;
      if (f === 0 && doorInFront && c === dx) continue;
      quad(g, 0x5b7383, ...front(c - .25, c + .25, z0, z1)); quad(glow, 0xffce73, ...front(c - .25, c + .25, z0, z1));
    }
    for (let i = 0; i < b.h; i++) {
      const c = b.y + i;
      if (f === 0 && !doorInFront && c === dy) continue;
      quad(g, 0x4c6170, ...side(c - .25, c + .25, z0, z1)); quad(glow, 0xe9b35c, ...side(c - .25, c + .25, z0, z1));
    }
  }
  quad(g, 0x6a4a35, ...(doorInFront ? front(dx - .2, dx + .2, 0, 20) : side(dy - .2, dy + .2, 0, 20)));
  if (b.kind === 'shop') {
    const c = n % 2 ? 0xc9543f : 0x2f6d73;
    quad(g, c, at(x0, y1, 26), at(x1, y1, 26), at(x1, y1 + .3, 21), at(x0, y1 + .3, 21));
  }
  g.zIndex = b.x + (b.w - 1) / 2 + b.y + (b.h - 1) / 2;
  things.addChild(g);
  lit.addChild(glow);
  return { ...b, z: g.zIndex, top, glow, g };
}

const trees = new Container({ sortableChildren: true });
function drawTrees(p) {
  for (const t of things.children.filter((c) => c.label === 'tree')) t.destroy();
  const plant = (x, y) => {
    if (far.trail.has(`${x},${y}`)) return;
    const n = noise(x, y), g = new Graphics({ label: 'tree' });
    const [sx, sy] = at(x + ((n % 5) - 2) * .08, y + ((n % 7) - 3) * .06);
    const c = p.leaf[n % 3], tall = 26 + (n % 4) * 5;
    g.ellipse(sx, sy, 13, 6).fill({ color: 0x1d2a22, alpha: .22 });
    g.rect(sx - 2, sy - 12, 4, 12).fill(0x5e4836);
    if (n % 3 === 1) { // 침엽수
      g.poly([sx - 14, sy - 9, sx + 14, sy - 9, sx, sy - tall]).fill(c);
      g.poly([sx - 10, sy - 21, sx + 10, sy - 21, sx, sy - tall - 10]).fill(shade(c, 1.14));
    } else {
      g.circle(sx, sy - tall + 6, 13).fill(shade(c, .86)).circle(sx - 3, sy - tall + 2, 10).fill(c).circle(sx - 5, sy - tall - 1, 5).fill(shade(c, 1.14));
    }
    g.zIndex = x + y;
    things.addChild(g);
  };
  for (let y = 0; y < map.H; y++) for (let x = 0; x < map.W; x++) if (map.terrain[y * map.W + x] === 'forest') plant(x, y);
  for (const [x, y] of [[21, 16], [26, 16], [21, 21], [13, 11], [19, 10], [22, 10], [27, 11], [32, 26], [19, 27], [35, 25]]) plant(x, y);
}

/** 가로등과 배처럼 움직이지 않는 소품 */
function drawProps() {
  for (const [x, y] of [[21, 13], [11, 15], [27, 15], [33, 15], [19, 12], [19, 21], [21, 25], [28, 25], [35, 25], [31, 25], [31, 33], [14, 25], [31, 38], [31, 42]]) {
    const g = new Graphics(), [sx, sy] = at(x, y);
    g.rect(sx - 1, sy - 34, 2, 34).fill(0x3b4148).rect(sx - 4, sy - 38, 8, 5).fill(0x3b4148);
    g.zIndex = x + y; things.addChild(g);
    const l = new Graphics();
    for (const [r, a] of [[34, .07], [22, .1], [11, .16]]) l.ellipse(sx, sy - 2, r * 1.6, r * .8).fill({ color: 0xffc766, alpha: a });
    l.rect(sx - 3, sy - 36, 6, 4).fill(0xffe2a0);
    lit.addChild(l);
  }
  for (const [x, y, c] of [[32, 40, 0xe8e2d2], [28.4, 41, 0xd9a441]]) {
    const g = new Graphics();
    quad(g, shade(c, .7), at(x - .5, y + .9, -3), at(x + .5, y + .9, -3), at(x + .6, y + 1, 7), at(x - .6, y + 1, 7));
    quad(g, shade(c, .55), at(x + .5, y + .9, -3), at(x + .4, y - 1, -3), at(x + .5, y - 1.2, 9), at(x + .6, y + 1, 7));
    quad(g, c, at(x - .6, y + 1, 7), at(x + .6, y + 1, 7), at(x + .5, y - 1.2, 9), at(x - .5, y - 1.2, 9));
    quad(g, 0xf4f1e8, at(x - .3, y + .5, 7), at(x + .3, y + .5, 7), at(x + .3, y + .5, 22), at(x - .3, y + .5, 22));
    quad(g, 0xcfcabd, at(x + .3, y + .5, 7), at(x + .3, y - .2, 7), at(x + .3, y - .2, 22), at(x + .3, y + .5, 22));
    quad(g, 0xb5483a, at(x - .35, y + .55, 22), at(x + .35, y + .55, 22), at(x + .35, y - .25, 22), at(x - .35, y - .25, 22));
    g.zIndex = x + y; things.addChild(g);
  }
  const bench = new Graphics(), [bx, by] = at(24, 18);
  bench.rect(bx - 12, by - 8, 24, 4).fill(0x8a6242).rect(bx - 10, by - 4, 3, 5).rect(bx + 7, by - 4, 3, 5).fill(0x54402f);
  bench.zIndex = 42; things.addChild(bench);
}

/** 정자, 장독대, 장승, 생선 말리는 덕, 방파제와 하얀 등대. 보기만 하는 것이라 길과 규칙에는 닿지 않는다 */
function drawScenery() {
  const put = (z, draw) => { const g = new Graphics(); draw(g); g.zIndex = z; things.addChild(g); };
  put(54.5, (g) => { // 정자
    const x0 = 19.6, x1 = 21.4, y0 = 33.1, y1 = 34.9;
    quad(g, 0x8f8a80, at(x0, y1), at(x1, y1), at(x1, y1, 6), at(x0, y1, 6)); quad(g, 0x77736a, at(x1, y1), at(x1, y0), at(x1, y0, 6), at(x1, y1, 6));
    quad(g, 0xb58a5c, at(x0, y0, 6), at(x1, y0, 6), at(x1, y1, 6), at(x0, y1, 6));
    for (const [x, y] of [[x0 + .1, y0 + .1], [x1 - .1, y0 + .1], [x0 + .1, y1 - .1], [x1 - .1, y1 - .1]]) { const [sx, sy] = at(x, y, 6); g.rect(sx - 2, sy - 30, 5, 30).fill(0x9c4335); }
    quad(g, 0x3f7f6d, at(x0, y1, 36), at(x1, y1, 36), at(x1, y1, 32), at(x0, y1, 32)); quad(g, 0x34695b, at(x1, y1, 36), at(x1, y0, 36), at(x1, y0, 32), at(x1, y1, 32));
    tileRoof(g, x0, x1, y0, y1, 37, 62);
  });
  put(33.2, (g) => { // 장독대
    quad(g, 0xa8a297, at(10.1, 22.1, 3), at(11.3, 22.1, 3), at(11.3, 23.4, 3), at(10.1, 23.4, 3));
    for (const [x, y, r] of [[10.4, 22.4, 7], [10.95, 22.45, 6], [10.4, 22.95, 6], [10.95, 23.05, 8]]) { const [sx, sy] = at(x, y, 3); g.ellipse(sx, sy - r, r, r * 1.05).fill(0x6b3f2c).ellipse(sx - r * .3, sy - r * 1.2, r * .3, r * .5).fill(0x8f5a3f).ellipse(sx, sy - r * 1.95, r * .75, r * .32).fill(0x4e2d20); }
  });
  for (const [x, y, c] of [[19.1, 15.5, 0xa8744a], [21, 15.5, 0x96643f]]) put(x + y, (g) => { // 장승
    const [sx, sy] = at(x, y); g.ellipse(sx, sy, 8, 4).fill({ color: 0x1d2a22, alpha: .25 }).rect(sx - 5, sy - 36, 10, 36).fill(c).rect(sx + 2, sy - 36, 3, 36).fill(shade(c, .8)).rect(sx - 8, sy - 40, 16, 5).fill(0x3a3330)
      .rect(sx - 4, sy - 32, 3, 3).rect(sx + 1, sy - 32, 3, 3).fill(0xf6f1e2).rect(sx - 1, sy - 29, 2, 4).fill(shade(c, .65)).rect(sx - 4, sy - 23, 8, 3).fill(0xb23a2e);
  });
  for (const [x, y] of [[26.4, 35], [26.4, 36]]) put(x + y, (g) => { // 생선 말리는 덕
    const [ax, ay] = at(x - .8, y), [bx, by] = at(x + .8, y); g.rect(ax - 1, ay - 22, 3, 22).rect(bx - 1, by - 22, 3, 22).fill(0x7a5c3e).moveTo(ax, ay - 20).lineTo(bx, by - 20).stroke({ width: 2, color: 0x5e4836 });
    for (let i = 1; i < 7; i++) { const f = i / 7, sx = ax + (bx - ax) * f, sy = ay + (by - ay) * f - 19; g.poly([sx - 3, sy, sx + 3, sy, sx + 2, sy + 9, sx, sy + 12, sx - 2, sy + 9]).fill(i % 2 ? 0xe3d3bd : 0xcfdadd); }
  });
  put(67, (g) => { // 방파제와 테트라포드
    const x0 = 34.6, x1 = 40.6, y0 = 34.5, y1 = 35.5;
    for (let i = 0; i < 13; i++) { const [sx, sy] = at(x0 + .3 + i * .48, y1 + .35 + (i % 2) * .18, -2); g.poly([sx - 9, sy + 3, sx - 2, sy - 4, sx, sy - 12, sx + 3, sy - 4, sx + 10, sy + 2, sx + 2, sy + 1, sx - 1, sy + 6]).fill(i % 2 ? 0xa9adac : 0x959a9a); }
    quad(g, 0x8b8f8e, at(x0, y1, -4), at(x1, y1, -4), at(x1, y1, 8), at(x0, y1, 8)); quad(g, 0x777c7c, at(x1, y1, -4), at(x1, y0, -4), at(x1, y0, 8), at(x1, y1, 8)); quad(g, 0xc3c4bd, at(x0, y0, 8), at(x1, y0, 8), at(x1, y1, 8), at(x0, y1, 8));
    const [sx, sy] = at(40, 35, 8); tower(g, sx, sy, [0xf4f1e8, 0xf4f1e8, 0xf4f1e8], 0xf4f1e8, .72);
    const lamp = new Graphics(); lamp.circle(sx, sy - 70, 16).fill({ color: 0xffe9a8, alpha: .25 }).rect(sx - 6, sy - 76, 12, 12).fill(0xffe9a8); lit.addChild(lamp);
  });
}
/** 등대의 몸통. 아래에서 위로 세 띠 */
function tower(g, sx, sy, colors, cap, k = 1) {
  g.ellipse(sx, sy, 25 * k, 12 * k).fill(0x9b958a);
  const band = (z0, z1, w0, w1, c) => { [z0, z1, w0, w1] = [z0 * k, z1 * k, w0 * k, w1 * k];
    g.poly([sx - w0, sy - z0, sx, sy - z0 + w0 * .45, sx + w0, sy - z0, sx + w1, sy - z1, sx, sy - z1 + w1 * .45, sx - w1, sy - z1]).fill(c);
    g.poly([sx + w0 * .2, sy - z0 + w0 * .36, sx + w0, sy - z0, sx + w1, sy - z1, sx + w1 * .2, sy - z1 + w1 * .36]).fill(shade(c, .82));
  };
  band(0, 32, 18, 16, colors[0]); band(32, 56, 16, 14, colors[1]); band(56, 88, 14, 12, colors[2]);
  g.rect(sx - 15 * k, sy - 90 * k, 30 * k, 4 * k).fill(0x4a5058).rect(sx - 8 * k, sy - 106 * k, 16 * k, 17 * k).fill(0x6d8590);
  g.poly([sx - 11 * k, sy - 106 * k, sx + 11 * k, sy - 106 * k, sx, sy - 118 * k]).fill(cap).rect(sx - 3 * k, sy - 14 * k, 7 * k, 16 * k).fill(0x6a4a35);
}

/** 등대는 탑이라 따로 그린다. 청사포처럼 마을 쪽은 빨간 등대, 방파제 끝은 하얀 등대다 */
const beam = new Graphics();
function drawLighthouse(b) {
  const g = new Graphics(), glow = new Graphics(), [sx, sy] = at(b.x, b.y), top = 118;
  tower(g, sx, sy, [0xc8463a, 0xf2eee4, 0xc8463a], 0xc8463a);
  glow.rect(sx - 8, sy - 106, 16, 17).fill(0xffe9a8);
  beam.position.set(sx, sy - 98);
  g.zIndex = b.x + b.y;
  things.addChild(g); lit.addChild(glow, beam);
  return { ...b, z: g.zIndex, top: top + 6, glow, g };
}

let houses = map.buildings.filter((b) => !b.project).map((b) => (b.kind === 'lighthouse' ? drawLighthouse(b) : drawBuilding(b)));
drawProps();
drawScenery();

/** 공터의 말뚝과 줄. 짓는 중이면 나무 뼈대가 시간만큼 올라간다 */
function drawLot(b, done) {
  const g = new Graphics(), x0 = b.x - .4, x1 = b.x + b.w - .6, y0 = b.y - .4, y1 = b.y + b.h - .6, post = (x, y, z, c = 0xa8784d) => { const [sx, sy] = at(x, y); g.rect(sx - 1.5, sy - z, 3, z).fill(c); };
  quad(g, done === null ? 0xb7a077 : 0xa58a63, at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1));
  if (done === null) { for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) post(x, y, 12); }
  else {
    const top = 26 * b.floors + 4, z = 10 + (top - 10) * done;
    for (let x = x0; x <= x1 + .01; x += (x1 - x0) / 3) for (const y of [y0, y1]) post(x, y, z, 0xc79a65);
    for (let h = 10; h <= z; h += 13) { quad(g, 0xb58752, at(x0, y1, h), at(x1, y1, h), at(x1, y1, h - 3), at(x0, y1, h - 3)); quad(g, 0x9b7044, at(x1, y1, h), at(x1, y0, h), at(x1, y0, h - 3), at(x1, y1, h - 3)); }
  }
  g.zIndex = b.x + (b.w - 1) / 2 + b.y + (b.h - 1) / 2; things.addChild(g);
  return g;
}
/** 밭을 두른 울타리. 짓는 중에는 말뚝만 선다 */
function drawFence(half) {
  const list = [], x0 = 3.5, x1 = 12.5, y0 = 25.5, y1 = 33.5;
  const run = (ax, ay, bx, by, n) => { for (let i = 0; i < n; i++) {
    const g = new Graphics(), a = [ax + (bx - ax) * i / n, ay + (by - ay) * i / n], b = [ax + (bx - ax) * (i + 1) / n, ay + (by - ay) * (i + 1) / n], [sx, sy] = at(...a);
    if (!half) for (const z of [6, 12]) quad(g, 0xc9ab7c, at(...a, z), at(...b, z), at(...b, z - 3), at(...a, z - 3));
    g.rect(sx - 1.5, sy - 15, 3, 15).fill(0x8a6242);
    g.zIndex = (a[0] + a[1] + b[0] + b[1]) / 2; things.addChild(g); list.push(g);
  } };
  run(x0, y0, x1, y0, 9); run(x0, y0, x0, y1, 8); run(x1, y0, x1, y1, 8); run(x0, y1, x1, y1, 9);
  return list;
}
/** 기억의 언덕. 떠나보낸 사람마다 작은 돌이 하나씩 선다 */
function drawGraves(n) {
  const spot = map.places.graves, list = [];
  for (let i = -1; i < Math.min(n, 24); i++) {
    const g = new Graphics(), x = i < 0 ? spot.x - .9 : spot.x - .6 + (i % 4) * .5, y = i < 0 ? spot.y - 1 : spot.y - .5 - Math.floor(i / 4) * .5, [sx, sy] = at(x, y);
    if (i < 0) g.rect(sx - 2, sy - 22, 4, 22).fill(0x6b4a32).ellipse(sx, sy - 30, 17, 13).fill(0xd9a3b0).ellipse(sx - 5, sy - 34, 9, 7).fill(0xe8bfc8);
    else g.ellipse(sx, sy, 6, 3).fill({ color: 0x141c26, alpha: .25 }).roundRect(sx - 4, sy - 11, 8, 11, 3).fill(0xa9adb0).rect(sx - 4, sy - 3, 8, 3).fill(0x868b8f);
    g.zIndex = x + y; things.addChild(g); list.push(g);
  }
  return list;
}
/** 불에 타고 남은 자리: 그을린 바닥과 기둥 몇 개 */
function drawAsh(b) {
  const g = new Graphics(), x0 = b.x - .42, x1 = b.x + b.w - .58, y0 = b.y - .42, y1 = b.y + b.h - .58;
  quad(g, 0x37322e, at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1));
  for (const [x, y, z] of [[x0, y1, 22], [x1, y1, 14], [x1, y0, 26], [x0, y0, 10], [(x0 + x1) / 2, y1, 8]]) { const [sx, sy] = at(x, y); g.rect(sx - 2, sy - z, 4, z).fill(0x1f1b18); }
  const [mx, my] = at((x0 + x1) / 2, (y0 + y1) / 2); g.ellipse(mx, my, 14, 6).fill(0x5a544e).ellipse(mx - 6, my - 2, 6, 3).fill(0x77706a);
  g.zIndex = b.z; things.addChild(g); return g;
}
/** 지금 겪는 시련을 시계 아래에 한 줄로, 불은 지도에 */
let flame = null;
function showWoe(x) {
  const say = !x ? [] : [x.fire && `${x.fire.name}에 불이 났습니다`, x.plague && `${x.plague.name}이 도는 중, 앓는 사람 ${x.plague.ill}명${x.plague.dead ? `, 세상을 떠난 사람 ${x.plague.dead}명` : ''}`.replace(/([가-힣])이 도는/, (m, c) => ((c.charCodeAt(0) - 44032) % 28 ? m : `${c}가 도는`)), x.blight && `흉년, ${x.blight}`, ...x.feuds.map(([a, b]) => `${a}, ${b} 사이가 끊김`)].filter(Boolean), el = $('woe'), text = say.join('. ');
  if (el.textContent !== text) el.textContent = text; el.hidden = !text;
  const place = x?.fire?.place ?? null; if ((flame?.place ?? null) === place) return;
  flame?.g.destroy(); flame = null; const b = place && houses.find((h) => h.id === place); if (!b) return;
  const g = new Graphics(), [sx, sy] = at(b.x + (b.w - 1) / 2, b.y + (b.h - 1) / 2);
  for (const [dx, dy, r, c] of [[-14, -30, 15, 0xd9542b], [10, -36, 17, 0xd9542b], [-4, -48, 14, 0xe98a35], [12, -30, 9, 0xf6c65a], [-10, -26, 8, 0xf6c65a]]) g.poly([sx + dx - r, sy + dy, sx + dx, sy + dy - r * 2.1, sx + dx + r, sy + dy, sx + dx, sy + dy + r * .6]).fill(c);
  for (let i = 0; i < 4; i++) g.circle(sx + 6 * i - 8, sy - 74 - i * 13, 9 + i * 2).fill({ color: 0x3a3a3d, alpha: .5 - i * .09 });
  g.zIndex = b.z + 5; things.addChild(g); flame = { g, place };
}
/** 주민이 투표로 세운 것. 자리마다 작은 돌받침과 깃발 하나 */
function drawThings(list) {
  return list.filter((x) => map.places[x.place]).map((x, i) => {
    const spot = map.places[x.place], g = new Graphics(), px = spot.x + 1.3 + (i % 3) * .7, py = spot.y - .8 - Math.floor(i / 3) * .6, [sx, sy] = at(px, py), hue = [0xc9695a, 0x6a92b8, 0xd3a748, 0x7fa66f][i % 4];
    g.ellipse(0, 0, 10, 5).fill({ color: 0x141c26, alpha: .25 }).rect(-7, -6, 14, 6).fill(0x8f9296).rect(-7, -8, 14, 3).fill(0xb9bcbf).rect(-1, -30, 2, 23).fill(0x5d4632).poly([1, -30, 13, -26, 1, -21]).fill(hue);
    g.position.set(sx, sy); g.scale.set(1.5);
    g.zIndex = px + py; things.addChild(g); return g;
  });
}
let raised = [], townKey = '';
/** 지은 것이 바뀌었을 때만 다시 그린다 */
function syncTown(next) {
  const work = next.plan?.state === 'building' ? next.plan : null, key = `${next.built}|${next.things.map((x) => x.place)}|${next.burnt}|${next.gone.length}|${work ? `${work.id}:${Math.floor((work.hours / Math.max(1, work.of)) * 6)}` : ''}`;
  if (key === townKey) { town = next; return false; }
  town = next; townKey = key;
  for (const g of raised) g.destroy({ children: true });
  raised = [];
  for (const b of houses.filter((x) => x.project)) { b.g.destroy(); b.glow.destroy(); placeLabels.splice(placeLabels.findIndex((l) => l.b === b), 1)[0].el.remove(); }
  houses = houses.filter((b) => !b.project);
  for (const b of map.buildings.filter((x) => x.project)) {
    if (has(b.project)) { const h = drawBuilding(b); houses.push(h); placeLabels.push(labelOf(h)); }
    else if (has('bridge')) raised.push(drawLot(b, work?.id === b.project ? work.hours / work.of : null));
  }
  raised.push(...drawGraves(next.gone.filter((g) => g.how === 'passed').length));
  raised.push(...drawThings(next.things));
  for (const h of houses) { const gone = next.burnt.includes(h.id); h.g.visible = h.glow.visible = !gone; if (gone) raised.push(drawAsh(h)); }
  if (has('fence') || work?.id === 'fence') raised.push(...drawFence(!has('fence')));
  return true;
}

// ── 주민 ──────────────────────────────────────────────
const label = (cls, text) => { const s = document.createElement('span'); s.className = cls; s.textContent = text; $('labels').append(s); return s; };
const cast = new Map(map.residents.map((r) => [r.id, r]));
const people = new Map();
/** 아이는 나이만큼 작다 */
const sizeOf = (age) => (age === undefined || age >= 18 ? 1 : age < 3 ? .5 : .55 + (age - 3) * .03);
/** 흰머리가 생기거나 키가 크면 다시 그린다 */
const lookOf = (age) => (age >= 62 ? 'old' : age >= 52 ? 'grey' : age >= 18 ? 'adult' : `child${age}`);
/** 사람 하나의 그림과 우산, 배 */
function figure(r) {
  const g = new Graphics(), num = (c) => parseInt(c.slice(1), 16);
  r = { ...r, hair: hairOf(r) };
  g.ellipse(0, 0, 8, 4).fill({ color: 0x141c26, alpha: .3 });
  g.rect(-4, -8, 3, 8).rect(1, -8, 3, 8).fill(0x39404c);
  g.rect(-6, -20, 12, 13).fill(num(r.color));
  g.rect(-5, -30, 10, 10).fill(0xf0cba8);
  g.rect(-6, -33, 12, 6).rect(-6, -30, 3, 7).fill(num(r.hair));
  const umbrella = new Graphics();
  umbrella.poly([-15, -34, 15, -34, 9, -43, -9, -43]).fill(shade(num(r.color), 1.15)).rect(-1, -34, 2, 14).fill(0x4a4038);
  g.addChild(umbrella);
  const boat = new Graphics();
  boat.poly([-20, -4, 20, -4, 13, 7, -13, 7]).fill(0x8a5f3c).poly([-20, -4, 20, -4, 17, 0, -17, 0]).fill(0xb58752); boat.visible = false;
  g.addChildAt(boat, 0);
  g.scale.set(sizeOf(r.age));
  return { g, umbrella, boat };
}
const hairOf = (r) => (r.age >= 62 ? '#d5d2cc' : r.age >= 52 ? '#8d8984' : r.hair);
/** 마을에 온 사람을 화면에 올린다 */
function enter(r) {
  const { g, umbrella, boat } = figure(r); r = { ...r, hair: hairOf(r) };
  things.addChild(g);
  const v = { ...r, g, umbrella, boat, el: label('who', r.name), doing: null, li: null, from: null, to: null };
  people.set(r.id, v);
  if (r.id === 'you') return v;

  const li = document.createElement('li');
  li.innerHTML = '<button><span class="name"></span><em class="ill"></em><span class="doing"></span></button>'; li.firstChild.prepend(face(v));
  const q = (sel) => li.querySelector(sel);
  q('.name').textContent = r.name;
  const job = document.createElement('small'); q('.name').append(job); v.jobText = job;
  q('button').onclick = () => follow(r.id);
  $('list').insertBefore(li, $('list').querySelector('.house'));
  v.li = li; v.doing = q('.doing'); v.sick = q('.ill');
  return v;
}
function leave(id) {
  const v = people.get(id);
  if (!v) return;
  v.g.destroy({ children: true }); v.el.remove(); v.li?.remove(); people.delete(id); shown.delete(id);
  if (followed === id) followed = null;
}
/** 떠난 사람들. 지도에서는 사라져도 이름은 남는다 */
const goneBox = document.createElement('li'); goneBox.className = 'gone'; goneBox.hidden = true;
let goneKey = '';
function goneList(gone) {
  const key = gone.map((g) => g.id + g.how).join();
  if (key === goneKey) return;
  goneKey = key; goneBox.hidden = !gone.length;
  goneBox.replaceChildren(make('h3', '', '떠나보낸 사람들'), ...gone.map((g) => { const d = local_date(g.at), b = make('button', 'row'); b.append(make('span', '', personName(g.id)), make('span', 'dim', `${g.how === 'passed' ? `${g.age}살, 세상을 떠남` : g.how === 'moved' ? '바깥땅으로 옮겨 감' : '마을을 떠남'} ${d.getUTCFullYear()}. ${d.getUTCMonth() + 1}. ${d.getUTCDate()}.`)); b.onclick = async () => { const box = goneBox.querySelector(`[data-of="${g.id}"]`); if (box) { box.remove(); return; } const [e] = await get(`/api/events?seq=${g.seq}`); if (!e) return; const ol = make('ol', 'events'); ol.dataset.of = g.id; ol.append(eventItem(e)); if (isRegion(e.place)) { const li = make('li'), go = make('button', 'link visit', '그곳에 가 보기'); go.onclick = () => flyTo(e.place); li.append(go); ol.append(li); } b.after(ol); }; return b; }));
  if (!goneBox.isConnected) $('list').append(goneBox);
}
const labelOf = (b) => {
  const el = label('place open', b.name);
  el.onpointerdown = (e) => { if (visit.active) return; e.stopPropagation(); if (b.id === HOUSE) openHouse(); else openRoom(b); };
  return { b, el };
};
const placeLabels = houses.map(labelOf);

const HOUSE = 'empty-1';

// ── 카메라 ────────────────────────────────────────────
const cam = { x: 0, y: 0, zoom: 1, tx: null, ty: null };
let followed = null;
/** 옆 패널을 뺀 지도의 넓이 */
const panel = () => (innerWidth > 720 ? { w: innerWidth - (document.body.classList.contains('folded') ? 0 : 388), h: innerHeight } : { w: innerWidth, h: innerHeight * .54 });
function home() {
  cam.tx = null;
  // 강을 건너면 넓어진 마을이 함께 보이게 물러선다
  const wide = has('bridge');
  [cam.x, cam.y] = wide ? iso(33, 21) : iso(23, 23);
  const v = panel();
  cam.zoom = Math.min(2, Math.max(.4, Math.min(v.w / (wide ? 2500 : 1500), v.h / (wide ? 1350 : 1000))));
}
home();
/** 주민을 골라 따라간다. 지도를 끌면 따라가기만 멈추고 상세 정보는 남는다. */
let selected = null, houseBox = null, room = null;
const listing = (on) => { $('list').hidden = $('folk').hidden = !on; $('detail').hidden = on; };
function follow(id) {
  selected = followed = id; houseBox = null; room = null;
  if (id && cam.zoom < 1.4) cam.zoom = 1.6;
  listing(id === null);
  if (id) { open('people'); buildDetail(); } else home();
}
const release = () => { followed = null; };
/** 사건이 일어난 곳을 지도에서 보여 준다 */
let pinned = null;
function flyTo(place) {
  if (isRegion(place)) { void visitRegion(place); return; }
  const p = map.places[place];
  if (!p) return;
  release();
  [cam.tx, cam.ty] = iso(p.x, p.y);
  if (cam.zoom < 1.2) cam.zoom = 1.4;
  pinned = { place, until: performance.now() + 4000 };
}
const stage = $('stage');
const pointers = new Map();
stage.onpointerdown = (e) => { stage.setPointerCapture(e.pointerId); pointers.set(e.pointerId, e); stage.classList.add('drag'); };
stage.onpointermove = (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  if (pointers.size === 2) {
    const other = [...pointers.values()].find((p) => p.pointerId !== e.pointerId);
    const d = (p) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
    zoomBy(d(e) / Math.max(1, d(prev)), (e.clientX + other.clientX) / 2, (e.clientY + other.clientY) / 2);
  } else {
    release(); cam.tx = null;
    cam.x -= (e.clientX - prev.clientX) / cam.zoom;
    cam.y -= (e.clientY - prev.clientY) / cam.zoom;
  }
  pointers.set(e.pointerId, e);
};
stage.addEventListener('pointerdown', (e) => { stage.start = [e.clientX, e.clientY]; });
stage.addEventListener('pointerup', (e) => {
  // 끌지 않고 누르기만 했으면 그 자리의 주민이나 동물을 고른다
  if (!stage.start || Math.hypot(e.clientX - stage.start[0], e.clientY - stage.start[1]) > 5 || clock === null) return;
  const v = panel(), wx = (e.clientX - v.w / 2) / cam.zoom + cam.x, wy = (e.clientY - v.h / 2) / cam.zoom + cam.y;
  const who = [...people.values()].filter((p) => p.id !== 'you' && p.g.visible && Math.abs(p.g.x - wx) < 12 && wy < p.g.y + 4 && wy > p.g.y - 40)[0];
  const b = [...houses].sort((m, n) => n.z - m.z).find((h) => {
    const [sx, sy] = iso(h.x + (h.w - 1) / 2, h.y + (h.h - 1) / 2);
    return Math.abs(wx - sx) < (h.w + h.h) * TW * .42 && wy < sy + (h.w + h.h) * TH * .4 && wy > sy - h.top;
  });
  if (visit.active) {
    if (who) { visit.talk(who.id); return; }
    const x = Math.round((wx / TW + wy / TH) / 2), y = Math.round((wy / TH - wx / TW) / 2);
    const spot = b?.id ?? Object.values(map.places).find((p) => p.outdoor && !p.id.startsWith('lot-') && Math.abs(p.x - x) + Math.abs(p.y - y) <= 1)?.id;
    followed = 'you'; visit.tap(spot, x, y); return;
  }
  if (who) { follow(who.id); return; }
  const settler = far.hit(wx, wy);
  if (settler) { open('atlas'); view('land'); void lands.open(settler.region.id, settler.id); return; }
  const beast = mode === 'live' && eco.hit(wx, wy);
  if (beast) { eco.openAnimal(beast); return; }
  if (b && cam.zoom > .8) { if (b.id === HOUSE) openHouse(); else openRoom(b); }
});
stage.onpointerup = stage.onpointercancel = (e) => { pointers.delete(e.pointerId); if (!pointers.size) stage.classList.remove('drag'); };
/** 손가락이나 포인터가 가리키는 곳을 가운데로 당기고 민다. 멀리서는 온 세계가 한눈에 든다 */
const zoomBy = (f, x, y) => { const was = cam.zoom, v = panel(); cam.zoom = Math.min(4, Math.max(farthest(), cam.zoom * f)); if (x !== undefined && !followed && cam.tx === null) { const k = 1 / was - 1 / cam.zoom; cam.x += (x - v.w / 2) * k; cam.y += (y - v.h / 2) * k; } };
/** 가 본 땅의 네 귀퉁이 */
const bounds = () => { let b = [Infinity, Infinity, -Infinity, -Infinity]; for (const s of far.sheets) b = [Math.min(b[0], (s.x0 - s.y0 - s.h) * TW), Math.min(b[1], (s.x0 + s.y0) * TH), Math.max(b[2], (s.x0 + s.w - s.y0) * TW), Math.max(b[3], (s.x0 + s.w + s.y0 + s.h) * TH)]; return b; };
const farthest = () => { const b = bounds(), v = panel(); return b[0] === Infinity ? .35 : Math.max(.09, Math.min(.35, v.w / (b[2] - b[0]), v.h / (b[3] - b[1]))); };
stage.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); }, { passive: false });

// ── 서버에서 오는 상태 ─────────────────────────────────
let clock = null, sun = null, season = null, source = null, received = 0, interval = 1000;
let before = null; // 바로 앞에 받은 시각
const shown = new Map();
const two = (n) => String(n).padStart(2, '0');
const local_date = (unix) => new Date((unix + 32400) * 1000);
const hm = (unix) => { const d = local_date(unix); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; };
/** 집의 이름은 지금 사는 사람을 따른다. 아무도 살지 않으면 빈집이다 */
const placeName = (id) => {
  const name = map.places[id]?.name ?? '';
  if (!live || !id?.startsWith('home-') || !name.endsWith('의 집')) return name;
  const who = live.people.find((p) => p.home === id);
  return who ? `${personName(who.id)}의 집` : '빈집';
};
const shutAt = (id) => live?.shop.shut[id] != null;
let guest = null;
const personName = (id) => (id === 'you' ? guest?.name ?? '나그네' : cast.get(id)?.name ?? id);
const won = (n) => `${(Math.round(n) * 10).toLocaleString('ko-KR')}원`; // 마을은 10원 단위로 셈한다
/** 받침에 맞는 '로/으로' */
const toward = (word) => { const k = (word.charCodeAt(word.length - 1) - 0xac00) % 28; return word + (k === 0 || k === 8 ? '로' : '으로'); };
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const get = async (path) => (await fetch(path)).json();
const doingOf = (p) => (p.away ? '먼 길을 떠나 마을에 없음' : p.goal ? `${toward(placeName(p.goal))} 가는 중 (${p.activity})` : `${placeName(p.place)}, ${p.activity}`);

// ── 사건과 이유 ────────────────────────────────────────
let mode = 'live', latest = 0;
/** 이번 접속에서 받은 사건. 미리보기의 사건은 서버에 저장되지 않으므로 여기서만 찾을 수 있다. */
let local = new Map(), branchedAt = Infinity;
const QUIET = new Set(['ballot', 'depart', 'arrive', 'activity', 'deliver', 'meal', 'born', 'died', 'census', 'market', 'visitors', 'chat']);

async function whyOf(e) {
  if (mode === 'live') return get(`/api/why?seq=${e.seq}`);
  const chain = [];
  for (let cur = e; cur;) {
    chain.push(cur);
    if (cur.cause === null) break;
    if (cur.cause <= branchedAt) { chain.push(...(await get(`/api/why?seq=${cur.cause}`)).chain); break; }
    cur = local.get(cur.cause);
  }
  return { chain, effects: [...local.values()].filter((x) => x.cause === e.seq) };
}

const MOOD = { warm: '가까워짐', plain: '평범함', cold: '서먹함', quarrel: '다툼', makeup: '화해' };
/** LLM이 쓴 대화나 일기 */
function writingBox(w) {
  if (w.kind === 'diary') return make('p', 'diary', w.body.text);
  const box = make('div', 'talk');
  for (const l of w.body.lines) { const p = make('p'), n = make('strong', '', personName(l.who)); n.style.color = `color-mix(in srgb, ${people.get(l.who)?.color ?? cast.get(l.who)?.color ?? '#f2c46d'} 55%, white)`; p.append(n, ' ', l.text); box.append(p); }
  box.append(make('p', 'dim', `분위기: ${MOOD[w.body.mood]}`));
  return box;
}
/** 글은 사건보다 조금 늦게 도착한다 */
function attach(li, w) {
  if (!w || li.querySelector('.has')) return;
  li.querySelector('button').append(make('span', 'reason has', w.kind === 'diary' ? '일기 읽기' : `“${w.body.lines[0].text}”`));
}

function eventItem(e) {
  const li = make('li'), b = make('button');
  li.dataset.seq = e.seq;
  b.setAttribute('aria-expanded', 'false');
  b.append(make('time', '', hm(e.at)), make('span', 'text', e.text));
  if (e.reason) b.append(make('span', 'reason', e.data?.thought ? `“${e.reason}”` : e.reason));
  li.append(b); attach(li, e.writing);
  b.onclick = async () => {
    if (li.querySelector('.why')) { li.querySelector('.why').remove(); b.setAttribute('aria-expanded', 'false'); return; }
    if (e.place) flyTo(e.place);
    const { chain, effects } = await whyOf(e), box = make('div', 'why');
    if (e.writing) box.append(writingBox(e.writing));
    const line = (title, x) => { const p = make('p'); p.append(make('strong', '', title), ` ${hm(x.at)} ${x.text}${x.reason ? ` (${x.reason})` : ''}`); box.append(p); };
    for (const x of chain.slice(1)) line('앞선 일', x);
    for (const x of effects) line('이어진 일', x);
    const beast = isAnimal(e.actor) ? e.actor : e.data?.animal;
    if (beast && mode === 'live') { const go = make('button', 'link', `${animalName(beast)} 보기`); go.onclick = () => eco.openAnimal(beast); box.append(go); }
    if (!box.children.length) box.append(make('p', 'dim', '이 일과 이어진 다른 기록이 없습니다.'));
    li.querySelector('.why')?.remove();
    li.append(box); b.setAttribute('aria-expanded', 'true');
  };
  return li;
}

// ── 주민 상세 ──────────────────────────────────────────
let parts = null;
/** 상세에서 보던 갈래. 다른 주민으로 넘어가도 같은 갈래를 연다 */
let page = 'now';
async function buildDetail() {
  const v = people.get(selected), box = $('detail');
  box.replaceChildren();
  const back = make('button', 'back', '← 주민 목록'); back.onclick = () => follow(null);
  const h = make('h2'); h.append(face(v), v.name, make('small', '', v.state ? `${v.state.age}살, ${v.state.job}` : ''));
  const now = make('p'), why = make('p', 'dim'), needs = make('div', 'needs');
  const bars = ['배고픔', '피로', '지루함', '외로움'].map((n) => { const bar = make('div', 'bar'), i = make('i'); bar.append(i); needs.append(make('span', '', n), bar); return i; });
  const aim = make('div', 'aim'), wish = make('p'), kin = make('p'), purse = make('p', 'dim'), bar = make('div', 'bar money'), fill = make('i'), dates = make('div'), friends = make('div'), today = make('ol', 'events'), diary = make('div'), memory = make('ol', 'events');
  const inside = make('div', 'room'), album = make('div');
  bar.append(fill);
  const pages = { now: make('div'), mind: make('div'), today: make('div') }, tabs = make('div', 'chips');
  pages.now.append(inside, make('h3', '', '지금 상태'), needs, make('h3', '', '스스로 세운 목표'), aim, ...(v.state?.age >= 18 ? [make('h3', '', '모으는 돈'), wish, bar, purse] : []), make('h3', '', '약속'), dates, make('h3', '', '가까운 사람'), friends);
  pages.mind.append(make('h3', '', '일기'), diary, make('h3', '', '떠오르는 기억'), memory, album); pages.today.append(today);
  tabs.append(...[['now', '지금'], ['mind', '일기와 기억'], ['today', '오늘 한 일']].map(([k, name]) => { const b = make('button', '', name); b.dataset.page = k; b.onclick = () => turnTo(k); return b; }));
  const turnTo = (k) => { page = k; for (const [x, el] of Object.entries(pages)) el.hidden = x !== k; for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.page === k)); };
  box.append(back, h, now, why, kin, tabs, ...Object.values(pages)); turnTo(page);
  const mine = parts = { id: v.id, now, why, kin, bars, aim, wish, purse, fill, dates, friends, today, diary, memory, inside, seen: '', last: 0 };
  updateDetail(); showMind(mine);
  if (/사진가|화가/.test(v.state?.job ?? '')) void get(`/api/pictures?who=${v.id}`).then((list) => { if (parts === mine) album.replaceChildren(make('h3', '', v.state.job === '사진가' ? '사진첩' : '그림첩'), albumOf(list)); });
  const past = mode === 'live' ? await get(`/api/person?id=${v.id}`) : [...local.values()].filter((e) => e.actor === v.id || e.other === v.id);
  if (parts === mine) addToday(past);
}
/** 일기와 기억은 실제 마을에만 쌓인다 */
async function showMind(mine) {
  const { diaries, memories } = await get(`/api/mind?id=${mine.id}`);
  if (parts !== mine) return;
  let at = 0;
  const show = () => {
    const d = diaries[at];
    if (!d) { mine.diary.replaceChildren(make('p', 'dim', '아직 쓴 일기가 없습니다. 잠들 때 씁니다.')); return; }
    const day = local_date(d.at - 3 * 3600), turn = make('div', 'turn');
    const go = (text, to) => { const b = make('button', 'dim', text); b.disabled = !diaries[to]; b.onclick = () => { at = to; show(); }; return b; };
    turn.append(go('← 전날', at + 1), make('span', 'dim', `${day.getUTCMonth() + 1}월 ${day.getUTCDate()}일`), go('다음 날 →', at - 1));
    mine.diary.replaceChildren(make('p', 'diary', d.body.text), turn);
  };
  show();
  mine.memory.replaceChildren(...(memories.length ? memories.map((m) => {
    const li = make('li'), b = make('button'), d = local_date(m.at);
    b.append(make('time', '', `${d.getUTCMonth() + 1}/${d.getUTCDate()}`), make('span', 'text', m.text));
    b.onclick = async () => {
      if (li.querySelector('ol')) { li.querySelector('ol').remove(); return; }
      const box = make('ol', 'events why'); box.append(...(await get(`/api/events?seq=${m.seq}`)).map(eventItem));
      if (!li.querySelector('ol')) li.append(box);
    };
    li.append(b);
    return li;
  }) : [make('li', 'dim', '아직 기억에 남은 일이 없습니다.')]));
}

function addToday(events) {
  if (!parts) return;
  for (const e of events) {
    if ((e.actor !== parts.id && e.other !== parts.id) || e.seq <= parts.last) continue;
    parts.last = e.seq;
    if (e.type !== 'depart') parts.today.prepend(eventItem(e));
  }
  while (parts.today.children.length > 80) parts.today.lastChild.remove();
}
function updateDetail() {
  if (!parts || !selected) return;
  const p = people.get(selected).state;
  if (!p) return;
  parts.now.textContent = doingOf(p);
  const b = p.inside && map.buildings.find((x) => x.id === p.place), key = b ? roomKey(b) : '';
  if (key !== parts.seen) { parts.seen = key; parts.inside.replaceChildren(...(b ? [roomOf(b)] : [])); }
  parts.kin.textContent = [p.ill, p.kin && `가족은 ${p.kin}`].filter(Boolean).join('. '); parts.kin.hidden = !parts.kin.textContent;
  parts.why.textContent = p.reason ? `이유: ${p.reason}` : '';
  p.needs.forEach((n, i) => { parts.bars[i].style.width = `${n}%`; parts.bars[i].className = n >= 70 ? 'high' : ''; });
  showAim(p);
  const saved = Math.max(0, p.money - p.rent);
  parts.wish.textContent = `${p.wish.kind === 'goal' ? '목표를 위한 ' : ''}${p.wish.item} ${won(p.wish.cost)} 중 ${won(Math.min(saved, p.wish.cost))}`;
  parts.purse.textContent = `지갑에 ${won(p.money)}. 집세 ${won(p.rent)}은 남겨 둔다.`;
  parts.fill.style.width = `${Math.min(100, (saved / p.wish.cost) * 100)}%`;
  const rows = (box, items, none) => {
    const key = JSON.stringify(items);
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.replaceChildren(...(items.length ? items.map(([a, b]) => { const d = make('div', 'row'); d.append(make('span', '', a), make('span', 'dim', b)); return d; }) : [make('p', 'dim', none)]));
  };
  rows(parts.dates, p.dates.map((d) => [`${personName(d.with)}, ${placeName(d.place)}`, `${local_day(d.at)} ${hm(d.at)}`]), '잡힌 약속이 없습니다.');
  rows(parts.friends, p.friends.map((f) => [personName(f.id), `${f.tie.includes('부부') ? '배우자, ' : f.tie.includes('사귀') ? '연인, ' : f.tie ? '가족, ' : ''}친밀도 ${Math.round(f.bond)}`]), '아직 가까운 사람이 없습니다.');
}
/** 주민이 직접 쓴 목표와 지금까지, 지난 목표, 주고받을 돈 */
function showAim(p) {
  const key = JSON.stringify([p.aim, p.past, p.skills, p.debts]); if (parts.aim.dataset.key === key) return; parts.aim.dataset.key = key;
  const line = (a, b) => { const d = make('div', 'row'); d.append(make('span', '', a), make('span', 'dim', b)); return d; }, g = p.aim;
  parts.aim.replaceChildren(...(g ? [make('p', 'goal', g.text), make('p', 'dim', [g.why && `“${g.why}”`, `${g.state}.`, g.kind !== 'near' && g.kind !== 'get' && `${g.how}.`, g.helpers.length && `${g.helpers.map(personName).join(', ')}의 도움을 받는 중.`].filter(Boolean).join(' '))] : [make('p', 'dim', p.age < 13 ? '열세 살이 되면 스스로 목표를 세웁니다.' : '아직 마음에 둔 목표가 없습니다. 저녁에 스스로 정합니다.')]),
    ...(p.skills.length ? [line('익힌 것', p.skills.join(', '))] : []), ...p.past.map((x) => line(x.text, x.how === 'achieved' ? '이룸' : '내려놓음')), ...p.debts.map((d) => line(d.mine ? `${personName(d.with)}에게 빌린 돈` : `${personName(d.with)}에게 빌려준 돈`, `${won(d.amount)}, ${local_day(d.due)}까지`)));
}
const local_day = (unix) => { const n = Math.floor((unix + 32400) / 86400) - Math.floor((clock + 32400) / 86400); return n === 0 ? '오늘' : n === 1 ? '내일' : `${local_date(unix).getUTCDate()}일`; };

// ── 맥의 집: 마을이 사는 이 Mac의 상태 ─────────────────
const span = (s) => { const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return d ? `${d}일${h ? ` ${h}시간` : ''}` : h ? `${h}시간 ${m}분` : `${m}분`; };
const size = (b) => (b >= 1e9 ? `${(b / 2 ** 30).toFixed(1)}GB` : b >= 1e6 ? `${Math.round(b / 2 ** 20)}MB` : `${Math.round(b / 1024)}KB`);
const GAP = { stop: '서버를 끔', crash: '갑자기 꺼짐', sleep: 'Mac이 잠듦', stall: '서버가 멈칫함' };
const houseItem = make('li', 'house'), houseButton = make('button'), houseDot = make('i', 'dot'), houseName = make('span', 'name', '맥의 집'), houseDoing = make('span', 'doing', '상태를 확인하는 중');
houseDot.style.background = '#f2c46d'; houseName.append(make('small', '', '마을이 사는 Mac, 사무실'));
houseButton.append(houseDot, houseName, houseDoing); houseButton.onclick = () => openHouse(); houseItem.append(houseButton); $('list').append(houseItem);

function troubles(h) {
  const out = [];
  if (h.backup.failed) out.push(`백업에 실패했습니다: ${h.backup.failed.message}`);
  else if (h.backup.last && h.now - h.backup.last.at > 2 * 86400) out.push('이틀 넘게 백업이 없습니다.');
  if (h.mind && !h.mind.on) out.push('모델이 꺼져 있어 규칙으로만 움직입니다.');
  if (h.sample && h.sample.free < 10 * 2 ** 30) out.push('디스크 여유가 10GB보다 적습니다.');
  if (h.sample && h.sample.used / h.machine.memory > .92) out.push('Mac의 메모리가 거의 찼습니다.');
  if (!h.managed) out.push('자동 시작 없이 켜져 있습니다. Mac을 다시 켜면 마을은 꺼진 채로 있습니다.');
  return out;
}
async function openHouse() {
  follow(null); open('people'); flyTo(HOUSE);
  listing(false); parts = null;
  houseBox = make('div'); $('detail').replaceChildren(houseBox, desk.office());
  await checkHouse();
}
async function checkHouse() {
  let h;
  try { h = await get('/api/health'); } catch { houseDoing.textContent = '연결이 끊김'; return; }
  const bad = troubles(h);
  houseDoing.textContent = `${span(h.now - h.since)}째 가동 중${bad.length ? ', 확인할 것 있음' : ''}`;
  houses.find((b) => b.id === HOUSE).name = bad.length ? '맥의 집 (확인 필요)' : '맥의 집';
  if (!houseBox) return;
  const row = (a, b) => { const d = make('div', 'row'); d.append(make('span', '', a), make('span', 'dim', b)); return d; };
  const bar = (f, high) => { const b = make('div', 'bar money'), i = make('i', high ? 'high' : ''); i.style.width = `${Math.min(100, f * 100)}%`; b.append(i); return b; };
  const when = (t) => { const d = local_date(t); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${hm(t)}`; };
  const title = make('h2'), dot = make('i', 'dot'); dot.style.background = '#f2c46d'; title.append(dot, '맥의 집', make('small', '', h.machine.chip));
  const back = make('button', 'back', '← 주민 목록'); back.onclick = () => follow(null);
  const run = h.now - h.since, s = h.sample, out = [back, title, ...bad.map((t) => make('p', 'warn', t))];
  out.push(make('h3', '', '연속 가동'), make('p', '', `${when(h.since)}부터 ${span(run)}째`), bar(run / h.goal),
    make('p', 'dim', h.reached ? `7일 연속 가동을 채웠습니다. 가장 긴 기록은 ${span(h.longest)}입니다.` : `7일까지 ${span(h.goal - run)} 남음`));
  if (h.restarts) out.push(row('2분 안에 되살아난 횟수', `${h.restarts}번`));
  if (h.gaps.length) out.push(make('h3', '', '최근 끊김'), ...h.gaps.map((g) => row(`${when(g.from)}, ${GAP[g.kind]}`, span(g.to - g.from))));
  if (s) {
    out.push(make('h3', '', '메모리'), row('Mac 전체', `${size(h.machine.memory)} 중 ${size(s.used)}`), bar(s.used / h.machine.memory, s.used / h.machine.memory > .92),
      row('마을 서버', size(s.server)), row('모델', s.model > 3e8 ? size(s.model) : `쉬는 중 (${size(s.model)})`));
    if (h.peak) out.push(row('하루 최고 (서버, 모델)', `${size(h.peak.server)}, ${size(h.peak.model)}`));
    out.push(make('h3', '', 'Mac'), row('처리 부하', `${Math.round(s.load * 100)}%`), row('디스크 여유', size(s.free)), row('Mac이 켜진 지', span(h.machine.uptime)), row('마을 자동 시작', h.managed ? '켜짐' : '꺼짐'));
  }
  out.push(make('h3', '', '기록과 백업'), row('마을 기록', `사건 ${h.town.events.toLocaleString('ko-KR')}건, ${size(h.town.size)}`),
    row('마지막 백업', h.backup.last ? when(h.backup.last.at) : '아직 없음'), row('보관 중인 백업', `${h.backup.count}개, ${size(h.backup.size)}`));
  const focused = document.activeElement?.className === 'back';
  houseBox.replaceChildren(...out);
  if (focused) back.focus();
}
setInterval(() => { if (houseBox && !document.hidden) checkHouse(); }, 5000);
setInterval(() => { if (!houseBox) checkHouse(); }, 60_000);
setTimeout(checkHouse, 1000);

// ── 신문 ──────────────────────────────────────────────
const readIssue = () => Number(localStorage.getItem('read-paper') ?? 0);
let newest = null;
async function checkPaper() {
  newest = await get('/api/paper');
  $('fresh').hidden = !newest || newest.day <= readIssue();
  if (!$('paper').hidden && !$('fresh').hidden) showPaper(newest);
}
async function showPaper(paper) {
  const box = $('paper');
  box.scrollTop = 0;
  if (!paper) {
    box.replaceChildren(make('h2', '', '청사포 일보'), make('p', 'meta', '첫 신문은 다음 아침 6시에 나옵니다.'));
    return;
  }
  localStorage.setItem('read-paper', String(Math.max(readIssue(), paper.day)));
  $('fresh').hidden = !newest || newest.day <= readIssue();
  const d = local_date(paper.at);
  box.replaceChildren(make('h2', '', '청사포 일보'),
    make('p', 'meta', `제${paper.issue}호, ${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일, 주민 ${paper.population}명`));
  if (paper.photo) {
    const f = make('figure'), s = paper.photo, t = local_date(s.at);
    f.append(picture(s, cast, seasonOf(t.getUTCMonth() + 1)), make('figcaption', '', `${hm(s.at)} ${placeName(s.place)}. ${personName(s.actor)}의 ${s.activity?.endsWith('그림') || (!s.activity && s.actor === 'yuna') ? '그림' : '사진'}`)); box.append(f);
  }
  for (const a of paper.articles) {
    const el = make('article'), b = make('button');
    b.setAttribute('aria-expanded', 'false');
    b.append(make('p', 'section', a.section), make('h3', '', a.title), make('p', '', a.body));
    el.append(b); box.append(el);
    b.onclick = async () => {
      const shown = el.querySelector('.events');
      b.setAttribute('aria-expanded', String(!shown));
      if (shown) { shown.remove(); return; }
      if (a.place) flyTo(a.place);
      const ol = make('ol', 'events');
      ol.append(...(await get(`/api/events?seq=${a.events.join(',')}`)).map(eventItem));
      el.querySelector('.events')?.remove();
      el.append(ol);
    };
  }
  if (!paper.articles.length) box.append(make('p', '', '조용한 하루였다.'));
  const turn = make('div', 'turn'), prev = make('button', '', '← 전날 신문'), next = make('button', '', '다음 날 신문 →');
  prev.disabled = paper.issue <= 1; next.disabled = !newest || paper.day >= newest.day;
  prev.onclick = async () => showPaper(await get(`/api/paper?day=${paper.day - 1}`));
  next.onclick = async () => showPaper(await get(`/api/paper?day=${paper.day + 1}`));
  turn.append(prev, next); box.append(turn);
}

const eco = ecology({ map, iso, things, Graphics, shade, make, get, $, flyTo, release, date: local_date, cam, openTab: (...a) => open(...a) });
const lands = atlas({
  make, get, $, map, date: local_date, personName, eventItem, go: (id) => (id ? void visitRegion(id) : homeward()), eye: () => spot, learn: (p) => { if (!people.has(p.id)) cast.set(p.id, { ...cast.get(p.id), ...p }); },
  onPerson: async (p, r, li) => { const old = li.querySelector('.note'); if (old) { old.remove(); return; } const { memories, diaries } = await get(`/api/mind?id=${p.id}`), box = make('div', 'note'); box.append(make('p', 'dim small', `${local_date(p.since).getUTCMonth() + 1}월 ${local_date(p.since).getUTCDate()}일부터 ${r.name}에 삽니다.`), ...(diaries[0] ? [make('p', 'dim small', `${local_date(diaries[0].at - 3 * 3600).getUTCMonth() + 1}월 ${local_date(diaries[0].at - 3 * 3600).getUTCDate()}일, 마을에서 쓴 마지막 일기`), make('p', 'diary', diaries[0].body.text)] : []), ...(memories.length ? [make('p', 'dim small', '떠오르는 기억')] : []), ...memories.slice(0, 4).map((m) => make('p', 'small', m.text))); li.append(box); },
});

// ── 이어진 세계 ────────────────────────────────────────
const solid = new Set(map.buildings.flatMap((b) => Array.from({ length: b.w * b.h }, (_, k) => `${b.x + (k % b.w)},${b.y + Math.floor(k / b.w)}`)));
const far = faraway({
  Container, Graphics, iso, at, quad, shade, mix, tileRoof, figure, make, join, whose, stage: $('stage'), home: world, homeThings: things, load: (id) => get(`/api/ground?id=${id}`), go: (id) => void visitRegion(id),
  blocked: (x, y) => solid.has(`${x},${y}`), street: (x, y) => !solid.has(`${x},${y}`) && ['road', 'path', 'plaza', 'pier'].includes(map.terrain[y * map.W + x]) && !hazy(x, y), onTrail: () => { if (season) { drawGround(PALETTES[season]); drawTrees(PALETTES[season]); } },
});
earth.addChild(far.scene); lights.addChildAt(far.lights, 0);
const townName = label('place land open', '청사포'); townName.onpointerdown = (e) => { e.stopPropagation(); homeward(); };
const now_season = () => ({ name: season, palette: PALETTES[season], month: local_date(clock).getUTCMonth() + 1, snow: eco.ground().snow });
/** 화면 한가운데가 어느 곳 위인지. 넘어가면 이름표가 바뀐다 */
let spot = { id: 'home', x: 0, y: 0 }, told = '';
function whereAmI() {
  const x = (cam.x / TW + cam.y / TH) / 2, y = (cam.y / TH - cam.x / TW) / 2, s = whose(far.sheets, x, y), r = s && s.id !== 'home' ? far.regions().find((q) => q.id === s.id) : null;
  spot = { id: s?.id ?? null, x: s ? (x - s.x0) / s.w : 0, y: s ? (y - s.y0) / s.h : 0 }; lands.mark();
  const name = r ? r.name : s || !far.earth ? '청사포' : '가 보지 않은 곳', note = r ? `${r.way}의 ${r.kind}. ${r.people.length ? `${r.people.length}명이 삽니다` : r.empty ? '모두 떠난 빈 마을입니다' : '아무도 살지 않습니다'}` : name === '청사포' ? '' : '아직 아무도 다녀오지 않아 안개에 덮여 있습니다', key = name + note;
  if (key === told) return; told = key; $('town').textContent = name; $('far-note').textContent = note; $('far-note').hidden = $('return').hidden = !note;
}
/** 바깥 지역의 살림은 하루에 한 번 바뀐다. 새로 찾아낸 곳은 목록에 오르는 대로 땅이 이어진다 */
let learning = null;
const learn = () => (learning ??= get('/api/land').then((d) => far.learn(d.regions)).catch(() => { /* 다음 번에 다시 받는다 */ }).finally(() => { learning = null; }));
void learn().then(() => { if (season) drawGround(PALETTES[season]); }); setInterval(() => { if (!document.hidden) void learn(); }, 30_000);
/** 이어진 땅을 따라 그곳으로 화면을 옮긴다 */
async function visitRegion(id) {
  if (!far.regions().some((r) => r.id === id)) await learn();
  const r = far.regions().find((x) => x.id === id); if (!r) return;
  if (visit.active) stopVisit();
  if (mode !== 'live') connect('live');
  release(); pinned = null; if (selected) { selected = null; parts = null; listing(true); }
  const s = far.sheets.find((x) => x.id === id), v = panel(), to = far.centre(id) ?? iso(s.x0 + s.w / 2, s.y0 + s.h / 2), near = r.first ? 1 : 2.2;
  cam.zoom = Math.min(1.6, Math.max(.4, Math.min(v.w / (700 * near), v.h / (460 * near)))); [cam.tx, cam.ty] = to; if (innerWidth <= 720) cam.ty -= 50 / cam.zoom;
}
function homeward() { release(); const was = [cam.x, cam.y]; home(); [cam.tx, cam.ty, cam.x, cam.y] = [cam.x, cam.y, ...was]; }
$('return').onclick = homeward;
const lab = parallel({ make, get, $, date: local_date, notice });
function view(which) { for (const k of ['land', 'lab']) { $(k).hidden = k !== which; $(`show-${k}`).setAttribute('aria-pressed', String(k === which)); } void (which === 'lab' ? lab : lands).open(); }
$('show-land').onclick = () => view('land'); $('show-lab').onclick = () => view('lab');
const market = economy({ laws: laws({ make, get, person: personName, date: local_date }), make, get, $, date: local_date, personName, eventItem, projectName: (id) => map.projects[id] ?? id, builtName: (id) => map.buildings.find((b) => b.project === id)?.name ?? map.projects[id] ?? id });

// ── 건물 안과 앨범 ─────────────────────────────────────
const desk = mac({ make, get, date: local_date, air: () => airNow() }), discs = shop({ make, get, onAir: { hush: () => onAir.hush(), choose: (id) => onAir.choose(id), table: () => onAir.table() } });
const crowdIn = (place) => [...people.values()].filter((p) => p.state?.inside && p.state.place === place).map((p) => ({ id: p.id, name: personName(p.id), color: p.color, hair: p.hair, kind: p.id === 'you' ? 'stand' : p.state.kind }));
const airNow = () => ({ hour: ((clock + 32400) % 86400) / 3600, sky });
const roomKey = (b) => JSON.stringify([b.id, crowdIn(b.id).map((x) => [x.id, x.kind]), Math.floor(airNow().hour * 2), sky, b.id === HOUSE && guest?.home]);
const roomOf = (b) => interior(b, { ...airNow(), crowd: crowdIn(b.id), items: b.id === HOUSE ? guest?.home ?? [] : [] });
function albumOf(list) {
  if (!list.length) return make('p', 'dim', '아직 남긴 것이 없습니다. 바다나 광장에 나갈 때 하나씩 쌓입니다.');
  const box = make('div', 'album');
  for (const e of list.slice(0, 24)) { const d = local_date(e.at), f = make('figure'); f.append(picture(e, cast, seasonOf(d.getUTCMonth() + 1)), make('figcaption', 'dim', `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${hm(e.at)}, ${e.activity}`)); box.append(f); }
  return box;
}
function openRoom(b) {
  follow(null); open('people');
  listing(false); parts = null;
  const back = make('button', 'back', '← 주민 목록'), h = make('h2'), view = make('div', 'room'), who = make('div'); back.onclick = () => follow(null);
  h.append(placeName(b.id), ...(shutAt(b.id) ? [make('small', '', '문을 닫은 가게')] : [])); room = { b, view, who, seen: '' };
  $('detail').replaceChildren(back, h, view, who);
  if (b.id === 'gallery') void get('/api/pictures').then((list) => { if (room?.b === b) $('detail').append(make('h3', '', '걸린 작품'), albumOf(list)); });
  if (b.id === 'cafe') $('detail').append(desk.cafe());
  if (b.id === 'records') $('detail').append(discs());
  if (b.id === 'library') $('detail').append(chronicle({ make, get, date: local_date, eventItem }));
  updateRoom();
}
function updateRoom() {
  if (!room || room.seen === roomKey(room.b)) return;
  room.seen = roomKey(room.b); room.view.replaceChildren(roomOf(room.b));
  const inside = crowdIn(room.b.id);
  room.who.replaceChildren(...(inside.length ? inside.map((x) => { const d = make('div', 'row'), n = make('button', x.id === 'you' ? '' : 'link', x.name); if (x.id !== 'you') n.onclick = () => follow(x.id); d.append(n, make('span', 'dim', x.id === 'you' ? '나' : people.get(x.id).state.activity)); return d; }) : [make('p', 'dim', '지금은 아무도 없습니다.')]));
}

// ── 탭과 기록 ──────────────────────────────────────────
const TABS = ['people', 'paper', 'atlas', 'eco', 'economy', 'log'];
function open(name, inside = false) {
  fold(false); if ($(name).hidden) $(name).scrollTop = 0;
  for (const t of TABS) { $(t).hidden = t !== name; $(`tab-${t}`).setAttribute('aria-selected', String(t === name)); $(`tab-${t}`).tabIndex = t === name ? 0 : -1; }
  if (name === 'eco') { if (!inside) eco.open(); } else eco.close();
  if (name === 'paper') showPaper(newest);
  if (name === 'atlas') view($('lab').hidden ? 'land' : 'lab');
  if (name === 'economy' && live) void market.open(live);
  if (name === 'log') logs();
}
TABS.forEach((t, i) => {
  $(`tab-${t}`).onclick = () => open(t);
  $(`tab-${t}`).onkeydown = (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const to = TABS[(i + step + TABS.length) % TABS.length];
    open(to); $(`tab-${to}`).focus();
  };
});
const notable = (e) => $('all').checked || !(QUIET.has(e.type) || (e.type === 'weather' && e.data?.observed));
const dayOf = (at) => Math.floor((at + 32400) / 86400);
const dayHead = (at) => { const d = local_date(at), li = make('li', 'day', `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일`); li.dataset.day = dayOf(at); return li; };
/** 새 일은 그날의 제목 바로 아래에 끼운다 */
function logNow(e) {
  const ol = $('events'); ol.querySelector(':scope > .dim')?.remove();
  if (ol.firstElementChild?.dataset.day !== String(dayOf(e.at))) ol.prepend(dayHead(e.at));
  ol.firstElementChild.after(eventItem(e));
}
function renderLog() {
  const list = [...local.values()].filter(notable).slice(-80).reverse();
  $('events').replaceChildren(...(list.length ? list.flatMap((e, i) => [...(i && dayOf(e.at) === dayOf(list[i - 1].at) ? [] : [dayHead(e.at)]), eventItem(e)]) : [make('li', 'dim', '아직 기록된 일이 없습니다.')]));
}
$('all').onchange = renderLog;
/** 기록 탭의 두 갈래 */
const say = words({ make, get, person: personName, place: placeName, date: local_date, hm, eventItem });
let logKind = 'events';
const past = sagas({ make, get, $, date: local_date, hm, play: (chapters) => scenes(chapters) });
past.onOpen(() => { logKind = 'saga'; open('log'); });
function logs(kind = logKind) {
  logKind = kind; for (const b of $('logs').children) b.setAttribute('aria-pressed', String(b.dataset.log === kind));
  $('events').hidden = $('every').hidden = kind !== 'events'; $('words').hidden = kind !== 'words'; $('saga').hidden = kind !== 'saga';
  if (kind === 'words') void say($('words')); else if (kind === 'saga') void past.show($('saga'), live?.t ?? clock ?? Date.now() / 1000); else renderLog();
}
for (const b of $('logs').children) b.onclick = () => logs(b.dataset.log);

// ── 대시보드와 단축키 ─────────────────────────────────
const panorama = dashboard({ make, get, $, date: local_date, personName, doingOf, eventItem, face, span, size, troubles, go: (to) => {
  if (to.tab) { if (to.tab === 'people') follow(null); open(to.tab); return; }
  if (to.person) { follow(to.person); return; }
  look('map');
  if (to.house) void openHouse(); else if (isRegion(to.place)) void visitRegion(to.place); else { const b = map.buildings.find((x) => x.id === to.place); if (b) openRoom(b); flyTo(to.place); }
} });
/** 큰 화면에 지도와 대시보드 가운데 하나를 둔다 */
function look(which) {
  const on = which === 'board'; if (on === panorama.shown || (on && !live)) return;
  if (on) { if (visit.active) stopVisit(); if (mode !== 'live') connect('live'); panorama.open(live); } else panorama.close();
  document.body.classList.toggle('boarding', on); $('show-map').setAttribute('aria-pressed', String(!on)); $('show-board').setAttribute('aria-pressed', String(on));
}
$('show-map').onclick = () => look('map'); $('show-board').onclick = $('woe').onclick = () => look('board');
function fold(on) { document.body.classList.toggle('folded', on); $('fold').setAttribute('aria-expanded', String(!on)); $('fold').textContent = on ? '‹' : '›'; $('fold').title = `옆 패널 ${on ? '펴기' : '접기'} (P)`; $('fold').setAttribute('aria-label', on ? '옆 패널 펴기' : '옆 패널 접기'); }
$('fold').onclick = () => fold(!document.body.classList.contains('folded')); fold(false);
$('zoom-in').onclick = () => zoomBy(1.4); $('zoom-out').onclick = () => zoomBy(1 / 1.4); $('zoom-home').onclick = () => homeward();
addEventListener('keydown', (e) => {
  // 글을 쓰는 중이거나 주민 모드로 걷는 중에는 단축키가 끼어들지 않는다
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || visit.active || e.target.closest?.('input, textarea, select, audio')) return;
  const n = /^Digit([1-6])$/.exec(e.code);
  if (n) open(TABS[n[1] - 1]); else if (e.code === 'KeyD') look(panorama.shown ? 'map' : 'board'); else if (e.code === 'KeyP') $('fold').click();
  else if (e.code === 'KeyH') { look('map'); homeward(); } else if (e.key === '+' || e.key === '=') zoomBy(1.4); else if (e.key === '-') zoomBy(1 / 1.4);
  else if (e.key === 'Escape') { if (panorama.shown) look('map'); else if (!$('people').hidden && !$('detail').hidden) follow(null); else return; } else return;
  e.preventDefault();
});

// ── 말풍선 ─────────────────────────────────────────────
const bubble = label('say', ''); bubble.hidden = true;
let speaking = null;
const waiting = [];
function speak(now) {
  if (!speaking || now > speaking.until) {
    if (speaking && speaking.i + 1 < speaking.w.body.lines.length) speaking.i++;
    else { speaking = waiting.length ? { w: waiting.shift(), i: 0 } : null; }
    bubble.hidden = !speaking;
    if (!speaking) return null;
    const l = speaking.w.body.lines[speaking.i];
    speaking.until = now + 2200 + l.text.length * 70;
    bubble.replaceChildren(make('strong', '', personName(l.who)), ` ${l.text}`);
  }
  return speaking.w.body.lines[speaking.i].who;
}
function hear(w) {
  const e = local.get(w.seq); if (e) e.writing = w;
  visit.hear(w);
  for (const li of document.querySelectorAll(`li[data-seq="${w.seq}"]`)) attach(li, w);
  if (w.kind === 'talk' && w.at > clock - 1800) { waiting.push(w); if (waiting.length > 3) waiting.shift(); }
  if (parts && (w.who === parts.id || w.other === parts.id)) showMind(parts);
}

// ── 상태 받기 ──────────────────────────────────────────
const SKY = { clear: '맑음', cloudy: '흐림', rain: '비', snow: '눈', storm: '폭풍' };
let sky = 'clear', temp = 0, live = null;
function receive(f, first) {
  live = f; temp = f.weather.temp;
  showWoe(f.woe);
  const redraw = syncTown({ ...f.town, burnt: f.woe?.burnt ?? [] });
  if (redraw && clock === null) home();
  grown = f.shop.field;
  const gap = f.t - (clock ?? f.t);
  received = performance.now(); interval = f.interval; before = first || gap < 0 || gap > 1800 ? f.t : clock;
  clock = f.t; sun = f.sun; sky = f.weather.kind;
  if (first) { local = new Map(); branchedAt = mode === 'live' ? Infinity : f.seq; }
  if (first) { waiting.length = 0; speaking = null; }
  if (f.mind !== undefined) $('mind').textContent = f.mind?.on ? '' : '모델이 꺼져 규칙으로만 움직이는 중';
  $('mind').hidden = mode !== 'live' || !$('mind').textContent;
  $('pace').hidden = mode !== 'live'; if (f.pace) showPace(f.pace);
  for (const e of f.events) local.set(e.seq, e);
  for (const w of f.said ?? []) hear(w);
  while (local.size > 4000) local.delete(local.keys().next().value);
  guest = f.guest;
  if (guest?.here) {
    const v = people.get('you') ?? enter({ id: 'you', name: guest.name, color: '#f2c46d', hair: '#3a2f2a' }), spot = [guest.x, guest.y];
    if (v.el.textContent !== guest.name) v.el.textContent = guest.name;
    v.from = first || !v.at ? spot : v.at; v.at = v.from; v.to = spot;
    v.state = { inside: guest.inside, place: guest.place, goal: guest.moving ? 'you' : null, kind: 'stand' };
  } else leave('you');
  for (const id of [...people.keys()]) if (id !== 'you' && !f.people.some((p) => p.id === id)) { if (selected === id) follow(null); leave(id); }
  for (const p of f.people) {
    cast.set(p.id, p);
    let v = people.get(p.id);
    if (v && v.look !== lookOf(p.age)) { const at = v.at, was = followed; leave(p.id); followed = was; v = enter(p); v.at = at; }
    v ??= enter(p); v.look = lookOf(p.age);
    if (first || !v.at) v.at = [p.x, p.y];
    v.from = v.at;
    v.to = [p.x, p.y]; v.state = p;
    const title = `${p.age}살, ${p.job}`; if (v.jobText.textContent !== title) v.jobText.textContent = title;
    const text = doingOf(p);
    if (v.doing.textContent !== text) v.doing.textContent = text;
    const ill = p.ill.startsWith('크게') ? '! 크게 앓음' : p.ill ? '▲ 앓는 중' : '';
    if (v.sick.textContent !== ill) { v.sick.textContent = ill; v.sick.className = p.ill.startsWith('크게') ? 'ill grave' : 'ill'; }
  }
  const all = f.people, ill = all.filter((p) => p.ill).length, asleep = all.filter((p) => p.kind === 'sleep').length, busy = all.filter((p) => p.kind === 'work' || p.kind === 'overtime').length;
  const folk = [`주민 ${all.length}명`, ill && `앓는 사람 ${ill}명`, busy && `일하는 사람 ${busy}명`, asleep && `자는 사람 ${asleep}명`].filter(Boolean).join(', ');
  if ($('folk').textContent !== folk) $('folk').textContent = folk;
  if (mode === 'live') panorama.receive(f);
  goneList(f.town.gone);
  if (first && selected) buildDetail(); else { updateDetail(); addToday(f.events); }
  updateRoom();
  if (mode === 'live') { visit.receive(guest, f.t); past.watch(f.t); }
  if (!$('log').hidden) {
    if (first) renderLog();
    else for (const e of f.events.filter(notable)) logNow(e);
    while ($('events').children.length > 80) $('events').lastChild.remove();
  }

  const d = local_date(f.t), next = seasonOf(d.getUTCMonth() + 1);
  $('clock').textContent = hm(f.t);
  $('date').textContent = `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일, ${next}`;
  const sec = (f.t + 32400) % 86400;
  const mark = (s) => `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}`;
  $('sky').textContent = `${SKY[sky]} ${f.weather.temp}도, ${sec < sun.rise ? `해 뜨는 시각 ${mark(sun.rise)}` : sec < sun.set ? `해 지는 시각 ${mark(sun.set)}` : '밤'}`;
  if (f.eco) { if (first) eco.clear(); eco.receive(f.eco); }
  if (season && (f.eco || redraw)) drawGround(PALETTES[season]);
  if (season && redraw) drawTrees(PALETTES[season]);
  if (next !== season) { season = next; drawGround(PALETTES[season]); drawTrees(PALETTES[season]); }
  far.dress(now_season()); if (f.events.some((e) => isRegion(e.data?.region))) void learn();
  // 새 신문은 아침 6시에 나온다
  if (mode === 'live' && (first || (hm(f.t).startsWith('06:0') && f.t - latest > 120))) { latest = f.t; checkPaper(); }
}

/** 시간이 흐르는 속도. 주민 모드로 걷는 동안에는 저절로 1배가 된다 */
const PACE = { 1: '현실과 같게', 10: '사흘에 한 달', 30: '하루에 한 달', 60: '하루에 두 달' };
function showPace({ speed, chosen, list }) {
  const el = $('pace'), key = `${speed}|${chosen}|${list}`; if (el.dataset.key === key || document.activeElement === el) return; el.dataset.key = key;
  el.replaceChildren(...list.map((n) => { const o = make('option', '', `${n}배, ${PACE[n] ?? ''}`); o.value = n; return o; })); el.value = chosen; el.disabled = speed !== chosen; el.title = speed !== chosen ? '마을을 걷는 동안에는 현실과 같은 속도로 흐릅니다' : '';
}
$('pace').onchange = async (e) => { const r = await fetch('/api/pace', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ speed: Number(e.target.value) }) }), d = await r.json(); e.target.blur(); e.target.dataset.key = ''; if (r.ok) showPace(d); else { notice(d.why); setTimeout(() => notice(null), 4000); } };
function notice(text) { $('notice').hidden = !text; $('notice').textContent = text ?? ''; }

/** 지난 장면을 차례로 다시 본다. 저장본에서 그날을 되살린 것이라 실제 마을은 그대로다 */
let reel = null;
function scenes(list, i = 0) {
  // 거의 같은 때 일어난 일들은 한 장면으로 묶는다
  const chapters = []; for (const c of list) { const last = chapters.at(-1); if (last && c.at - last.at < 600 && !c.with) last.with.push(c.text); else chapters.push(c.with ? c : { ...c, with: [] }); }
  clearTimeout(reel?.timer); reel = { chapters, i, timer: 0 }; if (visit.active) stopVisit(); connect('scene', `&seq=${chapters[i].seq}`);
}
function caption(state) {
  const { chapters, i } = reel, c = chapters[i], d = local_date(c.at), bar = $('notice'), row = make('div', 'does'), again = make('button', 'link', '다시 보기'), now = make('button', 'link', '지금으로');
  again.onclick = () => scenes(chapters, i); now.onclick = () => connect('live'); row.append(...(state === 'play' ? [] : [again]));
  if (chapters[i + 1]) { const next = make('button', 'link', '다음 장면'); next.onclick = () => scenes(chapters, i + 1); row.append(next); } row.append(now);
  bar.hidden = false; bar.replaceChildren(make('span', '', `${chapters.length > 1 ? `${i + 1}/${chapters.length} ` : ''}${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${hm(c.at)}, ${c.text}${c.with.length ? `. 이어서 ${c.with.slice(0, 2).join(', ')}` : ''}`),
    ...(state === 'load' ? [make('small', '', '그날을 되살리는 중입니다.')] : state === 'lost' ? [make('small', '', '그 전의 저장본이 없거나 마을 규칙이 바뀌기 전의 일이라, 장면은 되살릴 수 없고 기록만 남아 있습니다.')] : []), row);
}
function gaze(place) { const p = map.places[place]; followed = null; if (!p) return; [cam.x, cam.y] = iso(p.x, p.y); cam.tx = null; cam.zoom = 1.3; }
function replayed(m) {
  if (m.lost) { source.close(); caption('lost'); return true; }
  if (m.end) { source.close(); caption('end'); if (reel.chapters[reel.i + 1]) reel.timer = setTimeout(() => scenes(reel.chapters, reel.i + 1), 2500); return true; }
  return false;
}

function connect(next, more = '') {
  if (next !== 'live') look('map');
  mode = next; far.veil(next !== 'live'); if (next !== 'live' && spot.id !== 'home') home(); if (next !== 'scene') { clearTimeout(reel?.timer); if (reel) { reel = null; home(); } }
  source?.close();
  if (mode !== 'live' && visit.active) stopVisit();
  for (const b of document.querySelectorAll('nav [data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  const calm = mode !== 'preview' ? null : '복제한 마을의 하루를 규칙만으로 빠르게 보는 중입니다. 실제 마을은 바뀌지 않습니다.';
  if (mode === 'scene') caption('load'); else notice(calm);
  source = new EventSource(`/api/stream?mode=${mode}${more}`);
  let first = true;
  source.onopen = () => { first = true; if (mode !== 'scene') notice(calm); };
  source.onmessage = (m) => { const f = JSON.parse(m.data); if (mode === 'scene' && replayed(f)) return; receive(f, first); if (first && mode === 'scene') { gaze(reel.chapters[reel.i].place); caption('play'); } first = false; };
  source.onerror = () => notice('마을 서버와 연결이 끊겼습니다. 다시 연결하는 중입니다.');
}
for (const b of document.querySelectorAll('nav [data-mode]')) b.onclick = () => connect(b.dataset.mode);

// ── 주민 모드와 라디오 ─────────────────────────────────
const visit = visitor({
  make, $, map, people, placeName, personName, notice, get, sky: airNow,
  onStart() { look('map'); if (mode !== 'live') connect('live'); followed = 'you'; if (cam.zoom < 1.4) cam.zoom = 1.6; $('become').setAttribute('aria-pressed', 'true'); document.body.classList.add('visiting'); },
  onStop: () => stopVisit(),
});
function stopVisit() { visit.stop(); if (followed === 'you') followed = null; $('become').setAttribute('aria-pressed', 'false'); document.body.classList.remove('visiting'); }
$('become').onclick = () => (visit.active ? stopVisit() : visit.start());
const onAir = radio({ make, get, $, state: () => { const t = clock ?? Date.now() / 1000; return { ...airNow(), season: seasonOf(local_date(t).getUTCMonth() + 1), hour: ((t + 32400) % 86400) / 3600, day: Math.floor((t + 32400) / 86400), temp, block: Math.floor(t / 3600) }; } });

// ── 매 프레임 ──────────────────────────────────────────
/** 하늘 밝기 0(밤)~1(낮)과 노을 세기 */
function daylight() {
  const s = (clock + 32400) % 86400, span = 2700;
  const ramp = (c) => Math.min(1, Math.max(0, (s - c + span) / (2 * span)));
  const day = ramp(sun.rise) * (1 - ramp(sun.set));
  const near = (c) => Math.max(0, 1 - Math.abs(s - c) / span);
  return { day, glow: Math.max(near(sun.rise) * .7, near(sun.set)) };
}

/** 비와 눈. 화면에 고정해서 그린다 */
const drops = Array.from({ length: 260 }, () => [Math.random(), Math.random(), 0.7 + Math.random() * 0.6]);
function drawFalling() {
  falling.clear();
  if (sky !== 'rain' && sky !== 'storm' && sky !== 'snow') return;
  const w = app.screen.width, h = app.screen.height, t = performance.now() / 1000;
  const n = sky === 'storm' ? 260 : sky === 'rain' ? 150 : 130;
  for (const [x, y, s] of drops.slice(0, n)) {
    if (sky === 'snow') {
      falling.rect(((x + Math.sin(t * s + y * 9) * .012 + 1) % 1) * w, ((y + t * .06 * s) % 1) * h, 3, 3);
    } else {
      const slant = sky === 'storm' ? .5 : .12, len = sky === 'storm' ? 26 : 16, py = ((y + t * 1.5 * s) % 1) * h, px = (((x - (py / h) * slant * .5) % 1) + 1) % 1 * w;
      falling.poly([px, py, px + 2, py, px + 2 - slant * len, py + len, px - slant * len, py + len]);
    }
  }
  falling.fill({ color: sky === 'snow' ? 0xffffff : 0xbcd3e4, alpha: sky === 'snow' ? .85 : .45 });
}

app.ticker.add(() => {
  if (clock === null) return;
  eco.animate(Math.min(.1, app.ticker.deltaMS / 1000), houses);
  const f = Math.min(1, (performance.now() - received) / interval);
  for (const p of people.values()) {
    const x = p.from[0] + (p.to[0] - p.from[0]) * f, y = p.from[1] + (p.to[1] - p.from[1]) * f;
    p.at = [x, y];
    const [sx, sy] = iso(x, y), walking = p.state.goal !== null;
    shown.set(p.id, [sx, sy]);
    const under = map.terrain[Math.round(y) * map.W + Math.round(x)], sailing = p.boat.visible = under === 'ferry';
    p.g.position.set(sx, sy - (under === 'pier' || under === 'bridge' ? 4 : 0) - (walking && !sailing ? Math.abs(Math.sin(performance.now() / 110)) * 3 : 0));
    p.g.visible = !p.state.inside;
    let z = x + y;
    for (const b of houses) if (x >= b.x + b.w - .5 || y >= b.y + b.h - .5) z = Math.max(z, Math.abs(b.z - (x + y)) < 4 ? b.z + .1 : z);
    p.g.zIndex = z;
  }
  // 한곳에 모인 사람은 겹치지 않게 조금씩 벌려 세운다
  const crowd = new Map();
  for (const p of people.values()) {
    if (p.state.goal || p.state.inside) continue;
    const n = crowd.get(p.state.place) ?? 0; crowd.set(p.state.place, n + 1);
    const [dx, dy] = [[0, 0], [22, 6], [-22, 8], [4, 18], [26, 24], [-24, 26], [0, -14]][n % 7];
    p.g.x += dx; p.g.y += dy; p.g.zIndex += dy / 40;
    shown.set(p.id, [shown.get(p.id)[0] + dx, shown.get(p.id)[1] + dy]);
  }
  const wet = sky === 'rain' || sky === 'storm' || sky === 'snow';
  for (const p of people.values()) p.umbrella.visible = wet;
  if (far.earth && !followed && cam.tx === null) { // 아는 땅에서 너무 벗어나지 않게 붙든다
    const b = bounds(), v = panel(), hold = (at, lo, hi, half) => { const a = lo + half * .2, z = hi - half * .2; return half * 2 > hi - lo ? at + ((lo + hi) / 2 - at) * .2 : Math.min(z, Math.max(a, at)); };
    cam.x = hold(cam.x, b[0], b[2], v.w / 2 / cam.zoom); cam.y = hold(cam.y, b[1], b[3], v.h / 2 / cam.zoom);
  }
  if (cam.tx !== null) { cam.x += (cam.tx - cam.x) * .1; cam.y += (cam.ty - cam.y) * .1; }
  if (followed && shown.has(followed)) { const t = shown.get(followed); cam.x += (t[0] - cam.x) * .12; cam.y += (t[1] - cam.y) * .12; }

  const v = panel(), ox = v.w / 2 - cam.x * cam.zoom, oy = v.h / 2 - cam.y * cam.zoom;
  for (const c of [earth, lights]) { c.position.set(ox, oy); c.scale.set(cam.zoom); }

  const { day, glow } = daylight();
  const ambient = mix(mix(0x3d4c7d, 0xffffff, day), 0xffa877, glow * .55);
  const gloom = { clear: 1, cloudy: .9, rain: .74, snow: .88, storm: .55 }[sky];
  night.clear().rect(0, 0, app.screen.width, app.screen.height).fill(mix(0x1c2738, ambient, gloom));
  app.renderer.background.color = far.fog;
  lit.alpha = Math.max(1 - day, sky === 'storm' ? .8 : sky === 'rain' ? .35 : 0);
  const turn = performance.now() / 2600;
  beam.clear();
  for (const a of [turn, turn + Math.PI]) beam.poly([0, 0, Math.cos(a - .09) * 460, Math.sin(a - .09) * 230, Math.cos(a + .09) * 460, Math.sin(a + .09) * 230]).fill({ color: 0xffedb0, alpha: .13 });
  drawFalling();
  const pin = pinned && performance.now() < pinned.until ? map.places[pinned.place] : null;
  mark.clear();
  if (pin) { const [mx, my] = iso(pin.x, pin.y), k = (performance.now() / 900) % 1; mark.ellipse(mx, my, 14 + k * 34, 7 + k * 17).stroke({ color: 0xffe2a0, width: 3, alpha: 1 - k }); }
  const put = (el, sx, sy) => { el.style.transform = `translate(${Math.round(sx * cam.zoom + ox)}px, ${Math.round(sy * cam.zoom + oy)}px) translate(-50%, -100%)`; };
  far.animate(before + (clock - before) * f, [cam.x - v.w / 2 / cam.zoom, cam.y - v.h / 2 / cam.zoom, cam.x + v.w / 2 / cam.zoom, cam.y + v.h / 2 / cam.zoom], { dark: lit.alpha, sky, put, zoom: cam.zoom });
  whereAmI();
  const awake = (b) => [...people.values()].some((p) => p.state.inside && p.state.place === b.id && p.state.kind !== 'sleep');
  for (const b of houses) b.glow.visible = !town.burnt?.includes(b.id) && (b.kind === 'station' || awake(b));
  beam.visible = houses.some((b) => b.kind === 'lighthouse' && b.glow.visible);

  const small = cam.zoom < .35; townName.hidden = !small; if (small) { const n = `청사포 · ${live?.people.length ?? 0}명`; if (townName.textContent !== n) townName.textContent = n; put(townName, ...at(26, 20, 60)); }
  for (const { b, el } of placeLabels) {
    const inside = [...people.values()].filter((p) => p.state.inside && p.state.place === b.id);
    const name = shutAt(b.id) ? `${b.name} · 폐업` : placeName(b.id), text = inside.length ? `${name} · ${inside.map((p) => personName(p.id)).join(', ')}` : name;
    if (el.textContent !== text) el.textContent = text;
    el.hidden = small || (b.kind === 'home' && cam.zoom < (inside.length ? .75 : 1));
    const [sx, sy] = at(b.x + (b.w - 1) / 2, b.y + (b.h - 1) / 2, b.top + 4);
    put(el, sx, sy);
  }
  for (const p of people.values()) { p.el.hidden = small || p.state.inside; put(p.el, shown.get(p.id)[0], shown.get(p.id)[1] - 36 * p.g.scale.y); }
  const speaker = people.get(speak(performance.now()));
  bubble.style.visibility = speaker ? '' : 'hidden';
  if (speaker) {
    const b = speaker.state.inside && houses.find((h) => h.id === speaker.state.place);
    const [sx, sy] = b ? at(b.x + (b.w - 1) / 2, b.y + (b.h - 1) / 2, b.top + 26 / cam.zoom) : [shown.get(speaker.id)[0], shown.get(speaker.id)[1] - 36 - 20 / cam.zoom];
    put(bubble, sx, sy);
  }
});

open('people');
connect('live');
