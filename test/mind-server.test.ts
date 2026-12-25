import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Writing } from '../src/mind/memory.ts';
import { DAY } from '../src/sim/time.ts';
import { createWorld, now, worldHash } from '../src/sim/world.ts';
import { Store } from '../src/store.ts';
import { replay } from './replay.ts';
import { kill, ready, start } from './server-process.ts';

// ── 실제 서버를 가짜 모델에 연결한다 ──
let broken = false, calls = 0;
const fake = createServer(async (req, res) => {
  if (req.url === '/api/version') { res.end('{}'); return; }
  if (req.url === '/api/tags') { res.end(JSON.stringify({ models: [{ name: 'fake' }] })); return; }
  let body = '';
  try { for await (const c of req) body += c; } catch { return; } // 서버를 강제로 끄면 요청이 끊긴다
  if (!body) return;
  calls++;
  const { format, messages } = JSON.parse(body), props = format.properties;
  const answer = broken ? { reason: 'I am 漢字' }
    : props.lines ? { lines: [0, 1, 0, 1].map((i, n) => ({ who: props.lines.items.properties.who.enum[i], text: `바람이 ${n}번 불었어요.` })), mood: props.mood.enum[0], ...Object.fromEntries(Object.keys(props).filter((k) => / 본 /.test(k)).map((k) => [k, '바람을 좋아한다'])) }
    : props.deed ? { deed: '없음', line: 1, who: props.who.enum[0], place: props.place.enum[0], days: 0 }
    : props.goal ? { ideas: ['가', '나', '다'], reason: '해 보고 싶어서', decide: '새로 세운다', goal: '작은 책장 만들기', kind: '만들기', act: '나무 다듬기', place: '집', times: 5, need: '', cost: 0 }
    : props.option ? { option: props.option.enum.at(-1), reason: '바람이 불어서' }
    : { text: `바람이 많이 불었다. 그래도 하루가 길고 좋았다. 내일도 이렇게 바람이 불면 좋겠다. ${messages.length}`, note: '바람이 불던 날' };
  res.end(JSON.stringify({ message: { content: JSON.stringify(answer) }, eval_count: 10, eval_duration: 1e9, load_duration: 0 }));
});
fake.listen(0, '127.0.0.1');
after(() => fake.close());

const until = async (done: () => boolean) => { while (!done()) await sleep(100); };
test('서버: 대화와 일기가 쌓이고, 강제 종료해도 글과 상태가 함께 남고, 나쁜 답은 버린다', { timeout: 60000 }, async () => {
  const db = join(mkdtempSync(join(tmpdir(), 'aonami-')), 'm.db'), epoch = Math.floor(Date.now() / 1000) - 5 * DAY;
  const env = {
    AONAMI_DB: db, AONAMI_SEED: 'mind', AONAMI_EPOCH: String(epoch), AONAMI_SAVE_SEC: '1', PORT: '4397',
    AONAMI_MODEL: 'fake', OLLAMA_URL: `http://127.0.0.1:${(fake.address() as AddressInfo).port}`,
  };
  let p = await start(env); await ready(p);
  await until(() => calls >= 12); // 답 하나가 저장된 뒤에야 다음을 묻는다
  await kill(p, 'SIGKILL');
  const s = new Store(db), w = s.load('main')!;
  const again = replay(createWorld('mind', epoch), s.inputs('main'), w.tick);
  assert.equal(worldHash(again.w), worldHash(w), '저장된 입력으로 다시 살면 저장본과 같다');
  const writings: Writing[] = s.writingsFor('main', s.events('main', 1e6).map((e) => e.seq));
  assert.ok(writings.length >= 4, `글 ${writings.length}편`);
  for (const x of writings) assert.ok(s.eventsBySeq('main', [x.seq])[0]!.at === x.at);
  const copy = s.fork('main', 'b');
  assert.equal(copy.mind, false);
  s.close();

  broken = true; const before = calls;
  p = await start(env); await ready(p);
  const person = await (await fetch('http://127.0.0.1:4397/api/mind?id=aoi')).json() as { memories: unknown[] };
  assert.ok(Array.isArray(person.memories));
  await until(() => calls >= before + 4);
  await kill(p, 'SIGTERM');
  const t = new Store(db);
  assert.equal(t.writingsFor('main', t.events('main', 1e6).map((e) => e.seq)).length, writings.length, '규칙에 맞지 않는 글은 저장하지 않는다');
  assert.ok(now(t.load('main')!) >= now(w), '시계는 뒤로 가지 않는다');
  t.close();
});
