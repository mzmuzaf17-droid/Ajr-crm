/**
 * "Kasallik skriptlari" (U36, U37): what an operator has to know about an illness during a call. The texts
 * themselves are in illness-texts.ts.
 */
import { plain } from '@/lib/places';
import { ILLNESSES } from './illness-texts';

export { ILLNESSES };

/** Places on the drawing of the body (illness-art.tsx). */
export type Spot =
  | 'brain'
  | 'head'
  | 'eye'
  | 'ear'
  | 'nose'
  | 'mouth'
  | 'throat'
  | 'heart'
  | 'lungs'
  | 'liver'
  | 'stomach'
  | 'belly'
  | 'kidney'
  | 'back'
  | 'hip'
  | 'bladder'
  | 'low'
  | 'muscle'
  | 'hand'
  | 'knee'
  | 'kneeL'
  | 'leg'
  | 'foot'
  | 'vessel'
  | 'body';
export type Picture =
  | 'vessel'
  | 'sugar'
  | 'cells'
  | 'sleep'
  | 'joint'
  | 'gut'
  | 'plaque'
  | 'vein'
  | 'gland'
  | 'nerve'
  | 'bone'
  | 'spine'
  | 'colon'
  | 'liver'
  | 'airway'
  | 'prostate'
  | 'womb'
  | 'kidney'
  | 'curve';
export type Tone = 'ok' | 'mid' | 'hi';
export interface Zone {
  /** numbers under this one; null: all the rest */
  below: number | null;
  label: string;
  tone: Tone;
  say: string;
  /** the stage this number means, by its name */
  stage?: string;
}
export interface Stage {
  name: string;
  text: string;
  tone: Tone;
}
/** Groups of the pages, in the order of the tabs. */
export const GROUPS = [
  ['yurak', 'Yurak, tomir'],
  ['qon', 'Qand, qon'],
  ['asab', 'Asab, uyqu'],
  ['suyak', 'Bo‘g‘im, suyak'],
  ['hazm', 'Oshqozon, jigar'],
  ['nafas', 'Nafas'],
  ['jinsiy', 'Siydik, jinsiy'],
] as const;
export type Group = (typeof GROUPS)[number][0];

export interface Illness {
  id: string;
  group: Group;
  tab: string;
  title: string;
  /** beginnings of words the client uses for it; a space at the end: the whole word */
  stems: string[];
  /** what happens in the body, in plain words */
  plain: string;
  /** `at` null: a remark, not a place on the body */
  symptoms: { text: string; at: Spot | null }[];
  /** how it goes on, from light to heavy; `heading` when these are kinds rather than stages */
  stages: { heading?: string; list: Stage[] };
  consequences: { title: string; text: string; at: Spot }[];
  organs: Spot[];
  picture: { kind: Picture; healthy: string; ill: string };
  scale?: { question: string; sample: string; min: number; max: number; zones: Zone[] };
  nutrients: {
    name: string;
    symbol: string;
    /** 0 not proven, 1 weak evidence, 2 may help */
    proof: 0 | 1 | 2;
    /** helps only when the body lacks it */
    lacking: boolean;
    why: string;
    evidence: string;
    care: string;
  }[];
  treatment: { title: string; text: string }[];
  /** when to call 103 or a doctor at once */
  urgent: string;
  questions: string[];
  say: string;
  sources: { name: string; url: string }[];
}

/** What is marked for one client: by illness id. */
export type Marked = Record<string, { symptoms: string[]; stage: string | null }>;

export const PROOF = ['Foydasi isbotlanmagan', 'Dalil kuchsiz', 'Yordam berishi mumkin'] as const;

/** Haemoglobin: the limit depends on the gender, so the zones are made when it is known. */
export function zonesOf(x: Illness, gender: string | null): Zone[] {
  if (x.id !== 'temir') return x.scale?.zones ?? [];
  const heavy: Zone[] = [
    {
      below: 80,
      label: '80 dan past',
      tone: 'hi',
      stage: 'Og‘ir',
      say: 'Juda past. Bugunoq shifokorga borishini ayting.',
    },
    {
      below: 110,
      label: '80 – 109',
      tone: 'hi',
      stage: 'O‘rta',
      say: 'Gemoglobin past. Sababini shifokor topadi.',
    },
  ];
  const light = (limit: number): Zone => ({
    below: limit,
    label: `110 – ${limit - 1}`,
    tone: 'mid',
    stage: 'Yengil',
    say: 'Biroz past. Homiladorda 110 dan yuqori bo‘lsa, normal. Shifokor tekshirsin.',
  });
  const fine = (limit: number): Zone => ({
    below: null,
    label: `${limit} va yuqori`,
    tone: 'ok',
    say: 'Gemoglobin chegaradan past emas.',
  });
  if (gender === 'ayol') return [...heavy, light(120), fine(120)];
  if (gender === 'erkak') return [...heavy, { ...light(130), say: 'Biroz past. Sababini shifokor topadi.' }, fine(130)];
  return [
    ...heavy,
    light(120),
    {
      below: 130,
      label: '120 – 129',
      tone: 'mid',
      say: 'Erkakda past, ayolda chegaradan past emas. Jinsini so‘rang.',
    },
    fine(130),
  ];
}

/** Where a typed number stands: its zone and the place of the mark, % from the left. Null: not a number yet. */
export function readScale(x: Illness, zones: Zone[], typed: string): { zone: Zone; left: number } | null {
  const v = Number(typed.trim().replace(',', '.'));
  if (!x.scale || !zones.length || !typed.trim() || !Number.isFinite(v) || v < 0) return null;
  const k = zones.findIndex((z) => z.below === null || v < z.below);
  const from = k ? zones[k - 1]!.below! : x.scale.min;
  const to = zones[k]!.below ?? x.scale.max;
  const part = Math.min(0.97, Math.max(0.03, (v - from) / (to - from)));
  return { zone: zones[k]!, left: ((k + part) / zones.length) * 100 };
}

const spaced = (text: string) =>
  ` ${plain(text)
    .split(/[^a-z0-9]+/)
    .join(' ')} `;
const STEMS = ILLNESSES.map((x) => ({ id: x.id, stems: x.stems.map((s) => ` ${plain(`${s}|`).slice(0, -1)}`) }));

/** The illnesses a text speaks of ("Bosimi baland, qandi bor" → bosim, diabet), the first one said first. */
export function illnessesIn(text: string): string[] {
  const t = spaced(text);
  return STEMS.map(({ id, stems }) => ({ id, at: Math.min(...stems.map((s) => t.indexOf(s)).filter((i) => i >= 0)) }))
    .filter((x) => Number.isFinite(x.at))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.id);
}

export const illnessById = (id: string | null | undefined) => ILLNESSES.find((x) => x.id === id);

/** Search by what the client complains of. */
export function findIllness(query: string): { illness: Illness; symptoms: string[] }[] {
  const q = plain(query);
  if (q.length < 3) return [];
  return ILLNESSES.flatMap((illness) => {
    const symptoms = illness.symptoms.filter((s) => s.at && plain(s.text).includes(q)).map((s) => s.text);
    return symptoms.length ||
      plain(`${illness.tab} ${illness.title}`).includes(q) ||
      illnessesIn(query).includes(illness.id)
      ? [{ illness, symptoms }]
      : [];
  });
}
