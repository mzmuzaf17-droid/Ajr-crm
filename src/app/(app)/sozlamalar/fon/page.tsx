import { Badge, buttonClass, Card, EmptyState, PageHeader } from '@/components/ui';
import { retryJob } from '@/features/jobs/actions';
import { db, requireMe } from '@/lib/auth';
import { when } from '@/lib/format';

export const metadata = { title: 'Fon ishlari' };

interface Job {
  id: string;
  kind: string;
  attempts: number;
  last_error: string | null;
  run_at: string;
  done_at: string | null;
  failed_at: string | null;
  created_at: string;
}

const KIND: Record<string, string> = { 'telegram.alert': 'Telegram ogohlantirish' };

/** Admin: the outbox — what the server sends in the background, what waits and what failed. */
export default async function JobsPage() {
  const me = await requireMe(['admin']);
  const jobs = await db(me, (tx) => tx.q<Job>('select * from public.outbox_list()'));
  return (
    <>
      <PageHeader
        title="Fon ishlari"
        subtitle="Server orqa fonda bajaradigan ishlar: Telegram xabarlari va boshqalar."
      />
      {jobs.length === 0 ? (
        <EmptyState title="Hozircha fon ishi yo‘q">
          Telegram ogohlantirishi yuborilishi bilan shu yerda ko‘rinadi.
        </EmptyState>
      ) : (
        <Card className="min-w-0 overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-subtle">
              <tr className="border-b border-line">
                <th className="px-4 py-3 font-semibold">Ish</th>
                <th className="px-4 py-3 font-semibold">Holat</th>
                <th className="px-4 py-3 text-right font-semibold">Urinish</th>
                <th className="px-4 py-3 font-semibold">Yaratildi</th>
                <th className="px-4 py-3 font-semibold">Xato</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id} className="border-b border-line">
                  <td className="px-4 py-3">{KIND[j.kind] ?? j.kind}</td>
                  <td className="px-4 py-3">
                    {j.done_at ? (
                      <Badge>Bajarildi</Badge>
                    ) : j.failed_at ? (
                      <Badge className="text-danger">To‘xtadi</Badge>
                    ) : (
                      <Badge>Kutmoqda · {when(j.run_at)}</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{j.attempts}</td>
                  <td className="px-4 py-3 text-subtle">{when(j.created_at)}</td>
                  <td className="max-w-64 truncate px-4 py-3 text-subtle" title={j.last_error ?? undefined}>
                    {j.last_error ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {j.failed_at && (
                      <form action={retryJob}>
                        <input type="hidden" name="id" value={j.id} />
                        <button className={buttonClass('outline', 'sm')}>Qayta urinish</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
