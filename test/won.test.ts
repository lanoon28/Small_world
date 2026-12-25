import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pactTask, termsTask } from '../src/mind/prompts.ts';
import { NAMES } from '../src/sim/folk.ts';
import { byId } from '../src/sim/residents.ts';
import type { Question } from '../src/sim/types.ts';
import { fromWon, moneyIn, won } from '../src/sim/won.ts';

test('마을은 10원 단위로 셈하고, 보일 때만 원으로 바꾼다', () => {
  assert.equal(won(800), '8,000원'); assert.equal(won(260000), '2,600,000원'); assert.equal(fromWon(5000), 500);
  const read = (kind: string, raw: unknown) => { const r = termsTask({ id: 1, who: 'riku', kind: 'motion', facts: [''] } as unknown as Question, { decide: 'new', kind, title: '안건', why: '까닭', repeal: null } as never, [{ id: 'plaza', name: '광장' }], () => null).read(raw); return typeof r === 'string' ? r : r.effect; };
  assert.deepEqual(read('levy', { amount: 5000, fits: '같다' }), { kind: 'levy', amount: 500 });
  assert.deepEqual(read('cap', { shop: '카페', price: 8000, fits: '같다' }), { kind: 'cap', shop: 'cafe', price: 800 });
});

test('말 속의 돈을 바르게 읽는다', () => {
  for (const [text, all] of [['5만 원만 빌려줘', [50000]], ['삼만 오천 원이면 돼', [35000]], ['50,000원', [50000]], ['십이만원과 3천 원', [120000, 3000]], ['1만 5천 원', [15000]], ['만 원만', [10000]], ['공원에서 만나자. 원래 그래', []], ['몇만 원쯤', []], ['병원이 이 원 안에 있다', [2]]] as const) assert.deepEqual(moneyIn(text), all, text);
});

test('빌려주는 돈은 모델의 셈이 아니라 두 사람이 한 말에서 읽는다', () => {
  const task = (last: string) => pactTask({ t: 0, a: 'aoi', b: 'riku', lines: [{ who: 'aoi', text: '5만 원만 빌려주실 수 있어요?' }, { who: 'riku', text: last }, { who: 'aoi', text: '고맙습니다.' }], spots: [{ id: 'plaza', name: '광장' }], others: [], goals: {}, topic: { text: '', about: null, origin: null, rumor: null } });
  const lend = (last: string, amount: number) => { const r = task(last).read({ deed: '돈빌려주기', line: 2, who: byId.riku!.name, amount }); return typeof r === 'string' ? r : r.pact && 'amount' in r.pact ? r.pact.amount : null; };
  assert.equal(lend('그래, 5만 원 빌려주마.', 500000), 5000); assert.equal(lend('그래, 빌려주마.', 500000), 5000);
  assert.equal(lend('3만 원이면 빌려주마.', 50000), 3000);
});

test('주민의 이름은 모두 한글이고 서로 겹치지 않는다', () => {
  const all = [...Object.values(byId).map((r) => r.name), ...NAMES];
  assert.equal(new Set(all).size, all.length); assert.ok(all.every((n) => /^[가-힣]{2,3}$/.test(n)));
});
