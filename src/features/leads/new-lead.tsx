'use client';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import type { ProductOption, SourceOption } from '@/components/app-shell';
import { Overlay } from '@/components/overlay';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import { REGIONS } from '@/lib/labels';
import { createLead } from './actions';

export function NewLeadButton({
  products,
  sources,
  compact = false,
  baza = false,
}: {
  products: ProductOption[];
  sources: SourceOption[];
  compact?: boolean;
  baza?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={trigger}
        variant="action"
        size={compact ? 'sm' : 'md'}
        onClick={() => setOpen(true)}
        aria-label={baza ? 'Bazaga mijoz qo‘shish' : 'Yangi lid qo‘shish'}
        className={compact ? 'max-[374px]:size-11 max-[374px]:px-0' : undefined}
      >
        <Plus className="size-4 shrink-0" aria-hidden />
        <span className={compact ? 'max-[374px]:hidden' : undefined}>{baza ? 'Bazaga qo‘shish' : 'Yangi lid'}</span>
      </Button>
      {open && <NewLeadDialog baza={baza} products={products} sources={sources} onClose={() => setOpen(false)} returnFocus={trigger} />}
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
  returnFocus: React.RefObject<HTMLButtonElement | null>;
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
