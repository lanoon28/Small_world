// 경제 실험실: 마을을 통째로 오래 돌려 값과 가게, 마을 살림을 본다. node test/economy-lab.ts [날수] [시드들]
// PAIR=1이면 같은 마을을 토끼 없이도 돌려 견준다.
import { byId } from '../src/sim/residents.ts';
import { advance, createWorld, now, type WorldEvent } from '../src/sim/world.ts';

const days = Number(process.argv[2] ?? 365), seeds = (process.argv[3] ?? 'a').split(',');
if (process.env.PAIR) {
  for (const seed of seeds) {
    const out = [false, true].map((bare) => {
      const w = createWorld(seed, Date.UTC(2026, 11, 24, 15) / 1000), s = { price: 0, cafe: 0, short: 0, top: 0 };
      for (let d = 0; d < days; d++) {
        advance(w, 86400, (e) => { if (e.type === 'market') { s.price += Number(e.data!.price); s.cafe += Number(e.data!.cafe); s.top = Math.max(s.top, Number(e.data!.price)); } });
        if (w.market.cut.cafe.level) s.short++;
        if (bare) { w.eco.animals = w.eco.animals.filter((a) => a.sp !== 'rabbit'); w.eco.gone.rabbit = now(w); }
      }
      return `값 평균 ${Math.round(s.price / days)} 최고 ${s.top}, 카페 손님 ${(s.cafe / days).toFixed(1)}명, 근무 줄인 날 ${s.short}일`;
    });
    console.log(`${seed} 토끼 있음: ${out[0]} | 없음: ${out[1]}`);
  }
  process.exit();
}
for (const seed of seeds) {
  const w = createWorld(seed, Date.UTC(2026, 11, 24, 15) / 1000), log: WorldEvent[] = [], rows: string[] = [];
  const total = () => w.people.reduce((n, p) => n + p.money, 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;
  let start = total(), sum = { price: 0, eaten: 0, picked: 0, imported: 0, cafe: 0 };
  for (let d = 1; d <= days; d++) {
    const before = w.people.length;
    advance(w, 86400, (e) => { if (!['depart', 'arrive', 'activity', 'talk', 'born', 'died'].includes(e.type)) log.push(e); if (e.type === 'market') for (const k of Object.keys(sum) as (keyof typeof sum)[]) sum[k] += Number(e.data![k]); });
    for (const p of w.people.slice(before)) start += byId[p.id]!.money;
    if (d % 30 === 0) { rows.push(`${d}일 값${Math.round(sum.price / 30)} 피해${Math.round(sum.eaten)} 수확${sum.picked} 수입${sum.imported} 카페손님${Math.round(sum.cafe / 30)} 창고${Math.round(w.market.stock.farm + w.market.stock.garden)} 금고 ${Object.values(w.market.till).map((x) => Math.round(x / 1000)).join('/')} 순희${Math.round(w.people.find((p) => p.id === 'sora')!.money / 1000)} 수아${Math.round(w.people[0]!.money / 1000)} 토끼${w.eco.animals.filter((a) => a.sp === 'rabbit').length}`); sum = { price: 0, eaten: 0, picked: 0, imported: 0, cafe: 0 }; }
  }
  const count = (t: string) => log.filter((e) => e.type === t).length, on = (e: WorldEvent) => Math.round((e.at - w.epoch) / 86400);
  console.log(`\n## ${seed} 돈 어긋남 ${total() - start}(10원), 끝 ${new Date(now(w) * 1000).toISOString().slice(0, 10)}, 주민 ${w.people.length}명\n${process.env.ROWS === '0' ? '' : rows.join('\n')}`);
  console.log(`값 ${count('price')}, 피해 ${count('damage')}, 차림표 ${count('menu')}, 근무 ${log.filter((e) => e.type === 'hours').map((e) => `${byId[e.actor]!.name}${e.data!.level}@${on(e)}`)}, 부업 ${log.filter((e) => e.type === 'hired').map((e) => on(e))}, 보조금 ${count('grant')}`);
  console.log('값의 까닭', JSON.stringify(log.filter((e) => e.type === 'price').reduce<Record<string, number>>((o, e) => { o[e.reason] = (o[e.reason] ?? 0) + 1; return o; }, {})));
  console.log('지은 것', log.filter((e) => ['built', 'moved', 'ruined'].includes(e.type)).map((e) => `${e.activity === '이사 옴' ? `${byId[e.actor]!.name} 이사` : e.type === 'ruined' ? '울타리무너짐' : e.data!.project}@${on(e)}`).join(' '));
}
