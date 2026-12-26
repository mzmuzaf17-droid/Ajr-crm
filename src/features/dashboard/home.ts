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
/** One day of this month: orders placed and how they went, the ones the ROP confirmed, new leads, and clients who came close to an order. */
export interface HomeDay {
  day: number;
  sum: number;
  count: number;
  won: number;
  way: number;
  lost: number;
  ok_sum: number;
  ok_count: number;
  leads: number;
  near: number;
}

/** `public.home_summary` (20261229000000_u39_home_days.sql): what each number means is written there. */
export interface HomeSummary {
  today: string;
  placed_sum: number;
  placed_count: number;
  placed_today: number;
  /** Last month by the same day and time. */
  placed_before: number;
  confirmed_sum: number;
  confirmed_count: number;
  leads: number;
  leads_today: number;
  leads_before: number;
  expected: number;
  expected_today: number;
  /** Operators only. */
  pay: Pay | null;
  day: {
    total: number;
    before: number;
    points: { minute: number; sum: number }[];
    hours: { hour: number; sum: number; count: number }[];
    prev: { hour: number; sum: number }[];
  };
  month: {
    total: number;
    before: number;
    points: { day: number; sum: number }[];
    days: HomeDay[];
    prev: { day: number; sum: number }[];
  };
  year: { total: number; points: MonthSum[]; first: MonthSum | null; last: MonthSum | null };
}

export async function loadHome(tx: Tx): Promise<HomeSummary> {
  const [row] = await tx.q<{ r: HomeSummary }>('select public.home_summary() as r');
  return row!.r;
}
