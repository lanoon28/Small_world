import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { sagaTask } from '../src/mind/prompts.ts';
import { LEAD, Rerun, weave } from '../src/saga.ts';
import { applyInput, type Input, type LoggedInput } from '../src/sim/inputs.ts';
import { DAY } from '../src/sim/time.ts';
import { advance, clone, createWorld, now, worldHash, type World, type WorldEvent } from '../src/sim/world.ts';
import { Store } from '../src/store.ts';
import { kill, ready, start } from './server-process.ts';

const from = (all: WorldEvent[]) => ({ between: (a: number, b: number, k: string[]) => all.filter((e) => e.at >= a && e.at < b && k.includes(e.type)), bySeq: (s: number[]) => all.filter((e) => s.includes(e.seq)) });
const e = (seq: number, type: WorldEvent['type'], cause: number | null, day: number, data: WorldEvent['data'] = null): WorldEvent => ({ seq, at: 1_800_000_000 + day * DAY, type, actor: 'riku', place: 'farm', activity: '일', reason: '', cause, other: null, data });
const T = 1_800_000_000;

test('큰일은 원인부터 결과까지 한 줄기로 엮이고, 사이에 낀 자잘한 일은 건너뛴다', () => {
  const all = [e(1, 'fire', null, 1), e(2, 'burned', 1, 1), e(3, 'activity', 2, 2), e(4, 'rehomed', 3, 20), e(5, 'arrive', null, 21), e(6, 'talk', 5, 21), e(7, 'price', null, 22)];
  const list = weave(from(all), T, T + 30 * DAY, 8);
  assert.equal(list.length, 1, '채소값 하나로는 이야기가 서지 않는다');
  assert.deepEqual(list[0]!.chapters.map((c) => c.seq), [1, 2, 4]); assert.equal(list[0]!.main, 2); assert.equal(list[0]!.id, 4);
  // 불이 난 뒤에 나갔다 와도 원인부터 들려준다. 다 끝난 일은 다시 들려주지 않는다
  assert.deepEqual(weave(from(all), T + 10 * DAY, T + 30 * DAY, 8)[0]!.chapters.map((c) => c.seq), [1, 2, 4]);
  assert.equal(weave(from(all), T + 21 * DAY, T + 30 * DAY, 8).length, 0);
});

test('한 줄기가 길어도 일곱 마디를 넘지 않고, 같은 일은 두 번까지만 담는다', () => {
  const all = [e(1, 'plague', null, 0), ...Array.from({ length: 9 }, (_, i) => e(i + 2, 'sick', 1, i)), ...Array.from({ length: 5 }, (_, i) => e(i + 11, 'passed', i + 2, i + 9, { age: 70 }))];
  const s = weave(from(all), T, T + 30 * DAY, 8)[0]!, count = (k: string) => s.chapters.filter((c) => c.type === k).length;
  assert.ok(s.chapters.length <= 7 && s.chapters.length + s.more === all.length); assert.ok(count('sick') <= 2 && count('passed') <= 2);
  assert.ok(s.chapters.some((c) => c.type === 'plague'));
});

/** 답과 입력이 섞인 마을. 하루마다 저장본을 남긴다 */
function lived(epoch: number, days: number, store?: Store): { events: WorldEvent[]; inputs: LoggedInput[]; saved: World[]; w: World } {
  const w = createWorld('story', epoch), events: WorldEvent[] = [], inputs: LoggedInput[] = [], saved: World[] = []; let seen = 0, put = 0;
  store?.create('main', w);
  const emit = (x: WorldEvent) => { events.push(x); }, give = (i: Input) => { if (applyInput(w, i, emit)) inputs.push({ ...i, tick: w.tick }); };
  give({ kind: 'mind', on: true });
  for (let i = 0; i < days * 48; i++) {
    advance(w, 1800, emit);
    for (const q of w.questions.filter((x) => x.answer === null)) give({ kind: 'answer', id: q.id, option: q.kind === 'aim' || q.kind === 'motion' || q.kind === 'custom' ? q.fallback : q.options.at(-1)!.id, reason: '그러고 싶어서' });
    if (i % 48 === 47) { saved.push(clone(w)); store?.save('main', w, events.slice(seen), inputs.slice(put)); seen = events.length; put = inputs.length; }
  }
  return { events, inputs, saved, w };
}

test('저장본과 입력 기록으로 되살린 장면은 그날과 똑같다', async () => {
  const r = lived(T, 12), last = r.saved[8]!, target = r.events.find((x) => x.at > now(last) + DAY / 2 && x.type === 'talk')!;
  const run = new Rerun(last, r.inputs, target);
  assert.equal(await run.rewind(() => true), true); assert.equal(now(run.w), target.at - LEAD);
  const again: WorldEvent[] = []; run.to(now(r.saved[9]!), (x) => again.push(x));
  assert.deepEqual(again, r.events.filter((x) => x.at > target.at - LEAD && x.at <= now(r.saved[9]!)));
  assert.equal(worldHash(run.w), worldHash(r.saved[9]!));
  // 지난 일이 다르게 흘러간다면 그 장면인 척하지 않는다
  const bent = clone(last); bent.seed = 'other'; for (const p of bent.people) p.hunger = 95;
  assert.equal(await new Rerun(bent, r.inputs, target).rewind(() => true), false);
});

test('모델이 쓴 이야기에 없던 사람이나 숫자가 나오면 버린다', () => {
  const t = sagaTask(['6월 24일 창수의 집. 집에 불이 남', '6월 30일 민재의 집. 창수가 68살로 세상을 떠남'], ['창수', '민재', '순희', '태석']), long = '창수의 집에 불이 나 모두 타 버렸다. 창수는 민재의 집에서 지내다가 68살로 세상을 떠났다. 빈자리가 남았다.';
  assert.deepEqual(t.read({ title: '창수의 집에 난 불', text: long }), { title: '창수의 집에 난 불', text: long });
  assert.equal(typeof t.read({ title: '창수의 집', text: long.replace('빈자리가', '열흘 뒤 빈자리가') }), 'string');
  assert.equal(typeof t.read({ title: '순희의 불', text: long }), 'string'); assert.equal(typeof t.read({ title: '불', text: long }), 'string');
  assert.equal(typeof t.read({ title: '창수의 집', text: long.replace('68', '70') }), 'string'); assert.equal(typeof t.read({ title: '창수의 집', text: long.replace('남았다.', '남았어요.') }), 'string');
});

test('서버는 이야기를 엮어 주고 지난 장면을 끝까지 다시 보여 준다', { timeout: 60000 }, async () => {
  const db = join(mkdtempSync(join(tmpdir(), 'aonami-')), 's.db'), store = new Store(db), r = lived(Math.floor(Date.now() / 1000) - 12 * DAY, 12, store); store.close();
  const target = r.events.find((x) => x.at > now(r.saved[8]!) + DAY / 2 && x.type === 'talk' && ['cafe', 'bakery', 'plaza', 'library', 'farm', 'harbor'].includes(x.place))!;
  const p = await start({ AONAMI_DB: db, PORT: '4390' }); await ready(p);
  const base = 'http://127.0.0.1:4390', data = await (await fetch(`${base}/api/saga?since=0`)).json() as { list: { chapters: unknown[] }[]; since: number };
  assert.ok(data.since >= r.w.epoch && data.list.every((s) => s.chapters.length > 0));
  assert.equal((await fetch(`${base}/api/stream?mode=scene&seq=99999999`)).status, 404);
  const read = async (seq: number) => (await (await fetch(`${base}/api/stream?mode=scene&seq=${seq}`)).text()).split('\n\n').filter(Boolean).map((l) => JSON.parse(l.slice(6)) as { t?: number; end?: boolean; lost?: boolean; events?: WorldEvent[] });
  const [shown, lost] = await Promise.all([read(target.seq), read(1)]);
  assert.equal(shown[0]!.t, target.at - LEAD); assert.equal(shown.at(-1)!.end, true); assert.ok(shown.some((f) => f.events?.some((x) => x.seq === target.seq)));
  assert.equal(lost.at(-1)!.lost, true, '첫날 앞에는 저장본이 없다');
  await kill(p, 'SIGINT');
});
