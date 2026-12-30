// 안 본 동안의 큰일을 원인부터 결과까지 한 줄기로 엮고, 저장본과 입력 기록으로 그 장면을 되살린다. 마을에는 아무 영향도 주지 않는다.
import { describe, placeOf } from './describe.ts';
import { applyInput, type Input, type LoggedInput } from './sim/inputs.ts';
import { places } from './sim/map.ts';
import { DAY, HOUR } from './sim/time.ts';
import { advance, clone, now, upgrade, type World, type WorldEvent } from './sim/world.ts';

/** 이야기의 마디가 되는 일과 그 무게. 5 이상이라야 이야기 하나가 선다 */
const WEIGHT: Partial<Record<WorldEvent['type'], number>> = {
  passed: 9, burned: 9, plague: 9, deserted: 9, shut: 8, wedding: 8, settled: 8, feud: 8, species: 8, left: 7, birth: 7, blight: 7, flood: 7,
  built: 6, lawed: 6, adopted: 6, truce: 6, extinct: 6, ruined: 5, repealed: 5, achieved: 5, doused: 5, rehomed: 5, plagueend: 5, engaged: 5, hunger: 5, found: 5, drought: 5,
  blightend: 4, erected: 4, moved: 4, raised: 4, returned: 4, fire: 4, wrecked: 4, quarrel: 3, confess: 3, grudge: 3, poached: 3, price: 3, vote: 3, proposed: 3, rejected: 3, spurned: 3, custom: 3, gathering: 3, retired: 3, spent: 3, labor: 2,
  makeup: 2, sick: 2, damage: 2, hours: 2, hired: 2, lodged: 2, sown: 2, fed: 2, aid: 2, begged: 2, spared: 2, expecting: 2, raid: 1, menu: 1, started: 1, thinned: 1, guarded: 1, explored: 1,
};
export const KEPT = Object.keys(WEIGHT);
const ENOUGH = 5, LONGEST = 7, LOOK_BACK = 60 * DAY;
const weigh = (e: WorldEvent): number => WEIGHT[e.type] ?? 0;

export type Chapter = { seq: number; at: number; type: WorldEvent['type']; who: string; other: string | null; place: string; text: string; reason: string; placeName: string; /** 지도에서 다시 볼 수 있는 곳인가 */ scene: boolean };
export type Saga = { /** 마지막 마디의 번호. 이야기가 자라면 달라진다 */ id: number; from: number; to: number; weight: number; main: number; chapters: Chapter[]; more: number };
type Source = { between: (from: number, to: number, types: string[]) => WorldEvent[]; bySeq: (seqs: number[]) => WorldEvent[] };

/** since 뒤에 매듭이 있는 이야기. 무거운 것부터 고르고, 일어난 차례로 돌려준다 */
export function weave(src: Source, since: number, until: number, limit: number): Saga[] {
  const all = new Map(src.between(since - LOOK_BACK, until + 1, KEPT).map((e) => [e.seq, e])), known = new Map(all);
  // 마디 사이에 낀 걷기와 대화까지 거슬러 올라가 이어 준다
  let need = [...all.values()].flatMap((e) => (e.cause && !known.has(e.cause) ? [e.cause] : []));
  for (let i = 0; i < 8 && need.length; i++) {
    const got = src.bySeq([...new Set(need)]); need = [];
    for (const e of got) { known.set(e.seq, e); if (e.cause && !known.has(e.cause)) need.push(e.cause); }
  }
  const parent = new Map<number, number>(), kids = new Map<number, number[]>();
  for (const e of all.values()) {
    let up = e.cause ? known.get(e.cause) : undefined;
    while (up && !all.has(up.seq)) up = up.cause ? known.get(up.cause) : undefined;
    if (up) { parent.set(e.seq, up.seq); kids.set(up.seq, [...(kids.get(up.seq) ?? []), e.seq]); }
  }
  const sagas: Saga[] = [];
  for (const root of all.values()) {
    if (parent.has(root.seq)) continue;
    const family: WorldEvent[] = [];
    for (const todo = [root.seq]; todo.length;) { const seq = todo.pop()!; family.push(all.get(seq)!); todo.push(...(kids.get(seq) ?? [])); }
    if (!family.some((e) => e.at >= since)) continue;
    const main = family.reduce((a, b) => (weigh(b) > weigh(a) || (weigh(b) === weigh(a) && b.seq > a.seq) ? b : a));
    if (weigh(main) < ENOUGH) continue;
    // 가장 큰 일과 그 원인을 먼저 담고, 남은 자리는 무거운 결과로 채운다. 같은 일은 두 번까지만
    const picked = new Map([[main.seq, main]]);
    for (let up = parent.get(main.seq); up !== undefined && picked.size < 5; up = parent.get(up)) picked.set(up, all.get(up)!);
    const below = new Set<number>(); for (const todo = [main.seq]; todo.length;) for (const k of kids.get(todo.pop()!) ?? []) { below.add(k); todo.push(k); }
    for (const e of family.filter((x) => !picked.has(x.seq)).sort((a, b) => Number(below.has(b.seq)) - Number(below.has(a.seq)) || weigh(b) - weigh(a) || a.seq - b.seq)) {
      if (picked.size >= LONGEST) break;
      if ([...picked.values()].filter((x) => x.type === e.type).length < 2) picked.set(e.seq, e);
    }
    const chapters = [...picked.values()].sort((a, b) => a.seq - b.seq);
    sagas.push({
      id: chapters.at(-1)!.seq, from: chapters[0]!.at, to: chapters.at(-1)!.at, main: main.seq, more: family.length - chapters.length,
      weight: weigh(main) * 2 + chapters.reduce((n, e) => n + weigh(e), 0) / 2,
      chapters: chapters.map((e) => ({ seq: e.seq, at: e.at, type: e.type, who: e.actor, other: e.other, place: e.place, text: describe(e), reason: e.reason, placeName: placeOf(e.place), scene: places[e.place] !== undefined })),
    });
  }
  return sagas.sort((a, b) => b.weight - a.weight || b.id - a.id).slice(0, limit).sort((a, b) => a.from - b.from || a.id - b.id);
}

const APART = ['', '하루', '이틀', '사흘', '나흘', '닷새', '엿새', '일주일'];
/** 모델에게 보여 줄 차례. 며칠 뒤인지는 미리 세어 준다. 앓아누운 집은 일이 난 곳으로 잘못 읽히므로 적지 않는다 */
export function factsOf(s: Saga): string[] {
  const dayOf = (t: number) => Math.floor((t + 32400) / DAY);
  return s.chapters.map((c, i) => {
    const d = new Date((c.at + 32400) * 1000), n = i ? dayOf(c.at) - dayOf(s.chapters[i - 1]!.at) : 0;
    const when = i ? (n ? `${APART[n] ?? `${n}일`} 뒤` : '같은 날') : `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
    const where = !c.placeName || c.text.includes(c.placeName) || ['sick', 'passed', 'lodged'].includes(c.type) ? '' : ` ${c.placeName}에서`;
    return `${when}${where}: ${c.text}${c.reason && !c.text.includes(c.reason) ? ` (${c.reason})` : ''}`;
  });
}

// ── 장면 되살리기 ──
export const LEAD = 8 * 60, TAIL = 12 * 60;
/** 저장본에서 그 일이 있기 조금 전까지 다시 산다. 남아 있는 입력을 같은 때에 넣으므로 그날과 똑같다 */
export class Rerun {
  readonly w: World; readonly target: WorldEvent;
  private inputs: LoggedInput[]; private met = false;
  constructor(saved: World, inputs: LoggedInput[], target: WorldEvent) {
    const from = saved.tick; this.w = upgrade(clone(saved), () => {}); this.target = target;
    this.inputs = inputs.filter((i) => i.tick > from).sort((a, b) => a.tick - b.tick);
  }
  /** 그 시각까지 나아간다 */
  to(t: number, emit: (e: WorldEvent) => void): void {
    const see = (e: WorldEvent) => { const x = this.target; if (e.seq === x.seq && e.at === x.at && e.type === x.type && e.actor === x.actor) this.met = true; emit(e); };
    while (this.inputs[0] && this.w.epoch + this.inputs[0].tick <= t) {
      const { tick, ...input } = this.inputs.shift()!;
      if (tick > this.w.tick) advance(this.w, tick - this.w.tick, see);
      applyInput(this.w, input as Input, see);
    }
    if (t > now(this.w)) advance(this.w, t - now(this.w), see);
  }
  /** 이대로 가면 정말 그 일이 일어나는지 복제해서 먼저 본다. 규칙이 바뀌기 전의 일은 다르게 흘러갈 수 있다 */
  faithful(): boolean {
    const copy = new Rerun(this.w, this.inputs, this.target);
    copy.to(this.target.at, () => {}); return copy.met;
  }
  /** 한 번에 두 시간씩만 나아가 서버를 붙잡지 않는다 */
  async rewind(alive: () => boolean): Promise<boolean> {
    const start = this.target.at - LEAD;
    while (now(this.w) < start) { if (!alive()) return false; this.to(Math.min(start, now(this.w) + 2 * HOUR), () => {}); await new Promise((r) => setImmediate(r)); }
    return this.faithful();
  }
}
