'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Overlay } from '@/components/overlay';
import { Button, Field, Input, Select } from '@/components/ui';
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

/** "Mijoz ma’lumoti": compact rows + one edit dialog (base data and the BAD questionnaire). */
export function ClientInfo({
  lead,
  base,
  profile,
  products,
}: {
  lead: string;
  base: InfoBase;
  profile: Profile | null;
  products: ProductOption[];
}) {
  const [open, setOpen] = useState(false);
  const p = profile;
  const filled = [
    p?.for_whom,
    p?.age,
    p?.problem,
    p?.since,
    p?.previous_product,
    p?.chronic,
    p?.pregnancy,
    p?.allergy,
  ].filter((x) => x !== null && x !== undefined && x !== '').length;
  const baseRows: [string, string | null][] = [
    ['Viloyat', base.region],
    ['Manzil', base.address],
    ['Mahsulot', base.product_name],
    ['Manba', [base.source_name, base.created].filter(Boolean).join(' · ') || null],
    ['Ariza izohi', base.note ?? null],
  ];
  const profileRows: [string, string | null][] = [
    [
      'Kim uchun',
      [p?.for_whom, p?.age ? `${p.age}${p.gender ? `, ${p.gender}` : ''}` : p?.gender].filter(Boolean).join(' · ') ||
        null,
    ],
    ['Muammo', [p?.problem, p?.since].filter(Boolean).join(', ') || null],
    ['Oldin ichgan', p?.previous_product ?? null],
    ['Surunkali', p?.chronic ?? null],
    ['Homiladorlik', p?.pregnancy ?? null],
    ['Allergiya', p?.allergy ?? null],
  ];
  // Only filled rows are listed; the empty ones are named in one quiet line (no wall of dashes).
  const missing = [...baseRows, ...profileRows]
    .filter(([k, v]) => !v && k !== 'Ariza izohi')
    .map(([k]) => k.toLowerCase());
  const list = (rows: [string, string | null][]) =>
    rows
      .filter(([, v]) => v)
      .map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="py-1 text-xs leading-5 text-subtle">{k}</dt>
          <dd className="min-w-0 py-1 text-sm leading-5 break-words whitespace-pre-wrap">{v}</dd>
        </div>
      ));
  const anyProfile = profileRows.some(([, v]) => v);
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Mijoz ma’lumoti</h2>
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)} className="min-h-7 px-2 text-xs">
          Tahrirlash
        </Button>
      </div>
      <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3">{list(baseRows)}</dl>
      <div className="flex items-center justify-between border-t border-line pt-2">
        <h3 className="text-xs font-semibold text-subtle">Anketa</h3>
        <span className="text-xs text-subtle">{filled} / 8</span>
      </div>
      {anyProfile && <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3">{list(profileRows)}</dl>}
      {missing.length > 0 && (
        <p className="text-xs text-subtle">
          Kiritilmagan: {missing.join(', ')} ·{' '}
          <button type="button" onClick={() => setOpen(true)} className="font-semibold text-primary hover:underline">
            to‘ldirish
          </button>
        </p>
      )}
      {open && (
        <EditDialog lead={lead} base={base} profile={profile} products={products} onClose={() => setOpen(false)} />
      )}
    </section>
  );
}

function EditDialog({
  lead,
  base,
  profile,
  products,
  onClose,
}: {
  lead: string;
  base: InfoBase;
  profile: Profile | null;
  products: ProductOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <Overlay title="Mijoz ma’lumoti" onClose={onClose} wide>
      <form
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
