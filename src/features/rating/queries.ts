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

export interface RoomRow {
  place: number;
  room_id: string;
  room: string;
  rop: string | null;
  operators: number;
  orders: number;
  total: number;
  progress: number | null;
  is_mine: boolean;
}

/** Rooms against each other (U34), by the same rule. Everybody sees the totals; never pay or a plan amount. */
export function loadRooms(tx: Tx, period: RatingPeriod): Promise<RoomRow[]> {
  return tx.q<RoomRow>('select * from public.rooms_rating($1)', [period]);
}
