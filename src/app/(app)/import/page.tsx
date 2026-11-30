import { Card, CardTitle, PageHeader } from '@/components/ui';
import { db, requireMe } from '@/lib/auth';
import { when } from '@/lib/format';
import { ImportForm } from './import-form';

export const metadata = { title: 'Import' };

/** S20: leads from a CSV / XLSX file (AC-120..AC-122). Manager — own room; admin — chosen room. */
export default async function ImportPage() {
  const me = await requireMe(['manager', 'admin']);
  const data = await db(me, async (tx) => ({
    rooms: me.role === 'admin' ? await tx.q<{ id: string; name: string }>('select id, name from public.rooms where is_active order by name') : [],
    recent: await tx.q<{ id: string; file_name: string; created_at: Date; created: number; returning_customers: number; duplicates: number; errors: number; room: string; who: string | null }>(
      `select i.id, i.file_name, i.created_at, i.created, i.returning_customers, i.duplicates, i.errors, r.name as room, p.full_name as who
       from public.imports i join public.rooms r on r.id = i.room_id left join public.profiles p on p.id = i.created_by
       order by i.created_at desc limit 20`,
    ),
  }));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Lidlarni fayldan yuklash"
        subtitle={me.role === 'manager' ? `${me.room_name} · lidlar shu xonaga taqsimlanmagan bo‘lib tushadi` : 'Lidlar tanlangan xonaga taqsimlanmagan bo‘lib tushadi'}
      />
      <ImportForm rooms={data.rooms} needsRoom={me.role === 'admin'} />
      <Card className="p-5">
        <CardTitle>Oxirgi importlar</CardTitle>
        {data.recent.length === 0 ? (
          <p className="text-sm text-subtle">Hali import qilinmagan.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm" data-testid="imports">
              <thead className="bg-muted text-left text-xs text-subtle">
                <tr>
                  {['Fayl', 'Xona', 'Kim', 'Qachon', 'Yaratildi', 'Eski mijoz', 'Avval yuklangan', 'Xato'].map((h) => (
                    <th key={h} className="px-3 py-2 font-semibold first:px-5">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.recent.map((i) => (
                  <tr key={i.id}>
                    <td className="px-5 py-2 font-semibold">{i.file_name}</td>
                    <td className="px-3 py-2">{i.room}</td>
                    <td className="px-3 py-2">{i.who ?? '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-subtle">{when(i.created_at)}</td>
                    <td className="px-3 py-2 tabular-nums">{i.created}</td>
                    <td className="px-3 py-2 tabular-nums">{i.returning_customers}</td>
                    <td className="px-3 py-2 tabular-nums">{i.duplicates}</td>
                    <td className="px-3 py-2 tabular-nums">{i.errors}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
