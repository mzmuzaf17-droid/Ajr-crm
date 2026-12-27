'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { faceColor, initials } from '@/lib/format';
import { formatPhone, normalizePhone } from '@/lib/phone';
import { deleteContact, logPhoneCopy, saveContact, saveField } from '../actions';
import { ClientFacts, type Facts, type LastOrder } from './client-facts';
import { useCard } from './card-context';
import { useCardShortcut } from './card-keys';
import { CartIcon, CopyIcon, DownIcon, PenIcon, PhoneIcon, PlusIcon } from './icons';
import { Alert, GO, INPUT } from './kit';
import { OwnerPanel, type OwnerView } from './owner-panel';
import type { Colleague } from './talk';

export interface ContactView {
  id: string;
  name: string;
  phone: string;
  /** MicroSIP link */
  dial: string;
}

/** The left side of the card: who the client is, how to reach them, what is known, and "Buyurtma urish". */
export function ClientPanel({
  dial,
  kind,
  owner,
  staff,
  contacts,
  facts,
  products,
  last,
  orders,
  canOrder,
  ownOrder,
  top,
}: {
  dial: string;
  /** "Eski mijoz" / "Yangi mijoz" */
  kind: string;
  owner: OwnerView;
  staff: Colleague[];
  contacts: ContactView[];
  facts: Facts;
  products: { id: string; name: string }[];
  last: LastOrder | null;
  orders: number;
  canOrder: boolean;
  /** this lead has its order already: the button opens it */
  ownOrder: boolean;
  /** the way back and the place in the list */
  top: ReactNode;
}) {
  const { lead, openOrder, setTab } = useCard();
  const [ownerOpen, setOwnerOpen] = useState(false);
  /** the address list takes the place of the details, so the owner's history closes for it */
  const manager = lead.role !== 'operator';
  return (
    <section
      aria-label="Mijoz"
      className="flex min-w-0 flex-[1_1_max(272px,var(--client-w,20%))] flex-col overflow-hidden border-line bg-k-panel min-[721px]:border-r"
    >
      <div className="flex min-h-[260px] flex-[1_1_0px] flex-col gap-[11px] overflow-y-auto px-[18px] pt-2 pb-2.5 [scrollbar-width:thin] max-[700px]:min-h-0 max-[700px]:flex-none">
        <div className="-mx-1.5 max-[700px]:hidden">{top}</div>
        <div className="flex items-center gap-[11px] max-[700px]:pt-1.5">
          <span
            aria-hidden
            className="flex size-11 flex-none items-center justify-center rounded-full font-semibold text-white"
            style={{ background: faceColor(lead.name) }}
          >
            {initials(lead.name)}
          </span>
          <div className="min-w-0 flex-1">
            <ClientName />
            <div className="text-[13px] text-subtle" data-owner-tag>
              {kind}, mas’ul{' '}
              {manager && lead.own ? (
                <button
                  type="button"
                  aria-expanded={ownerOpen}
                  title="Mas’ul xodim va tarix"
                  onClick={() => setOwnerOpen((o) => !o)}
                  className="-my-1 inline-flex min-h-[26px] items-center gap-[3px] rounded-[7px] bg-k-10 px-[5px] text-[13px] font-semibold text-k-accent max-[700px]:min-h-8"
                >
                  {owner.name ?? 'yo‘q'}
                  <DownIcon size={13} strokeWidth={2.4} />
                </button>
              ) : (
                (owner.name ?? 'yo‘q')
              )}
            </div>
          </div>
        </div>

        <MainPhone dial={dial} />

        {ownerOpen ? (
          <OwnerPanel owner={owner} staff={staff} onClose={() => setOwnerOpen(false)} />
        ) : (
          <>
            <Contacts contacts={contacts} />
            <ClientFacts
              facts={facts}
              products={products}
              last={last}
              orders={orders}
              className="max-[700px]:hidden"
              lead={lead.id}
            />
          </>
        )}
      </div>
      {(canOrder || ownOrder) && (
        <div className="flex flex-none flex-col px-[18px] pt-2.5 pb-4">
          <button
            type="button"
            aria-keyshortcuts={canOrder ? 'B' : undefined}
            title={canOrder ? 'Buyurtma urish (B)' : undefined}
            onClick={() => (canOrder ? openOrder() : setTab('orders'))}
            className={cx(
              'flex min-h-11 flex-none items-center justify-center gap-2 rounded-[10px] text-[15px] font-semibold',
              canOrder ? GO : 'bg-muted text-fg',
            )}
          >
            <CartIcon size={18} />
            {canOrder ? 'Buyurtma urish' : 'Zakazni ko‘rish'}
          </button>
        </div>
      )}
    </section>
  );
}

/** The name; a click turns it into a field, like every other line of the panel. */
function ClientName() {
  const { lead, act } = useCard();
  const [edit, setEdit] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const cancel = useRef(false);
  const name = typed ?? lead.name;

  const save = async (text: string) => {
    setEdit(false);
    const v = text.trim();
    if (cancel.current || !v || v === lead.name) return void (cancel.current = false);
    setTyped(v);
    await act(() => saveField(lead.id, 'full_name', v));
    setTyped(null);
  };
  return (
    <h1 className="text-[18px] leading-[1.25] font-semibold tracking-[-0.01em] break-words">
      {edit ? (
        <input
          autoFocus
          aria-label="Mijoz ismi"
          defaultValue={name}
          maxLength={100}
          onFocus={(e) => e.target.select()}
          onBlur={(e) => void save(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') cancel.current = true;
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
          }}
          className="h-[34px] w-full rounded-[9px] border border-k-accent bg-card px-[9px] text-[16px] font-semibold text-fg"
        />
      ) : lead.own ? (
        <button type="button" title="O‘zgartirish" onClick={() => setEdit(true)} className="text-left">
          {name}
        </button>
      ) : (
        name
      )}
    </h1>
  );
}

function useCopy() {
  const { lead, say } = useCard();
  const router = useRouter();
  return async (phone: string, shown: HTMLElement | null) => {
    try {
      await navigator.clipboard.writeText(phone);
    } catch {
      // Clipboard blocked: nothing was copied, so nothing to log. Select the number: Ctrl + C takes it.
      if (shown) window.getSelection()?.selectAllChildren(shown);
      return;
    }
    say('Raqam nusxalandi');
    void logPhoneCopy(lead.id).then(() => router.refresh());
  };
}

/** The number is the call button; copying is next to it and is written to the history. */
function MainPhone({ dial }: { dial: string }) {
  const { lead } = useCard();
  const copy = useCopy();
  const number = useRef<HTMLSpanElement>(null);
  useCardShortcut(['copy'], () => void copy(lead.phone, number.current));
  return (
    <div className="flex gap-2">
      <a
        href={dial}
        title="SIP orqali qo‘ng‘iroq"
        aria-label={`SIP orqali qo‘ng‘iroq: ${formatPhone(lead.phone)}`}
        className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-[10px] bg-call text-[15px] font-semibold whitespace-nowrap text-call-fg"
      >
        <PhoneIcon size={17} />
        <span ref={number} data-phone>
          {formatPhone(lead.phone)}
        </span>
      </a>
      <button
        type="button"
        aria-label="Raqamni nusxalash"
        aria-keyshortcuts="C"
        title="Nusxalash (C)"
        onClick={() => void copy(lead.phone, number.current)}
        className="flex size-11 flex-none items-center justify-center rounded-[10px] border border-line bg-card text-fg"
      >
        <CopyIcon size={17} />
      </button>
    </div>
  );
}

const TAP =
  'flex h-9 w-8 flex-none items-center justify-center rounded-[18px] max-[700px]:min-h-11 max-[700px]:min-w-10';

function Contacts({ contacts }: { contacts: ContactView[] }) {
  const { lead } = useCard();
  const [form, setForm] = useState<string | null>(null);
  if (!contacts.length && !lead.own) return null;
  return (
    <div className="-mt-1.5 flex flex-col gap-[5px]">
      {contacts.map((c) =>
        form === c.id ? (
          <ContactForm key={c.id} contact={c} onClose={() => setForm(null)} />
        ) : (
          <ContactRow key={c.id} contact={c} onEdit={() => setForm(c.id)} />
        ),
      )}
      {form === 'new' ? (
        <ContactForm onClose={() => setForm(null)} />
      ) : (
        !form &&
        lead.own && (
          <button
            type="button"
            onClick={() => setForm('new')}
            className="inline-flex min-h-8 items-center gap-[7px] self-start text-[14px] font-semibold text-k-accent max-[700px]:min-h-11"
          >
            <PlusIcon size={15} />
            Kontakt qo‘shish
          </button>
        )
      )}
    </div>
  );
}

function ContactRow({ contact: c, onEdit }: { contact: ContactView; onEdit: () => void }) {
  const { lead } = useCard();
  const copy = useCopy();
  const number = useRef<HTMLDivElement>(null);
  return (
    <div data-contact className="flex items-center gap-px">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] text-subtle" title={c.name}>
          {c.name}
        </div>
        <div ref={number} className="text-[14px] font-semibold whitespace-nowrap">
          {formatPhone(c.phone)}
        </div>
      </div>
      <a
        href={c.dial}
        aria-label={`Qo‘ng‘iroq qilish: ${c.name}`}
        title="Qo‘ng‘iroq qilish"
        className={cx(TAP, 'text-k-accent')}
      >
        <PhoneIcon size={16} />
      </a>
      <button
        type="button"
        aria-label={`Nusxalash: ${c.name}`}
        title="Nusxalash"
        onClick={() => void copy(c.phone, number.current)}
        className={cx(TAP, 'text-subtle')}
      >
        <CopyIcon size={16} />
      </button>
      {lead.own && (
        <button
          type="button"
          aria-label={`O‘zgartirish: ${c.name}`}
          title="O‘zgartirish"
          onClick={onEdit}
          className={cx(TAP, 'text-subtle')}
        >
          <PenIcon size={16} />
        </button>
      )}
    </div>
  );
}

function ContactForm({ contact, onClose }: { contact?: ContactView; onClose: () => void }) {
  const { lead, say } = useCard();
  const router = useRouter();
  const [name, setName] = useState(contact?.name ?? '');
  const [phone, setPhone] = useState(contact ? formatPhone(contact.phone).replace(/^\+998\s?/, '') : '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const run = async (action: () => ReturnType<typeof saveContact>, done: string) => {
    setSaving(true);
    const r = await action().catch(() => ({
      ok: false as const,
      error: 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.',
    }));
    setSaving(false);
    if (!r.ok) return setError(r.error);
    say(done);
    onClose();
    router.refresh();
  };
  const save = () => {
    const number = normalizePhone(phone);
    if (!name.trim()) return setError('Ismini yozing');
    if (!number) return setError('Raqamni to‘liq yozing');
    if (number === lead.phone) return setError('Bu mijozning asosiy raqami');
    void run(() => saveContact(lead.id, { id: contact?.id, name, phone: number }), 'Kontakt saqlandi');
  };
  const label = 'flex flex-col gap-[5px] text-[13px] text-subtle';
  const button = 'min-h-[38px] flex-none rounded-[19px] text-[14px] font-semibold max-[700px]:min-h-11';

  return (
    <form
      aria-label={contact ? `Kontakt: ${contact.name}` : 'Yangi kontakt'}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="relative flex flex-col gap-[9px] rounded-xl border border-line p-3"
    >
      {contact && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void run(() => deleteContact(lead.id, contact.id), 'Kontakt o‘chirildi')}
          className="absolute top-[3px] right-1 z-[1] min-h-8 px-2 text-[13px] font-semibold text-k-late-fg"
        >
          O‘chirish
        </button>
      )}
      <label className={label}>
        Ismi
        <input
          autoFocus
          value={name}
          maxLength={100}
          onChange={(e) => (setName(e.target.value), setError(null))}
          placeholder="Masalan: Aziz, eri"
          className={INPUT}
        />
      </label>
      <label className={label}>
        Telefon raqami
        <span className="relative block">
          <span className="absolute top-0 left-3 text-[14px] leading-10 text-subtle">+998</span>
          <input
            type="tel"
            inputMode="tel"
            value={phone}
            maxLength={20}
            onChange={(e) => (setPhone(e.target.value), setError(null))}
            placeholder="90 123 45 67"
            className={cx(INPUT, 'pl-[54px]')}
          />
        </span>
      </label>
      {error && <Alert>{error}</Alert>}
      <div className="flex items-center justify-end gap-1">
        <button type="button" onClick={onClose} className={cx(button, 'px-1.5 text-subtle')}>
          Bekor qilish
        </button>
        <button type="submit" disabled={saving} className={cx(button, GO, 'px-3.5')}>
          Saqlash
        </button>
      </div>
    </form>
  );
}
