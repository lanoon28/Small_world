import assert from 'node:assert/strict';
import { test } from 'node:test';
import { motionTask, nameTask } from '../src/mind/prompts.ts';
import { refuseMotion, sameAim, type Effect, type Motion } from '../src/sim/laws.ts';
import type { Question } from '../src/sim/types.ts';
import { createWorld } from '../src/sim/world.ts';

const q = { id: 1, who: 'hina', kind: 'motion', facts: [''] } as unknown as Question, laws = [{ id: 1, title: '나를 위한 작은 도움' }, { id: 2, title: '일요일 쉬기' }];
const draft = (title: string, more = {}) => motionTask(q, 0, [], laws).read({ trouble: '돈', why: '자꾸 신경 쓰여요', decide: '새 안건을 낸다', title, kind: '쉬는날', old: '일요일 쉬기', ...more });

test('있는 규칙을 없애자는 새 안건은 그 규칙을 없애는 안건이 된다', () => {
  for (const t of ['나를 위한 작은 도움 규칙 없애기', '나를 위한 작은 도움 폐지하기', '나를 위한 작은 도움 그만하기']) assert.deepEqual(draft(t), { decide: 'repeal', title: '나를 위한 작은 도움', why: '자꾸 신경 쓰여요', kind: 'word', repeal: 1 });
  assert.equal(draft('없는 규칙 폐지하기'), '없는 규칙');
  for (const t of ['해변 쓰레기 없애기', '일요일엔 푹 쉬기']) { const d = draft(t); assert.ok(typeof d !== 'string' && d.decide === 'new' && d.title === t); }
});

test('내용이 바란 일과 다르면 약속이 되고, 같으면 내용이 드러나는 이름을 갖는다', () => {
  const read = (effect: Effect, raw: object, title = '토끼 막을 울타리 돌보기') => nameTask({ title, why: '까닭', repeal: null, effect } as Motion, () => null).read(raw), feast: Effect = { kind: 'feast', place: 'plaza', every: 7, cost: 0 };
  assert.deepEqual(read(feast, { does: '모인다', same: '딴 일이다', name: '토요일 모임 열기' }), { title: '토끼 막을 울타리 돌보기', why: '까닭', repeal: null, effect: { kind: 'word' } });
  assert.equal(read(feast, { does: '모인다', same: '이어진다', name: '울타리 함께 돌보기' }), '이름과 내용이 어긋남');
  const ok = read(feast, { does: '모인다', same: '이어진다', name: '토요일 저녁 모임 열기' }); assert.ok(typeof ok !== 'string' && ok.title === '토요일 저녁 모임 열기' && ok.effect === feast);
  const seat = read({ kind: 'thing', place: 'plaza', cost: 50000 }, { does: '세운다', same: '이어진다', name: '광장에 세우기' }, '광장에 긴 의자 놓기'); assert.ok(typeof seat !== 'string' && seat.title === '광장에 긴 의자 놓기');
});

test('돈만 다른 같은 규칙은 다시 내지 않지만, 마을의 규칙 자체는 그대로 받아들인다', () => {
  const w = createWorld('a', Date.UTC(2026, 11, 24, 15) / 1000); w.laws.list.push({ id: 1, title: '작은 도움', why: '', by: 'yuna', at: 0, seq: 1, yes: 8, no: 3, effect: { kind: 'dole', to: 'all', amount: 500 }, next: 0 });
  assert.ok(sameAim(w, { kind: 'dole', to: 'all', amount: 100 })); assert.ok(!sameAim(w, { kind: 'dole', to: 'poor', amount: 100 })); assert.ok(!sameAim(w, { kind: 'word' })); assert.ok(!sameAim(w, { kind: 'tax', on: 'wage', percent: 5 }));
  assert.equal(refuseMotion(w, { title: '작은 나눔', why: '', repeal: null, effect: { kind: 'dole', to: 'all', amount: 100 } }), null, '지난 기록을 다시 돌릴 때 결과가 바뀌면 안 된다');
});
