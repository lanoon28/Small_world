// 자연 화면: 지도 위의 꽃과 동물, 그리고 생태 탭(개체 수, 타임랩스, 털색, 유전자, 가계도)
const HUES = [0xf6f2e6, 0xf2d24e, 0xef9441, 0xee8db0, 0xa883dd, 0x5c9be8];
const hue = (h) => HUES[Math.min(5, Math.floor(h * 6))];
const lerp = (stops, v) => {
  let i = stops.findIndex(([at]) => v <= at); if (i <= 0) return stops[Math.max(0, i)][1];
  const [a, ca] = stops[i - 1], [b, cb] = stops[i], f = (v - a) / (b - a), ch = (s) => Math.round(((ca >> s) & 255) * (1 - f) + ((cb >> s) & 255) * f);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
const FUR = { rabbit: [[0, 0xf7f4ec], [.3, 0xdcc39a], [.6, 0x97693f], [1, 0x4b3324]], fox: [[0, 0xb9bcc0], [.5, 0xd1662f], [1, 0x35302f]] };
export const coat = (sp, c) => (sp === 'butterfly' ? hue(c) : lerp(FUR[sp], c));
const css = (c) => `#${c.toString(16).padStart(6, '0')}`;
const SPECIES = [['flower', '꽃', '포기'], ['butterfly', '나비', '마리'], ['rabbit', '토끼', '마리'], ['fox', '여우', '마리']];
const LETTER = { b: 'butterfly', r: 'rabbit', f: 'fox' };
export const isAnimal = (id) => /^[brf]\d+$/.test(id ?? '');
export const animalName = (id) => `${{ b: '나비', r: '토끼', f: '여우' }[id[0]]} ${id.slice(1)}번`;

export function ecology({ map, iso, things, Graphics, shade, make, get, $, flyTo, release, date, cam, openTab }) {
  // ── 지도 위의 자연 ──
  const WW = map.wild, land = map.terrain.filter((_, k) => k % map.W < WW);
  const meadow = new Graphics({ zIndex: -1 }), alive = new Map();
  things.addChild(meadow);
  let grass = null, snow = 0, chosen = null;
  const ring = new Graphics(); ring.ellipse(0, 0, 15, 8).stroke({ color: 0xffe2a0, width: 3 }); ring.visible = false; things.addChild(ring);

  function draw(a) {
    const g = new Graphics(), c = coat(a.sp, a.color), k = (a.young ? .65 : 1) * (.85 + a.size * .3);
    if (a.sp === 'butterfly') {
      const wings = new Graphics(); wings.ellipse(-4, 0, 4, 5).ellipse(4, 0, 4, 5).fill(c).rect(-1, -4, 2, 8).fill(0x2f2a26);
      wings.y = -22; g.addChild(wings); g.wings = wings;
      g.ellipse(0, 0, 3, 1.5).fill({ color: 0x141c26, alpha: .25 });
    } else if (a.sp === 'rabbit') {
      g.ellipse(0, 0, 8, 3.5).fill({ color: 0x141c26, alpha: .28 });
      g.ellipse(-1, -5, 7, 5).fill(c).circle(6, -8, 4).fill(c).rect(4, -17, 2, 7).rect(7, -17, 2, 7).fill(shade(c, .86)).circle(-8, -5, 2.2).fill(shade(c, 1.2)).rect(7, -9, 2, 2).fill(0x2a2220);
    } else {
      g.ellipse(0, 0, 13, 5).fill({ color: 0x141c26, alpha: .3 });
      g.poly([-10, -8, -22, -14, -20, -5]).fill(shade(c, .9)).poly([-22, -14, -18, -12, -20, -8]).fill(0xf2ece0);
      g.rect(-8, -6, 3, 6).rect(5, -6, 3, 6).fill(shade(c, .6)).ellipse(0, -9, 11, 5.5).fill(c);
      g.circle(11, -13, 5).fill(c).poly([7, -16, 8, -23, 11, -17]).poly([12, -17, 15, -23, 15, -15]).fill(shade(c, .75)).poly([14, -13, 20, -10, 13, -9]).fill(0xf2ece0).rect(12, -14, 2, 2).fill(0x201a18);
    }
    g.scale.set(k); g.k = k;
    things.addChild(g);
    return g;
  }
  function receive(eco) {
    grass = eco.grass; snow = eco.snow;
    meadow.clear();
    for (const [c, h, open] of eco.flowers) {
      const x = c % WW, y = Math.floor(c / WW), [sx, sy] = iso(x, y), n = (c * 7919) % 97, color = hue(h);
      for (let i = 0; i < 4; i++) {
        const px = sx - 16 + ((n * (i + 3) * 5) % 32), py = sy - 5 + ((n * (i + 2) * 3) % 10);
        meadow.rect(px, py - 5, 2, 6).fill(0x55713f);
        if (open > .1 + i * .18) meadow.rect(px - 2, py - 9, 6, 5).fill(color).rect(px, py - 8, 2, 2).fill(0xf0c04a);
      }
    }
    const seen = new Set();
    for (const a of eco.animals) {
      seen.add(a.id);
      const old = alive.get(a.id);
      if (!old) { alive.set(a.id, { ...a, g: draw(a), px: a.x, py: a.y, tx: a.x, ty: a.y, wait: Math.random() * 4 }); continue; }
      if (old.young !== a.young) { old.g.destroy({ children: true }); old.g = draw(a); }
      if (old.x !== a.x || old.y !== a.y) { old.tx = a.x; old.ty = a.y; old.wait = 0; }
      Object.assign(old, a);
    }
    for (const [id, a] of alive) if (!seen.has(id)) { a.g.destroy({ children: true }); alive.delete(id); }
    if (panel) refreshAnimal();
  }
  /** 자리는 한 시간에 한 번 정해지고, 그 사이의 작은 움직임은 보기 좋으라고 화면에서만 더한다 */
  function animate(dt, houses) {
    const now = performance.now() / 1000;
    ring.visible = false;
    for (const a of alive.values()) {
      a.g.visible = a.out;
      if (!a.out) continue;
      const dx = a.tx - a.px, dy = a.ty - a.py, d = Math.hypot(dx, dy), v = { butterfly: 1.1, rabbit: 1.8, fox: 1.5 }[a.sp];
      if (d > .03) { const s = Math.min(1, (v * dt) / d); a.px += dx * s; a.py += dy * s; a.g.scale.x = (dx - dy < 0 ? -1 : 1) * a.g.k; }
      else if ((a.wait -= dt) < 0) { a.wait = a.sp === 'butterfly' ? Math.random() * 2 : 1 + Math.random() * 7; a.tx = a.x + (Math.random() - .5) * .8; a.ty = a.y + (Math.random() - .5) * .8; }
      const [sx, sy] = iso(a.px, a.py), moving = d > .03;
      a.g.position.set(sx, sy - (moving && a.sp !== 'butterfly' ? Math.abs(Math.sin(now * (a.sp === 'rabbit' ? 9 : 6))) * (a.sp === 'rabbit' ? 6 : 2) : 0));
      if (a.g.wings) { a.g.wings.scale.x = .35 + Math.abs(Math.sin(now * 11 + a.px)) * .65; a.g.wings.y = -22 + Math.sin(now * 2 + a.py) * 4; }
      let z = a.px + a.py;
      for (const b of houses) if (a.px >= b.x + b.w - .5 || a.py >= b.y + b.h - .5) z = Math.max(z, Math.abs(b.z - z) < 4 ? b.z + .1 : z);
      a.g.zIndex = z;
      if (a.id === chosen) { ring.visible = true; ring.position.set(sx, sy); ring.zIndex = z - .01; }
    }
  }
  /** 지도에서 누른 곳에 있는 동물 */
  function hit(wx, wy) {
    let best = null, near = 22 / Math.min(1.4, cam.zoom);
    for (const a of alive.values()) {
      if (!a.out) continue;
      const d = Math.hypot(a.g.x - wx, a.g.y - (a.sp === 'butterfly' ? 22 : 8) - wy);
      if (d < near) { near = d; best = a.id; }
    }
    return best;
  }

  // ── 생태 탭 ──
  let data = null, future = null, mode = 'past', at = 0, playing = null, gene = 'rabbit', panel = null;
  const frames = () => (mode === 'past' ? data.frames : future.frames);
  const md = (t) => { const d = date(t); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
  const ymd = (t) => `${date(t).getUTCFullYear()}년 ${md(t)}`;
  const W = 304, HGT = 44;
  const svg = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  let ui = null;

  async function open() {
    stop(); panel = null; chosen = null;
    data = await get('/api/eco');
    if (mode === 'past') at = data.frames.length - 1;
    build();
  }
  function stop() { clearInterval(playing); playing = null; if (ui?.play) ui.play.textContent = '재생'; }
  function build() {
    const box = $('eco'); ui = { rows: {} };
    const seg = make('div', 'seg');
    for (const [k, t] of [['past', '지금까지'], ['next', '1년 내다보기']]) {
      const b = make('button', '', t); b.setAttribute('aria-pressed', String(mode === k));
      b.onclick = () => choose(k); seg.append(b);
    }
    ui.note = make('p', 'dim small', mode === 'past' ? '매일 정오에 센 기록입니다. 마지막은 지금 모습입니다.' : '지금 자연을 복제해 1년을 미리 돌린 한 가지 가능성입니다. 사람이 없는 상태라 실제와는 다르게 흘러갑니다.');
    ui.day = make('p', 'day');
    ui.map = make('canvas'); ui.map.width = 616; ui.map.height = 330; ui.map.setAttribute('role', 'img');
    ui.play = make('button', 'play', '재생'); ui.play.onclick = play;
    ui.slide = make('input'); ui.slide.type = 'range'; ui.slide.min = 0; ui.slide.max = frames().length - 1; ui.slide.setAttribute('aria-label', '날짜');
    ui.slide.oninput = () => { stop(); show(Number(ui.slide.value)); };
    const bar = make('div', 'player'); bar.append(ui.play, ui.slide); bar.hidden = frames().length < 2;
    box.replaceChildren(seg, ui.note, ui.day, ui.map, bar, make('p', 'dim small', '큰 점은 여우, 중간 점은 토끼(털색 그대로), 작은 점은 나비와 꽃입니다.'));

    box.append(make('h3', '', '개체 수'));
    for (const [key, name, unit] of SPECIES) box.append(chart(key, name, unit));
    const fs = frames(), axis = make('div', 'row small'); axis.append(make('span', 'dim', md(fs[0].at)), make('span', 'dim', fs.length > 1 ? md(fs.at(-1).at) : '')); box.append(axis);

    ui.fur = make('div'); box.append(make('h3', '', '사는 곳별 토끼 털색'), ui.fur);
    const pick = make('div', 'seg');
    for (const [key, name] of SPECIES.slice(1)) { const b = make('button', '', name); b.onclick = () => { gene = key; show(at); }; b.dataset.sp = key; pick.append(b); }
    ui.pick = pick; ui.genes = make('div', 'genes'); box.append(make('h3', '', '평균 유전자'), pick, ui.genes);
    ui.kinds = make('div'); box.append(make('h3', '', '지금 사는 종'), ui.kinds);
    const news = make('ol', 'events');
    for (const e of (mode === 'past' ? data.news : future.news).slice(0, 40)) {
      const li = make('li'), b = make('button'); b.append(make('time', '', md(e.at).replace('월 ', '/').replace('일', '')), make('span', 'text', e.text)); if (e.reason) b.append(make('span', 'reason', e.reason));
      b.onclick = () => { if (mode === 'past') { if (isAnimal(e.actor)) openAnimal(e.actor); else if (e.place) flyTo(e.place); } else { stop(); const i = fs.findIndex((f) => f.at >= e.at); show(i < 0 ? fs.length - 1 : i); box.scrollTop = 0; } };
      li.append(b); news.append(li);
    }
    box.append(make('h3', '', '자연의 큰일'), news);
    show(at);
  }
  async function choose(k) {
    if (k === mode) return;
    stop();
    if (k === 'next') {
      ui.note.textContent = '1년을 미리 돌려 보는 중입니다. 몇 초 걸립니다.';
      try { const r = await get('/api/eco/future'); if (!r.frames.length) throw 0; future = r; } catch { ui.note.textContent = '내다보지 못했습니다. 잠시 뒤 다시 눌러 주세요.'; return; }
    }
    mode = k; at = k === 'next' ? 0 : data.frames.length - 1;
    build();
    if (k === 'next') play();
  }
  function play() {
    if (playing) { stop(); return; }
    if (at >= frames().length - 1) at = 0;
    ui.play.textContent = '멈춤';
    playing = setInterval(() => { if (at >= frames().length - 1 || $('eco').hidden) { stop(); return; } show(at + 1); }, Math.max(60, Math.min(400, 24000 / frames().length)));
  }
  /** 종마다 따로 그린다. 여우와 토끼는 수가 열 배씩 달라 한 축에 놓지 않는다. */
  function chart(key, name, unit) {
    const fs = frames(), vals = fs.map((f) => f[key] ?? 0), top = Math.max(4, ...vals), x = (i) => (fs.length < 2 ? W : 3 + (i / (fs.length - 1)) * (W - 7)), y = (v) => HGT - 3 - (v / top) * (HGT - 9);
    const box = make('div', 'species'), head = make('div', 'row'), n = make('strong');
    head.append(make('span', '', name), n);
    const s = svg('svg', { viewBox: `0 0 ${W} ${HGT}`, role: 'img', 'aria-label': `${name} 수, 가장 많을 때 ${top}` });
    s.append(svg('line', { x1: 0, x2: W, y1: HGT - 3, y2: HGT - 3, class: 'base' }), svg('polyline', { points: vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '), class: 'line' }));
    const cross = svg('line', { y1: 0, y2: HGT - 3, class: 'cross' }), dot = svg('circle', { r: 4, class: 'dotmark' }); s.append(cross, dot);
    s.onpointermove = s.onpointerdown = (e) => { if (fs.length < 2) return; stop(); const r = s.getBoundingClientRect(); show(Math.max(0, Math.min(fs.length - 1, Math.round(((e.clientX - r.left) / r.width * W - 3) / (W - 7) * (fs.length - 1))))); };
    box.append(head, s);
    ui.rows[key] = (i) => { n.textContent = `${vals[i]}${unit}`; for (const [k, v] of [['x1', x(i)], ['x2', x(i)]]) cross.setAttribute(k, v); dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(vals[i])); };
    return box;
  }
  const FURS = [['흰', .05], ['크림색', .3], ['갈색', .58], ['짙은 갈색', .95]];
  function show(i) {
    at = i;
    const f = frames()[i], fs = frames();
    ui.slide.value = i;
    ui.day.textContent = `${ymd(f.at)}, ${f.warm}도`;
    for (const r of Object.values(ui.rows)) r(i);
    paint(f);
    ui.fur.replaceChildren(...f.fur.split(';').map((part) => {
      const [region, list] = part.split('='), n = list.split(',').map(Number), sum = n.reduce((a, b) => a + b, 0), row = make('div', 'fur'), bar = make('div', 'stack');
      n.forEach((k, j) => { if (!k) return; const s = make('i'); s.style.flex = k; s.style.background = css(coat('rabbit', FURS[j][1])); s.title = `${FURS[j][0]} ${k}마리`; bar.append(s); });
      row.append(make('span', '', data.regions[region]), bar, make('span', 'dim', sum ? `${sum}마리, 갈색 ${Math.round(((n[2] + n[3]) / sum) * 100)}%` : '없음'));
      return row;
    }));
    for (const b of ui.pick.children) b.setAttribute('aria-pressed', String(b.dataset.sp === gene));
    const first = data.frames.find((x) => x[`${gene}Genes`]) ?? fs.find((x) => x[`${gene}Genes`]), start = first?.[`${gene}Genes`].split(' ').map(Number), now = f[`${gene}Genes`]?.split(' ').map(Number);
    ui.genes.replaceChildren(...(now ? [make('p', 'dim small', `평균 ${f[`${gene}Gen`]}세대. 가는 줄은 ${md(first.at)}, 점은 이날의 값입니다.`), ...now.map((v, j) => geneRow(data.genes[j], v, start[j]))] : [make('p', 'dim', '이날에는 살고 있지 않습니다.')]));
    ui.kinds.replaceChildren(...f.kinds.split(';').filter(Boolean).map((x) => { const [, name, n] = x.split('='), d = make('div', 'row'); d.append(make('span', '', name), make('span', 'dim', `${n}마리`)); return d; }));
  }
  function geneRow(name, v, before) {
    const row = make('div', 'gene'), track = make('div', 'track'), dot = make('i'), d = before === undefined ? 0 : v - before;
    if (before !== undefined) { const tick = make('b'); tick.style.left = `${before * 100}%`; track.append(tick); }
    dot.style.left = `${v * 100}%`; track.append(dot);
    row.append(make('span', '', name), track, make('span', 'dim', before === undefined ? v.toFixed(2) : Math.abs(d) < .005 ? '그대로' : `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}`));
    return row;
  }
  const LAND = { road: 0x8f8a7e, path: 0x9a8a6b, plaza: 0xa39b89, sand: 0xcdbd92, sea: 0x35617d, rail: 0x6b655d, pier: 0x8d6b48, ferry: 0x35617d };
  function paint(f) {
    const c = ui.map.getContext('2d'), hw = 7, hh = 3.5, ox = 308, oy = 8, pos = (k) => { const x = k % WW, y = Math.floor(k / WW); return [ox + (x - y) * hw, oy + (x + y) * hh]; };
    c.fillStyle = '#16202e'; c.fillRect(0, 0, 616, 330);
    for (let k = 0; k < land.length; k++) {
      const t = land[k], x = k % WW, y = Math.floor(k / WW), g = f.grass[(y >> 1) * (WW / 2) + (x >> 1)], [sx, sy] = pos(k);
      const base = LAND[t] ?? lerp(t === 'forest' ? [[0, 0x6f6448], [1, 0x2f5a37]] : [[0, 0xa8976a], [1, 0x5e8a47]], g === '.' ? .5 : Number(g) / 9);
      c.fillStyle = css(base); c.beginPath(); c.moveTo(sx, sy - hh); c.lineTo(sx + hw + .5, sy); c.lineTo(sx, sy + hh + .5); c.lineTo(sx - hw - .5, sy); c.fill();
    }
    c.fillStyle = '#d9d2c3';
    for (const b of map.buildings) if (b.x < WW) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) { const [sx, sy] = pos(y * WW + x); c.fillRect(sx - 5, sy - 5, 10, 7); }
    for (let i = 0; i < f.flowers.length; i += 4) { const [sx, sy] = pos(parseInt(f.flowers.slice(i, i + 3), 36)); c.fillStyle = css(hue(parseInt(f.flowers[i + 3], 36) / 35)); c.fillRect(sx - 1.5, sy - 1.5, 3, 3); }
    for (const want of ['b', 'r', 'f']) for (let i = 0; i < f.animals.length; i += 5) {
      if (f.animals[i] !== want) continue;
      const [sx, sy] = pos(parseInt(f.animals.slice(i + 1, i + 4), 36)), r = { b: 2.5, r: 4.5, f: 7 }[want];
      c.beginPath(); c.arc(sx, sy, r, 0, 7); c.fillStyle = css(coat(LETTER[want], parseInt(f.animals[i + 4], 36) / 35)); c.fill();
      c.lineWidth = 1.5; c.strokeStyle = '#141c26'; c.stroke();
    }
    ui.map.setAttribute('aria-label', `${ymd(f.at)}의 섬. ${SPECIES.map(([k, n, u]) => `${n} ${f[k]}${u}`).join(', ')}`);
  }

  // ── 동물 하나 ──
  async function openAnimal(id) {
    openTab('eco', true);
    stop(); panel = id; chosen = id;
    const a = alive.get(id); if (a) flyToAnimal(a);
    await refreshAnimal(true);
  }
  function flyToAnimal(a) { release(); [cam.tx, cam.ty] = iso(a.x, a.y); if (cam.zoom < 1.4) cam.zoom = 1.8; }
  async function refreshAnimal(reset) {
    const id = panel, d = await get(`/api/animal?id=${id}`);
    if (panel !== id) return;
    const box = $('eco'), top = box.scrollTop, back = make('button', 'back', '← 생태계'), h = make('h2'), dot = make('i', 'dot'), n = d.now, born = d.born, sp = LETTER[id[0]];
    back.onclick = open;
    const genes = n?.genes ?? born?.data.g.split(' ').map(Number);
    if (genes) dot.style.background = css(coat(sp, genes[7]));
    h.append(dot, animalName(id), make('small', '', n && n.kind !== { b: '나비', r: '토끼', f: '여우' }[id[0]] ? n.kind : ''));
    const row = (a, b) => { const r = make('div', 'row'); r.append(make('span', '', a), typeof b === 'string' ? make('span', 'dim', b) : b); return r; };
    const link = (who, dead) => { const b = make('button', 'link', `${animalName(who)}${dead ? ' (죽음)' : ''}`); b.onclick = () => openAnimal(who); return b; };
    const out = [back, h];
    if (n) out.push(make('p', '', `${n.color} ${n.sex ? '수컷' : '암컷'}, ${n.region}에 산다.${n.pregnant ? ' 새끼를 뱄다.' : ''}`), row('나이', `${n.age}일 (타고난 수명 ${n.span}일)`), row('기운', `${Math.round(n.energy * 100)}%`), row('세대', `${n.gen}세대`));
    else if (d.died) out.push(make('p', '', `${md(d.died.at)}에 죽었다. ${d.died.reason}. ${d.died.data.days}일을 살았다.`));
    if (d.died?.other) out.push(row('잡은 여우', link(d.died.other, false)));
    out.push(make('h3', '', '부모'));
    if (born) out.push(row('어미', link(born.other, d.dead.includes(born.other))), row('아비', link(born.data.dad, d.dead.includes(born.data.dad))), row('태어난 날', md(born.at)));
    else out.push(make('p', 'dim', '산 너머에서 온 첫 세대라 부모 기록이 없습니다.'));
    out.push(make('h3', '', `자식 ${d.children.length}마리`));
    const kids = make('div', 'kids'); kids.append(...d.children.map((c) => link(c.id, c.dead))); out.push(d.children.length ? kids : make('p', 'dim', '아직 기록된 자식이 없습니다.'));
    if (genes) { const g = make('div', 'genes'); g.append(...genes.map((v, i) => geneRow(d.genes[i], v))); out.push(make('h3', '', '유전자'), g); }
    box.replaceChildren(...out); box.scrollTop = reset ? 0 : top;
  }
  const close = () => { stop(); panel = null; chosen = null; };
  return { receive, animate, hit, open, openAnimal, close, clear() { for (const a of alive.values()) a.g.destroy({ children: true }); alive.clear(); }, ground: () => ({ grass, snow }) };
}
