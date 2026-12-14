'use client';
import { syncRefData, type LossReason } from '@/lib/labels';

/** Rendered before the app, so every client component below reads the admin's stage names and reasons. */
export function RefSync(props: { stages: { code: string; name: string }[]; reasons: LossReason[] }) {
  syncRefData(props);
  return null;
}
