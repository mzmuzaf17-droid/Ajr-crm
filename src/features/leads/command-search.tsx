'use client';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { cx } from '@/components/ui';
import { STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';
import { searchLeads } from './actions';
import type { Pipeline } from './queries';

type Hit = {
  id: string;
  full_name: string;
  phone_e164: string;
  stage: Stage;
  product_name: string | null;
  pipeline: Pipeline;
};

/** Ctrl+K (⌘K) anywhere: find a lead by name or phone and open its card. */
export function CommandSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const restore = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        restore.current = document.activeElement as HTMLElement | null;
        setOpen(true);
      }
    };
    const fromButton = () => {
      restore.current = document.activeElement as HTMLElement | null;
      setOpen(true);
    };
    document.addEventListener('keydown', key);
    window.addEventListener('ajr:search', fromButton);
    return () => {
      document.removeEventListener('keydown', key);
      window.removeEventListener('ajr:search', fromButton);
    };
  }, []);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    let alive = true;
    const t = setTimeout(async () => {
      const r = await searchLeads(term);
      if (alive) {
        setHits(r);
        setActive(0);
      }
    }, 200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);

  const close = () => {
    setOpen(false);
    setQ('');
    setHits([]);
    restore.current?.focus?.();
  };
  const go = (h: Hit | undefined) => {
    if (!h) return;
    close();
    router.push(`/lid/${h.id}`);
  };
  const shown = q.trim().length >= 2 ? hits : [];

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[12vh]" onMouseDown={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lid qidirish"
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
          else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, shown.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter') go(shown[active]);
          else if (e.key === 'Tab') e.preventDefault();
        }}
      >
        <label className="flex items-center gap-2.5 border-b border-line px-4">
          <Search className="size-4 text-subtle" aria-hidden />
          <span className="sr-only">Ism yoki telefon</span>
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ism, oxirgi 4 raqam yoki telefon"
            role="combobox"
            aria-expanded={shown.length > 0}
            aria-controls="cmd-results"
            aria-activedescendant={shown[active] ? `cmd-${shown[active].id}` : undefined}
            className="min-h-13 flex-1 bg-transparent text-[15px]"
            style={{ outline: 'none' }}
          />
          <kbd className="rounded border border-line px-1.5 text-[11px] text-subtle">Esc</kbd>
        </label>
        <ul id="cmd-results" role="listbox" aria-label="Natijalar" className="max-h-[50vh] overflow-y-auto p-1.5">
          {q.trim().length < 2 && <li className="px-3 py-3 text-sm text-subtle">Kamida 2 ta belgi yozing</li>}
          {q.trim().length >= 2 && shown.length === 0 && (
            <li className="px-3 py-3 text-sm text-subtle">Hech narsa topilmadi</li>
          )}
          {shown.map((h, i) => (
            <li
              key={h.id}
              id={`cmd-${h.id}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(h)}
              className={cx(
                'flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5',
                i === active && 'bg-muted',
              )}
            >
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: stageStyle(h.stage).dot }}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{h.full_name}</span>
                <span className="block truncate text-xs text-subtle">
                  {formatPhone(h.phone_e164)}
                  {h.product_name ? ` · ${h.product_name}` : ''}
                </span>
              </span>
              <span className="text-xs text-subtle">
                {h.pipeline === 'baza' ? 'Baza' : 'Lidlar'} · {STAGE_LABEL[h.stage]}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
