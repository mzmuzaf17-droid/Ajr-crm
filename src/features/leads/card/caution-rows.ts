/** B3.1: questionnaire warnings from public.lead_cautions (the rules live in Postgres; here only grouping for the screen). */
export type CautionKind = 'pregnancy' | 'chronic' | 'allergy' | 'age';

export interface Caution {
  /** null — the lead has no product yet */
  product_id: string | null;
  kind: CautionKind;
  /** warn — risky answer or age; ask — the product has a rule but the question was not asked */
  status: 'warn' | 'ask';
  answer: string | null;
  rule: string | null;
}

export const CAUTION_LABEL: Record<CautionKind, string> = {
  pregnancy: 'Homiladorlik / emizish',
  chronic: 'Surunkali kasallik',
  allergy: 'Allergiya',
  age: 'Yosh',
};
const ORDER: CautionKind[] = ['pregnancy', 'chronic', 'allergy', 'age'];

export interface CautionGroup {
  kind: CautionKind;
  answer: string | null;
  /** one line per product that has its own rule */
  rules: { product: string; rule: string }[];
}

/** Rows of the chosen products, one group per question. */
export function groupCautions(rows: Caution[], productIds: string[], names: Map<string, string>) {
  const ids: (string | null)[] = productIds.length ? productIds : [null];
  const mine = rows.filter((r) => ids.includes(r.product_id));
  const groups = (status: Caution['status']): CautionGroup[] =>
    ORDER.flatMap((kind) => {
      const list = mine.filter((r) => r.kind === kind && r.status === status);
      if (!list.length) return [];
      return [
        {
          kind,
          answer: list[0]!.answer,
          rules: list.flatMap((r) =>
            r.rule ? [{ product: (r.product_id && names.get(r.product_id)) || 'Mahsulot', rule: r.rule }] : [],
          ),
        },
      ];
    });
  return { warn: groups('warn'), ask: groups('ask') };
}
