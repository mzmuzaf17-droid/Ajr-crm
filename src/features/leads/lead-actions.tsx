'use client';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Button, cx, Field, Input, Notice, Select, Textarea } from '@/components/ui';
import { money } from '@/lib/format';
import {
  INVALID_REASONS,
  PRICE_HINT,
  REASON_LABEL,
  REFUSE_REASONS,
  STAGE_LABEL,
  type LostReason,
  type Stage,
} from '@/lib/labels';
import { changeStage } from './actions';
import { DuePicker, quickDue } from './due-picker';

type Action = Exclude<Stage, 'new'>;
const BUTTONS: { stage: Action; label: string; variant: 'outline' | 'success' | 'danger' | 'soft' }[] = [
  { stage: 'no_answer', label: 'Ko‘tarmadi', variant: 'outline' },
  { stage: 'talked', label: 'Gaplashdik', variant: 'soft' },
  { stage: 'thinking', label: 'O‘ylab ko‘radi', variant: 'soft' },
  { stage: 'confirmed', label: 'Buyurtma', variant: 'success' },
  { stage: 'refused', label: 'Rad etdi', variant: 'outline' },
  { stage: 'invalid', label: 'Noto‘g‘ri raqam / Dubl', variant: 'outline' },
];

export interface ActionLead {
  id: string;
  stage: Stage;
  attempts: number;
  product_id: string | null;
  address: string | null;
}

export function allowedActions(stage: Stage, isAdmin: boolean): Action[] {
  if (stage === 'confirmed') return isAdmin ? ['thinking', 'refused'] : [];
  if (stage === 'refused' || stage === 'invalid') return ['talked', 'thinking', 'confirmed'];
  return ['no_answer', 'talked', 'thinking', 'confirmed', 'refused', 'invalid'];
}

export function LeadActions({
  lead,
  products,
  isAdmin,
  initial,
}: {
  lead: ActionLead;
  products: ProductOption[];
  isAdmin: boolean;
  initial?: Action;
}) {
  const router = useRouter();
  const allowed = allowedActions(lead.stage, isAdmin);
  const [action, setAction] = useState<Action | null>(
    initial && allowed.includes(initial) && initial !== 'no_answer' ? initial : null,
  );
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [suggestClose, setSuggestClose] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  function send(stage: Action, payload: Record<string, unknown> = {}) {
    setError(null);
    start(async () => {
      const r = await changeStage({ lead: lead.id, stage, ...payload });
      if (!r.ok) return setError(r.error);
      setAction(null);
      setSuggestClose(Boolean(r.data?.suggest_close));
      setDone(`Saqlandi: ${STAGE_LABEL[stage]}`);
      router.refresh();
    });
  }

  if (allowed.length === 0) {
    return <p className="text-sm text-subtle">Buyurtma tasdiqlangan. Uni faqat admin qaytara oladi.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {lead.stage === 'confirmed' && (
        <Notice tone="warn">Admin: buyurtmani bekor qilish uchun yangi etapni tanlang. Buyurtma bekor bo‘ladi.</Notice>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Qo‘ng‘iroq natijasi">
        {BUTTONS.filter((b) => allowed.includes(b.stage)).map((b) => (
          <Button
            key={b.stage}
            size="sm"
            variant={action === b.stage ? 'primary' : b.variant}
            disabled={pending}
            aria-pressed={action === b.stage}
            onClick={() => {
              setDone(null);
              if (b.stage === 'no_answer') send('no_answer');
              else setAction(action === b.stage ? null : b.stage);
            }}
          >
            {b.label}
            {b.stage === 'no_answer' && lead.attempts > 0 && (
              <span className="text-xs opacity-70">({lead.attempts})</span>
            )}
          </Button>
        ))}
      </div>

      {suggestClose && (
        <Notice tone="warn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>5 marta ko‘tarmadi. Lidni yopasizmi?</span>
            <span className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => send('invalid', { reason: 'wrong_number', note: 'Ko‘p marta ko‘tarmadi' })}
              >
                Noto‘g‘ri raqam deb yopish
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSuggestClose(false)}>
                Davom etish
              </Button>
            </span>
          </div>
        </Notice>
      )}

      {action === 'talked' && <TalkedForm pending={pending} onSubmit={(p) => send('talked', p)} />}
      {action === 'thinking' && <ThinkingForm pending={pending} onSubmit={(p) => send('thinking', p)} />}
      {action === 'refused' && (
        <ReasonForm reasons={REFUSE_REASONS} pending={pending} onSubmit={(p) => send('refused', p)} />
      )}
      {action === 'invalid' && (
        <ReasonForm reasons={INVALID_REASONS} pending={pending} onSubmit={(p) => send('invalid', p)} />
      )}
      {action === 'confirmed' && (
        <OrderForm lead={lead} products={products} pending={pending} onSubmit={(p) => send('confirmed', p)} />
      )}

      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {done && !error && (
        <p role="status" className="text-sm font-semibold text-success">
          {done}
        </p>
      )}
    </div>
  );
}

function FormBox({ children, onSubmit }: { children: React.ReactNode; onSubmit: () => void }) {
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

function TalkedForm({ pending, onSubmit }: { pending: boolean; onSubmit: (p: Record<string, unknown>) => void }) {
  const [note, setNote] = useState('');
  const [due, setDue] = useState(() => quickDue('tomorrow'));
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormBox
      onSubmit={() => (note.trim() ? onSubmit({ note, due_at: due }) : setErr('Suhbat haqida qisqa izoh yozing'))}
    >
      <Field label="Nima gaplashdingiz?" htmlFor="talk-note" error={err}>
        <Textarea
          id="talk-note"
          rows={2}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setErr(null);
          }}
          autoFocus
        />
      </Field>
      <DuePicker value={due} onChange={setDue} />
      <Button type="submit" disabled={pending} className="self-start">
        Saqlash
      </Button>
    </FormBox>
  );
}

function ThinkingForm({ pending, onSubmit }: { pending: boolean; onSubmit: (p: Record<string, unknown>) => void }) {
  const [note, setNote] = useState('');
  const [due, setDue] = useState(() => quickDue('tomorrow'));
  return (
    <FormBox onSubmit={() => onSubmit({ note, due_at: due })}>
      <DuePicker value={due} onChange={setDue} label="Qachon qayta qo‘ng‘iroq qilamiz?" />
      <Field label="Izoh (ixtiyoriy)" htmlFor="think-note">
        <Textarea id="think-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <Button type="submit" disabled={pending} className="self-start">
        Saqlash
      </Button>
    </FormBox>
  );
}

function ReasonForm({
  reasons,
  pending,
  onSubmit,
}: {
  reasons: LostReason[];
  pending: boolean;
  onSubmit: (p: Record<string, unknown>) => void;
}) {
  const [reason, setReason] = useState<LostReason | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormBox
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
    </FormBox>
  );
}

function OrderForm({
  lead,
  products,
  pending,
  onSubmit,
}: {
  lead: ActionLead;
  products: ProductOption[];
  pending: boolean;
  onSubmit: (p: Record<string, unknown>) => void;
}) {
  const [items, setItems] = useState<{ product_id: string; qty: number }[]>([
    { product_id: lead.product_id ?? products[0]?.id ?? '', qty: 1 },
  ]);
  const [total, setTotal] = useState('');
  const [address, setAddress] = useState(lead.address ?? '');
  const [delivery, setDelivery] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const qty = items.reduce((s, i) => s + i.qty, 0);
  const sum = Number(total.replace(/\D/g, '')) || 0;
  const used = new Set(items.map((i) => i.product_id));

  return (
    <FormBox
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
                onClick={() => setItems(items.map((x, j) => (j === i ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))}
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
                onClick={() => setItems(items.map((x, j) => (j === i ? { ...x, qty: Math.min(100, x.qty + 1) } : x)))}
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
        Narx jadvali (ma’lumot uchun):{' '}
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
        Buyurtmani tasdiqlash
      </Button>
    </FormBox>
  );
}
