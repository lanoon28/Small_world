// 마을 시간은 현실과 1:1이며 일본 표준시(UTC+9, 한국과 같음)를 쓴다. 1틱 = 1초.
export const DAY = 86400;
export const HOUR = 3600;
const OFFSET = 9 * HOUR;
/** 하루 계획은 자정이 아니라 모두가 자는 새벽 3시에 바뀐다. */
export const DAY_START = 3 * HOUR;

export const secondOfDay = (unix: number): number => (unix + OFFSET) % DAY;
export const planDay = (unix: number): number => Math.floor((unix + OFFSET - DAY_START) / DAY);
/** 달력 날짜 번호. 자정에 바뀐다. */
export const civilDay = (unix: number): number => Math.floor((unix + OFFSET) / DAY);
export const monthOf = (unix: number): number => new Date((unix + OFFSET) * 1000).getUTCMonth() + 1;
/** 계획일의 자정(현지 0시)에 해당하는 unix 초 */
export const midnightOf = (day: number): number => day * DAY - OFFSET;
/** 0 = 일요일. 1970-01-01은 목요일 */
export const weekday = (day: number): number => (day + 4) % 7;

/** 화면 조명용 일출과 일몰(현지 초). 가마쿠라 부근 좌표의 근사식이다. */
export function sun(unix: number): { rise: number; set: number } {
  const d = new Date((unix + OFFSET) * 1000);
  const n = Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1;
  const rad = Math.PI / 180;
  const lat = 35.3 * rad;
  const decl = -23.44 * rad * Math.cos(((2 * Math.PI) / 365) * (n + 10));
  const b = ((2 * Math.PI) / 364) * (n - 81);
  const eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const noon = 12 * HOUR - ((139.5 - 135) * 4 + eot) * 60;
  const angle = Math.acos(
    (Math.sin(-0.833 * rad) - Math.sin(lat) * Math.sin(decl)) / (Math.cos(lat) * Math.cos(decl)),
  );
  const half = (angle / rad / 15) * HOUR;
  return { rise: noon - half, set: noon + half };
}
