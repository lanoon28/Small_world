// 음반점: 음원마다 재킷, 노랫말, 분위기, 계절을 정리하고 라디오 편성표를 본다
import { jacket } from '/art.js';

export function shop({ make, get, onAir }) {
  return function open() {
    const box = make('section', 'records'), list = make('ul', 'discs'), table = make('ul', 'schedule'), chips = make('div', 'chips');
    let info = null;
    const cover = (t) => { if (!t.cover) return jacket(t.title, t.mood, t.season); const i = make('img', 'jacket'); i.src = `/music/${encodeURIComponent(t.cover)}`; i.alt = ''; return i; };
    function item(t) {
      const li = make('li'), b = make('button', 'disc'), words = make('span', 'name', t.title); words.append(make('small', '', [t.mood, t.season, t.lyrics ? '노랫말 있음' : ''].filter(Boolean).join(', ') || '아직 정리하지 않음'));
      b.append(cover(t), words); b.setAttribute('aria-expanded', 'false'); b.onclick = () => { const old = li.querySelector('form'); b.setAttribute('aria-expanded', String(!old)); if (old) old.remove(); else li.append(edit(t, li)); }; li.append(b); return li;
    }
    function edit(t, li) {
      const f = make('form', 'sheet'), audio = make('audio'), title = make('input'), lyrics = make('textarea'), go = make('button', 'go', '적어 두기'), note = make('p', 'dim small');
      audio.controls = true; audio.preload = 'none'; audio.src = `/music/${encodeURIComponent(t.file)}`; audio.onplay = () => onAir.hush();
      title.value = t.title; title.maxLength = 80; lyrics.value = t.lyrics; lyrics.rows = 6; lyrics.maxLength = 3000; lyrics.placeholder = '노랫말';
      const field = (name, el) => { const l = make('label'); l.append(make('span', 'dim', name), el); return l; }, select = (now, all) => { const s = make('select'); for (const v of ['', ...all]) { const o = make('option', '', v || '정하지 않음'); o.value = v; s.append(o); } s.value = now ?? ''; return s; };
      const mood = select(t.mood, info.moods), season = select(t.season, info.seasons);
      f.append(audio, field('제목', title), field('분위기', mood), field('계절', season), field('노랫말', lyrics), go, note);
      f.onsubmit = async (e) => { e.preventDefault(); go.disabled = true; const r = await fetch('/api/music', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ file: t.file, title: title.value, mood: mood.value, season: season.value, lyrics: lyrics.value }) }), d = await r.json(); go.disabled = false; if (!r.ok) { note.textContent = d.why; return; } Object.assign(t, d); const fresh = item(t); li.replaceWith(fresh); fresh.querySelector('button').focus(); };
      return f;
    }
    function programme() {
      const { list: all, now, source } = onAir.table();
      table.replaceChildren(...all.map((p, i) => { const li = make('li', p.name === now ? 'row onair' : 'row'); li.append(make('span', '', `${String(p.from).padStart(2, '0')}시 ${p.name}`), make('span', 'dim', p.name === now ? '지금' : p.moods.join(', '))); return li; }));
      chips.replaceChildren(...[['both', '번갈아'], ['mine', '내 음원만'], ['made', '코드가 지은 곡만']].map(([id, t]) => { const b = make('button', '', t); b.setAttribute('aria-pressed', String(source === id)); b.onclick = () => { onAir.choose(id); programme(); }; return b; }));
    }
    async function load() {
      info = await get('/api/music'); const n = info.tracks.length;
      list.replaceChildren(...info.tracks.map(item));
      box.replaceChildren(make('h3', '', '내 음반'), ...(n ? [list] : [make('p', '', '아직 음반이 없습니다.')]), make('p', 'dim small', `${info.folder} 에 mp3, m4a, wav, ogg, flac 파일을 넣으면 진열됩니다. 이름이 같은 jpg나 png를 함께 넣으면 재킷이 됩니다.`),
        make('h3', '', '새벽 두 시 에프엠 편성표'), table, make('p', 'dim small', '내 음원은 지금 계절과 다른 곡을 빼고, 프로그램과 날씨에 어울리는 분위기의 곡을 더 자주 고릅니다.'), chips); programme();
    }
    void load(); return box;
  };
}
/** 도서관: 마을이 달라진 일만 달마다 묶은 연대기 */
export function chronicle({ make, get, date, eventItem }) {
  const box = make('section'); box.append(make('h3', '', '마을 연대기'));
  void get('/api/chronicle').then((events) => {
    if (!events.length) { box.append(make('p', 'dim', '아직 적힌 일이 없습니다. 누가 태어나거나 떠나고, 마을의 모습이 달라지면 재훈이 적습니다.')); return; }
    const months = new Map(); for (const e of events) { const d = date(e.at), k = `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월`; months.set(k, [...(months.get(k) ?? []), e]); }
    for (const [k, es] of [...months].reverse()) { const d = make('details'), ol = make('ol', 'events'); d.open = box.querySelectorAll('details').length < 2; let day = 0; for (const e of es) { const n = date(e.at).getUTCDate(); if (n !== day) ol.append(make('li', 'day', `${n}일`)); day = n; ol.append(eventItem(e)); } d.append(make('summary', '', `${k} (${es.length})`), ol); box.append(d); }
  });
  return box;
}
