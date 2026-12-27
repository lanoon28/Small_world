// 화면의 세계 탭에 보낼 바깥땅의 모습
import { kinNow, nameOf } from './describe.ts';
import { BUILD, eats, look, PLAN, rooms, store, traits } from './sim/land.ts';
import { WAYS } from './sim/laws.ts';
import { ageOf, grown, info, spouseOf } from './sim/roles.ts';
import { bearing, KIND, type Ground } from './sim/terra.ts';
import type { World, WorldEvent } from './sim/types.ts';
import { now } from './sim/world.ts';

export const LETTER: Record<Ground, string> = { deep: 'd', sea: 's', sand: 'a', grass: 'g', forest: 'f', hill: 'h', peak: 'p', river: 'r' };
/** 한집에 사는 사람들의 이름표. 부부가 한집이고, 다 자라지 않은 아이는 함께 온 부모의 집에 산다 */
function hearth(w: World, id: string, near: Set<string>, up = false): string {
  const mate = spouseOf(w, id), parent = up || grown(w, id) ? undefined : w.kin.parents[id]?.find((x) => near.has(x));
  if (parent) return hearth(w, parent, near, true);
  return mate && near.has(mate) ? [id, mate].sort()[0]! : id;
}
export function atlas(w: World, news: (region: string) => object[], event: (seq: number) => WorldEvent | undefined) {
  const trip = w.land.trip;
  return {
    t: now(w), home: w.people.length,
    trip: trip && { who: trip.who, way: bearing(trip.x, trip.y), out: trip.out, back: trip.back, left: trip.at },
    regions: w.land.found.map((r) => {
      const s = look(w, r), near = new Set(r.people.map((p) => p.id)), last = event(r.seq), b = BUILD[r.plan];
      return {
        id: r.id, x: r.x, y: r.y, name: r.name, way: bearing(r.x, r.y), kind: KIND[s.kind], traits: traits(s), livable: s.livable, tiles: s.tiles.map((g) => LETTER[g]).join(''),
        found: { by: r.found.by, at: r.found.at }, first: r.first, empty: r.empty, rooms: rooms(r), food: r.food, store: store(r), days: Math.floor(r.food / Math.max(0.5, eats(w, r))), hungry: r.hungry,
        trees: r.trees, wood0: Math.round(s.wood * 100), built: r.built, names: r.built.map((x) => BUILD[x]!.name), plan: b ? `${b.name} ${r.plan === 'field' ? '일구기' : r.plan === 'well' ? '파기' : '짓기'}` : PLAN[r.plan]!, making: r.plan, work: r.work, need: b?.work ?? 0,
        why: last?.type === 'council' && last.data?.thought && last.reason ? { who: last.actor, text: last.reason } : null,
        people: r.people.map((p) => { const f = info(w, p.id); return { id: p.id, name: f.name, color: f.color, hair: f.hair, age: ageOf(w, p.id), since: p.since, hearth: hearth(w, p.id, near), kin: kinNow(p.id), friend: p.friend && nameOf(p.friend) }; }),
        feuds: w.woe.feuds.filter((f) => f.open && (f.a === r.id || f.b === r.id)).map((f) => { const o = f.a === r.id ? f.b : f.a; return { name: o === 'home' ? '청사포' : w.land.found.find((y) => y.id === o)?.name ?? '', since: f.since }; }),
        customs: (r.customs ?? []).map((x) => ({ title: x.title, why: x.why, by: x.by, at: x.at, way: WAYS[x.way] })),
        news: news(r.id),
      };
    }),
  };
}
