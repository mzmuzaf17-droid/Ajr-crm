/** B3.2: finds forbidden promises in a text. The list itself is public.claim_rules (the admin edits it). */
export interface ClaimRule {
  /** the last word is a beginning: "davola" finds "davolaydi", "davolash" */
  phrase: string;
  hint: string | null;
  /** comma separated phrases that are fine: "dori emas, dorixona" */
  exceptions: string | null;
}

export interface ClaimHit {
  /** as written in the text */
  found: string;
  hint: string | null;
}

const CYRILLIC: Record<string, string> = {
  ...{ а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l' },
  ...{ м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh' },
  ...{ ъ: '', ь: '', ы: 'i', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h' },
};

interface Word {
  key: string;
  start: number;
  end: number;
}

/** Words as comparable keys: lower case, Latin, no apostrophes; "%" is the word "foiz". */
function words(text: string): Word[] {
  return Array.from(text.matchAll(/[\p{L}\p{N}'‘’ʻʼ`´]+|%/gu), (m) => ({
    key:
      m[0] === '%'
        ? 'foiz'
        : m[0]
            .toLowerCase()
            .replace(/['‘’ʻʼ`´]/g, '')
            .replace(/^е/, 'ye')
            .replace(/[а-яёўқғҳ]/g, (c) => CYRILLIC[c] ?? c),
    start: m.index,
    end: m.index + m[0].length,
  })).filter((w) => w.key);
}

const startsAt = (text: Word[], phrase: Word[], i: number) =>
  phrase.length > 0 &&
  i + phrase.length <= text.length &&
  phrase.every((p, k) => {
    const key = text[i + k]!.key;
    return k === phrase.length - 1 ? key.startsWith(p.key) : key === p.key;
  });

/** One hit per rule: the first place that is not covered by an exception. */
export function findClaims(text: string, rules: ClaimRule[]): ClaimHit[] {
  const all = words(text);
  if (!all.length) return [];
  return rules.flatMap((rule) => {
    const phrase = words(rule.phrase);
    const fine = new Set<number>();
    for (const e of (rule.exceptions ?? '').split(',').map(words))
      all.forEach((_, i) => startsAt(all, e, i) && e.forEach((_, k) => fine.add(i + k)));
    const i = all.findIndex((_, at) => startsAt(all, phrase, at) && !phrase.every((_, k) => fine.has(at + k)));
    return i < 0 ? [] : [{ found: text.slice(all[i]!.start, all[i + phrase.length - 1]!.end), hint: rule.hint }];
  });
}
