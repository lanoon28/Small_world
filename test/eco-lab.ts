// 생태계만 빠르게 돌려 보는 실험. node test/eco-lab.ts [일수] [씨앗 수]
import { G } from '../src/sim/genes.ts';
import { count, createEco, settle, stepEco } from '../src/sim/eco.ts';
import { HOUR } from '../src/sim/time.ts';
import { now, type World, type WorldEvent } from '../src/sim/types.ts';
import { updateWeather } from '../src/sim/weather.ts';

const days = Number(process.argv[2] ?? 365), seeds = Number(process.argv[3] ?? 3), first = Number(process.argv[4] ?? 0);
for (let s = first; s < first + seeds; s++) {
  const w = { seed: `lab${s}`, epoch: Date.UTC(2026, 11, 24, 15) / 1000, tick: 0, eventSeq: 0, rng: {}, weather: { kind: 'clear', temp: 5, drift: 0, seq: 0 } } as unknown as World;
  w.eco = createEco(w, w.epoch);
  const n: Record<string, number> = {}, why: Record<string, number> = {}, notable: string[] = [], began = performance.now();
  const emit = (e: WorldEvent) => {
    n[e.type] = (n[e.type] ?? 0) + 1;
    if (e.type === 'died') { const k = `${e.actor[0]} ${e.reason}`; why[k] = (why[k] ?? 0) + 1; }
    if (['extinct', 'arrived', 'variant', 'drought', 'species'].includes(e.type)) notable.push(`${Math.round((e.at - w.epoch) / 86400)}일 ${e.actor} ${e.activity}`);
  };
  settle({ w, t: w.epoch, emit });
  const rows: string[] = []; let size = 0;
  for (let h = 1; h <= days * 24; h++) {
    w.tick += HOUR;
    const c = { w, t: now(w), emit };
    if (h % 3 === 0) updateWeather(c);
    stepEco(c);
    if (h % (24 * Math.max(10, Math.round(days / 24))) === 0) {
      const r = w.eco.animals.filter((a) => a.sp === 'rabbit'), avg = (i: number) => (r.length ? (r.reduce((k, a) => k + a.g[i]!, 0) / r.length).toFixed(2) : '-');
      const grass = w.eco.grass.reduce((a, b) => a + b, 0) / 1000;
      rows.push([h / 24, w.eco.warm.toFixed(0), w.eco.wet.toFixed(2), grass.toFixed(0), w.eco.flowers.length, count(w.eco, 'butterfly'), r.length, count(w.eco, 'fox'), avg(G.color), avg(G.speed), avg(G.bold), avg(G.hardy), r.length ? (r.reduce((k, a) => k + a.gen, 0) / r.length).toFixed(0) : '-'].join('\t'));
      size = Math.max(size, JSON.stringify(w.eco).length);
    }
  }
  console.log(`\n=== ${w.seed} ${Math.round(performance.now() - began)}ms, 저장 ${Math.round(size / 1024)}KB, 하루 사건 ${Math.round(Object.values(n).reduce((a, b) => a + b, 0) / days)}\n일\t기온\t물기\t풀\t꽃\t나비\t토끼\t여우\t색\t속도\t대담\t내한\t세대\n${rows.join('\n')}`);
  if (process.env.SHORT) { const k = (x: string) => notable.filter((n) => n.includes(x)).map((n) => n.split('일')[0]).join(','); console.log(`토끼 사라짐 ${k('rabbit 사라짐')} | 여우 옴 ${k('fox 자리')},${k('fox 돌아옴')} 사라짐 ${k('fox 사라짐')} | 새 종 ${notable.filter((x) => / \w+\d+ (?!사라짐)/.test(x) && /(butterfly|rabbit|fox)\d/.test(x)).join(', ')} | 종 사라짐 ${notable.filter((x) => /(butterfly|rabbit|fox)\d+ 사라짐/.test(x)).join(', ')} | 나비 사라짐 ${k('butterfly 사라짐')}`); continue; }
  console.log(notable.slice(0, 24).join(' / ')); console.log(JSON.stringify(why));
}
