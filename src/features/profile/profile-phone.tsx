'use client';
import { Pencil } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button, cx, Input } from '@/components/ui';
import { formatPhone } from '@/lib/phone';
import { savePhone } from './actions';

/** My own number: read as a line, changed in place. */
export function ProfilePhone({ phone }: { phone: string | null }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!editing)
    return (
      <span className="flex flex-wrap items-center gap-x-2">
        {phone ? <span className="whitespace-nowrap tabular-nums">{formatPhone(phone)}</span> : null}
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={phone ? 'Telefonni o‘zgartirish' : 'Telefon qo‘shish'}
          className={cx(
            !phone && '-ml-1.5',
            '-my-1 inline-flex min-h-8 items-center gap-1.5 rounded-lg px-1.5 text-primary hover:bg-muted touch:min-h-11',
          )}
        >
          {phone ? <Pencil className="size-3.5" aria-hidden /> : 'Raqam qo‘shish'}
        </button>
      </span>
    );
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        const v = String(new FormData(e.currentTarget).get('phone') ?? '');
        setError(null);
        start(async () => {
          const r = await savePhone(v).catch(() => ({ ok: false as const, error: 'Internet bilan aloqa yo‘q' }));
          if (!r.ok) return setError(r.error);
          setEditing(false);
        });
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setEditing(false);
      }}
    >
      <Input
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        autoFocus
        defaultValue={phone ? formatPhone(phone) : ''}
        placeholder="90 123 45 67"
        aria-label="Telefon"
        aria-invalid={!!error}
      />
      {error && (
        <span role="alert" className="text-xs font-semibold text-danger">
          {error}
        </span>
      )}
      <span className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          Saqlash
        </Button>
        <Button size="sm" variant="outline" onClick={() => setEditing(false)}>
          Bekor qilish
        </Button>
      </span>
    </form>
  );
}
