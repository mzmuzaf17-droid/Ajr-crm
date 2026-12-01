import 'server-only';
import type { Tx } from '@/lib/db/driver';

export type RatingPeriod = 'day' | 'month';
export interface RatingRow {
  place: number;
  user_id: string;
  full_name: string;
  orders: number;
  total: number;
  plan: number | null;
  progress: number | null;
  is_me: boolean;
}

/** Room rating (docs/loyiha.md 13.5): by confirmed orders, ties by sum. Pay is never part of it. */
export function loadRating(tx: Tx, period: RatingPeriod): Promise<RatingRow[]> {
  return tx.q<RatingRow>('select * from public.rating($1)', [period]);
}
