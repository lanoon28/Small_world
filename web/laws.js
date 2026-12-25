// 주민이 정한 규칙: 열려 있는 안건, 지금 있는 규칙, 저마다 던진 표와 까닭
export function laws({ make, get, person, date }) {
  const day = (at) => { const d = date(at); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
  const row = (a, b) => { const d = make('div', 'row'); d.append(make('span', '', a), make('span', 'dim', b)); return d; };
  function votes(list, by) {
    const d = make('details'), ol = make('ol', 'ballots'); d.append(make('summary', '', '누가 어떻게 투표했나'));
    const own = make('li'); own.append(make('strong', '', person(by)), make('span', 'dim', ' 안건을 냄')); ol.append(own);
    for (const v of [...list].sort((a, b) => a.vote.localeCompare(b.vote))) { const li = make('li'); li.append(make('strong', '', person(v.who)), make('span', v.vote === 'no' ? 'against' : 'dim', v.vote === 'yes' ? ' 찬성' : ' 반대')); if (v.reason) li.append(make('span', 'reason', v.reason)); ol.append(li); }
    d.append(ol); return d;
  }
  return async function show() {
    const d = await get('/api/laws'), out = [make('h3', '', '마을 규칙')];
    if (d.motion) {
      const m = d.motion, box = make('div', 'law open');
      box.append(make('strong', '', m.repeal ? `‘${m.title}’ 없애기` : m.title), make('p', '', `${m.terms}.`), ...(m.why ? [make('p', 'quote', `“${m.why}” ${person(m.by)}`)] : []), make('p', 'dim small', m.asked ? `표를 모으는 중입니다. ${m.left}명이 아직 생각하고 있습니다.` : '목요일 저녁 7시에 모두가 찬반을 정합니다.'));
      if (m.votes.length) box.append(votes(m.votes, m.by));
      out.push(box);
    }
    for (const l of d.list) {
      const box = make('div', 'law'); box.append(row(l.title, `찬성 ${l.yes}, 반대 ${l.no}`), make('p', '', `${l.terms}.`), ...(l.why ? [make('p', 'quote', `“${l.why}” ${person(l.by)}, ${day(l.at)}`)] : []), votes(l.votes, l.by)); out.push(box);
    }
    if (!d.list.length && !d.motion) out.push(make('p', 'dim', '아직 정한 규칙이 없습니다. 수요일 저녁이면 한 사람이 바라는 것을 안건으로 낼 수 있습니다.'));
    if (d.things.length) out.push(make('p', 'dim small', '규칙을 정해 세운 것'), ...d.things.map((x) => row(x.title, `${x.placeName}, ${day(x.at)}`)));
    if (d.past.length) out.push(make('p', 'dim small', '부결되거나 없앤 것'), ...d.past.slice(0, 6).map((x) => row(x.title, `${x.how === 'rejected' ? '부결' : '없앰'}, ${day(x.at)}`)));
    return out;
  };
}
