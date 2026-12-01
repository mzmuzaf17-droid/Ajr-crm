'use client';
import { Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button, inputClass, Select } from '@/components/ui';
import { STAGE_LABEL, STAGES } from '@/lib/labels';

export function LeadFilters({
  sources,
  products,
  showStage,
  operators,
}: {
  sources: { id: string; name: string }[];
  products: { id: string; name: string }[];
  showStage: boolean;
  /** ROP / admin: filter by the responsible operator */
  operators?: { id: string; name: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const v = (k: string) => sp.get(k) ?? '';

  function apply(form: FormData) {
    const p = new URLSearchParams();
    if (sp.get('view')) p.set('view', sp.get('view')!);
    for (const k of ['q', 'etap', 'manba', 'mahsulot', 'masul', 'dan', 'gacha']) {
      const val = String(form.get(k) ?? '').trim();
      if (val) p.set(k, val);
    }
    router.push(p.size ? `${pathname}?${p}` : pathname);
  }

  const any = ['q', 'etap', 'manba', 'mahsulot', 'masul', 'dan', 'gacha'].some((k) => sp.get(k));
  return (
    <form action={apply} key={sp.toString()} className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-[minmax(240px,2fr)_repeat(5,minmax(0,1fr))_auto_auto]" role="search">
      <label className="relative col-span-2 md:col-span-4 xl:col-span-1">
        <span className="sr-only">Qidiruv</span>
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle"
          aria-hidden
        />
        <input
          name="q"
          defaultValue={v('q')}
          placeholder="Ism, oxirgi 4 raqam yoki to‘liq telefon"
          className={`${inputClass} pl-9`}
        />
      </label>
      {showStage && (
        <Select name="etap" defaultValue={v('etap')} aria-label="Etap">
          <option value="">Barcha etaplar</option>
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {STAGE_LABEL[s]}
            </option>
          ))}
        </Select>
      )}
      <Select name="manba" defaultValue={v('manba')} aria-label="Manba">
        <option value="">Barcha manbalar</option>
        {sources.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
      <Select name="mahsulot" defaultValue={v('mahsulot')} aria-label="Mahsulot">
        <option value="">Barcha mahsulotlar</option>
        {products.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
      {operators && (
        <Select name="masul" defaultValue={v('masul')} aria-label="Mas’ul">
          <option value="">Barcha operatorlar</option>
          <option value="none">Biriktirilmagan</option>
          {operators.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
      )}
      <input type="date" name="dan" defaultValue={v('dan')} aria-label="Sanadan" className={inputClass} />
      <input
        type="date"
        name="gacha"
        defaultValue={v('gacha')}
        aria-label="Sanagacha"
        className={inputClass}
      />
      <Button type="submit" variant="outline">
        Qidirish
      </Button>
      {any && (
        <Button
          variant="ghost"
          onClick={() => router.push(sp.get('view') ? `${pathname}?view=${sp.get('view')}` : pathname)}
        >
          Tozalash
        </Button>
      )}
    </form>
  );
}
