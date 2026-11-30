import { requireMe } from '@/lib/auth';
import { isDemo } from '@/lib/db';
import { AppShell } from '@/components/app-shell';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  return (
    <AppShell me={me} demo={isDemo}>
      {children}
    </AppShell>
  );
}
