// 세계 탭: 가 본 땅만 그려지는 지도와, 멀리 옮겨 간 사람들의 살림
const COLOR = { d: '#1d4460', s: '#2f6886', a: '#d9c68f', g: '#7fa05c', f: '#4a7448', h: '#8c8461', p: '#b9b6ac', r: '#5b9fc0' };
const HOME = { grass: 'g', garden: 'g', field: 'g', flower: 'g', forest: 'f', road: 'a', path: 'a', plaza: 'a', rail: 'a', sand: 'a', pier: 'a', bridge: 'a', sea: 's', ferry: 's', river: 'r' };
const N = 24;
export function atlas({ make, get, $, map, date, personName, learn, eventItem, onPerson, eye, go }) {
  const md = (t) => { const d = date(t); return `${d.getUTCFullYear()}. ${d.getUTCMonth() + 1}. ${d.getUTCDate()}.`; };
  const row = (a, b) => { const d = make('div', 'row'); d.append(make('span', '', a), make('span', 'dim', b)); return d; };
  const bar = (f) => { const b = make('div', 'bar money'), i = make('i'); i.style.width = `${Math.max(0, Math.min(1, f)) * 100}%`; b.append(i); return b; };
  let picked = null, data = null, asked = 0, dot = null, frame = null;

  function draw(canvas, d) {
    const spots = [{ x: 0, y: 0, home: true }, ...d.regions], xs = spots.map((r) => r.x), ys = spots.map((r) => r.y);
    const x0 = Math.min(...xs) - 1, y0 = Math.min(...ys) - 1, w = Math.max(...xs) - x0 + 2, h = Math.max(...ys) - y0 + 2;
    canvas.width = w * N; canvas.height = h * N;
    const g = canvas.getContext('2d'); g.fillStyle = '#131c28'; g.fillRect(0, 0, canvas.width, canvas.height);
    // 가 보지 않은 곳은 옅은 안개
    for (let b = 0; b < canvas.height; b++) for (let a = 0; a < canvas.width; a++) { const k = Math.sin((a + x0 * N) * 12.9898 + (b + y0 * N) * 78.233) * 43758.5453, f = k - Math.floor(k); if (f < .12) { g.fillStyle = `rgb(255 255 255 / ${f < .03 ? .07 : .03})`; g.fillRect(a, b, 1, 1); } }
    for (const r of spots) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = r.home ? HOME[map.terrain[Math.floor((j * map.H) / N) * map.W + Math.floor((i * map.W) / N)]] ?? 'g' : r.tiles[j * N + i];
      g.fillStyle = COLOR[k]; g.fillRect((r.x - x0) * N + i, (r.y - y0) * N + j, 1, 1);
      if ((i * 5 + j * 3) % 7 === 0) { g.fillStyle = 'rgb(255 255 255 / .06)'; g.fillRect((r.x - x0) * N + i, (r.y - y0) * N + j, 1, 1); }
    }
    for (const r of spots) { // 마을은 지붕으로, 빈 마을은 지붕 없는 벽으로
      const n = r.home ? 9 : r.people.length ? 2 + r.built.filter((b) => b === 'house').length : r.empty ? 2 : 0;
      const land = r.home ? null : [...r.tiles].map((t, i) => [t, i]).filter(([t]) => t === 'g' || t === 'f').map(([, i]) => i);
      for (let i = 0; i < n; i++) {
        const c = r.home ? (9 + (i % 3) * 3) + (8 + Math.floor(i / 3) * 3) * N : land[Math.floor(((i + 0.5) / n) * land.length)] ?? 300, px = (r.x - x0) * N + (c % N), py = (r.y - y0) * N + Math.floor(c / N);
        g.fillStyle = r.empty ? '#5d574c' : '#f1e6cf'; g.fillRect(px - 1, py, 2, 1); if (!r.empty) { g.fillStyle = '#b5523f'; g.fillRect(px - 1, py - 1, 2, 1); }
      }
    }
    frame = { x0, y0, w, h, spots }; return frame;
  }

  function chart(d) {
    const box = make('div', 'atlas'), canvas = make('canvas'); box.append(canvas);
    canvas.setAttribute('aria-hidden', 'true');
    const { x0, y0, w, h } = draw(canvas, d); box.style.aspectRatio = `${w} / ${h}`;
    dot = make('i', 'eye'); dot.setAttribute('aria-hidden', 'true'); box.append(dot);
    for (const r of [{ id: 'home', x: 0, y: 0, name: '청사포', people: d.home }, ...d.regions]) {
      const n = r.id === 'home' ? r.people : r.people.length, b = make('button', picked === r.id ? 'here' : '');
      Object.assign(b.style, { left: `${((r.x - x0) / w) * 100}%`, top: `${((r.y - y0) / h) * 100}%`, width: `${100 / w}%`, height: `${100 / h}%` });
      // 찾아낸 곳이 많아지면 이름이 겹치므로 사람이 살거나 살았던 곳과 고른 곳만 적는다
      if (w <= 6 || n || r.empty || picked === r.id) b.append(make('span', '', r.name)); b.title = r.name; b.setAttribute('aria-label', n ? `${r.name}, ${n}명` : r.empty ? `${r.name}, 빈 마을` : r.name); if (n) b.append(make('small', '', `${n}명`)); else if (r.empty) b.append(make('small', '', '빈 마을'));
      b.setAttribute('aria-pressed', String(picked === r.id));
      b.onclick = () => { if (picked !== r.id) go(r.id === 'home' ? null : r.id); picked = r.id === 'home' || picked === r.id ? null : r.id; render(); if (picked) $('atlas').querySelector('.region')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
      box.append(b);
    }
    return box;
  }

  function region(r) {
    const box = make('div', 'region'), out = [make('h3', '', r.name), make('p', 'dim', `${r.way}의 ${r.kind}${r.traits ? `. ${r.traits}` : ''}`), row('처음 본 사람', `${personName(r.found.by)}, ${md(r.found.at)}`)];
    const b = make('button', 'go', '가 보기'); b.onclick = () => go(r.id); out.splice(2, 0, b);
    if (r.people.length) out.splice(3, 0, make('p', 'dim small', '땅과 나무, 지은 것과 사는 사람은 기록 그대로입니다. 이곳의 살림은 하루에 한 번만 셈하므로, 집의 자리와 낮 동안의 움직임은 이번 주에 하는 일에 맞추어 그린 것입니다.'));
    if (!r.livable) out.push(make('p', 'dim small', '마실 물이나 집 지을 땅이 없어 사람이 살 수 없는 곳입니다.'));
    if (r.first) out.push(row('처음 자리 잡은 사람', `${personName(r.first.by)}, ${md(r.first.at)}`));
    if (r.empty) out.push(row('빈 마을이 된 날', md(r.empty)));
    if (r.people.length) {
      out.push(row('사는 사람', `${r.people.length}명 / ${r.rooms}명까지`));
      const list = make('ul', 'folk');
      for (const p of r.people) { const li = make('li'), b = make('button', 'row'), dot = make('span', 'dot'), name = make('span'); dot.style.background = p.color; name.append(dot, ` ${p.name} ${p.age}살`); b.append(name, make('span', 'dim', p.kin || (p.friend ? `${p.friend}의 벗` : ''))); b.dataset.who = p.id; b.onclick = () => onPerson(p, r, li); li.append(b); list.append(li); }
      out.push(list, row('곳간', r.hungry ? `먹을 것이 떨어진 지 ${r.hungry}일` : `${r.days}일치`), bar(r.food / r.store), row('숲', r.trees < r.wood0 * 0.5 ? '절반 넘게 베어 냄' : r.trees < r.wood0 * 0.85 ? '조금 줄어듦' : '울창함'), bar(r.trees / Math.max(1, r.wood0, r.trees)), row('이번 주에 하는 일', r.plan + (r.need ? ` ${Math.round((r.work / r.need) * 100)}%` : '')));
      if (r.why) out.push(make('p', 'quote', `“${r.why.text}” ${personName(r.why.who)}`));
    }
    for (const f of r.feuds) out.push(row('등을 진 곳', `${f.name}, ${md(f.since)}부터`));
    if (r.customs.length) { out.push(make('p', 'dim small', '이곳의 풍습')); for (const x of r.customs) { const b = make('div', 'law'); b.append(make('strong', '', x.title), make('p', '', `${x.way}.`), make('p', 'quote', `“${x.why}” ${personName(x.by)}`)); out.push(b); } }
    const built = new Map(); for (const b of r.names) built.set(b, (built.get(b) ?? 0) + 1);
    if (built.size) out.push(row(r.empty ? '남은 것' : '지은 것', [...built].map(([k, n]) => (n > 1 ? `${k} ${n}` : k)).join(', ')));
    if (r.news.length) { const ol = make('ol', 'events'); ol.append(...r.news.map((e) => { const li = eventItem(e); li.querySelector('time').textContent = `${date(e.at).getUTCMonth() + 1}/${date(e.at).getUTCDate()}`; return li; })); out.push(make('h3', '', '이곳에서 있었던 일'), ol); }
    box.append(...out); return box;
  }

  function render() {
    const d = data, out = [chart(d)];
    if (d.trip) out.push(make('p', '', d.trip.out ? `${personName(d.trip.who)}, ${d.trip.way}으로 떠난 지 ${Math.max(1, Math.round((d.t - d.trip.left) / 86400))}일째입니다. ${date(d.trip.back).getUTCDate()}일 저녁에 돌아올 예정입니다.` : `${personName(d.trip.who)}, 내일 아침 ${d.trip.way}으로 길을 나섭니다.`));
    const r = d.regions.find((x) => x.id === picked);
    if (r) out.push(region(r));
    else if (!d.regions.length) out.push(make('p', 'dim', '아직 아무도 마을 바깥에 나가 보지 않았습니다. 궁금해진 주민이 길을 나서면 그곳부터 지도가 그려집니다.'));
    else {
      out.push(make('p', 'dim small', `지금까지 ${d.regions.length}곳을 찾아냈습니다. 지도에서 한 곳을 누르면 자세히 보입니다.`));
      const far = d.regions.reduce((n, x) => n + x.people.length, 0); out.push(row('온 세계에 사는 사람', `${d.home + far}명`));
      const list = make('ul', 'folk');
      for (const x of [...d.regions].sort((a, b) => b.people.length - a.people.length || b.found.at - a.found.at)) { const li = make('li'), b = make('button', 'row'); b.append(make('span', '', x.name), make('span', 'dim', x.people.length ? `${x.people.length}명, ${x.hungry ? '굶주림' : x.plan}` : x.empty ? '빈 마을' : x.livable ? `${x.kind}, 아무도 살지 않음` : x.kind)); b.onclick = () => { picked = x.id; render(); go(x.id); }; li.append(b); list.append(li); }
      out.push(list);
    }
    $('land').replaceChildren(...out);
  }
  /** region을 주면 그곳을, who까지 주면 그 사람의 이야기도 펼친다 */
  async function open(region, who) { if (region) picked = region; const n = ++asked, d = await get('/api/land'); if (n !== asked) return; data = d; for (const r of d.regions) for (const p of r.people) learn(p); if (picked && !d.regions.some((r) => r.id === picked)) picked = null; render(); if (who) { const b = $('land').querySelector(`[data-who="${who}"]`); b?.click(); b?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }
  /** 큰 지도에서 보고 있는 자리를 작은 지도에 점으로 찍는다 */
  function mark() {
    if (!dot || !frame || $('atlas').hidden) return;
    const { id, x, y } = eye(), r = frame.spots.find((s) => (s.home ? 'home' : s.id) === id); dot.hidden = !r; if (!r) return;
    const left = `${(((r.x - frame.x0 + x) / frame.w) * 100).toFixed(1)}%`, top = `${(((r.y - frame.y0 + y) / frame.h) * 100).toFixed(1)}%`; if (dot.style.left !== left) dot.style.left = left; if (dot.style.top !== top) dot.style.top = top;
  }
  return { open, mark };
}
