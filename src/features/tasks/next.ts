import type { Bucket } from './queries';

interface Item {
  id: string;
  lead_id: string | null;
  bucket: Bucket;
}

/**
 * Who comes after `id` in the queue: the next one due by tonight, then those passed over before, and only then the
 * coming days. `finished`: the result closes every call of that client, so none of them is next.
 */
export function nextInQueue<T extends Item>(list: T[], id: string, finished = false): T | null {
  const at = list.findIndex((t) => t.id === id);
  const lead = finished ? list[at]?.lead_id : null;
  const rest = list.map((t, i) => ({ t, i })).filter(({ t }) => t.id !== id && !(lead && t.lead_id === lead));
  const due = rest.filter(({ t }) => t.bucket !== 'later');
  const from = due.length ? due : rest;
  return (from.find(({ i }) => i > at) ?? from[0])?.t ?? null;
}
