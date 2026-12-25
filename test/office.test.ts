// 맥의 집 사무실, 카페의 말동무, 음반점, 라디오 선곡
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// 정해진 말을 돌려주는 가짜 모델. 물음에 든 낱말로 고장도 흉내 낸다
let busy = 0, most = 0; const heard: { messages: { role: string; content: string }[] }[] = [];
const fake = createServer(async (req, res) => {
  let t = ''; for await (const c of req) t += c; const b = JSON.parse(t), ask = b.messages.at(-1).content as string; heard.push(b); most = Math.max(most, ++busy); res.on('close', () => busy--);
  if (ask.includes('고장')) { res.writeHead(500).end('model runner has crashed'); return; }
  for (const w of ['첫째', ' 줄\n', '둘째']) { res.write(`${JSON.stringify({ message: { content: w } })}\n`); await new Promise((r) => setTimeout(r, ask.includes('오래') ? 300 : 5)); }
  if (ask.includes('끊김')) { res.destroy(); return; }
  res.end(`${JSON.stringify({ done: true, done_reason: ask.includes('길게') ? 'length' : 'stop', message: { content: '' } })}\n`);
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
process.env.OLLAMA_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
const { Office } = await import('../src/office.ts'), { Albums } = await import('../src/albums.ts');
const room = () => mkdtempSync(join(tmpdir(), 'aonami-')), until = async (f: () => boolean) => { for (let i = 0; !f(); i++) { assert.ok(i < 400); await new Promise((r) => setTimeout(r, 10)); } };
test.after(() => { fake.closeAllConnections(); fake.close(); });

test('사무실은 맡은 차례대로 하나씩 일하고, 결과는 파일로, 오류는 그대로 남긴다', async () => {
  const home = room(), o = new Office(home, 'm', () => '- 기록 한 줄');
  const a = o.add('plan', '여름 노래 / 계획: ../../밖'), b = o.add('develop', '고장'), c = o.add('research', '길게 정리'), d = o.add('lyrics', '끊김'); most = 0;
  assert.equal(b.state, 'waiting');
  await until(() => d.state === 'failed');
  assert.equal(most, 1);
  assert.equal(a.state, 'done'); assert.equal(a.text, '첫째 줄\n둘째'); assert.ok(readFileSync(join(o.folder, a.file!), 'utf8').includes('첫째 줄\n둘째')); assert.ok(!a.file!.includes('/'));
  assert.equal(b.state, 'failed'); assert.match(b.error!, /500.*crashed/); assert.equal(b.file, null);
  assert.equal(c.cut, true); assert.ok(heard.at(-2)!.messages.at(-1)!.content.includes('- 기록 한 줄'));
  assert.ok(d.error);
  assert.equal(readdirSync(o.folder).filter((f) => f.endsWith('.md')).length, 2);
  o.retry(b.id); await until(() => b.state === 'failed'); assert.throws(() => o.retry(a.id));
  assert.deepEqual(new Office(home, 'm', () => '').jobs, o.jobs);
});

test('도중에 멈춘 일은 멈췄다고 적히고, 꺼졌다 켜져도 일하는 척하지 않는다', async () => {
  const home = room(), o = new Office(home, 'm', () => ''), a = o.add('plan', '오래 걸리는 일');
  await until(() => a.text.length > 0); o.stop(a.id); await until(() => a.state === 'failed'); assert.equal(a.error, '사용자가 멈췄다');
  const b = o.add('plan', '오래 걸리는 다른 일'); await until(() => b.text.length > 0);
  const again = new Office(home, 'm', () => ''); assert.equal(again.jobs.at(-1)!.state, 'failed'); assert.match(again.jobs.at(-1)!.error!, /꺼졌다/); o.close();
  assert.throws(() => new Office(home, '', () => '').add('plan', '일'));
});

test('맥은 앞에서 나눈 말을 기억하고, 답하지 못한 말은 남기지 않는다', async () => {
  const home = room(), o = new Office(home, 'm', () => ''), sig = new AbortController().signal; let got = '';
  await o.talk('나는 커피를 좋아해', '아침', (t) => { got += t; }, sig); assert.equal(got, '첫째 줄\n둘째');
  await o.talk('내가 뭘 좋아한다고?', '아침', () => {}, sig); assert.ok(heard.at(-1)!.messages.some((m) => m.role === 'user' && m.content === '나는 커피를 좋아해'));
  await assert.rejects(o.talk('고장', '아침', () => {}, sig)); assert.equal(o.said.length, 4); assert.equal(new Office(home, 'm', () => '').said.length, 4);
  o.forget(); assert.equal(new Office(home, 'm', () => '').said.length, 0);
});

test('음반점은 폴더에 있는 곡만 적고, 같은 이름의 그림을 재킷으로 쓴다', () => {
  const home = room(), dir = join(home, 'music'); mkdirSync(dir); for (const f of ['비.mp3', '비.jpg', '눈.wav', '.몰래.mp3', '메모.txt']) writeFileSync(join(dir, f), 'x');
  const a = new Albums(dir, join(home, 'albums.json')); assert.deepEqual(a.list().map((t) => [t.file, t.title, t.cover]), [['눈.wav', '눈', null], ['비.mp3', '비', '비.jpg']]);
  a.write('비.mp3', { title: '빗소리', mood: '쓸쓸한', season: '없는 계절', lyrics: '창문에 비' });
  assert.deepEqual(new Albums(dir, join(home, 'albums.json')).list()[1], { title: '빗소리', mood: '쓸쓸한', season: null, lyrics: '창문에 비', file: '비.mp3', cover: '비.jpg' });
  assert.throws(() => a.write('../albums.json', {})); assert.throws(() => a.write('비.mp3', { lyrics: '가'.repeat(3001) }));
  assert.ok(a.has('비.jpg') && !a.has('메모.txt') && !a.has('.몰래.mp3') && !a.has('../albums.json'));
});

test('라디오는 계절이 다른 곡을 빼고, 어울리는 곡을 더 자주 고른다', async () => {
  const path = '../web/radio.js', { choose } = await import(path) as { choose: (t: unknown[], s: object, roll: number) => { file: string } };
  const t = [{ file: 'a', mood: '쓸쓸한', season: null }, { file: 'b', mood: '힘찬', season: null }, { file: 'c', mood: '쓸쓸한', season: '여름' }], n: Record<string, number> = {};
  for (let i = 0; i < 1000; i++) { const f = choose(t, { program: '잠들지 못하는 밤', season: '겨울', wet: false, last: null }, i / 1000).file; n[f] = (n[f] ?? 0) + 1; }
  assert.equal(n.c, undefined); assert.ok(n.a! > n.b! * 4);
  assert.equal(choose(t, { program: '방과 후', season: '겨울', wet: false, last: 'a' }, .5).file, 'b'); assert.equal(choose([t[2]], { program: '방과 후', season: '겨울', wet: false, last: 'c' }, .5).file, 'c');
});
