'use client';
import { KeyRound, LogOut } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useState } from 'react';
import { PasswordForm } from '@/app/(auth)/parol/password-form';
import { browserStore, clearAllDrafts } from '@/lib/drafts';
import { Overlay } from '@/components/overlay';
import { ThemeSample } from '@/components/theme-menu';
import { Card, CardTitle, cx } from '@/components/ui';
import { logout } from '@/features/auth/actions';
import { AUTO_THEME, THEMES } from '@/lib/themes';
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
        <div className="flex flex-col gap-2 px-3 py-1.5 text-sm font-semibold">
          <span>Rang</span>
          <span className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Rang">
            {[...THEMES, AUTO_THEME].map((t) => (
              <button
                key={t.id}
                type="button"
                aria-label={t.name}
                aria-pressed={mounted ? theme === t.id : undefined}
                title={t.hint}
                onClick={() => setTheme(t.id)}
                className={cx(
                  'flex min-h-11 min-w-0 items-center gap-2 rounded-xl border px-2 text-xs font-semibold',
                  mounted && theme === t.id
                    ? 'border-primary bg-primary-soft text-primary-strong'
                    : 'border-line text-fg hover:bg-muted',
                )}
              >
                <ThemeSample id={t.id} /> {t.name}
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
