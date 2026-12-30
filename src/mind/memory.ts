// 기억: 따로 지어내지 않고, 겪은 사건과 나눈 대화에서 꺼낸다.
import { describe, heads, nameOf, placeOf } from '../describe.ts';
import * as josa from '../sim/josa.ts';
import type { WorldEvent } from '../sim/types.ts';
import { won } from '../sim/won.ts';

export type Writing =
  | { kind: 'talk'; seq: number; at: number; model: string; who: string; other: string; body: { lines: { who: string; text: string }[]; mood: string; notes: Record<string, string> } }
  | { kind: 'diary'; seq: number; at: number; model: string; who: string; other: null; body: { text: string; note: string } };
export type Memory = { seq: number; at: number; text: string; about: string | null; weight: number };

const WEIGHT: Partial<Record<WorldEvent['type'], number>> = { plague: 6, guarded: 5, sown: 6, thinned: 5, fed: 6, spent: 6, stall: 2.5, labor: 4, doused: 7, burned: 9, lost: 9, lodged: 8, turned: 4, rehomed: 8, poached: 7, begged: 7, spared: 6, spurned: 7, grudge: 7, truce: 7, proposed: 5, lawed: 5, rejected: 4, repealed: 4, fined: 5, erected: 6, custom: 5, aimed: 4, achieved: 8, dropped: 4, gathering: 5, teamed: 4, lent: 5, repaid: 4, delayed: 3, dodged: 7, rumor: 3, cleared: 5, found: 8, named: 5, settled: 8, council: 2, hunger: 5, joined: 5, letter: 4, returned: 7, quarrel: 6, makeup: 6, broken: 5, bought: 4, moved: 4, met: 3, choice: 2, sighting: 1.8, raid: 2.5, planted: 1.5, gift: 3.5, hours: 4, hired: 3.5, built: 3, shut: 7, left: 6, farewell: 6, aid: 6, invest: 5, menu: 2, ballot: 1, confess: 5, couple: 6, refused: 5, engaged: 6, wedding: 9, parted: 8, expecting: 6, held: 9, grown: 5, took: 5, retired: 6, adopted: 8, sick: 1.5, healed: 2.5, mourn: 9 };
export const MEMORABLE = [...Object.keys(WEIGHT), 'talk'];

/** 겪은 사람의 눈으로 적는다. 누가 누구에게 한 일인지 헷갈리지 않게 한다. */
export function toldBy(id: string, e: WorldEvent): string {
  const mine = e.actor === id, other = e.other ? nameOf(mine ? e.other : e.actor) : '', place = placeOf(e.place);
  switch (e.type) {
    case 'broken': return mine ? `내가 ${josa.gwa(other)}의 ${place} 약속에 가지 못했다. 이유: ${e.reason}` : `${josa.i(other)} ${place} 약속에 오지 않아 혼자 기다렸다`;
    case 'met': return `${josa.gwa(other)} 약속대로 ${place}에서 만났다`;
    case 'talk': return `${josa.gwa(other)} ${place}에서 처음 말을 나눴다`;
    case 'quarrel': return `${josa.gwa(other)} ${place}에서 말다툼을 했다. ${e.reason}`;
    case 'makeup': return `${josa.gwa(other)} 화해했다. ${e.reason}`;
    case 'bought': return `모은 돈으로 ${josa.eul(e.activity)} 샀다`;
    case 'sighting': return `${place}에서 ${e.activity} ${heads(Number(e.data?.n))}를 봤다`;
    case 'raid': return `밭의 싹을 뜯던 토끼 ${heads(Number(e.data?.n))}를 쫓아냈다`;
    case 'planted': return '꽃밭의 빈자리에 꽃을 심었다';
    case 'gift': return mine ? `${other}에게 ${josa.eul(e.activity)} 건넸다` : `${other}에게 ${josa.eul(e.activity)} 받았다`;
    case 'hours': return `${place} ${e.activity === '근무 줄어듦' ? '근무가 줄었다' : '근무가 늘었다'}. ${e.reason}`;
    case 'hired': return `${e.activity}. ${e.reason}`;
    case 'built': return `${josa.i(e.activity)} 다 지어졌다`;
    case 'shut': return `내가 맡았던 ${josa.i(place)} 문을 닫았다. ${e.reason}`;
    case 'farewell': return mine ? `친하게 지내던 ${josa.i(other)} 마을을 떠나 역에서 배웅했다` : describe(e);
    case 'aid': return mine ? `집세를 못 낸 ${other}에게 돈을 보태 주었다` : `${josa.i(other)} 집세를 보태 주었다`;
    case 'invest': return `${place} 문을 닫지 않으려고 내 돈을 넣었다`;
    case 'menu': return `${place} ${e.place === 'cafe' ? '식사' : '빵'} 값을 ${won(Number(e.data?.before))}에서 ${won(Number(e.data?.price))}으로 바꿨다. ${e.reason}`;
    case 'ballot': if (e.data?.law) return `마을 회의에서 ‘${e.activity}’에 ${e.data.vote === 'yes' ? '찬성' : '반대'}했다. ${e.reason}`; return `마을 투표에서 ${josa.eul(e.activity)} 골랐다`;
    case 'moved': return `청사포로 이사 와 ${e.reason}`;
    case 'choice': return mine ? `${e.activity}. ${e.reason}` : `${describe(e)}. ${e.reason}`;
    case 'spent': return `큰맘 먹고 ${won(Number(e.data!.cost))}을 썼다. ${e.activity}. ${e.reason}`;
    case 'stall': return Number(e.data!.n) ? `광장에 좌판을 열어 ${josa.eul(e.activity)} ${e.data!.n}명에게 팔았다` : `광장에 좌판을 열었지만 ${josa.eul(e.activity)} 아무도 사 가지 않았다`;
    case 'labor': return `이웃 ${e.data!.n}명과 밭에 나가 함께 일했다`;
    case 'confess': { const said = e.activity.replace(/말함$/, '말했다').replace(/물어봄$/, '물었다'); return mine ? `${other}에게 ${said}` : `${josa.i(other)} 나에게 ${said}`; }
    case 'couple': return `${josa.gwa(other)} ${e.activity === '연인이 됨' ? '연인이 되었다' : '천천히 만나 보기로 했다'}`;
    case 'refused': return e.data?.propose ? (mine ? `${other}에게 결혼은 아직이라고 말했다` : `${josa.i(other)} 결혼은 아직이라고 말했다`) : mine ? `${other}의 마음을 받아들이지 않았다` : `${josa.i(other)} 내 마음을 받아들이지 않았다`;
    case 'engaged': return `${josa.gwa(other)} 결혼하기로 했다`;
    case 'wedding': return `${josa.gwa(other)} ${place}에서 결혼했다`;
    case 'parted': return `${josa.gwa(other)} ${e.data?.wed ? '갈라섰다' : '헤어졌다'}`;
    case 'expecting': return `${josa.gwa(other)} 아이를 기다리게 되었다`;
    case 'held': return mine ? `아이 ${josa.i(other)} 태어나 처음 안아 보았다` : describe(e);
    case 'grown': return mine ? '열여덟 살이 되어 어른이 되었다' : `${josa.i(other)} 다 자라 어른이 되었다`;
    case 'took': return `${e.activity.replace('이어받음', '이어받았다')}`;
    case 'retired': return `${e.activity.replace('내려놓음', '내려놓았다')}. ${e.reason}`;
    case 'adopted': return mine ? `${josa.eul(other)} 맡아 키우기로 했다` : `${josa.i(other)} 나를 집에 데려와 돌봐 주기로 했다`;
    case 'sick': return e.data?.grave ? '크게 앓아누웠다' : '몸살로 앓아누웠다';
    case 'healed': return `앓던 병이 나았다. ${e.reason}`;
    case 'explored': return '아무도 가 보지 않은 곳으로 길을 나섰다';
    case 'found': return `${josa.eul(e.activity)} 처음 보고 돌아왔다. ${e.reason}`;
    case 'named': return `내가 찾아낸 곳에 ${josa.ira(e.activity)}는 이름을 붙였다`;
    case 'settled': return `청사포를 떠나 ${place}에서 살기 시작했다`;
    case 'council': return `${place}에서 함께 할 일을 ${josa.ro(e.activity)} 정했다. ${e.reason}`;
    case 'raised': return `${place}에 ${josa.i(e.activity)} 생겼다`;
    case 'wrecked': return `${place}의 ${josa.i(e.activity)} 폭풍에 무너졌다`;
    case 'hunger': return `${place}에 먹을 것이 떨어져 배를 곯았다`;
    case 'joined': return `${josa.ro(place)} 이사 와 살기 시작했다`;
    case 'letter': return mine ? `${other}에게 편지를 썼다` : `바깥땅에 사는 ${josa.i(other)} 편지를 보내왔다. ${e.reason}`;
    case 'returned': return `바깥땅에서 살다가 청사포로 돌아왔다. ${e.reason}`;
    case 'proposed': return `마을 회의에 안건을 냈다. ${e.activity}`;
    case 'lawed': return `내가 낸 안건이 마을 규칙이 되었다. ${e.activity}`;
    case 'rejected': return `내가 낸 안건이 부결되었다. ${e.activity}`;
    case 'repealed': return `내 말대로 규칙이 없어졌다. ${e.activity}`;
    case 'fined': return mine ? `‘${e.activity}’ 규칙을 어겼다가 들켰다` : `${josa.i(other)} ‘${e.activity}’ 규칙을 어기는 것을 보았다`;
    case 'erected': return `내가 말한 것이 ${place}에 세워졌다. ${e.activity}`;
    case 'custom': return `${place}에 풍습을 만들었다. ${e.activity}`;
    case 'guarded': return `병이 돌 때 ${e.activity}. ${e.reason}`;
    case 'sown': return `밭에 탈이 났을 때 ${e.activity}. ${e.reason}`;
    case 'thinned': return `먹을 것이 비싸서 ${e.activity}. ${e.reason}`;
    case 'fed': return mine ? `${other}에게 먹을 것을 나누어 주었다. ${e.reason}` : `먹을 것이 없을 때 ${josa.i(nameOf(e.actor))} 나누어 주었다`;
    case 'doused': return `${place}에 난 불을 이웃들과 함께 껐다`;
    case 'burned': return `불이 나서 ${josa.i(String(e.data!.name))} 다 타 버렸다. ${e.reason}`;
    case 'lost': return `불에 살림을 잃었다. ${won(Number(e.data!.cost))}어치였다`;
    case 'lodged': return mine ? `집을 잃은 ${josa.eul(other)} 우리 집에 들였다. ${e.reason}` : `집을 잃었을 때 ${josa.i(nameOf(e.actor))} 자기 집에 들여 주었다`;
    case 'turned': return mine ? `집을 잃은 ${josa.eul(other)} 들이지 못했다. ${e.reason}` : `집을 잃었을 때 ${josa.eun(nameOf(e.actor))} 함께 지내자는 말을 하지 않았다`;
    case 'rehomed': return '다시 지은 집으로 돌아왔다';
    case 'poached': return `배가 고파 밤에 ${e.data!.name}의 먹을 것을 가져왔다. ${e.reason}`;
    case 'begged': return `${e.data!.name}에 먹을 것을 부탁하러 갔다. ${e.reason}`;
    case 'spared': return mine ? `${e.data!.name}에 먹을 것을 나눠 주었다. ${e.reason}` : `먹을 것을 부탁하자 ${josa.i(String(e.data!.by))} 나눠 주었다`;
    case 'spurned': return mine ? `${e.data!.name}의 부탁을 거절했다. ${e.reason}` : `먹을 것을 부탁했지만 ${josa.i(String(e.data!.by))} 거절했다`;
    case 'grudge': return `${josa.i(String(e.data!.name))} 먹을 것을 가져갔을 때 ${e.activity}. ${e.reason}`;
    case 'truce': return `${josa.gwa(String(e.data!.name))} 화해했다. ${e.reason}`;
    case 'aimed': return `새 목표를 세웠다. ${e.activity}`;
    case 'achieved': return mine ? `목표를 이루었다. ${e.activity}` : `${josa.i(other)} 목표를 이루었다. ${e.activity}`;
    case 'dropped': return mine ? `목표를 내려놓았다. ${e.activity}` : `${josa.i(other)} 목표를 내려놓았다`;
    case 'gathering': return `${place}에서 모임을 열었다. ${e.activity}. ${Number(e.data?.n) > 1 ? `모두 ${e.data!.n}명이 왔다` : '아무도 오지 않았다'}`;
    case 'teamed': return mine ? `${other}의 목표를 돕기로 했다. ${e.activity}` : `${josa.i(other)} 내 목표를 도와주기로 했다`;
    case 'lent': return mine ? `${other}에게 ${won(Number(e.data?.given))}을 빌려주었다` : `${other}에게 ${won(Number(e.data?.given))}을 빌렸다`;
    case 'repaid': return mine ? `${other}에게 빌린 돈을 갚았다` : `${josa.i(other)} 빌린 돈을 갚았다`;
    case 'delayed': return mine ? `${other}에게 돈 갚는 날을 미뤄 달라고 했다` : `${josa.i(other)} 돈 갚는 날을 미뤘다. ${e.reason}`;
    case 'dodged': return mine ? `${other}에게 빌린 돈을 갚지 않기로 했다. ${e.reason}` : `${josa.i(other)} 빌린 돈을 갚지 않았다. ${e.reason}`;
    case 'rumor': return e.data?.warn ? (mine ? `${other}에게 도는 말을 귀띔해 주었다` : `나를 두고 "${e.activity}"라는 말이 돈다고 ${josa.i(other)} 알려 주었다`) : mine ? `${other}에게 이렇게 말했다. "${e.activity}"` : `${other}에게서 들었다. "${e.activity}"`;
    case 'cleared': return mine ? (other ? `${other}에게 내 소문을 따졌다` : '사람들에게 내 소문을 바로잡았다') : `${josa.i(other)} 소문을 두고 나에게 따졌다`;
    case 'mourn': return mine ? `${josa.i(other)} 세상을 떠났다${e.data?.family ? '. 가족이었다' : ''}` : describe(e);
    default: return describe(e);
  }
}

export function memoriesFrom(id: string, events: WorldEvent[], writings: Writing[]): Memory[] {
  const found: Memory[] = [];
  for (const e of events) {
    if (e.type === 'choice' && !e.data?.thought) continue;
    if (e.type === 'talk' && !e.data?.first) continue;
    found.push({ seq: e.seq, at: e.at, text: toldBy(id, e), about: e.actor === id ? e.other : e.actor, weight: WEIGHT[e.type] ?? 2 });
  }
  for (const w of writings) {
    if (w.kind === 'diary') { if (w.body.note) found.push({ seq: w.seq, at: w.at, text: w.body.note, about: null, weight: 2 }); }
    else if (w.body.notes[id]) {
      const about = w.who === id ? w.other : w.who;
      found.push({ seq: w.seq, at: w.at, text: `${nameOf(about)}: ${w.body.notes[id]}`, about, weight: w.body.mood === 'plain' ? 1.5 : 3 });
    }
  }
  return found;
}

/** 무거운 기억은 천천히, 가벼운 기억은 빨리 흐려진다. 상대에 관한 기억이 먼저 떠오른다. */
export function recall(memories: Memory[], t: number, about: string | null, limit: number): Memory[] {
  const strength = (m: Memory) => m.weight * 0.5 ** (Math.max(0, t - m.at) / 86400 / (m.weight * 4)) * (about && m.about === about ? 3 : 1);
  return memories.filter((m) => m.at <= t).sort((a, b) => strength(b) - strength(a) || b.seq - a.seq).slice(0, limit);
}
