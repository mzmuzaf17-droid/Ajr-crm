'use client';
import { useEffect, useRef, useState } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { DateField } from '@/components/date-time-fields';
import { useDialog } from '@/components/overlay';
import { cx } from '@/components/ui';
import { ClaimWarning } from '@/features/claims/claim-warning';
import type { ActionResult } from '@/lib/action';
import { date, groupDigits, localDateISO, money } from '@/lib/format';
import { loadOrderStart } from './actions';
import { CAUTION_LABEL, groupCautions } from './card/caution-rows';
import { AlertIcon, CloseIcon, MinusIcon, PlusIcon } from './card/icons';
import { GO } from './card/kit';
import { PrepayAdvice } from './prepay-advice';
import { PRICE_FORMATS, PRICE_LABEL, priceNote, share, tableTotal, type PriceFormat } from './prices';
import type { OrderStart } from './queries';
import type { OrderInput } from './schemas';

/** One colour per product, in the order of the price list. */
const HUES = ['#2f6fe4', '#d6507f', '#e79a1b', '#d9622b', '#0d8f9f'];
const FIELD =
  'h-[46px] w-full rounded-xl border bg-card px-[13px] text-[15px] font-normal text-fg max-[700px]:text-[16px]';
const LABEL = 'flex flex-col gap-1.5 text-[14px] font-semibold';
const inDays = (n: number) => localDateISO(new Date(Date.now() + n * 86400_000));

interface Line {
  qty: number;
  /** typed by hand; until then this line's part of the price table's sum (B2.3) */
  price: number | null;
}

/** An order that is written already, to be corrected and sent again (B1.4). */
export interface OrderFix {
  items: { product_id: string; name: string; qty: number; price: number | null }[];
  address: string;
  delivery_date: string | null;
  note: string;
  /** the price table it was written by; null: from before the tables */
  format: PriceFormat | null;
  /** what has to be corrected, in the words of the ROP */
  why: string | null;
}

/** "Buyurtma urish": products on the left, the cart with its sum on the right. */
export function OrderWindow({
  start,
  fix = null,
  products: active,
  onSave,
  onClose,
}: {
  start: OrderStart;
  fix?: OrderFix | null;
  products: ProductOption[];
  onSave: (order: OrderInput) => Promise<ActionResult>;
  onClose: () => void;
}) {
  // A product that is not sold any more stays in the order it was written in.
  const products = [
    ...active,
    ...(fix?.items ?? [])
      .filter((i) => !active.some((p) => p.id === i.product_id))
      .map((i) => ({ id: i.product_id, name: i.name, price: Math.round((i.price ?? 0) / i.qty) })),
  ];
  const [format, setFormat] = useState<PriceFormat>(fix?.format ?? start.format);
  const [cart, setCart] = useState<Record<string, Line>>(() => {
    if (fix) {
      const rows = products.flatMap((p) => {
        const i = fix.items.find((x) => x.product_id === p.id);
        return i ? [{ id: p.id, qty: i.qty, price: p.price, sum: i.price }] : [];
      });
      // Nobody typed a price: it goes on following the table when a product or a piece is added.
      const parts = share(tableTotal(start.prices, format, rows) ?? 0, rows);
      const byTable = rows.every((r, i) => r.sum === parts[i]);
      return Object.fromEntries(rows.map((r) => [r.id, { qty: r.qty, price: byTable ? null : r.sum }]));
    }
    const first = products.find((p) => p.id === start.product_id);
    return first ? { [first.id]: { qty: 1, price: null } } : {};
  });
  const [address, setAddress] = useState(fix ? fix.address : start.address);
  const days = [1, 2, 3].map(inDays);
  // The day agreed before, unless it is over.
  const [day, setDay] = useState(() =>
    fix?.delivery_date && fix.delivery_date >= inDays(0) ? fix.delivery_date : inDays(1),
  );
  const [other, setOther] = useState(!days.includes(day));
  const [note, setNote] = useState(fix?.note ?? '');
  const [error, setError] = useState<{ text: string; field?: 'address' } | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const close = () => {
    if (!busy.current) onClose();
  };
  const box = useDialog(close);
  const title = fix ? 'Zakazni tuzatish' : 'Buyurtma urish';

  const set = (id: string, line: Line | null) => {
    setError(null);
    setCart((c) => {
      const next = { ...c };
      if (line && line.qty > 0) next[id] = line;
      else delete next[id];
      return next;
    });
  };
  const lines = products.flatMap((p) => {
    const line = cart[p.id];
    return line ? [{ ...p, qty: line.qty, typed: line.price }] : [];
  });
  const table = tableTotal(start.prices, format, lines);
  const parts = share(table ?? 0, lines);
  const picked = lines.map((p, i) => ({ ...p, sum: p.typed ?? parts[i]! }));
  const total = picked.reduce((a, p) => a + p.sum, 0);
  /** The whole sum by hand is divided over the products; null: back to the table. */
  const setTotal = (sum: number | null) => {
    setError(null);
    const by = sum === null ? null : share(sum, lines);
    setCart(Object.fromEntries(lines.map((p, i) => [p.id, { qty: p.qty, price: by ? by[i]! : null }])));
  };
  const pieces = picked.reduce((a, p) => a + p.qty, 0);
  const { warn } = groupCautions(
    start.cautions,
    picked.map((p) => p.id),
    new Map(products.map((p) => [p.id, p.name])),
  );

  const save = async () => {
    if (busy.current) return;
    if (!picked.length) return setError({ text: 'Avval mahsulot tanlang' });
    if (picked.some((p) => p.sum <= 0)) return setError({ text: 'Har mahsulot narxini yozing' });
    if (!address.trim()) return setError({ text: 'Manzilni yozing', field: 'address' });
    if (!day) return setError({ text: 'Yetkazish kunini tanlang' });
    busy.current = true;
    setSaving(true);
    setError(null);
    const r = await onSave({
      address: address.trim(),
      delivery_date: day,
      note: note.trim(),
      price_format: format,
      items: picked.map((p) => ({ product_id: p.id, qty: p.qty, price: p.sum })),
    });
    busy.current = false;
    setSaving(false);
    if (!r.ok) setError({ text: r.error });
  };

  const chip = (on: boolean, label: string, go: () => void) => (
    <button
      key={label}
      type="button"
      aria-pressed={on}
      onClick={go}
      className={cx(
        'min-h-10 rounded-[20px] border px-[13px] text-[14px] font-semibold text-fg max-[700px]:min-h-11',
        on ? 'border-k-accent bg-k-13' : 'border-k-field bg-card',
      )}
    >
      {label}
    </button>
  );

  return (
    <Veil label={title}>
      <div
        ref={box}
        tabIndex={-1}
        className="relative m-auto flex w-full max-w-[1160px] flex-wrap overflow-hidden rounded-3xl bg-k-pop outline-none"
      >
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4 px-6 pt-[22px] pb-[26px] max-[700px]:flex-[1_1_100%] max-[700px]:px-4">
          <div className="max-[700px]:pr-12">
            <h2 className="text-[21px] font-semibold tracking-[-0.01em]">{title}</h2>
            <div className="text-[14px] text-subtle">
              {fix ? (fix.why ?? `${start.name}: kerakli joyini o‘zgartiring`) : `${start.name} uchun mahsulot tanlang`}
            </div>
          </div>
          {(start.ask.length > 0 || warn.length > 0) && (
            <div
              role="note"
              aria-label="Ehtiyot bo‘ling"
              className="flex items-start gap-2 rounded-xl bg-warning-soft px-[13px] py-[9px] leading-[1.4] text-warning-strong"
            >
              <span className="flex pt-px">
                <AlertIcon size={16} />
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {start.ask.length > 0 && (
                  <span className="block">
                    <b className="font-semibold">Avval so‘rang:</b> {start.ask.join('; ')}
                  </span>
                )}
                {warn.map((w) => (
                  <span key={w.kind} data-caution={w.kind} className="block">
                    <b className="font-semibold">
                      {CAUTION_LABEL[w.kind]}: {w.answer}.
                    </b>{' '}
                    {w.rules.length
                      ? w.rules.map((r) => `${r.product}: ${r.rule}`).join('; ')
                      : 'Avval shifokor bilan maslahatlashsin.'}
                  </span>
                ))}
              </span>
            </div>
          )}
          {start.returns !== null && <PrepayAdvice returns={start.returns} />}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(122px,1fr))] gap-3">
            {products.map((p, i) => {
              const qty = cart[p.id]?.qty ?? 0;
              return (
                <div
                  key={p.id}
                  role="group"
                  aria-label={p.name}
                  className={cx(
                    'flex flex-col items-center justify-between gap-[9px] rounded-[18px] border px-2 pt-[15px] pb-[13px] text-center',
                    qty ? 'border-k-50 bg-k-7' : 'border-line bg-card',
                  )}
                >
                  <Bottle hue={HUES[i % HUES.length]!} />
                  <div>
                    <b className="block text-[15px] leading-[1.3] font-semibold">{p.name}</b>
                    <span className="text-[13px] text-subtle">{money(p.price)}</span>
                  </div>
                  {qty === 0 ? (
                    <button
                      type="button"
                      aria-label={`Qo‘shish: ${p.name}`}
                      onClick={() => set(p.id, { qty: 1, price: null })}
                      className="inline-flex min-h-10 flex-none items-center justify-center gap-1.5 rounded-[20px] border border-k-38 bg-card px-3.5 font-semibold text-k-accent max-[700px]:min-h-11"
                    >
                      <PlusIcon size={15} />
                      Qo‘shish
                    </button>
                  ) : (
                    <span className="flex flex-none items-center gap-0.5">
                      <Round label="Kamaytirish" onClick={() => set(p.id, { qty: qty - 1, price: null })}>
                        <MinusIcon size={16} />
                      </Round>
                      <b aria-label="Soni" className="w-8 text-center text-[17px]">
                        {qty}
                      </b>
                      <Round
                        label="Ko‘paytirish"
                        onClick={() => set(p.id, { qty: Math.min(100, qty + 1), price: null })}
                      >
                        <PlusIcon size={16} />
                      </Round>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-x-5 gap-y-3.5 pt-1">
            <div className={LABEL}>
              <label className={LABEL}>
                Manzil
                <input
                  value={address}
                  maxLength={300}
                  aria-invalid={error?.field === 'address' || undefined}
                  placeholder="Viloyat, tuman, ko‘cha, mo‘ljal"
                  onChange={(e) => (setAddress(e.target.value), setError(null))}
                  className={cx(FIELD, error?.field === 'address' ? 'border-k-late-fg' : 'border-k-field')}
                />
              </label>
              {!address && start.before && (
                <button
                  type="button"
                  onClick={() => (setAddress(start.before!), setError(null))}
                  className="min-h-[34px] self-start rounded-[17px] bg-k-10 px-3 text-left text-[13px] font-semibold text-k-accent max-[700px]:min-h-11"
                >
                  Oldingisi: {start.before}
                </button>
              )}
            </div>
            <div role="group" aria-label="Qachon yetkazamiz?" className={LABEL}>
              Qachon yetkazamiz?
              <div className="flex flex-wrap gap-1.5">
                {days.map((d, i) =>
                  chip(!other && day === d, i === 0 ? 'Ertaga' : date(`${d}T12:00:00+05:00`), () => {
                    setOther(false);
                    setDay(d);
                    setError(null);
                  }),
                )}
                {chip(other, 'Boshqa kun', () => (setOther(true), setDay(''), setError(null)))}
              </div>
              {other && (
                <DateField
                  aria-label="Yetkazish sanasi"
                  className="w-52 font-normal"
                  value={day}
                  min={localDateISO()}
                  onChange={(d) => (setDay(d), setError(null))}
                />
              )}
            </div>
            <label className={cx(LABEL, 'col-span-full')}>
              Kuryerga izoh
              <input
                value={note}
                maxLength={1000}
                placeholder="Masalan: kelishdan oldin telefon qiling"
                onChange={(e) => setNote(e.target.value)}
                className={cx(FIELD, 'border-k-field')}
              />
            </label>
            <div className="relative col-span-full">
              <ClaimWarning text={note} />
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-[1_1_350px] flex-col gap-3.5 bg-muted px-5 pt-[18px] pb-5 max-[700px]:flex-[1_1_100%] max-[700px]:px-4">
          <div className="flex min-h-10 items-center">
            <h3 className="text-[17px] font-semibold">Savat</h3>
          </div>
          <div role="group" aria-label="Narx turi" className="flex flex-wrap items-center gap-1.5">
            <span aria-hidden className="mr-1 text-[13px] text-subtle">
              Narx turi
            </span>
            {PRICE_FORMATS.map((f) =>
              chip(format === f, PRICE_LABEL[f], () => {
                setFormat(f);
                setTotal(null);
              }),
            )}
          </div>
          <button
            type="button"
            aria-label="Yopish"
            title="Yopish"
            onClick={close}
            className="absolute top-4 right-[18px] flex size-11 items-center justify-center rounded-full bg-card text-fg max-[700px]:top-3 max-[700px]:right-3 max-[700px]:bg-muted"
          >
            <CloseIcon size={18} />
          </button>
          <div className="flex flex-col gap-[7px]">
            {picked.map((p) => (
              <div
                key={p.id}
                role="group"
                aria-label={`${p.name} × ${p.qty}`}
                className="flex flex-col gap-[7px] rounded-[14px] bg-card px-[13px] pt-[11px] pb-3"
              >
                <div className="flex justify-between gap-2">
                  <b className="font-semibold">
                    {p.name} × {p.qty}
                  </b>
                  <button
                    type="button"
                    aria-label={`Olib tashlash: ${p.name}`}
                    title="Olib tashlash"
                    onClick={() => set(p.id, null)}
                    className="-mt-1.5 -mr-[7px] flex size-8 flex-none items-center justify-center rounded-full text-subtle max-[700px]:size-11"
                  >
                    <CloseIcon size={15} />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] text-subtle">
                    {p.qty > 1 ? `1 donasi ${money(Math.round(p.sum / p.qty))}` : '1 dona'}
                  </span>
                  <span className="relative block w-[150px] max-w-full flex-none">
                    <input
                      aria-label={`Narxi: ${p.name}`}
                      inputMode="numeric"
                      value={p.sum ? groupDigits(String(p.sum)) : ''}
                      placeholder="0"
                      onFocus={(e) => e.target.select()}
                      onChange={(e) =>
                        set(p.id, { qty: p.qty, price: Number(e.target.value.replace(/\D/g, '').slice(0, 10)) || 0 })
                      }
                      className="h-[42px] w-full rounded-xl border border-k-field bg-card pr-[46px] pl-[13px] text-right text-[16px] font-semibold text-fg"
                    />
                    <span className="absolute top-[11px] right-3 text-[13px] text-subtle">so‘m</span>
                  </span>
                </div>
              </div>
            ))}
            {!picked.length && (
              <div className="rounded-[14px] border border-dashed border-k-field p-4 text-subtle">
                Chapdan mahsulot tanlang
              </div>
            )}
          </div>
          <div className="flex-1" />
          <div className="flex flex-col gap-[11px] border-t border-k-field pt-[13px]">
            <div className="min-w-0">
              <label className="flex flex-col gap-1 text-[13px] text-subtle">
                <span>Jami, {pieces} dona</span>
                <span className="relative block">
                  <input
                    data-testid="order-total"
                    inputMode="numeric"
                    disabled={!picked.length}
                    value={total ? groupDigits(String(total)) : ''}
                    placeholder="0"
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setTotal(Number(e.target.value.replace(/\D/g, '').slice(0, 10)) || 0)}
                    className="h-[54px] w-full rounded-xl border border-k-field bg-card pr-[60px] pl-[13px] text-[26px] font-semibold text-fg tabular-nums"
                  />
                  <span className="absolute top-[17px] right-3.5 text-[15px]">so‘m</span>
                </span>
              </label>
              {table !== null && table !== total && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 text-[13px]">
                  <span>{priceNote(format, total, table)}</span>
                  <button
                    type="button"
                    onClick={() => setTotal(null)}
                    className="min-h-8 font-semibold text-k-accent max-[700px]:min-h-11"
                  >
                    Narx jadvalida {money(table)}
                  </button>
                </div>
              )}
            </div>
            {error && (
              <span role="alert" className="text-[14px] font-semibold text-k-late-fg">
                {error.text}
              </span>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className={cx(GO, 'min-h-[52px] w-full rounded-[14px] px-[26px] text-[16px]')}
            >
              {saving ? 'Saqlanmoqda…' : fix ? 'Tuzatdim, qayta yuborish' : 'Buyurtmani saqlash'}
            </button>
          </div>
        </div>
      </div>
    </Veil>
  );
}

/** The same window where the client's data is not on the page yet (the board, "Vazifalar"). */
export function LeadOrderWindow({
  lead,
  products,
  onSave,
  onClose,
}: {
  lead: string;
  products: ProductOption[];
  onSave: (order: OrderInput) => Promise<ActionResult>;
  onClose: () => void;
}) {
  const [start, setStart] = useState<OrderStart | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void loadOrderStart(lead)
      .catch(() => ({ ok: false as const, error: 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.' }))
      .then((r) => {
        if (!live) return;
        if (r.ok && r.data) setStart(r.data);
        else if (!r.ok) setError(r.error);
      });
    return () => {
      live = false;
    };
  }, [lead]);
  if (start) return <OrderWindow start={start} products={products} onSave={onSave} onClose={onClose} />;
  return <Waiting error={error} onClose={onClose} />;
}

function Waiting({ error, onClose }: { error: string | null; onClose: () => void }) {
  const box = useDialog(onClose);
  return (
    <Veil label="Buyurtma urish">
      <div
        ref={box}
        tabIndex={-1}
        className="m-auto flex items-center gap-4 rounded-[22px] bg-k-pop px-6 py-5 outline-none"
      >
        <span role={error ? 'alert' : 'status'}>{error ?? 'Ochilmoqda…'}</span>
        <button type="button" onClick={onClose} className="min-h-11 rounded-full bg-muted px-4 font-semibold text-fg">
          Yopish
        </button>
      </div>
    </Veil>
  );
}

function Veil({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="kc fixed inset-0 z-50 flex overflow-y-auto bg-k-veil px-3 py-4 text-[14px] leading-[1.45] text-fg"
    >
      {children}
    </div>
  );
}

function Round({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-10 items-center justify-center rounded-full border border-k-field bg-card text-fg max-[700px]:size-11"
    >
      {children}
    </button>
  );
}

/** A plain bottle in the product's colour until there are real photos. */
function Bottle({ hue }: { hue: string }) {
  return (
    <svg width="66" height="79" viewBox="0 0 40 48" aria-hidden>
      <rect x="10" y="2" width="20" height="9" rx="2.5" fill="#2b3355" />
      <rect x="5" y="11" width="30" height="35" rx="7" fill={hue} />
      <path d="M5 21h30v15H5z" fill="#ffffff" />
      <rect x="10" y="25" width="20" height="3" rx="1.5" fill={hue} />
      <rect x="10" y="31" width="13" height="2" rx="1" fill="#b5bee2" />
    </svg>
  );
}
