// 마을에 도는 말, 다가오는 모임, 주민이 남긴 것
export function words({ make, get, person, place, date, hm, eventItem }) {
  const quote = (who, text, note) => { const li = make('li', 'said'); li.append(make('span', 'who', who), make('q', '', text)); if (note) li.append(make('small', 'dim', note)); return li; };
  const day = (at) => { const d = date(at); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${hm(at)}`; };
  /** 말 하나가 사람을 거치며 어떻게 달라졌는지 차례대로 */
  function trail(r) {
    const d = make('details'), s = make('summary'), ol = make('ol', 'trail'), all = Object.entries(r.heard).sort((a, b) => a[1].at - b[1].at), last = all.at(-1)[1];
    s.append(make('strong', '', person(r.about)), ` “${last.text}”`, make('small', 'dim', `${all.length}명이 앎`)); d.append(s);
    if (r.truth) { const t = make('ol', 'events'); t.append(eventItem(r.truth)); d.append(make('p', 'dim small', '실제로 있었던 일'), t); }
    for (const [who, h] of all) ol.append(quote(person(who), h.text, h.hop ? `${day(h.at)}, ${person(h.from)}에게 들음` : `${day(h.at)}, 처음 꺼냄`));
    d.append(make('p', 'dim small', '전해진 차례'), ol); return d;
  }
  return async function show(box) {
    const { list, parties, works } = await get('/api/rumors');
    const met = make('div'), left = make('div'), said = make('div');
    said.append(...(list.length ? list.map(trail) : [make('p', 'dim', '지금 도는 말이 없습니다. 두 사람이 그 자리에 없는 이웃 이야기를 하면 여기에 쌓입니다.')]));
    met.append(...(parties.length ? parties.map((p) => { const d = make('div', 'row'); d.append(make('span', '', p.text), make('span', 'dim', `${p.town ? '마을 규칙' : person(p.host)}, ${day(p.at)} ${p.placeName}, ${p.yes.length}명`)); return d; }) : [make('p', 'dim', '잡힌 모임이 없습니다.')]));
    left.append(...(works.length ? works.map((x) => { const d = make('div', 'row'); d.append(make('span', '', x.text), make('span', 'dim', `${x.who.map(person).join(', ')}, ${date(x.at).getUTCMonth() + 1}월 ${date(x.at).getUTCDate()}일`)); return d; }) : [make('p', 'dim', '아직 목표를 이루어 남긴 것이 없습니다.')]));
    box.replaceChildren(make('h3', '', '도는 말'), said, make('h3', '', '다가오는 모임'), met, make('h3', '', '주민이 만든 것'), left);
  };
}
