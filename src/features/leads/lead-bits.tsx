'use client';
import { Pencil, Phone } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useState, useTransition } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Overlay } from '@/components/overlay';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import { formatPhone } from '@/lib/phone';
import { addNote, revealPhone, updateLead } from './actions';

/** Right-side lead panel opened with ?lid=… on Lidlar / Vazifalar / Dashboard. */
export function LeadDrawer({ title, children }: { title: string; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const close = useCallback(() => {
    const p = new URLSearchParams(sp.toString());
    p.delete('lid');
    p.delete('do');
    p.delete('dubl');
    router.replace(p.size ? `${pathname}?${p}` : pathname, { scroll: false });
  }, [router, pathname, sp]);
  return (
    <Overlay title={title} onClose={close} side>
      {children}
    </Overlay>
  );
}

export function PhoneReveal({ lead, masked }: { lead: string; masked: string }) {
  const [phone, setPhone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (phone) {
    return (
      <a
        href={`tel:${phone}`}
        className="inline-flex items-center gap-2 font-mono text-[15px] font-semibold text-primary-strong underline-offset-2 hover:underline"
      >
        <Phone className="size-4" aria-hidden />
        {formatPhone(phone)}
      </a>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-mono text-[15px]">{masked}</span>
      <Button
        size="sm"
        variant="soft"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await revealPhone(lead);
            if (r.ok) setPhone(r.data ?? null);
            else setError(r.error);
          })
        }
      >
        <Phone className="size-4" aria-hidden /> Raqamni ko‘rsatish
      </Button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}

export function NoteForm({ lead }: { lead: string }) {
  const router = useRouter();
  const [note, setNote] = useState('');
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!note.trim()) return setError('Izoh bo‘sh');
        start(async () => {
          const r = await addNote(lead, note);
          if (!r.ok) return setError(r.error);
          setNote('');
          router.refresh();
        });
      }}
    >
      <Field label="Izoh qo‘shish" htmlFor="lead-note" error={error}>
        <Textarea
          id="lead-note"
          rows={2}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setError(null);
          }}
        />
      </Field>
      <Button type="submit" size="sm" variant="outline" disabled={pending} className="self-start">
        Izohni saqlash
      </Button>
    </form>
  );
}

export function EditLead({
  lead,
  products,
  initial,
}: {
  lead: string;
  products: ProductOption[];
  initial: { full_name: string; region: string | null; address: string | null; product_id: string | null };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)} aria-label="Mijoz ma’lumotini tahrirlash">
        <Pencil className="size-4" aria-hidden /> Tahrirlash
      </Button>
      {open && (
        <Overlay title="Mijoz ma’lumoti" onClose={() => setOpen(false)}>
          <form
            className="flex flex-col gap-4"
            action={(f) => {
              const v = Object.fromEntries(f) as Record<string, string>;
              start(async () => {
                const r = await updateLead(lead, {
                  full_name: v.full_name ?? '',
                  region: v.region ?? '',
                  address: v.address ?? '',
                  product_id: v.product_id ?? '',
                });
                if (!r.ok) return setError(r.error);
                setOpen(false);
                router.refresh();
              });
            }}
          >
            <Field label="Ism" htmlFor="ed-name">
              <Input id="ed-name" name="full_name" defaultValue={initial.full_name} required />
            </Field>
            <Field label="Mahsulot" htmlFor="ed-product">
              <Select id="ed-product" name="product_id" defaultValue={initial.product_id ?? ''}>
                <option value="">Hali tanlanmagan</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Viloyat" htmlFor="ed-region">
              <Input id="ed-region" name="region" defaultValue={initial.region ?? ''} />
            </Field>
            <Field label="Manzil" htmlFor="ed-address">
              <Input id="ed-address" name="address" defaultValue={initial.address ?? ''} />
            </Field>
            {error && (
              <p role="alert" className="text-sm font-semibold text-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>
                Bekor qilish
              </Button>
              <Button type="submit" disabled={pending}>
                Saqlash
              </Button>
            </div>
          </form>
        </Overlay>
      )}
    </>
  );
}
