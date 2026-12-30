// LLM에게 건네는 말과, 돌아온 답이 쓸 만한지 확인하는 규칙
import { ageNow, clock, folkOf, jobOf, kinNow, nameOf, placeOf, shutPlaces, tieOf } from '../describe.ts';
import * as josa from '../sim/josa.ts';
import { byId } from '../sim/residents.ts';
import type { Mood } from '../sim/inputs.ts';
import { random } from '../sim/rng.ts';
import type { Question } from '../sim/types.ts';
import { AIMS, type AimKind, type Pact, type Plan } from '../sim/will.ts';
import { DAYS, terms, WAYS, type Custom, type Effect, type Motion, type Way } from '../sim/laws.ts';
import type { Memory } from './memory.ts';
import { personas } from './personas.ts';
import { fromWon, moneyIn } from '../sim/won.ts';
import { dishOf } from '../menu.ts';

export type Task<T> = { system: string; user: string; schema: object; limit: number; read: (raw: unknown) => T | string };

const world = (): string => `청사포는 부산 해운대의 작은 포구 마을이다. ${['카페', '빵집', '도서관', '음반점', '우체국', '공방', '등대', '수협'].filter((x) => !shutPlaces().includes(x)).join(', ')}이 있다.${shutPlaces().map((x) => ` ${josa.i(x)} 문을 닫았다.`).join('')}`;
const RULES = '모든 글은 자연스러운 한국어로만 쓴다. 한자, 일본어, 영어를 섞지 않는다. 주어진 사실에 없는 사건, 사람, 약속, 숫자를 지어내지 않는다. 답은 줄바꿈과 들여쓰기 없는 JSON 하나로만 한다.';

const NOBODY = { nature: '조용하고 수수하다.', voice: '담담하게 말한다' };
/** 이름, 나이, 하는 일, 가족, 성격과 말투. 어린아이는 나이에 맞게 말한다 */
const who = (id: string): string => {
  const p = folkOf(id) ?? personas[id] ?? NOBODY, age = ageNow(id), kin = kinNow(id);
  const voice = age === undefined || age >= 13 ? p.voice : age < 7 ? '어린아이답게 쉬운 낱말로 짧게 말한다' : '초등학생답게 쉬운 말을 쓴다';
  return `${nameOf(id)}(${[age === undefined ? '' : `${age}살`, jobOf(id)].filter(Boolean).join(', ')}). ${p.nature} 말투: ${voice}.${kin ? ` 가족: ${kin}.` : ''}`;
};
const ago = (t: number, at: number): string => { const d = Math.floor((t + 32400) / 86400) - Math.floor((at + 32400) / 86400); return d === 0 ? '오늘' : d === 1 ? '어제' : `${d}일 전`; };
const recalled = (t: number, ms: Memory[]): string => (ms.length ? ms.map((m) => `- ${ago(t, m.at)}: ${m.text}`).join('\n') : '- 특별히 떠오르는 일이 없다');

/** 다른 문자가 섞이거나 너무 긴 글은 쓰지 않는다 */
export function badText(s: unknown, min: number, max: number): string | null {
  if (typeof s !== 'string') return '글이 아님';
  const text = s.trim();
  if (text.length < min || text.length > max) return `길이 ${text.length}`;
  const odd = text.match(/[^\p{Script=Hangul}\d\s.,!?…~'"“”‘’()\-:%·]/u);
  if (odd) return `섞인 문자 ${odd[0]}`;
  return /[가-힣]/.test(text) ? null : '한글 없음';
}
/** 존댓말과 반말이 뒤섞이지 않았는지. 짧은 대꾸가 있으니 한 줄은 봐준다. */
export function mixedSpeech(lines: string[], polite: boolean): boolean {
  const respectful = lines.map((l) => /(요|죠|니다|니까|세요)[\s.,!?…~'"”’]*$/.test(l));
  return respectful.filter((r) => r !== polite).length > 1;
}
const text = (max: number) => ({ type: 'string', maxLength: max });
const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const clean = (s: string): string => s.trim().replace(/\s+/g, ' ').replace(/^["“']|["”']$/g, '');

// ── 선택 ──
export function choiceTask(q: Question, t: number, memories: Memory[]): Task<{ option: string; reason: string }> {
  const r = folkOf(q.who) ?? byId[q.who]!;
  return {
    system: `${world()}\n너는 이 마을 주민 ${who(q.who)}\n${q.data?.shop ? '너는 이 가게를 오래 지키고 싶다. 장부의 숫자를 꼼꼼히 견주어 보고, 그다음에 성격대로 정한다.' : '성격과 기억에 어울리는 쪽을 고른다.'} ${RULES}`,
    user: `지금은 ${clock(t)}이다.\n${q.facts.join('\n')}\n책임감은 5점 만점에 ${r.duty}점이다.\n\n떠오르는 기억:\n${recalled(t, memories)}\n\n고를 수 있는 것:\n${q.options.map((o) => `- ${o.id}: ${o.label}`).join('\n')}\n\n${q.data?.shop ? `reason에는 장부에서 무엇이 달라진 것을 보고 어떻게 하기로 했는지를 ${josa.i(nameOf(q.who))} 속으로 하는 생각처럼 한 문장, 50자 안팎으로 쓴다. 그다음 reason에 쓴 그대로 option을 고른다.` : `reason에는 고른 이유를 ${josa.i(nameOf(q.who))} 속으로 하는 생각처럼 한 문장, 40자 안팎으로 쓴다. 그다음 option을 고른다.`}`,
    schema: object({ reason: text(90), option: { type: 'string', enum: q.options.map((o) => o.id) } }),
    limit: 220,
    read(raw) {
      const a = raw as { option?: string; reason?: string };
      if (!q.options.some((o) => o.id === a?.option)) return '없는 선택지';
      return badText(a.reason, 5, 90) ?? { option: a.option!, reason: clean(a.reason!).replace(/\.$/, '') };
    },
  };
}

// ── 대화 ──
export type Scene = {
  t: number; a: string; b: string; place: string; activityA: string; activityB: string; weather: string;
  bond: number; first: boolean; met: string | null; promise: string | null; rift: string | null; grudge: string | null;
  /** 이번에 꺼낼 화제와 말문을 여는 방식 */
  topic: string; opening: string;
  /** 입에 오른 사람 가운데 지금 마을에 없는 사람의 사정 */
  absent: string[];
  /** 저마다 마음에 둔 목표와 형편 */
  heartA: string[]; heartB: string[];
  memoriesA: Memory[]; memoriesB: Memory[];
};
export type Talk = { lines: { who: string; text: string }[]; mood: Mood; notes: Record<string, string> };

const MOODS: Record<string, Mood> = { 가까워짐: 'warm', 평범함: 'plain', 서먹함: 'cold', 다툼: 'quarrel', 화해: 'makeup' };

const mindOf = (xs: string[]): string => (xs.length ? `${xs.map((x) => `- ${x}`).join('\n')}\n` : '');

export function talkTask(s: Scene): Task<Talk> {
  const A = nameOf(s.a), B = nameOf(s.b), polite = s.bond < 40;
  const ofB = `${josa.i(A)} 본 ${B}`, ofA = `${josa.i(B)} 본 ${A}`;
  // 다툼은 이유가 있을 때만, 화해는 다툰 뒤에만 고를 수 있다
  const moods = ['평범함', '가까워짐', '서먹함', ...(s.rift ? ['화해'] : s.grudge ? ['다툼'] : [])];
  const facts = [
    `${clock(s.t)}, ${placeOf(s.place)}.${/비|눈|폭풍/.test(s.weather) ? ` 밖에는 ${josa.i(s.weather)} 온다.` : ''}`,
    `화제: ${s.topic}`,
    dishOf(s.place, s.t) && `오늘 ${placeOf(s.place)} 메뉴는 ${dishOf(s.place, s.t)}이다.`,
    s.met ? `두 사람은 약속대로 만났다. ${s.met}.` : `${josa.eun(A)} ${s.activityA}, ${josa.eun(B)} ${s.activityB} 중에 마주쳤다.`,
    s.first ? '두 사람은 오늘 처음 말을 나눈다.' : `친한 정도는 100 가운데 ${Math.round(s.bond)}이다.`,
    tieOf(s.a, s.b) && `${tieOf(s.a, s.b)}.`,
    s.promise && `이 대화 끝에 약속을 잡는다: ${s.promise}.`,
    ...s.absent,
    s.grudge && !s.rift && `서운할 만한 일: ${s.grudge}. 이 일을 꺼낼지 덮어 둘지는 두 사람의 성격에 달렸다.`,
    s.rift && `두 사람은 다툰 뒤 아직 화해하지 않았다: ${s.rift}`,
  ].filter(Boolean).join('\n');
  return {
    system: `${world()}\n마을 사람 둘이 나누는 짧은 대화를 쓴다. ${RULES}`,
    user: `${who(s.a)}\n${josa.i(A)} 떠올리는 일:\n${recalled(s.t, s.memoriesA)}\n${mindOf(s.heartA)}\n${who(s.b)}\n${josa.i(B)} 떠올리는 일:\n${recalled(s.t, s.memoriesB)}\n${mindOf(s.heartB)}\n상황:\n${facts}\n\n` +
      `두 사람이 번갈아 말하는 4~6줄 대화를 쓴다. 한 줄은 45자 이내다. 둘 다 끝까지 ${polite ? '해요체 존댓말(~해요, ~네요)' : '친한 사이의 반말(~해, ~야, ~네)'}만 쓴다. ` +
      `각자의 말투와 관심사가 드러나게 하고, 인사말과 날씨 이야기는 빼고 곧바로 화제로 들어간다. 첫마디는 ${s.opening}. "요즘"이나 "요즘 마을에"로 말문을 열지 않는다. 느낌이나 사고방식을 늘어놓지 말고, 요즘 실제로 하는 일과 물건, 사람, 곤란한 점을 구체적으로 말한다. 서로 칭찬만 주고받지 말고, "사람마다 다르다" 같은 말로 얼버무리지 않는다.${s.promise ? '' : ' 부탁하거나, 만날 날을 잡거나, 돈을 빌리거나, 거절할 수 있다. 숨기고 싶은 것은 둘러대거나 거짓말을 해도 된다. 그럴 까닭이 없으면 그냥 이야기만 한다.'} 생각이 다르면 다르다고 말해도 되지만, 까닭 없이 쏘아붙이지는 않는다.\n` +
      `mood는 이 대화로 두 사람의 사이가 어떻게 달라졌는지다. 소식이나 할 일을 주고받거나 생각이 조금 달랐을 뿐이면 평범함, 고민을 털어놓거나 함께 웃거나 도움을 주고받아 마음이 통했으면 가까워짐, 한쪽이 정말로 마음이 상한 채 끝났으면 서먹함${s.rift ? ', 마음을 풀었으면 화해' : s.grudge ? ', 서운함이 터져 언성을 높였으면 다툼' : ''}. "${ofB}"에는 이 대화에서 드러난 ${B}의 모습을, "${ofA}"에는 ${A}의 모습을 적는다. 각각 25자 안팎의 한 문장이고, "알게 되었다" 같은 말은 붙이지 않는다. 끝으로 hurt에는 서먹함을 골랐을 때 상대의 마음을 상하게 한 말의 번호(첫 줄이 1)를 적고, 그런 말이 없었으면 0을 적는다.`,
    schema: object({
      lines: { type: 'array', minItems: 4, maxItems: 6, items: object({ who: { type: 'string', enum: [A, B] }, text: text(80) }) },
      mood: { type: 'string', enum: moods }, [ofB]: text(80), [ofA]: text(80), hurt: { type: 'integer', minimum: 0, maximum: 6 },
    }),
    limit: 800,
    read(raw) {
      const d = raw as { lines?: { who: string; text: string }[]; mood?: string } & Record<string, unknown>;
      if (!Array.isArray(d?.lines) || d.lines.length < 3 || d.lines.length > 8) return '줄 수가 맞지 않음';
      for (const l of d.lines) {
        if (l.who !== A && l.who !== B) return '모르는 사람';
        const bad = badText(l.text, 1, 90); if (bad) return bad;
      }
      if (new Set(d.lines.map((l) => l.who)).size < 2) return '혼잣말';
      if (new Set(d.lines.map((l) => l.text)).size < d.lines.length) return '같은 말 반복';
      if (mixedSpeech(d.lines.map((l) => l.text), polite)) return '말높이가 섞임';
      if (!moods.includes(d.mood!)) return '모르는 분위기';
      const bad = badText(d[ofB], 4, 90) ?? badText(d[ofA], 4, 90); if (bad) return `기억: ${bad}`;
      return {
        lines: d.lines.map((l) => ({ who: l.who === A ? s.a : s.b, text: clean(l.text) })), mood: d.mood === '서먹함' && d.hurt === 0 ? 'plain' : MOODS[d.mood!]!, // 마음 상한 말이 없으면 서먹할 까닭도 없다
        notes: { [s.a]: clean(d[ofB] as string), [s.b]: clean(d[ofA] as string) },
      };
    },
  };
}

// ── 말이 만든 일 ──
/** 나눈 대화에서 실제로 정해진 일이 있는지 읽어 낸다. 근거는 언제나 두 사람이 한 말 한 줄이다 */
export type Heard = { t: number; a: string; b: string; lines: { who: string; text: string }[]; spots: { id: string; name: string }[];
  /** 이 자리에 없는데 입에 오른 사람 */
  others: string[]; goals: Record<string, string>; topic: { text: string; about: string | null; origin: number | null; rumor: number | null } };
const DEEDS = { 없음: 'none', 만날약속: 'meet', 돈빌려주기: 'lend', 목표돕기: 'team', 남의이야기: 'tell' } as const;
export function pactTask(h: Heard): Task<{ pact: Pact | null }> {
  const n = h.lines.length, A = nameOf(h.a), B = nameOf(h.b), id = (name: unknown) => (name === A ? h.a : name === B ? h.b : null), sums = [...new Set(h.lines.flatMap((l) => moneyIn(l.text)))], money = sums.length > 0;
  const kinds = (Object.keys(DEEDS) as (keyof typeof DEEDS)[]).filter((k) => (k !== '돈빌려주기' || money) && (k !== '목표돕기' || Object.keys(h.goals).length) && (k !== '남의이야기' || h.others.length));
  const people = h.others.map(nameOf), places = h.spots.map((s) => s.name);
  return {
    system: `두 사람의 대화를 읽고, 이 대화로 정말 정해진 일이 하나라도 있는지 가려낸다. 어림짐작하지 않는다. ${RULES}`,
    user: `대화:\n${h.lines.map((l, i) => `${i + 1}. ${nameOf(l.who)}: ${l.text}`).join('\n')}\n\n알려진 사실: ${h.topic.text}\n${Object.entries(h.goals).map(([who, g]) => `${nameOf(who)}의 목표: ${g}\n`).join('')}\n` +
      `deed를 고른다.\n- 없음: 아래 어느 것도 아니다. 언젠가 하자는 말, 권하기만 한 말, 거절당한 부탁은 없음이다\n- 만날약속: 둘이 따로 다시 만나기로 했고 상대도 좋다고 했다${money ? '\n- 돈빌려주기: 한 사람이 다른 사람에게 돈을 빌려주기로 했다' : ''}${kinds.includes('목표돕기') ? '\n- 목표돕기: 한 사람이 다른 사람의 목표를 함께 하거나 돕기로 했다' : ''}${kinds.includes('남의이야기') ? `\n- 남의이야기: 이 자리에 없는 ${people.join(', ')}의 처지나 성격, 한 일을 두고 말했다. 그 사람이 무엇을 보았다거나 어디 있었다는 말뿐이면 없음이다` : ''}\n` +
      'line은 그 일이 드러난 말의 번호다. 돈빌려주기는 빌려주겠다고 한 말, 목표돕기는 돕겠다고 한 말이다. who는 만날약속이면 말을 꺼낸 사람, 돈빌려주기면 빌려주는 사람, 목표돕기면 목표의 주인이다. place와 days(며칠 뒤, 오늘은 0)는 만날약속일 때, amount(원)는 돈빌려주기일 때 쓴다. about, tone(그 사람에게 좋은 말인지 나쁜 말인지), truth(알려진 사실과 견주어 같은지, 부풀렸는지, 지어냈는지)는 남의이야기일 때 쓴다. 쓰지 않는 칸은 아무 값이나 둔다.',
    schema: object({
      deed: { type: 'string', enum: kinds }, line: { type: 'integer', minimum: 1, maximum: n }, who: { type: 'string', enum: [A, B] },
      place: { type: 'string', enum: places }, days: { type: 'integer', minimum: 0, maximum: 7 }, ...(money ? { amount: { type: 'integer', minimum: 0, maximum: 2000000 } } : {}),
      ...(people.length ? { about: { type: 'string', enum: people }, tone: { type: 'string', enum: ['좋은 말', '나쁜 말', '그냥'] }, truth: { type: 'string', enum: ['같음', '부풀림', '지어냄'] } } : {}),
    }),
    limit: 160,
    read(raw) {
      const d = raw as Record<string, unknown>, kind = DEEDS[d?.deed as keyof typeof DEEDS], said = h.lines[Number(d?.line) - 1], who = id(d?.who);
      if (!kind || !kinds.includes(d.deed as keyof typeof DEEDS)) return '모르는 일';
      if (kind === 'none') return { pact: null };
      if (!said || !who) return '근거가 없는 일';
      const say = said.text;
      // 마지막 말이면 상대의 대답이 없다. 혼자 꺼낸 말은 약속이 아니다
      if (kind === 'meet' && !h.lines.slice(Number(d.line)).some((l) => l.who !== said.who)) return { pact: null };
      if (kind === 'meet') { const place = h.spots.find((s) => s.name === d.place), days = Number(d.days); return place && Number.isInteger(days) ? { pact: { kind, place: place.id, days, say } } : '모르는 곳'; }
      if (kind === 'lend') {
        // 금액은 모델의 셈이 아니라 두 사람이 한 말에서 읽는다. 근거로 든 말에 없으면 대화에 하나뿐인 금액을, 여럿이면 모델이 고른 것을 쓴다
        const told = moneyIn(say), won = told.length === 1 ? told[0]! : sums.length === 1 ? sums[0]! : sums.find((x) => x === Number(d.amount)) ?? 0;
        return fromWon(won) >= 500 && said.who === who ? { pact: { kind, from: who, amount: fromWon(won), say } } : { pact: null };
      }
      if (kind === 'team') return h.goals[who] && said.who !== who ? { pact: { kind, who, say } } : { pact: null };
      const about = h.others.find((x) => nameOf(x) === d.about);
      if (!about) return '모르는 사람';
      // 그 사람 이름이 나온 줄을 근거로 삼는다
      const line = say.includes(nameOf(about)) ? said : h.lines.find((l) => l.text.includes(nameOf(about))) ?? said, known = h.topic.about === about;
      return { pact: { kind, by: line.who, about, say: line.text, tone: d.tone === '좋은 말' ? 'good' : d.tone === '나쁜 말' ? 'bad' : 'plain', bent: !known || d.truth === '같음' ? 'same' : d.truth === '부풀림' ? 'more' : 'false', rumor: known ? h.topic.rumor : null, origin: known ? h.topic.origin : null } };
    },
  };
}

// ── 스스로 세우는 목표 ──
const ABOUT: Record<AimKind, string> = { make: '만들기(물건, 글, 노래, 가구, 요리처럼 남는 것)', learn: '배우기(할 줄 알게 되는 것)', near: '가까워지기(한 사람과, goal에 그 사람 이름을 쓴다)', gather: '모임 열기(날을 잡아 사람들을 불러 모으는 것)', get: '갖기(사고 싶은 물건)' };
export type Choices = { spots: { id: string; name: string }[]; people: { id: string; name: string }[]; busy: string[]; /** 해 봤던 목표 */ tried: string[]; /** 남기고 담는 목표가 이미 많은지 */ crowded: boolean; /** 지금 목표와 말만 다른 같은 것인지 */ same: (p: Plan) => boolean; check: (p: Plan) => string | null };
export function aimTask(q: Question, t: number, memories: Memory[], c: Choices): Task<{ option: string; reason: string; plan?: Plan }> {
  const has = q.facts[0]!.startsWith('지금 목표'), kinds = (Object.keys(AIMS) as AimKind[]).filter((k) => k !== 'near' || c.people.length).sort((x, y) => random({}, String(q.id), x) - random({}, String(q.id), y)), decide = has ? ['그대로 간다', '새로 세운다', '그만둔다'] : ['새로 세운다', '아직 없다'];
  const label = (k: AimKind) => AIMS[k], people = c.people.map((p) => p.name);
  return {
    system: `${world()}\n너는 이 마을 주민 ${who(q.who)}\n저녁에 혼자 앉아 앞으로 무엇을 하고 싶은지 스스로 정한다. ${RULES}`,
    user: `지금은 ${clock(t)}이다.\n${q.facts.join('\n')}\n\n떠오르는 기억:\n${recalled(t, memories)}\n\n` +
      `${has ? '지금 목표를 계속할지, 다른 것이 더 하고 싶어졌는지, 그만둘지 정한다. 말만 조금 바꾼 같은 일이라면 그대로 간다. ' : '하고 싶은 것이 있으면 목표를 세운다. '}남이 시킨 일이나 날마다 하는 일이 아니라, 너의 성격과 기억에서 나온 너만의 것이어야 한다. 이룰 수 있을지는 걱정하지 않아도 된다.${c.busy.length ? ` 마을 사람들이 이미 하고 있는 ${c.busy.slice(0, 5).map((x) => `"${x}"`).join(', ')}과는 다른 것으로 한다.` : ''}${c.tried.length ? ` 이미 해 본 ${c.tried.map((x) => `"${x}"`).join(', ')}도 다시 하지 않는다.` : ''}${c.crowded ? ' 무엇을 기록하거나 담거나 남기는 목표는 마을에 이미 많으니 고르지 않는다. 몸으로 만들거나 고치는 일, 먹을 것이나 밭에 보탬이 되는 일, 누구를 돕는 일, 겨루거나 노는 일, 갖고 싶은 물건도 떠올려 본다.' : ''}\n` +
      'ideas에는 하고 싶은 일 세 가지를 짧게 떠올린다. 셋은 서로 아주 달라야 하고, 하나는 사람과 얽힌 일이어야 한다. 이루고 나면 남에게 보여 주거나 말해 줄 수 있을 만큼 또렷해야 한다. 산책이나 쉬기, 기분 정리 같은 것은 목표가 아니다. reason은 셋 가운데 무엇을 왜 골랐는지 속으로 하는 생각 한 문장, 40자 안팎이다. goal은 고른 것을 "~하기"로 끝나는 20자 안팎의 글로 적는다. kind는 ' + kinds.map((k) => ABOUT[k]).join(', ') + ' 가운데 하나다. ' +
      'act는 목표를 위해 하루에 할 일을 "~하기"로 12자 안팎으로 적는다. place는 그 일을 할 곳, times는 며칠이나 해야 이룰지(3~30)다. need는 처음에 사야 하는 물건이고, 없으면 빈 글로 둔다. cost는 그 값(원)이고, 물건이 없으면 0이다. person은 가까워지고 싶은 사람이다. 목표를 새로 세우지 않을 때는 나머지 칸을 아무렇게나 둔다.',
    schema: object({
      ideas: { type: 'array', minItems: 3, maxItems: 3, items: text(40) }, reason: text(90), decide: { type: 'string', enum: decide }, goal: text(50), kind: { type: 'string', enum: kinds.map(label) }, act: text(34), place: { type: 'string', enum: ['집', ...c.spots.map((s) => s.name)] },
      times: { type: 'integer', minimum: 3, maximum: 30 }, need: text(24), cost: { type: 'integer', minimum: 0, maximum: 5000000 }, ...(people.length ? { person: { type: 'string', enum: people } } : {}),
    }),
    limit: 420,
    read(raw) {
      const d = raw as Record<string, string> & { times: number; cost: number };
      if (!decide.includes(d?.decide ?? '')) return '모르는 결정';
      const bad = badText(d.reason, 5, 100); if (bad) return bad;
      const reason = clean(d.reason!).replace(/\.$/, '');
      if (d.decide === '그대로 간다' || d.decide === '아직 없다') return { option: 'keep', reason };
      if (d.decide === '그만둔다') return { option: 'drop', reason };
      const kind = kinds.find((k) => label(k) === d.kind); if (!kind) return '모르는 목표';
      const wrong = badText(d.goal, 3, 50) ?? badText(d.act, 2, 30); if (wrong) return `목표: ${wrong}`;
      const need = badText(d.need, 1, 24) || /^(없음|없다|필요 없음)$/.test(d.need!.trim()) ? '' : clean(d.need!).replace(/\.$/, ''), end = (s: string) => clean(s).replace(/\.$/, '');
      const plan: Plan = { kind, text: end(d.goal!), why: reason, act: end(d.act!), place: d.place === '집' ? 'home' : c.spots.find((s) => s.name === d.place)?.id ?? '', times: Math.round(Number(d.times)), need: need || (kind === 'get' ? end(d.goal!).slice(0, 24) : ''), cost: kind === 'near' || (!need && kind !== 'get') ? 0 : Math.round(fromWon(d.cost) / 100) * 100, with: kind === 'near' ? c.people.find((p) => p.name === d.person)?.id ?? null : null };
      if (!plan.cost) plan.need = '';
      if (kind === 'near' && !plan.text.includes(String(d.person))) return '누구인지 어긋남';
      if (has && c.same(plan)) return { option: 'keep', reason }; // 말만 바꿨을 뿐 하던 일이다
      return c.check(plan) ?? { option: 'new', reason, plan };
    },
  };
}

// ── 마을 규칙 ──
const LAWS: Record<string, [Effect['kind'], string]> = {
  세금: ['tax', '번 돈이나 가진 돈의 얼마를 마을 금고로 걷기'], 모두내기: ['levy', '어른마다 매주 똑같은 돈을 내기'], 나눠주기: ['dole', '마을 금고에서 어떤 사람들에게 매주 돈 주기'], 모임날: ['feast', '정한 날마다 온 마을이 모이기'],
  금지: ['ban', '어떤 곳에 정한 시간 동안 가지 않기'], 쉬는날: ['rest', '한 요일에 모두 일을 쉬기'], 울력: ['labor', '매주 하루 저녁 모두 밭에 나가 농사일을 함께 하기'], 값제한: ['cap', '가게 값을 얼마보다 비싸지 않게 하기'], 세우기: ['thing', '마을 돈으로 조형물이나 벤치 같은 것을 세우기'], 약속: ['word', '벌 없이 서로 지키기로 하는 말'],
};
/** 첫 물음: 안건을 낼지, 무엇을 낼지 */
export type Draft = { decide: 'none' | 'new' | 'repeal'; title: string; why: string; kind: Effect['kind']; repeal: number | null };
export function motionTask(q: Question, t: number, memories: Memory[], laws: { id: number; title: string }[], closed: Effect['kind'][] = []): Task<Draft> {
  const kinds = Object.keys(LAWS).filter((k) => !closed.includes(LAWS[k]![0])).sort((x, y) => random({}, String(q.id), x) - random({}, String(q.id), y)), decide = ['새 안건을 낸다', ...(laws.length ? ['있는 규칙을 없애자고 한다'] : []), '이번에는 내지 않는다'];
  return {
    system: `${world()}\n너는 이 마을 주민 ${who(q.who)}\n내일 마을 회의가 열린다. 누구나 마을 규칙을 새로 내거나 없애자고 할 수 있고, 모두의 투표로 정한다. ${RULES}`,
    user: `${q.facts.join('\n')}\n\n떠오르는 기억:\n${recalled(t, memories)}\n\n` +
      `trouble에는 너의 하는 일, 집, 지갑, 이웃, 좋아하는 곳에서 요즘 실제로 거슬리거나 탐나거나 걱정되는 것 하나를 콕 집어 적는다. 지금 마을이 겪는 어려움이 너에게도 닿는다면 그것이 먼저다. 마을 분위기나 활력 같은 두루뭉술한 말은 쓰지 않는다. 그것을 풀 규칙이 떠오르면 안건을 낸다. 모두에게 좋을 필요는 없고, 나에게만 이롭거나 남이 싫어할 안건도 괜찮다. 떠오르지 않으면 내지 않는다.\n` +
      `why는 왜 이 안건인지 속마음 한 문장, 40자 안팎이다. title은 안건의 이름으로, 무엇을 어떻게 하자는 것인지 드러나게 20자 안팎으로 쓴다. "방안", "증진", "활력" 같은 말은 쓰지 않는다. kind는 그 안건이 하는 일이다. ${kinds.map((k) => `${k}(${LAWS[k]![1]})`).join(', ')} 가운데 하나이고, title과 꼭 맞아야 한다. ${closed.includes('word') ? '' : '돈이나 시간이나 장소로 정할 수 없는 것은 약속이다.'}${laws.length ? ' old는 없애고 싶은 규칙이다.' : ''}`,
    schema: object({ trouble: text(60), why: text(90), decide: { type: 'string', enum: decide }, title: text(40), kind: { type: 'string', enum: kinds }, ...(laws.length ? { old: { type: 'string', enum: laws.map((l) => l.title) } } : {}) }),
    limit: 300,
    read(raw) {
      const d = raw as Record<string, string>, at = decide.indexOf(d?.decide ?? ''); if (at < 0) return '모르는 결정';
      const bad = badText(d.why, 5, 100); if (bad) return bad;
      const why = clean(d.why!).replace(/\.$/, ''), base = { why, title: '', kind: 'word' as const, repeal: null };
      if (d.decide === decide.at(-1)) return { ...base, decide: 'none' };
      if (d.decide === '있는 규칙을 없애자고 한다') { const l = laws.find((x) => x.title === d.old); return l ? { ...base, decide: 'repeal', title: l.title, repeal: l.id } : '없는 규칙'; }
      const kind = LAWS[d.kind!]?.[0]; if (!kind) return '모르는 규칙';
      if (VAGUE.test(d.title ?? '')) return '두루뭉술한 안건';
      // 있는 규칙을 없애자는 말을 새 안건으로 냈으면 그 규칙을 없애자는 안건이다
      const bare = (s: string) => s.replace(/[^가-힣]|규칙/g, ''), end = /(없애|폐지|그만|취소|철회)[가-힣]*$/, name = bare(d.title ?? '');
      if (end.test(name)) { const l = laws.find((x) => name.replace(end, '').startsWith(bare(x.title))); if (l) return { ...base, decide: 'repeal', title: l.title, repeal: l.id }; if (/규칙|폐지|철회/.test(d.title!)) return '없는 규칙'; }
      return badText(d.title, 3, 40) ?? { decide: 'new', why, title: clean(d.title!).replace(/\.$/, ''), kind, repeal: null };
    },
  };
}
const VAGUE = /방안|증진|활성화|활력|필요성|제정|논의/;
/** 두 번째 물음: 고른 안건에 숫자를 채운다 */
export function termsTask(q: Question, d: Draft, places: { id: string; name: string }[], check: (x: Motion) => string | null): Task<Motion> {
  const names = places.map((p) => p.name).sort((x, y) => random({}, `${q.id}${d.title}`, x) - random({}, `${q.id}${d.title}`, y)), int = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum }), pick = (xs: string[]) => ({ type: 'string', enum: xs }), id = (n: unknown) => places.find((p) => p.name === n)?.id ?? '';
  const ON = { '번 돈': 'wage', '많이 가진 사람의 돈': 'rich' } as const, TO = { '형편이 어려운 사람': 'poor', '일흔이 넘은 노인': 'old', '아이 키우는 집': 'kids', '모든 어른': 'all' } as const, EVERY = { 매주: 7, '두 주마다': 14, '네 주마다': 28 } as const, SHOP = { 카페: 'cafe', 빵집: 'bakery' } as const;
  const forms: Record<Effect['kind'], [Record<string, unknown>, string, (x: any) => Effect]> = {
    tax: [{ on: pick(Object.keys(ON)), percent: int(1, 50) }, 'on은 무엇에 매길지, percent는 몇 퍼센트를 걷을지다', (x) => ({ kind: 'tax', on: ON[x.on as keyof typeof ON], percent: x.percent })],
    levy: [{ amount: int(1000, 500000) }, 'amount는 한 사람이 매주 낼 돈(원)이다', (x) => ({ kind: 'levy', amount: fromWon(x.amount) })],
    dole: [{ to: pick(Object.keys(TO)), amount: int(1000, 500000) }, 'to는 누구에게, amount는 한 사람에게 매주 줄 돈(원)이다', (x) => ({ kind: 'dole', to: TO[x.to as keyof typeof TO], amount: fromWon(x.amount) })],
    feast: [{ place: pick(names), every: pick(Object.keys(EVERY)), cost: int(0, 2000000) }, 'place는 모일 곳, every는 얼마나 자주, cost는 한 번에 마을 금고에서 쓸 돈(원)이고 쓰지 않으면 0이다', (x) => ({ kind: 'feast', place: id(x.place), every: EVERY[x.every as keyof typeof EVERY], cost: fromWon(x.cost) })],
    ban: [{ place: pick(names), from: int(0, 23), to: int(0, 24), fine: int(0, 500000) }, 'place는 가면 안 되는 곳, from과 to는 안 되는 시간(0~24시), fine은 어긴 사람이 낼 돈(원)이고 없으면 0이다', (x) => ({ kind: 'ban', place: id(x.place), from: x.from, to: x.to, fine: fromWon(x.fine) })],
    rest: [{ day: pick(DAYS) }, 'day는 모두 쉴 요일이다', (x) => ({ kind: 'rest', day: DAYS.indexOf(x.day) })],
    labor: [{ day: pick(DAYS) }, 'day는 다 같이 밭에 나갈 요일이다', (x) => ({ kind: 'labor', day: DAYS.indexOf(x.day) })],
    cap: [{ shop: pick(Object.keys(SHOP)), price: int(3000, 20000) }, 'shop은 어느 가게, price는 가장 비싸게 받을 수 있는 값(원)이다. 지금 값보다 낮거나 비슷해야 뜻이 있다', (x) => ({ kind: 'cap', shop: SHOP[x.shop as keyof typeof SHOP], price: fromWon(x.price) })],
    thing: [{ place: pick(names), cost: int(50000, 10000000) }, 'place는 세울 곳, cost는 들일 마을 돈(원)이다', (x) => ({ kind: 'thing', place: id(x.place), cost: fromWon(x.cost) })],
    word: [{}, '', () => ({ kind: 'word' })],
  };
  const [form, say, make] = forms[d.kind];
  return {
    system: `${world()}\n너는 이 마을 주민 ${who(q.who)}\n마을 회의에 낼 안건을 마무리한다. ${RULES}`,
    user: `${q.facts.join('\n')}\n\n안건: ${d.title}\n까닭: ${d.why}\n\n이 안건의 내용을 정한다. ${say}.${'place' in form ? ` 고를 수 있는 곳은 ${names.join(', ')}이다. 안건에 어울리는 곳을 고른다.` : ''} 마을 형편에 견주어 네가 옳다고 여기는 만큼으로 한다. fits에는 이 내용이 안건 이름과 정말 같은 일인지 적는다. 이름과 다른 일이면 "다르다"이다.`,
    schema: object({ ...form, fits: pick(['같다', '다르다']) }), limit: 100,
    // 이름과 하는 일이 어긋나면 벌 없는 약속으로 낸다
    read(raw) { const x: Motion = { title: d.title, why: d.why, repeal: null, effect: (raw as Record<string, string>)?.fits === '다르다' ? { kind: 'word' } : make(raw ?? {}) }; return check(x) ?? x; },
  };
}
/** 이름에 이 가운데 하나는 있어야 무엇을 하는 규칙인지 안다 */
const CUES: Partial<Record<Effect['kind'], RegExp>> = { tax: /세금|기금|모으|걷|돈|내기/, levy: /기금|모으|걷|돈|내기|회비/, dole: /지원|주기|나눠|나누|지급|돕|돈/, feast: /모임|모이|모여|잔치|만나/, ban: /가지|자제|비우|비워|금지|막|출입|이용/, rest: /쉬|쉼|휴/, labor: /밭|농사|일손|울력|작물/, cap: /값|가격/ };
/** 세 번째 물음: 정한 내용이 처음 바란 일과 같은지 따로 다시 보고, 내용이 그대로 드러나는 이름을 붙인다. 같은 일이 아니면 벌 없는 약속으로 낸다 */
export function nameTask(x: Motion, check: (x: Motion) => string | null): Task<Motion> {
  return {
    system: `마을 회의의 서기다. 주민이 바란 일과 실제로 적힌 안건 내용을 견주고, 내용에 맞는 이름을 붙인다. ${RULES}`,
    user: `주민이 바란 일: ${x.title}\n까닭: ${x.why}\n적힌 내용: ${terms(x.effect)}\n\ndoes에는 적힌 내용대로 하면 실제로 무슨 일이 벌어지는지 한 문장으로 적는다. same은 주민이 바란 일과 적힌 내용이 이어지는지다. 적힌 내용이 바란 일을 이루는 한 가지 길이면 "이어진다", 바란 일과 상관없거나 거꾸로면 "딴 일이다"이다. name은 적힌 내용만 보고 붙이는 안건 이름이다. 누가 들어도 무엇을 하는지 알 수 있게 20자 안팎의 "~하기" 꼴로 쓰고, 숫자는 쓰지 않는다.`,
    schema: object({ does: text(80), same: { type: 'string', enum: ['이어진다', '딴 일이다'] }, name: text(40) }), limit: 160,
    read(raw) {
      const d = raw as Record<string, string>; if (d?.same === '딴 일이다') { const word: Motion = { ...x, effect: { kind: 'word' } }; return check(word) ?? word; }
      if (x.effect.kind === 'thing') return x; // 무엇을 세우는지는 주민이 지은 이름에만 있다
      const name = clean(String(d?.name ?? '')).replace(/\.$/, ''), bad = badText(name, 3, 40); if (bad) return bad;
      if (VAGUE.test(name) || /\d|없애|폐지/.test(name)) return '내용이 드러나지 않는 이름';
      if (!(CUES[x.effect.kind]?.test(name) ?? true)) return '이름과 내용이 어긋남';
      const named: Motion = { ...x, title: name }; return check(named) ?? named;
    },
  };
}
/** 바깥 정착지 사람이 떠올리는 풍습 */
export function customTask(q: Question, t: number, memories: Memory[], check: (x: Custom) => string | null): Task<{ option: string; reason: string; custom?: Custom }> {
  const ways = (Object.keys(WAYS) as Way[]).sort((x, y) => random({}, String(q.id), x) - random({}, String(q.id), y)), decide = ['풍습을 만든다', '두지 않는다'];
  return {
    system: `${world()}\n너는 청사포를 떠나 새 땅에 사는 ${who(q.who)}\n${RULES}`,
    user: `${q.facts.join('\n')}\n\n떠오르는 기억:\n${recalled(t, memories)}\n\n이곳에서 지낸 날들에서 우러나온, 다른 데에는 없는 이곳만의 풍습 하나를 떠올린다. thing은 그 풍습에 쓰는 물건이나 먹을거리나 장소 하나, when은 언제 하는지다. 이곳의 땅과 형편에서 고르고, 인사나 나눔처럼 어디에나 있는 것은 고르지 않는다. title은 누가 언제 무엇을 하는지가 눈에 보이는 풍습의 이름으로 25자 안팎이고, "의식", "나눔", "시작" 같은 두루뭉술한 말은 쓰지 않는다. why는 어쩌다 생겼는지 한 문장, 40자 안팎이다. way는 그 풍습이 살림에 하는 일로, title과 맞는 것을 고른다.`,
    schema: object({ thing: text(20), when: text(20), title: text(40), why: text(90), decide: { type: 'string', enum: decide }, way: { type: 'string', enum: ways.map((w) => WAYS[w]) } }), limit: 240,
    read(raw) {
      const d = raw as Record<string, string>; if (!decide.includes(d?.decide ?? '')) return '모르는 결정';
      const bad = badText(d.why, 5, 100) ?? badText(d.title, 3, 40); if (bad) return bad;
      if (/의식|나눔|시작|마음가짐/.test(d.title!)) return '두루뭉술한 풍습';
      const reason = clean(d.why!).replace(/\.$/, ''); if (d.decide !== decide[0]) return { option: 'none', reason };
      const way = ways.find((w) => WAYS[w] === d.way); if (!way) return '모르는 풍습';
      const custom = { title: clean(d.title!).replace(/\.$/, ''), why: reason, way }; return check(custom) ?? { option: 'new', reason, custom };
    },
  };
}

// ── 화면 앞의 사람에게 하는 대답 ──
export type Visit = { t: number; who: string; name: string; place: string; activity: string; bond: number; first: boolean; before: { mine: boolean; text: string }[]; said: string; memories: Memory[]; news: string[] };
export function replyTask(v: Visit): Task<{ text: string; mood: Mood; note: string }> {
  const me = nameOf(v.who), polite = v.bond < 40;
  return {
    system: `${world()}\n너는 이 마을 주민 ${who(v.who)}\n마을에 머무는 ${josa.gwa(v.name)} 이야기한다. 언제나 ${me}(으)로서만 말한다. ${RULES}`,
    user: `${clock(v.t)}, ${placeOf(v.place)}. ${josa.eun(me)} ${v.activity} 중이다. ${v.first ? `${josa.gwa(v.name)} 처음 말을 나눈다.` : `${josa.gwa(v.name)} 친한 정도는 100 가운데 ${Math.round(v.bond)}이다.`}\n\n` +
      `떠오르는 기억:\n${recalled(v.t, v.memories)}\n${v.news.length ? `\n요즘 마을 소식:\n${v.news.map((n) => `- ${n}`).join('\n')}\n` : ''}` +
      `${v.before.length ? `\n방금까지 나눈 말:\n${v.before.map((l) => `${l.mine ? me : v.name}: ${l.text}`).join('\n')}\n` : ''}\n${josa.i(v.name)} 한 말: ${JSON.stringify(v.said)}\n\n` +
      `이 말에 ${me}답게 1~3문장, 100자 이내로 대답한다. ${polite ? '해요체 존댓말' : '친한 사이의 반말'}을 쓴다. 모르는 일은 모른다고 말한다. 따로 약속을 잡거나 물건과 돈을 주겠다고 하지 않는다.\n` +
      `mood는 이 말을 듣고 난 마음이다. 대부분 평범함이고, 마음이 통했으면 가까워짐, 무례하거나 불쾌했으면 서먹함이다. note에는 ${josa.i(v.name)} 한 말에서 알게 된 ${v.name}의 사정이나 모습 하나를 25자 안팎의 한 문장으로 적는다. ${me} 자신의 이야기는 적지 않는다.`,
    schema: object({ text: text(160), mood: { type: 'string', enum: ['평범함', '가까워짐', '서먹함'] }, note: text(80) }),
    limit: 320,
    read(raw) {
      const a = raw as { text?: string; mood?: string; note?: string };
      if (!['평범함', '가까워짐', '서먹함'].includes(a?.mood ?? '')) return '모르는 분위기';
      return badText(a.text, 1, 180) ?? badText(a.note, 4, 90) ?? { text: clean(a.text!), mood: MOODS[a.mood!]!, note: clean(a.note!) };
    },
  };
}

// ── 일기 ──
export type Day = { t: number; who: string; date: string; weather: string; events: string[]; talks: string[]; yesterday: string | null; memories: Memory[] };

/** 있었던 일의 차례만 보고 짧은 이야기를 쓴다. 적힌 일에 없는 이름이나 숫자가 나오면 버린다 */
export function sagaTask(facts: string[], names: string[]): Task<{ title: string; text: string }> {
  const all = facts.join('\n');
  return {
    system: `${world()}\n너는 이 마을에서 있었던 일을 전하는 이야기꾼이다. ${RULES}`,
    user: `한 줄기로 이어진 일들이다. 앞의 일이 뒤의 일을 불렀다.\n${facts.map((f, i) => `${i + 1}. ${f}`).join('\n')}\n\n` +
      '이 일을 담담하게 3~4문장, 180자 안팎으로 쓴다. 첫 문장은 일이 어떻게 시작되었는지, 마지막 문장은 마지막 번호의 일로 끝낸다. ' +
      '모든 문장을 "~했다", "~이다"처럼 끝낸다. 위에 적힌 것만 쓰고, 적혀 있지 않은 대화, 마음, 날씨, 까닭을 더하지 않는다. 교훈이나 감탄으로 끝내지 않는다. "이야기", "한 줄기"라는 말은 쓰지 않는다.\n' +
      'title에는 누가 또는 무엇이 어떻게 되었는지 드러나는 제목을 20자 안으로 적는다.',
    schema: object({ text: text(340), title: text(30) }), limit: 560,
    read(raw) {
      const a = raw as { text?: string; title?: string }, bad = badText(a?.text, 50, 360) ?? badText(a.title, 3, 30); if (bad) return bad;
      const said = `${a.title} ${a.text}`;
      const stranger = names.find((n) => n.length > 1 && said.includes(n) && !all.includes(n)); if (stranger) return `없는 사람 ${stranger}`;
      const digits = (s: string): string[] => s.replace(/(\d),(\d)/g, '$1$2').match(/\d+/g) ?? [], made = digits(said).find((n) => !digits(all).includes(n)); if (made) return `없는 숫자 ${made}`;
      if (/(요|니다)[.!?\s]/.test(`${a.text!} `)) return '말투';
      if (/한 줄기/.test(said)) return '틀린 말';
      const gap = (said.match(/다음 ?날|이튿날|하루 [뒤만]|이틀|사흘|나흘|닷새|엿새|이레|열흘|보름|일주일|한 달|몇 달/g) ?? []).find((x) => !all.includes(x)); if (gap) return `틀린 사이 ${gap}`;
      return { title: clean(a.title!).replace(/\.$/, ''), text: clean(a.text!) };
    },
  };
}

export function diaryTask(d: Day): Task<{ text: string; note: string }> {
  return {
    system: `${world()}\n너는 이 마을 주민 ${who(d.who)}\n잠들기 전에 일기를 쓴다. ${RULES}`,
    user: `${d.date}, ${d.weather}.\n\n오늘 있었던 일:\n${d.events.map((e) => `- ${e}`).join('\n')}\n${d.talks.length ? `\n오늘 대화에서 남은 것:\n${d.talks.map((x) => `- ${x}`).join('\n')}\n` : ''}` +
      `${d.yesterday ? `\n어제 일기:\n${d.yesterday}\n` : ''}\n떠오르는 기억:\n${recalled(d.t, d.memories)}\n\n` +
      '오늘 일기를 3~4문장, 150자 안팎으로 쓴다. 혼자 보는 글이므로 모든 문장을 "~했다", "~이다"처럼 끝낸다. 일을 차례대로 늘어놓지 말고, 마음에 남은 한두 가지와 그때의 기분을 쓴다. 어제 일기와 같은 문장을 쓰지 않는다. ' +
      'note에는 나중에도 기억하고 싶은 것 하나를 한 문장으로 적는다.',
    schema: object({ text: text(320), note: text(80) }),
    limit: 560,
    read(raw) {
      const a = raw as { text?: string; note?: string };
      return badText(a?.text, 40, 340) ?? badText(a.note, 4, 90) ?? { text: clean(a.text!), note: clean(a.note!) };
    },
  };
}
