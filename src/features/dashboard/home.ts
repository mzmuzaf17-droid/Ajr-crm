import type { Tx } from '@/lib/db/driver';

export interface Pay {
  percent: number;
  commission: number;
  bonus: number;
  total: number;
  bonus_step: number;
  bonus_amount: number;
  to_next_bonus: number;
}
type MonthSum = { month: number; sum: number };

/** `public.home_summary` (20261224000600_u34_home.sql): what each number means is written there. */
export interface HomeSummary {
  today: string;
  placed_sum: number;
  placed_count: number;
  confirmed_sum: number;
  confirmed_count: number;
  leads: number;
  leads_today: number;
  expected: number;
  expected_today: number;
  /** Operators only. */
  pay: Pay | null;
  day: { total: number; before: number; points: { minute: number; sum: number }[] };
  month: { total: number; before: number; points: { day: number; sum: number }[] };
  year: { total: number; points: MonthSum[]; first: MonthSum | null; last: MonthSum | null };
}

export async function loadHome(tx: Tx): Promise<HomeSummary> {
  const [row] = await tx.q<{ r: HomeSummary }>('select public.home_summary() as r');
  return row!.r;
}
