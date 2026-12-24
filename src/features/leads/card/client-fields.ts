/**
 * The rows of the client panel (U31) join two answers in one line ("Qon bosimi, 4 yil", "38, ayol").
 * Here the typed line is split back into what the database keeps.
 */
import { plain } from '@/lib/places';

const SINCE = /(kun|hafta|oy|yil|bolalik|tug‘ma)/i;

export const joinAnswers = (...v: (string | number | null | undefined)[]) =>
  v.filter((x) => x !== null && x !== undefined && x !== '').join(', ');

/** "Qon bosimi, 4 yil" → the problem and since when. */
export function parseProblem(text: string): { problem: string; since: string } {
  const t = text.trim();
  const at = t.lastIndexOf(',');
  const tail = t.slice(at + 1).trim();
  if (at > 0 && tail.length <= 40 && SINCE.test(tail)) return { problem: t.slice(0, at).trim(), since: tail };
  return { problem: t, since: '' };
}

/** "38, ayol", "38 yosh erkak", "ayol" → age and gender; null when neither can be read. */
export function parseAgeGender(text: string): { age: string; gender: '' | 'ayol' | 'erkak' } | null {
  const t = text.toLowerCase();
  if (!t.trim()) return { age: '', gender: '' };
  const age = /(?:^|\D)(\d{1,3})(?:\D|$)/.exec(t)?.[1] ?? '';
  const gender = /ayol|qiz/.test(t) ? 'ayol' : /erkak|o[‘'’ʻ`]?g[‘'’ʻ`]?il/.test(t) ? 'erkak' : '';
  if (!age && !gender) return null;
  if (age && Number(age) > 120) return null;
  return { age, gender };
}

/** How a script addresses the client: "Madina opa", "Jasur aka", or just the name. */
export const speakTo = (name: string, gender?: string | null) =>
  `${name.trim().split(/\s+/)[0] ?? ''}${gender === 'ayol' ? ' opa' : gender === 'erkak' ? ' aka' : ''}`;

/** The script for the client's problem: the words of its title are in the problem ("bosimi baland" → "Qon bosimi"). */
export function scriptFor(problem: string, scripts: { id: string; title: string }[]): string | null {
  const words = (t: string) =>
    plain(t)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3);
  const said = words(problem);
  let best: { id: string; n: number } | null = null;
  for (const s of scripts) {
    const n = words(s.title).filter((w) => said.some((x) => x.startsWith(w.slice(0, 5)))).length;
    if (n > (best?.n ?? 0)) best = { id: s.id, n };
  }
  return best?.id ?? null;
}
