import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { weekday } from '../src/sim/time.ts';
import { Store } from '../src/store.ts';
import { kill, ready, start } from './server-process.ts';

const asked: string[] = [];
const fake = createServer(async (req, res) => {
  if (req.url === '/api/version') { res.end('{}'); return; }
  if (req.url === '/api/tags') { res.end(JSON.stringify({ models: [{ name: 'fake' }] })); return; }
  let body = ''; try { for await (const c of req) body += c; } catch { return; }
  if (!body) return;
  const { format, messages } = JSON.parse(body), props = format.properties;
  if (props.text && props.mood) asked.push(messages.at(-1).content);
  res.end(JSON.stringify({ message: { content: JSON.stringify(props.text && props.mood ? { text: '반가워요. 천천히 둘러보세요.', mood: '가까워짐', note: '바다를 보러 왔다고 했다' } : {}) }, eval_count: 1, eval_duration: 1e9, load_duration: 0 }));
});
fake.listen(0, '127.0.0.1'); after(() => fake.close());

const PORT = 4396, base = `http://127.0.0.1:${PORT}`;
/** fetch는 Host를 바꿀 수 없어 직접 보낸다 */
const raw = (headers: Record<string, string>, body: string, method = 'POST') => new Promise<number>((done, fail) => { const r = request({ host: '127.0.0.1', port: PORT, path: '/api/guest', method, headers }, (x) => { x.resume(); done(x.statusCode!); }); r.on('error', fail); r.end(body); });
const post = async (b: unknown) => { const r = await fetch(`${base}/api/guest`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { code: r.status, ...(await r.json() as { why?: string; seq?: number; heard?: boolean }) }; };

test('서버: 다른 사이트의 요청은 막고, 말을 걸면 대답이 기록되고, 음원은 폴더 안의 것만 내준다', { timeout: 90000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aonami-')), db = join(dir, 'g.db'), today = Math.floor((Date.now() / 1000 + 32400) / 86400), noon = (today - (weekday(today) === 3 ? 1 : 0)) * 86400 - 32400 + 12.5 * 3600; // 수아가 쉬는 수요일은 피한다
  mkdirSync(join(dir, 'music')); writeFileSync(join(dir, 'music', '파도 소리.mp3'), '0123456789'); writeFileSync(join(dir, 'music', 'note.txt'), 'x'); writeFileSync(join(dir, 'secret.mp3'), 'x');
  const p = await start({ AONAMI_DB: db, AONAMI_SEED: 'guest', AONAMI_EPOCH: String(noon - 3 * 86400), AONAMI_SHIFT_SEC: String(Math.floor(noon - Date.now() / 1000)), AONAMI_SPEED: '20', AONAMI_TICK_MS: '200', PORT: String(PORT), AONAMI_MODEL: 'fake', OLLAMA_URL: `http://127.0.0.1:${(fake.address() as AddressInfo).port}` });
  await ready(p);
  const J = { 'content-type': 'application/json' }, come = JSON.stringify({ do: 'come', name: '도둑' });
  assert.equal(await raw({ ...J, host: 'evil.example' }, come), 403);
  assert.equal(await raw({ ...J, host: `localhost:${PORT}`, origin: 'https://evil.example' }, come), 403);
  assert.equal(await raw({ 'content-type': 'text/plain', host: `localhost:${PORT}` }, come), 403);
  assert.equal(await raw({ ...J, host: `localhost:${PORT}` }, 'x'.repeat(9000)), 400);
  assert.equal(await raw({ ...J, host: `localhost:${PORT}` }, '[]'), 400);
  assert.equal(await raw({ ...J, host: `localhost:${PORT}` }, '', 'PUT'), 405);

  assert.equal((await post({ do: 'go', x: 20, y: 10 })).code, 409);
  assert.equal((await post({ do: 'come', name: '민준' })).code, 200);
  assert.equal((await post({ do: 'visit', to: 'cafe' })).code, 200);
  let said = { code: 0 } as Awaited<ReturnType<typeof post>>;
  for (let i = 0; i < 200 && said.code !== 200; i++) { await sleep(150); said = await post({ do: 'say', to: 'aoi', text: '안녕하세요, 바다를 보러 왔어요' }); }
  assert.equal(said.code, 200); assert.equal(said.heard, true);
  assert.equal((await post({ do: 'say', to: 'aoi', text: '가'.repeat(121) })).code, 409);
  let answered = false;
  for (let i = 0; i < 200 && !answered; i++) { await sleep(150); const [e] = await (await fetch(`${base}/api/events?seq=${said.seq}`)).json() as { writing: { body: { lines: { who: string; text: string }[] } } | null }[]; answered = e?.writing?.body.lines[1]?.text === '반가워요. 천천히 둘러보세요.'; }
  assert.ok(answered); assert.match(asked[0]!, /바다를 보러 왔어요/); assert.match(asked[0]!, /민준/);

  assert.deepEqual((await (await fetch(`${base}/api/music`)).json() as { tracks: { file: string }[] }).tracks.map((t) => t.file), ['파도 소리.mp3']);
  // 사무실, 카페, 음반점, 평행세계도 다른 사이트에서는 시킬 수 없다
  for (const path of ['office', 'cafe', 'music', 'parallel']) {
    const evil = await fetch(`${base}/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://evil.example' }, body: '{"text":"x","forget":true}' }), plain = await fetch(`${base}/api/${path}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"text":"x"}' });
    assert.deepEqual([evil.status, plain.status], [403, 403], path);
  }
  const part = await fetch(`${base}/music/${encodeURIComponent('파도 소리.mp3')}`, { headers: { range: 'bytes=2-4' } });
  assert.equal(part.status, 206); assert.equal(await part.text(), '234'); assert.equal(part.headers.get('content-range'), 'bytes 2-4/10');
  for (const x of ['note.txt', '..%2Fsecret.mp3', '%2e%2e%2fsecret.mp3', '%E0%A4%A']) assert.equal((await fetch(`${base}/music/${x}`)).status, 404, x);
  for (const x of ['economy', 'pictures', 'map', 'eco', 'paper']) assert.equal((await fetch(`${base}/api/${x}`)).status, 200, x);
  await kill(p, 'SIGTERM');
  const s = new Store(db); assert.ok(s.inputs('main').some((i) => i.kind === 'feel' && 'a' in i && i.a === 'you')); assert.ok(s.memories('main', 'aoi', 0).some((m) => JSON.stringify(m).includes('바다를 보러'))); s.close();
});
