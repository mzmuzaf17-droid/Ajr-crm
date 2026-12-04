import 'server-only';
import type { Tx } from '@/lib/db/driver';

export type TaskLead = {
  id: string;
  full_name: string;
  product_name: string | null;
  pipeline: 'lidlar' | 'baza';
};

export async function findTaskLeads(tx: Tx, term: string): Promise<TaskLead[]> {
  return tx.q<TaskLead>(
    `select id, full_name, product_name, pipeline
     from public.v_leads
     where strpos(lower(full_name), lower($1)) > 0
     order by starts_with(lower(full_name), lower($1)) desc, is_open desc, updated_at desc, id
     limit 15`,
    [term],
  );
}
