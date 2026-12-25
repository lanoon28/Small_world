// 주민 모드: 걷고, 일하고, 말을 거는 조작판
import { interior } from '/art.js';
export function visitor({ make, $, map, people, placeName, personName, notice, get, sky, onStart, onStop }) {
  let state = null, active = false, talking = null, lines = [], drawn = '', waiting = false;
  const bar = $('visit'), won = (n) => `${(Math.round(n) * 10).toLocaleString('ko-KR')}원`, BAG = { fish: '생선', veg: '채소', flower: '꽃' };
  let quiet = 0;
  async function send(body) {
    try {
      const r = await fetch('/api/guest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), d = await r.json();
      if (!r.ok) { say(d.why); return null; }
      return d;
    } catch { say('마을 서버에 닿지 않습니다'); return null; }
  }
  function say(text) { notice(`${text}.`); clearTimeout(quiet); quiet = setTimeout(() => notice(null), 3500); }

  const button = (text, act, why) => { const b = make('button', '', text); b.onclick = act; if (why) { b.disabled = true; b.title = why; } return b; };
  /** 처음에는 이름을 묻는다 */
  function gate() {
    const form = make('form'), name = make('input'); name.maxLength = 8; name.value = localStorage.getItem('guest-name') ?? ''; name.placeholder = '이름 (여덟 글자까지)'; name.setAttribute('aria-label', '마을에서 쓸 이름');
    form.append(name, make('button', 'go', '마을에 들어가기'));
    form.onsubmit = async (e) => { e.preventDefault(); if (await send({ do: 'come', name: name.value.trim() })) { localStorage.setItem('guest-name', name.value.trim()); } };
    bar.replaceChildren(make('p', '', '직접 마을을 걸어 다닙니다. 지도를 누르면 그리로 가고, 가까운 이웃에게 말을 걸 수 있습니다.'), form);
    drawn = 'gate'; name.focus();
  }
  function render() {
    if (!active) return;
    const g = state;
    if (!g?.here) { if (drawn !== 'gate') gate(); return; }
    const left = g.act ? Math.max(0, g.act.until - now) : 0;
    const key = JSON.stringify([g.moving, g.to, g.place, g.money, g.bag, g.acts, g.goods, g.near, g.act?.id, g.leaving, talking, lines, waiting, g.home, g.inside && who(g.place).map((x) => [x.id, x.kind])]);
    if (key === drawn) { const p = bar.querySelector('.left'); if (p) p.textContent = `${Math.ceil(left / 60)}분 남음`; return; }
    drawn = key;
    const typed = bar.querySelector('.say input')?.value ?? '', focused = document.activeElement?.closest?.('.say');
    const top = make('div', 'row'); top.append(make('strong', '', g.name), make('span', 'dim', [won(g.money), ...Object.entries(BAG).filter(([k]) => g.bag[k]).map(([k, v]) => `${v} ${g.bag[k]}`)].join(', ')));
    const out = [top, make('p', 'dim', g.leaving ? '집으로 돌아가는 중' : g.moving ? `${g.to ? `${placeName(g.to)} 쪽으로 ` : ''}걷는 중` : g.place ? placeName(g.place) : '길 위')];
    if (g.inside) { const b = map.buildings.find((x) => x.id === g.place); out.push(interior(b, { ...sky(), crowd: who(g.place), items: g.place === 'empty-1' ? g.home : [] })); }
    if (g.act) { const p = make('p', '', `${g.act.label} `); p.append(make('span', 'left dim', `${Math.ceil(left / 60)}분 남음`)); out.push(p); }
    else if (g.acts.length || g.goods.length) {
      const box = make('div', 'acts');
      for (const a of g.acts) box.append(button(a.label, () => send({ do: 'act', id: a.id }), a.why));
      for (const x of g.goods) box.append(button(`${x.name} ${won(x.cost)}`, () => send({ do: 'buy', id: x.id }), g.money < x.cost ? '돈이 모자라다' : null));
      out.push(box);
      const why = g.acts.find((a) => a.why); if (why) out.push(make('p', 'dim small', `${why.label}: ${why.why}`));
    }
    if (talking && !g.near.includes(talking) && !lines.length) talking = null;
    if (g.near.length) {
      const box = make('div', 'acts');
      for (const id of g.near) { const b = button(`${personName(id)}에게 말 걸기`, () => talk(id)); b.setAttribute('aria-pressed', String(talking === id)); box.append(b); }
      out.push(box);
    }
    if (talking) {
      const box = make('div', 'chat'), close = g.near.includes(talking);
      for (const l of lines.slice(-6)) { const p = make('p'); p.append(make('strong', '', l.who === 'you' ? g.name : personName(l.who)), ` ${l.text}`); box.append(p); }
      if (waiting) box.append(make('p', 'dim', `${personName(talking)}, 생각하는 중`));
      const form = make('form', 'say'), text = make('input'); text.maxLength = 120; text.placeholder = close ? `${personName(talking)}에게 할 말` : '가까이 가야 말할 수 있습니다'; text.disabled = !close; text.value = typed; text.setAttribute('aria-label', '할 말'); text.autocomplete = 'off';
      const ok = make('button', 'go', '말하기'); ok.disabled = !close || waiting; form.append(text, ok);
      form.onsubmit = async (e) => {
        e.preventDefault(); const said = text.value.trim(); if (!said || waiting) return;
        text.value = ''; const id = talking, r = await send({ do: 'say', to: id, text: said }); if (!r) { text.value = said; return; }
        lines.push({ who: 'you', text: said }); waiting = r.heard ? r.seq : false; if (!r.heard) lines.push({ who: id, text: '(모델이 꺼져 있어 눈인사만 나눴다)' });
        render(); bar.querySelector('.say input')?.focus();
        if (r.heard) setTimeout(() => { if (waiting === r.seq) { waiting = false; render(); } }, 60000);
      };
      box.append(form);
      const gifts = Object.keys(BAG).filter((k) => g.bag[k]);
      if (close && gifts.length) { const d = make('div', 'acts'); for (const k of gifts) d.append(button(`${BAG[k]} 선물하기`, () => send({ do: 'give', to: talking, id: k }))); box.append(d); }
      out.push(box);
    }
    const foot = make('div', 'acts'); foot.append(button('집으로', () => send({ do: 'visit', to: 'empty-1' })), button('마을에서 나가기', async () => { if (await send({ do: 'leave' })) onStop(); })); out.push(foot);
    bar.replaceChildren(...out);
    if (focused) bar.querySelector('.say input')?.focus();
  }
  let now = 0;
  const who = (place) => [...people.values()].filter((p) => p.state?.inside && p.state.place === place).map((p) => ({ ...p, kind: p.id === 'you' ? 'stand' : p.state.kind }));
  async function talk(id) {
    talking = id; lines = []; waiting = false; render(); bar.querySelector('.say input')?.focus();
    const day = await get(`/api/person?id=${id}`);
    if (talking !== id || lines.length) return;
    lines = day.filter((e) => e.type === 'chat' && e.writing).slice(-3).flatMap((e) => e.writing.body.lines); render();
  }
  addEventListener('keydown', (e) => {
    const step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!active || !step || !state?.here || e.target.closest?.('input, button, aside')) return;
    e.preventDefault(); if (e.repeat) return;
    send({ do: 'go', x: Math.round(state.x) + step[0] * 3, y: Math.round(state.y) + step[1] * 3 });
  });
  return {
    get active() { return active; },
    start() { active = true; bar.hidden = false; drawn = ''; render(); onStart(); },
    stop() { active = false; bar.hidden = true; talking = null; lines = []; },
    receive(g, t) { state = g; now = t; render(); },
    /** 지도를 누른 곳으로 간다 */
    tap(place, x, y) { if (state?.here) send(place ? { do: 'visit', to: place } : { do: 'go', x, y }); },
    talk(id) { if (state?.near.includes(id)) talk(id); else { const p = people.get(id).state; if (p && !p.goal) { send({ do: 'visit', to: p.place }); say(`${personName(id)} 쪽으로 갑니다`); } else if (p) send({ do: 'go', x: Math.round(p.x), y: Math.round(p.y) }); } },
    hear(w) { if (w.who !== 'you' || w.seq !== waiting) return; waiting = false; if (w.other === talking) lines.push(w.body.lines[1]); render(); },
  };
}
