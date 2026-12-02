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
    ['Viloyat, tuman', base.region],
    ['Manzil', base.address],
    ['Mahsulot', base.product_name],
    ['Manba · kelgan', [base.source_name, base.created].filter(Boolean).join(' · ') || null],
  ];
  // The note left with the request is shown only when there is one.
  if (base.note) baseRows.push(['Ariza izohi', base.note]);
  const profileRows: [string, string | null][] = [
    [
      'Kim uchun · yoshi',
      [p?.for_whom, p?.age ? `${p.age}${p.gender ? `, ${p.gender}` : ''}` : p?.gender].filter(Boolean).join(' · ') ||
        null,
    ],
    ['Asosiy muammo', [p?.problem, p?.since].filter(Boolean).join(', ') || null],
    ['Oldin ichgan', p?.previous_product ?? null],
    ['Surunkali kasallik', p?.chronic ?? null],
    ['Homiladorlik · allergiya', [p?.pregnancy, p?.allergy].filter(Boolean).join(' · ') || null],
  ];
  const BASE_ROWS = baseRows.length;
  const rows = [...baseRows, ...profileRows];
  const unasked = profileRows.filter(([, v]) => !v).length;
  return (
    <section className="rounded-2xl border border-line bg-card px-4 py-3.5">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-[15px] font-bold">Mijoz ma’lumoti</h2>
        <span className="flex items-center gap-2">
          <span className="text-xs text-subtle">{filled} / 8</span>
          <Button size="sm" variant="outline" onClick={() => setOpen(true)} className="min-h-7 px-2.5 text-xs">
            Tahrirlash
          </Button>
        </span>
      </div>
      <dl>
        {rows.map(([k, v], i) => (
          <div
            key={k}
            className={`flex justify-between gap-3 py-2 ${i < rows.length - 1 ? 'border-b border-line' : ''}`}
          >
            <dt className="max-w-[45%] shrink-0 text-xs text-subtle">{k}</dt>
            <dd
              className={`min-w-0 text-right text-sm font-medium break-words whitespace-pre-wrap ${v ? '' : 'text-subtle'}`}
            >
              {v ?? <span aria-label={i < BASE_ROWS ? 'Kiritilmagan' : 'So‘ralmagan'}>—</span>}
            </dd>
          </div>
        ))}
      </dl>
      {unasked > 0 && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-2 w-full rounded-lg bg-warning/10 px-3 py-1.5 text-left text-xs font-semibold text-warning hover:bg-warning/15"
        >
          {unasked} ta savol hali so‘ralmagan — to‘ldirish
        </button>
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
