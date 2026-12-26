/** 카페와 빵집의 오늘 메뉴. 철에 맞는 한국 음식이 날마다 바뀐다. 보이고 말하는 데에만 쓰고 값과 규칙에는 닿지 않는다 */
import { civilDay, monthOf } from './sim/time.ts';

const CAFE = {
  봄: ['도다리쑥국', '멍게비빔밥', '냉이된장찌개', '미역국 백반', '바지락칼국수'], 여름: ['밀면', '물회', '콩국수', '열무비빔밥', '장어덮밥'],
  가을: ['고등어구이 정식', '전어구이 정식', '버섯전골', '추어탕', '해물파전'], 겨울: ['돼지국밥', '대구탕', '매생이굴국', '김치찌개', '어묵탕 정식'],
}, BAKERY = {
  봄: ['쑥단팥빵', '딸기크림빵', '소보로빵'], 여름: ['옥수수빵', '크림빵', '술빵'], 가을: ['밤빵', '고구마빵', '꽈배기'], 겨울: ['호빵', '단팥빵', '찹쌀도넛'],
};
export function dishOf(place: string, t: number): string | null {
  const month = monthOf(t), season = month >= 3 && month <= 5 ? '봄' : month >= 6 && month <= 8 ? '여름' : month >= 9 && month <= 11 ? '가을' : '겨울';
  const list = place === 'cafe' ? CAFE[season] : place === 'bakery' ? BAKERY[season] : null;
  // 날마다 다음 것으로 넘어가 이틀 이어서 같은 것이 나오지 않는다
  return list ? list[civilDay(t) % list.length]! : null;
}
