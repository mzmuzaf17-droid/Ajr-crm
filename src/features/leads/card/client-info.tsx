'use client';
import { ChevronDown, Pencil } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Overlay } from '@/components/overlay';
import { Button, Field, Input, Select } from '@/components/ui';
import { REGIONS } from '@/lib/labels';
import { saveClient } from '../actions';
import type { ExtraField, Profile } from '../queries';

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
  extra,
  products,
}: {
  lead: string;
  base: InfoBase;
  profile: Profile | null;
  extra: ExtraField[];
  products: ProductOption[];
}) {
  const [open, setOpen] = useState(false);
  const extraRows = (secret: boolean): [string, string | null][] =>
    extra.filter((f) => f.secret === secret).map((f) => [f.label, f.value]);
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
    ['Manba', base.source_name ?? null],
    ['Kelgan', base.created ?? null],
    ['Ariza izohi', base.note ?? null],
    ...extraRows(false),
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
    ...extraRows(true),
  ];
  // Keep filled values visible; reveal missing field names on request.
  const missing = [...baseRows, ...profileRows]
    .filter(([k, v]) => !v && !['Ariza izohi', 'Manba', 'Kelgan'].includes(k))
    .map(([k]) => k);
  const list = (rows: [string, string | null][]) =>
    rows
      .filter(([, v]) => v)
      .map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-xs leading-5 text-subtle">{k}</dt>
          <dd className="min-w-0 text-[13px] leading-5 break-words whitespace-pre-wrap">{v}</dd>
        </div>
      ));
  const anyProfile = profileRows.some(([, v]) => v);
  return (
    <section className="flex flex-col gap-2.5 rounded-xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Mijoz ma’lumoti</h2>
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)} className="min-h-8 px-2 text-xs">
          <Pencil className="size-3.5" aria-hidden /> Tahrirlash
        </Button>
      </div>
      <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-2 gap-y-1">{list(baseRows)}</dl>
      <div className="flex items-center justify-between border-t border-line pt-2">
        <h3 className="text-xs font-semibold text-subtle">Anketa</h3>
        <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs tabular-nums text-subtle">{filled} / 8</span>
      </div>
      {anyProfile && <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-2 gap-y-1">{list(profileRows)}</dl>}
      {missing.length > 0 && (
        <div className="flex flex-wrap items-start gap-x-2 border-t border-line pt-1.5 text-xs">
          <details className="group min-w-0 flex-1">
            <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1 font-semibold text-subtle hover:text-fg [&::-webkit-details-marker]:hidden">
              <ChevronDown className="size-3.5 shrink-0 -rotate-90 group-open:rotate-0" aria-hidden />
              Kiritilmagan ma’lumotlar
            </summary>
            <ul className="list-inside list-disc py-1 pl-4 text-xs leading-5 text-subtle">
              {missing.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          </details>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="min-h-8 shrink-0 rounded px-1 font-semibold text-primary-strong hover:underline"
          >
            To‘ldirish
          </button>
        </div>
      )}
      {open && (
        <EditDialog
          lead={lead}
          base={base}
          profile={profile}
          extra={extra}
          products={products}
          onClose={() => setOpen(false)}
        />
      )}
    </section>
  );
}

function EditDialog({
  lead,
  base,
  profile,
  extra,
  products,
  onClose,
}: {
  lead: string;
  base: InfoBase;
  profile: Profile | null;
  extra: ExtraField[];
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
              Object.fromEntries(extra.map((f) => [f.code, v[`x_${f.code}`] ?? ''])),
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
          <ExtraInputs fields={extra.filter((f) => !f.secret)} />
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
          <ExtraInputs fields={extra.filter((f) => f.secret)} />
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

function ExtraInputs({ fields }: { fields: ExtraField[] }) {
  return fields.map((f) => (
    <Field key={f.code} label={f.label} htmlFor={`ci-x-${f.code}`}>
      {f.kind === 'select' ? (
        <Select id={`ci-x-${f.code}`} name={`x_${f.code}`} defaultValue={f.value ?? ''}>
          <option value="">—</option>
          {f.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </Select>
      ) : (
        <Input
          id={`ci-x-${f.code}`}
          name={`x_${f.code}`}
          type={f.kind === 'date' ? 'date' : 'text'}
          inputMode={f.kind === 'number' ? 'decimal' : undefined}
          defaultValue={f.value ?? ''}
        />
      )}
    </Field>
  ));
}
