/** 받침에 맞는 조사를 붙인다 */
const tail = (word: string): number => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code < 11172 ? code % 28 : 0;
};
export const eun = (w: string): string => w + (tail(w) ? '은' : '는');
export const i = (w: string): string => w + (tail(w) ? '이' : '가');
export const eul = (w: string): string => w + (tail(w) ? '을' : '를');
export const gwa = (w: string): string => w + (tail(w) ? '과' : '와');
export const ro = (w: string): string => w + (tail(w) === 0 || tail(w) === 8 ? '로' : '으로');
export const ira = (w: string): string => w + (tail(w) ? '이라' : '라');
