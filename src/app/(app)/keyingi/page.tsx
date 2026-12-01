import Link from 'next/link';
import { redirect } from 'next/navigation';
import { EmptyState, PageHeader } from '@/components/ui';
import { db, requireMe } from '@/lib/auth';

export const metadata = { title: 'Keyingi lid' };

const UUID = /^[0-9a-f-]{36}$/i;

/** "Keyingi lid": opens the one lead to work on now (overdue task → oldest new lead → today's task). */
export default async function NextLeadPage({ searchParams }: { searchParams: Promise<{ skip?: string }> }) {
  const me = await requireMe();
  const { skip } = await searchParams;
  const next = await db(me, async (tx) => {
    const [r] = await tx.q<{ r: { id: string; reason: string } | null }>('select public.next_lead($1) as r', [
      skip && UUID.test(skip) ? skip : null,
    ]);
    return r?.r ?? null;
  });
  if (next) redirect(`/lid/${next.id}?keyingi=${next.reason}`);
  return (
    <>
      <PageHeader title="Keyingi lid" />
      <EmptyState title="Hozircha navbatda ish yo‘q">
        Kechikkan vazifa, yangi lid va bugungi vazifa qolmadi.{' '}
        <Link href="/vazifalar" className="font-semibold text-primary hover:underline">
          Vazifalarni ko‘rish
        </Link>
      </EmptyState>
    </>
  );
}
