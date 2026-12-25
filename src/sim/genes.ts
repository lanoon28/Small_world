// 유전자와 색 이름. 값은 모두 0~1이고, 자식은 유전자마다 부모 한쪽 것을 물려받는다.
export const GENES = ['speed', 'sight', 'size', 'burn', 'litter', 'bold', 'hardy', 'color', 'life', 'choosy'] as const;
export type Gene = (typeof GENES)[number];
export const G = Object.fromEntries(GENES.map((k, i) => [k, i])) as Record<Gene, number>;
export const geneName: Record<Gene, string> = {
  speed: '빠르기', sight: '시야', size: '몸집', burn: '먹성', litter: '새끼 수', bold: '대담함', hardy: '추위 견딤', color: '색', life: '수명', choosy: '짝 고르기',
};
export type Species = 'butterfly' | 'rabbit' | 'fox';
export const SPECIES: Species[] = ['butterfly', 'rabbit', 'fox'];
export const speciesName: Record<Species | 'flower', string> = { flower: '꽃', butterfly: '나비', rabbit: '토끼', fox: '여우' };

const HUES: [number, string][] = [[0.17, '흰'], [0.33, '노란'], [0.5, '주황'], [0.67, '분홍'], [0.83, '보라'], [2, '푸른']];
const COLORS: Record<Species | 'flower', [number, string][]> = {
  flower: HUES, butterfly: HUES,
  rabbit: [[0.18, '흰'], [0.42, '크림색'], [0.75, '갈색'], [2, '짙은 갈색']],
  fox: [[0.3, '은빛'], [0.75, '붉은'], [2, '검은']],
};
export const colorName = (s: Species | 'flower', c: number): string => COLORS[s].find(([max]) => c < max)![1];

export const round = (n: number, by = 1000): number => Math.round(n * by) / by;
const clamp = (n: number): number => Math.max(0, Math.min(1, n));

export function inherit(a: number[], b: number[], roll: () => number, colorAt = G.color): number[] {
  return a.map((x, i) => {
    let v = roll() < 0.5 ? x : b[i]!;
    const change = roll();
    // 색은 드물게, 대신 크게 바뀐다
    if (change < (i === colorAt ? 0.05 : 0.12)) v += (roll() + roll() + roll() - 1.5) * (i === colorAt ? 0.7 : 0.3);
    return round(clamp(v), 100);
  });
}
/**
 * 겉으로 드러나지 않는 유전체 64자리. 세대마다 조금씩 바뀌며, 오래 섞이지 않은 무리끼리는 저절로 멀어진다.
 * 너무 멀어진 둘 사이에는 새끼가 생기지 않는다. 종이 갈라질지 말지는 이 규칙의 결과일 뿐 따로 정하지 않는다.
 */
export type Marks = [number, number];
const MUTATION = 0.012, KIN = 0.7;
const bits = (n: number): number => { n -= (n >>> 1) & 0x55555555; n = (n & 0x33333333) + ((n >>> 2) & 0x33333333); return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
/** 1이면 같은 유전체, 0이면 남남 */
export const kinship = (a: Marks, b: Marks): number => 1 - (bits(a[0] ^ b[0]) + bits(a[1] ^ b[1])) / 32;
export const canBreed = (a: Marks, b: Marks): boolean => kinship(a, b) >= KIN;
export function mutate(m: Marks, rate: number, roll: () => number): Marks {
  const out: Marks = [m[0], m[1]];
  for (let i = 0; i < 64; i++) if (roll() < rate) out[i >> 5] = (out[i >> 5]! ^ (1 << (i & 31))) >>> 0;
  return out;
}
export function mingleMarks(a: Marks, b: Marks, roll: () => number): Marks {
  const half = (x: number, y: number) => { const mask = Math.floor(roll() * 4294967296); return ((x & mask) | (y & ~mask)) >>> 0; };
  return mutate([half(a[0], b[0]), half(a[1], b[1])], MUTATION, roll);
}
export const founder = (color: number, spread: number, roll: () => number): number[] =>
  GENES.map((k) => round(clamp(k === 'color' ? color + (roll() - 0.5) * spread : k === 'choosy' ? roll() * 0.3 : 0.5 + (roll() - 0.5) * 0.4), 100));
