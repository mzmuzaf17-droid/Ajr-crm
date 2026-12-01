'use client';
import { CheckSquare, ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button, cx, inputClass, Select } from '@/components/ui';
import { REASON_LABEL, STAGE_LABEL, STAGES, type LostReason, type Stage } from '@/lib/labels';

const FILTER_KEYS = ['etap', 'manba', 'mahsulot', 'masul', 'dan', 'gacha'] as const;
const ALL_KEYS = ['q', ...FILTER_KEYS, 'sabab'] as const;

type Opt = { id: string; name: string };

/** Popover that closes on outside click / Escape. */
function Pop({
  label,
  icon,
  count,
  children,
}: {
  label: string;
  icon: React.ReactNode;
  count?: number;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', out);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
        className={cx(
          'flex min-h-10 items-center gap-2 rounded-[10px] border px-3 text-sm font-semibold',
          count ? 'border-primary bg-primary-soft text-primary-strong' : 'border-line bg-card hover:bg-muted',
        )}
      >
        {icon}
        {label}
        {count ? <span className="rounded-full bg-primary px-1.5 text-[11px] text-white">{count}</span> : null}
        <ChevronDown className="size-3.5" aria-hidden />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          className="absolute top-[calc(100%+6px)] left-0 z-30 w-[min(92vw,360px)] rounded-2xl border border-line bg-card p-3 shadow-2xl"
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function LeadFilters({
  sources,
  products,
  operators,
  reasons,
  selecting,
}: {
  sources: Opt[];
  products: Opt[];
  /** ROP / admin: filter by the responsible operator */
  operators?: Opt[];
  /** "Sabablar": closed leads per lost reason under the current filter */
  reasons: { reason: LostReason; n: number }[];
  selecting: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const v = (k: string) => sp.get(k) ?? '';

  const go = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    for (const [k, val] of sp.entries()) if (k !== 'sahifa') p.set(k, val);
    for (const [k, val] of Object.entries(patch)) {
      if (val) p.set(k, val);
      else p.delete(k);
    }
    router.push(p.size ? `${pathname}?${p}` : pathname);
  };

  const active = FILTER_KEYS.filter((k) => sp.get(k));
  const name = (list: Opt[] | undefined, id: string) => list?.find((x) => x.id === id)?.name ?? id;
  const chip: Record<string, string> = {
    etap: STAGE_LABEL[v('etap') as Stage] ?? v('etap'),
    manba: name(sources, v('manba')),
    mahsulot: name(products, v('mahsulot')),
    masul: v('masul') === 'none' ? 'Biriktirilmagan' : name(operators, v('masul')),
    dan: `${v('dan')} dan`,
    gacha: `${v('gacha')} gacha`,
    sabab: REASON_LABEL[v('sabab') as LostReason] ?? v('sabab'),
    q: `“${v('q')}”`,
  };
  const totalReasons = reasons.reduce((s, r) => s + r.n, 0);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2" role="search">
        <form
          className="relative min-w-[220px] flex-1 md:max-w-[380px]"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: String(new FormData(e.currentTarget).get('q') ?? '').trim() || null });
          }}
        >
          <label>
            <span className="sr-only">Qidiruv</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle"
              aria-hidden
            />
            <input
              id="lead-search"
              name="q"
              key={v('q')}
              defaultValue={v('q')}
              placeholder="Ism, oxirgi 4 raqam yoki telefon"
              className={`${inputClass} pr-14 pl-9`}
            />
          </label>
          <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-line px-1.5 text-[11px] text-subtle md:block">
            Ctrl K
          </kbd>
        </form>

        <Pop label="Filtr" icon={<SlidersHorizontal className="size-4" aria-hidden />} count={active.length}>
          {(close) => (
            <form
              key={sp.toString()}
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const patch: Record<string, string | null> = {};
                for (const k of FILTER_KEYS) patch[k] = String(f.get(k) ?? '').trim() || null;
                close();
                go(patch);
              }}
            >
              <Select name="etap" defaultValue={v('etap')} aria-label="Etap">
                <option value="">Barcha etaplar</option>
                {STAGES.map((s) => (
                  <option key={s} value={s}>
                    {STAGE_LABEL[s]}
                  </option>
                ))}
              </Select>
              <Select name="manba" defaultValue={v('manba')} aria-label="Manba">
                <option value="">Barcha manbalar</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              <Select name="mahsulot" defaultValue={v('mahsulot')} aria-label="Mahsulot">
                <option value="">Barcha mahsulotlar</option>
                {products.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              {operators && (
                <Select name="masul" defaultValue={v('masul')} aria-label="Mas’ul">
                  <option value="">Barcha operatorlar</option>
                  <option value="none">Biriktirilmagan</option>
                  {operators.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              )}
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-subtle">
                  Sanadan
                  <input type="date" name="dan" defaultValue={v('dan')} className={inputClass} />
                </label>
                <label className="text-xs text-subtle">
                  Sanagacha
                  <input type="date" name="gacha" defaultValue={v('gacha')} className={inputClass} />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                {active.length > 0 && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      close();
                      go(Object.fromEntries(FILTER_KEYS.map((k) => [k, null])));
                    }}
                  >
                    Tozalash
                  </Button>
                )}
                <Button type="submit">Qo‘llash</Button>
              </div>
            </form>
          )}
        </Pop>

        <Pop label="Sabablar" icon={<span aria-hidden>⊘</span>} count={sp.get('sabab') ? 1 : 0}>
          {(close) => (
            <div className="flex flex-col gap-0.5">
              <p className="px-2 pb-1.5 text-xs text-subtle">Atkaz va Spam sabablari (joriy filtr bo‘yicha)</p>
              {reasons.length === 0 && <p className="px-2 py-2 text-sm text-subtle">Yopilgan lid yo‘q</p>}
              {reasons.map((r) => (
                <button
                  key={r.reason}
                  type="button"
                  onClick={() => {
                    close();
                    go({ sabab: v('sabab') === r.reason ? null : r.reason });
                  }}
                  className={cx(
                    'flex min-h-9 items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-muted',
                    v('sabab') === r.reason && 'bg-primary-soft font-semibold text-primary-strong',
                  )}
                >
                  <span className="flex-1">{REASON_LABEL[r.reason]}</span>
                  <span className="text-xs text-subtle">
                    {r.n} · {Math.round((100 * r.n) / Math.max(1, totalReasons))}%
                  </span>
                </button>
              ))}
            </div>
          )}
        </Pop>

        <button
          type="button"
          aria-pressed={selecting}
          onClick={() => {
            const p = new URLSearchParams(sp.toString());
            if (selecting) p.delete('tanlash');
            else {
              p.set('tanlash', '1');
              p.set('view', 'list');
            }
            router.push(`${pathname}?${p}`);
          }}
          className={cx(
            'flex min-h-10 items-center gap-2 rounded-[10px] border px-3 text-sm font-semibold',
            selecting ? 'border-primary bg-primary text-white' : 'border-line bg-card hover:bg-muted',
          )}
        >
          <CheckSquare className="size-4" aria-hidden /> Tanlash
        </button>
      </div>

      {(active.length > 0 || sp.get('sabab') || sp.get('q')) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {ALL_KEYS.filter((k) => sp.get(k)).map((k) => (
            <span
              key={k}
              className="flex items-center gap-1 rounded-full bg-primary-soft py-1 pr-1 pl-2.5 text-xs font-semibold text-primary-strong"
            >
              {chip[k]}
              <button
                type="button"
                aria-label={`Olib tashlash: ${chip[k]}`}
                onClick={() => go({ [k]: null })}
                className="rounded-full p-0.5 hover:bg-primary/20"
              >
                <X className="size-3" aria-hidden />
              </button>
            </span>
          ))}
          <button
            type="button"
            className="px-1 text-xs text-subtle hover:text-fg"
            onClick={() => go(Object.fromEntries(ALL_KEYS.map((k) => [k, null])))}
          >
            Hammasini tozalash
          </button>
        </div>
      )}
    </div>
  );
}
