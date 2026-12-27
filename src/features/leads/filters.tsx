'use client';
import { CheckSquare, Search, SlidersHorizontal, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { DateField } from '@/components/date-time-fields';
import { Button, cx, Select } from '@/components/ui';
import { number } from '@/lib/format';
import { REASON_LABEL, LANE_LABEL, LANES, type Lane, type LostReason } from '@/lib/labels';

const FILTER_KEYS = ['etap', 'manba', 'mahsulot', 'masul', 'dan', 'gacha'] as const;
const ALL_KEYS = [...FILTER_KEYS, 'sabab', 'navbat'] as const;

type Opt = { id: string; name: string };

/** Filters under one button; closes on a press outside or Esc. On a phone it opens across the whole top row. */
function FilterPop({ count, children }: { count: number; children: (close: () => void) => React.ReactNode }) {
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
    <div ref={box} className="flex-none md:relative">
      <button
        type="button"
        aria-label="Filtr"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
        className={cx(
          'flex h-11 items-center gap-2 rounded-[22px] px-4 font-medium whitespace-nowrap',
          count ? 'bg-primary-soft font-semibold text-primary-strong' : 'bg-muted hover:bg-primary-soft',
        )}
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        Filtr
        {count > 0 && (
          <span className="h-5 min-w-5 rounded-full bg-primary px-1.5 text-center text-xs leading-5 text-primary-fg">
            {count}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Filtr"
          className="crm-pane-scroll absolute z-30 max-h-[min(70dvh,560px)] overflow-y-auto rounded-[20px] bg-n-pop p-3 shadow-n-pop max-md:inset-x-0 max-md:top-[calc(100%+4px)] md:top-[54px] md:right-0 md:w-[368px]"
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

const TRACK = 'flex h-11 flex-none items-center gap-0.5 rounded-[22px] bg-muted p-1';
const CHOICE = 'flex h-9 items-center rounded-[18px] px-[15px] font-semibold whitespace-nowrap';

/** The tools of the lead board, as parts of the top row (they have no box of their own: `contents`). */
export function BoardToolbar({
  baza,
  view,
  total,
  links,
  sources,
  products,
  operators,
  reasons,
  selecting,
  queue,
  queueLabel,
  extra,
}: {
  baza: boolean;
  view: 'kanban' | 'list';
  /** leads under the current filter */
  total: number;
  links: { lidlar: string; baza: string; kanban: string; list: string };
  sources: Opt[];
  products: Opt[];
  /** ROP / admin: filter by the responsible operator */
  operators?: Opt[];
  /** "Sabablar": closed leads per lost reason under the current filter */
  reasons: { reason: LostReason; n: number }[];
  selecting: boolean;
  queue: React.ReactNode;
  queueLabel?: string;
  extra: React.ReactNode;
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
    etap: LANE_LABEL[v('etap') as Lane] ?? v('etap'),
    manba: name(sources, v('manba')),
    mahsulot: name(products, v('mahsulot')),
    masul: v('masul') === 'none' ? 'Biriktirilmagan' : name(operators, v('masul')),
    dan: `${v('dan')} dan`,
    gacha: `${v('gacha')} gacha`,
    sabab: REASON_LABEL[v('sabab') as LostReason] ?? v('sabab'),
    navbat: queueLabel ?? v('navbat'),
  };
  const totalReasons = reasons.reduce((s, r) => s + r.n, 0);

  const isList = view === 'list';
  // The number is on the lanes already; it is said again only when it answers something.
  const showTotal = isList || active.length > 0 || !!v('q');
  const [row, setRow] = useState(false);
  /** Phones: the search and the filters are a second row, opened by the magnifier (open while something is on). */
  const more = row || showTotal;
  const second = cx('max-md:order-1', !more && 'max-md:hidden');

  return (
    <div className="contents" role="search">
      <h1 className="sr-only">{baza ? 'Baza' : 'Lidlar'}</h1>
      <nav aria-label="Lidlar yoki Baza" className={TRACK}>
        {(['lidlar', 'baza'] as const).map((k) => {
          const on = baza === (k === 'baza');
          return (
            <Link
              key={k}
              href={links[k]}
              aria-current={on ? 'page' : undefined}
              className={cx(CHOICE, on ? 'bg-primary-soft text-primary-strong' : 'hover:text-primary')}
            >
              {k === 'baza' ? 'Baza' : 'Lidlar'}
            </Link>
          );
        })}
      </nav>
      <button
        type="button"
        aria-label="Qidiruv va filtr"
        title="Qidiruv va filtr"
        aria-expanded={more}
        aria-controls="lead-search-form"
        onClick={() => {
          setRow(!more);
          if (!more) requestAnimationFrame(() => document.getElementById('lead-search')?.focus());
        }}
        className={cx(
          'flex size-11 shrink-0 items-center justify-center rounded-full md:hidden',
          more ? 'bg-primary-soft text-primary-strong' : 'bg-muted',
        )}
      >
        <Search className="size-[17px]" aria-hidden />
      </button>
      <form
        id="lead-search-form"
        className={cx(
          'flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-[22px] bg-muted px-4 focus-within:outline-2 focus-within:outline-primary max-md:basis-full',
          second,
        )}
        onSubmit={(e) => {
          e.preventDefault();
          go({ q: String(new FormData(e.currentTarget).get('q') ?? '').trim() || null });
        }}
      >
        <label htmlFor="lead-search" className="shrink-0 text-subtle">
          <span className="sr-only">Lidlarni qidirish</span>
          <Search className="size-[17px]" aria-hidden />
        </label>
        <input
          id="lead-search"
          name="q"
          key={v('q')}
          defaultValue={v('q')}
          placeholder="Ism yoki telefon"
          className="h-11 min-w-0 flex-1 bg-transparent outline-none! placeholder:text-subtle max-md:text-base"
        />
        <span data-board-total className={cx('shrink-0 text-[13px] text-subtle tabular-nums', !showTotal && 'sr-only')}>
          {number(total)} ta
        </span>
        {v('q') && (
          <button
            type="button"
            aria-label="Qidiruvni tozalash"
            onClick={() => go({ q: null })}
            className="-mr-2.5 grid size-9 shrink-0 place-items-center rounded-full text-subtle hover:text-fg"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </form>
      <div role="group" aria-label="Ko‘rinish" className={cx(TRACK, second)}>
        {(['kanban', 'list'] as const).map((k) => (
          <Link
            key={k}
            href={links[k]}
            aria-current={view === k ? 'page' : undefined}
            className={cx(CHOICE, view === k ? 'bg-primary-soft text-primary-strong' : 'hover:text-primary')}
          >
            {k === 'kanban' ? 'Kanban' : 'Ro‘yxat'}
          </Link>
        ))}
      </div>
      <div className={cx('flex flex-none items-center gap-2 md:gap-2.5', second)}>
        <FilterPop count={active.length}>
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
                      {LANES.map((s) => (
                        <option key={s} value={s}>
                          {LANE_LABEL[s]}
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
                  <div className="text-xs text-subtle">
                    <span className="mb-0.5 block">Sanadan</span>
                    <DateField
                      name="dan"
                      aria-label="Sanadan"
                      defaultValue={v('dan')}
                      placeholder="Tanlang"
                      clearable
                    />
                  </div>
                  <div className="text-xs text-subtle">
                    <span className="mb-0.5 block">Sanagacha</span>
                    <DateField
                      name="gacha"
                      aria-label="Sanagacha"
                      defaultValue={v('gacha')}
                      placeholder="Tanlang"
                      clearable
                    />
                  </div>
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
                        <span className="flex-1">{REASON_LABEL[r.reason]}</span>
                        <span className="text-xs text-subtle">
                          {r.n} · {Math.round((100 * r.n) / Math.max(1, totalReasons))}%
                        </span>
                      </button>
                    ))}
                  </div>
                </details>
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
        </FilterPop>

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
              'flex h-11 min-w-11 items-center justify-center gap-2 rounded-[22px] font-medium @min-[980px]:px-4',
              selecting ? 'bg-primary text-primary-fg' : 'bg-muted hover:bg-primary-soft',
            )}
          >
            <CheckSquare className="size-4" aria-hidden /> <span className="hidden @min-[980px]:inline">Tanlash</span>
          </button>
        )}
      </div>
    </div>
  );
}
