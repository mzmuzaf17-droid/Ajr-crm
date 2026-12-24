'use client';
import { browserStore, clearAllDrafts } from '@/lib/drafts';
import { logout } from './actions';

/** "Chiqish": signs out and leaves nothing of mine on this computer. */
export function LogoutForm({ children }: { children: React.ReactNode }) {
  return (
    <form
      action={logout}
      onSubmit={() => {
        // Unsent notes stay on this computer otherwise; the next person must not see them.
        const store = browserStore();
        if ('key' in store) clearAllDrafts(store);
      }}
    >
      {children}
    </form>
  );
}
