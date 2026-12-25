import assert from 'node:assert/strict';
import { applyInput, type Input, type LoggedInput } from '../src/sim/inputs.ts';
import { advance, clone, type World, type WorldEvent } from '../src/sim/world.ts';

/** 저장된 입력만 가지고 처음부터 다시 산다 */
export function replay(first: World, inputs: LoggedInput[], until: number): { w: World; events: WorldEvent[] } {
  const w = clone(first), events: WorldEvent[] = [], emit = (e: WorldEvent) => events.push(e);
  for (const { tick, ...input } of inputs) { advance(w, tick - w.tick, emit); assert.ok(applyInput(w, input as Input, emit)); }
  advance(w, until - w.tick, emit);
  return { w, events };
}
