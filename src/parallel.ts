// 평행세계 실험. 지금 마을을 복제해 조건 하나만 바꾼 세계들을 나란히 돌려 견준다. 저마다 규칙만으로 움직인다.
import { fork, type ChildProcess } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { removePerson } from './sim/decisions.ts';
import { vegPrice } from './sim/economy.ts';
import { barren } from './sim/eco.ts';
import { everyone } from './sim/land.ts';
import { newcomers } from './sim/residents.ts';
import { random } from './sim/rng.ts';
import { ageOf } from './sim/roles.ts';
import { DAY, HOUR } from './sim/time.ts';
import type { World, WorldEvent } from './sim/types.ts';
import { advance, clone, now, RULES_VERSION } from './sim/world.ts';

export const CONDITIONS = {
  natural: { name: '그대로', what: '아무것도 바꾸지 않는다' },
  empty: { name: '사람이 없다면', what: '모든 사람이 사라지고 아무도 오지 않는다' },
  drought: { name: '비가 오지 않는다면', what: '비도 눈도 폭풍도 없다' },
  rich: { name: '돈이 넘친다면', what: '모든 사람과 가게와 마을 금고에 날마다 1,000만 원까지 채운다' },
  foxless: { name: '여우가 없다면', what: '여우가 모두 사라지고 다시 오지 못한다' },
  bloom: { name: '꽃을 더 심으면', what: '첫날 꽃 30송이를 더 심는다' },
} as const;
export type Condition = keyof typeof CONDITIONS;
export const METRICS = { species: '살아 있는 종', flower: '꽃', butterfly: '나비', rabbit: '토끼', fox: '여우', price: '채소 한 묶음 값', people: '마을 사람', world: '온 세계 사람', ties: '한 사람의 가까운 이웃', shut: '문 닫은 가게' } as const;
export type Metric = keyof typeof METRICS;
export type Job = { id: string; world: World; condition: Condition; run: number; days: number; step: number };
export type Line = { series: Record<Metric, (number | null)[]>; tally: Record<string, number> };
export type Experiment = {
  id: string; made: number; from: number; seed: string; rules: number; days: number; step: number; runs: number;
  state: 'running' | 'done' | 'failed'; progress: number;
  results: { condition: Condition; run: number; line: Line }[];
};
const COUNTED = ['birth', 'passed', 'wedding', 'shut', 'left', 'found', 'settled', 'extinct', 'species'];
const FULL = 1_000_000;

/** 같은 순간에서 출발하지만 앞날의 운이 다른 세계. 0번은 원래 마을의 운을 그대로 쓴다 */
function reroll(w: World, run: number): void {
  if (!run) return;
  for (const stream of Object.keys(w.rng)) { const fresh = {}; random(fresh, `${w.seed}#${run}`, stream); w.rng[stream] = (fresh as World['rng'])[stream]!; }
}

export function simulate(job: Job, tell: (f: number) => void = () => {}): { line: Line } {
  const w = job.world, tally: Record<string, number> = {}, series = Object.fromEntries(Object.keys(METRICS).map((k) => [k, []])) as unknown as Line['series'];
  const emit = (e: WorldEvent): void => {
    if (COUNTED.includes(e.type)) tally[e.type] = (tally[e.type] ?? 0) + 1;
    // 날씨가 정해진 그 순간에 비를 거둔다
    if (job.condition === 'drought' && e.type === 'weather' && !e.data?.observed && w.weather.kind !== 'clear') w.weather.kind = 'cloudy';
  };
  reroll(w, job.run);
  w.guest = null; w.mind = false;
  for (const q of w.questions) if (q.answer === null) q.deadline = now(w);
  if (job.condition === 'drought' && w.weather.kind !== 'clear') w.weather.kind = 'cloudy';
  if (job.condition === 'empty') vacate(w, emit);
  if (job.condition === 'bloom') {
    const roll = () => random(w.rng, w.seed, 'lab');
    for (let i = 0; i < 30; i++) { const free = barren(w.eco), c = free[Math.floor(roll() * free.length)]; if (c !== undefined) w.eco.flowers.push({ c, e: 0.5, n: 0.2, g: [roll(), Math.max(0, Math.min(1, w.eco.warm / 32)), 0.6].map((x) => Math.round(x * 100) / 100), p: null, born: now(w) } as World['eco']['flowers'][number]); }
  }
  const measure = (): void => {
    const eco = w.eco, count = (sp: string) => eco.animals.filter((a) => a.sp === sp && a.seq).length, n = w.people.length;
    const alive = new Set(eco.animals.map((a) => a.k)); if (eco.flowers.length) alive.add('flower');
    const put = (k: Metric, v: number | null) => series[k].push(v === null ? null : Math.round(v * 100) / 100);
    put('species', alive.size); put('flower', eco.flowers.length); for (const sp of ['butterfly', 'rabbit', 'fox'] as const) put(sp, count(sp));
    put('people', n); put('world', everyone(w)); put('price', n ? vegPrice(w.market) : null);
    const grownUps = w.people.filter((p) => ageOf(w, p.id) >= 6).length; put('ties', grownUps ? (Object.values(w.bonds).filter((b) => b >= 50).length * 2) / grownUps : null);
    put('shut', n ? Object.values(w.market.shut).filter(Boolean).length : null);
  };
  measure();
  for (let d = 1; d <= job.days; d++) {
    if (job.condition === 'rich') enrich(w);
    if (job.condition === 'foxless') for (let h = 0; h < 24; h++) { w.eco.animals = w.eco.animals.filter((a) => a.sp !== 'fox'); advance(w, HOUR, emit); }
    else advance(w, DAY, emit);
    if (job.condition === 'foxless') w.eco.animals = w.eco.animals.filter((a) => a.sp !== 'fox');
    if (d % job.step === 0) measure();
    if (d % 10 === 0) tell(d / job.days);
  }
  return { line: { series, tally } };
}

function vacate(w: World, emit: (e: WorldEvent) => void): void {
  const c = { w, t: now(w), emit };
  for (const p of [...w.people]) removePerson(c, p, { seq: w.eventSeq, how: 'left', age: ageOf(w, p.id) });
  for (const r of newcomers) if (!w.town.gone.some((g) => g.id === r.id)) w.town.gone.push({ id: r.id, at: c.t, seq: 0, role: r.id, how: 'left', age: 0 });
  Object.assign(w.town, { empty: {}, plan: null, poll: null }); w.land.trip = null; w.kin.due = []; w.kin.rites = [];
  for (const r of w.land.found) { r.people = []; if (r.first) r.empty ??= c.t; }
}
function enrich(w: World): void {
  const m = w.market;
  for (const p of w.people) if (p.money < FULL) { m.flow.in += FULL - p.money; p.money = FULL; }
  for (const k of Object.keys(m.till) as (keyof typeof m.till)[]) if (m.till[k] < FULL) { m.flow.in += FULL - m.till[k]; m.till[k] = FULL; }
}

/** 실험을 돌리고 기록한다. 한 번에 하나만 */
export class Lab {
  private dir: string; private current: Experiment | null = null; private children = new Set<ChildProcess>(); private parts = new Map<string, number>();
  constructor(dir: string) { this.dir = dir; }
  get busy(): boolean { return this.current?.state === 'running'; }
  list(): Omit<Experiment, 'results'>[] { return [...(this.current?.state === 'running' ? [this.current] : []), ...this.saved()].map(({ results: _, ...x }) => x); }
  private saved(): Experiment[] {
    let files: string[] = []; try { files = readdirSync(this.dir).filter((f) => /^\d+\.json$/.test(f)).sort().reverse(); } catch { /* 아직 없음 */ }
    return files.flatMap((f) => { try { return [JSON.parse(readFileSync(join(this.dir, f), 'utf8')) as Experiment]; } catch { return []; } });
  }
  get(id: string): Experiment | null { return this.current?.id === id ? this.current : this.saved().find((x) => x.id === id) ?? null; }
  start(world: World, at: number, days: number, conditions: Condition[], runs = 3, width = 3): Experiment {
    if (this.busy) throw new Error('이미 돌고 있는 실험이 있습니다.');
    const list = [...new Set<Condition>(['natural', ...conditions])], x: Experiment = { id: String(at), made: at, from: now(world), seed: world.seed, rules: RULES_VERSION, days, step: Math.max(1, Math.round(days / 120)), runs, state: 'running', progress: 0, results: [] };
    const queue: Job[] = []; for (let run = 0; run < runs; run++) for (const condition of list) queue.push({ id: `${condition}:${run}`, world, condition, run, days, step: x.step });
    const total = queue.length, base = clone(world); this.current = x; this.parts.clear();
    const next = (): void => {
      const job = queue.shift(); if (!job) return;
      const child = fork(new URL('./parallel-run.ts', import.meta.url), { serialization: 'advanced', stdio: ['ignore', 'ignore', 'inherit', 'ipc'] }); this.children.add(child);
      let ok = false;
      child.on('message', (m: { id: string; progress?: number; line?: Line }) => {
        this.parts.set(job.id, m.progress ?? 1); x.progress = [...this.parts.values()].reduce((a, b) => a + b, 0) / total;
        if (m.line) { ok = true; x.results.push({ condition: job.condition, run: job.run, line: m.line }); }
      });
      child.on('error', () => {});
      child.on('exit', () => {
        this.children.delete(child);
        if (!ok) { queue.length = 0; if (x.state === 'running') { x.state = 'failed'; this.stop(); } return; }
        if (x.results.length === total) this.finish(x); else next();
      });
      child.send({ ...job, world: base });
    };
    for (let i = 0; i < Math.min(width, total); i++) next();
    return x;
  }
  private finish(x: Experiment): void {
    x.state = 'done'; x.progress = 1; x.results.sort((a, b) => a.run - b.run);
    mkdirSync(this.dir, { recursive: true });
    const path = join(this.dir, `${x.id}.json`); writeFileSync(`${path}.tmp`, JSON.stringify(x)); renameSync(`${path}.tmp`, path);
    for (const f of readdirSync(this.dir).filter((n) => /^\d+\.json$/.test(n)).sort().reverse().slice(20)) rmSync(join(this.dir, f)); // 최근 스무 개만 남긴다
    this.current = null;
  }
  stop(): void { if (this.current?.state === 'running') this.current.state = 'failed'; for (const c of this.children) c.kill(); this.children.clear(); }
}
