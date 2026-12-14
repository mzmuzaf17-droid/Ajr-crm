import type { Me } from '@/lib/auth';
import { db } from '@/lib/auth';
import { localDateISO } from '@/lib/format';
import type { Role } from '@/lib/labels';

export const REPORT_ROLES: Role[] = ['admin', 'rop', 'accountant'];

export interface SalaryRow {
  room_name: string | null;
  user_id: string;
  operator_name: string;
  leads: number;
  orders: number;
  orders_sum: number;
  success: number;
  success_sum: number;
  refused: number;
  pay: number;
}

/** "?oy=2026-12" → '2026-12'; anything else → this month (Tashkent). */
export const parseMonth = (v: string | null | undefined) =>
  v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : localDateISO().slice(0, 7);

/** Rows of public.salary_report for the month; the function checks the role and the ROP's room. */
export const loadSalary = (me: Me, month: string) =>
  db(me, (tx) =>
    tx.q<SalaryRow>(
      `select room_name, user_id, operator_name, leads, orders, orders_sum::float8 as orders_sum, success,
         success_sum::float8 as success_sum, refused, pay::float8 as pay
       from public.salary_report($1::date) order by room_name nulls last, operator_name`,
      [`${month}-01`],
    ),
  );

const KEYS = ['leads', 'orders', 'orders_sum', 'success', 'success_sum', 'refused', 'pay'] as const;
export const totals = (rows: SalaryRow[]) =>
  Object.fromEntries(KEYS.map((k) => [k, rows.reduce((s, r) => s + Number(r[k]), 0)])) as Record<
    (typeof KEYS)[number],
    number
  >;
