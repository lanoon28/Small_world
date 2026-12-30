import { spawn, type ChildProcess } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { backupDay, listBackups, makeBackup } from './backup.ts';
import { machine, measure, Ops, type Sample } from './ops.ts';
import { BACKUPS, DB, HOME, LOG, MUSIC, PORT } from './paths.ts';
import { buildings, H, places, terrain, W, WILD_W } from './sim/map.ts';
import { Albums, MOODS, SEASONS, typeOf } from './albums.ts';
import { atlas } from './atlas.ts';
import { dashboard } from './dashboard.ts';
import { sheet } from './ground.ts';
import { LEAD, Rerun, TAIL, weave } from './saga.ts';
import { CONDITIONS, Lab, METRICS, type Condition } from './parallel.ts';
import { ASK_MAX, DESKS, Office, reason, SAY_MAX, type Desk } from './office.ts';
import { callGuest, clock, describe, kinNow, learnTown, tieOf } from './describe.ts';
import { dayBegins, publishAt } from './newspaper.ts';
import { recall, type Writing } from './mind/memory.ts';
import { Mind } from './mind/mind.ts';
import { OLLAMA } from './mind/ollama.ts';
import { applyInput, silence, type Input, type LoggedInput } from './sim/inputs.ts';
import { portrait, regionName, survey, view } from './sim/eco.ts';
import { ledger, vegPrice } from './sim/economy.ts';
import { acts, goodsAt, GOODS, nearby, refuse, type GuestInput } from './sim/guest.ts';
import { projectOf, projects } from './sim/town.ts';
import { GENES, geneName } from './sim/genes.ts';
import { RENT } from './sim/life.ts';
import { terms } from './sim/laws.ts';
import { whose } from './sim/woe.ts';
import { placeName as spotName, progress, savingFor } from './sim/will.ts';
import { byId } from './sim/residents.ts';
import { away, adults, ageOf, CREW, holder, info, self } from './sim/roles.ts';
import { DAY, HOUR, planDay, secondOfDay, sun } from './sim/time.ts';
import { dishOf } from './menu.ts';
import { advance, clone, createWorld, now, RULES_VERSION, upgrade, type Person, type World, type WorldEvent } from './sim/world.ts';
import { weatherName } from './sim/weather.ts';
import { Store } from './store.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const SAVE_EVERY = Number(process.env.AONAMI_SAVE_SEC ?? 30);
/** 빈 값이면 LLM 없이 규칙만으로 돌아간다 */
const MODEL = process.env.AONAMI_MODEL ?? 'gemma4:e4b-it-qat';
const MAIN = 'main';
/** 미리보기는 0.1초마다 이만큼(초) 진행한다. 누가 걷는 동안은 느려진다. */
const PREVIEW_IDLE = 60;
/** 지난 장면은 0.1초에 6초씩, 60배로 보여 준다 */
const SCENE_STEP = 6;
const PREVIEW_WALKING = 5;
const MAX_PREVIEWS = 4;
const RECENT = 60;

/** 시험용 마을을 다른 시각으로 돌려 볼 때만 쓴다 */
const SHIFT = Number(process.env.AONAMI_SHIFT_SEC ?? 0);
/** 시험할 때만 시간을 빠르게 돌린다 */
const SPEED = Number(process.env.AONAMI_SPEED ?? 0);
const TICK_MS = Number(process.env.AONAMI_TICK_MS ?? 0);
/** 고를 수 있는 배속. 30배면 현실의 하루에 마을은 한 달이 흐르고, 주민은 한 살을 먹는다 */
const PACES = [1, 10, 30, 60];
/** 현실의 real(밀리초)에 마을은 town(초)이었고, 그때부터 speed배로 흐른다. chosen은 화면에서 고른 배속 */
type Pace = { real: number; town: number; speed: number; chosen: number };
const PACE = `${HOME}/pace.json`;
function readPace(): Pace {
  const fresh = (chosen: number, speed = 1): Pace => ({ real: Date.now(), town: Date.now() / 1000 + SHIFT, speed, chosen });
  if (SPEED) return fresh(SPEED, SPEED);
  try { const p = JSON.parse(readFileSync(PACE, 'utf8')) as Pace; if ([p.real, p.town, p.speed, p.chosen].every(Number.isFinite) && p.speed >= 1) return p; } catch { /* 처음 켠 마을 */ }
  return fresh(Number(process.env.AONAMI_PACE ?? 30));
}
const pace = readPace();
const wall = () => Math.floor(pace.town + ((Date.now() - pace.real) / 1000) * pace.speed);
/** 주민 모드로 걷는 동안에는 현실과 같은 속도로 늦춘다. 시계는 뒤로 가지 않고 그 자리에서 빨라지거나 느려진다 */
function keepPace(): void {
  if (SPEED) { take({ kind: 'pace', speed: 1 }); return; }
  const speed = world.guest?.here ? 1 : pace.chosen;
  if (speed !== pace.speed) { const t = Date.now(); Object.assign(pace, { town: pace.town + ((t - pace.real) / 1000) * pace.speed, real: t, speed }); }
  take({ kind: 'pace', speed });
  const text = JSON.stringify(pace); if (text !== paced) { mkdirSync(HOME, { recursive: true }); writeFileSync(`${PACE}.tmp`, text); renameSync(`${PACE}.tmp`, PACE); paced = text; }
}
let paced = '';
/** Mac의 실제 시각. 가동 기록과 백업은 이쪽을 쓴다. */
const real = () => Math.floor(Date.now() / 1000);
/** 화면에 보내는 간격. 빨리 흐를 때는 걸음이 끊겨 보이지 않게 더 자주 보낸다 */
const beat = (): number => TICK_MS || (pace.speed > 1 ? 250 : 1000);
const paceNow = () => ({ speed: pace.speed, chosen: pace.chosen, list: PACES });
const lab = new Lab(`${HOME}/parallel`);
const albums = new Albums(MUSIC, `${HOME}/albums.json`);
const office = new Office(HOME, MODEL, townFacts);

let world: World;
let store: Store;
let unsaved: WorldEvent[] = [];
let pending: LoggedInput[] = [];
/** 아직 화면에 보내지 않은 사건과 글 */
let fresh: WorldEvent[] = [];
let written: Writing[] = [];
let recent: WorldEvent[] = [];
let mind: Mind | null = null;
let ollama: ChildProcess | null = null;
let lastSave = 0, lastTown = 0;
const viewers = new Set<ServerResponse>();
let previews = 0;
let ops: Ops;
let sample: Sample | null = null;
let backupFailed: { at: number; message: string } | null = null;
let ollamaTried = 0;

function save(writing: Writing | null = null): void {
  store.save(MAIN, world, unsaved, pending, writing);
  unsaved = []; pending = [];
  lastSave = real(); lastTown = now(world);
  store.publish(MAIN, world);
  ops.beat(real());
}

/** 현실 시각까지 마을을 따라잡는다. 꺼져 있던 동안의 하루도 여기서 살아진다. */
function catchUp(): void {
  let behind = wall() - now(world);
  // 한꺼번에 따라잡는 동안에는 물어볼 수 없으니 규칙이 정한다
  if (behind > 60 * pace.speed) take({ kind: 'mind', on: false });
  while (behind > 0) {
    const n = Math.min(behind, DAY);
    advance(world, n, keep);
    behind -= n;
    if (n === DAY) save();
  }
}

/** 하루에도 수십 번 일어나는 자연의 일은 처음 화면의 기록에서 뺀다 */
/** 지금 겪고 있는 시련. 아직 아무도 모르는 병은 보내지 않는다 */
function woeNow(w: World) {
  const x = w.woe, g = x.plague?.known ? x.plague : null, name = (id: string) => (id === 'home' ? '청사포' : w.land.found.find((r) => r.id === id)?.name ?? '');
  return { plague: g && { name: g.name, ill: Object.values(g.carry).filter((y) => y.down).length, dead: g.dead }, blight: x.blight?.name ?? null, fire: x.fire && { place: x.fire.place, name: whose(w, x.fire.place) }, burnt: x.burnt.map((b) => b.id), feuds: x.feuds.filter((f) => f.open).map((f) => [name(f.a), name(f.b)]) };
}
/** 매주 되풀이되는 살림의 일. 대시보드의 큰일에서는 뺀다 */
const ROUTINE = new Set(['doled', 'taxed', 'price', 'menu']);
const HUSH = new Set(['born', 'died', 'census', 'market', 'ballot']);
const loud = (e: WorldEvent) => !HUSH.has(e.type);
function keep(e: WorldEvent): void {
  unsaved.push(e); fresh.push(e);
  if (loud(e)) recent = [...recent, e].slice(-RECENT);
}

/** 밖에서 온 입력을 지금 시각에 적용하고, 다시 만들 수 있게 적어 둔다 */
function take(input: Input): void {
  if (applyInput(world, input, keep)) pending.push({ ...input, tick: world.tick });
}

/** 하루 한 번, 새벽 4시가 지나면 백업한다. 꺼져 있었다면 켜진 뒤에 한다. */
function backUp(): void {
  const t = real();
  if (backupFailed && t - backupFailed.at < 3600) return;
  if (listBackups(BACKUPS)[0]?.name === `aonami-${backupDay(t)}.db`) return;
  try {
    save();
    const b = makeBackup(store, BACKUPS, t);
    backupFailed = null;
    console.log(`백업 완료: ${b.name}`);
  } catch (e) {
    backupFailed = { at: t, message: (e as Error).message };
    console.error(`백업 실패: ${backupFailed.message}`);
  }
}

/** 마을이 켜져 있는 동안 Mac이 저절로 잠들지 않게 한다. 화면은 꺼져도 된다. 서버가 끝나면 함께 풀린다. */
function stayAwake(): void {
  if (process.env.AONAMI_AWAKE === '0' || process.platform !== 'darwin') return;
  const c = spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' });
  c.on('error', (e) => console.error(`잠자기 방지 실패: ${e.message}`));
  c.on('exit', () => setTimeout(stayAwake, 60_000));
}

/** 꺼져 있으면 Ollama를 함께 켜고, 마을을 끌 때 함께 끈다 */
async function startOllama(): Promise<void> {
  if (ollama || Date.now() - ollamaTried < 30_000) return;
  ollamaTried = Date.now();
  const binary = process.env.AONAMI_OLLAMA ?? `${homedir()}/.local/ollama/ollama`;
  const answers = await fetch(`${OLLAMA}/api/version`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
  if (answers || !existsSync(binary)) return;
  ollama = spawn(binary, ['serve'], {
    stdio: 'ignore',
    env: { ...process.env, OLLAMA_HOST: new URL(OLLAMA).host, OLLAMA_NO_CLOUD: '1', OLLAMA_MAX_LOADED_MODELS: '1', OLLAMA_NUM_PARALLEL: '1' },
  });
  ollama.on('error', (e) => { console.error(`Ollama를 켜지 못함: ${e.message}`); ollama = null; });
  ollama.on('exit', () => { ollama = null; });
}

async function think(): Promise<void> {
  let worked = false;
  try {
    if (!mind!.status.on) await startOllama();
    worked = await mind!.step();
    if (mind!.status.on) void office.work(); // 꺼지기 전에 맡아 둔 일
  } catch (e) { console.error(e); }
  setTimeout(think, worked ? 200 : pace.speed > 1 ? 500 : 2000);
}

function positionOf(p: Person, t: number): [number, number] {
  if (!p.stepEnd) return [p.x, p.y];
  const f = Math.min(1, (t - p.stepStart) / (p.stepEnd - p.stepStart));
  return [p.x + (p.nx - p.x) * f, p.y + (p.ny - p.y) * f];
}

/** 화면에 보낼 때 한 줄 설명을 붙인다 */
const told = (e: WorldEvent) => ({ ...e, text: describe(e), ...(e.type === 'census' ? { data: null } : {}) });
/** 자연은 한 시간에 한 번 바뀌므로 그때만 보낸다 */
const hourOf = (w: World) => Math.floor(now(w) / HOUR);
const scene = (w: World) => ({ eco: view(w, now(w)) });
let drawn = -1;

const frameOf = (e: WorldEvent) => ({ at: e.at, ...e.data });
let future: { hour: number; days: number; result: Promise<WorldEvent[]> } | null = null;
/** 지금 자연을 복제해 앞날을 내다본다. 같은 시간 안에는 다시 계산하지 않는다. */
function lookAhead(days: number): Promise<WorldEvent[]> {
  if (future && future.hour === hourOf(world) && future.days === days) return future.result;
  const result = new Promise<WorldEvent[]>((done, fail) => {
    const worker = new Worker(new URL('./eco-future.ts', import.meta.url), { workerData: { world: clone(world), days } });
    worker.once('message', done); worker.once('error', fail);
  });
  future = { hour: hourOf(world), days, result };
  result.catch(() => { future = null; });
  return result;
}
/** 저장된 사건에는 LLM이 쓴 글도 붙인다 */
function withWritings(events: WorldEvent[]) {
  const by = new Map(store.writingsFor(MAIN, events.map((e) => e.seq)).map((w) => [w.seq, w]));
  return events.map((e) => ({ ...told(e), writing: by.get(e.seq) ?? null }));
}

function frame(w: World, events: WorldEvent[]) {
  const t = now(w);
  learnTown(w); // 새로 태어난 사람과 바뀐 이름을 먼저 익힌다
  return {
    t, sun: sun(t), events: events.map(told), weather: { kind: w.weather.kind, temp: w.weather.temp }, seq: w.eventSeq,
    people: w.people.map((p) => {
      const [x, y] = positionOf(p, t), who = info(w, p.id), wish = savingFor(w, p), aim = w.will.goals[p.id], r = self(w, p.id);
      return {
        id: p.id, name: who.name, color: who.color, hair: who.hair, age: ageOf(w, p.id), kin: kinNow(p.id), ill: w.kin.ill[p.id] ? (w.kin.ill[p.id]!.grave ? '크게 앓고 있음' : '몸살을 앓고 있음') : '', job: r.job, home: r.home, x, y, goal: p.goal, place: p.place, kind: p.action?.kind ?? 'wait',
        activity: p.action?.activity ?? '생각 중', reason: p.action?.reason ?? '', pondering: p.action?.pondering ?? false, until: p.action?.until ?? null,
        away: away(w, p.id), inside: away(w, p.id) || !p.goal && places[p.place]?.building !== undefined && p.action?.stops === 0,
        money: p.money, rent: RENT, needs: [p.hunger, p.fatigue, p.boredom, p.lonely].map(Math.round), wish,
        aim: aim ? { text: aim.text, why: aim.why, how: `${spotName(aim.place)}에서 ${aim.act}`, kind: aim.kind, at: aim.at, state: progress(w, p.id), helpers: aim.helpers } : null,
        past: (w.will.ended[p.id] ?? []).slice(-4).reverse(), skills: w.will.skills[p.id] ?? [],
        debts: w.will.debts.filter((x) => x.from === p.id || x.to === p.id).map((x) => ({ with: x.from === p.id ? x.to : x.from, mine: x.to === p.id, amount: x.amount, due: x.due })),
        friends: Object.entries(w.bonds).filter(([k]) => k.split('|').includes(p.id)).sort((a, b) => b[1] - a[1]).slice(0, 4)
          .map(([k, bond]) => ({ id: k.split('|').find((x) => x !== p.id)!, bond })).map((f) => ({ ...f, tie: tieOf(p.id, f.id) })),
        dates: w.appointments.filter((a) => a.a === p.id || a.b === p.id).sort((a, b) => a.at - b.at)
          .map((a) => ({ with: a.a === p.id ? a.b : a.a, place: a.place, at: a.at })),
      };
    }),
    town: { built: Object.keys(w.town.built), things: w.laws.things.slice(-12).map((x) => ({ place: x.place, title: x.title })), plan: w.town.plan && { id: w.town.plan.id, name: projectOf(w.town.plan.id).name, state: w.town.plan.state, hours: w.town.plan.hours, of: projectOf(w.town.plan.id).hours, cost: projectOf(w.town.plan.id).cost, votes: w.town.plan.votes }, purse: w.market.till.town, gone: w.town.gone, going: Object.keys(w.town.going), poll: w.town.poll && { votes: w.town.poll.votes, left: adults(w).length - Object.keys(w.town.poll.votes).length } },
    shop: { shut: w.market.shut, keeper: { cafe: holder(w, CREW.cafe), bakery: holder(w, CREW.bakery) }, short: w.market.short, price: vegPrice(w.market), menu: w.market.menu, dish: { cafe: dishOf('cafe', now(w)), bakery: dishOf('bakery', now(w)) }, cut: { cafe: w.market.cut.cafe.level, bakery: w.market.cut.bakery.level }, field: Math.round(w.market.crop.reduce((a, b) => a + b, 0) / w.market.crop.length / 10) },
    woe: woeNow(w),
    guest: visitor(w, t),
  };
}
/** 화면 앞의 사람과, 지금 할 수 있는 일 */
function visitor(w: World, t: number) {
  const g = w.guest;
  if (!g) return null;
  const f = g.stepEnd ? Math.min(1, (t - g.stepStart) / (g.stepEnd - g.stepStart)) : 0;
  return {
    here: g.here, leaving: g.leaving, name: g.name, x: g.x + (g.nx - g.x) * f, y: g.y + (g.ny - g.y) * f, moving: g.goal !== null, to: g.to, place: g.place,
    inside: g.goal === null && g.place !== null && places[g.place]!.building !== undefined, act: g.act && { ...g.act, label: acts(w, t).find((a) => a.id === g.act!.id)?.label ?? '하던 일' },
    money: g.money, bag: g.bag, home: g.home, acts: acts(w, t), goods: goodsAt(g).filter((x) => !g.home.includes(x.id)), near: w.people.filter((p) => nearby(w, p.id)).map((p) => p.id),
  };
}

/** 받아 가지 않는 화면은 끊는다. 다시 보면 브라우저가 알아서 새로 연결한다. */
const send = (res: ServerResponse, data: unknown) => {
  if (res.writableLength > 4e6) { res.destroy(); return; }
  res.write(`data: ${JSON.stringify(data)}\n\n`);
};

function stream(req: IncomingMessage, res: ServerResponse, preview: boolean): void {
  if (preview && previews >= MAX_PREVIEWS) { res.writeHead(503).end('미리보기가 너무 많습니다.'); return; }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
  if (!preview) {
    send(res, { ...frame(world, recent), ...scene(world), events: withWritings(recent), mind: mind?.status ?? null, pace: paceNow(), interval: beat() });
    viewers.add(res);
    res.on('close', () => viewers.delete(res));
    return;
  }
  // 미리보기: 메모리에서만 복제본을 빠르게 돌린다. 원래 마을과 DB는 건드리지 않는다.
  previews++;
  const copy = silence(clone(world));
  const s = secondOfDay(now(copy));
  const morning = 6.5 * HOUR;
  if (s < morning || s > 21 * HOUR) advance(copy, (morning - s + DAY) % DAY);
  const interval = 100;
  send(res, { ...frame(copy, []), ...scene(copy), interval });
  let hour = hourOf(copy);
  const timer = setInterval(() => {
    const events: WorldEvent[] = [];
    const walking = () => copy.people.some((p) => p.goal);
    const ticks = walking() ? PREVIEW_WALKING : PREVIEW_IDLE;
    for (let i = 0; i < ticks; i++) {
      advance(copy, 1, (e) => events.push(e));
      if (ticks > PREVIEW_WALKING && walking()) break;
    }
    const changed = hourOf(copy) !== hour; hour = hourOf(copy);
    send(res, { ...frame(copy, events), ...(changed ? scene(copy) : {}), interval });
  }, interval);
  res.on('close', () => { clearInterval(timer); previews--; });
}

/** 지난 장면: 그 전의 저장본에서 입력 기록대로 다시 살아, 그 일이 일어나는 앞뒤를 보여 준다. 끝나면 end를 보낸다 */
async function again(res: ServerResponse, seq: number | null): Promise<void> {
  const target = seq === null ? undefined : store.eventsBySeq(MAIN, [seq])[0];
  if (!target) { res.writeHead(404).end(); return; }
  if (previews >= MAX_PREVIEWS) { res.writeHead(503).end('미리보기가 너무 많습니다.'); return; }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
  let alive = true, timer: ReturnType<typeof setInterval> | undefined;
  previews++; res.on('close', () => { alive = false; clearInterval(timer); previews--; });
  const saved = places[target.place] ? store.before(MAIN, target.at - LEAD - world.epoch) : null;
  const run = saved && target.at - saved.epoch - saved.tick < 40 * DAY ? new Rerun(saved, store.inputs(MAIN), target) : null;
  if (!run || !await run.rewind(() => alive)) { if (alive) { send(res, { lost: true }); res.end(); } return; }
  const interval = 100; let hour = hourOf(run.w);
  send(res, { ...frame(run.w, []), ...scene(run.w), interval });
  timer = setInterval(() => {
    const events: WorldEvent[] = []; run.to(now(run.w) + SCENE_STEP, (e) => events.push(e));
    const changed = hourOf(run.w) !== hour; hour = hourOf(run.w);
    send(res, { ...frame(run.w, events), ...(changed ? scene(run.w) : {}), said: store.writingsFor(MAIN, events.filter((e) => e.type === 'talk').map((e) => e.seq)), interval });
    if (now(run.w) >= target.at + TAIL) { clearInterval(timer); send(res, { end: true }); res.end(); }
  }, interval);
}

const files: Record<string, [string, string]> = {
  '/': ['web/index.html', 'text/html; charset=utf-8'],
  '/style.css': ['web/style.css', 'text/css; charset=utf-8'],
  '/client.js': ['web/client.js', 'text/javascript; charset=utf-8'],
  ...Object.fromEntries(['eco', 'economy', 'atlas', 'far', 'earth', 'rail', 'parallel', 'office', 'records', 'words', 'laws', 'art', 'radio', 'visit', 'saga', 'board'].map((n): [string, [string, string]] => [`/${n}.js`, [`web/${n}.js`, 'text/javascript; charset=utf-8']])),
  '/pixi.mjs': ['node_modules/pixi.js/dist/pixi.min.mjs', 'text/javascript; charset=utf-8'],
};

/** 이 컴퓨터의 마을 화면에서 온 요청인지. 다른 사이트가 몰래 보내는 요청을 막는다. */
const hosts = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
function fromHere(req: IncomingMessage): boolean {
  const { host, origin } = req.headers;
  return hosts.includes(host ?? '') && (origin === undefined || hosts.some((h) => origin === `http://${h}`)) && (req.headers['content-type'] ?? '').startsWith('application/json');
}
async function body(req: IncomingMessage, max = 4000): Promise<Record<string, unknown> | null> {
  let text = '';
  for await (const chunk of req) { text += chunk; if (text.length > max) return null; }
  try { const x = JSON.parse(text) as unknown; return x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : null; } catch { return null; }
}
/** 지금 마을을 복제해 평행세계 실험을 시작한다 */
async function experiment(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const answer = (code: number, data: unknown) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(data)); };
  if (!fromHere(req)) { answer(403, { why: '마을 화면에서만 할 수 있다' }); return; }
  const b = await body(req), list = Array.isArray(b?.conditions) ? b.conditions.filter((c): c is Condition => typeof c === 'string' && c !== 'natural' && Object.hasOwn(CONDITIONS, c)) : [];
  if (!b || ![365, 1095, 3650].includes(Number(b.days)) || !list.length) { answer(400, { why: '기간과 조건을 골라야 한다' }); return; }
  if (lab.busy) { answer(409, { why: '이미 돌고 있는 실험이 있다' }); return; }
  catchUp();
  answer(200, { id: lab.start(clone(world), real(), Number(b.days), list, 5).id });
}
/** 조사 책상에 건네는 마을 기록. 물음에 나온 이름이 있으면 그 사람의 일도 함께 */
function townFacts(ask: string): string {
  learnTown(world);
  const day = (t: number) => { const d = new Date((t + 32400) * 1000); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${clock(t)}`; };
  const named = world.people.filter((p) => ask.includes(info(world, p.id).name.split(' ').at(-1)!)).slice(0, 3).flatMap((p) => store.eventsOf(MAIN, p.id, now(world) - 3 * DAY).filter((e) => loud(e) && e.type !== 'depart').slice(-14));
  const all = new Map([...store.townNews(MAIN, 30), ...store.natureNews(MAIN, 6), ...named].map((e) => [e.seq, e])), lines: string[] = [`지금은 ${day(now(world))}, 주민은 ${world.people.map((p) => info(world, p.id).name).join(', ')}이다.`];
  let room = 2400; for (const e of [...all.values()].sort((a, b) => b.at - a.at)) { const l = `- ${day(e.at)} ${describe(e)}`; if ((room -= l.length) < 0) break; lines.push(l); }
  return lines.join('\n');
}
/** 맥의 집, 카페, 음반점에서 하는 일. 마을 기록은 건드리지 않는다 */
async function errand(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
  const answer = (code: number, data: unknown) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(data)); };
  if (!fromHere(req)) { answer(403, { why: '마을 화면에서만 할 수 있다' }); return; }
  const b = await body(req, 12000), text = typeof b?.text === 'string' ? b.text.trim() : '';
  if (!b) { answer(400, { why: '너무 길거나 알 수 없는 내용이다' }); return; }
  try {
    if (path === '/api/pace') { const n = Number(b.speed); if (!PACES.includes(n)) { answer(400, { why: '고를 수 없는 배속이다' }); return; } catchUp(); pace.chosen = n; keepPace(); answer(200, paceNow()); return; }
    if (path === '/api/music') { answer(200, albums.write(String(b.file), b)); return; }
    if (path === '/api/office') {
      if (b.stop !== undefined) { office.stop(Number(b.stop)); answer(200, {}); return; }
      if (b.retry !== undefined) { office.retry(Number(b.retry)); answer(200, {}); return; }
      if (!Object.hasOwn(DESKS, String(b.desk)) || !text || text.length > ASK_MAX) { answer(400, { why: `맡길 일을 ${ASK_MAX}자 안으로 적어야 한다` }); return; }
      if (MODEL) await startOllama();
      answer(200, { id: office.add(b.desk as Desk, text).id }); return;
    }
    if (b.forget === true) { office.forget(); answer(200, {}); return; }
    if (!text || text.length > SAY_MAX) { answer(400, { why: `한 번에 ${SAY_MAX}자까지 말할 수 있다` }); return; }
    const t = now(world), d = new Date((t + 32400) * 1000), cut = new AbortController(); res.on('close', () => cut.abort());
    const scene = `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일 ${clock(t)}(마을 시각이고 현실보다 ${pace.speed}배로 흐른다. 현실은 ${new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')}), 마을 날씨는 ${weatherName[world.weather.kind]}, ${world.weather.temp}도`;
    await office.talk(text, scene, (s) => { if (!res.headersSent) res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); res.write(s); }, cut.signal);
    res.end();
  } catch (e) { if (res.headersSent) res.destroy(); else answer(409, { why: reason(e) }); }
}
/** 주민 모드의 행동 하나 */
async function visit(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const answer = (code: number, data: unknown) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(data)); };
  if (!fromHere(req)) { answer(403, { why: '마을 화면에서만 할 수 있다' }); return; }
  const b = await body(req);
  if (!b || !['come', 'leave', 'go', 'visit', 'act', 'buy', 'give', 'say'].includes(String(b.do))) { answer(400, { why: '알 수 없는 행동' }); return; }
  const word = (k: string) => (typeof b[k] === 'string' ? { [k]: b[k] } : {}), num = (k: string) => (typeof b[k] === 'number' ? { [k]: b[k] } : {});
  const input = { kind: 'guest', do: b.do, ...word('name'), ...word('id'), ...word('to'), ...num('x'), ...num('y') } as GuestInput;
  const said = typeof b.text === 'string' ? b.text.replace(/[\p{Cc}\s]+/gu, ' ').trim() : '';
  if (input.do === 'say' && (!said || said.length > 120)) { answer(409, { why: '한 번에 120자까지 말할 수 있다' }); return; }
  catchUp();
  const why = refuse(world, input, now(world));
  if (why) { answer(409, { why }); return; }
  take(input);
  if (input.do === 'come') callGuest(world.guest!.name);
  const seq = world.eventSeq, on = mind?.status.on ?? false;
  save();
  if (input.do === 'say' && on) mind!.hear(seq, said);
  answer(200, { seq, heard: on });
}

function play(req: IncomingMessage, res: ServerResponse, name: string): void {
  if (!albums.has(name)) { res.writeHead(404).end(); return; }
  const path = `${MUSIC}/${name}`, { size } = statSync(path), m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  const from = m ? Number(m[1]) : 0, to = m?.[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  if (from > to) { res.writeHead(416, { 'content-range': `bytes */${size}` }).end(); return; }
  res.writeHead(m ? 206 : 200, { 'content-type': typeOf(name)!, 'accept-ranges': 'bytes', 'content-length': to - from + 1, ...(m ? { 'content-range': `bytes ${from}-${to}/${size}` } : {}) });
  createReadStream(path, { start: from, end: to }).on('error', () => res.destroy()).pipe(res);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'POST' && url.pathname === '/api/guest') { await visit(req, res).catch((e) => { console.error(e); res.destroy(); }); return; }
  if (req.method === 'POST' && url.pathname === '/api/parallel') { await experiment(req, res).catch((e) => { console.error(e); res.destroy(); }); return; }
  if (req.method === 'POST' && ['/api/office', '/api/cafe', '/api/music', '/api/pace'].includes(url.pathname)) { await errand(req, res, url.pathname).catch((e) => { console.error(e); res.destroy(); }); return; }
  if (req.method !== 'GET') { res.writeHead(405).end(); return; }
  if (url.pathname === '/api/map') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      W, H, wild: WILD_W, terrain, buildings, places, goods: GOODS, projects: Object.fromEntries(projects.map((p) => [p.id, p.name])),
      // 아직 오지 않은 사람도 이름표는 미리 보낸다. 화면에는 마을에 온 사람만 나온다.
      residents: [...Object.values(byId), ...Object.values(world.kin.folk)].map(({ id, name, job, home, color, hair }) => ({ id, name, job, home, color, hair })),
    }));
    return;
  }
  const number = (key: string): number | null => (/^\d+$/.test(url.searchParams.get(key) ?? '') ? Number(url.searchParams.get(key)) : null);
  const json = (data: unknown) => { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(data)); };
  if (url.pathname === '/api/health') {
    const list = listBackups(BACKUPS);
    json({
      ...ops.report(real()), sample, machine: machine(), mind: mind?.status ?? null, behind: Math.round((wall() - now(world)) / pace.speed), managed: process.env.AONAMI_MANAGED === '1',
      backup: { last: list[0] ?? null, count: list.length, size: list.reduce((n, b) => n + b.size, 0), failed: backupFailed },
      town: { tick: world.tick, events: world.eventSeq, size: statSync(DB).size },
    });
    return;
  }
  learnTown(world);
  if (url.pathname.startsWith('/api/') && url.pathname !== '/api/stream' && unsaved.length) save(); // 방금 일어난 일까지 보이게
  if (url.pathname === '/api/paper') { json(store.paper(MAIN, number('day'))); return; }
  if (url.pathname === '/api/person') {
    json(withWritings(store.eventsOf(MAIN, url.searchParams.get('id') ?? '', dayBegins(planDay(now(world))))));
    return;
  }
  if (url.pathname === '/api/mind') {
    const id = url.searchParams.get('id') ?? '', t = now(world);
    json({ diaries: store.diaries(MAIN, id, 14), memories: recall(store.memories(MAIN, id, t - 120 * DAY), t, null, 8) });
    return;
  }
  if (url.pathname === '/api/economy') {
    json({ days: [...store.ledgers(MAIN, 400).map((e) => ({ at: e.at, ...e.data })), { at: now(world), ...ledger(world), live: true }], news: store.townNews(MAIN, 40).map(told), ballots: store.ballots(MAIN, 40).map(told), money: adults(world).map((p) => ({ id: p.id, money: p.money })) });
    return;
  }
  if (url.pathname === '/api/dashboard') {
    const t = now(world), days = [...store.ledgers(MAIN, 400).map((e) => ({ at: e.at, ...e.data })), { at: t, ...ledger(world), live: true }];
    json(dashboard(world, days, store.censuses(MAIN, 400), store.townNews(MAIN, 120).filter((e) => !ROUTINE.has(e.type)).slice(0, 14).map(told), { now: store.moods(MAIN, t - 30 * DAY, t), before: store.moods(MAIN, t - 60 * DAY, t - 30 * DAY) }));
    return;
  }
  if (url.pathname === '/api/laws') {
    const k = world.laws, m = k.motion, full = (seq: number) => store.lawVotes(MAIN, seq).map((e) => ({ who: e.actor, vote: e.data!.vote, reason: e.data!.thought ? e.reason : '' }));
    json({
      list: k.list.map((l) => ({ title: l.title, why: l.why, by: l.by, at: l.at, yes: l.yes, no: l.no, terms: terms(l.effect), votes: full(store.eventsBySeq(MAIN, [l.seq])[0]?.cause ?? -1) })).reverse(),
      motion: m && { title: m.title, why: m.why, by: m.by, terms: terms(m.effect), repeal: m.repeal !== null, asked: m.asked, left: world.questions.filter((q) => q.kind === 'assent' && !q.done).length, votes: full(m.seq) },
      past: [...k.past].reverse(), things: k.things.map((x) => ({ ...x, placeName: spotName(x.place) })).reverse(),
    });
    return;
  }
  if (url.pathname === '/api/parallel') {
    const id = url.searchParams.get('id');
    if (id === null) { json({ conditions: CONDITIONS, metrics: METRICS, speed: 170, list: lab.list() }); return; }
    const x = lab.get(id); if (x) json(x); else res.writeHead(404).end();
    return;
  }
  if (url.pathname === '/api/rumors') { json({ parties: world.will.parties.map((x) => ({ ...x, placeName: spotName(x.place) })), works: world.will.works.slice(-30).reverse(), list: world.will.rumors.filter((r) => Object.keys(r.heard).length).reverse().map((r) => ({ ...r, truth: r.origin === null ? null : store.eventsBySeq(MAIN, [r.origin]).map(told)[0] ?? null })) }); return; }
  if (url.pathname === '/api/ground') { // 찾아낸 곳의 땅만 보낸다
    const id = url.searchParams.get('id'), r = id === 'home' ? { x: 0, y: 0 } : world.land.found.find((x) => x.id === id);
    if (r) json(sheet(world.seed, r.x, r.y)); else res.writeHead(404).end();
    return;
  }
  if (url.pathname === '/api/land') { json(atlas(world, (r) => store.landNews(MAIN, r, 30).map(told), (seq) => store.eventsBySeq(MAIN, [seq])[0])); return; }
  if (url.pathname === '/api/pictures') {
    const who = url.searchParams.get('who');
    json(store.pictures(MAIN, who !== null && (Object.hasOwn(byId, who) || Object.hasOwn(world.kin.folk, who)) ? who : null, 40).map(told));
    return;
  }
  if (url.pathname === '/api/music') { json({ folder: MUSIC, moods: MOODS, seasons: SEASONS, tracks: albums.list() }); return; }
  if (['/api/office', '/api/cafe'].includes(url.pathname) && !hosts.includes(req.headers.host ?? '')) { res.writeHead(403).end(); return; } // 사적인 글이라 다른 이름으로 온 요청에는 내주지 않는다
  if (url.pathname === '/api/office') { json({ folder: office.folder, max: ASK_MAX, on: Boolean(MODEL), desks: Object.fromEntries(Object.entries(DESKS).map(([k, { name, what, hint }]) => [k, { name, what, hint }])), jobs: office.jobs.slice().reverse() }); return; }
  if (url.pathname === '/api/cafe') { json({ on: Boolean(MODEL), max: SAY_MAX, said: office.said.slice(-60) }); return; }
  if (url.pathname === '/api/chronicle') { json(store.chronicle(MAIN).map(told)); return; }
  if (url.pathname.startsWith('/music/')) {
    let name = ''; try { name = decodeURIComponent(url.pathname.slice(7)); } catch { /* 깨진 주소 */ }
    play(req, res, name); return;
  }
  if (url.pathname === '/api/eco') {
    const t = now(world);
    json({ frames: [...store.censuses(MAIN, 400).map(frameOf), { at: t, ...survey(world.eco) }], news: store.natureNews(MAIN, 30).map(told), genes: GENES.map((g) => geneName[g]), regions: regionName });
    return;
  }
  if (url.pathname === '/api/eco/future') {
    try {
      const events = await lookAhead(365);
      json({ frames: events.filter((e) => e.type === 'census').map(frameOf), news: events.filter(loud).filter((e) => e.type !== 'weather').map(told).reverse() });
    } catch (e) { console.error(e); res.writeHead(500).end(); }
    return;
  }
  if (url.pathname === '/api/animal') {
    const id = url.searchParams.get('id') ?? '', life = store.lifeOf(MAIN, id);
    const dead = new Set(store.eventsByActors(MAIN, 'died', [...life.children.map((e) => e.actor), ...(life.born ? [life.born.other!, String(life.born.data!.dad)] : [])]).map((e) => e.actor));
    json({ now: portrait(world, id), born: life.born && told(life.born), died: life.died && told(life.died), children: life.children.map((e) => ({ id: e.actor, text: e.activity, dead: dead.has(e.actor) })), dead: [...dead], genes: GENES.map((g) => geneName[g]) });
    return;
  }
  if (url.pathname === '/api/events') {
    const seqs = (url.searchParams.get('seq') ?? '').split(',').map(Number).filter(Number.isSafeInteger).slice(0, 200);
    json(withWritings(store.eventsBySeq(MAIN, seqs)));
    return;
  }
  if (url.pathname === '/api/why') {
    // 원인을 거슬러 올라가고, 이 일이 무엇으로 이어졌는지도 찾는다
    const chain: WorldEvent[] = [];
    for (let seq = number('seq'); seq !== null && chain.length < 12;) {
      const e: WorldEvent | undefined = store.eventsBySeq(MAIN, [seq])[0];
      if (!e) break;
      chain.push(e); seq = e.cause;
    }
    json({ chain: withWritings(chain), effects: chain[0] ? store.effectsOf(MAIN, chain[0].seq).map(told) : [] });
    return;
  }
  if (url.pathname === '/api/saga') {
    learnTown(world);
    const t = now(world), since = Math.max(world.epoch, Math.min(t, number('since') ?? 0), t - 400 * DAY);
    const list = weave({ between: (a, b, k) => store.eventsLike(MAIN, a, b, k), bySeq: (x) => store.eventsBySeq(MAIN, x) }, since, t, 8);
    json({ since, until: t, list: list.map((s) => ({ ...s, tale: store.tale(MAIN, s.id) })) });
    return;
  }
  if (url.pathname === '/api/stream' && url.searchParams.get('mode') === 'scene') { void again(res, number('seq')).catch((e) => { console.error(e); res.destroy(); }); return; }
  if (url.pathname === '/api/stream') {
    stream(req, res, url.searchParams.get('mode') === 'preview');
    return;
  }
  const file = files[url.pathname];
  if (!file) { res.writeHead(404).end('없는 페이지'); return; }
  res.writeHead(200, { 'content-type': file[1], 'cache-control': 'no-cache' });
  createReadStream(root + file[0]).pipe(res);
});

server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `포트 ${PORT}이 사용 중입니다. 마을 서버가 이미 켜져 있는지 확인하세요.` : e);
  process.exit(1);
});

// 포트를 먼저 잡는다. 서버 두 개가 같은 마을을 동시에 진행하는 일을 막는다.
server.listen(PORT, '127.0.0.1', () => {
  try { if (statSync(LOG).size > 5e6) truncateSync(LOG); } catch { /* 로그 파일 없이 켠 경우 */ }
  ops = new Ops(`${dirname(DB)}/ops.db`);
  ops.begin(real());
  store = new Store(DB);
  const saved = store.load(MAIN);
  if (saved) {
    store.rewindTo(MAIN, saved);
    if (saved.rules !== RULES_VERSION) {
      const path = `${DB}.rules${saved.rules}-${wall()}.bak`;
      store.backup(path);
      console.log(`규칙이 바뀌어 마을을 옮깁니다. 이전 기록: ${path}`);
    }
    world = upgrade(saved, (e) => { unsaved.push(e); });
    if (unsaved.length || saved.rules !== RULES_VERSION) save();
    recent = store.events(MAIN, RECENT * 8).filter(loud).slice(0, RECENT).reverse();
  } else {
    world = createWorld(process.env.AONAMI_SEED ?? 'aonami', Number(process.env.AONAMI_EPOCH ?? wall()));
    store.create(MAIN, world);
  }
  callGuest(world.guest?.name);
  mkdirSync(MUSIC, { recursive: true });
  const before = world.tick;
  catchUp(); keepPace();
  save();
  console.log(`${saved ? '이어서 시작' : '새 마을'}: ${world.tick - before}초를 따라잡았습니다.`);
  if (MODEL) {
    mind = new Mind({ id: MAIN, store, world: () => world, commit(input, writing) { catchUp(); if (input) take(input); if (writing) written.push(writing); save(writing); } }, MODEL);
    void think();
  } else take({ kind: 'mind', on: false });
  fresh = [];
  console.log(`청사포 → http://localhost:${PORT}`);

  stayAwake();
  // 15초마다 재고, 5분마다 그 사이의 가장 큰 값을 적는다. 모델은 잠깐만 올라오므로 순간값만 적으면 놓친다.
  let top: Sample | null = null;
  const look = async () => {
    const s = sample = await measure(real(), dirname(DB));
    top = { ...s, server: Math.max(s.server, top?.server ?? 0), model: Math.max(s.model, top?.model ?? 0), used: Math.max(s.used, top?.used ?? 0), load: Math.max(s.load, top?.load ?? 0) };
  };
  void look().catch(console.error);
  setInterval(() => void look().catch(console.error), 15_000);
  setInterval(() => { if (top) ops.record(top); top = null; }, 300_000);
  setTimeout(backUp, 20_000);
  setInterval(backUp, 60_000);

  const step = () => {
    setTimeout(step, beat());
    ops.tick(real());
    keepPace(); catchUp();
    const events = fresh, said = written;
    fresh = []; written = [];
    if (viewers.size) {
      const changed = hourOf(world) !== drawn; drawn = hourOf(world);
      const f = { ...frame(world, events), ...(changed ? scene(world) : {}), said, mind: mind?.status ?? null, pace: paceNow(), interval: beat() };
      for (const v of viewers) send(v, f);
    }
    const dawn = publishAt(planDay(now(world)) - 1);
    if (real() - lastSave >= SAVE_EVERY || (now(world) >= dawn && lastTown < dawn)) save();
  };
  setTimeout(step, beat());

  const stop = () => { lab.stop(); office.close(); ollama?.kill(); save(); store.close(); ops.end(real()); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
});
