// 표에 없는 사람을 만든다. 아이는 부모에게서 물려받고, 낯선 이는 제멋대로다.
import { personas } from '../mind/personas.ts';
import { byId, type Resident } from './residents.ts';
import { random } from './rng.ts';
import type { World } from './types.ts';

/** 이 마을에서 태어났거나 멀리서 온, 주민 표에 없는 사람 */
export type Folk = Resident & { nature: string; voice: string };

export const NAMES = ['서준', '하준', '지호', '서윤', '하윤', '민서', '지안', '유진', '서진', '예린', '다온', '라온', '하람', '한솔', '은솔', '새론', '다솜', '예솔', '해솔', '지민', '수빈', '채원', '예은', '하은', '시은', '가은', '소율', '지율', '하율', '윤서', '연우', '시우', '은우', '건우', '선우', '정우', '현우', '준우', '지훈', '도윤', '시윤', '주원', '우진', '승현', '태윤', '민준', '예준', '준혁', '성민', '태민', '유준', '이안', '로운', '다인', '아인', '채은', '수민', '예나', '세아', '지유'];
const HEAD = [...'가건경규나다도동라미민보상서선성세소수승시아안연영예용우원유윤은재정종주준지진찬채태하한해현혜호희'], TAIL = [...'경규민빈서석선섭성수숙아안연영우원윤은인재정주진찬철춘필하현형호환훈희'];
/** 부모에게 없던 성격이 나타날 때 */
const QUIRKS = ['무엇이든 숫자를 센다.', '길고양이처럼 느닷없이 사라졌다 나타난다.', '한번 시작한 일은 밤을 새워서라도 끝낸다.', '남의 거짓말을 금방 알아챈다.', '웃음소리가 커서 멀리서도 안다.', '무서운 이야기를 좋아하면서 혼자 못 잔다.', '지는 해를 보면 꼭 멈춰 선다.', '물건을 잘 잃어버리지만 태평하다.', '모르는 사람에게도 먼저 인사한다.', '속상한 일은 바다에 가서 푼다.', '새것보다 고친 것을 좋아한다.', '언젠가 먼 곳에 가 보고 싶어 한다.'];
const VOICES = ['느긋하고 엉뚱하다', '또박또박 말한다', '말끝을 길게 끈다', '작은 소리로 빠르게 말한다', '묻는 말에 꼭 되묻는다', '혼잣말처럼 말한다'];
const WISHES: [string, number][] = [['손목시계', 24000], ['가죽 가방', 38000], ['작은 라디오', 26000], ['기타', 62000], ['자전거', 52000], ['망원경', 90000], ['재봉틀', 68000], ['그림 도구', 30000], ['새 외투', 34000], ['낚시 도구', 40000], ['책장', 58000], ['손수레', 76000], ['화덕', 150000], ['작은 배', 210000], ['악보 한 묶음', 18000]];
const HOBBY: Record<string, string> = { beach: '조개 줍기', plaza: '사람 구경', library: '이야기책 읽기', records: '노래 듣기', 'station-front': '기차 번호 적기', flowers: '꽃 이름 외우기', forest: '나뭇잎 줍기', pier: '물고기 세기', riverside: '돌 쌓기', island: '섬 한 바퀴 돌기', gallery: '그림 흉내 내기', home: '창가에서 졸기' };
const PLACES = Object.keys(HOBBY);

const sentences = (s: string): string[] => s.split(/(?<=\.)\s+/).filter(Boolean);
export const personaIn = (w: World, id: string): { nature: string; voice: string } => w.kin?.folk[id] ?? personas[id]!;
const half = (n: number): number => Math.round(Math.max(0, Math.min(5, n)) * 2) / 2;
const mix = (a: string, b: string, k: number, noise: () => number): string =>
  `#${[1, 3, 5].map((i) => Math.max(40, Math.min(225, Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k + noise()))).toString(16).padStart(2, '0')).join('')}`;

export function freeNames(w: World, n: number): string[] {
  const roll = () => random(w.rng, w.seed, 'kin'), used = new Set([...Object.values(byId), ...Object.values(w.kin.folk)].map((r) => r.name));
  const living = new Set([...w.people, ...w.land.found.flatMap((r) => r.people)].map((p) => (w.kin.folk[p.id] ?? byId[p.id]!).name)), fresh = NAMES.filter((x) => !used.has(x));
  // 이름이 다 떨어지면 세상을 떠난 사람의 이름을 다시 쓴다
  const pool = fresh.length >= n ? fresh : [...fresh, ...NAMES.filter((x) => used.has(x) && !living.has(x))];
  // 그마저 모자라면 새 이름을 짓는다
  if (pool.length < n) pool.push(...HEAD.flatMap((a) => TAIL.map((b) => a + b)).filter((x) => !living.has(x) && !NAMES.includes(x)));
  return Array.from({ length: Math.min(n, pool.length) }, () => pool.splice(Math.floor(roll() * pool.length), 1)[0]!);
}

const blank = (id: string, name: string): Omit<Folk, 'color' | 'hair' | 'tastes' | 'hobbies' | 'duty' | 'nature' | 'voice' | 'money'> => ({ id, name, job: '', home: '', off: 0, blocks: [], wage: 0, wake: 8, sleep: 7.5, wishes: [], age: 0 });
const wishes = (roll: () => number) => { const pool = [...WISHES]; return Array.from({ length: 3 }, () => pool.splice(Math.floor(roll() * pool.length), 1)[0]!).sort((a, b) => a[1] - b[1]).map(([item, cost]) => ({ item, cost })); };

/** 두 사람의 아이. 취향, 성격, 말투, 머리색을 반씩 물려받고 가끔 부모에게 없던 것이 나온다. */
export function childOf(w: World, a: string, b: string, name: string): Folk {
  const roll = () => random(w.rng, w.seed, 'kin'), A = w.kin.folk[a] ?? byId[a]!, B = w.kin.folk[b] ?? byId[b]!, pick = <T>(xs: T[]): T => xs[Math.floor(roll() * xs.length)]!;
  const tastes: Record<string, number> = {}, hobbies: Record<string, string> = {};
  for (const id of new Set([...Object.keys(A.tastes), ...Object.keys(B.tastes)])) {
    const v = half((roll() < 0.5 ? A.tastes[id] ?? 0.5 : B.tastes[id] ?? 0.5) + (roll() - 0.5) * 2);
    if (v >= 1.5) tastes[id] = v;
  }
  if (roll() < 0.3) tastes[pick(PLACES)] = 5; // 부모에게 없던 취향
  tastes.home ??= 2;
  for (const id of Object.keys(tastes)) { const from = pick([A, B]).hobbies[id] ?? A.hobbies[id] ?? B.hobbies[id]; if (from && roll() < 0.6) hobbies[id] = from; else if (HOBBY[id]) hobbies[id] = HOBBY[id]!; }
  const pa = personaIn(w, a), pb = personaIn(w, b), first = pick(sentences(pa.nature)), second = pick(sentences(pb.nature));
  return {
    ...blank(`k${++w.kin.count}`, name), color: mix(A.color, B.color, 0.3 + roll() * 0.4, () => (roll() - 0.5) * 70), hair: pick([A, B]).hair,
    duty: half((A.duty + B.duty) / 2 + (roll() - 0.5) * 2), tastes, hobbies, wishes: wishes(roll), money: 0,
    nature: [first, roll() < 0.35 || second === first ? pick(QUIRKS) : second].join(' '), voice: roll() < 0.2 ? pick(VOICES) : pick([pa.voice, pb.voice]),
  };
}

/** 아무도 모르는 곳에서 온 사람 */
export function stranger(w: World): Folk {
  const roll = () => random(w.rng, w.seed, 'kin'), pool = [...PLACES], quirks = [...QUIRKS], take = <T>(xs: T[]): T => xs.splice(Math.floor(roll() * xs.length), 1)[0]!;
  const tastes: Record<string, number> = { home: 2 + Math.round(roll() * 2) }, hobbies: Record<string, string> = {};
  for (let i = 0; i < 4; i++) { const id = take(pool); tastes[id] = half(2.5 + roll() * 2.5); hobbies[id] = HOBBY[id]!; }
  const tone = () => (roll() - 0.5) * 150;
  return {
    ...blank(`k${++w.kin.count}`, freeNames(w, 1)[0] ?? '나그네'), color: mix('#888888', '#888888', 0, tone), hair: mix('#3b3029', '#3b3029', 0, () => (roll() - 0.5) * 60), duty: half(1.5 + roll() * 3), tastes, hobbies,
    wishes: wishes(roll), money: 30000 + Math.round(roll() * 40) * 1000, nature: `${take(quirks)} ${take(quirks)}`, voice: VOICES[Math.floor(roll() * VOICES.length)]!, age: 19 + Math.floor(roll() * 15),
  };
}
