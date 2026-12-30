// 대시보드: 지금 살필 일, 살림의 흐름, 주민과 사이, 바깥 지역, 이 Mac을 한 장에 모아 본다
const DAY = 86400, W = 268, H = 84, PAD = { l: 48, r: 6, t: 8, b: 6 };
const LEVEL = { grave: ['!', '급함'], warn: ['▲', '살필 일'], note: ['●', '진행 중'] };
const NEEDS = ['배고픔', '피로', '지루함', '외로움'];
const MOOD = { plain: '평범함', warm: '가까워짐', cold: '서먹함', quarrel: '다툼', makeup: '화해' };

export function board({ make, get, $, date, personName, doingOf, eventItem, face, span, size, troubles, go }) {
  const box = $('board'), svg = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const md = (t) => { const d = date(t); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
  /** 마을 돈은 10원 단위로 셈한다. 큰돈은 만 원으로 줄여 쓴다 */
  const won = (n) => { const x = Math.round(n) * 10; return Math.abs(x) >= 1e5 ? `${Math.round(x / 1e4).toLocaleString('ko-KR')}만 원` : `${x.toLocaleString('ko-KR')}원`; };
  const count = (unit) => (n) => `${Math.round(n).toLocaleString('ko-KR')}${unit}`;
  const card = (title, note, ...kids) => { const c = make('section', 'card'), h = make('header'); h.append(make('h3', '', title)); if (note) h.append(typeof note === 'string' ? make('span', 'dim small', note) : note); c.append(h, ...kids); return c; };
  let data = null, live = null, range = Infinity, timer = null, marks = [], rows = new Map(), folk = null, drawn = 0, asked = 0;
  const parts = {};

  // ── 그래프 ──
  const nice = (v) => { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 4, 6, 8, 10].map((k) => k * p).find((x) => x >= v); };
  /** 앞의 엿새를 더해 고르게 편다. 쉬는 날마다 0이 되는 가게 손님에 쓴다 */
  const even = (list, key) => list.map((_, i) => { const w = list.slice(Math.max(0, i - 6), i + 1); return w.reduce((n, d) => n + (d[key] ?? 0), 0) / w.length; });
  function chart({ title, at, series, unit }) {
    const n = at.length, top = nice(Math.max(...series.flatMap((s) => s.vals), 0)), x = (i) => (n < 2 ? W - PAD.r : PAD.l + (i / (n - 1)) * (W - PAD.l - PAD.r)), y = (v) => H - PAD.b - (v / top) * (H - PAD.t - PAD.b);
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${title}. ${series.map((q) => `${q.name ? `${q.name} ` : ''}지금 ${unit(q.vals.at(-1))}`).join(', ')}` }), key = make('div', 'keys');
    for (const f of [1, .5]) { s.append(svg('line', { x1: PAD.l, x2: W, y1: y(top * f), y2: y(top * f), class: 'grid' })); const l = svg('text', { x: PAD.l - 5, y: y(top * f) + 3, 'text-anchor': 'end' }); l.textContent = unit(top * f); s.append(l); }
    s.append(svg('line', { x1: PAD.l, x2: W, y1: y(0), y2: y(0), class: 'grid base' }));
    const cross = svg('line', { y1: PAD.t, y2: H - PAD.b, class: 'cross' }); s.append(cross);
    const reads = series.map((q, k) => {
      const d = q.vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
      if (series.length === 1) s.append(svg('polygon', { points: `${x(0)},${y(0)} ${d.join(' ')} ${x(n - 1)},${y(0)}`, class: 'wash' }));
      s.append(svg('polyline', { points: d.join(' '), class: `run s${k}` }));
      const dot = svg('circle', { r: 4, class: `end s${k}` }), b = make('span', `read s${k}`), v = make('b'); s.append(dot); b.append(...(q.name ? [make('i'), q.name, ' '] : []), v); key.append(b);
      return (i) => { v.textContent = unit(q.vals[i]); dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(q.vals[i])); };
    });
    // 어느 그래프를 짚어도 모두 같은 날을 가리킨다. 날짜 수가 조금 달라도 시각으로 맞춘다
    marks.push((t) => { let i = n - 1; while (i > 0 && at[i] > t) i--; cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); for (const r of reads) r(i); });
    s.onpointermove = s.onpointerdown = (e) => { const r = s.getBoundingClientRect(), f = ((e.clientX - r.left) / r.width * W - PAD.l) / (W - PAD.l - PAD.r); point(at[Math.max(0, Math.min(n - 1, Math.round(f * (n - 1))))]); };
    s.onpointerleave = () => point(null);
    const c = make('figure', 'chart'); c.append(make('figcaption', '', title), key, s); return c;
  }
  function point(t) { const last = data.days.at(-1).at; for (const m of marks) m(t ?? Infinity); parts.day.textContent = t === null || t >= last ? '오늘, 지금까지' : `${md(t - DAY)} 하루`; }
  function charts() {
    marks = [];
    const from = data.t - range * DAY, days = data.days.filter((d) => d.at >= from), nature = data.nature.filter((d) => d.at >= from), at = days.map((d) => d.at), col = (k) => days.map((d) => d[k] ?? 0), wild = (k) => nature.map((d) => d[k]);
    const smooth = (k) => even(data.days, k).slice(data.days.length - days.length), list = [
      { title: '돈이 있는 곳', at, unit: won, series: [{ name: '주민', vals: col('people') }, { name: '마을 금고', vals: col('town') }] },
      { title: '가게 금고', at, unit: won, series: [{ name: '카페', vals: col('tillCafe') }, { name: '빵집', vals: col('tillBakery') }] },
      { title: '하루 손님, 7일 평균', at, unit: count('명'), series: [{ name: '카페', vals: smooth('cafe') }, { name: '빵집', vals: smooth('bakery') }] },
      { title: '채소 한 묶음 값', at, unit: won, series: [{ vals: col('price') }] },
      { title: '창고에 남은 채소', at, unit: count('묶음'), series: [{ vals: col('stock') }] },
      ...(nature.length ? [{ title: '토끼', at: nature.map((d) => d.at), unit: count('마리'), series: [{ vals: wild('rabbit') }] }, { title: '여우', at: nature.map((d) => d.at), unit: count('마리'), series: [{ vals: wild('fox') }] }, { title: '꽃', at: nature.map((d) => d.at), unit: count('포기'), series: [{ vals: wild('flower') }] }] : []),
    ];
    parts.charts.replaceChildren(...list.map(chart));
    const axis = make('div', 'row small'); axis.append(make('span', 'dim', md(days[0].at - DAY)), make('span', 'dim', '오늘')); parts.axis.replaceChildren(axis);
    const heads = ['날', '주민 돈', '마을 금고', '카페 금고', '빵집 금고', '카페 손님', '빵집 손님', '채소값', '창고'], t = make('table'), hr = make('tr'), body = [...days].reverse().slice(0, 60);
    hr.append(...heads.map((h) => make('th', '', h))); t.append(hr);
    for (const d of body) { const r = make('tr'); r.append(make('th', '', d.live ? '오늘' : md(d.at - DAY)), ...[won(d.people), won(d.town), won(d.tillCafe), won(d.tillBakery), `${d.cafe}명`, `${d.bakery}명`, won(d.price), `${d.stock}묶음`].map((v) => make('td', '', v))); t.append(r); }
    parts.table.replaceChildren(t); point(null);
  }

  // ── 큰 숫자 ──
  function tiles() {
    const now = data.days.at(-1), old = data.days.findLast((d) => d.at <= now.at - 7 * DAY), ill = live.people.filter((p) => p.ill).length;
    const tile = (name, value, note) => { const d = make('div', 'tile'); d.append(make('span', 'dim small', name), make('strong', '', value), make('span', 'dim small', note)); return d; };
    const since = (k) => { if (!old) return ''; const x = Math.round(now[k] - old[k]); return x === 0 ? '7일 전과 같음' : `7일 전보다 ${x > 0 ? '▲' : '▼'} ${won(Math.abs(x))}`; };
    parts.tiles.replaceChildren(
      tile('주민', `${live.people.length}명`, ill ? `앓는 사람 ${ill}명` : '모두 건강함'), tile('주민이 가진 돈', won(now.people), since('people')), tile('마을 금고', won(now.town), since('town')),
      tile('카페 금고', live.shop.shut.cafe ? '문 닫음' : won(now.tillCafe), since('tillCafe')), tile('빵집 금고', live.shop.shut.bakery ? '문 닫음' : won(now.tillBakery), since('tillBakery')), tile('채소 한 묶음', won(now.price), since('price')));
  }

  function notices(h) {
    const list = [...troubles(h).map((text) => ({ level: 'warn', text: '이 Mac', more: text, go: { house: true } })), ...data.notices];
    parts.notices.replaceChildren(...(list.length ? list.map((n) => {
      const b = make('button', `alert ${n.level}`), i = make('i', '', LEVEL[n.level][0]); i.setAttribute('role', 'img'); i.setAttribute('aria-label', LEVEL[n.level][1]);
      const t = make('span'); t.append(make('strong', '', n.text)); if (n.more) t.append(make('small', '', n.more)); b.append(i, t); b.onclick = () => go(n.go); return b;
    }) : [make('p', 'dim', '지금은 살필 일이 없습니다.')]));
  }

  // ── 주민 ──
  function people() {
    if (!live) return;
    const key = live.people.map((p) => p.id).join();
    if (folk !== key) {
      folk = key; rows = new Map();
      const head = make('div', 'who head'); head.append(make('span', '', '주민'), make('span', '', '지금 하는 일과 목표'), ...NEEDS.map((n) => make('span', '', n)), make('span', '', '가진 돈'));
      parts.people.replaceChildren(head, ...live.people.map((p) => {
        const b = make('button', 'who'), name = make('span', 'name'), chip = make('em', 'ill'), doing = make('span'), aim = make('small', 'dim'), what = make('span', 'what'), bars = NEEDS.map(() => { const o = make('span', 'bar'), i = make('i'); o.append(i); return o; }), money = make('span', 'num');
        const label = make('span'); label.append(p.name, chip); name.append(face(p), label); what.append(doing, aim); b.append(name, what, ...bars, money); b.onclick = () => go({ person: p.id }); rows.set(p.id, { chip, doing, aim, bars, money }); return b;
      }));
    }
    for (const p of live.people) {
      const r = rows.get(p.id), set = (e, t) => { if (e.textContent !== t) e.textContent = t; };
      set(r.chip, p.ill ? (p.ill.startsWith('크게') ? '! 크게 앓음' : '▲ 앓는 중') : ''); r.chip.className = p.ill.startsWith('크게') ? 'ill grave' : 'ill';
      set(r.doing, doingOf(p)); set(r.aim, p.aim ? p.aim.text : p.age < 13 ? '' : '아직 목표가 없음'); set(r.money, won(p.money));
      p.needs.forEach((n, i) => { r.bars[i].firstChild.style.width = `${n}%`; r.bars[i].firstChild.className = n >= 70 ? 'high' : ''; r.bars[i].title = `${NEEDS[i]} ${n}`; });
    }
  }

  /** 두 사람씩 얼마나 가까운지. 밝을수록 가깝다 */
  function bonds() {
    const ids = live.people.map((p) => p.id), of = (a, b) => data.bonds[a < b ? `${a}|${b}` : `${b}|${a}`] ?? 0, g = make('div', 'bonds'), read = make('p', 'small'), pairs = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b, of(a, b)])).sort((x, y) => y[2] - x[2]);
    const rest = () => { read.textContent = pairs.length ? `가장 가까운 사이는 ${personName(pairs[0][0])}, ${personName(pairs[0][1])} (${Math.round(pairs[0][2])}). 가장 먼 사이는 ${personName(pairs.at(-1)[0])}, ${personName(pairs.at(-1)[1])} (${Math.round(pairs.at(-1)[2])}).` : ''; };
    g.style.gridTemplateColumns = `auto repeat(${ids.length}, minmax(0, 1fr))`; g.setAttribute('role', 'img'); g.setAttribute('aria-label', '주민 사이의 친밀도 표');
    g.append(make('span'), ...ids.map((b) => make('span', 'col', personName(b))));
    for (const a of ids) g.append(make('span', 'line', personName(a)), ...ids.map((b) => { const c = make('i', a === b ? 'self' : ''); if (a !== b) { const v = of(a, b); c.style.setProperty('--v', `${Math.round(v)}%`); c.onpointerenter = () => { read.textContent = `${personName(a)}, ${personName(b)}: 친밀도 ${Math.round(v)}`; }; } return c; }));
    g.onpointerleave = rest; rest();
    const scale = make('div', 'scale'); scale.append(make('span', '', '0'), make('i'), make('span', '', '100'));
    parts.bonds.replaceChildren(g, read, scale);
  }

  function moods() {
    const total = (m) => Object.values(m).reduce((a, b) => a + b, 0), n = total(data.moods.now), was = total(data.moods.before), list = make('div', 'votes'), share = (m, k, all) => (all ? ((m[k] ?? 0) / all) * 100 : 0);
    for (const [k, name] of Object.entries(MOOD)) {
      const f = share(data.moods.now, k, n), i = make('i'), t = make('div'), v = make('span', 'dim', `${data.moods.now[k] ?? 0}번`); i.style.width = `${f}%`; t.append(i);
      if (was) v.title = `그 앞의 한 달은 ${data.moods.before[k] ?? 0}번`; list.append(make('span', '', name), t, v);
    }
    parts.moods.replaceChildren(...(n ? [list] : [make('p', 'dim', '아직 나눈 대화가 없습니다.')]));
  }
  function lands() {
    parts.lands.replaceChildren(...(data.lands.length ? data.lands.map((r) => { const b = make('button', 'line'), t = make('span'); t.append(make('strong', '', r.name), make('small', 'dim', `${r.people.slice(0, 3).join(', ')}${r.people.length > 3 ? ` 등 ${r.people.length}명` : ''}, ${Math.floor((data.t - r.since) / DAY)}일째`)); b.append(t, make('span', 'dim small', `먹을 것 ${r.food}/${r.room}, 지은 것 ${r.built}곳`)); b.onclick = () => go({ place: r.id }); return b; }) : [make('p', 'dim', '아직 옮겨 가 사는 사람이 없습니다.')]),
      make('p', 'dim small', `지금까지 찾아낸 곳은 ${data.found}곳입니다.`));
  }
  function news() { const ol = make('ol', 'events'); ol.append(...(data.news.length ? data.news.map((e) => { const li = eventItem(e), d = date(e.at); li.querySelector('time').textContent = `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; return li; }) : [make('li', 'dim', '아직 큰일이 없습니다.')])); parts.news.replaceChildren(ol); }
  function mac(h) {
    const row = (a, b) => { const d = make('div', 'row'); d.append(make('span', '', a), make('span', 'dim', b)); return d; }, run = h.now - h.since, bar = make('div', 'bar money'), i = make('i'), more = make('button', 'link', '맥의 집 열기'); i.style.width = `${Math.min(100, (run / h.goal) * 100)}%`; bar.append(i); more.onclick = () => go({ house: true });
    parts.mac.replaceChildren(row('쉬지 않고 돈 시간', h.reached ? span(run) : `${span(run)}, 7일까지 ${span(h.goal - run)}`), bar, row('생각하는 모델', h.mind ? (h.mind.on ? h.mind.model : '꺼짐, 규칙으로만 움직임') : '쓰지 않음'),
      ...(h.sample ? [row('메모리', `${size(h.machine.memory)} 중 ${size(h.sample.used)}`), row('디스크 여유', size(h.sample.free))] : []), row('마지막 백업', h.backup.last ? md(h.backup.last.at) : '아직 없음'), more);
  }

  function build() {
    const slot = (name, tag = 'div', cls = '') => (parts[name] = make(tag, cls)), seg = make('div', 'chips'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '그래프의 기간'); parts.seg = seg;
    const table = make('details'); table.append(make('summary', 'dim small', '숫자로 보기'), slot('table', 'div', 'wide'));
    const head = make('span', 'flowhead'); head.append(slot('day', 'span', 'dim small'), seg);
    const flow = card('살림과 자연의 흐름', head, slot('charts', 'div', 'charts'), slot('axis'), table); flow.classList.add('full');
    const now = card('지금 살필 일', null, slot('notices', 'div', 'alerts')); now.classList.add('full');
    const who = card('주민', '누르면 옆 패널에 자세히 열립니다', slot('people', 'div', 'folk')); who.classList.add('two');
    box.replaceChildren(now, slot('tiles', 'div', 'tiles full'), flow, who, card('사이', '밝을수록 가까움', slot('bonds'), make('h3', 'next', '바깥 지역'), slot('lands')), card('최근 큰일', null, slot('news')), card('한 달 동안의 대화', null, slot('moods')), card('이 Mac', null, slot('mac')));
  }
  function ranges() {
    const len = data.days.length, list = [[30, '한 달'], [90, '석 달'], [Infinity, '전체']].filter(([n]) => n === Infinity || n < len);
    if (!list.some(([n]) => n === range)) range = Infinity;
    parts.seg.replaceChildren(...(list.length > 1 ? list.map(([n, name]) => { const b = make('button', '', name); b.setAttribute('aria-pressed', String(n === range)); b.onclick = () => { range = n; ranges(); charts(); }; return b; }) : []));
  }
  async function refresh() {
    const mine = ++asked, [d, h] = await Promise.all([get('/api/dashboard'), get('/api/health')]);
    if (mine !== asked || box.hidden || !live) return;
    data = d; if (!parts.people) build();
    // 표를 펼쳐 보거나 그래프를 짚는 동안에는 그래프를 새로 그리지 않는다
    const busy = marks.length && parts.charts.matches(':hover');
    notices(h); tiles(); if (!busy) { ranges(); charts(); } people(); bonds(); moods(); lands(); mac(h);
    const key = d.news.map((e) => e.seq).join(); if (parts.news.dataset.key !== key) { parts.news.dataset.key = key; news(); }
  }
  return {
    get shown() { return !box.hidden; },
    open(f) { live = f; box.hidden = false; if (!parts.people) box.replaceChildren(make('p', 'dim full', '기록을 모으는 중입니다.')); void refresh().catch(() => { if (!parts.people) box.replaceChildren(make('p', 'dim full', '기록을 불러오지 못했습니다. 잠시 뒤 다시 시도합니다.')); }); clearInterval(timer); timer = setInterval(() => { if (!document.hidden) void refresh().catch(() => {}); }, 20_000); },
    close() { box.hidden = true; clearInterval(timer); },
    /** 화면에 오는 주민의 상태는 1초에 한 번만 옮겨 적는다 */
    receive(f) { live = f; if (box.hidden || !parts.people || performance.now() - drawn < 1000) return; drawn = performance.now(); people(); },
  };
}
