'use client';
import { ArrowUpRight, BarChart3, Bell, Database, LayoutDashboard, ListChecks, Search, Users } from 'lucide-react';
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

const shortcuts = [
  { href: '/', name: 'Dashboard', detail: 'Oylik natijalar', icon: LayoutDashboard },
  { href: '/lidlar', name: 'Lidlar', detail: 'Yangi murojaatlar', icon: Users },
  { href: '/baza', name: 'Baza', detail: 'Avvalgi mijozlar', icon: Database },
  { href: '/vazifalar?qongiroq=1', name: 'Qo‘ng‘iroq vazifalari', detail: 'Bugungi va kechikkan ishlar', icon: Bell },
  { href: '/vazifalar', name: 'Vazifalar', detail: 'Barcha ishlar', icon: ListChecks },
  {
    href: '/lidlar?navbat=kechikkan&view=list',
    name: 'Kechikkan lidlar',
    detail: 'Muddati o‘tgan vazifalar',
    icon: Bell,
  },
  {
    href: '/lidlar?navbat=rejasiz&view=list',
    name: 'Vazifasiz lidlar',
    detail: 'Keyingi qadam belgilanmagan',
    icon: ListChecks,
  },
  { href: '/analitika', name: 'Analitika', detail: 'CRM hisobotlari', icon: BarChart3 },
] as const;

/** Ctrl+K (⌘K): open an existing section or search scoped lead records by name or phone. */
export function CommandSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [result, setResult] = useState<{ term: string; hits: Hit[]; failed?: boolean } | null>(null);
  const [active, setActive] = useState(0);
  const term = q.trim();
  const shortcutMode = term === '';
  const shown = result?.term === term ? result.hits : [];
  const count = shortcutMode ? shortcuts.length : shown.length;
  const selected = count > 0 ? Math.min(active, count - 1) : 0;
  const selectedHit = shown[selected];
  const selectedId = shortcutMode ? `cmd-shortcut-${selected}` : selectedHit ? `cmd-${selectedHit.id}` : undefined;
  const input = useRef<HTMLInputElement>(null);
  const restore = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (input.current === document.activeElement) return;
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
    if (open && selectedId) document.getElementById(selectedId)?.scrollIntoView({ block: 'nearest' });
  }, [open, selectedId]);

  useEffect(() => {
    if (!open || term.length < 2) return;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const hits = await searchLeads(term);
        if (alive) {
          setResult({ term, hits });
          setActive(0);
        }
      } catch {
        if (alive) setResult({ term, hits: [], failed: true });
      }
    }, 200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [open, term]);

  const close = () => {
    setOpen(false);
    setQ('');
    setResult(null);
    setActive(0);
    restore.current?.focus?.();
  };
  const go = (href: string | undefined) => {
    if (!href) return;
    close();
    router.push(href);
  };
  const pick = (i: number) => {
    const hit = shown[i];
    go(shortcutMode ? shortcuts[i]?.href : hit ? `/lid/${hit.id}` : undefined);
  };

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
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            close();
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (count > 0) setActive((a) => Math.min(a + 1, count - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (count > 0) setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            pick(selected);
          } else if (e.key === 'Tab') e.preventDefault();
        }}
      >
        <label className="flex items-center gap-2.5 border-b border-line px-4">
          <Search className="size-4 text-subtle" aria-hidden />
          <span className="sr-only">Ism yoki telefon</span>
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            placeholder="Ism, oxirgi 4 raqam yoki telefon"
            role="combobox"
            aria-expanded={count > 0}
            aria-controls="cmd-results"
            aria-activedescendant={selectedId}
            className="min-h-13 flex-1 bg-transparent text-[15px]"
            style={{ outline: 'none' }}
          />
          <kbd className="rounded border border-line px-1.5 text-[11px] text-subtle">Esc</kbd>
        </label>
        <ul id="cmd-results" role="listbox" aria-label="Natijalar" className="max-h-[50vh] overflow-y-auto p-1.5">
          {shortcutMode && (
            <>
              <li role="presentation" className="px-3 pt-2 pb-1 text-xs font-semibold text-subtle">
                Tezkor o‘tish
              </li>
              {shortcuts.map(({ href, name, detail, icon: Icon }, i) => (
                <li
                  id={`cmd-shortcut-${i}`}
                  key={href}
                  role="option"
                  aria-selected={i === selected}
                  onMouseMove={() => setActive(i)}
                  onClick={() => pick(i)}
                  className={cx(
                    'flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5',
                    i === selected && 'bg-muted',
                  )}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-strong">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{name}</span>
                    <span className="block truncate text-xs text-subtle">{detail}</span>
                  </span>
                  <ArrowUpRight className="size-4 text-subtle" aria-hidden />
                </li>
              ))}
            </>
          )}
          {term.length === 1 && <li className="px-3 py-3 text-sm text-subtle">Kamida 2 ta belgi yozing</li>}
          {term.length >= 2 && result?.term !== term && (
            <li className="px-3 py-3 text-sm text-subtle" role="status">
              Qidirilmoqda…
            </li>
          )}
          {term.length >= 2 && result?.term === term && shown.length === 0 && (
            <li className="px-3 py-3 text-sm text-subtle" role="status">
              {result.failed ? 'Qidiruv vaqtincha ishlamadi. Qayta yozib ko‘ring.' : 'Hech narsa topilmadi'}
            </li>
          )}
          {shown.map((h, i) => (
            <li
              key={h.id}
              id={`cmd-${h.id}`}
              role="option"
              aria-selected={i === selected}
              onMouseMove={() => setActive(i)}
              onClick={() => pick(i)}
              className={cx(
                'flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5',
                i === selected && 'bg-muted',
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
