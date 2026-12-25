// 이름별로 독립된 난수열. 한 시스템이 난수를 더 써도 다른 시스템의 결과는 바뀌지 않는다.
// 예: 꽃을 30송이 더 심어도 날씨와 주민의 하루는 그대로다.
export type RngState = [number, number, number, number];
export type RngTable = Record<string, RngState>;

function hash32(text: string, h: number): number {
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    h ^= h >>> 15;
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

export function random(table: RngTable, seed: string, stream: string): number {
  let s = table[stream];
  if (!s) {
    const key = `${seed}/${stream}`;
    s = [hash32(key, 0x811c9dc5), hash32(key, 0x1b873593), hash32(key, 0xcc9e2d51), 1];
    for (let i = 0; i < 12; i++) next(s);
    table[stream] = s;
  }
  return next(s);
}

// sfc32
function next(s: RngState): number {
  const t = (((s[0] + s[1]) | 0) + s[3]) | 0;
  s[3] = (s[3] + 1) | 0;
  s[0] = s[1] ^ (s[1] >>> 9);
  s[1] = (s[2] + (s[2] << 3)) | 0;
  s[2] = (s[2] << 21) | (s[2] >>> 11);
  s[2] = (s[2] + t) | 0;
  return (t >>> 0) / 4294967296;
}
