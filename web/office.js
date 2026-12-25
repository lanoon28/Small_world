// 맥의 집 사무실과 카페의 말동무. 이 Mac의 모델이 실제로 하고 있는 일을 보여 준다
import { bureau } from '/art.js';

const post = async (path, body) => { const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), d = await r.json(); if (!r.ok) throw new Error(d.why); return d; };
export function mac({ make, get, date, air }) {
  const hm = (t) => new Date((t + 32400) * 1000).toISOString().slice(11, 16), when = (t) => `${date(t).getUTCMonth() + 1}월 ${date(t).getUTCDate()}일 ${hm(t)}`;
  const STATE = { waiting: '차례를 기다림', working: '일하는 중', done: '끝남', failed: '실패' };
  let draft = '', desk = 'plan', opened = new Set();

  /** 사무실. 상자를 돌려주고, 화면에서 사라지면 스스로 멈춘다 */
  function office() {
    const box = make('section', 'office'), view = make('div', 'room'), line = make('p', 'dim'), list = make('ul', 'jobs'), form = make('form'), chips = make('div', 'chips'), area = make('textarea'), go = make('button', 'go', '맡기기'), say = make('p', 'warn'), folder = make('p', 'dim small');
    let seen = '', info = null; say.hidden = true; area.rows = 3; area.value = draft; area.setAttribute('aria-label', '맡길 일'); area.oninput = () => { draft = area.value; };
    const fail = (e) => { say.textContent = e.message; say.hidden = false; };
    form.append(chips, area, go, say);
    form.onsubmit = async (e) => { e.preventDefault(); if (!area.value.trim()) return; go.disabled = true; say.hidden = true; try { await post('/api/office', { desk, text: area.value }); area.value = draft = ''; await look(); } catch (x) { fail(x); } go.disabled = false; };
    box.append(make('h3', '', '사무실'), view, line, form, list, folder);
    const pick = () => { for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.desk === desk)); area.placeholder = info.desks[desk].hint; };
    function row(j) {
      const li = make('li'), head = make('div', 'row'), meta = make('span', j.state === 'failed' ? 'bad' : 'dim', j.state === 'working' ? `쓰는 중, ${j.text.length}자` : j.state === 'done' ? `${j.ended - j.began}초 걸림` : STATE[j.state]);
      head.append(make('strong', '', info.desks[j.desk].name), meta); li.append(head, make('p', 'dim small ask', `${when(j.made)}. ${j.ask.length > 90 ? `${j.ask.slice(0, 90)}…` : j.ask}`));
      if (j.error) li.append(make('p', 'bad', j.error));
      if (j.text) { const d = make('details'); d.open = opened.has(j.id) || j.state === 'working'; d.ontoggle = () => { if (d.isConnected && j.state !== 'working') d.open ? opened.add(j.id) : opened.delete(j.id); }; d.append(make('summary', '', j.state === 'done' ? '결과 보기' : '지금까지 쓴 것'), make('pre', '', j.text)); if (j.cut) d.append(make('p', 'dim small', '길이 제한에 걸려 끝까지 쓰지 못했습니다.')); if (j.state === 'done') { const c = make('button', 'link', '복사'); c.onclick = async () => { await navigator.clipboard.writeText(j.text); c.textContent = '복사했습니다'; }; d.append(c); } li.append(d); }
      const act = (t, body) => { const b = make('button', 'link', t); b.onclick = () => post('/api/office', body).then(look, fail); li.append(b); };
      if (j.state === 'failed') act('다시 맡기기', { retry: j.id }); if (j.state === 'working' || j.state === 'waiting') act('그만두기', { stop: j.id });
      return li;
    }
    async function look() {
      try { info = await get('/api/office'); } catch { return; }
      if (!chips.children.length) { for (const [id, d] of Object.entries(info.desks)) { const b = make('button', '', d.name); b.type = 'button'; b.dataset.desk = id; b.title = d.what; b.onclick = () => { desk = id; pick(); line2(); }; chips.append(b); } pick(); area.maxLength = info.max; }
      const last = (id) => info.jobs.find((j) => j.desk === id), key = JSON.stringify([info.jobs, Math.floor(air().hour), air().sky]); if (key === seen) return; seen = key;
      const crew = Object.keys(info.desks).map((id) => ({ id, state: info.jobs.some((j) => j.desk === id && j.state === 'working') ? 'working' : last(id)?.state ?? 'idle' })), busy = crew.filter((c) => c.state === 'working').map((c) => info.desks[c.id].name), el = bureau(crew, air());
      el.setAttribute('aria-label', busy.length ? `사무실. ${busy.join(', ')} 책상이 일하는 중` : '사무실. 모두 커피를 마시며 쉬는 중'); view.replaceChildren(el);
      list.replaceChildren(...info.jobs.slice(0, 20).map(row)); line2();
      folder.textContent = info.jobs.some((j) => j.file) ? `끝난 일은 ${info.folder} 에 글 파일로 남습니다.` : '';
      go.disabled = !info.on;
    }
    const line2 = () => { const w = info.jobs.find((j) => j.state === 'working'), n = info.jobs.filter((j) => j.state === 'waiting').length; line.textContent = !info.on ? '모델 없이 켠 마을이라 사무실이 쉽니다.' : `${w ? `${info.desks[w.desk].name} 책상이 일하고 있습니다${n ? `. ${n}건이 기다립니다` : ''}.` : '맡긴 일이 없어 모두 쉬고 있습니다.'} ${info.desks[desk].name}: ${info.desks[desk].what}.`; };
    void look(); const timer = setInterval(() => { if (!box.isConnected) clearInterval(timer); else if (!document.hidden) void look(); }, 1000);
    return box;
  }

  /** 카페 창가의 맥과 나누는 말 */
  function cafe() {
    const box = make('section', 'cafe'), log = make('div', 'saidlog'), form = make('form'), area = make('textarea'), go = make('button', 'go', '말하기'), note = make('p', 'dim small'), clear = make('button', 'link', '나눈 말 모두 지우기');
    area.rows = 2; area.setAttribute('aria-label', '맥에게 할 말'); area.placeholder = '맥에게 말을 건다'; log.setAttribute('aria-live', 'polite'); form.append(area, go);
    box.append(make('h3', '', '창가 자리의 맥'), make('p', 'dim small', '맥은 주민이 아니라 이 Mac에서 도는 AI입니다. 나눈 말은 이 Mac에만 남고 주민들은 듣지 못합니다.'), log, form, note, clear);
    const bubble = (who, text) => { const p = make('p', who === 'you' ? 'mine' : 'theirs', text); log.append(p); log.scrollTop = log.scrollHeight; return p; };
    const load = async () => { const d = await get('/api/cafe'); log.replaceChildren(); for (const s of d.said) bubble(s.who, s.text); clear.hidden = !d.said.length; area.maxLength = d.max; go.disabled = !d.on; if (!d.on) note.textContent = '모델 없이 켠 마을이라 맥이 없습니다.'; };
    let sure = false; clear.onclick = async () => { if (!sure) { sure = true; clear.textContent = '정말 지울까요? 되돌릴 수 없습니다'; setTimeout(() => { sure = false; clear.textContent = '나눈 말 모두 지우기'; }, 5000); return; } await post('/api/cafe', { forget: true }); await load(); };
    area.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } };
    form.onsubmit = async (e) => {
      e.preventDefault(); const text = area.value.trim(); if (!text || go.disabled) return;
      go.disabled = true; note.textContent = ''; area.value = ''; const mine = bubble('you', text), p = bubble('mac', '…'); let got = '';
      try {
        const r = await fetch('/api/cafe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
        if (!r.ok) throw new Error((await r.json()).why);
        const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
        for (;;) { const { value, done } = await reader.read(); if (done) break; got += value; p.textContent = got.trimStart(); log.scrollTop = log.scrollHeight; }
        clear.hidden = false;
      } catch (x) { mine.remove(); p.remove(); area.value = text; note.textContent = `대답을 듣지 못했습니다: ${got ? '말이 도중에 끊겼다' : x.message}`; }
      go.disabled = false; area.focus();
    };
    void load(); return box;
  }
  return { office, cafe };
}
