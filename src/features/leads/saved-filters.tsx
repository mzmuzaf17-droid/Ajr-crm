'use client';
import { Bookmark, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button, Input, cx } from '@/components/ui';
import { deleteFilter, saveFilter } from './actions';

export interface SavedFilter {
  id: string;
  name: string;
  query: string;
}

/** Operator's saved filters (S18, AC-101): apply in one click, save the current one, delete. */
export function SavedFilters({ items, current }: { items: SavedFilter[]; current: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: () => void) => {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) return setError(r.error ?? 'Xatolik yuz berdi');
      done?.();
      router.refresh();
    });
  };

  return (
    <div className="relative">
      <Button variant="outline" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Bookmark size={16} aria-hidden="true" /> Saqlangan filtrlar{items.length ? ` · ${items.length}` : ''}
      </Button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 flex w-80 flex-col gap-3 rounded-2xl border border-line bg-card p-4 shadow-xl">
          {items.length === 0 ? (
            <p className="text-sm text-subtle">Hozircha saqlangan filtr yo‘q. Filtrni tanlab, pastda nom bering.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {items.map((f) => (
                <li key={f.id} className="flex items-center gap-1">
                  <Link
                    href={`/mijozlar?${f.query}`}
                    onClick={() => setOpen(false)}
                    className={cx(
                      'flex-1 truncate rounded-lg px-2 py-1.5 text-sm font-semibold hover:bg-muted',
                      f.query === current && 'text-primary-strong',
                    )}
                  >
                    {f.name}
                  </Link>
                  <button
                    type="button"
                    className="flex size-8 items-center justify-center rounded-lg text-subtle hover:bg-muted hover:text-danger"
                    aria-label={`“${f.name}” filtrini o‘chirish`}
                    disabled={pending}
                    onClick={() => run(() => deleteFilter(f.id))}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="flex flex-col gap-2 border-t border-line pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => saveFilter(name, current),
                () => setName(''),
              );
            }}
          >
            <label htmlFor="filter-name" className="text-xs font-semibold text-subtle">
              Joriy filtr nomi
            </label>
            <div className="flex gap-2">
              <Input
                id="filter-name"
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                placeholder="Masalan: Bugungi qayta qo‘ng‘iroqlar"
              />
              <Button type="submit" disabled={pending || !name.trim()}>
                Saqlash
              </Button>
            </div>
            {error && (
              <p role="alert" className="text-xs font-semibold text-danger">
                {error}
              </p>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
