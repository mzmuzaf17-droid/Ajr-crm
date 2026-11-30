import type { LostKind, Stage, TaskKind } from '@/lib/labels';

export interface LeadTag {
  id: string;
  name: string;
  color: string;
}

export interface LeadRow {
  id: string;
  customer_id: string;
  room_id: string | null;
  assigned_to: string | null;
  assigned_at: Date | null;
  batch_id: string | null;
  stage: Stage;
  lost_kind: LostKind | null;
  lost_note: string | null;
  full_name: string | null;
  region_id: string | null;
  district_id: string | null;
  street_address: string | null;
  landmark: string | null;
  product_interest: string | null;
  phone_invalid: boolean;
  is_returning: boolean;
  ord_number: string | null;
  order_total: number | null;
  order_review: 'pending' | 'confirmed' | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  attempts_count: number;
  no_answer_count: number;
  first_attempt_at: Date | null;
  last_attempt_at: Date | null;
  closed_at: Date | null;
  last_activity_at: Date;
  locked_by: string | null;
  locked_until: Date | null;
  version: number;
  created_at: Date;
  phone_masked: string;
  source_name: string | null;
  source_kind: string | null;
  assignee_name: string | null;
  room_name: string | null;
  region_name: string | null;
  district_name: string | null;
  refuse_reason_name: string | null;
  next_task_id: string | null;
  next_task_kind: TaskKind | null;
  next_task_at: Date | null;
  next_task_note: string | null;
  has_open_task: boolean;
  is_red: boolean;
  waiting_minutes: number | null;
  is_open: boolean;
  items_label: string;
  cart_total: number;
  cart_lines: number;
  /** When the lead entered its current stage (S18, AC-104). */
  stage_changed_at: Date;
  /** Kanban column money (AC-103): cart total while open, order total when ordered, 0 when lost. */
  deal_value: number;
  tags: LeadTag[];
  /** Pinned note at the top of the card (S19, AC-115). */
  pinned_note: string | null;
  queue_group?: number;
}
