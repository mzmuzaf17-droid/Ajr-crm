import { Card, PageHeader } from '@/components/ui';
import { db, requireMe } from '@/lib/auth';
import { NewLeadForm } from './new-lead-form';

export const metadata = { title: 'Yangi lid' };

export default async function NewLeadPage() {
  const me = await requireMe(['operator', 'manager', 'admin']);
  const { products, rooms } = await db(me, async (tx) => ({
    products: await tx.q<{ name: string }>('select name from public.products where is_active order by sort'),
    rooms: me.role === 'admin' ? await tx.q<{ id: string; name: string }>('select id, name from public.rooms where is_active order by name') : [],
  }));
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <PageHeader
        title="Yangi lid"
        subtitle={me.role === 'operator' ? 'Qo‘lda yoki kiruvchi qo‘ng‘iroqdan. Lid darhol sizga biriktiriladi.' : 'Qo‘lda yoki kiruvchi qo‘ng‘iroqdan.'}
      />
      <Card className="p-5">
        <NewLeadForm products={products.map((p) => p.name)} rooms={rooms} isAdmin={me.role === 'admin'} />
      </Card>
    </div>
  );
}
