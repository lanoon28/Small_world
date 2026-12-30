// 마을의 생각을 맡은 일꾼. 한 번에 하나씩, 고민하는 사람부터 답한다. 느리거나 꺼져도 마을 시계는 기다리지 않는다.
import { ageNow, clock, describe, learnTown, nameOf, placeOf } from '../describe.ts';
import { dayBegins } from '../newspaper.ts';
import type { Input } from '../sim/inputs.ts';
import * as josa from '../sim/josa.ts';
import { howFar, placeName, refusePlan, sameGoal, savingFor, spots, type Pact, type Plan } from '../sim/will.ts';
import { self } from '../sim/roles.ts';
import { regionOf } from '../sim/land.ts';
import { matters, stake } from '../sim/matters.ts';
import { random } from '../sim/rng.ts';
import { DAY, planDay } from '../sim/time.ts';
import { bondKey, now, type Question, type World, type WorldEvent } from '../sim/types.ts';
import { weatherName } from '../sim/weather.ts';
import type { Store } from '../store.ts';
import { recall, toldBy, type Memory, type Writing } from './memory.ts';
import { ask, has } from './ollama.ts';
import { refuseCustom, refuseMotion, sameAim, type Motion } from '../sim/laws.ts';
import { factsOf, weave } from '../saga.ts';
import { aimTask, choiceTask, customTask, diaryTask, motionTask, nameTask, pactTask, sagaTask, termsTask, replyTask, talkTask, type Talk, type Task } from './prompts.ts';
import { won } from '../sim/won.ts';

/** plain은 이름이 나와도 소문으로 치지 않을 사람. 무엇을 보았다는 소식뿐이다 */
type Topic = { plain?: string; text: string; about: string | null; origin: number | null; rumor: number | null };
export type Host = {
  id: string; store: Store; world: () => World;
  /** 입력과 글을 한 번에 저장한다 */
  commit: (input: Input | null, writing: Writing | null) => void;
};
export type MindStatus = { model: string; on: boolean; written: number; dropped: number; lastSeconds: number | null };

/** 말문을 여는 여러 방식 */
const OPENINGS = ['방금 하던 일에서 눈에 띈 것을 그대로 말한다', '상대에게 궁금한 것을 바로 묻는다', '곤란하거나 귀찮은 일을 투덜거린다', '부탁하거나 의견을 구한다', '가벼운 농담이나 놀림으로 시작한다', '어제나 며칠 전에 겪은 일을 꺼낸다', '마음에 걸리던 말을 조심스럽게 꺼낸다', '상대의 모습이나 들고 있는 것을 보고 한마디 한다'];
const MEMORY_SPAN = 120 * DAY;
const CHECK_EVERY = 60_000;

/** 큰일을 두고 이야기하는 방향. 같은 일도 사람마다 다르게 꺼낸다 */
const FACETS = ['저마다 살림이 어떻게 달라졌는지 말한다', '이 일로 힘들 사람을 함께 떠올린다', '나아질 방법을 하나씩 낸다', '어떻게 버티고 있는지 서로 묻는다', '이 일 때문에 하려던 것을 바꾼 이야기를 한다'];
/** 남기고 담는 목표는 여럿이 따라 세우기 쉽다 */
const KEEPSAKE = /기록|담기|담아|담는|남기|새기|모으기/, keepers = (w: World, who: string): number => Object.entries(w.will.goals).filter(([id, g]) => id !== who && KEEPSAKE.test(g.text)).length;
/** 요즘 접거나 이룬 목표 */
const recent = (w: World, who: string): string[] => (w.will.ended[who] ?? []).slice(-3).map((x) => x.text);

export class Mind {
  readonly status: MindStatus;
  private skip = new Set<number>();
  /** 화면 앞의 사람이 건넨 말. 다른 일보다 먼저 답한다 */
  private heard: { seq: number; text: string }[] = [];
  private checked = -Infinity;
  private host: Host;
  constructor(host: Host, model: string) { this.host = host; this.status = { model, on: false, written: 0, dropped: 0, lastSeconds: null }; }

  hear(seq: number, text: string): void { this.heard.push({ seq, text }); if (this.heard.length > 5) this.heard.shift(); }

  private async reply({ seq, text }: { seq: number; text: string }): Promise<void> {
    const { store, id } = this.host, e = store.eventsBySeq(id, [seq])[0];
    if (!e?.other) return;
    const who = e.other, name = nameOf('you'), last = store.eventsOf(id, who, e.at - DAY).filter((x) => x.actor === who && (x.type === 'arrive' || x.type === 'activity')).at(-1);
    const before = store.chats(id, who, e.at - 3 * 3600).filter((w) => w.seq < seq).slice(-3).flatMap((w) => (w.kind === 'talk' ? w.body.lines.map((l) => ({ mine: l.who === who, text: l.text })) : []));
    const news = store.eventsBetween(id, e.at - 2 * DAY, e.at).filter((x) => ['built', 'price', 'vote', 'extinct', 'arrived', 'quarrel', 'moved', 'shut', 'left', 'found', 'settled', 'deserted'].includes(x.type)).slice(-3).map(describe);
    const answer = await this.think(replyTask({ t: e.at, who, name, place: e.place, activity: last?.activity ?? '산책', bond: Number(e.data?.bond ?? 0), first: e.data?.first === true, before, said: text, memories: this.memories(who, 'you', e.at - 1, 4), news }), seq);
    const said = answer ?? { text: '……. (잠시 말이 없다)', mood: 'plain' as const, note: '' };
    this.status.written++;
    this.host.commit({ kind: 'feel', a: 'you', b: who, place: e.place, mood: said.mood, reason: said.note, cause: seq },
      { kind: 'talk', seq, at: e.at, model: this.status.model, who: 'you', other: who, body: { lines: [{ who: 'you', text }, { who, text: said.text }], mood: said.mood, notes: { [who]: said.note } } });
  }

  /** 일을 하나 했으면 true */
  async step(): Promise<boolean> {
    const { host, status } = this;
    if (performance.now() - this.checked > CHECK_EVERY || !status.on) {
      if (!status.on && performance.now() - this.checked < 5000) return false;
      const on = await has(status.model);
      this.checked = performance.now();
      if (on !== status.on) console.log(on ? `생각하는 모델: ${status.model}` : '모델에 연결할 수 없어 규칙으로만 움직입니다.');
      status.on = on;
    }
    if (host.world().mind !== status.on) host.commit({ kind: 'mind', on: status.on }, null);
    if (!status.on) return false;
    learnTown(host.world());
    try {
      const said = this.heard.shift();
      if (said) { await this.reply(said); return true; }
      const q = host.world().questions.filter((x) => x.answer === null && x.deadline - now(host.world()) > 5).sort((x, y) => x.deadline - y.deadline || x.id - y.id)[0];
      if (q) { await this.choose(q); return true; }
      const next = host.store.unwritten(host.id, now(host.world()) - DAY).find((e) => !this.skip.has(e.seq));
      if (!next) return await this.recount();
      if (next.type === 'talk' || next.type === 'met') await this.converse(next); else await this.remember(next);
      return true;
    } catch (e) {
      console.error(`모델 응답 실패: ${(e as Error).message}`);
      this.checked = performance.now();
      status.on = false;
      host.commit({ kind: 'mind', on: false }, null);
      return false;
    }
  }

  private looked = -Infinity;
  /** 한가할 때, 한동안 잠잠해진 큰일을 이야기로 써 둔다. 마을 시간으로 한 시간에 한 번만 살핀다 */
  private async recount(): Promise<boolean> {
    const { store, id } = this.host, t = now(this.host.world());
    if (t - this.looked < 3600 && t >= this.looked) return false;
    const s = weave({ between: (a, b, k) => store.eventsLike(id, a, b, k), bySeq: (x) => store.eventsBySeq(id, x) }, t - 30 * DAY, t, 12).reverse().find((x) => x.chapters.length > 2 && t - x.to > 6 * 3600 && !store.tale(id, x.id));
    if (!s) { this.looked = t; return false; }
    const tale = await this.think(sagaTask(factsOf(s), this.names()), s.id);
    store.saveTale(id, s.id, { title: tale?.title ?? '', text: tale?.text ?? '', model: this.status.model });
    if (tale) this.status.written++;
    return true;
  }
  private names(): string[] { const w = this.host.world(); return [...new Set([...w.people.map((p) => p.id), ...w.town.gone.map((g) => g.id), ...w.land.found.flatMap((r) => r.people.map((p) => p.id))].map(nameOf))]; }

  /** 답이 규칙에 맞지 않으면 한 번만 다시 묻는다 */
  private async think<T>(task: Task<T>, seed: number): Promise<T | null> {
    for (let i = 0; i < 2; i++) {
      const r = await ask(this.status.model, task, seed + i * 7919);
      this.status.lastSeconds = Math.round(r.seconds * 10) / 10;
      if (r.value) return r.value;
    }
    this.status.dropped++;
    return null;
  }

  private memories(who: string, about: string | null, t: number, limit: number) {
    return recall(this.host.store.memories(this.host.id, who, t - MEMORY_SPAN), t, about, limit);
  }

  private async choose(q: Question): Promise<void> {
    const w = this.host.world(), memories = this.memories(q.who, q.about, q.asked, q.kind === 'aim' ? 6 : 4);
    const answer = q.kind === 'motion' ? await this.draft(q, memories) : q.kind === 'custom' ? await this.think(customTask(q, q.asked, memories, (x) => refuseCustom(this.host.world().land.found.find((r) => r.id === q.place), x)), q.id) : await this.think<{ option: string; reason: string; plan?: Plan }>(q.kind === 'aim' ? aimTask(q, q.asked, memories, this.choices(w, q.who)) : choiceTask(q, q.asked, memories), q.id);
    // 답을 못 얻으면 규칙이 고른 쪽을 바로 따른다
    if (answer) this.host.commit({ kind: 'answer', id: q.id, ...answer }, null);
    else { const live = this.host.world().questions.find((x) => x.id === q.id); if (live && live.answer === null) this.host.commit({ kind: 'answer', id: q.id, option: q.fallback, reason: '' }, null); }
  }

  /** 안건: 무엇을 낼지 먼저 정하고, 숫자를 채운 다음, 바란 일과 내용이 맞는지 따로 본다 */
  private async draft(q: Question, memories: Memory[]): Promise<{ option: string; reason: string; motion?: Motion } | null> {
    const w = this.host.world(), check = (x: Motion) => refuseMotion(this.host.world(), x) ?? (sameAim(this.host.world(), x.effect) ? '이미 같은 일을 하는 규칙이 있음' : null), d = await this.think(motionTask(q, q.asked, memories, w.laws.list, refuseMotion(w, { title: '서로 지키기', why: '', effect: { kind: 'word' }, repeal: null }) ? ['word'] : []), q.id);
    if (!d) return null;
    if (d.decide === 'none') return { option: 'none', reason: d.why };
    let motion: Motion | null = d.decide === 'repeal' ? { title: d.title, why: d.why, effect: { kind: 'word' }, repeal: d.repeal } : d.kind === 'word' ? { title: d.title, why: d.why, effect: { kind: 'word' }, repeal: null } : await this.think(termsTask(q, d, spots(w).map((id) => ({ id, name: placeName(id) })), check), q.id + 1);
    if (motion && motion.repeal === null && motion.effect.kind !== 'word') motion = await this.think(nameTask(motion, check), q.id + 2) ?? { ...motion, effect: { kind: 'word' } };
    return motion && !check(motion) ? { option: d.decide, reason: d.why, motion } : null;
  }

  /** 목표를 세울 때 고를 수 있는 곳과 사람 */
  choices(w: World, who: string) {
    // 얼마 전에 접은 가까워지기를 똑같이 다시 세우지 않게, 그 사람은 잠시 빼고 고른다
    const all = w.people.filter((p) => p.id !== who && (w.bonds[bondKey(who, p.id)] ?? 0) > 0).map((p) => ({ id: p.id, name: nameOf(p.id) })), tried = recent(w, who), past = (w.will.ended[who] ?? []).filter((x) => x.how === 'dropped').slice(-2).map((x) => x.text), some = all.filter((p) => !past.some((x) => x.includes(p.name)));
    return { spots: spots(w).map((id) => ({ id, name: placeName(id) })), people: some.length > 2 ? some : all,
      tried, crowded: keepers(w, who) >= 2, same: (p: Plan) => { const g = w.will.goals[who]; return !!g && (p.kind === 'near' || g.kind === 'near' ? p.with === g.with : sameGoal(g.text, p.text)); },
      busy: Object.entries(w.will.goals).filter(([id]) => id !== who).map(([, g]) => g.text), check: (p: Plan) => refusePlan(this.host.world(), who, p) ?? (tried.some((x) => sameGoal(x, p.text)) ? '얼마 전에 해 본 목표' : KEEPSAKE.test(p.text) && keepers(w, who) >= 2 ? '비슷한 목표를 세운 사람이 이미 많음' : null) };
  }

  /** 대화마다 화제를 다르게 고른다. 모두 실제로 있었거나 지금 사실인 것이다. */
  /** 대화를 쓸 때와 읽어 낼 때 같은 화제를 본다 */
  private topic(e: WorldEvent): Topic { if (this.last?.seq !== e.seq) this.last = { seq: e.seq, topic: this.pick(e) }; return this.last.topic; }
  private last: { seq: number; topic: Topic } | null = null;
  private pick(e: WorldEvent): Topic {
    const { store, id } = this.host, a = e.actor, b = e.other!, world = this.host.world();
    // 이 자리에서 고백이나 청혼이 있었다면 그 말이 화제다. 대답은 듣는 사람이 따로 정한다
    const heart = store.effectsOf(id, e.seq).find((x) => x.type === 'confess');
    if (heart) return { text: `${josa.i(nameOf(heart.actor))} ${nameOf(heart.other!)}에게 용기를 내어 ${heart.activity.replace(/말함$/, '말한다').replace(/물어봄$/, '물어본다')}. ${josa.eun(nameOf(heart.other!))} 놀라며 생각할 시간을 달라고 한다. 받아들일지는 정하지 않는다`, about: null, origin: null, rumor: null };
    const plain = (text: string): Topic => ({ text, about: null, origin: null, rumor: null });
    // 마을이 큰일을 겪고 있으면 그 이야기가 자주 나온다. 그 일이 닿는 사람일수록 더 그렇다
    const now = matters(world).filter((x) => x.weight > 1 && x.about !== a && x.about !== b).map((x) => ({ x, near: [stake(world, a, x), stake(world, b, x)].filter(Boolean) })), roll = (key: string) => random({}, world.seed, `${key}:${e.seq}`);
    if (now.length && roll('matter') < (now.some((m) => m.x.weight > 3) ? 0.3 : 0.16) + (now.some((m) => m.near.length) ? 0.1 : 0)) {
      const all = now.flatMap((m) => Array.from({ length: m.x.weight + m.near.length }, () => m)), m = all[Math.floor(roll('which') * all.length)]!;
      return plain(`지금 마을이 겪는 일. ${m.x.text}.${m.near.length ? ` ${m.near.join('. ')}.` : ''} ${FACETS[Math.floor(roll('facet') * FACETS.length)]}`);
    }
    const topics: Topic[] = [a, b].flatMap((who) => {
      const r = self(world, who), name = nameOf(who);
      return [...(r.blocks[0] ? [`${name}의 일. ${r.blocks[0].activity}`] : []), ...(this.wish(who) ? [`${josa.i(name)} 돈을 모아 사려는 ${this.wish(who)}`] : []), ...Object.values(r.hobbies).filter((_, i, all) => i === Math.floor(random({}, world.seed, `hobby:${e.seq}:${who}`) * all.length)).map((h) => `${josa.i(name)} 좋아하는 일. ${h}`)].map(plain);
    });
    // 스스로 세운 목표와, 한쪽만 들은 남의 이야기
    for (const who of [a, b]) { const g = world.will.goals[who]; if (g) topics.push(plain(`${josa.i(nameOf(who))} 요즘 품은 목표. ${g.text}. ${howFar(world, who)}`)); }
    for (const r of world.will.rumors) for (const [who, other] of [[a, b], [b, a]] as const) if (r.heard[who] && !r.heard[other] && r.about !== a && r.about !== b) { const t = { text: `${josa.i(nameOf(who))} 들은 ${nameOf(r.about)} 이야기. "${r.heard[who]!.text}"`, about: r.about, origin: r.origin, rumor: r.id }; topics.push(t, t); }
    // 두 사람이 없던 자리의 소식은 마을의 소문이 된다
    const news = store.eventsBetween(id, e.at - 2 * DAY, e.at).filter((x) => ['bought', 'broken', 'quarrel', 'makeup', 'met', 'sighting', 'raid', 'extinct', 'arrived', 'variant', 'species', 'price', 'damage', 'menu', 'vote', 'built', 'ruined', 'hours', 'hired', 'moved', 'shut', 'left', 'aid', 'invest', 'couple', 'engaged', 'wedding', 'parted', 'birth', 'took', 'retired', 'passed', 'adopted', 'explored', 'found', 'named', 'settled', 'letter', 'deserted', 'returned', 'flood', 'hunger', 'achieved', 'gathering', 'spent', 'stall', 'labor', 'blightend', 'plagueend', 'lent', 'dodged', 'teamed', 'delayed', 'proposed', 'lawed', 'rejected', 'repealed', 'fined', 'erected', 'custom'].includes(x.type) && ![a, b].includes(x.actor) && !(x.other && [a, b].includes(x.other)));
    for (const n of news.slice(-4)) { const dull = ['sighting', 'raid', 'met', 'arrived', 'moved', 'found'].includes(n.type), about = dull ? null : [n.actor, n.other].find((x) => x && x !== a && x !== b && world.people.some((p) => p.id === x)) ?? null, t: Topic = { text: `마을에 도는 소식. ${describe(n)}${n.reason && about ? `. 까닭은 ${n.reason}` : ''}`, about, origin: about ? n.seq : null, rumor: null, ...(dull ? { plain: n.actor } : {}) }; topics.push(t, t); }
    return topics[Math.floor(random({}, world.seed, `topic:${e.seq}`) * topics.length)]!;
  }

  /** 돈을 모아 사려는 것. 정해 둔 것 없이 모으기만 하면 빈 글이다 */
  private wish(who: string): string { const w = this.host.world(), p = w.people.find((x) => x.id === who), s = p && savingFor(w, p); return s && s.kind !== 'spare' ? s.item : ''; }
  /** 두 사람 사이에 실제로 있었던 서운한 일 가운데 가장 가까운 것. 그 뒤로 다투거나 화해했으면 지난 일이다 */
  grudge(a: string, b: string, t: number): string | null {
    const { store, id } = this.host, w = this.host.world(), over = store.lastBetween(id, a, b, ['quarrel', 'makeup'], t - 14 * DAY)?.at ?? 0, found: { at: number; text: string }[] = [];
    const e = store.lastBetween(id, a, b, ['broken', 'delayed', 'dodged', 'turned'], t - 10 * DAY);
    if (e) { const who = nameOf(e.actor), other = nameOf(e.other!); found.push({ at: e.at, text: e.type === 'broken' ? `${josa.i(who)} 약속에 나오지 않아 ${josa.i(other)} ${placeOf(e.place)}에서 혼자 기다렸다. 이유는 ${e.reason}` : e.type === 'turned' ? `${josa.i(other)} 집을 잃었을 때 ${josa.eun(who)} 함께 지내자고 하지 않았다` : `${josa.i(who)} ${other}에게 빌린 돈을 ${e.type === 'dodged' ? '갚지 않겠다고 했다' : '제때 갚지 않고 미뤘다'}` }); }
    const ill = store.eventsLike(id, t - 21 * DAY, t, ['rumor']).filter((x) => x.data?.tone === 'bad'); // 나쁘게 옮긴 말만 서운하다
    for (const [me, foe] of [[a, b], [b, a]] as const) {
      const r = w.will.rumors.filter((x) => x.about === me && x.heard[me] && ill.some((y) => y.data!.id === x.id && y.actor === foe) && x.heard[me].at <= t && t - x.heard[me].at < 10 * DAY).sort((x, y) => y.heard[me]!.at - x.heard[me]!.at)[0];
      if (r) found.push({ at: r.heard[me]!.at, text: `${josa.i(nameOf(foe))} ${nameOf(me)} 이야기를 뒤에서 나쁘게 옮긴 것을 ${josa.i(nameOf(me))} 알게 되었다. "${r.first}"라는 말이었다` });
      const no = store.eventsLike(id, t - 6 * DAY, t, ['ballot']).filter((x) => x.actor === foe && x.data?.vote === 'no' && store.eventsBySeq(id, [Number(x.data.law)])[0]?.actor === me).at(-1);
      if (no) found.push({ at: no.at, text: `${josa.i(nameOf(me))} 낸 안건 ‘${no.activity}’에 ${josa.i(nameOf(foe))} 반대했다.${no.reason ? ` 까닭은 "${no.reason}"` : ''}`.replace(/\.$/, '') });
    }
    const chill = w.will.chill[bondKey(a, b)]; if (chill && chill.n >= 3 && chill.last <= t) found.push({ at: chill.last, text: `요즘 만날 때마다 서먹하게 끝나 서로 쌓인 것이 있다.${chill.why ? ` 지난번에는 "${chill.why}"라는 느낌이 남았다` : ''}`.replace(/\.$/, '') });
    return found.filter((x) => x.at > over).sort((x, y) => y.at - x.at)[0]?.text ?? null;
  }
  /** 이야기에 오른 사람이 지금 마을에 없으면, 어디로 갔는지 알고 말하게 한다 */
  private absent(text: string): string[] {
    const w = this.host.world();
    return w.town.gone.filter((g) => !w.people.some((p) => p.id === g.id) && text.includes(nameOf(g.id))).slice(-3).map((g) => {
      const r = regionOf(w, g.id); return `${josa.eun(nameOf(g.id))} ${r ? `${josa.ro(r.name)} 옮겨 가 살아서` : g.how === 'passed' ? '세상을 떠나서' : '마을을 떠나서'} 지금 여기 없다.`;
    });
  }
  /** 지금 마음에 둔 일과 형편. 부탁도 거절도 여기서 나온다 */
  private heart(who: string, other: string, topic: string, seq: number): string[] {
    const w = this.host.world(), k = w.will, p = w.people.find((x) => x.id === who), g = k.goals[who], debt = k.debts.find((d) => bondKey(d.from, d.to) === bondKey(who, other));
    const likes = Object.values(self(w, who).hobbies);
    return [...(g && (topic.includes(g.text) || g.helpers.includes(other) || random({}, w.seed, `goal:${seq}:${who}`) < 0.5) ? [`목표: ${g.text}. ${howFar(w, who)}${g.helpers.includes(other) ? `. ${josa.i(nameOf(other))} 돕고 있다` : ''}`] : likes.length ? [`좋아하는 일: ${likes[Math.floor(random({}, w.seed, `like:${seq}:${who}`) * likes.length)]}`] : []), ...(debt ? [debt.to === who ? `${nameOf(other)}에게 ${won(debt.amount)}을 빌리고 아직 갚지 못했다` : `${nameOf(other)}에게 ${won(debt.amount)}을 빌려주고 받지 못했다`] : []),
      ...(p && p.money < 30000 && (ageNow(who) ?? 20) >= 18 ? [`지갑에 ${won(p.money)}뿐이라 이번 주 집세가 걱정이다`] : []),
      ...(p && (w.town.strain[who] ?? 0) > 4 ? ['마음이 힘들어 작은 말에도 날이 선다'] : p && p.fatigue > 70 ? ['몹시 지쳐 있다'] : p && p.lonely > 65 ? ['외로워서 누가 말을 걸어 주기를 바랐다'] : []), ...(w.kin.ill[who] ? ['몸이 아프다'] : [])];
  }

  sceneOf(e: WorldEvent) {
    const { store, id } = this.host, a = e.actor, b = e.other!, doing = (who: string) => {
      const last = store.eventsOf(id, who, e.at - DAY).filter((x) => x.actor === who && x.seq < e.seq && (x.type === 'arrive' || x.type === 'activity')).at(-1);
      return last?.activity ?? '산책';
    };
    const promise = store.effectsOf(id, e.seq).find((x) => x.type === 'promise');
    const rift = store.lastBetween(id, a, b, ['quarrel', 'makeup'], e.at - 14 * DAY);
    const sky = store.lastWeather(id, e.at), topic = this.topic(e).text, heartA = this.heart(a, b, topic, e.seq), heartB = this.heart(b, a, topic, e.seq), memoriesA = this.memories(a, b, e.at - 1, 4), memoriesB = this.memories(b, a, e.at - 1, 4);
    return {
      t: e.at, a, b, place: e.place, activityA: doing(a), activityB: doing(b), weather: sky ? weatherName[sky.data!.kind as keyof typeof weatherName] : '맑음',
      bond: Number(e.data?.bond ?? 0), first: e.data?.first === true, met: e.type === 'met' ? e.activity : null,
      promise: promise ? describe(promise) : null,
      rift: this.host.world().rifts[bondKey(a, b)] && rift?.type === 'quarrel' ? rift.reason : null,
      grudge: this.grudge(a, b, e.at),
      topic, opening: OPENINGS[Math.floor(random({}, this.host.world().seed, `open:${e.seq}`) * OPENINGS.length)]!, absent: this.absent([topic, ...heartA, ...heartB, ...[...memoriesA, ...memoriesB].map((m) => m.text)].join(' ')),
      heartA, heartB, memoriesA, memoriesB,
    };
  }

  private async converse(e: WorldEvent): Promise<void> {
    const talk = await this.think(talkTask(this.sceneOf(e)), e.seq);
    if (!talk) { this.skip.add(e.seq); return; }
    const pact = await this.agreed(e, talk);
    this.status.written++;
    const reason = talk.notes[e.actor]!;
    this.host.commit(
      { kind: 'feel', a: e.actor, b: e.other!, place: e.place, mood: talk.mood, reason, cause: e.seq, ...(pact ? { pact } : {}) },
      { kind: 'talk', seq: e.seq, at: e.at, model: this.status.model, who: e.actor, other: e.other!, body: talk },
    );
  }

  /** 방금 나눈 말로 정해진 일. 말로만 끝난 것은 null이다 */
  async agreed(e: WorldEvent, talk: Talk): Promise<Pact | null> {
    const w = this.host.world(), a = e.actor, b = e.other!, all = talk.lines.map((l) => l.text).join(' ');
    const others = w.people.map((p) => p.id).filter((id) => id !== a && id !== b && id !== this.topic(e).plain && all.includes(nameOf(id)));
    const r = await this.think(pactTask({ t: e.at, a, b, lines: talk.lines, spots: spots(w).map((id) => ({ id, name: placeName(id) })), others, goals: Object.fromEntries([a, b].flatMap((id) => (w.will.goals[id] ? [[id, w.will.goals[id]!.text]] : []))), topic: this.topic(e) }), e.seq + 1);
    return r?.pact ?? null;
  }

  dayOf(e: WorldEvent) {
    const { store, id } = this.host, from = dayBegins(planDay(e.at)), who = e.actor;
    const all = store.eventsOf(id, who, from).filter((x) => x.seq <= e.seq);
    const seen = all.filter((x) => !['depart', 'deliver', 'rent', 'pension', 'chat', 'harvest', 'picture', 'birth', 'passed', 'funeral'].includes(x.type) && x.seq !== e.seq && !/^(수면|일어남|집에서 쉬기|잠시 쉬기|직원 식사)$/.test(x.activity))
      .filter((x, i, list) => x.type === 'talk' || !list.slice(0, i).some((y) => y.type === x.type && y.activity === x.activity));
    const talks = store.writingsFor(id, all.map((x) => x.seq)).flatMap((w) => (w.kind === 'talk' && w.body.notes[who] ? [`${nameOf(w.who === who ? w.other : w.who)}: ${w.body.notes[who]}`] : []));
    const last = store.diaries(id, who, 1)[0], sky = store.lastWeather(id, e.at);
    const date = new Date((from + 32400) * 1000);
    return {
      t: e.at, who, date: `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 ${'일월화수목금토'[date.getUTCDay()]}요일`,
      weather: sky ? `${weatherName[sky.data!.kind as keyof typeof weatherName]}, ${sky.data!.temp}도` : '맑음',
      events: seen.slice(-14).map((x) => `${clock(x.at)} ${x.type === 'talk' ? `${josa.gwa(nameOf(x.actor === who ? x.other! : x.actor))} ${placeOf(x.place)}에서 이야기했다` : ['met', 'broken', 'quarrel', 'makeup', 'bought', 'choice', 'moved', 'sighting', 'raid', 'planted', 'gift', 'hours', 'hired', 'built', 'shut', 'farewell', 'aid', 'invest', 'menu', 'ballot', 'confess', 'couple', 'refused', 'engaged', 'wedding', 'parted', 'expecting', 'held', 'grown', 'took', 'retired', 'adopted', 'sick', 'healed', 'mourn', 'aimed', 'achieved', 'dropped', 'gathering', 'teamed', 'lent', 'repaid', 'delayed', 'dodged', 'rumor', 'cleared', 'proposed', 'lawed', 'rejected', 'repealed', 'fined', 'erected'].includes(x.type) ? toldBy(who, x) : describe(x).replace(`${nameOf(who)}, `, '').replace(/(\S+에서) \1/, '$1')}`), talks,
      yesterday: last?.kind === 'diary' ? last.body.text : null, memories: this.memories(who, null, from, 3),
    };
  }

  private async remember(e: WorldEvent): Promise<void> {
    if ((ageNow(e.actor) ?? 99) < 7) { this.skip.add(e.seq); return; } // 아직 글을 쓰지 못하는 아이
    const day = this.dayOf(e);
    if (day.events.length < 2) { this.skip.add(e.seq); return; } // 쓸 만한 일이 없는 날
    const diary = await this.think(diaryTask(day), e.seq);
    if (!diary) { this.skip.add(e.seq); return; }
    this.status.written++;
    this.host.commit(null, { kind: 'diary', seq: e.seq, at: e.at, model: this.status.model, who: e.actor, other: null, body: diary });
  }
}
