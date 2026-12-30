import * as josa from './sim/josa.ts';
import { speciesName } from './sim/genes.ts';
import { places } from './sim/map.ts';
import { bearing } from './sim/terra.ts';
import { byId } from './sim/residents.ts';
import { ageOf, homeOf, info, self, SHOPS, spouseOf } from './sim/roles.ts';
import type { WeatherKind, World, WorldEvent } from './sim/types.ts';
import { weatherName } from './sim/weather.ts';
import { won } from './sim/won.ts';

const KIND: Record<string, string> = { b: '나비', r: '토끼', f: '여우' };
/** 주민, 종, 동물 번호(r12 → 토끼 12번)의 이름 */
/** 화면 앞의 사람이 스스로 정한 이름. 서버가 켜질 때와 바꿀 때 알려 준다 */
let guest = '나그네';
export const callGuest = (name: string | undefined): void => { if (name) guest = name; };
/** 지금 누가 무슨 일을 하고 어느 가게가 닫혀 있는지. 주민에게 말을 시키기 전에 알려 준다 */
let jobs: Record<string, string> = {}, shut: string[] = [], folk: World['kin']['folk'] = {}, ages: Record<string, number> = {}, kin: Record<string, string> = {}, owner: Record<string, string> = {}, love = new Map<string, boolean>(), parents: Record<string, [string, string]> = {}, lands: Record<string, string> = {};
export function learnTown(w: World): void { jobs = Object.fromEntries(w.people.map((p) => [p.id, self(w, p.id).job])); owner = {}; shut = SHOPS.filter((s) => w.market.shut[s]).map(placeOf); love = new Map(Object.entries(w.kin.love).map(([k, l]) => [k, l.wed !== null])); parents = w.kin.parents;
  const far = w.land.found.flatMap((r) => r.people.map((s) => ({ id: s.id, r })));
  lands = Object.fromEntries(w.land.found.map((r) => [r.id, r.name]));
  for (const { id, r } of far) jobs[id] = `${r.name}에 옮겨 가 사는 사람`;
  folk = w.kin.folk; ages = Object.fromEntries([...w.people, ...far].map((p) => [p.id, ageOf(w, p.id)])); owner = {};
  for (const p of [...w.people].reverse()) if (ages[p.id]! >= 18) owner[homeOf(w, p.id)] = p.id;
  kin = Object.fromEntries([...w.people, ...far].map((p) => {
    const mate = spouseOf(w, p.id), kids = Object.keys(ages).filter((x) => w.kin.parents[x]?.includes(p.id)), up = (w.kin.parents[p.id] ?? []).filter((x) => ages[x] !== undefined), of = (id: string) => info(w, id).name;
    return [p.id, [...(mate ? [`배우자 ${of(mate)}`] : []), ...(up.length ? [`부모 ${up.map(of).join(', ')}`] : []), ...(kids.length ? [`아이 ${kids.map((k) => `${of(k)}(${ages[k]}살)`).join(', ')}`] : [])].join(', ')];
  }));
}
/** 두 사람이 지금 어떤 사이인지. 가족이나 연인이 아니면 빈 글이다 */
export function tieOf(a: string, b: string): string {
  const wed = love.get([a, b].sort().join('|')), child = (x: string, y: string) => parents[x]?.includes(y);
  if (wed !== undefined) return wed ? '두 사람은 부부다' : '두 사람은 사귀는 사이다';
  if (child(a, b) || child(b, a)) { const [kid, up] = child(a, b) ? [a, b] : [b, a]; return `${josa.eun(nameOf(kid))} ${nameOf(up)}의 아이다`; }
  return parents[a]?.some((x) => parents[b]?.includes(x)) ? '두 사람은 한 부모에게서 난 형제자매다' : '';
}
export const ageNow = (id: string): number | undefined => ages[id];
export const kinNow = (id: string): string => kin[id] ?? '';
/** 마을에서 태어났거나 표에 없는 사람의 성격 */
export const folkOf = (id: string) => folk[id];
/** 주민 표나 마을 기록에 있는 사람인지 */
export const isPerson = (id: string): boolean => byId[id] !== undefined || folk[id] !== undefined;
export const jobOf = (id: string): string => jobs[id] ?? byId[id]?.job ?? '';
export const shutPlaces = (): string[] => shut;
const OTHERS: Record<string, string> = { builder: '이웃 마을 목수', town: '마을' };
export const nameOf = (id: string): string => (id === 'you' ? guest : OTHERS[id]) ?? byId[id]?.name ?? folk[id]?.name ?? (speciesName as Record<string, string>)[id] ?? (/^[brf]\d+$/.test(id) ? `${KIND[id[0]!]} ${id.slice(1)}번` : id);
const NUM = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const COUNT = ['아무도 없', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
const count = (n: number): string => (n ? `${COUNT[n] ?? n}${COUNT[n] ? ' ' : ''}명` : '가족');
export const heads = (n: number): string => `${NUM[n] ?? n}${NUM[n] ? ' ' : ''}마리`;
/** 집은 지금 사는 사람의 이름으로 부른다 */
export const placeOf = (id: string): string => (id.startsWith('home-') && ages[owner[id] ?? ''] !== undefined ? `${nameOf(owner[id]!)}의 집` : places[id]?.name ?? lands[id] ?? '');
export const clock = (unix: number): string => new Date((unix + 32400) * 1000).toISOString().slice(11, 16);

/** 사건 한 줄 설명. 이유는 따로 보여 준다. */
export function describe(e: WorldEvent): string {
  const who = nameOf(e.actor), other = e.other ? nameOf(e.other) : '', own = /^home-|^apartment$|^farmhouse$/.test(e.place) && !['deliver', 'aid', 'chat', 'gift'].includes(e.type) && !/배달|간호/.test(e.activity), place = own ? (byId[e.actor]?.home === e.place ? places[e.place]!.name : '집') : placeOf(e.place), d = e.data ?? {};
  const pair = `${josa.gwa(who)} ${other}`;
  switch (e.type) {
    case 'depart': return `${who}, ${josa.ro(place)} 출발`;
    case 'arrive': return `${who}, ${place}에서 ${e.activity}`;
    case 'activity': return `${who}, ${e.activity}`;
    case 'deliver': return `${who}, ${place}에 우편물을 전함`;
    case 'paid': return `${who}, ${e.activity} ${d.hours}시간에 ${won(Number(d.pay))} 벎`;
    case 'meal': return d.from ? `${who}, ${e.activity}` : `${who}, 일터에서 식사`;
    case 'bought': return `${who}, ${josa.eul(e.activity)} ${won(Number(d.cost))}에 삼`;
    case 'rent': return `${who}, 집세와 공과금 ${won(Number(d.cost))} 냄`;
    case 'talk': return d.first ? `${pair}, ${place}에서 처음 말을 나눔` : `${pair}, ${place}에서 이야기를 나눔`;
    case 'promise': {
      const when = new Date((Number(d.when) + 32400) * 1000);
      return `${pair}, ${when.getUTCDate()}일 ${clock(Number(d.when))} ${place} 약속`;
    }
    case 'met': return `${pair}, ${place}에서 만나 ${e.activity}`;
    case 'broken': return `${who}, ${josa.gwa(other)}의 ${place} 약속에 오지 않음`;
    case 'cancelled': return d.party ? `${who}의 모임이 열리지 못함. ${e.activity}` : `${pair}의 ${place} 약속이 취소됨`;
    case 'choice': return `${who}, ${e.activity}`;
    case 'quarrel': return `${pair}, ${place}에서 말다툼`;
    case 'makeup': return `${pair}, 화해함`;
    case 'skipped': return `${who}, ${josa.eul(e.activity)} 쉼`;
    case 'closed': return `${who}, 닫힌 ${place} 앞에서 돌아섬`;
    case 'weather': return d.observed ? `기상 관측 ${weatherName[d.kind as WeatherKind]}, ${d.temp}도` : `${e.activity}, ${d.temp}도`;
    case 'arrived': return d.species === 'butterfly' && e.activity === '자리 잡음' ? `나비 ${heads(Number(d.n))}, 꽃밭 둘레에 자리 잡음` : `${who} ${heads(Number(d.n))}, 산을 넘어 ${e.activity === '돌아옴' ? '숲으로' : '숲에'} ${e.activity}`;
    case 'born': return `${e.activity} ${e.actor.slice(1)}번, ${e.actor[0] === 'b' ? '날개를 폄' : '태어남'}`;
    case 'died': return `${e.activity} ${e.actor.slice(1)}번, ${d.days}일을 살고 죽음`;
    case 'species': return `새로운 종, ${josa.i(String(d.name))} 갈라져 나옴`;
    case 'extinct': return `${josa.i(d.name ? String(d.name) : who)} 청사포에서 사라짐`;
    case 'variant': return `처음 보는 ${josa.i(e.activity)} 태어남`;
    case 'census': return `생태 관측, 꽃 ${d.flower}포기, 나비 ${d.butterfly}마리, 토끼 ${d.rabbit}마리, 여우 ${d.fox}마리`;
    case 'drought': return e.activity;
    case 'sighting': return `${who}, ${place}에서 ${e.activity} ${heads(Number(d.n))}를 봄`;
    case 'planted': return `${who}, 꽃밭에 꽃 두 포기를 심음`;
    case 'raid': return `${who}, 밭의 싹을 뜯던 토끼 ${heads(Number(d.n))}를 쫓아냄`;
    case 'harvest': return `${who}, 채소 ${d.n}묶음을 거둠`;
    case 'damage': return `토끼가 하루에 밭작물 ${d.n}묶음을 뜯어 먹음`;
    case 'price': return `채소값 한 묶음에 ${won(Number(d.price))}, ${Math.abs(Number(d.percent))}% ${Number(d.percent) > 0 ? '오름' : '내림'}`;
    case 'menu': return `${place}, ${e.actor === 'cafe' ? '식사' : '빵'} 값을 ${josa.ro(won(Number(d.price)))} ${e.activity === '값 올림' ? '올림' : '내림'}`;
    case 'hours': return `${who}, ${place} ${josa.i(e.activity.split(' ')[0]!)} ${e.activity.split(' ')[1]}`;
    case 'hired': return `${who}, ${e.activity}`;
    case 'visitors': return `${place}에 바깥 손님 ${d.n}명, ${won(Number(d.income))}`;
    case 'market': return `장부 정리, 채소 한 묶음 ${won(Number(d.price))}, 창고에 ${d.stock}묶음`;
    case 'grant': return `마을 금고에 구청 보조금 ${josa.i(won(Number(d.income)))} 들어옴`;
    case 'vote': return `주민 투표, ${String(d.project).startsWith('reopen-') ? `${josa.eul(place)} 다시 열기로` : d.project === 'share' ? `${josa.eul(e.activity)} 나누기로` : d.project === 'bulbs' ? '마을에 꽃을 심기로' : `${josa.eul(e.activity)} 짓기로`} 함`;
    case 'started': return String(d.project).startsWith('reopen-') ? `${who}, 빈 ${josa.eul(place)} 고치기 시작함` : d.project === 'bulbs' ? `${who}, 꽃 심는 일을 맡음` : `${who}, ${e.activity} 공사를 맡음`;
    case 'built': return String(d.project).startsWith('reopen-') ? `${josa.i(place)} 다시 문을 엶` : d.project === 'bulbs' ? '마을 꽃 심기를 마침' : `${josa.i(e.activity)} 다 지어짐`;
    case 'ruined': return `${josa.i(e.activity)} 폭풍에 무너짐`;
    case 'share': return `${who}, 마을 살림 지원금 ${won(Number(d.pay))} 받음`;
    case 'picture': return `${who}, ${place}에서 ${josa.eul(e.activity)} 남김`;
    case 'chat': return `${josa.i(who)} ${other}에게 말을 건넴`;
    case 'gift': return `${josa.i(who)} ${other}에게 ${josa.eul(e.activity)} 건넴`;
    case 'did': return `${who}, ${e.activity}`;
    case 'shut': return `${josa.i(place)} 문을 아주 닫음`;
    case 'invest': return `${who}, ${place} 살림에 자기 돈 ${josa.eul(won(Number(d.put)))} 넣음`;
    case 'aid': return `${josa.i(who)} ${other}에게 ${josa.eul(won(Number(d.given)))} 보태 줌`;
    case 'confess': return `${josa.i(who)} ${other}에게 ${e.activity}`;
    case 'couple': return `${pair}, ${e.activity}`;
    case 'refused': return d.propose ? `${josa.i(who)} ${other}에게 결혼은 아직이라고 말함` : `${josa.i(who)} ${other}의 마음을 받아들이지 않음`;
    case 'engaged': return `${pair}, 결혼하기로 함`;
    case 'wedding': return `${pair}, ${place}에서 결혼함`;
    case 'parted': return d.wed ? `${pair}, 갈라섬` : `${pair}, 헤어짐`;
    case 'expecting': return `${pair}, 아이를 기다림`;
    case 'birth': return `${josa.gwa(nameOf(String(d.a)))} ${nameOf(String(d.b))}의 아이 ${josa.i(who)} 태어남`;
    case 'held': return `${who}, 아이 ${josa.eul(other)} 처음 안아 봄`;
    case 'grown': return `${josa.i(who)} 어른이 됨`;
    case 'took': return `${who}, ${e.activity}`;
    case 'retired': return `${who}, ${e.activity}`;
    case 'adopted': return `${josa.i(who)} ${josa.eul(other)} 맡아 키우기로 함`;
    case 'sick': return `${who}, ${e.activity}`;
    case 'healed': return `${who}, 병이 나아 일어남`;
    case 'passed': return `${josa.i(who)} ${d.age}살로 세상을 떠남`;
    case 'mourn': return `${who}, ${other}의 소식을 듣고 슬퍼함`;
    case 'funeral': return `${who}의 장례, ${count(Number(d.n))}이 함께함`;
    case 'pension': return `${who}, 연금 ${won(Number(d.pay))} 받음`;
    case 'left': return `${josa.i(who)} 청사포를 떠남`;
    case 'farewell': return `${josa.i(who)} 떠나는 ${josa.eul(other)} 배웅함`;
    case 'ballot': if (d.law) return `${who}, ‘${e.activity}’에 ${d.vote === 'yes' ? '찬성' : '반대'}함`; return `${who}, 투표지에 ${josa.eul(e.activity)} 적음`;
    case 'explored': return `${who}, 아무도 가 보지 않은 ${bearing(Number(d.x), Number(d.y))}으로 길을 나섬`;
    case 'found': return `${who}, ${josa.eul(e.activity)} 처음 보고 돌아옴`;
    case 'named': return `${who}, 찾아낸 곳에 ${josa.ira(e.activity)}는 이름을 붙임`;
    case 'settled': return `${who}, ${e.activity}`;
    case 'council': return `${place} 사람들, 이번 주에 할 일을 ${josa.ro(e.activity)} 정함`;
    case 'raised': return `${place}에 ${josa.i(e.activity)} 생김`;
    case 'wrecked': return `${place}의 ${josa.i(e.activity)} 폭풍에 무너짐`;
    case 'hunger': return `${place}에 ${josa.i('먹을 것')} 떨어짐`;
    case 'joined': return `${who}, 멀리서 ${josa.ro(place)} 이사 옴`;
    case 'shipment': return `${place}에서 먹을 것 ${d.n}묶음을 보내옴`;
    case 'letter': return `${other}에게 ${who}의 편지가 옴`;
    case 'deserted': return `${josa.i(place)} 빈 마을이 됨`;
    case 'returned': return `${who}, 청사포로 돌아옴`;
    case 'proposed': return `${josa.i(who)} ${d.repeal ? '규칙을 없애자고 함' : '안건을 냄'}. ${e.activity}`;
    case 'lawed': return `새 규칙이 정해짐. ${e.activity}. ${d.terms}`;
    case 'rejected': return `안건이 부결됨. ${e.activity}${d.repeal ? ' 없애기' : ''}`;
    case 'repealed': return d.faded ? `약속이 흐지부지됨. ${e.activity}` : `규칙이 없어짐. ${e.activity}`;
    case 'labor': return `밭 울력, ${d.n}명이 나와 함께 일함`;
    case 'spent': return `${who}, ${e.activity}. ${won(Number(d.cost))} 씀`;
    case 'stall': return Number(d.n) ? `${who}의 좌판, ${josa.eul(e.activity)} ${d.n}명이 사 감. ${won(Number(d.income))} 남음` : `${who}의 좌판, 아무도 사 가지 않음`;
    case 'taxed': return `${e.activity}, 마을 금고로 ${won(Number(d.income))} 걷힘`;
    case 'doled': return Number(d.n) ? `${e.activity}, ${d.n}명에게 모두 ${won(Number(d.given))} 나눔` : `${e.activity}, 금고가 비어 나누지 못함`;
    case 'fined': return `${who}, ‘${e.activity}’ 규칙을 어김${d.fine ? `. 벌금 ${won(Number(d.fine))}` : ''}`;
    case 'erected': return `${place}에 ${josa.i(`‘${e.activity}’`)} 세워짐`;
    case 'custom': return `${place}에 풍습이 생김. ${e.activity}`;
    case 'plague': return `마을에 ${josa.i(e.activity)} 돌기 시작함. ${d.n}명이 앓아누움`;
    case 'plagueend': return `${josa.i(e.activity)} 가라앉음. 모두 ${d.hit}명이 앓았고 ${Number(d.dead) ? `${d.dead}명이 세상을 떠남` : '모두 살아남음'}`;
    case 'guarded': return `${josa.i(who)} ${e.activity}`;
    case 'blight': return `밭에 ${josa.i(e.activity)} 듦. 작물의 ${d.lost}%를 잃음`;
    case 'blightend': return `밭이 되살아남. ${d.days}일 만`;
    case 'sown': case 'thinned': return `${josa.i(who)} ${e.activity}`;
    case 'fed': return `${josa.i(who)} ${nameOf(e.other!)}에게 먹을 것을 나눔`;
    case 'fire': return `${place}에 불이 남`;
    case 'doused': return `${d.name}의 불을 끔`.replace('의 집의', '의 집') + (Number(d.n) ? `. ${d.n}명이 물을 나름` : '');
    case 'burned': return `${josa.i(String(d.name))} 다 타 버림`;
    case 'lost': return `${who}, 불에 살림 ${won(Number(d.cost))}어치를 잃음`;
    case 'lodged': return `${josa.i(who)} 집을 잃은 ${josa.eul(nameOf(e.other!))} 들임`;
    case 'turned': return `${josa.i(who)} ${nameOf(e.other!)}에게 함께 지내자고 하지 못함`;
    case 'rehomed': return `${josa.i(who)} 다시 지은 집으로 돌아감`;
    case 'poached': return `${josa.i(who)} 밤에 ${d.name}의 먹을 것 ${d.n}묶음을 가져감`;
    case 'begged': return `${josa.i(who)} ${d.name}에 먹을 것을 부탁하러 감`;
    case 'spared': return `${josa.i(String(d.by))} ${d.name}에 먹을 것 ${d.n}묶음을 나눠 줌`;
    case 'spurned': return `${josa.i(String(d.by))} ${d.name}의 부탁을 거절함`;
    case 'grudge': return `${josa.i(String(d.by))} ${d.name}의 일을 ${e.activity}`;
    case 'feud': return `${josa.i(e.activity.replace(', ', '와 '))} 등을 짐`;
    case 'truce': return `${josa.i(e.activity.replace(', ', '와 '))} 화해함. ${d.days}일 만`;
    case 'aimed': return `${who}, 새 목표를 세움. ${e.activity}`;
    case 'achieved': return `${who}, 목표를 이룸. ${e.activity}`;
    case 'dropped': return `${who}, 목표를 내려놓음. ${e.activity}`;
    case 'gathering': return d.town ? `마을 모임이 ${place}에서 열림. ${e.activity}. ${d.n}명이 모임` : `${who}의 모임이 ${place}에서 열림. ${e.activity}. ${Number(d.n) > 1 ? `모두 ${d.n}명이 모임` : '아무도 오지 않음'}`;
    case 'teamed': return `${josa.i(who)} ${other}의 목표를 돕기로 함. ${e.activity}`;
    case 'lent': return `${josa.i(who)} ${other}에게 ${josa.eul(won(Number(d.given)))} 빌려줌`;
    case 'repaid': return `${josa.i(who)} ${other}에게 빌린 ${josa.eul(won(Number(d.given)))} 갚음`;
    case 'delayed': return `${josa.i(who)} ${other}에게 돈 갚는 날을 미뤄 달라고 함`;
    case 'dodged': return `${josa.i(who)} ${other}에게 빌린 ${josa.eul(won(Number(d.amount)))} 갚지 않기로 함`;
    case 'rumor': return d.warn ? `${josa.i(who)} ${other}에게 본인 이야기가 돈다고 귀띔함` : `${josa.i(who)} ${other}에게 ${d.about === e.other ? '바로 그 사람' : nameOf(String(d.about))} 이야기를 함. “${e.activity}”`;
    case 'cleared': return other ? `${josa.i(who)} ${other}에게 소문을 따짐` : `${josa.i(who)} 자기 소문을 바로잡음`;
    case 'flood': return '강물이 넘쳐 밭이 물에 잠김';
    case 'moved': return `${who}, ${josa.ro(placeOf(e.place))} 이사 옴`;
  }
}
