// 청사포 일보. 하루치 사건만 보고 기사를 쓴다. 근거 사건이 없는 문장은 싣지 않는다.
import { bearing } from './sim/terra.ts';
import { clock, heads, isPerson, nameOf, placeOf } from './describe.ts';
import * as josa from './sim/josa.ts';
import { DAY, DAY_START, HOUR, midnightOf } from './sim/time.ts';
import { projectOf } from './sim/town.ts';
import type { WeatherKind, WorldEvent } from './sim/types.ts';
import { weatherName } from './sim/weather.ts';
import { UNIT, won } from './sim/won.ts';

export type Article = { section: string; title: string; body: string; place: string | null; events: number[] };
export type Stats = {
  /** 하루가 온전히 기록되지 않아 비교에 쓰지 않는 날 */
  partial: boolean;
  /** 정오에 센 꽃과 동물의 수 */
  eco?: Record<string, number>;
  earned: number; spent: number; cafe: number; bakery: number; talks: number; kept: number; broken: number; temp: number | null;
};
export type Paper = { day: number; at: number; issue: number; population: number; articles: Article[]; stats: Stats;
  /** 1면에 싣는 나래의 사진이나 유나의 그림. 그날 만든 것이 있을 때만 */
  photo?: { seq: number; at: number; actor: string; place: string; data: WorldEvent['data'] } };

export const dayBegins = (day: number): number => midnightOf(day) + DAY_START;
export const publishAt = (day: number): number => midnightOf(day + 1) + 6 * HOUR;

const NUM = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
const count = (n: number): string => (NUM[n] ? `${NUM[n]} 명` : `${n}명`);
const unique = <T>(xs: T[]): T[] => [...new Set(xs)];
const seqs = (es: WorldEvent[]): number[] => es.map((e) => e.seq);
const sum = (es: WorldEvent[], key: string): number => es.reduce((n, e) => n + Number(e.data?.[key] ?? 0), 0);
const names = (ids: string[]): string => unique(ids).map(nameOf).join(', ');

function compared(now: number, before: number | undefined, unit: string): string {
  if (before === undefined) return '';
  if (now === before) return ` 전날과 같다.`;
  return ` 전날보다 ${Math.abs(now - before).toLocaleString('ko-KR')}${unit} ${now > before ? '많다' : '적다'}.`;
}

export function writePaper(day: number, events: WorldEvent[], previous: Stats | null, meta: { issue: number; population: number; startedAt: number }): Paper {
  const of = (type: WorldEvent['type']) => events.filter((e) => e.type === type);
  const paid = of('paid'), rents = of('rent'), moved = of('moved'), broken = of('broken'), met = of('met');
  const spending = events.filter((e) => e.type !== 'rent' && e.type !== 'vote' && e.data?.cost);
  const guests = (place: string) => spending.filter((e) => e.place === place);
  const observed = events.filter((e) => e.type === 'weather' && e.data?.observed);
  const noon = observed.find((e) => clock(e.at) === '15:00');
  const stats: Stats = {
    partial: meta.startedAt > dayBegins(day) || moved.length > 0,
    earned: sum(paid, 'pay'), spent: sum(spending, 'cost'), cafe: guests('cafe').length, bakery: guests('bakery').length,
    talks: of('talk').length, kept: met.length, broken: broken.length, temp: noon ? Number(noon.data!.temp) : null,
  };
  const survey = of('census').at(-1);
  if (survey) stats.eco = Object.fromEntries(['flower', 'butterfly', 'rabbit', 'fox'].map((k) => [k, Number(survey.data![k])]));
  const before = previous && !previous.partial && !stats.partial ? previous : null;
  /** 뽑힌 일에 표를 던진 사람이 투표지에 적은 까닭 하나 */
  const quote = (vote: WorldEvent): string => { const b = of('ballot').find((x) => x.data!.project === vote.data!.project && x.data!.thought); return b ? ` 투표지 하나에는 "${b.reason}"라고 적혀 있었다.` : ''; };
  const found: (Article & { weight: number })[] = [];
  const add = (weight: number, section: string, title: string, body: string, place: string | null, evidence: number[]) =>
    found.push({ weight, section, title, body, place, events: unique(evidence) });

  if (moved.length) {
    add(100, '사회', `새 이웃 ${count(moved.length)}, 청사포로 이사`, `${names(moved.map((e) => e.actor))}. 마을 사람은 이제 모두 ${count(meta.population)}이다.`, moved[0]!.place, seqs(moved));
  }
  for (const e of of('bought'))
    add(80, '인물', `${nameOf(e.actor)}, ${e.activity} 장만`, `그동안 모은 돈에서 ${josa.eul(won(Number(e.data!.cost)))} 치렀다.`, e.place, [e.seq]);

  for (const e of broken.slice(0, 2)) {
    const why = e.reason === '추가 근무를 함' ? `${josa.eun(nameOf(e.actor))} 그 시간에 추가 근무를 했다.`
      : e.reason === '너무 지쳐서 쉬기로 함' ? `${josa.eun(nameOf(e.actor))} 너무 지쳐 쉬기로 했다.` : `${josa.eun(nameOf(e.actor))} 제시간에 오지 못했다.`;
    add(70, '사회', `${placeOf(e.place)}에서 혼자 기다린 ${nameOf(e.other!)}`, `${josa.gwa(nameOf(e.actor))} 만나기로 한 날이었다. ${why}`, e.place, [e.cause!, e.seq]);
  }

  for (const e of of('quarrel').slice(0, 1))
    add(78, '사회', `${josa.gwa(nameOf(e.actor))} ${nameOf(e.other!)}, ${placeOf(e.place)}에서 말다툼`, '두 사람은 화해하지 않은 채 헤어졌다.', e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  for (const e of of('makeup').slice(0, 1))
    add(76, '생활', `${josa.gwa(nameOf(e.actor))} ${nameOf(e.other!)}, 화해`, '다툰 뒤 서먹하던 사이가 풀렸다.', e.place, [...(e.cause ? [e.cause] : []), e.seq]);

  // ── 사람의 일생 ──. 고백과 거절처럼 두 사람만의 일은 싣지 않는다
  const cause = (e: WorldEvent) => (e.cause ? [e.cause, e.seq] : [e.seq]);
  for (const e of of('passed')) {
    const near = of('mourn').filter((x) => x.other === e.actor);
    add(110, '부고', `${nameOf(e.actor)}, ${e.data!.age}살로 세상을 떠나`, `${e.reason.replace('감음', '감았다').replace('못함', '못했다')}.${near.length ? ` ${names(near.map((x) => x.actor))}, 슬픔에 잠겼다.` : ''}`, e.place, [...cause(e), ...seqs(near)]);
  }
  for (const e of of('funeral')) add(93, '부고', `${josa.eul(nameOf(e.actor))} 보내며`, e.data!.n ? `기억의 언덕에 ${josa.i(count(Number(e.data!.n)))} 모였다.` : '기억의 언덕에서 조용히 장례를 치렀다.', e.place, cause(e));
  for (const e of of('birth')) add(105, '사회', `${e.data!.region ? `${placeOf(e.place)}에서 ` : ''}${josa.i(nameOf(e.actor))} 태어났다`, `${josa.gwa(nameOf(String(e.data!.a)))} ${nameOf(String(e.data!.b))}의 아이다.${e.data!.region ? '' : ` 마을 사람은 이제 ${count(meta.population)}이다.`}`, e.data!.region ? null : e.place, cause(e));
  for (const e of of('wedding')) add(104, '사회', `${josa.gwa(nameOf(e.actor))} ${nameOf(e.other!)}, 결혼`, `${placeOf(e.place)}에서 식을 올렸다.${e.data!.n ? ` ${josa.i(count(Number(e.data!.n)))} 찾아와 축하했다.` : ''}`, e.place, cause(e));
  for (const e of of('engaged')) add(81, '인물', `${josa.gwa(nameOf(e.actor))} ${nameOf(e.other!)}, 결혼하기로`, `${new Date((Number(e.data!.when) + 32400) * 1000).getUTCDate()}일 일요일 아침 광장에서 식을 올린다.`, e.place, cause(e));
  const said = (type: WorldEvent['type'], skip: (e: WorldEvent) => boolean = () => false) => { const x = of(type).find((e) => e.data?.thought && e.reason && !skip(e)); return x ? ` ${josa.eun(nameOf(x.actor))} “${x.reason}”라고 말했다.` : ''; };
  for (const e of of('plague')) { const g = of('guarded'), home = g.filter((x) => x.activity === '집에 머물기로 함').length; add(140, '사회', `마을에 ${e.activity}`, `${e.data!.n}명이 잇따라 앓아누웠다. 같은 자리에 있으면 옮는 병이다.${home ? ` ${home}명은 집에 머물기로 했다.` : ''}${said('guarded')}`, null, [e.seq, ...seqs(g)]); }
  if (!of('plague').length && of('guarded').length) add(72, '사회', '병을 피하는 저마다의 길', `${of('guarded').length}명이 어떻게 지낼지 다시 정했다.${said('guarded')}`, null, seqs(of('guarded')));
  for (const e of of('plagueend')) add(120, '사회', `${e.activity}, ${e.data!.days}일 만에 가라앉아`, `모두 ${e.data!.hit}명이 앓았다. ${Number(e.data!.dead) ? `${e.data!.dead}명이 일어나지 못했다.` : '세상을 떠난 사람은 없다.'}`, null, cause(e));
  for (const e of of('blight')) add(130, '경제', `밭에 ${e.activity}, 작물 ${e.data!.lost}% 잃어`, `${josa.ro(e.reason)} 생긴 일로 보인다.${of('sown').map((x) => ` ${josa.eun(nameOf(x.actor))} ${x.activity}.`).join('')}${said('sown')}`, 'farm', [...cause(e), ...seqs(of('sown'))]);
  for (const e of of('blightend')) add(100, '경제', `밭이 되살아나, ${e.data!.days}일 만`, `채소 한 묶음은 지금 ${won(Number(e.data!.price))}이다.`, 'farm', cause(e));
  if (of('thinned').length > 1) add(84, '사회', `끼니를 줄인 사람 ${of('thinned').length}명`, `먹을 것이 비싸져서다.${said('thinned')}${of('fed').length ? ` ${of('fed').length}명은 이웃과 먹을 것을 나누었다.` : ''}`, null, [...seqs(of('thinned')), ...seqs(of('fed'))]);
  for (const e of of('burned')) { const h = of('lodged').find((x) => x.cause === e.seq); add(150, '사회', `${e.data!.name}, 불에 타`, `${e.reason}. ${Number(e.data!.n) ? `${e.data!.n}명이 물을 날랐다` : '불을 끄러 온 사람은 없었다'}.${h ? ` 집을 잃은 ${josa.eun(nameOf(h.other!))} ${nameOf(h.actor)}의 집에서 지낸다.` : ''}`, e.place, [...cause(e), ...(h ? [h.seq] : [])]); }
  for (const e of of('doused')) add(112, '사회', `${e.data!.name}에 불, 이웃들이 꺼`, `${String(e.data!.who || '').split(',').filter(Boolean).map(nameOf).join(', ') || '쏟아진 비'}${Number(e.data!.n) ? josa.i(String(nameOf(String(e.data!.who).split(',').at(-1)!))).slice(-1) + ' 달려와 물을 날랐다' : '가 불을 껐다'}.`, e.place, cause(e));
  for (const e of of('rehomed')) add(80, '사회', `${nameOf(e.actor)}, 다시 지은 집으로`, '불에 탄 자리에 새 기둥이 섰다.', e.place, cause(e));
  for (const e of of('feud')) add(118, '바깥땅', `${e.activity}, 등을 져`, `${e.reason}. 이제 먹을 것도 사람도 오가지 않는다.`, null, cause(e));
  for (const e of of('truce')) add(116, '바깥땅', `${e.activity}, ${e.data!.days}일 만에 화해`, `${e.reason ? `“${e.reason}” ` : ''}끊겼던 길이 다시 열린다.`, null, cause(e));
  for (const e of of('spared')) add(76, '바깥땅', `${e.data!.by}, 이웃 ${e.data!.name}에 양식 나눠`, `${e.data!.n}묶음이다.${e.reason ? ` ${josa.eun(nameOf(e.actor))} “${e.reason}”라고 했다.` : ''}`, null, cause(e));
  for (const e of of('poached').slice(0, 1)) { const g = of('grudge').find((x) => x.cause === e.seq); if (g) add(82, '바깥땅', `${e.data!.by}, 밤에 ${e.data!.name}의 양식 가져가`, `${e.data!.n}묶음이 없어졌다. ${josa.eun(String(e.data!.name))} ${g.activity}.`, null, [...cause(e), g.seq]); }
  for (const e of of('lawed')) { const no = of('ballot').find((x) => x.data!.law === e.cause && x.data!.vote === 'no' && x.data!.thought); add(106, '사회', `새 규칙, ${e.activity}`, `${e.data!.terms}. ${josa.i(nameOf(e.actor))} 낸 안건이고 찬성 ${e.data!.yes}, 반대 ${e.data!.no}이었다.${no ? ` 반대한 사람은 “${no.reason}”라고 적었다.` : ''}`, null, cause(e)); }
  for (const e of of('rejected')) add(74, '사회', `부결, ${e.activity}`, `${josa.i(nameOf(e.actor))} 낸 안건이다. 찬성 ${e.data!.yes}, 반대 ${e.data!.no}.`, null, cause(e));
  for (const e of of('labor')) add(88, '사회', `밭에 모인 이웃 ${count(Number(e.data!.n))}`, `‘${e.activity}’ 규칙에 따라 저녁에 다 같이 밭일을 했다.${e.data!.sick ? ' 병든 밭이 조금 일찍 살아날 것 같다.' : ''}`, 'farm', cause(e));
  for (const e of of('spent')) add(e.data!.kind === 'give' ? 85 : 68, '생활', `${nameOf(e.actor)}, ${e.activity}`, `${won(Number(e.data!.cost))}이 들었다.${e.data!.thought && e.reason ? ` “${e.reason}”라고 했다.` : ''}`, e.place, cause(e));
  { const all = of('stall').filter((e) => Number(e.data!.n)); if (all.length) add(46, '경제', `광장에 선 좌판, ${all[0]!.activity}`, `${names(all.map((e) => e.actor))}의 좌판에서 모두 ${sum(all, 'n')}명이 사 갔다.`, 'plaza', seqs(all)); }
  for (const e of of('repealed').filter((x) => x.data!.faded)) add(42, '사회', `흐지부지된 약속, ${e.activity}`, '말로만 한 약속이라 두 달 만에 잊혔다.', null, cause(e));
  for (const e of of('repealed').filter((x) => !x.data!.faded)) add(95, '사회', `규칙 폐지, ${e.activity}`, `찬성 ${e.data!.yes}, 반대 ${e.data!.no}. 이제 지키지 않아도 된다.`, null, cause(e));
  for (const e of of('proposed')) add(65, '사회', `${nameOf(e.actor)}, 마을 회의에 안건`, `‘${e.activity}’${e.data!.repeal ? ' 규칙을 없애자는 것이다' : '. ' + e.data!.terms}.${e.reason ? ` “${e.reason}”` : ''} 목요일 저녁에 표를 모은다.`, null, cause(e));
  for (const e of of('fined').slice(0, 2)) add(56, '사회', `${nameOf(e.actor)}, 마을 규칙을 어겨`, `‘${e.activity}’. ${placeOf(e.place)}에 있다가 ${/눈에 띔$/.test(e.reason) ? '이웃의 눈에 띄었다' : '들켰다'}.${e.data!.fine ? ` 벌금은 ${won(Number(e.data!.fine))}이다.` : ''}`, e.place, cause(e));
  for (const e of of('taxed').slice(0, 1)) add(44, '경제', `세금 ${won(Number(e.data!.income))} 걷혀`, `‘${e.activity}’에 따른 것이다.${of('doled').length ? ` 형편에 따라 ${won(sum(of('doled'), 'given'))}을 나누었다.` : ''}`, null, [...seqs(of('taxed')), ...seqs(of('doled'))]);
  for (const e of of('erected')) add(96, '사회', `${placeOf(e.place)}에 ${e.activity}`, `마을 돈 ${josa.eul(won(Number(e.data!.cost)))} 들였다. ${josa.i(nameOf(e.actor))} 낸 안건이었다.`, e.place, cause(e));
  for (const e of of('custom')) add(78, '바깥땅', `${placeOf(e.place)}의 새 풍습`, `‘${e.activity}’. ${e.reason ? `“${e.reason}”` : ''}`, null, cause(e));
  for (const e of of('achieved')) add(86, '인물', `${nameOf(e.actor)}, 목표를 이루다`, `‘${e.activity}’. ${Number(e.data!.days) > 0 ? `${e.data!.days}일 만이다. ` : ''}${/도움으로$/.test(e.reason) ? `${e.reason} 해냈다.` : e.reason ? `“${e.reason}”라던 일이다.` : ''}`, e.place, cause(e));
  const set = of('aimed'); if (set.length) add(48, '인물', set.length > 1 ? `새 목표를 세운 사람 ${count(set.length)}` : `${nameOf(set[0]!.actor)}, 새 목표`, set.slice(0, 3).map((e) => `${josa.eun(nameOf(e.actor))} ‘${e.activity}’`).join(', ') + (set.length > 3 ? ' 등이다.' : '를 마음에 두었다.'), null, seqs(set));
  for (const e of of('gathering')) add(83, '생활', `${placeOf(e.place)}에서 ${e.data!.town ? '마을' : `${nameOf(e.actor)}의`} 모임`, Number(e.data!.n) > 1 ? `‘${e.activity}’에 ${josa.i(count(Number(e.data!.n)))} 모였다.` : `‘${e.activity}’. 아무도 오지 않았다.`, e.place, cause(e));
  for (const e of of('dodged')) add(80, '사회', `${nameOf(e.actor)}, 빌린 ${josa.eul(won(Number(e.data!.amount)))} 갚지 않기로`, `${josa.i(nameOf(e.other!))} 빌려준 돈이다. 두 사람의 사이가 틀어졌다.`, null, cause(e));
  const talk = of('rumor').filter((e) => !e.data!.warn); if (talk.length > 1) { const e = talk.at(-1)!; add(53, '생활', `${nameOf(String(e.data!.about))}, 사람들 입에 올라`, `“${e.activity}”라는 말이 돈다.${of('cleared').some((x) => x.actor === e.data!.about) ? ' 본인은 사실과 다르다고 했다.' : ' 확인된 것은 아니다.'}`, null, seqs(talk)); }
  for (const e of of('grown')) add(73, '인물', `${nameOf(e.actor)}, 어른이 되다`, '이 마을에서 태어나 열여덟 살이 되었다.', null, cause(e));
  for (const e of of('took')) add(90, '일터', `${nameOf(e.actor)}, ${e.activity.replace('이어받음', '이어받아')}`, `비어 있던 자리가 채워졌다.${e.data!.thought && e.reason ? ` "${e.reason}"라고 했다.` : ''}`, e.place, cause(e));
  for (const e of of('retired')) add(89, '인물', `${nameOf(e.actor)}, ${e.activity.replace('내려놓음', '내려놓아')}`, `${e.data!.age}살이다.${e.data!.thought && e.reason ? ` "${e.reason}"라고 했다.` : ''}`, null, cause(e));
  for (const e of of('adopted')) add(87, '생활', `${nameOf(e.actor)}, ${josa.eul(nameOf(e.other!))} 맡아 키우기로`, '돌봐 줄 사람을 잃은 아이다.', null, cause(e));
  const grave = of('sick').filter((e) => e.data!.grave);
  if (grave.length) add(71, '생활', `${names(grave.map((e) => e.actor))}, 크게 앓아누워`, '이웃들이 걱정하고 있다.', null, seqs(grave));

  // ── 바깥땅 ──
  const why = (e: WorldEvent): string => (e.data?.thought && e.reason ? ` "${e.reason}"라고 했다.` : '');
  for (const e of of('explored')) add(82, '바깥땅', `${nameOf(e.actor)}, 먼 길을 나서`, `아무도 가 보지 않은 ${bearing(Number(e.data!.x), Number(e.data!.y))}으로 떠났다. ${e.data!.days}일쯤 걸린다.${why(e)}`, null, cause(e));
  for (const e of of('found')) { const n = of('named').find((x) => x.data!.region === e.data!.region); add(103, '바깥땅', n ? `${bearing(Number(e.data!.x), Number(e.data!.y))}에서 ${josa.eul(n.activity)} 찾아내` : `${nameOf(e.actor)}, 새로운 땅을 보고 돌아와`, `${josa.i(nameOf(e.actor))} 다녀와 전한 ${e.activity}이다. ${e.reason}${n ? why(n) : ''}`, null, [...cause(e), ...(n ? [n.seq] : [])]); }
  const gone = new Map<string, WorldEvent[]>(); for (const e of of('settled')) gone.set(e.place, [...(gone.get(e.place) ?? []), e]);
  for (const list of gone.values()) { const e = list[0]!; add(102, '바깥땅', `${names(list.map((x) => x.actor))}, ${josa.ro(placeOf(e.place))} 옮겨 가`, `${list.some((x) => x.data!.pioneer) ? '그곳에 자리 잡은 첫 사람이다.' : '먼저 간 이웃들과 함께 산다.'}${why(list.find((x) => x.data!.thought) ?? e)}`, null, seqs(list)); }
  for (const e of of('deserted')) add(101, '바깥땅', `${placeOf(e.place)}, 빈 마을이 되다`, `첫 사람이 자리 잡은 지 ${e.data!.days}일 만이다. 까닭은 이렇다. "${e.reason}"`, null, cause(e));
  for (const e of of('hunger')) add(94, '바깥땅', `${placeOf(e.place)}, 먹을 것이 떨어져`, `${e.reason.replace(/음$/, '았다')}. ${josa.i(count(Number(e.data!.n)))} 버티고 있다.`, null, cause(e));
  for (const e of of('flood')) add(96, '바깥땅', '강물이 넘쳐 밭이 잠겨', `${e.reason.replace(/남$/, '났다')}. 채소 ${e.data!.lost}묶음어치가 쓸려 갔다.`, 'farm', cause(e));
  const rose = of('raised'); for (const e of rose.slice(0, 2)) add(77, '바깥땅', `${placeOf(e.place)}에 ${josa.i(e.activity)} 생겨`, `${e.reason}.`, null, cause(e));
  for (const e of of('wrecked').slice(0, 1)) add(79, '바깥땅', `폭풍에 ${placeOf(e.place)}의 ${josa.i(e.activity)} 무너져`, '다시 지으려면 나무와 품이 든다.', null, cause(e));
  const back = of('returned'); if (back.length) add(91, '바깥땅', `${names(back.map((e) => e.actor))}, 청사포로 돌아와`, `${placeOf(String(back[0]!.data!.region))}에서 살다 왔다. 떠난 까닭은 이렇다. "${back[0]!.reason}"`, null, seqs(back));

  // ── 자연 ──
  for (const e of of('extinct')) {
    const last = events.find((x) => x.seq === e.cause);
    add(95, '자연', `${josa.i(e.data?.name ? String(e.data.name) : nameOf(e.actor))} 청사포에서 사라졌다`, `${e.reason.replace(/죽음$/, '죽었다').replace(/잡힘$/, '잡혔다')}.${last ? ` ${last.data!.days}일을 산 ${last.activity}였다.` : ''}`, e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  }
  for (const e of of('species'))
    add(98, '자연', `새로운 종, ${e.activity}`, `${josa.gwa(String(e.data!.from))} 더는 새끼를 낳지 못할 만큼 달라졌다. ${placeOf(e.place)} 근처에 ${heads(Number(e.data!.n))}가 산다.`, e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  const came = of('arrived');
  if (came.length) add(92, '자연', came.some((e) => e.activity === '돌아옴') ? `${josa.i(nameOf(came[0]!.actor))} 다시 돌아왔다` : `${came.map((e) => nameOf(e.actor)).join(', ')} 청사포에 자리 잡아`,
    came.map((e) => `${nameOf(e.actor)} ${heads(Number(e.data!.n))}`).join(', ') + '가 새로 보인다.', came[0]!.place, seqs(came));
  for (const e of of('variant').slice(0, 1))
    add(68, '자연', `${e.activity}, 처음 태어나`, `부모에게 없던 색이다. ${placeOf(e.place)} 근처에서 태어났다.`, e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  for (const e of of('drought')) add(74, '날씨', '비가 오지 않아 가뭄', '풀과 꽃이 마르기 시작했다.', null, [...(e.cause ? [e.cause] : []), e.seq]);
  for (const e of of('raid').slice(0, 1)) add(52, '일터', `밭에 토끼 ${heads(Number(e.data!.n))}`, `${josa.i(nameOf(e.actor))} 싹을 뜯던 토끼들을 쫓아냈다.`, e.place, [e.seq]);
  const seen = of('sighting');
  if (seen.length) {
    const e = seen.find((x) => x.data!.species === 'fox') ?? seen[0]!;
    add(e.data!.species === 'fox' ? 58 : 27, '자연', `${placeOf(e.place)}에 ${e.activity}`, `${josa.i(nameOf(e.actor))} ${clock(e.at)}에 ${heads(Number(e.data!.n))}를 보았다.`, e.place, [e.seq]);
  }
  if (survey && stats.eco) {
    const now = stats.eco, past = previous?.eco, moves = past ? (['butterfly', 'rabbit', 'fox'] as const).filter((k) => past[k]! + now[k]! > 0 && now[k] !== past[k]).map((k) => ({ k, d: now[k]! - past[k]!, r: Math.abs(now[k]! - past[k]!) / Math.max(5, past[k]!) })).sort((a, b) => b.r - a.r) : [];
    const m = moves[0], total = `꽃 ${now.flower}포기, 나비 ${now.butterfly}마리, 토끼 ${now.rabbit}마리, 여우 ${now.fox}마리.`;
    add(m && m.r > 0.15 ? 46 : 26, '관측', m ? `${nameOf(m.k)} ${Math.abs(m.d)}마리 ${m.d > 0 ? '늘어' : '줄어'}` : '정오에 센 숲과 들의 식구', total, null, [survey.seq]);
  }

  // ── 살림 ──
  for (const e of of('price').slice(-1)) {
    const up = Number(e.data!.percent) > 0;
    add(85, '경제', `채소값 ${Math.abs(Number(e.data!.percent))}% ${up ? '올라' : '내려'}`, `한 묶음에 ${josa.eun(won(Number(e.data!.price)))} ${won(Number(e.data!.before))}이던 값에서 ${up ? '올랐다' : '내렸다'}. ${e.reason.replace(/서$/, '서다')}.`, e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  }
  for (const e of of('damage').slice(-1))
    add(66, '일터', `토끼가 뜯은 작물 하루 ${e.data!.n}묶음`, `${e.reason.replace(/옴$/, '왔다').replace(/뜯음$/, '뜯었다')}.`, e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  for (const e of of('shut'))
    add(99, '사회', `${josa.i(placeOf(e.place))} 문을 닫았다`, `${josa.eun(isPerson(e.actor) ? nameOf(e.actor) : '맡은 이')} 일터를 잃었다. ${placeOf(e.place)} 자리는 빈 채로 남는다.`, e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  for (const e of of('left'))
    add(97, '사회', `${nameOf(e.actor)}, 청사포를 떠나`, `${/함께 떠나려고$/.test(e.reason) ? `${e.reason.replace(/떠나려고$/, '기차를 탔다')}.` : `${josa.i(nameOf(e.actor))} 기차를 타고 마을을 떠났다.`} 마을 사람은 이제 ${count(meta.population)}이다.`, e.place, [...(e.cause ? [e.cause] : []), e.seq, ...seqs(of('farewell').filter((x) => x.other === e.actor))]);
  for (const e of of('aid').slice(0, 1))
    add(77, '생활', `${nameOf(e.actor)}, 어려운 ${nameOf(e.other!)}에게 ${won(Number(e.data!.given))}`, '집세를 내지 못한 이웃에게 보태 주었다.', e.place, [e.seq]);
  for (const e of of('invest').slice(0, 1))
    add(75, '가게', `${nameOf(e.actor)}, 자기 돈 ${josa.ro(won(Number(e.data!.put)))} ${placeOf(e.place)} 살려`, '금고가 비어 급여도 대기 어렵던 가게다.', e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  for (const e of of('menu').slice(0, 1))
    add(54, '가게', `${placeOf(e.place)}, 값을 ${josa.ro(won(Number(e.data!.price)))}`, `전에는 ${won(Number(e.data!.before))}이었다.${e.data!.thought ? '' : ` ${e.reason}다.`}`, e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  for (const e of of('hours'))
    add(82, '일터', `${placeOf(e.place)}, ${nameOf(e.actor)}의 근무 ${e.activity === '근무 줄어듦' ? '줄여' : '늘려'}`, e.data!.thought ? `하루 근무가 ${e.activity === '근무 줄어듦' ? '짧아졌다' : '길어졌다'}. ${josa.i(nameOf(e.actor))} 스스로 정했다.` : `${e.reason.replace(/서$/, '서다')}.`, e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  for (const e of of('hired').slice(0, 1))
    add(62, '인물', `${nameOf(e.actor)}, ${e.activity}`, e.data?.thought ? '우체국 게시판에서 찾은 일이다.' : `${e.reason.replace(/구함$/, '구했다').replace(/돌아와서$/, '돌아와서다')}.`, e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  for (const e of of('vote'))
    add(88, '사회', `주민 투표, ${e.activity} 짓기로`.replace('지원금 짓기로', '지원금 나누기로').replace('심기 짓기로', '심기로').replace('열기 짓기로', '열기로').replace('다시 짓기 짓기로', '다시 짓기로'), `${e.reason.replace('고름', '골랐다')}.${quote(e)} ${josa.i(won(Number(e.data!.cost)))} 모이면 시작한다.`, e.place || null, [...(e.cause ? [e.cause] : []), e.seq, ...seqs(of('ballot'))]);
  for (const e of of('built'))
    add(96, '사회', String(e.data!.project).startsWith('reopen-') ? `${placeOf(e.place)}, 다시 문 열어` : projectOf(String(e.data!.project)).again ? `${e.activity} 마쳐` : `${josa.i(e.activity)} 다 지어져`, `${nameOf(e.actor)}가 ${e.data!.hours}시간을 일했다. ${e.reason}.`.replace(/(.)가 (\d)/, (_, a: string, n: string) => `${josa.i(a)} ${n}`), e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  for (const e of of('ruined')) add(79, '사회', `폭풍에 ${josa.i(e.activity)} 무너져`, '토끼가 다시 밭에 드나들 수 있게 되었다.', e.place, [...(e.cause ? [e.cause] : []), e.seq]);
  const shared = of('share');
  if (shared.length) add(84, '경제', `살림 지원금, 한 사람에 ${won(Number(shared[0]!.data!.pay))}`, `${josa.i(count(shared.length))} 똑같이 받았다.`, null, seqs(shared));
  const picked = of('harvest'), reaped = sum(picked, 'n');
  if (reaped) add(24, '일터', `채소 ${reaped}묶음 거둬`, `${names(picked.map((e) => e.actor))}. 밭에서 거둔 채소는 장터와 가게로 간다.`, picked[0]!.place, seqs(picked));

  const skipped = of('skipped');
  if (skipped.length) {
    const sail = skipped.find((e) => e.activity === '조업');
    const who = unique(skipped.map((e) => e.actor)), reason = skipped[0]!.reason;
    add(sail ? 75 : 45, '일터', sail ? `${sail.reason.split(' ')[0]}에 배 뜨지 못해` : `${reason} 일을 쉰 사람 ${count(who.length)}`,
      `${names(who)}. ${sail ? `${josa.eun(nameOf(sail.actor))} 선착장에 나가지 않았다.` : '바깥일이 멈췄다.'}`, skipped[0]!.place,
      unique([...skipped.map((e) => e.cause), ...seqs(skipped)].filter((x): x is number => x !== null)));
  }

  const changes = events.filter((e) => e.type === 'weather' && !e.data?.observed);
  const sky = [...changes, ...observed].sort((a, b) => a.at - b.at || a.seq - b.seq);
  if (sky.length) {
    const temps = sky.map((e) => Number(e.data!.temp)), low = Math.min(...temps), high = Math.max(...temps);
    const kinds = unique(sky.map((e) => weatherName[e.data!.kind as WeatherKind]));
    const rough = sky.some((e) => e.data!.kind === 'storm' || e.data!.kind === 'snow');
    const story = changes.map((e) => `${clock(e.at)} ${e.activity}.`).join(' ');
    const diff = before?.temp != null && stats.temp !== null ? stats.temp - before.temp : null;
    const versus = diff === null ? '' : diff === 0 ? ' 낮 기온은 전날과 같았다.' : ` 낮 기온은 전날보다 ${Math.abs(diff)}도 ${diff > 0 ? '높았다' : '낮았다'}.`;
    add(rough ? 72 : 30, '날씨', low === high ? `${kinds.join(', ')}, ${high}도` : `${kinds.join(', ')}, ${low}도에서 ${high}도`,
      (story || '하루 내내 큰 변화가 없었다.') + versus, null, seqs(sky));
  }

  if (met.length) {
    const e = [...met].sort((a, b) => Number(b.data!.bond) - Number(a.data!.bond))[0]!;
    add(50, '생활', `${josa.gwa(nameOf(e.actor))} ${nameOf(e.other!)}, ${placeOf(e.place)}에서 만나`,
      `${clock(e.at)}, 약속대로 만났다.${met.length > 1 ? ` 어제 지켜진 약속은 모두 ${met.length}건이다.` : ''}`, e.place, [e.cause!, ...seqs([e, ...met.filter((x) => x !== e)])]);
  }
  const firsts = of('talk').filter((e) => e.data?.first);
  if (firsts.length) {
    const lead = firsts[0]!;
    add(firsts.length > 5 ? 55 : 48, '생활', `${josa.gwa(nameOf(lead.actor))} ${nameOf(lead.other!)}, 처음 말을 나눠`,
      `${placeOf(lead.place)}에서 마주쳤다.${firsts.length > 1 ? ` 어제 처음 말을 나눈 이웃은 모두 ${firsts.length}쌍이다.` : ''}`, lead.place, seqs(firsts));
  }
  if (rents.length) {
    const late = rents.filter((e) => Number(e.data!.short) > 0);
    add(late.length ? 60 : 25, '경제', late.length ? `집세 다 내지 못한 집 ${late.length}곳` : '집세 내는 날, 모두 제때 치러',
      late.length ? `${names(late.map((e) => e.actor))}. 돈이 모자라 일부만 냈다.` : `마을 사람들이 낸 돈은 모두 ${won(sum(rents, 'cost'))}이다.`, null, seqs(late.length ? late : rents));
  }
  if (paid.length)
    add(28, '경제', `마을이 번 돈 ${won(stats.earned)}`, `${count(unique(paid.map((e) => e.actor)).length)}이 일했다.${compared(stats.earned * UNIT, before ? before.earned * UNIT : undefined, '원')}`, null, seqs(paid));
  const cafe = guests('cafe'), bakery = guests('bakery');
  if (cafe.length + bakery.length) {
    const [place, list, prev] = cafe.length >= bakery.length ? ['cafe', cafe, before?.cafe] as const : ['bakery', bakery, before?.bakery] as const;
    add(35, '가게', `${placeOf(place)} 손님 ${count(list.length)}`, `${placeOf(place)}에서 쓴 돈은 ${won(sum(list, 'cost'))}이다.${compared(list.length, prev, '명')}`, place, seqs(list));
  }

  const shots = of('picture'), shot = shots.filter((e) => e.activity.endsWith('사진')).at(-1) ?? shots.at(-1);
  found.sort((a, b) => b.weight - a.weight || a.events[0]! - b.events[0]!);
  return {
    day, at: publishAt(day), issue: meta.issue, population: meta.population, stats,
    articles: found.slice(0, 7).map(({ weight: _, ...a }) => a),
    ...(shot ? { photo: { seq: shot.seq, at: shot.at, actor: shot.actor, place: shot.place, data: shot.data } } : {}),
  };
}

export const dayRange = (day: number): [number, number] => [dayBegins(day), dayBegins(day) + DAY];
