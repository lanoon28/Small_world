import type { WeatherKind } from './types.ts';

export type Block = {
  place: string; start: number; end: number; activity: string; reason: string;
  /** 이 날씨에는 쉰다 */
  stops?: WeatherKind[];
  /** 집집마다 돌아다니는 일 */
  route?: boolean;
  /** 본업이 줄어 따로 하는 일의 시급 */
  side?: number;
};

export type Resident = {
  id: string; name: string; job: string; home: string; color: string; hair: string;
  /** 0 = 일요일 */
  off: number;
  blocks: Block[];
  /** 시급(10원 단위). 프리랜서는 날마다 벌이가 다르다. */
  wage: number; freelance?: boolean;
  /** 일터에서 끼니를 해결한다 */
  staffMeal?: boolean;
  overtime?: { until: number; pay: number };
  /** 근무가 없거나 늦은 날 일어나는 시각, 필요한 수면 시간 */
  wake: number; sleep: number;
  money: number;
  /** 0~5. 약속과 추가 근무가 겹칠 때 일을 고르는 정도 */
  duty: number;
  /** 장소 취향 0~5 */
  tastes: Record<string, number>;
  /** 그 장소에서 하는 자기만의 일 */
  hobbies: Record<string, string>;
  wishes: { item: string; cost: number }[];
  /** 마을에 올 때의 나이 */
  age: number;
  /** 이어받은 자리. 없으면 자기 이름의 자리다 */
  role?: string;
  /** 나중에 이사 오는 사람이 오기 전에 있어야 하는 곳 */
  waits?: string;
};

const outdoorWork: WeatherKind[] = ['rain', 'snow', 'storm'];

export const residents: Resident[] = [
  {
    id: 'aoi', name: '수아', age: 24, job: '카페 직원', home: 'home-aoi', color: '#d9685b', hair: '#3b2a2a', off: 3,
    blocks: [{ place: 'cafe', start: 9, end: 18, activity: '카페 근무', reason: '카페는 9시에 문을 연다' }],
    wage: 1000, staffMeal: true, overtime: { until: 20, pay: 2000 }, wake: 8.5, sleep: 7.5, money: 23600, duty: 3.5,
    tastes: { beach: 5, library: 3, home: 2, plaza: 2, records: 3 },
    hobbies: { beach: '바닷가에서 구도 연습', library: '사진집 보기', home: '사진 정리' },
    wishes: [{ item: '중고 카메라', cost: 28000 }, { item: '중고 렌즈', cost: 45000 }, { item: '사진집 인쇄', cost: 120000 }],
  },
  {
    id: 'ren', name: '태석', age: 47, job: '어부', home: 'home-ren', color: '#3f7fa6', hair: '#1f2733', off: 0,
    blocks: [
      { place: 'pier', start: 5, end: 9, activity: '조업', reason: '새벽 물때에 맞춰 나감', stops: ['storm'] },
      { place: 'harbor', start: 9.25, end: 12, activity: '어획물 정리', reason: '조업을 마침' },
      { place: 'harbor', start: 13, end: 15, activity: '배와 그물 손질', reason: '오후 작업' },
    ],
    wage: 1150, wake: 6.5, sleep: 7.5, money: 41000, duty: 2,
    tastes: { pier: 5, records: 4, plaza: 2, home: 2, beach: 2 }, hobbies: { pier: '낚시', home: '그물 손질' },
    wishes: [{ item: '새 낚싯대', cost: 32000 }, { item: '레코드 플레이어', cost: 60000 }, { item: '배 엔진 부품', cost: 180000 }],
  },
  {
    id: 'yui', name: '은서', age: 33, job: '도서관 사서', home: 'home-yui', color: '#7a6bb0', hair: '#5a3d2b', off: 1,
    blocks: [
      { place: 'library', start: 9, end: 12.5, activity: '도서관 근무', reason: '도서관은 9시에 문을 연다' },
      { place: 'library', start: 13.5, end: 18, activity: '도서관 근무', reason: '오후 근무' },
    ],
    wage: 1080, wake: 8, sleep: 7.5, money: 52000, duty: 2,
    tastes: { 'station-front': 5, forest: 3, home: 3, beach: 2, library: 2 },
    hobbies: { 'station-front': '옛 철길 살펴보기', forest: '폐역 흔적 찾기', home: '옛 지도 보기' },
    wishes: [{ item: '옛 철도 지도', cost: 24000 }, { item: '등산화', cost: 38000 }, { item: '지도 보관장', cost: 110000 }],
  },
  {
    id: 'sora', name: '순희', age: 58, job: '농부', home: 'farmhouse', color: '#6f9a4d', hair: '#4a3524', off: 0,
    blocks: [
      { place: 'farm', start: 7, end: 11.5, activity: '밭일', reason: '아침에 밭을 돌본다', stops: outdoorWork },
      { place: 'farm', start: 13.5, end: 16.5, activity: '밭일', reason: '오후에도 밭을 돌본다', stops: outdoorWork },
    ],
    wage: 1250, wake: 6.5, sleep: 7.5, money: 40000, duty: 3,
    tastes: { flowers: 5, forest: 3, home: 3, plaza: 2 }, hobbies: { flowers: '나비가 올 꽃 고르기', home: '씨앗 정리' },
    wishes: [{ item: '꽃씨 한 상자', cost: 18000 }, { item: '새 호미와 삽', cost: 35000 }, { item: '작은 온실', cost: 200000 }],
  },
  {
    id: 'haru', name: '민재', age: 27, job: '우체부', home: 'home-haru', color: '#c94f4f', hair: '#2b2b2f', off: 0,
    blocks: [
      { place: 'post', start: 8.5, end: 12, activity: '우체국 창구', reason: '우체국은 8시 반에 문을 연다' },
      { place: 'post', start: 13, end: 15.5, activity: '우편 배달', reason: '오후 배달 시간', route: true },
      { place: 'post', start: 15.75, end: 17.5, activity: '우체국 창구', reason: '저녁 창구 업무' },
    ],
    wage: 1050, wake: 8, sleep: 7.5, money: 38000, duty: 3,
    tastes: { plaza: 4, cafe: 3, 'station-front': 3, beach: 2, home: 1 }, hobbies: { plaza: '이웃과 인사하기', home: '우표 정리' },
    wishes: [{ item: '새 자전거', cost: 48000 }, { item: '우표 수집첩', cost: 22000 }, { item: '여행 가방', cost: 70000 }],
  },
  {
    id: 'mio', name: '다혜', age: 36, job: '제빵사', home: 'home-mio', color: '#e0a04a', hair: '#6b4128', off: 2,
    blocks: [{ place: 'bakery', start: 5, end: 13.5, activity: '빵 굽기', reason: '빵집은 새벽부터 반죽을 한다' }],
    wage: 1050, staffMeal: true, wake: 7, sleep: 7.5, money: 47000, duty: 3,
    tastes: { flowers: 3, home: 3, plaza: 3, records: 2, library: 2 }, hobbies: { home: '새 빵 구상', library: '요리책 보기' },
    wishes: [{ item: '반죽기', cost: 65000 }, { item: '무쇠 틀', cost: 26000 }, { item: '돌오븐', cost: 210000 }],
  },
  {
    id: 'riku', name: '창수', age: 62, job: '목수', home: 'home-riku', color: '#8a6a45', hair: '#26211e', off: 0,
    blocks: [
      { place: 'workshop', start: 8.5, end: 12, activity: '목공 작업', reason: '공방은 8시 반에 문을 연다' },
      { place: 'workshop', start: 13, end: 17.5, activity: '목공 작업', reason: '오후 작업' },
    ],
    wage: 1200, overtime: { until: 19.5, pay: 2400 }, wake: 7.5, sleep: 7.5, money: 45000, duty: 4,
    tastes: { forest: 4, records: 3, pier: 3, home: 3 }, hobbies: { forest: '나무 살펴보기', home: '작은 의자 만들기' },
    wishes: [{ item: '수동 대패', cost: 36000 }, { item: '전기톱', cost: 82000 }, { item: '작업대', cost: 150000 }],
  },
  {
    id: 'nana', name: '나래', age: 29, job: '사진가', home: 'apartment', color: '#4aa39a', hair: '#8a5a3c', off: 1,
    blocks: [
      { place: 'beach', start: 9, end: 11.5, activity: '바다 촬영', reason: '늘 같은 구도로 바다를 찍는다', stops: ['rain', 'storm'] },
      { place: 'beach', start: 14, end: 16.5, activity: '오후 바다 촬영', reason: '해가 기우는 빛을 찍는다', stops: ['rain', 'storm'] },
    ],
    wage: 1900, freelance: true, wake: 7.5, sleep: 7.5, money: 35000, duty: 1.5,
    tastes: { records: 4, cafe: 4, plaza: 2, pier: 3, home: 3 }, hobbies: { home: '사진 고르기' },
    wishes: [{ item: '필름 한 상자', cost: 20000 }, { item: '삼각대', cost: 42000 }, { item: '암실 도구', cost: 130000 }],
  },
  {
    id: 'kai', name: '기태', age: 51, job: '등대지기', home: 'home-kai', color: '#41527a', hair: '#1c1c22', off: 4,
    blocks: [{ place: 'lighthouse', start: 16, end: 24, activity: '등대 지키기', reason: '해 질 무렵 불을 켠다' }],
    wage: 1150, staffMeal: true, wake: 8.75, sleep: 7.5, money: 56000, duty: 4,
    tastes: { pier: 4, library: 4, beach: 3, home: 3 }, hobbies: { library: '항해 일지 읽기', pier: '바다 살피기', home: '무전기 만지기' },
    wishes: [{ item: '쌍안경', cost: 34000 }, { item: '기압계', cost: 58000 }, { item: '작은 보트', cost: 220000 }],
  },
  {
    id: 'yuna', name: '유나', age: 26, job: '화가', home: 'apartment', color: '#d58aa8', hair: '#d9c08a', off: 6,
    blocks: [
      { place: 'plaza', start: 10, end: 12.5, activity: '광장 그리기', reason: '해마다 같은 벚나무를 그린다', stops: outdoorWork },
      { place: 'plaza', start: 14, end: 16.5, activity: '광장 그리기', reason: '오후 빛으로 이어서 그린다', stops: outdoorWork },
    ],
    wage: 1950, freelance: true, wake: 8.5, sleep: 8, money: 29000, duty: 1,
    tastes: { flowers: 4, cafe: 4, library: 3, beach: 3, home: 3 }, hobbies: { home: '그림 손보기', flowers: '꽃 스케치' },
    wishes: [{ item: '물감 세트', cost: 21000 }, { item: '이젤', cost: 40000 }, { item: '전시회 대관', cost: 140000 }],
  },
  {
    id: 'hina', name: '소미', age: 22, job: '화원지기', home: 'home-hina', color: '#e3c14f', hair: '#33261f', off: 5,
    blocks: [
      { place: 'flowers', start: 8, end: 12, activity: '꽃밭 돌보기', reason: '아침에 꽃 상태를 살핀다', stops: ['snow', 'storm'] },
      { place: 'flowers', start: 13, end: 16.5, activity: '꽃밭 돌보기', reason: '오후 손질', stops: ['snow', 'storm'] },
    ],
    wage: 1100, wake: 7.5, sleep: 7.5, money: 33000, duty: 2.5,
    tastes: { forest: 5, plaza: 3, library: 3, cafe: 2, home: 2 }, hobbies: { forest: '나비 찾기', library: '도감 보기', home: '관찰 일지 쓰기' },
    wishes: [{ item: '곤충 도감', cost: 19000 }, { item: '휴대용 현미경', cost: 54000 }, { item: '관찰용 온실', cost: 170000 }],
  },
  {
    id: 'shun', name: '재훈', age: 44, job: '신문 엮는 사람', home: 'home-shun', color: '#5c6f66', hair: '#4b4b50', off: 4,
    blocks: [
      { place: 'library', start: 10, end: 13, activity: '신문 엮기', reason: '어제 일을 정리한다' },
      { place: 'library', start: 14, end: 18.5, activity: '연대기 쓰기', reason: '마을 기록을 남긴다' },
    ],
    wage: 1100, wake: 8, sleep: 7.5, money: 50000, duty: 2.5,
    tastes: { cafe: 5, 'station-front': 3, plaza: 3, records: 2, home: 2 }, hobbies: { plaza: '사람들 이야기 듣기', home: '원고 다듬기' },
    wishes: [{ item: '만년필', cost: 27000 }, { item: '타자기', cost: 64000 }, { item: '활자 인쇄기', cost: 240000 }],
  },
];

/** 집이 지어지면 이사 올 수 있는 사람들. 언제 올지, 정말 올지는 정해 두지 않는다. */
export const newcomers: Resident[] = [
  {
    id: 'taku', name: '진호', age: 31, job: '텃밭지기', home: 'home-taku', color: '#a8b04a', hair: '#2f2a24', off: 3, waits: 'garden',
    blocks: [
      { place: 'garden', start: 7.5, end: 12, activity: '텃밭 가꾸기', reason: '아침에 텃밭을 돌본다', stops: outdoorWork },
      { place: 'garden', start: 13.5, end: 16.5, activity: '텃밭 가꾸기', reason: '오후에도 텃밭을 돌본다', stops: outdoorWork },
    ],
    wage: 1250, wake: 7, sleep: 7.5, money: 34000, duty: 3,
    tastes: { riverside: 4, plaza: 3, cafe: 3, home: 2 }, hobbies: { riverside: '물수제비 뜨기', home: '씨앗 봉투 정리' },
    wishes: [{ item: '물뿌리개', cost: 16000 }, { item: '작은 수레', cost: 52000 }, { item: '경운기', cost: 230000 }],
  },
  {
    id: 'riko', name: '선미', age: 38, job: '목욕탕지기', home: 'home-riko', color: '#7fb4c9', hair: '#5b2f2a', off: 2, waits: 'bath',
    blocks: [{ place: 'bath', start: 13.5, end: 21, activity: '목욕물 데우기', reason: '목욕탕은 오후 3시에 문을 연다' }],
    wage: 1000, staffMeal: true, wake: 8.5, sleep: 7.5, money: 42000, duty: 3,
    tastes: { bakery: 4, library: 3, flowers: 3, home: 3 }, hobbies: { library: '소설 읽기', home: '수건 개기' },
    wishes: [{ item: '나무 의자', cost: 24000 }, { item: '새 굴뚝', cost: 90000 }, { item: '벽화 재료', cost: 120000 }],
  },
  {
    id: 'sota', name: '도하', age: 25, job: '나룻배 사공', home: 'home-sota', color: '#4f86b8', hair: '#33302c', off: 1, waits: 'ferry',
    blocks: [
      { place: 'pier', start: 9, end: 12, activity: '나룻배 손질', reason: '첫 배가 뜨기 전에 살핀다', stops: ['storm'] },
      { place: 'island', start: 13.5, end: 16.5, activity: '섬 안내', reason: '오후에는 섬에서 손님을 맞는다', stops: ['rain', 'storm', 'snow'] },
    ],
    wage: 1500, wake: 7.5, sleep: 7.5, money: 30000, duty: 2,
    tastes: { pier: 4, island: 4, cafe: 3, home: 2 }, hobbies: { pier: '매듭 묶기', home: '모형 배 만들기' },
    wishes: [{ item: '새 노', cost: 28000 }, { item: '방수 외투', cost: 46000 }, { item: '작은 돛', cost: 150000 }],
  },
  {
    id: 'mei', name: '초희', age: 30, job: '그림책 작가', home: 'home-mei', color: '#b57fc0', hair: '#201c22', off: 0,
    blocks: [{ place: 'library', start: 10.5, end: 15, activity: '그림책 만들기', reason: '도서관 창가에서 그린다' }],
    wage: 1700, freelance: true, wake: 8.5, sleep: 8, money: 48000, duty: 1.5,
    tastes: { flowers: 4, riverside: 4, gallery: 4, cafe: 3, home: 3 }, hobbies: { home: '인형 꿰매기', flowers: '꽃 이름 짓기' },
    wishes: [{ item: '색연필 한 벌', cost: 23000 }, { item: '제본기', cost: 78000 }, { item: '인형극 무대', cost: 160000 }],
  },
];

/** 누가 떠난 빈자리에 올 수 있는 사람들. 집과 일은 비어 있던 자리의 것을 이어받는다. */
const wanderer = (id: string, name: string, age: number, color: string, hair: string, money: number, duty: number, tastes: Record<string, number>, hobbies: Record<string, string>, wishes: [string, number][]): Resident =>
  ({ id, name, age, job: '', home: '', color, hair, off: 0, blocks: [], wage: 0, wake: 8, sleep: 7.5, money, duty, tastes, hobbies, wishes: wishes.map(([item, cost]) => ({ item, cost })) });
export const wanderers: Resident[] = [
  wanderer('yuto', '승우', 26, '#6a8fd0', '#2a2320', 52000, 3.5, { beach: 4, cafe: 3, home: 2, pier: 3 }, { beach: '달리기', home: '요리 연습' }, [['운동화', 18000], ['주방 칼', 42000], ['자전거', 90000]]),
  wanderer('chika', '은주', 40, '#d77f5a', '#4a2c22', 61000, 3, { plaza: 4, flowers: 3, records: 3, home: 2 }, { plaza: '뜨개질', home: '잼 만들기' }, [['털실 한 상자', 15000], ['재봉틀', 68000], ['베틀', 180000]]),
  wanderer('goro', '종구', 66, '#77806a', '#b9b4aa', 88000, 4.5, { pier: 4, library: 3, forest: 3, home: 4 }, { pier: '바둑 수 생각하기', home: '연장 손질' }, [['바둑판', 30000], ['돋보기', 20000], ['난로', 140000]]),
  wanderer('nao', '태오', 28, '#58a6b8', '#1f1c24', 39000, 2, { records: 5, cafe: 4, 'station-front': 3, home: 2 }, { records: '옛 노래 찾기', home: '기타 치기' }, [['기타 줄', 9000], ['중고 앰프', 55000], ['녹음기', 120000]]),
  wanderer('emi', '혜리', 34, '#c76b92', '#6a4630', 57000, 3, { library: 4, flowers: 4, home: 3, plaza: 2 }, { library: '편지 쓰기', home: '꽃 말리기' }, [['편지지 묶음', 12000], ['책상 등', 34000], ['책장', 110000]]),
  wanderer('jin', '석진', 45, '#8d6bb0', '#2c2a31', 45000, 2.5, { forest: 5, beach: 3, 'station-front': 3, home: 2 }, { forest: '새소리 듣기', home: '별자리 지도 그리기' }, [['쌍안경', 34000], ['천막', 60000], ['망원경', 190000]]),
  wanderer('kota', '준서', 23, '#c9a23f', '#3a2a1c', 36000, 3.5, { plaza: 4, bakery: 4, beach: 3, home: 2 }, { plaza: '연 날리기', home: '팽이 깎기' }, [['연 재료', 11000], ['조각칼', 38000], ['손수레', 95000]]),
  wanderer('sae', '영애', 57, '#5f8f7a', '#8b8078', 74000, 4, { flowers: 4, library: 3, cafe: 3, home: 4 }, { flowers: '약초 살피기', home: '차 덖기' }, [['찻주전자', 26000], ['약초 도감', 40000], ['찻방 꾸미기', 160000]]),
];

export const byId: Record<string, Resident> = Object.fromEntries([...residents, ...newcomers, ...wanderers].map((r) => [r.id, r]));
