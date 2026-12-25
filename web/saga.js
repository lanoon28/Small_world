// 돌아왔을 때 보는 이야기: 안 본 동안의 큰일을 엮어 보여 주고, 지도에서 그 장면을 차례로 다시 본다
const KEY = 'aonami-seen', DAY = 86400;
export function sagas({ make, get, $, date, hm, play }) {
  const day = (t) => { const d = date(t); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
  const span = (s) => { const n = Math.floor(s / DAY); return n >= 60 ? `${Math.round(n / 30)}달` : n >= 1 ? `${n}일` : `${Math.max(1, Math.round(s / 3600))}시간`; };
  let away = null, latest = null, wrote = 0, seen = null;
  const remember = (t) => { try { localStorage.setItem(KEY, String(t)); } catch { /* 저장을 막아 둔 브라우저 */ } };
  const recall = () => { try { return Number(localStorage.getItem(KEY)) || null; } catch { return null; } };
  const titleOf = (s) => s.tale?.title || s.chapters.find((c) => c.seq === s.main).text;

  function card(s) {
    const box = make('article', 'saga'), scenes = s.chapters.filter((c) => c.scene), list = make('ol', 'trace');
    box.append(make('h4', '', titleOf(s)), make('p', 'dim small', day(s.from) === day(s.to) ? day(s.from) : `${day(s.from)}부터 ${day(s.to)}까지`));
    if (s.tale?.text) box.append(make('p', '', s.tale.text));
    for (const c of s.chapters) {
      const li = make('li'), body = c.scene ? make('button') : make('div');
      body.append(make('span', 'dim', `${day(c.at)} ${hm(c.at)}`), make('span', '', c.text));
      if (c.scene) { body.title = '지도에서 이 장면 보기'; body.onclick = () => play([c]); }
      li.append(body); list.append(li);
    }
    const facts = make('details'); facts.open = !s.tale?.text; facts.append(make('summary', '', s.more ? `있었던 일 ${s.chapters.length}가지와 그 밖의 ${s.more}가지` : `있었던 일 ${s.chapters.length}가지`), list);
    if (scenes.length) { const go = make('button', 'go', scenes.length > 1 ? '지도에서 차례로 다시 보기' : '지도에서 다시 보기'); go.onclick = () => play(scenes); box.append(go); }
    box.append(facts); if (s.tale?.text) box.append(make('p', 'dim small', `글은 ${s.tale.model} 모델이 기록을 보고 썼습니다.`));
    return box;
  }
  /** 기록 탭의 이야기 */
  async function show(box, t) {
    t = seen ?? t; const since = away ? away.since : t - 30 * DAY, { list } = await get(`/api/saga?since=${Math.floor(since)}`);
    box.replaceChildren(make('h3', '', away ? `자리를 비운 ${span(away.until - away.since)} 동안` : '지난 한 달'),
      ...(list.length ? list.map(card) : [make('p', 'dim', '아직 큰일이 없었습니다. 혼인, 이사, 불, 새 건물 같은 일이 생기면 앞뒤를 엮어 여기에 적습니다.')]));
  }
  /** 화면을 다시 열었을 때, 그사이 마을에서 하루가 넘게 흘렀으면 알린다 */
  async function back(since, until) {
    away = { since, until };
    const { list } = await get(`/api/saga?since=${Math.floor(since)}`), bar = $('back');
    const top = [...list].sort((a, b) => b.weight - a.weight).slice(0, 3), see = make('button', 'go', '이야기 보기'), shut = make('button', 'link', '닫기'), row = make('div', 'does'); row.append(...(list.length ? [see] : []), shut);
    see.onclick = () => { bar.hidden = true; latest?.(); }; shut.onclick = () => { bar.hidden = true; };
    const ul = make('ul'); ul.append(...top.map((s) => make('li', '', titleOf(s))));
    bar.replaceChildren(make('strong', '', `안 본 동안 마을에서 ${span(until - since)}이 흘렀습니다`), ...(list.length ? [ul] : [make('p', 'dim', '큰일은 없었습니다.')]), row); bar.hidden = false;
  }
  return {
    show, onOpen(f) { latest = f; },
    /** 지금 마을을 보고 있는 동안 마지막으로 본 때를 적어 둔다 */
    watch(t) {
      seen = t;
      if (document.hidden || performance.now() - wrote < 4000 && wrote) return;
      const last = recall(); wrote = performance.now(); remember(t);
      if (last !== null && last < t && t - last >= DAY) void back(last, t).catch(() => {});
    },
  };
}
