// 바깥땅 실험실: 탐험과 정착이 어떻게 흘러가는지 본다. node test/land-lab.ts [날수] [시드들] [rule|random] [all]
import { describe, learnTown, nameOf } from '../src/describe.ts';
import { applyInput } from '../src/sim/inputs.ts';
import { everyone } from '../src/sim/land.ts';
import { random } from '../src/sim/rng.ts';
import { ageOf } from '../src/sim/roles.ts';
import { KIND, survey } from '../src/sim/terra.ts';
import { DAY } from '../src/sim/time.ts';
import { advance, createWorld, now, type World, type WorldEvent } from '../src/sim/world.ts';

const days = Number(process.argv[2] ?? 720), way = process.argv[4] ?? 'rule', all = process.argv[5] === 'all';
const wealth = (w: World) => w.people.reduce((n, p) => n + p.money, 0) + Object.values(w.market.till).reduce((a, b) => a + b, 0) - w.market.flow.in + w.market.flow.out;
const SHOW = new Set(['explored', 'found', 'named', 'settled', 'council', 'raised', 'wrecked', 'hunger', 'joined', 'shipment', 'deserted', 'returned', 'flood']);
for (const seed of (process.argv[3] ?? 'a').split(',')) {
  const w = createWorld(seed, Date.UTC(2026, 11, 24, 15) / 1000), n: Record<string, number> = {}, rng = {}, began = now(w), lines: string[] = [];
  let whole = wealth(w), lost = 0, twice = 0, most = 0;
  const emit = (e: WorldEvent) => {
    n[e.type] = (n[e.type] ?? 0) + 1; if (e.type === 'moved') whole += Number(e.data!.money);
    if (SHOW.has(e.type)) { learnTown(w); lines.push(`${Math.floor((e.at - began) / DAY)}일 ${describe(e)}${e.reason ? ` (${e.reason})` : ''}`); }
  };
  if (way !== 'rule') applyInput(w, { kind: 'mind', on: true }, emit);
  for (let i = 0; i < days * 96; i++) {
    advance(w, 900, emit);
    if (way !== 'rule') for (const q of w.questions.filter((x) => x.answer === null))
      applyInput(w, { kind: 'answer', id: q.id, option: way === 'eager' && q.kind !== 'settle' ? q.fallback : q.calm ? q.options[Math.floor(random(rng, seed, 'way') * q.options.length)]!.id : q.fallback, reason: '그러고 싶어서' }, emit);
    if (i % 96 === 0) {
      if (wealth(w) !== whole) { lost++; whole = wealth(w); }
      const ids = [...w.people, ...w.land.found.flatMap((r) => r.people)].map((p) => p.id); if (new Set(ids).size !== ids.length) twice++;
      most = Math.max(most, w.land.found.reduce((k, r) => k + r.people.length, 0));
    }
  }
  learnTown(w);
  const c = (k: string) => n[k] ?? 0;
  console.log(`## ${way} ${seed} ${days}일, 돈 어긋남 ${lost}, 두 곳에 있는 사람 ${twice}, 아오나미 ${w.people.length}명, 온 세계 ${everyone(w)}명, 바깥에 산 사람 최대 ${most}명
  탐험 ${c('explored')} 발견 ${c('found')} 옮겨 감 ${c('settled')} 지음 ${c('raised')} 무너짐 ${c('wrecked')} 굶주림 ${c('hunger')} 합류 ${c('joined')} 보내옴 ${c('shipment')} 편지 ${c('letter')} 폐촌 ${c('deserted')} 돌아옴 ${c('returned')} 홍수 ${c('flood')} | 이사 옴 ${c('moved')} 떠남 ${c('left')} 폐업 ${c('shut')}`);
  for (const r of w.land.found) console.log(`  ${r.name} (${r.x},${r.y}) ${KIND[survey(seed, r.x, r.y).kind]} ${r.first ? `식량 ${r.food} 나무 ${r.wood} 숲 ${r.trees} ${r.empty !== null ? '빈 마을' : ''} [${r.built.join(' ')}] ${r.people.map((s) => `${nameOf(s.id)}${ageOf(w, s.id)}`).join(' ')}` : ''}`);
  if (all) console.log(lines.join('\n'));
}
