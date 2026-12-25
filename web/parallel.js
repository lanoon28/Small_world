// 평행세계: 지금 마을을 복제해 조건 하나만 바꾼 세계와 그대로 둔 세계를 나란히 본다
export function parallel({ make, get, $, date, notice }) {
  const W = 304, H = 58, svg = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const md = (t) => { const d = date(t); return `${d.getUTCFullYear()}. ${d.getUTCMonth() + 1}. ${d.getUTCDate()}.`; };
  const UNIT = { species: '종', flower: '포기', butterfly: '마리', rabbit: '마리', fox: '마리', price: '원', people: '명', world: '명', ties: '명', shut: '곳' };
  const fmt = (v, k) => (v === null ? '없음' : `${(k === 'ties' || k === 'species' || k === 'shut' ? Math.round(v * 10) / 10 : Math.round(k === 'price' ? v * 10 : v)).toLocaleString('ko-KR')}${UNIT[k]}`);
  const mean = (xs) => { const v = xs.filter((x) => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  let info = null, shown = null, picked = 'drought', timer = 0, choice = { days: 365, set: null }, marks = [], at = 0;

  const span = (days) => (days >= 3650 ? '10년' : days >= 1095 ? '3년' : '1년');
  const runsOf = (x, c) => x.results.filter((r) => r.condition === c).map((r) => r.line.series);
  /** 마지막 4분의 1 동안의 평균. 세계마다 하나씩 */
  const ends = (x, c, k) => runsOf(x, c).map((s) => mean(s[k].slice(-Math.ceil(s[k].length / 4))));
  /** 되풀이한 값이 하나도 겹치지 않아야 뚜렷하다고 본다 */
  function verdict(x, c, k) {
    const a = ends(x, 'natural', k), b = ends(x, c, k);
    if (a.includes(null) || b.includes(null)) return { a: mean(a), b: mean(b), clear: null };
    const up = Math.min(...b) > Math.max(...a), down = Math.max(...b) < Math.min(...a);
    return { a: mean(a), b: mean(b), clear: up ? 1 : down ? -1 : 0 };
  }

  function chart(x, k) {
    const base = runsOf(x, 'natural').map((s) => s[k]), alt = runsOf(x, picked).map((s) => s[k]), n = base[0].length, all = [...base, ...alt].flat().filter((v) => v !== null);
    if (!all.length || alt.every((s) => s.every((v) => v === null))) return null;
    const top = Math.max(1, ...all) * 1.08, X = (i) => 4 + (i / Math.max(1, n - 1)) * (W - 8), Y = (v) => H - 3 - (v / top) * (H - 8), idx = [...Array(n).keys()];
    const col = (set, i) => set.map((s) => s[i]).filter((v) => v !== null), line = (set) => idx.filter((i) => col(set, i).length).map((i) => `${X(i).toFixed(1)},${Y(mean(col(set, i))).toFixed(1)}`).join(' ');
    const band = (set) => { const ok = idx.filter((i) => col(set, i).length); return [...ok.map((i) => `${X(i).toFixed(1)},${Y(Math.max(...col(set, i))).toFixed(1)}`), ...ok.reverse().map((i) => `${X(i).toFixed(1)},${Y(Math.min(...col(set, i))).toFixed(1)}`)].join(' '); };
    const box = make('div', 'species'), head = make('div', 'row'), now = make('span', 'pair'), s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${info.metrics[k]}. 그대로 둔 세계 끝 무렵 ${fmt(mean(ends(x, 'natural', k)), k)}, ${info.conditions[picked].name} ${fmt(mean(ends(x, picked, k)), k)}` });
    head.append(make('span', '', info.metrics[k]), now);
    s.append(svg('line', { x1: 0, x2: W, y1: H - 3, y2: H - 3, class: 'base' }), svg('polygon', { points: band(base), class: 'band' }), svg('polygon', { points: band(alt), class: 'band alt' }), svg('polyline', { points: line(base), class: 'line plain' }), svg('polyline', { points: line(alt), class: 'line' }));
    const cross = svg('line', { y1: 0, y2: H - 3, class: 'cross' }), a = svg('circle', { r: 4, class: 'dotmark plain' }), b = svg('circle', { r: 4, class: 'dotmark' }); s.append(cross, a, b);
    s.onpointermove = s.onpointerdown = (e) => { const r = s.getBoundingClientRect(); point(Math.max(0, Math.min(n - 1, Math.round((((e.clientX - r.left) / r.width) * W - 4) / (W - 8) * (n - 1))))); };
    s.onpointerleave = () => point(n - 1);
    marks.push((i) => { const u = mean(col(base, i)), v = mean(col(alt, i)); now.replaceChildren(make('span', 'dim', fmt(u, k)), make('strong', '', fmt(v, k))); cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); for (const [d, q] of [[a, u], [b, v]]) { d.style.display = q === null ? 'none' : ''; if (q !== null) { d.setAttribute('cx', X(i)); d.setAttribute('cy', Y(q)); } } });
    box.append(head, s); return box;
  }
  function point(i) { at = i; for (const m of marks) m(i); const x = shown, d = Math.round(i * x.step); $('lab').querySelector('.when').textContent = d ? `${d}일 뒤, ${md(x.from + d * 86400)}` : '갈라지기 직전'; }

  function result(x) {
    marks = [];
    const conds = [...new Set(x.results.map((r) => r.condition))].filter((c) => c !== 'natural'); if (!conds.includes(picked)) picked = conds[0];
    const out = [make('h3', '', `${md(x.from)} 마을에서 갈라진 ${span(x.days)}`)], chips = make('div', 'chips');
    for (const c of conds) { const b = make('button', '', info.conditions[c].name); b.setAttribute('aria-pressed', String(c === picked)); b.onclick = () => { picked = c; draw(); }; chips.append(b); }
    out.push(chips, make('p', 'dim small', `${info.conditions[picked].what}. 나머지는 모두 같습니다.`));
    const set = { empty: ['people', 'world', 'ties', 'price', 'shut'], foxless: ['fox'] }[picked] ?? []; // 조건으로 정해 버린 것은 결과로 치지 않는다
    const keys = Object.keys(info.metrics).filter((k) => !set.includes(k)), v = Object.fromEntries(keys.map((k) => [k, verdict(x, picked, k)])), sure = keys.filter((k) => v[k].clear), same = keys.filter((k) => v[k].clear === 0);
    const list = make('ul', 'found');
    for (const k of sure) { const li = make('li', 'row'); li.append(make('span', '', `${info.metrics[k]} ${v[k].clear > 0 ? '늘어남' : '줄어듦'}`.replace('값 늘어남', '값 오름').replace('값 줄어듦', '값 내림')), make('span', 'dim', `${fmt(v[k].a, k)} → ${fmt(v[k].b, k)}`)); list.append(li); }
    out.push(sure.length ? list : make('p', '', '뚜렷하게 달라진 것이 없습니다.'));
    if (same.length) out.push(make('p', 'dim small', `우연과 구별되지 않은 것: ${same.map((k) => info.metrics[k]).join(', ')}`));
    const key = make('div', 'key small'); key.append(make('i', 'plain'), make('span', '', '그대로 둔 세계'), make('i'), make('span', '', info.conditions[picked].name)); out.push(key, make('p', 'when day'));
    for (const k of keys) { const c = chart(x, k); if (c) out.push(c); }
    const names = { birth: '태어남', passed: '세상을 떠남', wedding: '결혼', shut: '폐업', left: '마을을 떠남', found: '새 땅 발견', settled: '옮겨 감', extinct: '종이 사라짐', species: '새로운 종' };
    const box = make('details'), table = make('table'), tr = (cells, tag = 'td') => { const r = make('tr'); r.append(...cells.map((c, i) => make(i ? tag : 'th', '', c))); return r; };
    table.append(tr(['', ...['natural', ...conds].map((c) => info.conditions[c].name)], 'th'));
    for (const k of Object.keys(info.metrics)) table.append(tr([info.metrics[k], ...['natural', ...conds].map((c) => fmt(mean(ends(x, c, k)), k))]));
    for (const k of Object.keys(names)) table.append(tr([names[k], ...['natural', ...conds].map((c) => { const r = x.results.filter((y) => y.condition === c); return `${Math.round((r.reduce((n, y) => n + (y.line.tally[k] ?? 0), 0) / r.length) * 10) / 10}번`; })]));
    const wrap = make('div', 'wide'); wrap.append(table); box.append(make('summary', '', '모든 조건을 표로 보기'), wrap); out.push(box);
    out.push(make('p', 'dim small', `조건마다 앞날의 운이 다른 세계를 ${x.runs}번씩 돌렸습니다. 선은 평균, 옅은 띠는 가장 큰 값과 작은 값입니다. 위의 숫자는 마지막 4분의 1 동안의 평균이고, ${x.runs}번의 값이 서로 하나도 겹치지 않을 때만 달라졌다고 적습니다. 견준 것이 많아 어쩌다 하나쯤은 우연일 수 있습니다. 모두 규칙만으로 움직인 세계라 주민의 LLM은 쓰지 않았습니다. 규칙 ${x.rules}판.`));
    return out;
  }

  function form() {
    const box = make('div', 'setup'); choice.set ??= new Set(Object.keys(info.conditions).filter((c) => c !== 'natural'));
    box.append(make('p', 'dim', '지금 이 순간의 마을을 복제해 조건을 하나씩 바꾸고, 그대로 둔 세계와 견줍니다. 실제 마을은 바뀌지 않습니다.'));
    for (const [c, d] of Object.entries(info.conditions)) { if (c === 'natural') continue; const l = make('label'), i = make('input'); i.type = 'checkbox'; i.checked = choice.set.has(c); i.onchange = () => { i.checked ? choice.set.add(c) : choice.set.delete(c); go.disabled = !choice.set.size; }; l.append(i, make('span', '', d.name), make('small', 'dim', d.what)); box.append(l); }
    const chips = make('div', 'chips'), go = make('button', 'go', '실험 시작');
    for (const [d, t] of [[365, '1년'], [1095, '3년'], [3650, '10년']]) { const b = make('button', '', t); b.setAttribute('aria-pressed', String(choice.days === d)); b.onclick = () => { choice.days = d; for (const o of chips.children) o.setAttribute('aria-pressed', String(o === b)); hint(); }; chips.append(b); }
    const p = make('p', 'dim small'), hint = () => { const sec = (choice.days * 5 * (choice.set.size + 1)) / info.speed; p.textContent = `${sec < 90 ? `${Math.max(10, Math.round(sec / 10) * 10)}초` : `${Math.round(sec / 60)}분`}쯤 걸립니다. 주민은 1년에 열두 살쯤 먹습니다.`; }; hint(); box.addEventListener('change', hint);
    go.disabled = !choice.set.size;
    go.onclick = async () => { go.disabled = true; const r = await fetch('/api/parallel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ days: choice.days, conditions: [...choice.set] }) }); if (!r.ok) { notice((await r.json()).why); setTimeout(() => notice(null), 4000); go.disabled = false; return; } shown = null; await open(); };
    box.append(chips, p, go); return box;
  }
  function draw() {
    const running = info.list.find((x) => x.state === 'running'), out = [];
    if (running) { const b = make('div', 'bar money'), i = make('i'); i.style.width = `${running.progress * 100}%`; b.append(i); out.push(make('p', '', `평행세계를 돌리는 중입니다. ${Math.floor(running.progress * 100)}%`), b); }
    if (shown?.results?.length && shown.state === 'done') out.push(...result(shown));
    if (!running) { const f = form(); if (shown?.state === 'done') { const d = make('details'); d.append(make('summary', '', '새 실험 하기'), f); out.push(d); } else out.push(f); }
    const old = info.list.filter((x) => x.state === 'done');
    if (old.length > 1) { const d = make('details'), ul = make('ul', 'folk'); for (const x of old) { const li = make('li'), b = make('button', 'row'); b.append(make('span', '', `${md(x.made)} ${new Date((x.made + 32400) * 1000).toISOString().slice(11, 16)}`), make('span', 'dim', x.id === shown?.id ? '보는 중' : span(x.days))); b.onclick = async () => { shown = await get(`/api/parallel?id=${x.id}`); draw(); $('atlas').scrollTop = 0; }; li.append(b); ul.append(li); } d.append(make('summary', '', '지난 실험'), ul); out.push(d); }
    $('lab').replaceChildren(...out); if (marks.length && shown) point(shown.results[0].line.series.flower.length - 1);
  }
  async function open() {
    clearTimeout(timer); info = await get('/api/parallel');
    const running = info.list.some((x) => x.state === 'running'), last = info.list.find((x) => x.state === 'done');
    if (!running && last && (!shown || shown.state !== 'done')) shown = await get(`/api/parallel?id=${last.id}`);
    if (running) shown = null;
    marks = []; draw();
    if (running && !$('lab').hidden && !$('atlas').hidden) timer = setTimeout(() => { if (!$('atlas').hidden && !$('lab').hidden) void open(); }, 1000);
  }
  return { open };
}
