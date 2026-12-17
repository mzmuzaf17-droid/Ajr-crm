'use client';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Button, cx, Field, Input, Select, Textarea } from '@/components/ui';
import { fromLocal, localDateISO, money } from '@/lib/format';
import { INVALID_REASONS, LOSS_REASONS, PRICE_HINT, REASON_LABEL, isCustomStage } from '@/lib/labels';
import { DuePicker, quickDue } from './due-picker';
import { allowedActions, type Action } from './stage-rules';

export { allowedActions, type Action };
type Submit = (p: Record<string, unknown>) => void;

export interface FormLead {
  product_id: string | null;
  address: string | null;
}

/** The details a stage needs (docs/loyiha.md 11.2). "Ko‘tarmadi" needs none and is sent directly. */
export function StageForm({
  stage,
  lead,
  products,
  pending,
  onSubmit,
}: {
  stage: Action;
  lead: FormLead;
  products: ProductOption[];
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
  if (stage === 'callback' || isCustomStage(stage))
    return <DueForm pending={pending} onSubmit={onSubmit} label="Mijoz aytgan vaqt" noteLabel="Izoh (ixtiyoriy)" />;
  if (stage === 'almost') return <AlmostForm pending={pending} onSubmit={onSubmit} />;
  if (stage === 'refused')
    return (
      <ReasonForm
        reasons={LOSS_REASONS.map((r) => ({
          key: r.id,
          label: r.name,
          needsNote: r.code === 'other',
          send: { reason_id: r.id },
        }))}
        pending={pending}
        onSubmit={onSubmit}
      />
    );
  if (stage === 'invalid')
    return (
      <ReasonForm
        reasons={INVALID_REASONS.map((r) => ({
          key: r,
          label: REASON_LABEL[r],
          needsNote: false,
          send: { reason: r },
        }))}
        pending={pending}
        onSubmit={onSubmit}
      />
    );
  if (stage === 'confirmed') return <OrderForm lead={lead} products={products} pending={pending} onSubmit={onSubmit} />;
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
        <Input
          id="almost-day"
          type="date"
          min={localDateISO()}
          value={day}
          onChange={(e) => {
            setDay(e.target.value);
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

type ReasonOption = { key: string; label: string; needsNote: boolean; send: Record<string, unknown> };

function ReasonForm({ reasons, pending, onSubmit }: { reasons: ReasonOption[]; pending: boolean; onSubmit: Submit }) {
  const [reason, setReason] = useState<ReasonOption | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Box
      onSubmit={() => {
        if (!reason) return setErr('Sababni tanlang');
        if (reason.needsNote && !note.trim()) return setErr(`"${reason.label}" sabab uchun izoh yozing`);
        onSubmit({ ...reason.send, note });
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-semibold text-subtle">Sabab</legend>
        <div className="flex flex-wrap gap-1.5">
          {reasons.map((r) => (
            <button
              key={r.key}
              type="button"
              aria-pressed={reason?.key === r.key}
              onClick={() => {
                setReason(r);
                setErr(null);
              }}
              className={cx(
                'min-h-9 rounded-full border px-3 text-sm font-semibold',
                reason?.key === r.key
                  ? 'border-primary bg-primary-soft text-primary-strong'
                  : 'border-line bg-card hover:bg-muted',
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </fieldset>
      <Field label={reason?.needsNote ? 'Izoh (majburiy)' : 'Izoh (ixtiyoriy)'} htmlFor="reason-note">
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
  pending,
  onSubmit,
}: {
  lead: FormLead;
  products: ProductOption[];
  pending: boolean;
  onSubmit: Submit;
}) {
  const [items, setItems] = useState<{ product_id: string; qty: number }[]>([
    { product_id: lead.product_id ?? products[0]?.id ?? '', qty: 1 },
  ]);
  const [total, setTotal] = useState('');
  const [course, setCourse] = useState('');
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
        const days = Number(course);
        if (!Number.isInteger(days) || days < 1 || days > 365) return setErr('Kurs kunlarini yozing (1–365)');
        onSubmit({ order: { total: sum, course_days: days, address, delivery_date: delivery, note, items } });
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
      <Field label="Kurs kunlari" htmlFor="order-course" hint="Mijoz necha kun ichadi (1–365)">
        <Input
          id="order-course"
          inputMode="numeric"
          value={course}
          maxLength={3}
          onChange={(e) => {
            setCourse(e.target.value.replace(/\D/g, ''));
            setErr(null);
          }}
          placeholder="30"
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Manzil" htmlFor="order-address">
          <Input id="order-address" value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Field label="Yetkazish sanasi" htmlFor="order-date">
          <Input id="order-date" type="date" value={delivery} onChange={(e) => setDelivery(e.target.value)} />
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
        Buyurtma berish
      </Button>
    </Box>
  );
}
