'use client';
import { Minus, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Card, Input, Select, cx } from '@/components/ui';
import { money } from '@/lib/format';
import { PRICE_LABEL, type PriceKind } from '@/lib/labels';
import { setCartItems } from '../actions';
import { useCard, type CardData } from './lead-card';

const KINDS: PriceKind[] = ['lead', 'standard', 'base', 'manual'];

function priceOf(p: CardData['products'][number], k: PriceKind): number | null {
  return k === 'lead' ? p.price_lead : k === 'standard' ? p.price_standard : k === 'base' ? p.price_base : null;
}

export function Cart() {
  const { data, act, readonly } = useCard();
  const l = data.lead;
  const editable = !readonly && l.is_open;
  const [open, setOpen] = useState(false);
  const total = data.items.reduce((s, i) => s + i.qty * i.unit_price, 0);
  const units = data.items.reduce((s, i) => s + i.qty, 0);

  const setLine = (productId: string, qty: number, priceKind: PriceKind, manualPrice?: number | null) =>
    act(() =>
      setCartItems({
        leadId: l.id,
        lines: [{ productId, qty, priceKind, manualPrice: manualPrice ?? null }],
        version: l.version,
      }),
    );

  return (
    <Card className="px-5 py-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[15px] font-bold">Buyurtma (savat)</h2>
        {editable && (
          <Button size="sm" variant="soft" onClick={() => setOpen(true)}>
            + Mahsulot
          </Button>
        )}
      </div>
      {data.items.length === 0 ? (
        <p className="py-3 text-sm text-subtle">Hali mahsulot tanlanmagan.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {data.items.map((it) => (
            <CartLine key={it.product_id} item={it} editable={editable} onChange={setLine} />
          ))}
        </ul>
      )}
      <div className="mt-2 flex items-end justify-between border-t border-dashed border-line pt-3">
        <span className="text-xs text-subtle">
          {data.items.length} xil mahsulot · {units} dona
        </span>
        <span className="text-right">
          <span className="block text-xs text-subtle">Jami</span>
          <b className="text-xl">{money(l.order_total ?? total)}</b>
        </span>
      </div>
      {open && <ProductDialog onClose={() => setOpen(false)} />}
    </Card>
  );
}

function CartLine({
  item,
  editable,
  onChange,
}: {
  item: CardData['items'][number];
  editable: boolean;
  onChange: (productId: string, qty: number, kind: PriceKind, manual?: number | null) => void;
}) {
  const [manual, setManual] = useState(item.price_kind === 'manual' ? String(item.unit_price) : '');
  const [kind, setKind] = useState<PriceKind>(item.price_kind);
  const manualValue = Number(manual.replace(/\D/g, '')) || 0;
  const tooLow = kind === 'manual' && manualValue > 0 && manualValue < item.min_price;
  return (
    <li className="flex flex-col gap-1.5 py-2.5">
      <div className="flex items-center gap-2">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: item.color }} aria-hidden="true" />
        <b className="flex-1 text-sm">{item.name}</b>
        <b className="text-sm">{money(item.qty * item.unit_price)}</b>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {editable ? (
          <Select
            aria-label={`${item.name}: narx turi`}
            className="!min-h-8 w-auto text-[13px]"
            value={kind}
            onChange={(e) => {
              const k = e.target.value as PriceKind;
              setKind(k);
              if (k !== 'manual') onChange(item.product_id, item.qty, k);
            }}
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {PRICE_LABEL[k]}
              </option>
            ))}
          </Select>
        ) : (
          <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold">{PRICE_LABEL[item.price_kind]}</span>
        )}
        <span className="text-subtle">
          {money(item.unit_price)} × {item.qty}
        </span>
        {editable && (
          <span className="ml-auto flex items-center gap-1">
            <button
              type="button"
              aria-label="Kamaytirish"
              className="flex size-8 items-center justify-center rounded-lg border border-line hover:bg-muted"
              onClick={() => onChange(item.product_id, item.qty - 1, item.price_kind, item.unit_price)}
            >
              <Minus size={14} aria-hidden="true" />
            </button>
            <span className="w-6 text-center font-semibold tabular-nums">{item.qty}</span>
            <button
              type="button"
              aria-label="Ko‘paytirish"
              className="flex size-8 items-center justify-center rounded-lg border border-line hover:bg-muted"
              onClick={() => onChange(item.product_id, item.qty + 1, item.price_kind, item.unit_price)}
            >
              <Plus size={14} aria-hidden="true" />
            </button>
          </span>
        )}
      </div>
      {editable && kind === 'manual' && (
        <form
          className="flex items-start gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (manualValue >= item.min_price) onChange(item.product_id, item.qty, 'manual', manualValue);
          }}
        >
          <div className="flex-1">
            <Input
              aria-label="Qo‘lda narx (1 dona)"
              inputMode="numeric"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="1 dona narxi"
              className={cx('!min-h-8', tooLow && '!border-[#DC2626]')}
            />
            {tooLow && <p className="mt-1 text-xs font-semibold text-danger">Eng past narx: {money(item.min_price)}</p>}
          </div>
          <Button type="submit" size="sm" disabled={manualValue < item.min_price}>
            Saqlash
          </Button>
        </form>
      )}
    </li>
  );
}

function ProductDialog({ onClose }: { onClose: () => void }) {
  const { data, act } = useCard();
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Record<string, { qty: number; kind: PriceKind | null; manual: string }>>({});
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const picked = Object.entries(sel).filter(([, v]) => v.qty > 0);
  const products = data.products.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
  const lineTotal = (id: string) => {
    const p = data.products.find((x) => x.id === id)!;
    const v = sel[id]!;
    const price = v.kind === 'manual' ? Number(v.manual) || 0 : v.kind ? (priceOf(p, v.kind) ?? 0) : 0;
    return price * v.qty;
  };
  const invalid = picked.some(([id, v]) => {
    if (!v.kind) return true;
    if (v.kind === 'manual') return (Number(v.manual) || 0) < data.products.find((x) => x.id === id)!.min_price;
    return false;
  });
  const existing = new Map(data.items.map((i) => [i.product_id, i.qty]));

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-[min(680px,calc(100vw-2rem))] rounded-[20px] border border-line bg-card p-0 text-fg shadow-2xl"
      aria-labelledby="pd-title"
    >
      <div className="flex flex-col gap-3 p-5">
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <h2 id="pd-title" className="text-lg font-bold">
              Mahsulot qo‘shish
            </h2>
            <p className="text-sm text-subtle">
              Bir nechtasini birdaniga tanlash mumkin. Har biri uchun narx turini tanlang.
            </p>
          </div>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="Yopish"
            className="rounded-lg p-1.5 hover:bg-muted"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <Input placeholder="Qidirish" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Mahsulot qidirish" />
        <div className="grid max-h-[55vh] gap-2 overflow-auto sm:grid-cols-2 md:grid-cols-3">
          {products.map((p) => {
            const v = sel[p.id];
            const on = !!v && v.qty > 0;
            return (
              <div
                key={p.id}
                className={cx('flex flex-col gap-2 rounded-2xl border-2 p-3', on ? 'border-primary' : 'border-line')}
              >
                <div className="flex items-center gap-2">
                  <span className="size-3 rounded-full" style={{ background: p.color }} aria-hidden="true" />
                  <b className="text-sm">{p.name}</b>
                </div>
                <div className="text-xs text-subtle">
                  Lid {money(p.price_lead)} · Standart {money(p.price_standard)} · Baza {money(p.price_base)}
                </div>
                {existing.has(p.id) && (
                  <div className="text-xs font-semibold text-primary-strong">Savatda: {existing.get(p.id)} dona</div>
                )}
                {!on ? (
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => setSel((s) => ({ ...s, [p.id]: { qty: 1, kind: null, manual: '' } }))}
                  >
                    + Tanlash
                  </Button>
                ) : (
                  <>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        aria-label="Kamaytirish"
                        className="flex size-8 items-center justify-center rounded-lg border border-line"
                        onClick={() => setSel((s) => ({ ...s, [p.id]: { ...s[p.id]!, qty: s[p.id]!.qty - 1 } }))}
                      >
                        <Minus size={14} aria-hidden="true" />
                      </button>
                      <span className="text-sm font-semibold">{v.qty} dona</span>
                      <button
                        type="button"
                        aria-label="Ko‘paytirish"
                        className="flex size-8 items-center justify-center rounded-lg border border-line"
                        onClick={() => setSel((s) => ({ ...s, [p.id]: { ...s[p.id]!, qty: s[p.id]!.qty + 1 } }))}
                      >
                        <Plus size={14} aria-hidden="true" />
                      </button>
                    </div>
                    <div role="group" aria-label={`${p.name}: narx turi`} className="grid grid-cols-2 gap-1">
                      {KINDS.map((k) => (
                        <button
                          key={k}
                          type="button"
                          aria-pressed={v.kind === k}
                          onClick={() => setSel((s) => ({ ...s, [p.id]: { ...s[p.id]!, kind: k } }))}
                          className={cx(
                            'rounded-lg border px-1.5 py-1 text-xs font-semibold',
                            v.kind === k ? 'border-primary bg-primary text-white' : 'border-line bg-card',
                          )}
                        >
                          {PRICE_LABEL[k]}
                        </button>
                      ))}
                    </div>
                    {v.kind === 'manual' && (
                      <Input
                        aria-label="Qo‘lda narx (1 dona)"
                        inputMode="numeric"
                        placeholder={`Kamida ${p.min_price}`}
                        value={v.manual}
                        onChange={(e) =>
                          setSel((s) => ({ ...s, [p.id]: { ...s[p.id]!, manual: e.target.value.replace(/\D/g, '') } }))
                        }
                        className="!min-h-8"
                      />
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
          <span className="flex-1 text-sm">
            Tanlandi:{' '}
            <b>
              {picked.length} xil · {picked.reduce((s, [, v]) => s + v.qty, 0)} dona
            </b>{' '}
            · {money(picked.reduce((s, [id]) => s + lineTotal(id), 0))}
            {invalid && picked.length > 0 && (
              <span className="block text-xs font-semibold text-warning">
                Har bir mahsulot uchun narx turini tanlang
              </span>
            )}
          </span>
          <Button variant="outline" onClick={() => ref.current?.close()}>
            Bekor qilish
          </Button>
          <Button
            disabled={picked.length === 0 || invalid}
            onClick={() =>
              act(
                () =>
                  setCartItems({
                    leadId: data.lead.id,
                    version: data.lead.version,
                    lines: picked.map(([id, v]) => ({
                      productId: id,
                      qty: v.qty + (existing.get(id) ?? 0),
                      priceKind: v.kind,
                      manualPrice: v.kind === 'manual' ? Number(v.manual) : null,
                    })),
                  }),
                () => ref.current?.close(),
              )
            }
          >
            Savatga qo‘shish
          </Button>
        </div>
      </div>
    </dialog>
  );
}
