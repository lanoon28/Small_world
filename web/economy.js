// 경제 탭: 채소값과 밭, 가게, 마을 살림, 가진 돈
export function economy({ make, get, $, date, personName, eventItem, projectName, builtName, laws }) {
  const W = 304, H = 46, won = (n) => `${(Math.round(n) * 10).toLocaleString('ko-KR')}원`;
  const svg = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const md = (t) => { const d = date(t); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
  const row = (a, b, dim = true) => { const d = make('div', 'row'); d.append(make('span', '', a), typeof b === 'string' ? make('span', dim ? 'dim' : '', b) : b); return d; };
  let at = 0, marks = [], days = [], head = null;
  /** 한 그래프에 한 가지만. 어느 그래프에서 짚어도 같은 날이 함께 표시된다 */
  function chart(name, key, unit, scale = 1) {
    const vals = days.map((d) => (d[key] ?? 0) * scale), top = Math.max(1, ...vals) * 1.08, x = (i) => (days.length < 2 ? W - 4 : 4 + (i / (days.length - 1)) * (W - 8)), y = (v) => H - 3 - (v / top) * (H - 8);
    const box = make('div', 'species'), n = make('strong'), s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${name}, 가장 많을 때 ${Math.max(...vals)}${unit}` }), title = make('div', 'row');
    title.append(make('span', '', name), n);
    s.append(svg('line', { x1: 0, x2: W, y1: H - 3, y2: H - 3, class: 'base' }), svg('polyline', { points: vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '), class: 'line' }));
    const cross = svg('line', { y1: 0, y2: H - 3, class: 'cross' }), dot = svg('circle', { r: 4, class: 'dotmark' }); s.append(cross, dot);
    s.onpointermove = s.onpointerdown = (e) => { const r = s.getBoundingClientRect(); show(Math.max(0, Math.min(days.length - 1, Math.round(((e.clientX - r.left) / r.width * W - 4) / (W - 8) * (days.length - 1))))); };
    s.onpointerleave = () => show(days.length - 1);
    marks.push((i) => { n.textContent = `${vals[i].toLocaleString('ko-KR')}${unit}`; cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(vals[i])); });
    box.append(title, s);
    return box;
  }
  function show(i) { at = i; for (const m of marks) m(i); head.textContent = days[i].live ? '오늘, 지금까지' : `${md(days[i].at - 86400)} 하루`; }

  async function open(live) {
    const [d, rules] = await Promise.all([get('/api/economy'), laws()]), box = $('economy');
    days = d.days; marks = []; head = make('p', 'day');
    const town = live.town, shop = live.shop, top = Math.max(...d.money.map((x) => x.money), 1), out = [head];
    out.push(chart('채소 한 묶음 값', 'price', '원', 10), chart('창고에 남은 채소', 'stock', '묶음'), chart('거둔 채소', 'picked', '묶음'), chart('토끼가 뜯은 작물', 'eaten', '묶음'), chart('카페 손님', 'cafe', '명'));
    const axis = make('div', 'row small'); axis.append(make('span', 'dim', days.length > 1 ? md(days[0].at - 86400) : ''), make('span', 'dim', '오늘')); out.push(axis);
    if (days.length < 3) out.push(make('p', 'dim small', '장부는 매일 새벽 5시에 한 점씩 쌓입니다.'));
    const now = days.at(-1), hours = ['평소대로 엶', '근무를 줄임', '근무를 많이 줄임'];
    out.push(make('h3', '', '가게'));
    for (const [id, name, till, what] of [['cafe', '카페', 'tillCafe', '식사'], ['bakery', '빵집', 'tillBakery', '빵']]) {
      const gone = shop.shut[id], who = shop.keeper[id];
      out.push(gone ? row(name, `${md(gone.at)}에 문을 닫음`) : row(`${name}, ${what} ${won(shop.menu[id])}`, `오늘은 ${shop.dish[id]}. 금고 ${won(now[till])}, ${who ? hours[shop.cut[id]] : '맡을 사람이 없음'}`));
      if (!gone && shop.short[id] > 0) out.push(make('p', 'dim small', `${shop.short[id]}일째 급여도 대기 어렵습니다. 35일이 되면 문을 닫습니다.`));
    }
    out.push(make('p', 'dim small', '값과 근무는 가게를 맡은 사람이 장부를 보고 정합니다.'));
    out.push(row('밭이 자란 정도', `평균 ${shop.field}%`));
    out.push(make('h3', '', '마을 살림'), row('마을 금고', won(town.purse)));
    if (town.plan) {
      const p = town.plan, f = p.state === 'saving' ? Math.min(1, Math.max(0, town.purse - 120000) / p.cost) : p.hours / Math.max(1, p.of), bar = make('div', 'bar money'), fill = make('i'); fill.style.width = `${f * 100}%`; bar.append(fill);
      out.push(row(p.name, p.state === 'saving' ? `${won(p.cost)} 모으는 중` : `공사 ${p.hours}시간째 / ${p.of}시간`), bar);
      const votes = p.votes.split(';').map((v) => v.split('=')), most = Math.max(...votes.map((v) => Number(v[1])));
      const list = make('div', 'votes'); for (const [id, n] of votes) { const b = make('i'); b.style.width = `${(Number(n) / most) * 100}%`; const t = make('div'); t.append(b); list.append(make('span', '', projectName(id)), t, make('span', 'dim', `${n}표`)); }
      out.push(make('p', 'dim small', '지난 투표'), list);
      const why = d.ballots.filter((e) => e.data?.thought && e.reason);
      if (why.length) { const box = make('details'), ol = make('ol', 'ballots'); box.append(make('summary', '', '투표지에 적힌 까닭')); for (const e of why.reverse()) { const li = make('li'); li.append(make('strong', '', personName(e.actor)), ` ${projectName(e.data.project)} `, make('span', 'reason', `“${e.reason}”`)); ol.append(li); } box.append(ol); out.push(box); }
    } else if (town.poll) out.push(make('p', '', `투표하는 중입니다. ${town.poll.left}명이 아직 생각하고 있습니다.`));
    else out.push(make('p', 'dim', '일요일 저녁 8시에 다음에 지을 것을 투표로 정합니다.'));
    if (town.built.length) out.push(row('지은 것', town.built.map(builtName).join(', ')));
    out.push(...rules, make('h3', '', '가진 돈'));
    const money = make('div', 'votes'); for (const m of [...d.money].sort((a, b) => b.money - a.money)) { const b = make('i'); b.style.width = `${(m.money / top) * 100}%`; const t = make('div'); t.append(b); money.append(make('span', '', personName(m.id)), t, make('span', 'dim', won(m.money))); }
    out.push(money, make('h3', '', '살림의 큰일'));
    const news = make('ol', 'events'); news.append(...(d.news.length ? d.news.map((e) => { const li = eventItem(e); li.querySelector('time').textContent = `${date(e.at).getUTCMonth() + 1}/${date(e.at).getUTCDate()}`; return li; }) : [make('li', 'dim', '아직 큰일이 없습니다.')])); out.push(news);
    box.replaceChildren(...out); show(days.length - 1);
  }
  return { open };
}
