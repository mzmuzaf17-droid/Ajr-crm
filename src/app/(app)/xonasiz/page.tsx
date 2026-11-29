import Link from 'next/link';
import { Card, EmptyState, PageHeader } from '@/components/ui';
import type { LeadRow } from '@/features/leads/types';
import { db, requireMe } from '@/lib/auth';
import { when } from '@/lib/format';
import { SendToRoom } from './send-to-room';

export const metadata = { title: 'Xonasiz lidlar' };

export default async function RoomlessPage() {
  const me = await requireMe(['admin']);
  const { rows, rooms } = await db(me, async (tx) => ({
    rows: await tx.q<LeadRow>('select * from public.v_leads where room_id is null order by created_at'),
    rooms: await tx.q<{ id: string; name: string }>('select id, name from public.rooms where is_active order by name'),
  }));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Xonasiz lidlar" subtitle="Manbasi hech bir xonaga bog‘lanmagan arizalar. Xonaga yuboring yoki manbani xonaga bog‘lang (Sozlamalar)." />
      {rows.length === 0 ? (
        <EmptyState title="Xonasiz lid yo‘q" />
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {rows.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-48 flex-1">
                  <Link href={`/lid/${l.id}`} className="font-semibold hover:underline">
                    {l.full_name ?? 'Ismsiz'}
                  </Link>
                  <div className="text-xs text-subtle">
                    {l.phone_masked} · {l.source_name} · {when(l.created_at)}
                  </div>
                </div>
                <SendToRoom leadId={l.id} rooms={rooms} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
