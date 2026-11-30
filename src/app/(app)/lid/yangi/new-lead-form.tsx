'use client';
import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import { Button, Field, Input, Notice, Select, Textarea } from '@/components/ui';
import { checkDuplicate, createManualLead } from '@/features/leads/actions';
import { when } from '@/lib/format';
import { normalizePhone } from '@/lib/phone';

type Dup = { exists: boolean; valid: boolean; owner_name?: string; created_at?: string; total?: number; lead_id?: string };

export function NewLeadForm({ products, rooms, isAdmin }: { products: string[]; rooms: { id: string; name: string }[]; isAdmin: boolean }) {
  const [state, action, pending] = useActionState(createManualLead, undefined);
  const [phone, setPhone] = useState('');
  const [dup, setDup] = useState<Dup | null>(null);
  const normalized = normalizePhone(phone);

  useEffect(() => {
    if (!normalized) return;
    let alive = true;
    const t = setTimeout(async () => {
      const r = await checkDuplicate(normalized);
      if (alive && r.ok) setDup(r.data ?? null);
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [normalized]);

  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Telefon" htmlFor="phone" error={phone.length >= 9 && !normalized ? 'Raqam noto‘g‘ri: +998 va 9 ta raqam' : null}>
        <Input id="phone" name="phone" type="tel" inputMode="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+998 90 123 45 67" autoFocus />
      </Field>
      {normalized && dup?.exists && (
        <Notice tone="warn">
          Bu mijoz {dup.owner_name ? <b>{dup.owner_name}da</b> : <b>taqsimlanmagan</b>}, {dup.created_at ? when(dup.created_at) : ''}
          {dup.total && dup.total > 1 ? ` (jami ${dup.total} ta murojaat)` : ''}.{' '}
          {dup.lead_id ? (
            <Link href={`/lid/${dup.lead_id}`} className="font-semibold underline">
              O‘sha lidni ochish
            </Link>
          ) : (
            'Kerak bo‘lsa, ish boshqaruvchiga ayting.'
          )}{' '}
          Baribir yangi lid ochish mumkin.
        </Notice>
      )}
      <Field label="Ism" htmlFor="full_name">
        <Input id="full_name" name="full_name" maxLength={120} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Qayerdan" htmlFor="kind">
          <Select id="kind" name="kind" defaultValue="incoming_call">
            <option value="incoming_call">Kiruvchi qo‘ng‘iroq</option>
            <option value="manual">Qo‘lda kiritish</option>
          </Select>
        </Field>
        <Field label="Qiziqqan mahsulot" htmlFor="product_interest">
          <Select id="product_interest" name="product_interest" defaultValue="">
            <option value="">—</option>
            {products.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </Field>
      </div>
      {isAdmin && (
        <Field label="Xona" htmlFor="room_id">
          <Select id="room_id" name="room_id" required defaultValue="">
            <option value="" disabled>
              Xonani tanlang
            </option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Izoh (chatga yoziladi)" htmlFor="note">
        <Textarea id="note" name="note" maxLength={2000} />
      </Field>
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={pending || !normalized}>
          Lidni yaratish
        </Button>
      </div>
    </form>
  );
}
