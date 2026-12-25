// 음반점의 장부: 음원 폴더에 있는 곡마다 제목, 노랫말, 분위기, 계절을 적어 둔다. 음원 파일은 건드리지 않는다.
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const MOODS = ['차분한', '밝은', '쓸쓸한', '설레는', '나른한', '힘찬'], SEASONS = ['봄', '여름', '가을', '겨울'];
export type Note = { title: string; mood: string | null; season: string | null; lyrics: string };
export type Track = Note & { file: string; cover: string | null };
const SOUND: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac' }, PICTURE: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const ext = (name: string): string => name.split('.').at(-1)!.toLowerCase(), stem = (name: string): string => name.replace(/\.[^.]+$/, '').normalize('NFC');
export const typeOf = (name: string): string | undefined => SOUND[ext(name)] ?? PICTURE[ext(name)];

export class Albums {
  private folder: string; private path: string;
  constructor(folder: string, path: string) { this.folder = folder; this.path = path; }
  private files(): string[] { try { return readdirSync(this.folder, { withFileTypes: true }).filter((f) => f.isFile() && !f.name.startsWith('.') && typeOf(f.name)).map((f) => f.name).sort(); } catch { return []; } }
  private notes(): Record<string, Note> { try { return JSON.parse(readFileSync(this.path, 'utf8')) as Record<string, Note>; } catch { return {}; } }
  /** 이름이 같은 그림 파일이 있으면 재킷으로 쓴다 */
  list(): Track[] {
    const files = this.files(), notes = this.notes(), covers = files.filter((f) => PICTURE[ext(f)]);
    return files.filter((f) => SOUND[ext(f)]).map((file) => ({ title: stem(file), mood: null, season: null, lyrics: '', ...(Object.hasOwn(notes, file) ? notes[file] : {}), file, cover: covers.find((c) => stem(c) === stem(file)) ?? null }));
  }
  /** 내주어도 되는 이름인지 */
  has(name: string): boolean { return this.files().includes(name); }
  write(file: string, b: Record<string, unknown>): Track {
    if (!this.list().some((t) => t.file === file)) throw new Error('음원 폴더에 없는 곡이다');
    const text = (k: string, max: number): string => { const v = typeof b[k] === 'string' ? (b[k] as string).trim() : ''; if (v.length > max) throw new Error(`${max}자까지 적을 수 있다`); return v; };
    const one = (k: string, from: string[]): string | null => (from.includes(String(b[k])) ? String(b[k]) : null);
    const notes = this.notes(); notes[file] = { title: text('title', 80) || stem(file), mood: one('mood', MOODS), season: one('season', SEASONS), lyrics: text('lyrics', 3000) };
    mkdirSync(dirname(this.path), { recursive: true }); writeFileSync(`${this.path}.tmp`, JSON.stringify(notes, null, 1)); renameSync(`${this.path}.tmp`, this.path);
    return this.list().find((t) => t.file === file)!;
  }
}
