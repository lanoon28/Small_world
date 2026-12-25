// 일생 실험실: 여러 해를 돌려 세대가 이어지는지 본다. node test/life-lab.ts [날수] [시드들] [rule|random]
// 사람은 30일에 한 살씩 먹는다. 1800일이면 60살이 지난다
import { learnTown, nameOf } from '../src/describe.ts';
import { applyInput } from '../src/sim/inputs.ts';
import { random } from '../src/sim/rng.ts';
import { ageOf } from '../src/sim/roles.ts';
import { advance, createWorld, type World, type WorldEvent } from '../src/sim/world.ts';

const days = Number(process.argv[2] ?? 1800), way = process.argv[4] ?? 'rule';
const wealth = (w: World) => w.people.reduce((n, p) => n + p.money, 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;
for (const seed of (process.argv[3] ?? 'a').split(',')) {
  const w = createWorld(seed, Date.UTC(2026, 11, 24, 15) / 1000), n: Record<string, number> = {}, ages: number[] = [], rng = {}, sizes: number[] = [];
  let whole = wealth(w), lost = 0;
  const emit = (e: WorldEvent) => { n[e.type] = (n[e.type] ?? 0) + 1; if (e.type === 'moved') whole += Number(e.data!.money); if (e.type === 'passed') ages.push(Number(e.data!.age)); };
  if (way !== 'rule') applyInput(w, { kind: 'mind', on: true }, emit);
  for (let i = 0; i < days * 96; i++) {
    advance(w, 900, emit);
    if (way !== 'rule') for (const q of w.questions.filter((x) => x.answer === null))
      applyInput(w, { kind: 'answer', id: q.id, option: q.calm ? q.options[Math.floor(random(rng, seed, 'way') * q.options.length)]!.id : q.fallback, reason: '그러고 싶어서' }, emit);
    if (i % 96 === 0) { sizes.push(w.people.length); if (wealth(w) !== whole) { lost++; whole = wealth(w); } }
  }
  learnTown(w);
  const kids = w.people.filter((p) => w.kin.parents[p.id]).length, first = w.people.filter((p) => !w.kin.folk[p.id]).length, c = (k: string) => n[k] ?? 0;
  console.log(`## ${way} ${seed} ${days}일, 돈 어긋남 ${lost}, 주민 ${Math.min(...sizes)}~${Math.max(...sizes)}명, 지금 ${w.people.length}명(처음 표에 있던 사람 ${first}, 여기서 태어난 사람 ${kids})
  고백 ${c('confess')} 거절 ${c('refused')} 연인 ${c('couple')} 결혼 ${c('wedding')} 헤어짐 ${c('parted')} | 태어남 ${c('birth')} 어른이 됨 ${c('grown')} 일을 이어받음 ${c('took')} 은퇴 ${c('retired')}
  앓음 ${c('sick')} 나음 ${c('healed')} 세상을 떠남 ${c('passed')} (평균 ${ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : '-'}살) 맡아 키움 ${c('adopted')} | 이사 옴 ${c('moved')} 떠남 ${c('left')} 폐업 ${c('shut')}
  ${w.people.map((p) => `${nameOf(p.id)}${ageOf(w, p.id)}`).join(' ')}`);
}
