// 도트 그림: 건물 안, 나래의 사진, 유나의 그림. 모두 기록된 사실(시각, 날씨, 있던 사람과 동물)만으로 그린다.
const W = 160, H = 100;
const hex = (c) => (typeof c === 'number' ? `#${c.toString(16).padStart(6, '0')}` : c);
const rgb = (c) => { const n = typeof c === 'number' ? c : parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mix = (a, b, f) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => Math.round(v + (y[i] - v) * f)).reduce((n, v) => n * 256 + v, 0)); };
const seeded = (n) => () => { n = (n * 1664525 + 1013904223) % 4294967296; return n / 4294967296; };

function paper(h = H) {
  const el = document.createElement('canvas'); el.width = W; el.height = h; el.className = 'pixel';
  const c = el.getContext('2d');
  const box = (x, y, w, hh, color) => { c.fillStyle = hex(color); c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(hh)); };
  const disc = (x, y, r, color, squash = 1) => { for (let i = -r; i <= r; i++) { const w = Math.floor(Math.sqrt(r * r - i * i)); if (w > 0) box(x - w, y + i * squash, w * 2, 1, color); } };
  return { el, c, box, disc };
}
/** 사람 하나. 발끝이 (x, y) */
function figure(p, x, y, who, pose = 'stand', scale = 1) {
  const b = (dx, dy, w, h, c) => p.box(x + dx * scale, y + dy * scale, w * scale, h * scale, c), coat = who.color, hair = who.hair;
  if (pose === 'lie') { b(-10, -6, 20, 5, mix(coat, '#ffffff', .25)); b(-15, -7, 6, 5, '#f0cba8'); b(-16, -8, 5, 3, hair); return; }
  const low = pose === 'sit' ? 3 : 0;
  if (low) b(-3, -4, 7, 3, '#39404c'); else { b(-3, -5, 2, 5, '#39404c'); b(1, -5, 2, 5, '#39404c'); }
  b(-4, -12 + low, 8, 8, coat); b(-4, -12 + low, 1, 8, mix(coat, '#000000', .2)); b(3, -12 + low, 1, 8, mix(coat, '#000000', .2));
  b(-3, -18 + low, 6, 6, '#f0cba8'); b(-4, -20 + low, 8, 3, hair); b(-4, -18 + low, 2, 4, hair);
  if (pose !== 'back') { b(0, -16 + low, 1, 1, '#2b2320'); b(2, -16 + low, 1, 1, '#2b2320'); } else b(-3, -18 + low, 6, 4, hair);
}
/** 해가 있는 만큼 밝은 하늘 */
function skyOf(hour, kind) {
  const day = Math.max(0, Math.min(1, (hour - 5.5) / 2)) * Math.max(0, Math.min(1, (18.5 - hour) / 2)), low = Math.max(0, 1 - Math.abs(hour - 17) / 1.8) + Math.max(0, 1 - Math.abs(hour - 6.5) / 1.5);
  const dull = { clear: 0, cloudy: .45, rain: .75, snow: .55, storm: .95 }[kind] ?? 0;
  const top = mix(mix('#141d3c', '#5fa4d6', day), '#7d8791', dull * Math.max(.3, day)), base = mix(mix(mix('#2a3560', '#cfe6ee', day), '#f2a56b', Math.min(1, low) * .75), '#a9afb3', dull * Math.max(.3, day));
  return { top, base, day, dull };
}
function gradient(p, x, y, w, h, a, b) { const n = 7; for (let i = 0; i < n; i++) p.box(x, y + (h * i) / n, w, Math.ceil(h / n), mix(a, b, i / (n - 1))); }
function weatherOver(p, kind, roll, y0, y1) {
  if (kind === 'rain' || kind === 'storm') for (let i = 0; i < (kind === 'storm' ? 150 : 80); i++) { p.c.globalAlpha = .5; p.box(roll() * W, y0 + roll() * (y1 - y0), 1, kind === 'storm' ? 5 : 4, '#cfe0ea'); p.c.globalAlpha = 1; }
  if (kind === 'snow') for (let i = 0; i < 90; i++) p.box(roll() * W, y0 + roll() * (y1 - y0), 1, 1, '#ffffff');
}
const SEASON_LEAF = { 봄: ['#f0bccb', '#e59db3'], 여름: ['#4c8344', '#5b9148'], 가을: ['#c9713a', '#d79a3f'], 겨울: null };

/** 가까이 담은 소재. b(가로, 세로, 너비, 높이, 색)는 세 배로 그린다 */
const PETALS = ['#f6f2e6', '#f2d24e', '#ef9441', '#ee8db0', '#a883dd'];
const CLOSE = {
  who() { /* 사람은 이름을 찾아 따로 그린다 */ },
  rabbit(b) { const c = '#e9ddc6', s = '#c9b797'; b(2, -9, 13, 8, c); b(0, -7, 3, 4, '#fffdf6'); b(3, -2, 5, 2, s); b(11, -2, 5, 2, s); b(12, -15, 8, 8, c); b(13, -24, 2, 9, c); b(17, -24, 2, 9, c); b(14, -22, 1, 6, '#e7a9a0'); b(17, -12, 1, 2, '#2a2220'); b(19, -10, 1, 1, '#d98b84'); },
  fox(b) { const c = '#d1662f', s = '#a44c22'; b(3, -10, 15, 7, c); b(4, -3, 2, 3, s); b(14, -3, 2, 3, s); b(-6, -12, 9, 5, c); b(-8, -13, 3, 4, '#f2ece0'); b(16, -17, 9, 8, c); b(16, -21, 3, 4, s); b(22, -21, 3, 4, s); b(23, -12, 5, 3, '#f2ece0'); b(27, -12, 1, 1, '#201a18'); b(21, -15, 1, 2, '#201a18'); },
  butterfly(b, roll) { const c = PETALS[1 + Math.floor(roll() * 4)]; b(9, -14, 1, 14, '#55713f'); b(5, -17, 9, 3, '#f6f2e6'); b(8, -17, 3, 2, '#f0c04a'); b(2, -27, 7, 7, c); b(11, -27, 7, 7, c); b(4, -20, 5, 4, c); b(11, -20, 5, 4, c); b(4, -25, 2, 2, '#fff8dc'); b(14, -25, 2, 2, '#fff8dc'); b(9, -27, 2, 11, '#2f2a26'); },
  flower(b, roll) { for (let i = 0; i < 5; i++) { const x = -8 + i * 8, y = -13 - Math.floor(roll() * 9), c = PETALS[Math.floor(roll() * 5)]; b(x + 2, y, 1, -y, '#55713f'); b(x + 3, y + 7, 3, 1, '#6b8f4c'); b(x, y - 2, 5, 3, c); b(x + 1, y - 3, 3, 5, c); b(x + 2, y - 1, 1, 1, '#f0c04a'); } },
  gull(b) { b(3, -9, 12, 5, '#f6f4ee'); b(0, -8, 7, 3, '#9aa7b0'); b(12, -14, 6, 6, '#f6f4ee'); b(18, -11, 3, 1, '#e0a13c'); b(15, -12, 1, 1, '#201a18'); b(7, -4, 1, 4, '#e0a13c'); b(11, -4, 1, 4, '#e0a13c'); },
  shell(b, roll) { for (let i = 0; i < 4; i++) { const x = -6 + i * 9, y = -3 - Math.floor(roll() * 5), c = ['#f3d9c8', '#e8b7a6', '#efe6d2', '#d9a08f'][i]; b(x + 1, y - 4, 4, 1, c); b(x, y - 3, 6, 3, c); b(x + 2, y, 2, 1, c); b(x + 1, y - 3, 1, 3, '#c98f7d'); b(x + 4, y - 3, 1, 3, '#c98f7d'); } },
};

/** 사진(나래)이나 그림(유나) 한 장 */
export function picture(e, people, season) {
  const p = paper(), roll = seeded(e.seq * 7919 + 17), d = e.data, date = new Date((e.at + 32400) * 1000), hour = date.getUTCHours() + date.getUTCMinutes() / 60;
  const sky = skyOf(hour, d.kind), snow = d.snow > 5, horizon = e.place === 'beach' ? 44 : 40;
  gradient(p, 0, 0, W, horizon, sky.top, sky.base);
  if (sky.day > .1 && d.kind === 'clear') { const t = (hour - 6) / 12; p.disc(20 + t * 120, 34 - Math.sin(Math.max(0, Math.min(1, t)) * Math.PI) * 24, 5, mix('#fff6d8', '#f4a35c', hour > 15.5 ? .7 : 0)); }
  if (sky.day < .15) for (let i = 0; i < 26; i++) p.box(roll() * W, roll() * 34, 1, 1, '#dfe6f4');
  const clouds = { clear: 2, cloudy: 7, rain: 9, snow: 8, storm: 12 }[d.kind];
  for (let i = 0; i < clouds; i++) { const x = roll() * W, y = 4 + roll() * 22, w = 12 + roll() * 22, c = mix(sky.base, '#ffffff', .35 - sky.dull * .3); p.box(x, y, w, 3, c); p.box(x + 4, y - 2, w * .5, 2, c); }
  if (e.place === 'beach') {
    gradient(p, 0, horizon, W, 26, mix('#2f5f80', sky.top, .35), mix('#7fb7c2', sky.base, .3));
    for (let i = 0; i < 26; i++) p.box(roll() * W, horizon + 2 + roll() * 22, 3 + roll() * 7, 1, mix('#7fb7c2', '#ffffff', .4));
    p.box(118, horizon - 12, 5, 12, '#e8e4d8'); p.box(118, horizon - 8, 5, 3, '#c24f3b'); p.box(117, horizon - 14, 7, 2, '#c24f3b');
    if (d.kind !== 'storm') { const x = 24 + roll() * 60; p.box(x, horizon + 5, 14, 3, '#e8e2d2'); p.box(x + 5, horizon + 1, 4, 4, '#b5483a'); }
    for (let x = 0; x < W; x++) { const y = 69 + Math.round(Math.sin(x / 13 + e.seq) * 2); p.box(x, y, 1, 1, '#ffffff'); p.box(x, y + 1, 1, H - y, snow ? mix('#e2d2a6', '#f3f5f7', Math.min(.85, d.snow / 100)) : '#dfcfa2'); }
    for (let i = 0; i < 18; i++) p.box(roll() * W, 74 + roll() * 24, 2, 1, '#c9b685');
  } else {
    const grass = snow ? '#e6ebee' : { 봄: '#8fb268', 여름: '#6fa253', 가을: '#a9a45c', 겨울: '#9da37c' }[season];
    p.box(0, horizon, W, H - horizon, grass);
    for (const [x, w, roofs] of [[6, 30, '#7c4a3e'], [112, 38, '#4f6277']]) { p.box(x, horizon - 14, w, 16, '#e6dac3'); p.box(x - 2, horizon - 19, w + 4, 6, roofs); for (let i = 0; i < w / 10 - 1; i++) p.box(x + 4 + i * 10, horizon - 9, 5, 5, sky.day < .4 ? '#ffce73' : '#5b7383'); }
    p.box(0, 58, W, H - 58, snow ? '#dfe3e4' : '#cfc5b0'); for (let y = 62; y < H; y += 8) p.box(0, y, W, 1, snow ? '#cdd4d7' : '#bdb29b');
    p.box(76, 36, 7, 34, '#5e4836'); p.box(70, 30, 5, 3, '#5e4836'); p.box(83, 26, 8, 3, '#5e4836');
    const leaf = SEASON_LEAF[season];
    if (leaf) for (let i = 0; i < 60; i++) p.disc(80 + (roll() - .5) * 52, 22 + (roll() - .5) * 26, 3 + Math.floor(roll() * 4), leaf[i % 2]); else for (let i = 0; i < 9; i++) { const x = 60 + i * 5; p.box(x, 14 + Math.abs(i - 4) * 3, 1, 18, '#5e4836'); if (snow) p.box(x, 13 + Math.abs(i - 4) * 3, 2, 1, '#ffffff'); }
    p.box(98, 66, 24, 3, '#8a6242'); p.box(100, 69, 2, 5, '#54402f'); p.box(118, 69, 2, 5, '#54402f');
    for (let i = 0; i < Math.min(24, d.flowers); i++) { const x = roll() * W, y = 48 + roll() * 8; p.box(x, y, 1, 3, '#55713f'); p.box(x - 1, y - 1, 3, 2, ['#f6f2e6', '#f2d24e', '#ef9441', '#ee8db0', '#a883dd'][i % 5]); }
  }
  if (d.view === 'sun') { p.disc(62, 34, 13, '#ffb45c'); p.disc(62, 34, 9, '#ffe2a0'); p.box(0, horizon, W, 2, '#f2a56b'); for (let i = 0; i < 9; i++) p.box(62 - 14 + i + roll() * 6, horizon + 3 + i * 2.6, 20 - i * 1.4, 1, '#ffd69a'); }
  if (d.view === 'roofs') [[0, '#7c4a3e', 52], [44, '#4f6277', 60], [98, '#a9533f', 62]].forEach(([x, c, w], i) => { const y = 62 + (i % 2) * 7; p.box(x, y + 16, w, 40, '#e6dac3'); for (let r = 0; r < 18; r++) p.box(x - 4 + (17 - r) * .6, y + r, w + 8 - (17 - r) * 1.2, 1, r % 5 ? c : mix(c, '#000000', .18)); for (let k = 0; k < 3; k++) p.box(x + 7 + k * 17, y + 24, 9, 8, sky.day < .4 ? '#ffce73' : '#5b7383'); });
  const close = CLOSE[d.view];
  if (close) { // 가까이 담은 것. 뒤는 흐릿하게 물러난다
    p.c.globalAlpha = .38; p.box(0, 0, W, H, sky.base); p.c.globalAlpha = 1;
    p.c.save(); if (roll() < .5) { p.c.translate(W, 0); p.c.scale(-1, 1); }
    close((x, y, w, h, c) => p.box(50 + x * 3, 92 + y * 3, w * 3, h * 3, c), roll, d); p.c.restore();
    if (d.view === 'who' && people.get(d.who)) figure(p, 66 + roll() * 30, 96, people.get(d.who), 'stand', 3);
  }
  if (!close && d.view !== 'roofs') String(d.people || '').split(',').filter(Boolean).forEach((id, i) => { const who = people.get(id); if (who) figure(p, 34 + i * 26, 90 - (i % 2) * 6, who, i % 2 ? 'back' : 'stand'); });
  if (!close && d.view !== 'roofs') for (let i = 0; i < Math.min(5, d.butterfly); i++) { const x = 20 + roll() * 120, y = 46 + roll() * 20; p.box(x - 2, y, 2, 2, '#f2d24e'); p.box(x + 1, y - 1, 2, 2, '#f2d24e'); }
  if (!close && d.view !== 'roofs') for (let i = 0; i < Math.min(3, d.rabbit); i++) { const x = 16 + roll() * 120; p.box(x, 80, 6, 4, '#f7f4ec'); p.box(x + 5, 77, 3, 4, '#f7f4ec'); p.box(x + 6, 73, 1, 4, '#f7f4ec'); }
  if (d.fox && !close && d.view !== 'roofs') { const x = 110 + roll() * 30; p.box(x, 78, 10, 5, '#d1662f'); p.box(x + 9, 75, 5, 5, '#d1662f'); p.box(x - 6, 78, 6, 3, '#d1662f'); p.box(x - 7, 78, 2, 2, '#f2ece0'); }
  weatherOver(p, d.kind, roll, 0, H);
  if (e.actor === 'yuna') { // 붓자국과 종이 결
    const src = p.c.getImageData(0, 0, W, H), out = p.c.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const sx = Math.max(0, Math.min(W - 1, x + Math.round((roll() - .5) * 4))), sy = Math.max(0, Math.min(H - 1, y + Math.round((roll() - .5) * 2))), k = (sy * W + sx) * 4, o = (y * W + x) * 4, g = 1 + (roll() - .5) * .14; for (let i = 0; i < 3; i++) out.data[o + i] = src.data[k + i] * .86 * g + 34; out.data[o + 3] = 255; }
    p.c.putImageData(out, 0, 0);
  }
  p.el.setAttribute('role', 'img');
  p.el.setAttribute('aria-label', `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 ${e.place === 'beach' ? '바다' : '광장'} ${e.actor === 'yuna' ? '그림' : '사진'}`);
  return p.el;
}

// ── 건물 안 ──
const ROOM = {
  home: ['#e9dcc3', '#a77c55'], cafe: ['#e8d2b0', '#7b5638'], bakery: ['#f1dfbf', '#a9764a'], library: ['#d5cdb9', '#6f553f'], post: ['#dcd9cf', '#8f8779'], records: ['#40404e', '#54433a'], workshop: ['#cdb593', '#8b7355'],
  harbor: ['#b9c7cb', '#7c858a'], station: ['#ddd6c4', '#a39b8d'], lighthouse: ['#e6e3da', '#8d8375'], bath: ['#cfe3e6', '#8fb3bb'], gallery: ['#f1efe9', '#9b8264'],
};
/** 가게마다 놓인 물건 */
const FURNISH = {
  cafe(p) { p.box(6, 58, 52, 20, '#6b4a33'); p.box(6, 56, 52, 3, '#9b7350'); p.box(12, 46, 12, 10, '#c9ccd0'); p.box(15, 49, 6, 3, '#4a5058'); for (const x of [30, 38, 46]) p.box(x, 51, 4, 5, '#f2ece0'); for (const x of [82, 122]) { p.box(x, 72, 20, 3, '#9b7350'); p.box(x + 9, 75, 2, 12, '#54402f'); } p.box(96, 18, 44, 20, '#2f4038'); for (const y of [23, 28, 33]) p.box(101, y, 26, 1, '#d8e0d4'); },
  bakery(p) { p.box(6, 34, 34, 44, '#8b5a44'); p.box(12, 50, 22, 14, '#2b2320'); p.box(15, 57, 16, 5, '#f08c3a'); p.box(60, 60, 80, 20, '#b98c5e'); p.box(60, 58, 80, 3, '#d9b283'); for (let i = 0; i < 9; i++) { p.box(64 + i * 8, 53, 6, 4, i % 3 ? '#c98a45' : '#e3b36b'); p.box(65 + i * 8, 52, 4, 1, '#e3b36b'); } },
  library(p) { for (const x of [4, 48, 118]) { p.box(x, 22, 38, 56, '#5a4231'); for (const y of [26, 40, 54, 66]) { p.box(x + 2, y, 34, 11, '#3d2c20'); for (let i = 0; i < 11; i++) p.box(x + 3 + i * 3, y + 2 + (i * 7) % 3, 2, 9 - (i * 7) % 3, ['#a9533f', '#c08a3e', '#3f6b74', '#6b7f4d', '#7a6bb0'][(i * 5 + y) % 5]); } } p.box(66, 74, 44, 3, '#9b7350'); p.box(70, 77, 2, 12, '#54402f'); p.box(104, 77, 2, 12, '#54402f'); },
  post(p) { p.box(6, 24, 40, 32, '#8a6242'); for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) p.box(8 + x * 8, 26 + y * 7, 6, 5, (x + y) % 3 ? '#f2ece0' : '#54402f'); p.box(60, 60, 70, 20, '#7c6a55'); p.box(60, 58, 70, 3, '#a8906f'); p.box(136, 60, 14, 26, '#c23b34'); p.box(139, 66, 8, 2, '#2b2320'); p.box(74, 20, 34, 22, '#c7a574'); for (const [x, y] of [[78, 24], [90, 26], [82, 33], [97, 34]]) p.box(x, y, 8, 6, '#f6f2e6'); },
  records(p) { for (const x of [6, 56, 106]) { p.box(x, 58, 44, 22, '#6b4a33'); for (let i = 0; i < 10; i++) p.box(x + 3 + i * 4, 50, 3, 10, ['#d9685b', '#4aa39a', '#e3c14f', '#7a6bb0', '#f2ece0'][(i + x) % 5]); } for (const [x, c] of [[14, '#d9685b'], [60, '#e3c14f'], [118, '#4aa39a']]) { p.box(x, 18, 20, 20, c); p.disc(x + 10, 28, 6, '#201c22'); p.disc(x + 10, 28, 2, c); } },
  workshop(p) { p.box(14, 64, 60, 5, '#a8784d'); p.box(18, 69, 4, 16, '#6b4a33'); p.box(66, 69, 4, 16, '#6b4a33'); p.box(28, 60, 22, 4, '#e0c08d'); for (let i = 0; i < 7; i++) { p.box(92 + i * 8, 20, 2, 12, '#7c5b3c'); p.box(90 + i * 8, 18, 6, 4, '#9aa3a8'); } for (let i = 0; i < 6; i++) p.box(110 + (i % 3) * 3, 76 - i * 4, 36, 3, i % 2 ? '#c79a65' : '#b58752'); p.box(84, 74, 12, 12, '#8a6242'); },
  harbor(p) { for (const [x, c] of [[8, '#4f86b8'], [30, '#4f86b8'], [8, '#6a9cc6']]) p.box(x, c === '#6a9cc6' ? 56 : 70, 20, 12, c); for (let i = 0; i < 5; i++) { p.box(12 + i * 7, 68, 5, 2, '#cdd8dd'); } for (let i = 0; i < 12; i++) for (let j = 0; j < 7; j++) p.box(96 + i * 4, 20 + j * 4, 1, 1, '#4a5a60'); p.box(94, 18, 52, 2, '#6b4a33'); p.box(100, 66, 44, 14, '#8d979b'); p.box(100, 64, 44, 3, '#c3cbce'); },
  station(p) { p.box(10, 66, 46, 4, '#8a6242'); p.box(14, 70, 3, 12, '#54402f'); p.box(49, 70, 3, 12, '#54402f'); p.box(70, 20, 50, 24, '#2b3038'); for (const y of [25, 31, 37]) { p.box(74, y, 14, 2, '#f2c46d'); p.box(92, y, 22, 2, '#dfe3e6'); } p.box(128, 52, 24, 34, '#8f9ba0'); p.box(132, 56, 16, 10, '#4c6170'); },
  lighthouse(p) { p.box(60, 60, 40, 24, '#6b7780'); p.disc(80, 46, 15, '#ffe9a8'); p.disc(80, 46, 9, '#fff8dc'); p.box(64, 58, 32, 4, '#4a5058'); p.box(10, 62, 34, 4, '#8a6242'); p.box(14, 66, 3, 18, '#54402f'); p.box(38, 66, 3, 18, '#54402f'); p.box(18, 54, 12, 8, '#3b4148'); p.box(20, 56, 4, 3, '#8fd19e'); p.box(118, 24, 30, 22, '#cfc3a0'); },
  bath(p) { for (let y = 20; y < 60; y += 8) for (let x = 0; x < W; x += 8) p.box(x, y, 7, 7, (x + y) % 16 ? '#dcebed' : '#c3dbdf'); p.box(20, 24, 120, 26, '#5fa4d6'); p.box(60, 26, 40, 24, '#f2f4f7'); p.box(70, 24, 20, 6, '#ffffff'); p.box(20, 66, 120, 24, '#a9cdd3'); p.box(24, 69, 112, 19, '#74b3c0'); for (let i = 0; i < 9; i++) p.box(28 + i * 12, 72 + (i % 3) * 4, 6, 1, '#d6eef0'); },
  gallery(p) { for (const [x, w, c] of [[14, 30, '#7fb7c2'], [62, 36, '#e59db3'], [114, 30, '#8fb268']]) { p.box(x - 2, 22, w + 4, 28, '#6b4a33'); p.box(x, 24, w, 24, c); p.box(x, 38, w, 10, mix(c, '#ffffff', .4)); } p.box(56, 76, 48, 4, '#a8784d'); p.box(60, 80, 3, 8, '#54402f'); p.box(97, 80, 3, 8, '#54402f'); },
  home(p) { p.box(8, 66, 44, 14, '#c9b59a'); p.box(8, 62, 14, 8, '#f6f2e6'); p.box(8, 80, 4, 6, '#6b4a33'); p.box(48, 80, 4, 6, '#6b4a33'); p.box(118, 56, 30, 30, '#8a6242'); p.box(120, 60, 26, 10, '#a77c55'); p.box(120, 72, 26, 11, '#a77c55'); p.box(76, 74, 26, 3, '#9b7350'); p.box(80, 77, 2, 9, '#54402f'); p.box(96, 77, 2, 9, '#54402f'); },
};
/** 주민 모드에서 산 물건 */
const ITEMS = {
  chair: (p) => { p.box(62, 68, 2, 18, '#a8784d'); p.box(62, 76, 12, 2, '#c79a65'); p.box(72, 78, 2, 8, '#a8784d'); },
  shelf: (p) => { p.box(104, 30, 22, 26, '#6b4a33'); for (const y of [33, 45]) for (let i = 0; i < 6; i++) p.box(106 + i * 3, y, 2, 9, ['#a9533f', '#3f6b74', '#e3c14f'][i % 3]); },
  table: (p) => { p.box(70, 84, 40, 4, '#8a5f3c'); p.box(72, 88, 3, 5, '#54402f'); p.box(105, 88, 3, 5, '#54402f'); },
  radio: (p) => { p.box(124, 48, 18, 9, '#7c4a3e'); p.box(126, 50, 6, 5, '#e0c08d'); p.box(135, 51, 4, 1, '#f2c46d'); p.box(139, 42, 1, 6, '#c9ccd0'); },
  poster: (p) => { p.box(12, 24, 16, 22, '#f2ece0'); p.box(13, 25, 14, 12, '#7fb7c2'); p.box(13, 37, 14, 8, '#2f5f80'); },
  plant: (p) => { p.box(142, 78, 10, 9, '#b5613f'); p.disc(147, 71, 7, '#4c8344'); p.disc(144, 67, 4, '#5b9148'); },
  photo: (p) => { p.box(34, 26, 24, 17, '#2b2320'); p.box(36, 28, 20, 7, '#cfe6ee'); p.box(36, 35, 20, 6, '#3f7fa6'); },
  painting: (p) => { p.box(128, 20, 26, 20, '#c39a4d'); p.box(130, 22, 22, 16, '#d6dcc0'); p.disc(141, 28, 5, '#e59db3'); p.box(140, 31, 2, 7, '#5e4836'); },
};
/** 건물 안의 지금 모습. crowd는 안에 있는 사람들 */
export function interior(b, { hour, sky, crowd, items = [] }) {
  const p = paper(96), key = FURNISH[b.id] ? b.id : FURNISH[b.kind] ? b.kind : 'home', [wall, floor] = ROOM[key], light = skyOf(hour, sky);
  p.box(0, 0, W, 60, wall); p.box(0, 0, W, 5, mix(wall, '#000000', .18)); p.box(0, 57, W, 3, mix(wall, '#000000', .25));
  p.box(0, 60, W, 36, floor); for (let y = 66; y < 96; y += 7) p.box(0, y, W, 1, mix(floor, '#000000', .16));
  if (!['bath', 'gallery', 'library', 'records'].includes(key)) { p.box(62, 14, 30, 28, '#6b4a33'); gradient(p, 64, 16, 26, 24, light.top, light.base); p.box(76, 16, 2, 24, '#6b4a33'); weatherOver({ ...p, c: p.c, box: (x, y, w, h, c) => { if (x < 26) p.box(64 + x, y, w, h, c); } }, sky, seeded(9), 16, 38); }
  FURNISH[key](p);
  for (const i of items) ITEMS[i]?.(p);
  crowd.forEach((x, i) => {
    const asleep = x.kind === 'sleep', works = x.kind === 'work' || x.kind === 'overtime';
    if (asleep) figure(p, 28 + i * 18, 68, x, 'lie'); else figure(p, works ? 68 + i * 16 : [86, 114, 142, 100, 128, 58, 72][i % 7], works ? 82 : 91 - (i % 2) * 4, x, x.kind === 'eat' || x.kind === 'leisure' ? 'sit' : 'stand');
  });
  if (light.day < .5) { const lamp = crowd.some((x) => x.kind !== 'sleep'); p.c.globalAlpha = lamp ? .22 : .62; p.box(0, 0, W, 96, lamp ? '#c9772e' : '#10182c'); p.c.globalAlpha = 1; }
  p.el.setAttribute('role', 'img'); p.el.setAttribute('aria-label', `${b.name} 안. ${crowd.length ? crowd.map((x) => x.name).join(', ') : '아무도 없음'}`);
  return p.el;
}
/** 맥의 집 사무실. 정말로 일하는 책상에만 사람이 앉고, 나머지는 커피를 마신다 */
const CREW = { plan: ['#4aa39a', '#3a2c25'], lyrics: ['#d9685b', '#5a4030'], research: ['#6b7f4d', '#20242c'], develop: ['#4f86b8', '#2b2320'], secretary: ['#b07ab8', '#6b4a33'] };
export function bureau(desks, { hour, sky }) {
  const p = paper(84), light = skyOf(hour, sky);
  p.box(0, 0, W, 48, '#dfe3e0'); p.box(0, 0, W, 4, '#b9c0bd'); p.box(0, 46, W, 2, '#a5adaa'); p.box(0, 48, W, 36, '#8f7a63'); for (let y = 54; y < 84; y += 7) p.box(0, y, W, 1, '#7d6a55');
  p.box(8, 10, 40, 24, '#5a6468'); gradient(p, 10, 12, 36, 20, light.top, light.base); p.box(27, 12, 2, 20, '#5a6468');
  p.box(122, 30, 28, 18, '#6b4a33'); p.box(126, 20, 9, 10, '#c9ccd0'); p.box(128, 23, 5, 3, '#4a5058'); for (const x of [139, 144]) p.box(x, 26, 3, 4, '#f2ece0');
  let idle = 0;
  desks.forEach(({ id, state }, i) => {
    const x = 12 + i * 29, [color, hair] = CREW[id], on = state === 'working';
    p.box(x, 62, 23, 3, '#c79a65'); p.box(x + 1, 65, 2, 12, '#8a5f3c'); p.box(x + 20, 65, 2, 12, '#8a5f3c');
    p.box(x + 5, 53, 13, 9, '#2b3038'); p.box(x + 6, 54, 11, 7, on ? '#9fe0c8' : state === 'failed' ? '#d9685b' : '#3d444e'); if (on) for (let k = 0; k < 3; k++) p.box(x + 7, 55 + k * 2, 5 + (k * 3 + i) % 4, 1, '#2f5f50');
    if (on) figure(p, x + 11, 82, { color, hair }, 'back');
    else { const at = 62 + idle++ * 12; figure(p, at, 50 + (idle % 2) * 3, { color, hair }); p.box(at + 5, 39 + (idle % 2) * 3, 3, 3, '#f2ece0'); }
  });
  if (light.day < .5) { p.c.globalAlpha = .2; p.box(0, 0, W, 84, '#c9772e'); p.c.globalAlpha = 1; }
  p.el.setAttribute('role', 'img'); return p.el;
}
/** 재킷이 없는 곡에 제목과 분위기로 그려 주는 재킷 */
export function jacket(title, mood, season) {
  const el = document.createElement('canvas'); el.width = el.height = 32; el.className = 'pixel jacket';
  const c = el.getContext('2d'), roll = seeded([...title].reduce((n, x) => (n * 31 + x.codePointAt(0)) % 4294967296, 7)), box = (x, y, w, h, k) => { c.fillStyle = k; c.fillRect(x, y, w, h); };
  const [top, base] = { 차분한: ['#2f4a6b', '#8fb3bb'], 밝은: ['#7fc0d8', '#f6e6a8'], 쓸쓸한: ['#2a2f4a', '#7a6f8a'], 설레는: ['#d98aa0', '#f6d2a8'], 나른한: ['#b08a5e', '#ecd9b0'], 힘찬: ['#c2452f', '#f0a13a'] }[mood] ?? ['#40566b', '#c8b48f'];
  for (let y = 0; y < 32; y++) box(0, y, 32, 1, mix(top, base, Math.floor(y / 4) / 7));
  const x = 5 + Math.floor(roll() * 20), y = 4 + Math.floor(roll() * 8); box(x, y, 4, 4, '#fff4cf'); box(x - 1, y + 1, 6, 2, '#fff4cf'); box(x + 1, y - 1, 2, 6, '#fff4cf');
  let h = 9 + Math.floor(roll() * 6); for (let i = 0; i < 32; i++) { if (roll() < .4) h = Math.max(5, Math.min(17, h + (roll() < .5 ? -1 : 1))); box(i, 32 - h, 1, h, mix(top, '#10151f', .55)); }
  const dot = { 봄: '#f3a9bd', 여름: '#8fe0a0', 가을: '#e08a3c', 겨울: '#f4f8fb' }[season]; if (dot) for (let i = 0; i < 16; i++) box(Math.floor(roll() * 32), Math.floor(roll() * 32), 1, 1, dot);
  return el;
}
/** 상세 화면에 쓰는 얼굴 */
export function face(who) {
  const el = document.createElement('canvas'); el.width = 20; el.height = 20; el.className = 'pixel face';
  const c = el.getContext('2d'), box = (x, y, w, h, k) => { c.fillStyle = k; c.fillRect(x, y, w, h); };
  box(0, 0, 20, 20, mix(who.color, '#141b26', .65)); box(3, 15, 14, 5, who.color); box(5, 5, 10, 11, '#f0cba8'); box(4, 2, 12, 4, who.hair); box(3, 4, 3, 8, who.hair); box(14, 4, 2, 6, who.hair);
  box(7, 9, 1, 2, '#2b2320'); box(12, 9, 1, 2, '#2b2320'); box(9, 13, 3, 1, '#b56a55');
  return el;
}
