// 시련 실험실: 주민이 다르게 결정하면 마을이 어떻게 달라지는지 본다. node test/trial-lab.ts [날수] [시드들] [rule|random|stubborn]
// rule: 규칙대로, random: 아무렇게나, stubborn: 무엇도 바꾸지 않음
import { applyInput } from '../src/sim/inputs.ts';
import { byId } from '../src/sim/residents.ts';
import { random } from '../src/sim/rng.ts';
import { advance, createWorld, type World, type WorldEvent } from '../src/sim/world.ts';

const days = Number(process.argv[2] ?? 365), seeds = (process.argv[3] ?? 'a').split(','), way = process.argv[4] ?? 'rule';
const wealth = (w: World) => w.people.reduce((n, p) => n + p.money, 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;
for (const seed of seeds) {
  const w = createWorld(seed, Date.UTC(2026, 11, 24, 15) / 1000), log: WorldEvent[] = [], rng = {}, sum = { cafe: 0, bakery: 0, price: 0 };
  const emit = (e: WorldEvent) => { if (!['depart', 'arrive', 'activity', 'talk', 'born', 'died'].includes(e.type)) log.push(e); if (e.type === 'market') { sum.cafe += Number(e.data!.cafe); sum.bakery += Number(e.data!.bakery); sum.price += Number(e.data!.price); } };
  let whole = wealth(w), lost = 0;
  if (way !== 'rule') applyInput(w, { kind: 'mind', on: true }, emit);
  for (let i = 0; i < days * 288; i++) {
    const from = log.length;
    advance(w, 300, emit);
    for (const e of log.slice(from)) if (e.type === 'moved') whole += byId[e.actor]!.money;
    if (wealth(w) !== whole) { lost++; whole = wealth(w); }
    if (way !== 'rule') for (const q of w.questions.filter((x) => x.answer === null)) {
      const same = q.kind === 'price' ? q.options.find((o) => /그대로/.test(o.label))! : q.options.find((o) => ['keep', 'hold', 'stay'].includes(o.id));
      const pick = way === 'stubborn' && q.calm && q.kind !== 'vote' ? same?.id ?? q.fallback : way === 'random' && q.calm ? q.options[Math.floor(random(rng, seed, 'way') * q.options.length)]!.id : q.fallback;
      applyInput(w, { kind: 'answer', id: q.id, option: pick, reason: '그러고 싶어서' }, emit);
    }
  }
  const on = (e: WorldEvent) => Math.round((e.at - w.epoch) / 86400), list = (f: (e: WorldEvent) => boolean, say: (e: WorldEvent) => string) => log.filter(f).map((e) => `${say(e)}@${on(e)}`).join(' ') || '없음';
  console.log(`## ${way} ${seed} 돈 어긋남 ${lost}, 주민 ${w.people.length}, 채소 ${Math.round(sum.price / days)}(10원), 손님 카페 ${(sum.cafe / days).toFixed(1)} 빵집 ${(sum.bakery / days).toFixed(1)}, 값 바꿈 ${log.filter((e) => e.type === 'menu').length}, 근무 ${log.filter((e) => e.type === 'hours').length}, 자기 돈 ${log.filter((e) => e.type === 'invest').length}, 도움 ${log.filter((e) => e.type === 'aid').length}
  폐업 ${list((e) => e.type === 'shut', (e) => e.place)} | 다시 염 ${list((e) => e.type === 'built' && String(e.data!.project).startsWith('reopen'), (e) => e.place)}
  떠남 ${list((e) => e.type === 'left', (e) => `${byId[e.actor]!.name}(${e.reason.slice(0, 14)})`)} | 옴 ${list((e) => e.type === 'moved', (e) => byId[e.actor]!.name)}`);
}
