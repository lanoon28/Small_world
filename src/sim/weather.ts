import { random } from './rng.ts';
import { HOUR, monthOf, secondOfDay } from './time.ts';
import { log, type Context, type WeatherKind } from './types.ts';

export const weatherName: Record<WeatherKind, string> = { clear: '맑음', cloudy: '흐림', rain: '비', snow: '눈', storm: '폭풍' };

// 월별 평균 기온(가나가와 해안 수준)과 하루 중 변화
const BASE = [6, 6, 9, 14, 19, 22, 26, 27, 24, 18, 13, 8];
const DAILY = [-2, -3, -3, 0, 3, 3, 1, -1];
const RAINY = [0.12, 0.14, 0.22, 0.22, 0.22, 0.38, 0.24, 0.2, 0.32, 0.26, 0.16, 0.1];
const STORMY = [0.02, 0.02, 0.03, 0.02, 0.01, 0.02, 0.04, 0.06, 0.07, 0.04, 0.01, 0.01];

const MESSAGE: Record<WeatherKind, string> = {
  clear: '하늘이 갬', cloudy: '구름이 낌', rain: '비가 내리기 시작함', snow: '눈이 내리기 시작함', storm: '폭풍이 몰아침',
};

/** 3시간마다 날씨가 바뀔 기회를 준다. 바뀌면 true */
export function updateWeather(c: Context): boolean {
  const { w, t } = c;
  const roll = () => random(w.rng, w.seed, 'weather');
  const [change, kindRoll, driftRoll] = [roll(), roll(), roll()];
  const month = monthOf(t) - 1, hour = Math.floor(secondOfDay(t) / HOUR);
  const sky = w.weather;
  sky.drift = Math.max(-5, Math.min(5, sky.drift + (driftRoll < 0.3 ? -1 : driftRoll > 0.7 ? 1 : 0)));
  sky.temp = BASE[month]! + DAILY[Math.floor(hour / 3)]! + sky.drift;
  const wet = sky.kind === 'rain' || sky.kind === 'snow' || sky.kind === 'storm';
  if (change > (wet ? 0.5 : 0.3)) return false;
  const storm = STORMY[month]!, rain = storm + RAINY[month]!;
  let kind: WeatherKind = kindRoll < storm ? 'storm' : kindRoll < rain ? 'rain' : kindRoll < rain + 0.25 ? 'cloudy' : 'clear';
  if (kind === 'rain' && sky.temp <= 2) kind = 'snow';
  if (kind === sky.kind) return false;
  sky.kind = kind;
  sky.seq = log(c, 'weather', 'sky', '', MESSAGE[kind], '', { data: { kind, temp: sky.temp } });
  return true;
}

export const isBad = (kind: WeatherKind): boolean => kind === 'rain' || kind === 'snow' || kind === 'storm';
/** 해가 떠 있는 시간(근사). 규칙에는 화면용 삼각함수 대신 월별 표를 쓴다. */
const SUNSET = [17, 17.5, 18, 18.25, 18.75, 19, 19, 18.5, 17.75, 17, 16.5, 16.5];
export const isDark = (t: number): boolean => {
  const h = secondOfDay(t) / HOUR;
  return h < 6 || h > SUNSET[monthOf(t) - 1]!;
};
