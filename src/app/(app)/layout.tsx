import { AppShell } from '@/components/app-shell';
import { db, requireMe } from '@/lib/auth';
import { isDemo } from '@/lib/db';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const products = await db(me, (tx) =>
    tx.q<{ id: string; name: string; price: number }>(
      'select id, name, price from public.products where is_active order by sort, name',
    ),
  );
  return (
    <AppShell me={me} demo={isDemo} products={products}>
      {children}
    </AppShell>
  );
}
