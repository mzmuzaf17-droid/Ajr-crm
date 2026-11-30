import type { Tx } from '@/lib/db/driver';
import type { LostKind, Stage } from '@/lib/labels';

/**
 * Global search (S23, AC-152): a name, a full phone (≥ 9 digits) or the last four digits that
 * lists show (+998 90 *** 45 67). Runs as the user: RLS decides what is found.
 */
export function searchTerms(raw: string): { name: string | null; phone: string | null; last4: string | null } | null {
  const q = raw.trim().slice(0, 60);
  const digits = q.replace(/\D/g, '');
  if (/^[\d\s()+-]+$/.test(q)) {
    if (digits.length >= 9) return { name: null, phone: q, last4: null };
    if (digits.length === 4) return { name: null, phone: null, last4: digits };
    return null;
  }
  return q.length >= 2 ? { name: q, phone: null, last4: null } : null;
}

export interface SearchHit {
  id: string;
  full_name: string | null;
  phone_masked: string;
  stage: Stage;
  lost_kind: LostKind | null;
  assignee_name: string | null;
  is_open: boolean;
}

export async function searchLeads(tx: Tx, raw: string): Promise<SearchHit[]> {
  const t = searchTerms(raw);
  if (!t) return [];
  return tx.q<SearchHit>(
    `select v.id, v.full_name, v.phone_masked, v.stage, v.lost_kind, v.assignee_name, v.is_open
     from public.v_leads v
     where ($1::text is not null and position(lower($1) in lower(coalesce(v.full_name, ''))) > 0)
        or ($2::text is not null and v.id in (select public.find_leads_by_phone($2)))
        or ($3::text is not null and right(replace(v.phone_masked, ' ', ''), 4) = $3)
     order by v.is_open desc, v.last_activity_at desc
     limit 8`,
    [t.name, t.phone, t.last4],
  );
}
