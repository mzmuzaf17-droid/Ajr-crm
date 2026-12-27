'use client';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import type { ProductOption, SourceOption } from '@/components/app-shell';
import { Overlay } from '@/components/overlay';
import { Button, cx, Field, Input, Select, Textarea } from '@/components/ui';
import { REGIONS } from '@/lib/labels';
import { createLead } from './actions';

/** Where the name of the button has room: a wide row, the open top of the home screen, or never. */
const LOOK = {
  row: ['@min-[860px]:w-auto @min-[860px]:px-[18px]', '@min-[860px]:inline'],
  home: ['lg:w-auto lg:pr-5 lg:pl-4', 'lg:inline'],
  small: ['', ''],
} as const;

/** Opens the form of the top row from another place: the "Yangi lead" column of the board (U41). */
export const NEW_LEAD_EVENT = 'ajr:new-lead';

/** "+ Yangi lid" at the end of the top row; only the plus where the row is narrow. */
export function NewLeadButton({
  products,
  sources,
  baza = false,
  look = 'row',
}: {
  products: ProductOption[];
  sources: SourceOption[];
  baza?: boolean;
  look?: keyof typeof LOOK;
}) {
  const [open, setOpen] = useState(false);
  // The button that opened the form gets the focus back.
  const trigger = useRef<HTMLElement>(null);
  useEffect(() => {
    const ask = () => {
      trigger.current = document.activeElement as HTMLElement | null;
      setOpen(true);
    };
    window.addEventListener(NEW_LEAD_EVENT, ask);
    return () => window.removeEventListener(NEW_LEAD_EVENT, ask);
  }, []);
  const label = baza ? 'Bazaga mijoz qo‘shish' : 'Yangi lid qo‘shish';
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          trigger.current = e.currentTarget;
          setOpen(true);
        }}
        aria-label={label}
        title={label}
        className={cx(
          'flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-[22px] bg-action bg-n-go font-semibold whitespace-nowrap text-action-fg hover:bg-action-hover hover:bg-none',
          LOOK[look][0],
        )}
      >
        <Plus className="size-[17px] shrink-0" aria-hidden />
        <span className={cx('hidden', LOOK[look][1])}>{baza ? 'Bazaga qo‘shish' : 'Yangi lid'}</span>
      </button>
      {open &&
        createPortal(
          <NewLeadDialog
            baza={baza}
            products={products}
            sources={sources}
            onClose={() => setOpen(false)}
            returnFocus={trigger}
          />,
          document.body,
        )}
    </>
  );
}

function NewLeadDialog({
  products,
  sources,
  onClose,
  returnFocus,
  baza,
}: {
  products: ProductOption[];
  sources: SourceOption[];
  baza: boolean;
  onClose: () => void;
  returnFocus: React.RefObject<HTMLElement | null>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<{ name?: string; phone?: string }>({});

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const errs = {
      name: v.full_name?.trim() ? undefined : 'Mijoz ismini yozing',
      phone: (v.phone ?? '').replace(/\D/g, '').length >= 9 ? undefined : 'Telefon raqamini to‘liq yozing',
    };
    setFieldErr(errs);
    if (errs.name || errs.phone) return;
    setError(null);
    start(async () => {
      const r = await createLead({
        pipeline: baza ? 'baza' : 'lidlar',
        full_name: v.full_name!,
        phone: v.phone!,
        product_id: v.product_id,
        source_id: v.source_id,
        region: v.region,
        address: v.address,
        note: v.note,
      });
      if (!r.ok) return setError(r.error);
      onClose();
      router.push(`/lid/${r.data!.id}`);
    });
  }

  return (
    <Overlay title={baza ? 'Bazaga mijoz qo‘shish' : 'Yangi lid'} onClose={onClose} returnFocus={returnFocus}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Mijoz ismi" htmlFor="nl-name" error={fieldErr.name}>
            <Input
              id="nl-name"
              name="full_name"
              autoComplete="off"
              autoFocus
              onChange={() => setFieldErr((e) => ({ ...e, name: undefined }))}
            />
          </Field>
          <Field label="Telefon" htmlFor="nl-phone" hint="Masalan: 90 123 45 67" error={fieldErr.phone}>
            <Input
              id="nl-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              onChange={() => setFieldErr((e) => ({ ...e, phone: undefined }))}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Mahsulot" htmlFor="nl-product">
            <Select id="nl-product" name="product_id" defaultValue="">
              <option value="">Hali tanlanmagan</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Manba" htmlFor="nl-source" hint="Mijoz qayerdan bildi">
            <Select id="nl-source" name="source_id" defaultValue={sources[0]?.id ?? ''}>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Viloyat (ixtiyoriy)" htmlFor="nl-region" hint="Ro‘yxatdan tanlang yoki yozing">
            <Input id="nl-region" name="region" list="nl-regions" autoComplete="off" />
            <datalist id="nl-regions">
              {REGIONS.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </Field>
          <Field label="Manzil (ixtiyoriy)" htmlFor="nl-address">
            <Input id="nl-address" name="address" />
          </Field>
        </div>
        <Field label="Izoh (ixtiyoriy)" htmlFor="nl-note">
          <Textarea id="nl-note" name="note" rows={3} placeholder="Masalan: kechqurun qo‘ng‘iroq qiling" />
        </Field>
        {error && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? 'Saqlanmoqda…' : baza ? 'Bazaga qo‘shish' : 'Lidni qo‘shish'}
          </Button>
        </div>
      </form>
    </Overlay>
  );
}
