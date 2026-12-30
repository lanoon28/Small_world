// 인구에 한도가 없다: 사람이 많아도 아이를 묻고, 집을 짓는 만큼 정착지가 커지고, 이름이 모자라지 않는다
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freeNames, NAMES, stranger } from '../src/sim/folk.ts';
import { kinEvening, setAge } from '../src/sim/kin.ts';
import { rooms } from '../src/sim/land.ts';
import { newPerson } from '../src/sim/life.ts';
import { DAY } from '../src/sim/time.ts';
import { bondKey, type World } from '../src/sim/types.ts';
import { advance, createWorld, now, worldHash } from '../src/sim/world.ts';

const EPOCH = Date.UTC(2026, 11, 24, 15) / 1000;
const crowd = (n: number): World => {
  const w = createWorld('crowd', EPOCH);
  while (w.people.length < n) { const f = stranger(w); w.kin.folk[f.id] = f; w.kin.home[f.id] = 'apartment'; setAge(w, f.id); w.town.roles[f.id] = `free:${f.id}`; w.people.push({ ...newPerson(w, f.id, now(w)), money: 100000 }); }
  return w;
};

test('마을에 사람이 많아도 부부에게 아이를 가질지 묻는다', () => {
  const w = crowd(90), [a, b] = [w.people[20]!, w.people[21]!], key = bondKey(a.id, b.id), t = now(w); let asked = false;
  for (const x of [a, b]) { x.money = 200000; w.kin.born[x.id] = t - 28 * 30 * DAY; } w.bonds[key] = 90; w.kin.love[key] = { since: t - 90 * DAY, wed: t - 60 * DAY, seq: 1 } as World['kin']['love'][string]; w.kin.home[b.id] = w.kin.home[a.id]!;
  for (let d = 0; d < 40 && !asked; d++) { w.questions = []; kinEvening({ w, t: t + d * DAY, emit: () => {} }); asked = w.questions.some((q) => q.kind === 'child' && [a.id, b.id].includes(q.who)); }
  assert.ok(asked);
});

test('정착지는 집을 짓는 만큼 커진다', () => {
  const r = (n: number) => ({ built: Array<string>(n).fill('house') }) as unknown as World['land']['found'][number]; assert.equal(rooms(r(8)), 20); assert.equal(rooms(r(40)), 84);
});

test('이름이 다 떨어져도 살아 있는 사람과 겹치지 않는 이름을 짓는다', () => {
  const w = crowd(NAMES.length + 60), names = w.people.map((p) => w.kin.folk[p.id]?.name).filter(Boolean); assert.equal(new Set(names).size, names.length); assert.ok(!names.includes('나그네')); assert.equal(freeNames(w, 4).length, 4);
});

test('사람이 많아도 대화가 끝없이 불어나지 않고, 같은 마을은 똑같이 산다', () => {
  const talks = (n: number) => { const w = crowd(n); let k = 0; advance(w, 3 * DAY, (e) => { if (e.type === 'talk') k++; }); return { k: k / 3 / n, hash: worldHash(w) }; };
  const small = talks(20), big = talks(100); assert.ok(big.k < 12, `한 사람이 하루에 ${big.k * 2}번 이야기함`); assert.ok(small.k > 0); assert.equal(talks(20).hash, small.hash);
});
