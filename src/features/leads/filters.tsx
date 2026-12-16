'use client';
import { CheckSquare, ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react';
import { deleteView, saveView } from '@/features/leads/actions';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Button, cx, inputClass, Select } from '@/components/ui';
import { REASON_LABEL, STAGE_LABEL, STAGES, type LostReason, type Stage } from '@/lib/labels';

const FILTER_KEYS = ['etap', 'manba', 'mahsulot', 'masul', 'dan', 'gacha'] as const;
const ALL_KEYS = [...FILTER_KEYS, 'sabab', 'navbat'] as const;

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
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
        className={cx(
          'flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold',
          count ? 'border-primary bg-primary-soft text-primary-strong' : 'border-line bg-card hover:bg-muted',
        )}
      >
        {icon}
        {label}
        {count ? <span className="rounded-full bg-primary px-1.5 text-[11px] text-primary-fg">{count}</span> : null}
        <ChevronDown className="size-3.5" aria-hidden />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          className="crm-pane-scroll absolute top-[calc(100%+6px)] right-0 z-30 max-h-[min(70dvh,560px)] w-[min(calc(100vw-2rem),368px)] overflow-y-auto rounded-2xl border border-line bg-card p-3 shadow-2xl max-sm:fixed max-sm:inset-x-4 max-sm:top-40 max-sm:w-auto"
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
  isList,
  queue,
  queueLabel,
  extra,
  views,
}: {
  sources: Opt[];
  products: Opt[];
  /** ROP / admin: filter by the responsible operator */
  operators?: Opt[];
  /** "Sabablar": closed leads per lost reason under the current filter */
  reasons: { reason: string; name: string | null; n: number }[];
  selecting: boolean;
  isList: boolean;
  queue: React.ReactNode;
  queueLabel?: string;
  extra: React.ReactNode;
  /** my saved views of this page (saved_views) */
  views: { id: string; name: string; query: string }[];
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

  const active = ALL_KEYS.filter((k) => sp.get(k));
  const name = (list: Opt[] | undefined, id: string) => list?.find((x) => x.id === id)?.name ?? id;
  const chip: Record<string, string> = {
    etap: STAGE_LABEL[v('etap') as Stage] ?? v('etap'),
    manba: name(sources, v('manba')),
    mahsulot: name(products, v('mahsulot')),
    masul: v('masul') === 'none' ? 'Biriktirilmagan' : name(operators, v('masul')),
    dan: `${v('dan')} dan`,
    gacha: `${v('gacha')} gacha`,
    sabab: reasons.find((r) => r.reason === v('sabab'))?.name ?? REASON_LABEL[v('sabab') as LostReason] ?? v('sabab'),
    navbat: queueLabel ?? v('navbat'),
  };
  const totalReasons = reasons.reduce((s, r) => s + r.n, 0);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5" role="search">
        <form
          className="relative min-w-0 flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: String(new FormData(e.currentTarget).get('q') ?? '').trim() || null });
          }}
        >
          <label>
            <span className="sr-only">Lidlarni qidirish</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle"
              aria-hidden
            />
            <input
              id="lead-search"
              name="q"
              key={v('q')}
              defaultValue={v('q')}
              placeholder="Ism yoki telefon"
              className={`${inputClass} min-h-9! pl-9 ${v('q') ? 'pr-9' : ''}`}
            />
          </label>
          {v('q') && (
            <button
              type="button"
              aria-label="Qidiruvni tozalash"
              onClick={() => go({ q: null })}
              className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-r-lg text-subtle hover:text-fg"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </form>

        <Pop label="Filtr" icon={<SlidersHorizontal className="size-4" aria-hidden />} count={active.length}>
          {(close) => (
            <div className="flex flex-col gap-3">
              {active.length > 0 && (
                <div aria-label="Faol filtrlar" className="flex flex-wrap gap-1.5">
                  {active.map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-label={`Olib tashlash: ${chip[k]}`}
                      onClick={() => {
                        close();
                        go({ [k]: null });
                      }}
                      className="flex items-center gap-1 rounded-full bg-primary-soft px-2 py-1 text-xs font-semibold text-primary-strong hover:bg-primary/20"
                    >
                      {chip[k]} <X className="size-3" aria-hidden />
                    </button>
                  ))}
                </div>
              )}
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
                <div className="grid grid-cols-2 gap-2">
                  <label className="min-w-0 text-xs text-subtle">
                    Etap
                    <Select name="etap" defaultValue={v('etap')} className="min-w-0 w-full" aria-label="Etap">
                      <option value="">Hammasi</option>
                      {STAGES.map((s) => (
                        <option key={s} value={s}>
                          {STAGE_LABEL[s]}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className="min-w-0 text-xs text-subtle">
                    Manba
                    <Select name="manba" defaultValue={v('manba')} className="min-w-0 w-full" aria-label="Manba">
                      <option value="">Hammasi</option>
                      {sources.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className="min-w-0 text-xs text-subtle">
                    Mahsulot
                    <Select
                      name="mahsulot"
                      defaultValue={v('mahsulot')}
                      className="min-w-0 w-full"
                      aria-label="Mahsulot"
                    >
                      <option value="">Hammasi</option>
                      {products.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                  {operators && (
                    <label className="min-w-0 text-xs text-subtle">
                      Mas’ul
                      <Select name="masul" defaultValue={v('masul')} className="min-w-0 w-full" aria-label="Mas’ul">
                        <option value="">Hammasi</option>
                        <option value="none">Biriktirilmagan</option>
                        {operators.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                  )}
                </div>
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
                        go(Object.fromEntries(active.map((k) => [k, null])));
                      }}
                    >
                      Tozalash
                    </Button>
                  )}
                  <Button type="submit">Qo‘llash</Button>
                </div>
              </form>
              <div className="flex flex-col gap-2 border-t border-line pt-2">
                <details open={!!queueLabel || undefined}>
                  <summary className="cursor-pointer rounded-lg px-2 py-1.5 text-xs font-semibold hover:bg-muted">
                    Ish navbati
                  </summary>
                  <div
                    className="px-2 pt-1"
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('a')) close();
                    }}
                  >
                    {queue}
                  </div>
                </details>
                <details open={!!v('sabab') || undefined}>
                  <summary className="cursor-pointer rounded-lg px-2 py-1.5 text-xs font-semibold hover:bg-muted">
                    Sabablar
                  </summary>
                  <div role="group" aria-label="Sabablar" className="flex flex-col">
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
                        <span className="flex-1">{r.name ?? REASON_LABEL[r.reason as LostReason] ?? r.reason}</span>
                        <span className="text-xs text-subtle">
                          {r.n} · {Math.round((100 * r.n) / Math.max(1, totalReasons))}%
                        </span>
                      </button>
                    ))}
                  </div>
                </details>
                <Views views={views} close={close} />
                {extra && (
                  <div
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('a')) close();
                    }}
                  >
                    {extra}
                  </div>
                )}
              </div>
            </div>
          )}
        </Pop>

        {isList && (
          <button
            type="button"
            aria-pressed={selecting}
            aria-label="Tanlash"
            title="Tanlash"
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
              'flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold',
              selecting ? 'border-primary bg-primary text-primary-fg' : 'border-line bg-card hover:bg-muted',
            )}
          >
            <CheckSquare className="size-4" aria-hidden /> <span className="hidden min-[480px]:inline">Tanlash</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** Saved views: open a named filter, save the current one, delete one. */
function Views({ views, close }: { views: { id: string; name: string; query: string }[]; close: () => void }) {
  const router = useRouter();
  const pathname = usePathname() as '/lidlar' | '/baza';
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const current = new URLSearchParams(sp.toString());
  for (const k of ['sahifa', 'lid', 'do', 'dubl', 'tanlash']) current.delete(k);
  return (
    <details open={views.length > 0 || undefined}>
      <summary className="cursor-pointer rounded-lg px-2 py-1.5 text-xs font-semibold hover:bg-muted">
        Ko‘rinishlar
      </summary>
      <div role="group" aria-label="Ko‘rinishlar" className="flex flex-col gap-1 px-2 pt-1">
        {views.map((w) => (
          <div key={w.id} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                close();
                router.push(w.query ? `${pathname}?${w.query}` : pathname);
              }}
              className={cx(
                'flex min-h-9 flex-1 items-center rounded-lg px-2 text-left text-sm hover:bg-muted',
                w.query === current.toString() && 'bg-primary-soft font-semibold text-primary-strong',
              )}
            >
              {w.name}
            </button>
            <button
              type="button"
              aria-label={`O‘chirish: ${w.name}`}
              disabled={pending}
              onClick={() => start(async () => void (await deleteView(w.id)))}
              className="grid size-9 place-items-center rounded-lg text-subtle hover:bg-muted hover:text-danger"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ))}
        <form
          className="flex gap-1.5 pt-1"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const name = String(new FormData(form).get('name') ?? '');
            start(async () => {
              const r = await saveView(pathname, name, current.toString());
              setError(r.ok ? null : r.error);
              if (r.ok) form.reset();
            });
          }}
        >
          <input
            name="name"
            aria-label="Ko‘rinish nomi"
            placeholder="Joriy filtr nomi"
            maxLength={40}
            className={`${inputClass} min-h-9! min-w-0 flex-1`}
          />
          <Button type="submit" variant="outline" disabled={pending}>
            Saqlash
          </Button>
        </form>
        {error && (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
