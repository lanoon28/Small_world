// 라디오: 시각과 날씨에 맞는 곡을 그 자리에서 만들어 들려준다. 곡은 모두 코드가 짓는 것이라 남의 음원을 쓰지 않는다.
const PROGRAMS = [
  [2, '잠들지 못하는 밤', { bpm: 58, scale: 'minor', drums: 0, lead: .25, pad: .9, pluck: .2, bright: 700 }],
  [6, '커튼을 여는 시간', { bpm: 84, scale: 'major', drums: .35, lead: .5, pad: .4, pluck: .9, bright: 2600 }],
  [9, '걸음이 빨라지는 기타', { bpm: 104, scale: 'major', drums: .8, lead: .6, pad: .2, pluck: 1, bright: 3200 }],
  [12, '점심의 카페', { bpm: 78, scale: 'jazz', drums: .5, lead: .5, pad: .5, pluck: .6, bright: 1900 }],
  [16, '방과 후', { bpm: 96, scale: 'major', drums: .7, lead: .7, pad: .3, pluck: .9, bright: 2800 }],
  [19, '노을과 전철', { bpm: 74, scale: 'dorian', drums: .45, lead: .5, pad: .7, pluck: .5, bright: 1500 }],
  [22, '심야 라디오', { bpm: 66, scale: 'jazz', drums: .3, lead: .35, pad: .8, pluck: .35, bright: 1100 }],
];
/** 프로그램에 어울리는 분위기. 음반점에서 적어 둔 분위기와 맞춰 본다 */
const FIT = { '잠들지 못하는 밤': ['쓸쓸한', '차분한'], '커튼을 여는 시간': ['밝은', '설레는'], '걸음이 빨라지는 기타': ['힘찬', '밝은'], '점심의 카페': ['나른한', '차분한'], '방과 후': ['설레는', '힘찬'], '노을과 전철': ['쓸쓸한', '설레는'], '심야 라디오': ['차분한', '나른한'] };
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], jazz: [0, 2, 4, 5, 7, 9, 11] };
const TURNS = { major: [[0, 4, 5, 3], [0, 5, 3, 4], [3, 4, 2, 5]], minor: [[0, 5, 2, 6], [0, 3, 5, 4]], dorian: [[0, 3, 0, 6], [0, 6, 3, 4]], jazz: [[1, 4, 0, 5], [0, 5, 1, 4], [3, 2, 1, 0]] };
const FIRST = ['빈', '젖은', '늦은', '느린', '하얀', '먼', '낮은', '푸른', '마른', '조용한', '첫', '남은'], LAST = ['정류장', '우산', '선착장', '커튼', '골목', '창가', '빨랫줄', '등대', '막차', '찻잔', '계단', '파도', '편지', '난로'];
const seeded = (n) => () => { n |= 0; n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const programAt = (hour) => PROGRAMS.findLast(([h]) => hour >= h) ?? PROGRAMS.at(-1);
/** 내 음원 가운데 한 곡. 계절이 다른 곡은 빼고, 프로그램과 비에 어울리는 곡은 더 자주 */
export function choose(tracks, { program, season, wet, last }, roll) {
  const inSeason = tracks.filter((t) => !t.season || t.season === season), pool = (inSeason.length ? inSeason : tracks), others = pool.filter((t) => t.file !== last), from = others.length ? others : pool;
  const weight = (t) => 1 + (FIT[program].includes(t.mood) ? 4 : 0) + (wet && ['쓸쓸한', '차분한'].includes(t.mood) ? 2 : 0);
  let left = roll * from.reduce((n, t) => n + weight(t), 0); return from.find((t) => (left -= weight(t)) < 0) ?? from.at(-1);
}

export function radio({ make, get, $, state }) {
  let ctx = null, out = null, duck = null, timer = null, song = null, n = 0, on = false, mine = [], spoken = -1, last = null, source = localStorage.getItem('radio-source') ?? 'both', rain = null, sea = null, noise = null, file = null;
  let voice = localStorage.getItem('radio-voice') === '1', volume = Number(localStorage.getItem('radio-volume') ?? .5);
  const box = $('radio'), title = make('span', 'song'), show = make('span', 'dim'), dj = make('p', 'dj'), power = make('button', 'power', '라디오 켜기');
  const extra = make('div', 'extra'), skip = make('button', '', '다음 곡'), talk = make('button', '', ''), vol = make('input');
  vol.type = 'range'; vol.min = 0; vol.max = 1; vol.step = .05; vol.value = volume; vol.setAttribute('aria-label', '소리 크기');
  const label = () => { talk.textContent = voice ? 'DJ 목소리 끄기' : 'DJ 목소리 켜기'; talk.setAttribute('aria-pressed', String(voice)); };
  label(); extra.append(vol, skip, talk); extra.hidden = true; dj.hidden = true; box.append(power, show, title, extra, dj);
  talk.hidden = !('speechSynthesis' in window);
  power.onclick = () => (on ? stop() : start());
  skip.onclick = () => next();
  talk.onclick = () => { voice = !voice; localStorage.setItem('radio-voice', voice ? '1' : '0'); if (!voice) speechSynthesis.cancel(); label(); };
  vol.oninput = () => { volume = Number(vol.value); localStorage.setItem('radio-volume', String(volume)); if (out) out.gain.setTargetAtTime(volume * volume, ctx.currentTime, .05); if (file) file.volume = volume; };

  function setup() {
    ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = volume * volume; duck = ctx.createGain();
    const press = ctx.createDynamicsCompressor(); duck.connect(press); press.connect(out); out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const bed = (type, freq) => { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(duck); s.start(); return g; };
    rain = bed('highpass', 2400); sea = bed('lowpass', 420);
  }
  async function start() {
    on = true; power.textContent = '라디오 끄기'; extra.hidden = false;
    if (!ctx) setup();
    await ctx.resume();
    try { mine = (await get('/api/music')).tracks; } catch { mine = []; }
    spoken = -1; next();
    timer = setInterval(tick, 60);
  }
  function stop() { on = false; clearInterval(timer); song = null; file?.pause(); file = null; ctx?.suspend(); if ('speechSynthesis' in window) speechSynthesis.cancel(); power.textContent = '라디오 켜기'; extra.hidden = true; dj.hidden = true; title.textContent = ''; show.textContent = ''; }

  /** 다음 곡. 음원 폴더에 파일이 있으면 만든 곡과 번갈아 튼다 */
  function next() {
    const { hour, day, sky, season } = state(), [from, name, mood] = programAt(hour), roll = seeded(day * 1000 + from * 40 + n);
    file?.pause(); file = null; song = null;
    show.textContent = `${name}`;
    const turn = n++;
    if (mine.length && source !== 'made' && (source === 'mine' || turn % 2 === 0)) {
      const track = choose(mine, { program: name, season, wet: sky === 'rain' || sky === 'storm', last }, roll()); last = track.file; title.textContent = track.title;
      file = new Audio(`/music/${encodeURIComponent(track.file)}`); file.volume = volume; file.onended = () => on && next(); file.onerror = () => { if (on && file) { mine = mine.filter((t) => t !== track); next(); } }; file.play().catch(() => {});
      announce(name); return;
    }
    const wet = sky === 'rain' || sky === 'storm', scale = wet && mood.scale === 'major' ? 'dorian' : mood.scale, turns = TURNS[scale];
    song = {
      ...mood, scale: SCALES[scale], bpm: mood.bpm * (wet ? .9 : 1) * (.94 + roll() * .12), bright: mood.bright * (wet ? .7 : 1), root: 45 + Math.floor(roll() * 9), turn: turns[Math.floor(roll() * turns.length)],
      riff: Array.from({ length: 16 }, () => (roll() < .42 ? Math.floor(roll() * 7) : null)), swing: roll() * .18, step: 0, at: ctx.currentTime + .4, bars: 28 + Math.floor(roll() * 12), roll,
    };
    title.textContent = `${FIRST[Math.floor(roll() * FIRST.length)]} ${LAST[Math.floor(roll() * LAST.length)]}`;
    announce(name);
  }
  const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
  const note = (s, deg, oct = 0) => s.root + s.scale[((deg % 7) + 7) % 7] + 12 * (Math.floor(deg / 7) + oct);
  function tone(at, midi, len, type, gain, cut, attack = .01) {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = type; o.frequency.value = hz(midi); o.detune.value = (Math.random() - .5) * 7; f.type = 'lowpass'; f.frequency.value = cut;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + attack); g.gain.exponentialRampToValueAtTime(.0008, at + len);
    o.connect(f); f.connect(g); g.connect(duck); o.start(at); o.stop(at + len + .05);
  }
  function hit(at, freq, len, gain, type = 'highpass') { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(.0008, at + len); s.connect(f); f.connect(g); g.connect(duck); s.start(at, Math.random() * 2); s.stop(at + len); }
  function kick(at, gain) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(110, at); o.frequency.exponentialRampToValueAtTime(42, at + .12); g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(.001, at + .22); o.connect(g); g.connect(duck); o.start(at); o.stop(at + .25); }

  function tick() {
    const { sky, hour } = state(), t = ctx.currentTime;
    rain.gain.setTargetAtTime(sky === 'storm' ? .05 : sky === 'rain' ? .028 : 0, t, 1);
    sea.gain.setTargetAtTime((hour >= 19 || hour < 6 ? .1 : .04) * (.6 + .4 * Math.sin(t / 3.4)), t, .4);
    if (!song) return;
    const s = song, beat = 60 / s.bpm / 4;
    if (s.at < t) s.at = t + .05; // 화면이 숨겨져 밀렸을 때
    while (s.at < t + .35) {
      const i = s.step % 16, bar = Math.floor(s.step / 16), deg = s.turn[bar % s.turn.length], at = s.at + (i % 2 ? beat * s.swing : 0), quiet = bar < 2 || bar > s.bars - 3;
      if (i === 0) { for (const k of [0, 2, 4, 6]) tone(at, note(s, deg + k), beat * 17, 'triangle', .05 * s.pad, s.bright * .6, .25); tone(at, note(s, deg, -1), beat * 7, 'sine', .22, 400, .02); }
      if (i === 10) tone(at, note(s, deg + 4, -1), beat * 5, 'sine', .15, 400, .02);
      if (s.pluck && [0, 3, 6, 8, 11, 14].includes(i) && s.roll() < s.pluck) tone(at, note(s, deg + [0, 2, 4, 7][Math.floor(s.roll() * 4)], 1), beat * 5, 'triangle', .07, s.bright);
      const r = s.riff[(i + (bar % 4 === 3 ? 5 : 0)) % 16];
      if (!quiet && r !== null && bar % 8 > 1 && s.roll() < s.lead) tone(at, note(s, deg + r, 1), beat * 6, 'sine', .08, s.bright, .02);
      if (s.drums && !quiet) { if (i === 0 || (i === 10 && s.drums > .4)) kick(at, .38 * s.drums); if (i === 4 || i === 12) hit(at, 1500, .13, .09 * s.drums, 'bandpass'); if (i % 2 === 0) hit(at, 7000, .035, .035 * s.drums); }
      if (s.roll() < .05) hit(at, 5000, .008, .03); // 바늘 튀는 소리
      s.at += beat; s.step++;
      if (bar >= s.bars) { song = null; setTimeout(() => on && next(), 1500); break; }
    }
  }
  /** DJ는 마을에서 실제로 있었던 일만 말한다 */
  async function announce(name) {
    const { hour, sky, temp, block } = state();
    if (spoken === block) { return; }
    spoken = block;
    let news = '';
    try { const p = await get('/api/paper'), a = p?.articles[block % Math.min(3, p.articles.length || 1)]; if (a) news = ` 오늘 아침 신문에는 ‘${a.title}’ 소식이 실렸어요.`; } catch { /* 신문이 없으면 말하지 않는다 */ }
    if (!on) return;
    const sound = { clear: '맑은', cloudy: '구름 낀', rain: '비 내리는', snow: '눈 오는', storm: '바람이 거센' }[sky], part = hour < 6 ? '새벽' : hour < 11 ? '아침' : hour < 17 ? '낮' : hour < 20 ? '저녁' : '밤';
    const text = `새벽 두 시 에프엠, ${name}입니다. ${sound} ${part}, 바깥은 ${temp}도예요.${news} 이어서 ${title.textContent}, 들어 보세요.`;
    dj.textContent = text; dj.hidden = false; setTimeout(() => { if (dj.textContent === text) dj.hidden = true; }, 16000);
    if (!voice || !('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text); u.lang = 'ko-KR'; u.rate = .95; u.volume = Math.min(1, volume * 1.4);
    const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith('ko') && x.localService); if (v) u.voice = v;
    u.onstart = () => duck.gain.setTargetAtTime(.3, ctx.currentTime, .2); u.onend = u.onerror = () => duck.gain.setTargetAtTime(1, ctx.currentTime, .6);
    speechSynthesis.speak(u);
  }
  return {
    hush: () => { if (on) stop(); }, choose: (id) => { source = id; localStorage.setItem('radio-source', id); },
    table: () => ({ source, now: programAt(state().hour)[1], list: PROGRAMS.map(([from, name]) => ({ from, name, moods: FIT[name] })) }),
  };
}
