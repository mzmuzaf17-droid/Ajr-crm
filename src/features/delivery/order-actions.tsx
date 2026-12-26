'use client';
import { Minus, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { DateField } from '@/components/date-time-fields';
import { cx } from '@/components/ui';
import type { ActionResult } from '@/lib/action';
import { date, groupDigits, localDateISO, money } from '@/lib/format';
import { reviewOrder, setOrderDelivery } from './actions';
import {
  FIX_REASON_LABEL,
  FIX_REASONS,
  RETURN_REASON_LABEL,
  RETURN_REASONS,
  type OrderAction,
  type PathOrder,
  type ReturnReason,
} from './rules';

export type CourierOption = { id: string; full_name: string };

const LABEL: Record<OrderAction, string> = {
  approve: 'Tasdiqlash',
  reject: 'Qaytarish',
  fix: 'Tuzatish',
  give: 'Kuryerga berish',
  won: 'Uspeshka',
  lost: 'Atkaz',
  take_back: 'Tuzatishga qaytarish',
  undo: 'Uspeshkani qaytarish',
  cancel: 'Zakazni bekor qilish',
};
/** The button that moves the order on is filled, the others are plain. */
const MAIN: OrderAction[] = ['approve', 'give', 'won', 'fix'];

const BUTTON =
  'inline-flex min-h-10 items-center justify-center rounded-[10px] border px-3.5 text-[14px] font-semibold whitespace-nowrap disabled:opacity-60 max-md:min-h-11';
const FILLED = 'border-transparent bg-primary text-primary-fg';
const PLAIN = 'border-line bg-card text-fg hover:bg-muted';
const FIELD = 'h-10 rounded-[10px] border border-line bg-card px-3 text-[14px] text-fg max-md:h-11 max-md:text-[16px]';

const inDays = (n: number) => localDateISO(new Date(Date.now() + n * 86400_000));
const OFFLINE = { ok: false as const, code: 'NETWORK', error: 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.' };

/**
 * The buttons of the one whose turn it is, and the short question a button asks (B1.4). Drawn as two parts of a
 * wrapping row: the buttons, and under them the question on a line of its own. The same on the card, in the ROP's list
 * and on the page of the logistics.
 */
export function OrderActions({
  order,
  couriers,
  actions,
  onFix,
  onDone,
  className,
}: {
  order: PathOrder;
  couriers: CourierOption[];
  actions: OrderAction[];
  /** opens the order window to correct the order */
  onFix?: () => void;
  onDone?: (text: string) => void;
  className?: string;
}) {
  const router = useRouter();
  const [asked, setAsked] = useState<OrderAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const list = actions.filter((a) => a !== 'fix' || onFix);
  if (!list.length) return null;

  const save = async (run: () => Promise<ActionResult>, done: string) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    const r = await run().catch(() => OFFLINE);
    busy.current = false;
    setSaving(false);
    if (r.ok) {
      setAsked(null);
      onDone?.(done);
    } else {
      setError(r.error);
      if (r.code !== 'STALE_DELIVERY') return;
    }
    // Saved, or somebody else was first: show how it is now.
    router.refresh();
  };
  const move = (p: Omit<Parameters<typeof setOrderDelivery>[0], 'order' | 'expected_version'>, done: string) =>
    void save(() => setOrderDelivery({ order: order.id, expected_version: order.version, ...p }), done);
  const pick = (a: OrderAction) => {
    setError(null);
    if (a === 'fix') return onFix?.();
    if (a === 'approve')
      return void save(
        () => reviewOrder({ order: order.id, ok: true, expected_version: order.version }),
        'Zakaz tasdiqlandi',
      );
    setAsked(asked === a ? null : a);
  };
  const form = { order, saving, couriers, move, cancel: () => setAsked(null) };

  return (
    <>
      <div className={cx('flex flex-wrap items-center gap-2', className)}>
        {list.map((a) => (
          <button
            key={a}
            type="button"
            disabled={saving}
            aria-expanded={a === 'approve' || a === 'fix' ? undefined : asked === a}
            onClick={() => pick(a)}
            className={cx(BUTTON, MAIN.includes(a) ? FILLED : PLAIN)}
          >
            {a === 'fix' && order.state === 'returned'
              ? 'Qayta yuborish'
              : a === 'give' && order.state === 'returned'
                ? 'Qayta kuryerga berish'
                : LABEL[a]}
          </button>
        ))}
      </div>
      {asked && (
        <div
          role="group"
          data-order-question
          aria-label={LABEL[asked]}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return;
            e.preventDefault();
            setAsked(null);
          }}
          className="flex min-w-0 flex-[1_1_100%] flex-wrap items-center gap-2 rounded-[13px] bg-primary-soft px-3 py-[9px] text-[14px]"
        >
          {(asked === 'reject' || asked === 'take_back') && (
            <Reject
              {...form}
              send={(reason, note) =>
                void save(
                  () => reviewOrder({ order: order.id, ok: false, expected_version: order.version, reason, note }),
                  `Zakaz qaytarildi: ${FIX_REASON_LABEL[reason].toLowerCase()}`,
                )
              }
            />
          )}
          {asked === 'give' && <Give {...form} />}
          {asked === 'lost' && <Lost {...form} />}
          {asked === 'won' && <Won {...form} />}
          {asked === 'undo' && (
            <Words
              {...form}
              text="Nega qaytarasiz? Zakaz yana kuryerda bo‘ladi."
              button="Uspeshkani qaytarish"
              send={(note) => move({ state: 'undo', note }, 'Uspeshka qaytarildi')}
            />
          )}
          {asked === 'cancel' && (
            <Words
              {...form}
              optional
              text="Zakaz butunlay bekor bo‘ladi."
              button="Ha, bekor qilish"
              send={(note) => move({ state: 'canceled', note }, 'Zakaz bekor qilindi')}
            />
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="flex-[1_1_100%] text-[13.5px] font-semibold text-danger">
          {error}
        </p>
      )}
    </>
  );
}

interface FormProps {
  order: PathOrder;
  saving: boolean;
  couriers: CourierOption[];
  move: (p: Omit<Parameters<typeof setOrderDelivery>[0], 'order' | 'expected_version'>, done: string) => void;
  cancel: () => void;
}

function Option({
  on,
  disabled,
  onClick,
  children,
}: {
  on?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={on}
      onClick={onClick}
      className={cx(BUTTON, on ? 'border-primary bg-card text-primary-strong ring-1 ring-primary' : PLAIN)}
    >
      {children}
    </button>
  );
}
function Close({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-10 items-center px-2 text-[13px] font-semibold whitespace-nowrap text-subtle max-md:min-h-11"
    >
      Yopish
    </button>
  );
}
const submit = (go: () => void) => (e: FormEvent) => {
  e.preventDefault();
  go();
};
const ROW = 'flex min-w-0 flex-[1_1_100%] flex-wrap items-center gap-2';

function Reject({
  saving,
  cancel,
  send,
}: FormProps & { send: (reason: (typeof FIX_REASONS)[number], note: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <>
      <b className="font-semibold">Nimani tuzatish kerak?</b>
      <input
        aria-label="Izoh"
        placeholder="Izoh (ixtiyoriy)"
        maxLength={300}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className={cx(FIELD, 'w-56 max-w-full max-md:w-full')}
      />
      {FIX_REASONS.map((r) => (
        <Option key={r} disabled={saving} onClick={() => send(r, note)}>
          {FIX_REASON_LABEL[r]}
        </Option>
      ))}
      <Close onClick={cancel} />
    </>
  );
}

function Give({ order, couriers, saving, move, cancel }: FormProps) {
  const days = [0, 1, 2].map(inDays);
  // The day the client was promised, unless it is over.
  const wanted = order.delivery_date && order.delivery_date >= days[0]! ? order.delivery_date : days[0]!;
  const [courier, setCourier] = useState(() =>
    couriers.some((c) => c.id === order.courier_id) ? order.courier_id! : couriers.length === 1 ? couriers[0]!.id : '',
  );
  const [day, setDay] = useState(wanted);
  const [other, setOther] = useState(!days.includes(wanted));
  const [missing, setMissing] = useState(false);
  if (!couriers.length)
    return (
      <>
        <span>Kuryerlar ro‘yxati bo‘sh. Admin Sozlamalarda qo‘shadi.</span>
        <Close onClick={cancel} />
      </>
    );
  const go = () => {
    if (!courier || !day) return setMissing(true);
    const name = couriers.find((c) => c.id === courier)!.full_name;
    move(
      { state: 'with_courier', courier_id: courier, delivery_date: day },
      `Kuryerga berildi: ${name}, ${date(`${day}T12:00:00+05:00`)}`,
    );
  };
  return (
    <form className={ROW} onSubmit={submit(go)}>
      <span role="group" aria-label="Kuryer" className="flex min-w-0 flex-wrap items-center gap-2 md:mr-3">
        <b className="font-semibold">Kuryer</b>
        {couriers.length <= 5 ? (
          couriers.map((c) => (
            <Option key={c.id} on={courier === c.id} onClick={() => (setCourier(c.id), setMissing(false))}>
              {c.full_name}
            </Option>
          ))
        ) : (
          <select
            aria-label="Kuryer"
            value={courier}
            onChange={(e) => (setCourier(e.target.value), setMissing(false))}
            className={cx(FIELD, 'max-w-full')}
          >
            <option value="">Tanlang</option>
            {couriers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </select>
        )}
      </span>
      <span role="group" aria-label="Kuni" className="flex min-w-0 flex-wrap items-center gap-2">
        <b className="font-semibold">Kuni</b>
        {days.map((d, i) => (
          <Option key={d} on={!other && day === d} onClick={() => (setDay(d), setOther(false), setMissing(false))}>
            {i === 0 ? 'Bugun' : i === 1 ? 'Ertaga' : date(`${d}T12:00:00+05:00`)}
          </Option>
        ))}
        <Option on={other} onClick={() => setOther(true)}>
          Boshqa kun
        </Option>
        {other && (
          <DateField
            aria-label="Yetkazish sanasi"
            className="w-44"
            value={day}
            min={days[0]}
            onChange={(d) => (setDay(d), setMissing(false))}
          />
        )}
      </span>
      <button type="submit" disabled={saving} className={cx(BUTTON, FILLED)}>
        Berish
      </button>
      <Close onClick={cancel} />
      {missing && (
        <span role="alert" className="text-[13.5px] font-semibold text-danger">
          {courier ? 'Kunini tanlang' : 'Kuryerni tanlang'}
        </span>
      )}
    </form>
  );
}

function Lost({ saving, move, cancel }: FormProps) {
  const [other, setOther] = useState(false);
  const send = (reason: ReturnReason, note?: string) =>
    move({ state: 'returned', reason, note }, `Atkaz: ${RETURN_REASON_LABEL[reason].toLowerCase()}`);
  return (
    <>
      <b className="font-semibold">Nega olmadi?</b>
      {RETURN_REASONS.map((r) => (
        <Option
          key={r}
          on={r === 'other' ? other : undefined}
          disabled={saving}
          onClick={() => (r === 'other' ? setOther(!other) : send(r))}
        >
          {RETURN_REASON_LABEL[r]}
        </Option>
      ))}
      {other ? <WordsForm saving={saving} button="Atkaz" send={(note) => send('other', note)} /> : null}
      <Close onClick={cancel} />
    </>
  );
}

function Words({
  saving,
  text,
  button,
  optional,
  send,
  cancel,
}: FormProps & { text: string; button: string; optional?: boolean; send: (note: string) => void }) {
  return (
    <>
      <b className="font-semibold">{text}</b>
      <WordsForm saving={saving} button={button} optional={optional} send={send} />
      <Close onClick={cancel} />
    </>
  );
}
function WordsForm({
  saving,
  button,
  optional,
  send,
}: {
  saving: boolean;
  button: string;
  optional?: boolean;
  send: (note: string) => void;
}) {
  const [words, setWords] = useState('');
  return (
    <form
      className="flex min-w-0 flex-wrap items-center gap-2 max-md:w-full"
      onSubmit={submit(() => {
        if (optional || words.trim()) send(words.trim());
      })}
    >
      <input
        autoFocus
        aria-label="Sababi"
        placeholder={optional ? 'Sababi (ixtiyoriy)' : 'Sababini yozing'}
        maxLength={300}
        required={!optional}
        value={words}
        onChange={(e) => setWords(e.target.value)}
        className={cx(FIELD, 'w-64 max-w-full max-md:w-full')}
      />
      <button type="submit" disabled={saving} className={cx(BUTTON, FILLED)}>
        {button}
      </button>
    </form>
  );
}

/** "800 000 so‘m olindimi?" One press when everything was taken; a part of the order is Uspeshka too. */
function Won({ order, saving, move, cancel }: FormProps) {
  const [part, setPart] = useState(false);
  const [taken, setTaken] = useState<Record<string, number>>(() =>
    Object.fromEntries(order.items.map((i) => [i.product_id, i.qty])),
  );
  const [sum, setSum] = useState('');
  const [error, setError] = useState<string | null>(null);
  const pieces = Object.values(taken).reduce((a, n) => a + n, 0);
  const go = () => {
    const got = Number(sum.replace(/\D/g, ''));
    if (pieces === 0) return setError('Hech narsa olmagan bo‘lsa, Atkazni bosing');
    if (!got) return setError('Olingan pulni yozing');
    if (got > order.total) return setError(`Olingan pul ${money(order.total)}dan ko‘p bo‘lmasin`);
    move(
      {
        state: 'delivered',
        taken_total: got,
        items: order.items.map((i) => ({ product_id: i.product_id, qty: taken[i.product_id] ?? 0 })),
      },
      `Uspeshka, ${money(got)} olindi`,
    );
  };
  if (!part)
    return (
      <>
        <b className="font-semibold">{money(order.total)} olindimi?</b>
        <button
          type="button"
          disabled={saving}
          onClick={() => move({ state: 'delivered' }, `Uspeshka, ${money(order.total)} olindi`)}
          className={cx(BUTTON, FILLED)}
        >
          Ha, olindi
        </button>
        <Option disabled={saving} onClick={() => setPart(true)}>
          Bir qismini oldi
        </Option>
        <Close onClick={cancel} />
      </>
    );
  const round =
    'flex size-9 items-center justify-center rounded-full border border-line bg-card text-fg disabled:opacity-40 max-md:size-11';
  return (
    <form className={ROW} onSubmit={submit(go)}>
      <b className="font-semibold">Nechta oldi?</b>
      {order.items.map((i) => {
        const n = taken[i.product_id] ?? 0;
        const set = (v: number) => {
          setTaken((t) => ({ ...t, [i.product_id]: v }));
          setError(null);
        };
        return (
          <span key={i.product_id} role="group" aria-label={i.name} className="flex items-center gap-1.5 md:mr-2">
            <span>{i.name}</span>
            <button
              type="button"
              aria-label="Kamaytirish"
              disabled={n <= 0}
              onClick={() => set(n - 1)}
              className={round}
            >
              <Minus className="size-4" aria-hidden />
            </button>
            <b aria-label="Olingan soni" className="min-w-11 text-center font-semibold tabular-nums">
              {n} / {i.qty}
            </b>
            <button
              type="button"
              aria-label="Ko‘paytirish"
              disabled={n >= i.qty}
              onClick={() => set(n + 1)}
              className={round}
            >
              <Plus className="size-4" aria-hidden />
            </button>
          </span>
        );
      })}
      <label className="flex items-center gap-2">
        <b className="font-semibold">Olingan pul</b>
        <input
          inputMode="numeric"
          placeholder="0"
          value={sum}
          onChange={(e) => (setSum(groupDigits(e.target.value.replace(/\D/g, '').slice(0, 11))), setError(null))}
          className={cx(FIELD, 'w-36 text-right font-semibold')}
        />
        so‘m
      </label>
      <button type="submit" disabled={saving} className={cx(BUTTON, FILLED)}>
        Uspeshka
      </button>
      <Close onClick={cancel} />
      {error && (
        <span role="alert" className="text-[13.5px] font-semibold text-danger">
          {error}
        </span>
      )}
    </form>
  );
}
