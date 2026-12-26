import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dishOf } from '../src/menu.ts';

test('메뉴는 철에 맞게 날마다 바뀌고, 식당이 아닌 곳에는 없다', () => {
  const at = (m: number, d: number) => Date.UTC(2027, m - 1, d, 3) / 1000;
  for (const place of ['cafe', 'bakery']) for (let d = 0; d < 365; d++) { const a = dishOf(place, at(1, 1) + d * 86400), b = dishOf(place, at(1, 1) + (d + 1) * 86400); assert.ok(a && b); assert.notEqual(a, b); }
  const all = (m: number) => new Set(Array.from({ length: 28 }, (_, d) => dishOf('cafe', at(m, d + 1))));
  assert.ok(all(1).has('돼지국밥') && !all(7).has('돼지국밥')); assert.ok(all(7).has('밀면') && !all(1).has('밀면'));
  assert.equal(dishOf('cafe', at(1, 5)), dishOf('cafe', at(1, 5) + 3600)); assert.equal(dishOf('pier', at(1, 5)), null);
});
