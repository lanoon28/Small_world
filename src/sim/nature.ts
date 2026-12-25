// 사람과 자연이 만나는 일. 한 시간에 한 번, 실제로 그 자리에 있는 사람과 동물만 본다.
import { around, chase, plantable, raiders } from './eco.ts';
import { colorName, G, round, speciesName, type Species } from './genes.ts';
import { places } from './map.ts';
import { random } from './rng.ts';
import { away, roleOf } from './roles.ts';
import { civilDay, HOUR, secondOfDay } from './time.ts';
import { log, type Context } from './types.ts';
import { isBad, isDark } from './weather.ts';

const ORDER: [Species, number][] = [['fox', 0.9], ['butterfly', 0.35], ['rabbit', 0.3]];

export function encounters(c: Context): void {
  const { w, t } = c, eco = w.eco, day = civilDay(t), hour = Math.floor(secondOfDay(t) / HOUR), roll = () => random(w.rng, w.seed, 'nature');
  if (isDark(t) || isBad(w.weather.kind)) return;
  for (const p of w.people) {
    const a = p.action;
    if (!a || a.begun === null || p.goal || away(w, p.id) || !places[p.place]!.outdoor) continue;
    for (const [sp, chance] of ORDER) {
      if (day - (eco.saw[p.id] ?? 0) < (sp === 'fox' ? 1 : 2)) continue;
      const seen = around(w, p.place, sp);
      if (!seen.length || roll() > chance) continue;
      const one = seen[Math.floor(roll() * seen.length)]!, color = colorName(sp, one.g[G.color]!);
      const n = Math.min(5, seen.filter((x) => colorName(sp, x.g[G.color]!) === color).length);
      eco.saw[p.id] = day;
      p.boredom = Math.max(0, p.boredom - 8);
      log(c, 'sighting', p.id, p.place, `${color} ${speciesName[sp]}`, '', { cause: a.seq, data: { species: sp, n, animal: one.id } });
      break;
    }
    if (roleOf(w, p.id) === 'hina' && hour === 10 && p.place === 'flowers' && a.kind === 'work') {
      const free = plantable(eco);
      if (free.length < 12) continue; // 꽃밭이 비었을 때만 심는다
      for (let i = 0; i < 2; i++) {
        const k = free.splice(Math.floor(roll() * free.length), 1)[0]!;
        eco.flowers.push({ c: k, e: 0.5, n: 0.2, g: [round(roll(), 100), round(Math.max(0, Math.min(1, eco.warm / 32 + 0.05)), 100), 0.6], p: null, born: t });
      }
      log(c, 'planted', p.id, p.place, '꽃 심기', '꽃밭에 빈자리가 많음', { cause: a.seq, data: { n: 2 } });
    }
    if (roleOf(w, p.id) === 'sora' && p.place === 'farm' && a.kind === 'work' && day - eco.raid >= 3) {
      const thieves = raiders(eco);
      if (thieves.length < 4) continue;
      eco.raid = day;
      log(c, 'raid', p.id, p.place, '토끼 쫓기', '밭의 싹을 뜯어 먹음', { cause: a.seq, data: { n: thieves.length } });
      chase(eco, roll);
    }
  }
}
