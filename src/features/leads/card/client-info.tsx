'use client';
import { ChevronDown, CircleAlert, Pencil } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Overlay } from '@/components/overlay';
import { Button, cx, Field, Input, Select } from '@/components/ui';
import { REGIONS } from '@/lib/labels';
import { saveClient } from '../actions';
import type { Profile } from '../queries';

const Q: [keyof Profile, string][] = [
  ['for_whom', 'Kim uchun'],
  ['problem', 'Asosiy muammo'],
  ['since', 'Qachondan beri'],
  ['previous_product', 'Oldin nima ichgan'],
  ['chronic', 'Surunkali kasallik'],
  ['pregnancy', 'Homiladorlik / emizish'],
  ['allergy', 'Allergiya'],
];

export interface InfoBase {
  full_name: string;
  region: string | null;
  address: string | null;
  product_id: string | null;
  product_name: string | null;
  /** note left with the request ("Yangi lid" → Izoh, or the web form) */
  note?: string | null;
  source_name?: string;
  created?: string;
}

interface Row {
  label: string;
  value: string | null;
  /** the field of the edit dialog it opens; none: filled by the system */
  field?: string;
  /** a question to ask before selling */
  ask?: boolean;
}

/**
 * What is known about the client (U31): main facts, address, the rest. A value opens the edit dialog on its own
 * field; a missing one says "Kiritish", so the operator sees at a glance what is still to ask.
 */
export function ClientInfo({
  lead,
  base,
  profile: p,
  products,
}: {
  lead: string;
  base: InfoBase;
  profile: Profile | null;
  products: ProductOption[];
}) {
  /** null: closed; otherwise the field to start from ('' — the first one) */
  const [edit, setEdit] = useState<string | null>(null);
  const main: Row[] = [
    { label: 'Muammosi', value: [p?.problem, p?.since].filter(Boolean).join(', ') || null, field: 'problem' },
    { label: 'Kim uchun', value: p?.for_whom ?? null, field: 'for_whom' },
    { label: 'Yoshi, jinsi', value: [p?.age, p?.gender].filter(Boolean).join(', ') || null, field: 'age' },
    { label: 'Mahsulot', value: base.product_name, field: 'product' },
    { label: 'Allergiya', value: p?.allergy ?? null, field: 'allergy', ask: true },
    { label: 'Surunkali kasallik', value: p?.chronic ?? null, field: 'chronic', ask: true },
  ];
  const place: Row[] = [
    { label: 'Viloyat', value: base.region, field: 'region' },
    { label: 'Manzil', value: base.address, field: 'address' },
  ];
  const more: Row[] = [
    { label: 'Oldin ichgan', value: p?.previous_product ?? null, field: 'previous_product' },
    ...(p?.gender === 'erkak'
      ? []
      : [{ label: 'Homiladorlik', value: p?.pregnancy ?? null, field: 'pregnancy', ask: true }]),
    { label: 'Manba', value: base.source_name ?? null },
    { label: 'Kelgan', value: base.created ?? null },
    ...(base.note ? [{ label: 'Ariza izohi', value: base.note }] : []),
  ];
  const count = (rows: Row[]) => `${rows.filter((r) => r.value).length} / ${rows.length}`;
  const list = (rows: Row[]) => (
    <dl className="flex flex-col">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[6.25rem_minmax(0,1fr)] items-start gap-x-2">
          <dt className="py-1 text-[13px] leading-5 text-subtle">{r.label}</dt>
          <dd className="min-w-0 text-[13px] leading-5">
            {r.field ? (
              <button
                type="button"
                aria-label={`${r.label}: ${r.value ?? 'kiritish'}`}
                title={r.value ? 'O‘zgartirish' : r.ask ? 'Sotishdan oldin so‘rang' : 'Kiritish'}
                onClick={() => setEdit(r.field!)}
                className={cx(
                  '-mx-1.5 inline-flex max-w-full min-h-7 items-center gap-1.5 rounded-md px-1.5 py-1 text-left font-semibold hover:bg-muted max-lg:min-h-9',
                  !r.value && 'text-primary',
                )}
              >
                <span className="min-w-0 break-words whitespace-pre-wrap">{r.value ?? 'Kiritish'}</span>
                {!r.value && r.ask && <CircleAlert className="size-3.5 shrink-0 text-warning" aria-hidden />}
              </button>
            ) : (
              <span className="block py-1 font-medium break-words whitespace-pre-wrap">{r.value ?? '—'}</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
  const head = (title: string, rows: Row[]) => (
    <h2 className="flex items-baseline gap-2 text-sm font-semibold">
      {title}
      <span className="text-xs font-medium text-subtle tabular-nums">{count(rows)}</span>
    </h2>
  );
  return (
    <>
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          {head('Asosiy ma’lumotlar', main)}
          <button
            type="button"
            aria-label="Tahrirlash"
            title="Hammasini tahrirlash"
            onClick={() => setEdit('')}
            className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded-full text-subtle hover:bg-muted hover:text-fg max-lg:size-10"
          >
            <Pencil className="size-4" aria-hidden />
          </button>
        </div>
        {list(main)}
      </div>
      <div className="flex flex-col gap-1 border-t border-line pt-3">
        {head('Manzil', place)}
        {list(place)}
      </div>
      <details className="group border-t border-line pt-1.5">
        <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
          {head('Qo‘shimcha ma’lumotlar', more)}
          <ChevronDown className="size-4 shrink-0 text-subtle transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        {list(more)}
      </details>
      {edit !== null && (
        <EditDialog
          lead={lead}
          base={base}
          profile={p}
          products={products}
          start={edit}
          onClose={() => setEdit(null)}
        />
      )}
    </>
  );
}

function EditDialog({
  lead,
  base,
  profile,
  products,
  start: field,
  onClose,
}: {
  lead: string;
  base: InfoBase;
  profile: Profile | null;
  products: ProductOption[];
  /** field to start from */
  start: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (field) form.current?.querySelector<HTMLElement>(`#ci-${field}`)?.focus();
  }, [field]);
  return (
    <Overlay title="Mijoz ma’lumoti" onClose={onClose} wide>
      <form
        ref={form}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          start(async () => {
            const r = await saveClient(
              lead,
              {
                full_name: v.full_name ?? '',
                region: v.region ?? '',
                address: v.address ?? '',
                product_id: v.product_id ?? '',
              },
              {
                for_whom: v.for_whom ?? '',
                age: v.age ?? '',
                gender: (v.gender ?? '') as '' | 'ayol' | 'erkak',
                problem: v.problem ?? '',
                since: v.since ?? '',
                previous_product: v.previous_product ?? '',
                chronic: v.chronic ?? '',
                pregnancy: v.pregnancy ?? '',
                allergy: v.allergy ?? '',
              },
            );
            if (!r.ok) return setError(r.error);
            onClose();
            router.refresh();
          });
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ism" htmlFor="ci-name">
            <Input id="ci-name" name="full_name" defaultValue={base.full_name} required />
          </Field>
          <Field label="Mahsulot" htmlFor="ci-product">
            <Select id="ci-product" name="product_id" defaultValue={base.product_id ?? ''}>
              <option value="">Hali tanlanmagan</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Viloyat, tuman" htmlFor="ci-region">
            <Input id="ci-region" name="region" list="ci-regions" autoComplete="off" defaultValue={base.region ?? ''} />
            <datalist id="ci-regions">
              {REGIONS.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </Field>
          <Field label="Manzil" htmlFor="ci-address">
            <Input id="ci-address" name="address" defaultValue={base.address ?? ''} />
          </Field>
        </div>
        <h3 className="text-sm font-bold">Anketa (maxfiy)</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Yoshi" htmlFor="ci-age">
            <Input id="ci-age" name="age" inputMode="numeric" defaultValue={profile?.age ?? ''} />
          </Field>
          <Field label="Jinsi" htmlFor="ci-gender">
            <Select id="ci-gender" name="gender" defaultValue={profile?.gender ?? ''}>
              <option value="">—</option>
              <option value="ayol">Ayol</option>
              <option value="erkak">Erkak</option>
            </Select>
          </Field>
          {Q.map(([k, label]) => (
            <Field key={k} label={label} htmlFor={`ci-${k}`}>
              <Input id={`ci-${k}`} name={k} defaultValue={(profile?.[k] as string | null) ?? ''} />
            </Field>
          ))}
        </div>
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
            Saqlash
          </Button>
        </div>
      </form>
    </Overlay>
  );
}
