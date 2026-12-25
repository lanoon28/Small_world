/** 마을은 10원 단위로 셈한다. 보여 주거나 모델에게 말할 때만 원으로 바꾼다 */
export const UNIT = 10;
export const won = (n: number): string => `${(Math.round(n) * UNIT).toLocaleString('ko-KR')}원`;
/** 모델이 원으로 적은 돈을 마을의 셈으로 */
export const fromWon = (n: unknown): number => Math.round(Number(n) / UNIT);

const NUM: Record<string, number> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 }, TEN: Record<string, number> = { 십: 10, 백: 100, 천: 1000 };
/** 말 속에 나온 돈을 모두 원으로 읽는다. "5만 원", "삼만 오천 원", "50,000원" */
export function moneyIn(text: string): number[] {
  return [...text.matchAll(/(?<![가-힣\d,.])((?:[\d,]+|[일이삼사오육칠팔구십백천만])(?:[\d,]+|[일이삼사오육칠팔구십백천만]|\s(?=[\d일이삼사오육칠팔구십백천만]))*)\s?원/g)].flatMap((m) => {
    let all = 0, part = 0, n = 0;
    for (const x of m[1]!.match(/[\d,]+|\S/g)!) {
      if (/\d/.test(x)) n = Number(x.replaceAll(',', '')); else if (NUM[x]) n = NUM[x]!;
      else if (TEN[x]) { part += (n || 1) * TEN[x]!; n = 0; } else if (x === '만') { all += (part + n || 1) * 10_000; part = n = 0; }
    }
    const sum = all + part + n; return sum > 0 ? [sum] : [];
  });
}
