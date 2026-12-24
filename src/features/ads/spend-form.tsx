'use client';
import { useState, useTransition } from 'react';
import { DateField } from '@/components/date-time-fields';
import { Button, Card, CardTitle, Field, Input, Select } from '@/components/ui';
import { groupDigits } from '@/lib/format';
import { saveAdSpend } from './actions';

/** Writes the ad spend of one day, or of a period that is split evenly over its days. */
export function SpendForm({ sources, today }: { sources: { id: string; name: string }[]; today: string }) {
  const [source, setSource] = useState('');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [total, setTotal] = useState('');
  const [error, setError] = useState<{ text: string; replace: boolean } | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  /** Any change of the answers takes back "Almashtirish": it was offered for the old ones. */
  const change = (fn: () => void) => {
    fn();
    setError(null);
    setSaved(false);
  };
  const send = (replace: boolean) =>
    start(async () => {
      const r = await saveAdSpend({ source, from, to, total: Number(total.replace(/\D/g, '')), replace });
      if (!r.ok) {
        setSaved(false);
        return setError({ text: r.error, replace: r.code === 'SPEND_EXISTS' });
      }
      setError(null);
      setTotal('');
      setSaved(true);
    });
  return (
    <Card aria-label="Xarajat yozish" className="self-start">
      <CardTitle>Xarajat yozish</CardTitle>
      <form
        className="flex flex-col gap-3 px-5 pb-5"
        onSubmit={(e) => {
          e.preventDefault();
          send(false);
        }}
      >
        <Field label="Manba" htmlFor="ad-source">
          <Select id="ad-source" value={source} onChange={(e) => change(() => setSource(e.target.value))} required>
            <option value="">Tanlang</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Sanadan" htmlFor="ad-from">
            <DateField
              id="ad-from"
              value={from}
              max={today}
              onChange={(v) =>
                change(() => {
                  // One day is the usual case: the last day follows the first one.
                  if (to === from || to < v) setTo(v);
                  setFrom(v);
                })
              }
            />
          </Field>
          <Field label="Sanagacha" htmlFor="ad-to">
            <DateField id="ad-to" value={to} min={from} max={today} onChange={(v) => change(() => setTo(v))} />
          </Field>
        </div>
        <Field
          label="Jami summa, so‘m"
          htmlFor="ad-total"
          hint={from === to ? 'Reklama bo‘lmagan kunga 0 yozing' : 'Summa shu kunlarga teng bo‘linadi'}
        >
          <Input
            id="ad-total"
            inputMode="numeric"
            autoComplete="off"
            maxLength={14}
            value={total}
            onChange={(e) => change(() => setTotal(groupDigits(e.target.value)))}
            required
          />
        </Field>
        {error && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error.text}
          </p>
        )}
        <div className="flex items-center justify-end gap-3">
          {saved && (
            <span role="status" className="text-sm font-semibold text-success">
              Saqlandi
            </span>
          )}
          {error?.replace && (
            <Button variant="danger" disabled={pending} onClick={() => send(true)}>
              Almashtirish
            </Button>
          )}
          <Button type="submit" disabled={pending}>
            Saqlash
          </Button>
        </div>
      </form>
    </Card>
  );
}
