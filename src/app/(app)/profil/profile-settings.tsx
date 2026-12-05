'use client';
import { KeyRound, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useState } from 'react';
import { PasswordForm } from '@/app/(auth)/parol/password-form';
import { browserStore, clearAllDrafts } from '@/lib/drafts';
import { Overlay } from '@/components/overlay';
import { Card, CardTitle, cx } from '@/components/ui';
import { logout } from '@/features/auth/actions';
import { useMounted } from '@/lib/use-now';

const row = 'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold hover:bg-muted';

export function ProfileSettings() {
  const [pwd, setPwd] = useState(false);
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  return (
    <Card>
      <CardTitle>Sozlamalar</CardTitle>
      <div className="flex flex-col gap-1 px-3 pb-4">
        <button type="button" className={row} onClick={() => setPwd(true)}>
          <KeyRound className="size-4 text-subtle" aria-hidden /> Parolni almashtirish
        </button>
        <div className="flex items-center gap-3 px-3 py-1.5 text-sm font-semibold">
          <span className="flex-1">Ko‘rinish</span>
          <span className="flex rounded-xl border border-line p-1" role="group" aria-label="Ko‘rinish">
            {(
              [
                ['light', 'Kunduzgi', Sun],
                ['dark', 'Tungi', Moon],
                ['system', 'Avto', Monitor],
              ] as const
            ).map(([t, label, Icon]) => (
              <button
                key={t}
                type="button"
                aria-pressed={mounted ? theme === t : undefined}
                title={t === 'system' ? 'Kompyuter sozlamasiga qarab' : undefined}
                onClick={() => setTheme(t)}
                className={cx(
                  'flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold',
                  mounted && theme === t ? 'bg-primary text-primary-fg' : 'text-subtle hover:bg-muted',
                )}
              >
                <Icon className="size-3.5" aria-hidden /> {label}
              </button>
            ))}
          </span>
        </div>
        <form
          action={logout}
          onSubmit={() => {
            // Unsent notes stay on this computer otherwise; the next person must not see them.
            const store = browserStore();
            if ('key' in store) clearAllDrafts(store);
          }}
        >
          <button type="submit" className={cx(row, 'text-danger')}>
            <LogOut className="size-4" aria-hidden /> Chiqish
          </button>
        </form>
      </div>
      {pwd && (
        <Overlay title="Parolni almashtirish" onClose={() => setPwd(false)}>
          <PasswordForm inProfile />
        </Overlay>
      )}
    </Card>
  );
}
