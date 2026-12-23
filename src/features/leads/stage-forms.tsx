'use client';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { DateField } from '@/components/date-time-fields';
import { Button, cx, Field, Input, Select, Textarea } from '@/components/ui';
import { fromLocal, localDateISO, money } from '@/lib/format';
import { INVALID_REASONS, PRICE_HINT, REASON_LABEL, REFUSE_REASONS, type LostReason } from '@/lib/labels';
import { leadCautions } from './actions';
import type { Caution } from './card/caution-rows';
import { Cautions } from './card/cautions';
import { DuePicker, quickDue } from './due-picker';
import { allowedActions, type Action } from './stage-rules';

export { allowedActions, type Action };
type Submit = (p: Record<string, unknown>) => void;

export interface FormLead {
  id: string;
  product_id: string | null;
  address: string | null;
}

/** The details a stage needs (docs/loyiha.md 11.2). "Ko‘tarmadi" needs none and is sent directly. */
export function StageForm({
  stage,
  lead,
  products,
  cautions,
  pending,
  onSubmit,
}: {
  stage: Action;
  lead: FormLead;
  products: ProductOption[];
  /** B3.1: questionnaire warnings; the order form loads them itself when the page has not */
  cautions?: Caution[];
  pending: boolean;
  onSubmit: Submit;
}) {
  if (stage === 'consulting')
    return (
      <DueForm
        pending={pending}
        onSubmit={onSubmit}
        label="Qachon qayta qo‘ng‘iroq qilamiz?"
        noteLabel="Kim bilan maslahatlashadi? (ixtiyoriy)"
      />
    );
  if (stage === 'callback')
    return <DueForm pending={pending} onSubmit={onSubmit} label="Mijoz aytgan vaqt" noteLabel="Izoh (ixtiyoriy)" />;
  if (stage === 'almost') return <AlmostForm pending={pending} onSubmit={onSubmit} />;
  if (stage === 'refused') return <ReasonForm reasons={REFUSE_REASONS} pending={pending} onSubmit={onSubmit} />;
  if (stage === 'invalid') return <ReasonForm reasons={INVALID_REASONS} pending={pending} onSubmit={onSubmit} />;
  if (stage === 'confirmed')
    return <OrderForm lead={lead} products={products} cautions={cautions} pending={pending} onSubmit={onSubmit} />;
  return null;
}

function Box({ children, onSubmit }: { children: React.ReactNode; onSubmit: () => void }) {
  return (
    <form
      className="flex flex-col gap-3 rounded-2xl border border-line bg-muted p-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      noValidate
    >
      {children}
    </form>
  );
}

function DueForm({
  pending,
  onSubmit,
  label,
  noteLabel,
}: {
  pending: boolean;
  onSubmit: Submit;
  label: string;
  noteLabel: string;
}) {
  const [note, setNote] = useState('');
  const [due, setDue] = useState(() => quickDue('tomorrow'));
  const [error, setError] = useState<string | null>(null);
  return (
    <Box onSubmit={() => (due ? onSubmit({ note, due_at: due }) : setError('Sana va vaqtni tanlang'))}>
      <DuePicker
        value={due}
        onChange={(v) => {
          setDue(v);
          setError(null);
        }}
        label={label}
      />
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <Field label={noteLabel} htmlFor="stage-note">
        <Textarea id="stage-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <Button type="submit" disabled={pending} className="self-start">
        Saqlash
      </Button>
    </Box>
  );
}

function AlmostForm({ pending, onSubmit }: { pending: boolean; onSubmit: Submit }) {
  const [day, setDay] = useState(() => localDateISO(new Date(Date.now() + 7 * 86400_000)));
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Box
      onSubmit={() => {
        if (!day) return setErr('Sanani tanlang');
        onSubmit({ note, due_at: fromLocal(day, '10:00').toISOString() });
      }}
    >
      <Field label="Mijoz qachon oladi? (o‘sha kuni 10:00 da qo‘ng‘iroq)" htmlFor="almost-day" error={err}>
        <DateField
          id="almost-day"
          min={localDateISO()}
          value={day}
          aria-invalid={!!err}
          onChange={(d) => {
            setDay(d);
            setErr(null);
          }}
        />
      </Field>
      <Field label="Nima uchun keyinroq? (masalan: pensiyadan keyin)" htmlFor="almost-note">
        <Textarea id="almost-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <Button type="submit" disabled={pending} className="self-start">
        Saqlash
      </Button>
    </Box>
  );
}

function ReasonForm({ reasons, pending, onSubmit }: { reasons: LostReason[]; pending: boolean; onSubmit: Submit }) {
  const [reason, setReason] = useState<LostReason | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Box
      onSubmit={() => {
        if (!reason) return setErr('Sababni tanlang');
        if (reason === 'other' && !note.trim()) return setErr('"Boshqa" sabab uchun izoh yozing');
        onSubmit({ reason, note });
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-semibold text-subtle">Sabab</legend>
        <div className="flex flex-wrap gap-1.5">
          {reasons.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={reason === r}
              onClick={() => {
                setReason(r);
                setErr(null);
              }}
              className={cx(
                'min-h-9 rounded-full border px-3 text-sm font-semibold',
                reason === r
                  ? 'border-primary bg-primary-soft text-primary-strong'
                  : 'border-line bg-card hover:bg-muted',
              )}
            >
              {REASON_LABEL[r]}
            </button>
          ))}
        </div>
      </fieldset>
      <Field label={reason === 'other' ? 'Izoh (majburiy)' : 'Izoh (ixtiyoriy)'} htmlFor="reason-note">
        <Textarea
          id="reason-note"
          rows={2}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setErr(null);
          }}
        />
      </Field>
      {err && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {err}
        </p>
      )}
      <Button type="submit" disabled={pending} className="self-start">
        Saqlash
      </Button>
    </Box>
  );
}

function OrderForm({
  lead,
  products,
  cautions: given,
  pending,
  onSubmit,
}: {
  lead: FormLead;
  products: ProductOption[];
  cautions?: Caution[];
  pending: boolean;
  onSubmit: Submit;
}) {
  const [items, setItems] = useState<{ product_id: string; qty: number }[]>([
    { product_id: lead.product_id ?? products[0]?.id ?? '', qty: 1 },
  ]);
  const [loaded, setLoaded] = useState<Caution[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = !given;
  useEffect(() => {
    if (!load) return;
    let live = true;
    leadCautions(lead.id)
      .catch(() => ({ ok: false as const }))
      .then((r) => {
        if (!live) return;
        if (r.ok) setLoaded(r.data ?? []);
        else setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [load, lead.id]);
  const cautions = given ?? loaded ?? [];
  const [total, setTotal] = useState('');
  const [address, setAddress] = useState(lead.address ?? '');
  const [delivery, setDelivery] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const qty = items.reduce((s, i) => s + i.qty, 0);
  const sum = Number(total.replace(/\D/g, '')) || 0;
  const used = new Set(items.map((i) => i.product_id));
  const setQty = (i: number, d: number) =>
    setItems(items.map((x, j) => (j === i ? { ...x, qty: Math.min(100, Math.max(1, x.qty + d)) } : x)));

  return (
    <Box
      onSubmit={() => {
        if (items.some((i) => !i.product_id)) return setErr('Mahsulotni tanlang');
        if (sum <= 0) return setErr('Buyurtma summasini yozing');
        onSubmit({ order: { total: sum, address, delivery_date: delivery, note, items } });
      }}
    >
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-subtle">Mahsulotlar</span>
        {items.map((it, i) => (
          <div key={i} className="flex items-center gap-2">
            <Select
              aria-label={`${i + 1}-mahsulot`}
              value={it.product_id}
              onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, product_id: e.target.value } : x)))}
            >
              {products.map((p) => (
                <option key={p.id} value={p.id} disabled={p.id !== it.product_id && used.has(p.id)}>
                  {p.name}
                </option>
              ))}
            </Select>
            <div className="flex items-center rounded-[10px] border border-line bg-card">
              <button
                type="button"
                aria-label="Kamaytirish"
                className="flex size-10 items-center justify-center"
                onClick={() => setQty(i, -1)}
              >
                <Minus className="size-4" aria-hidden />
              </button>
              <span className="w-8 text-center font-semibold" aria-label="Soni">
                {it.qty}
              </span>
              <button
                type="button"
                aria-label="Ko‘paytirish"
                className="flex size-10 items-center justify-center"
                onClick={() => setQty(i, 1)}
              >
                <Plus className="size-4" aria-hidden />
              </button>
            </div>
            {items.length > 1 && (
              <button
                type="button"
                aria-label="Olib tashlash"
                className="flex size-10 items-center justify-center rounded-lg text-subtle hover:bg-card"
                onClick={() => setItems(items.filter((_, j) => j !== i))}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            )}
          </div>
        ))}
        {items.length < products.length && (
          <Button
            size="sm"
            variant="ghost"
            className="self-start"
            onClick={() =>
              setItems([...items, { product_id: products.find((p) => !used.has(p.id))?.id ?? '', qty: 1 }])
            }
          >
            <Plus className="size-4" aria-hidden /> Mahsulot qo‘shish
          </Button>
        )}
      </div>
      <Cautions rows={cautions} productIds={items.map((i) => i.product_id).filter(Boolean)} products={products} />
      {failed && (
        <p role="status" className="text-xs font-semibold text-warning">
          Ehtiyot ogohlantirishlari yuklanmadi. Kartadagi anketani tekshiring.
        </p>
      )}
      <div className="rounded-xl border border-line bg-card px-3 py-2 text-xs text-subtle">
        Narx jadvali:{' '}
        {PRICE_HINT.map(([q, t]) => `${q} — ${money(t)}${q.startsWith('6') ? ' donasi' : ''}`).join(' · ')}
      </div>
      <Field
        label={`Jami summa (${qty} dona)`}
        htmlFor="order-total"
        hint={sum ? money(sum) : 'So‘mda, qo‘lda yoziladi'}
      >
        <Input
          id="order-total"
          inputMode="numeric"
          value={total}
          onChange={(e) => {
            setTotal(e.target.value.replace(/[^\d ]/g, ''));
            setErr(null);
          }}
          placeholder="950 000"
          autoFocus
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Manzil" htmlFor="order-address">
          <Input id="order-address" value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Field label="Yetkazish sanasi" htmlFor="order-date">
          <DateField id="order-date" value={delivery} min={localDateISO()} clearable onChange={setDelivery} />
        </Field>
      </div>
      <Field label="Izoh (ixtiyoriy)" htmlFor="order-note">
        <Textarea id="order-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {err && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {err}
        </p>
      )}
      <Button type="submit" variant="success" disabled={pending} className="self-start">
        Zakazni tasdiqlash
      </Button>
    </Box>
  );
}
