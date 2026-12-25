// 평행세계 도구. 원래 마을(main)은 읽기만 한다.
import { DB } from './paths.ts';
import { DAY } from './sim/time.ts';
import { advance, now, RULES_VERSION, type WorldEvent } from './sim/world.ts';
import { Store } from './store.ts';

const store = new Store(DB);
const [command, a, b] = process.argv.slice(2);
const date = (unix: number) => new Date(unix * 1000).toLocaleString('ko-KR', { timeZone: 'Asia/Tokyo' });

function fail(message: string): never { console.error(message); process.exit(1); }

try {
  if (command === 'list') {
    for (const w of store.list())
      console.log(`${w.id}\t${date(w.epoch + w.tick)}\t${w.parent ? `${w.parent}에서 복제` : '원본'}\t${w.hash.slice(0, 12)}`);
  } else if (command === 'fork' && a) {
    const w = store.fork(b ?? 'main', a);
    console.log(`${a}: ${date(now(w))} 시점에서 복제했습니다.`);
  } else if (command === 'run' && a && Number(b) > 0) {
    if (a === 'main') fail('main은 현실 시간으로만 흐릅니다. 먼저 fork로 복제하세요.');
    const w = store.load(a) ?? fail(`없는 세계: ${a}`);
    if (w.rules !== RULES_VERSION) fail(`${a}은(는) 옛 규칙의 세계라 진행할 수 없습니다.`);
    let count = 0;
    for (let left = Math.round(Number(b) * DAY); left > 0; left -= DAY) {
      const events: WorldEvent[] = [];
      advance(w, Math.min(left, DAY), (e) => events.push(e));
      store.save(a, w, events);
      store.publish(a, w);
      count += events.length;
    }
    console.log(`${a}: ${date(now(w))}까지 진행했습니다. 사건 ${count}건`);
  } else if (command === 'compare' && a && b) {
    const x = store.load(a) ?? fail(`없는 세계: ${a}`);
    const y = store.load(b) ?? fail(`없는 세계: ${b}`);
    if (x.tick !== y.tick) console.log(`시각이 다릅니다: ${date(now(x))} / ${date(now(y))}`);
    else console.log(JSON.stringify(x) === JSON.stringify(y) ? '완전히 같습니다.' : '같은 시각이지만 상태가 다릅니다.');
  } else {
    fail(`사용법:
  npm run world list                 세계 목록
  npm run world fork <이름> [원본]    마지막 저장본에서 복제
  npm run world run <이름> <일수>     복제한 세계를 빠르게 진행
  npm run world compare <A> <B>      두 세계 비교`);
  }
} finally {
  store.close();
}
