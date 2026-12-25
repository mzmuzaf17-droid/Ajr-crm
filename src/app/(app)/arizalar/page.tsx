import { AutoRefresh } from '@/components/auto-refresh';
import { Card, CardTitle, EmptyState, PageHeader } from '@/components/ui';
import type { FailedApplication } from '@/features/inbound/actions';
import { db, requireMe } from '@/lib/auth';
import { number, when } from '@/lib/format';
import { formatPhone } from '@/lib/phone';
import { FailedList } from './failed-list';

export const metadata = { title: 'Arizalar' };

interface Accepted {
  at: Date;
  source: string;
  phone: string;
  ignored: number;
  ignored_at: Date | null;
}

/** 18.3 (docs/loyiha.md): what the ads and forms sent. The ones without a lead come first: a client waits there. */
export default async function ApplicationsPage() {
  const me = await requireMe(['rop', 'admin']);
  const [failed, [total], accepted] = await db(me, (tx) =>
    Promise.all([
      tx.q<FailedApplication>('select * from public.failed_applications()'),
      tx.q<{ n: number }>('select public.failed_applications_count() as n'),
      tx.q<Accepted>('select * from public.recent_applications()'),
    ]),
  );
  return (
    <>
      <AutoRefresh seconds={30} />
      <PageHeader title="Arizalar" subtitle="Reklama va saytdan kelgan arizalar" />
      <FailedList rows={failed} total={total!.n} now={new Date()} />
      <Card className="overflow-hidden">
        <CardTitle>Oxirgi qabul qilingan arizalar</CardTitle>
        {accepted.length === 0 ? (
          <div className="p-5 pt-2">
            <EmptyState title="Hali ariza kelmagan" />
          </div>
        ) : (
          <table className="w-full text-sm">
            <caption className="sr-only">Oxirgi qabul qilingan arizalar</caption>
            <thead className="border-y border-line bg-muted text-left text-xs text-subtle">
              <tr>
                <th className="py-2 pr-2 pl-5 font-semibold">Vaqti</th>
                <th className="px-2 py-2 font-semibold">Telefon</th>
                <th className="px-2 py-2 font-semibold max-sm:hidden">Manba</th>
                <th className="py-2 pr-5 pl-2 font-semibold">Takror yuborilgan</th>
              </tr>
            </thead>
            <tbody>
              {accepted.map((a, i) => (
                <tr key={i} className="border-b border-line align-top last:border-0">
                  <td className="py-2 pr-2 pl-5">{when(a.at)}</td>
                  <td className="px-2 py-2">
                    <span className="font-semibold whitespace-nowrap tabular-nums">{formatPhone(a.phone)}</span>
                    <span className="block text-xs break-words text-subtle sm:hidden">{a.source}</span>
                  </td>
                  <td className="px-2 py-2 break-words max-sm:hidden">{a.source}</td>
                  <td className="py-2 pr-5 pl-2">
                    {a.ignored > 0 ? (
                      <>
                        {number(a.ignored)} marta
                        <span className="block text-xs text-subtle">oxirgisi {when(a.ignored_at)}</span>
                      </>
                    ) : (
                      <span className="text-subtle">yo‘q</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
