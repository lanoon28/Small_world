import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dayRange, publishAt, writePaper, type Paper } from './newspaper.ts';
import { MEMORABLE, memoriesFrom, type Memory, type Writing } from './mind/memory.ts';
import { silence, type LoggedInput } from './sim/inputs.ts';
import { planDay } from './sim/time.ts';
import { clone, hashOf, now, type World, type WorldEvent } from './sim/world.ts';

export type WorldInfo = { id: string; parent: string | null; forkedAt: number | null; tick: number; epoch: number; hash: string };

/** 모델이 쓴 이야기. text가 비면 쓰지 못한 것이다 */
export type Tale = { title: string; text: string; model: string };

const COLUMNS = 'seq, at, type, actor, place, activity, reason, cause, other, data';

/** 경제와 마을 살림의 큰일 */
const CIVIC = "'damage', 'price', 'menu', 'hours', 'hired', 'grant', 'vote', 'started', 'built', 'ruined', 'shut', 'invest', 'aid', 'left', 'moved', 'engaged', 'wedding', 'birth', 'took', 'retired', 'adopted', 'passed', 'found', 'settled', 'raised', 'wrecked', 'hunger', 'joined', 'deserted', 'returned', 'flood', 'achieved', 'gathering', 'dodged', 'proposed', 'lawed', 'rejected', 'repealed', 'taxed', 'doled', 'fined', 'erected', 'custom', 'spent', 'stall', 'labor', 'plague', 'plagueend', 'blight', 'blightend', 'sown', 'fire', 'doused', 'burned', 'lodged', 'rehomed', 'poached', 'spared', 'spurned', 'grudge', 'feud', 'truce'";

export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS worlds (
        id TEXT PRIMARY KEY, parent TEXT, forked_at INTEGER
      ) STRICT;
      CREATE TABLE IF NOT EXISTS snapshots (
        world TEXT NOT NULL REFERENCES worlds(id), tick INTEGER NOT NULL, day INTEGER NOT NULL,
        state TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (world, tick)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS events (
        world TEXT NOT NULL REFERENCES worlds(id), seq INTEGER NOT NULL, at INTEGER NOT NULL,
        type TEXT NOT NULL, actor TEXT NOT NULL, place TEXT NOT NULL,
        activity TEXT NOT NULL, reason TEXT NOT NULL, cause INTEGER, other TEXT, data TEXT, PRIMARY KEY (world, seq)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS papers (
        world TEXT NOT NULL REFERENCES worlds(id), day INTEGER NOT NULL, at INTEGER NOT NULL,
        body TEXT NOT NULL, PRIMARY KEY (world, day)
      ) STRICT;
      -- LLM이 마을에 영향을 준 모든 순간. 이것까지 있어야 같은 마을을 다시 만들 수 있다.
      CREATE TABLE IF NOT EXISTS inputs (
        world TEXT NOT NULL REFERENCES worlds(id), n INTEGER NOT NULL, tick INTEGER NOT NULL,
        body TEXT NOT NULL, PRIMARY KEY (world, n)
      ) STRICT;
      -- LLM이 쓴 글. 그 글이 다루는 사건에 붙는다.
      CREATE TABLE IF NOT EXISTS writings (
        world TEXT NOT NULL REFERENCES worlds(id), seq INTEGER NOT NULL, kind TEXT NOT NULL,
        who TEXT NOT NULL, other TEXT, at INTEGER NOT NULL, model TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (world, seq, kind)
      ) STRICT;
      -- 큰일을 엮은 이야기. 마지막 마디의 사건 번호로 찾는다. 마을에는 영향을 주지 않는다.
      CREATE TABLE IF NOT EXISTS sagas (
        world TEXT NOT NULL REFERENCES worlds(id), seq INTEGER NOT NULL, model TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (world, seq)
      ) STRICT;
    `);
    // 1단계에서 만든 DB에는 없던 칸
    const columns = this.db.prepare('PRAGMA table_info(events)').all().map((c) => c.name);
    for (const name of ['other', 'data']) if (!columns.includes(name)) this.db.exec(`ALTER TABLE events ADD COLUMN ${name} TEXT`);
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS events_at ON events (world, at);
      CREATE INDEX IF NOT EXISTS events_cause ON events (world, cause);
      CREATE INDEX IF NOT EXISTS events_actor ON events (world, actor, seq);
      CREATE INDEX IF NOT EXISTS events_census ON events (world, at) WHERE type = 'census';
      CREATE INDEX IF NOT EXISTS events_nature ON events (world, seq) WHERE type IN ('arrived', 'extinct', 'variant', 'species', 'drought');
      CREATE INDEX IF NOT EXISTS events_market ON events (world, at) WHERE type = 'market';
      CREATE INDEX IF NOT EXISTS events_picture ON events (world, seq) WHERE type = 'picture';
      DROP INDEX IF EXISTS events_civic; DROP INDEX IF EXISTS events_civic8; DROP INDEX IF EXISTS events_civic10; DROP INDEX IF EXISTS events_civic11;
      CREATE INDEX IF NOT EXISTS events_civic12 ON events (world, seq) WHERE type IN (${CIVIC});
      CREATE INDEX IF NOT EXISTS events_ballot ON events (world, seq) WHERE type = 'ballot';
    `);
  }

  private transaction(work: () => void): void {
    this.db.exec('BEGIN IMMEDIATE');
    try { work(); this.db.exec('COMMIT'); }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }

  create(id: string, w: World): void {
    this.transaction(() => {
      this.db.prepare('INSERT INTO worlds VALUES (?, NULL, NULL)').run(id);
      this.writeSnapshot(id, w);
    });
  }

  /** 상태와 그동안의 사건을 한 번에 저장한다. 도중에 꺼지면 둘 다 저장되지 않는다. */
  save(id: string, w: World, events: WorldEvent[], inputs: LoggedInput[] = [], writing: Writing | null = null): void {
    this.transaction(() => {
      for (const { tick, ...body } of inputs)
        this.db.prepare('INSERT INTO inputs SELECT ?1, coalesce(max(n), 0) + 1, ?2, ?3 FROM inputs WHERE world = ?1').run(id, tick, JSON.stringify(body));
      if (writing) this.db.prepare('INSERT OR REPLACE INTO writings VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, writing.seq, writing.kind, writing.who, writing.other, writing.at, writing.model, JSON.stringify(writing.body));
      const insert = this.db.prepare(`INSERT INTO events (world, ${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      for (const e of events)
        insert.run(id, e.seq, e.at, e.type, e.actor, e.place, e.activity, e.reason, e.cause, e.other, e.data && JSON.stringify(e.data));
      this.writeSnapshot(id, w);
    });
  }

  /** 하루에 하나(그날의 마지막)만 남기므로 과거의 날짜에서도 복제할 수 있다. */
  private writeSnapshot(id: string, w: World): void {
    const state = JSON.stringify(w);
    const day = planDay(now(w));
    this.db.prepare('DELETE FROM snapshots WHERE world = ? AND day = ?').run(id, day);
    this.db.prepare('INSERT INTO snapshots VALUES (?, ?, ?, ?, ?)').run(id, w.tick, day, state, hashOf(state));
    if (this.tidied.get(id) !== day) { this.tidied.set(id, day); this.tidy(id, day, now(w)); }
  }

  private tidied = new Map<string, number>();
  /** 오래된 일상은 솎아 낸다. 저장본은 최근 60일치와 30일마다 하나를, 걷고 먹고 일한 자잘한 기록은 180일치를 남긴다. 기억, 대화, 일기와 큰일은 지우지 않는다 */
  private tidy(id: string, day: number, t: number): void {
    this.db.prepare('DELETE FROM snapshots WHERE world = ? AND day < ? AND day % 30 <> 0').run(id, day - 60);
    this.db.prepare(`DELETE FROM events WHERE world = ? AND at < ? AND type IN ('depart', 'arrive', 'activity', 'deliver', 'meal', 'paid', 'closed', 'skipped')
      AND NOT EXISTS (SELECT 1 FROM writings w WHERE w.world = events.world AND w.seq = events.seq)`).run(id, t - 180 * 86400);
  }

  /** 손상되지 않은 가장 최근 저장본. 세계가 없으면 null */
  load(id: string): World | null {
    const rows = this.db.prepare('SELECT tick, state, hash FROM snapshots WHERE world = ? ORDER BY tick DESC').iterate(id);
    let seen = false;
    for (const r of rows) {
      seen = true;
      if (hashOf(r.state as string) === r.hash) return JSON.parse(r.state as string) as World;
      console.error(`저장본 손상: ${id} tick ${r.tick}. 이전 저장본을 확인합니다.`);
    }
    if (seen) throw new Error(`${id}: 읽을 수 있는 저장본이 없습니다.`);
    return null;
  }

  /** 옛 저장본으로 돌아간 경우 그 뒤의 기록을 지운다. 이어서 진행하면 같은 사건이 다시 만들어진다. */
  rewindTo(id: string, w: World): void {
    this.transaction(() => {
      this.db.prepare('DELETE FROM events WHERE world = ? AND seq > ?').run(id, w.eventSeq);
      this.db.prepare('DELETE FROM snapshots WHERE world = ? AND tick > ?').run(id, w.tick);
      this.db.prepare('DELETE FROM papers WHERE world = ? AND at > ?').run(id, now(w));
      this.db.prepare('DELETE FROM inputs WHERE world = ? AND tick > ?').run(id, w.tick);
      this.db.prepare('DELETE FROM writings WHERE world = ? AND seq > ?').run(id, w.eventSeq);
      this.db.prepare('DELETE FROM sagas WHERE world = ? AND seq > ?').run(id, w.eventSeq);
    });
  }

  fork(from: string, to: string): World {
    const w = this.load(from);
    if (!w) throw new Error(`없는 세계: ${from}`);
    silence(w); // 복제한 세계에는 답해 줄 LLM이 없다
    this.transaction(() => {
      this.db.prepare('INSERT INTO worlds VALUES (?, ?, ?)').run(to, from, w.tick);
      this.db.prepare(`INSERT INTO events (world, ${COLUMNS}) SELECT ?, ${COLUMNS} FROM events WHERE world = ? AND seq <= ?`).run(to, from, w.eventSeq);
      this.db.prepare('INSERT INTO papers SELECT ?, day, at, body FROM papers WHERE world = ? AND at <= ?').run(to, from, now(w));
      this.db.prepare('INSERT INTO writings SELECT ?, seq, kind, who, other, at, model, body FROM writings WHERE world = ? AND seq <= ?').run(to, from, w.eventSeq);
      this.writeSnapshot(to, w);
    });
    return clone(w);
  }

  list(): WorldInfo[] {
    return this.db.prepare('SELECT id, parent, forked_at FROM worlds ORDER BY rowid').all().map((r) => {
      const w = this.load(r.id as string)!;
      return {
        id: r.id as string, parent: r.parent as string | null, forkedAt: r.forked_at as number | null,
        tick: w.tick, epoch: w.epoch, hash: hashOf(JSON.stringify(w)),
      };
    });
  }

  private query(where: string, ...args: (string | number)[]): WorldEvent[] {
    return this.db.prepare(`SELECT ${COLUMNS} FROM events WHERE ${where}`).all(...args)
      .map((r) => ({ ...r, data: r.data === null ? null : JSON.parse(r.data as string) }) as unknown as WorldEvent);
  }
  /** 최근 사건. 새것부터 */
  events(id: string, limit: number): WorldEvent[] { return this.query('world = ? ORDER BY seq DESC LIMIT ?', id, limit); }
  eventsBetween(id: string, from: number, to: number): WorldEvent[] { return this.query('world = ? AND at >= ? AND at < ? ORDER BY seq', id, from, to); }
  eventsOf(id: string, who: string, from: number): WorldEvent[] {
    return this.query('world = ? AND at >= ? AND (actor = ? OR other = ?) ORDER BY seq', id, from, who, who);
  }
  eventsBySeq(id: string, seqs: number[]): WorldEvent[] {
    return this.query('world = ? AND seq IN (SELECT value FROM json_each(?)) ORDER BY seq', id, JSON.stringify(seqs));
  }
  eventsLike(id: string, from: number, to: number, types: string[]): WorldEvent[] {
    return this.query('world = ? AND at >= ? AND at < ? AND type IN (SELECT value FROM json_each(?)) ORDER BY seq', id, from, to, JSON.stringify(types));
  }
  /** 이야기에 붙인 제목과 글 */
  tale(id: string, seq: number): Tale | null {
    const r = this.db.prepare('SELECT model, body FROM sagas WHERE world = ? AND seq = ?').get(id, seq);
    return r ? { ...JSON.parse(r.body as string), model: r.model as string } : null;
  }
  saveTale(id: string, seq: number, { model, ...body }: Tale): void { this.db.prepare('INSERT OR REPLACE INTO sagas VALUES (?, ?, ?, ?)').run(id, seq, model, JSON.stringify(body)); }
  /** 그 시각보다 앞선 저장본 가운데 가장 늦은 것 */
  before(id: string, tick: number): World | null {
    const r = this.db.prepare('SELECT state, hash FROM snapshots WHERE world = ? AND tick <= ? ORDER BY tick DESC LIMIT 1').get(id, tick);
    return r && hashOf(r.state as string) === r.hash ? JSON.parse(r.state as string) as World : null;
  }
  effectsOf(id: string, seq: number): WorldEvent[] { return this.query('world = ? AND cause = ? ORDER BY seq LIMIT 20', id, seq); }

  /** 정오마다 센 기록. 길면 고르게 솎아 낸다. */
  censuses(id: string, limit: number): WorldEvent[] { return this.thin(this.query("world = ? AND type = 'census' ORDER BY at", id), limit); }
  /** 하루치 장부 */
  ledgers(id: string, limit: number): WorldEvent[] { return this.thin(this.query("world = ? AND type = 'market' ORDER BY at", id), limit); }
  /** 경제와 마을 살림의 큰일. 새것부터 */
  townNews(id: string, limit: number): WorldEvent[] {
    return this.query(`world = ? AND type IN (${CIVIC}) ORDER BY seq DESC LIMIT ?`, id, limit);
  }
  /** 바깥땅 한 곳에서 있었던 큰일 */
  landNews(id: string, place: string, limit: number): WorldEvent[] { return this.query(`world = ? AND type IN (${CIVIC}) AND place = ? ORDER BY seq DESC LIMIT ?`, id, place, limit); }
  /** 도서관의 연대기. 사람의 일생과 마을의 모습을 바꾼 일만, 오래된 것부터 */
  chronicle(id: string): WorldEvent[] { return this.query("world = ? AND type IN ('plague', 'plagueend', 'blight', 'burned', 'doused', 'feud', 'truce', 'achieved', 'lawed', 'repealed', 'erected', 'custom', 'built', 'ruined', 'shut', 'left', 'moved', 'wedding', 'birth', 'adopted', 'passed', 'found', 'settled', 'raised', 'deserted', 'flood', 'arrived', 'species', 'extinct') ORDER BY seq DESC LIMIT 600", id).reverse(); }
  /** 지난 투표에서 저마다 적어 낸 표 */
  /** 한 안건에 던진 표 */
  lawVotes(id: string, motion: number): WorldEvent[] { return this.query("world = ? AND type = 'ballot' AND data ->> 'law' = ? ORDER BY seq LIMIT 60", id, motion); }
  ballots(id: string, limit: number): WorldEvent[] { const all = this.query("world = ? AND type = 'ballot' AND data ->> 'project' IS NOT NULL ORDER BY seq DESC LIMIT ?", id, limit); return all.filter((e) => all[0]!.at - e.at < 7200); }
  /** 나래의 사진과 유나의 그림. 새것부터 */
  pictures(id: string, who: string | null, limit: number): WorldEvent[] {
    return who ? this.query("world = ? AND type = 'picture' AND actor = ? ORDER BY seq DESC LIMIT ?", id, who, limit) : this.query("world = ? AND type = 'picture' ORDER BY seq DESC LIMIT ?", id, limit);
  }
  /** 화면 앞의 사람과 나눈 말 */
  chats(id: string, who: string, since: number): Writing[] { return this.writingRows("world = ? AND who = 'you' AND other = ? AND at >= ? ORDER BY seq", id, who, since); }
  private thin(all: WorldEvent[], limit: number): WorldEvent[] {
    const step = Math.ceil(all.length / limit);
    return all.filter((_, i) => (all.length - 1 - i) % Math.max(1, step) === 0);
  }
  eventsByActors(id: string, type: string, actors: string[]): WorldEvent[] {
    return this.query('world = ? AND actor IN (SELECT value FROM json_each(?)) AND type = ?', id, JSON.stringify(actors), type);
  }
  /** 자연에서 일어난 큰일. 새것부터 */
  natureNews(id: string, limit: number): WorldEvent[] {
    return this.query("world = ? AND type IN ('arrived', 'extinct', 'variant', 'species', 'drought') ORDER BY seq DESC LIMIT ?", id, limit);
  }
  /** 한 동물의 태어남과 죽음, 그리고 자식들 */
  lifeOf(id: string, animal: string): { born: WorldEvent | null; died: WorldEvent | null; children: WorldEvent[] } {
    const own = this.query('world = ? AND actor = ? ORDER BY seq', id, animal);
    const born = own.find((e) => e.type === 'born') ?? null, died = own.find((e) => e.type === 'died') ?? null;
    const from = born?.at ?? 0, to = died?.at ?? Number.MAX_SAFE_INTEGER;
    const children = this.query("world = ? AND at >= ? AND at <= ? AND type = 'born' AND (other = ? OR data ->> 'dad' = ?) ORDER BY seq LIMIT 60", id, from, Math.min(to + 10 * 86400, Number.MAX_SAFE_INTEGER), animal, animal);
    return { born, died, children };
  }

  inputs(id: string): LoggedInput[] {
    return this.db.prepare('SELECT tick, body FROM inputs WHERE world = ? ORDER BY n').all(id)
      .map((r) => ({ ...JSON.parse(r.body as string), tick: r.tick }) as LoggedInput);
  }
  private writingRows(where: string, ...args: (string | number)[]): Writing[] {
    return this.db.prepare(`SELECT seq, kind, who, other, at, model, body FROM writings WHERE ${where}`).all(...args)
      .map((r) => ({ ...r, body: JSON.parse(r.body as string) }) as unknown as Writing);
  }
  writingsFor(id: string, seqs: number[]): Writing[] {
    return this.writingRows('world = ? AND seq IN (SELECT value FROM json_each(?))', id, JSON.stringify(seqs));
  }
  /** 그동안 나눈 대화의 분위기를 센다 */
  moods(id: string, from: number, to: number): Record<string, number> {
    return Object.fromEntries(this.db.prepare("SELECT body ->> 'mood' AS mood, count(*) AS n FROM writings WHERE world = ? AND kind = 'talk' AND at >= ? AND at < ? GROUP BY mood").all(id, from, to).map((r) => [r.mood as string, Number(r.n)]));
  }
  diaries(id: string, who: string, limit: number): Writing[] {
    return this.writingRows("world = ? AND kind = 'diary' AND who = ? ORDER BY seq DESC LIMIT ?", id, who, limit);
  }
  /** 이 사람이 기억할 만한 일 전부. 떠올리는 순서는 recall이 정한다. */
  memories(id: string, who: string, since: number): Memory[] {
    const events = this.query('world = ? AND at >= ? AND type IN (SELECT value FROM json_each(?)) AND (actor = ? OR other = ?)', id, since, JSON.stringify(MEMORABLE), who, who);
    return memoriesFrom(who, events, this.writingRows('world = ? AND at >= ? AND (who = ? OR other = ?)', id, since, who, who));
  }
  /** 두 사람 사이에 마지막으로 있었던 이런 일 */
  lastBetween(id: string, a: string, b: string, types: string[], since: number): WorldEvent | null {
    return this.query('world = ? AND at >= ? AND type IN (SELECT value FROM json_each(?)) AND ((actor = ? AND other = ?) OR (actor = ? AND other = ?)) ORDER BY seq DESC LIMIT 1',
      id, since, JSON.stringify(types), a, b, b, a)[0] ?? null;
  }
  lastWeather(id: string, t: number): WorldEvent | null { return this.query("world = ? AND at <= ? AND type = 'weather' ORDER BY seq DESC LIMIT 1", id, t)[0] ?? null; }
  /** 아직 글이 없는 대화와 하루의 끝. 대화가 먼저다. */
  unwritten(id: string, since: number): WorldEvent[] {
    return this.query(`world = ? AND at >= ? AND (type IN ('talk', 'met') OR (type IN ('arrive', 'activity') AND activity = '수면'))
      AND NOT EXISTS (SELECT 1 FROM writings w WHERE w.world = events.world AND w.seq = events.seq)
      ORDER BY type NOT IN ('talk', 'met'), seq LIMIT 200`, id, since);
  }

  /** 아침 6시가 지난 날의 신문을 빠짐없이 낸다. 저장된 사건만 근거로 쓴다. */
  publish(id: string, w: World): void {
    const last = this.db.prepare('SELECT day, body FROM papers WHERE world = ? ORDER BY day DESC LIMIT 1').get(id);
    let previous = last ? JSON.parse(last.body as string) as Paper : null;
    for (let day = previous ? previous.day + 1 : planDay(w.epoch); publishAt(day) <= now(w); day++) {
      const events = this.eventsBetween(id, ...dayRange(day));
      const paper = writePaper(day, events, previous?.stats ?? null,
        { issue: (previous?.issue ?? 0) + 1, population: w.people.length, startedAt: w.epoch });
      if (!previous && !paper.articles.length) continue; // 첫 호는 실을 소식이 생긴 날부터
      this.db.prepare('INSERT INTO papers VALUES (?, ?, ?, ?)').run(id, day, paper.at, JSON.stringify(paper));
      previous = paper;
    }
  }
  paper(id: string, day: number | null): Paper | null {
    const row = day === null
      ? this.db.prepare('SELECT body FROM papers WHERE world = ? ORDER BY day DESC LIMIT 1').get(id)
      : this.db.prepare('SELECT body FROM papers WHERE world = ? AND day = ?').get(id, day);
    return row ? JSON.parse(row.body as string) as Paper : null;
  }

  /** 규칙을 올리기 전에 DB 전체를 복사해 둔다 */
  backup(path: string): void {
    mkdirSync(dirname(path), { recursive: true });
    this.db.prepare('VACUUM INTO ?').run(path);
  }

  close(): void { this.db.close(); }
}
