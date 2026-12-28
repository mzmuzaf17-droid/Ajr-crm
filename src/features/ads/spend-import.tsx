'use client';
import { Download } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { Button, Card, CardTitle } from '@/components/ui';
import { money, number } from '@/lib/format';
import { importAdSpend, type SpendImport } from './actions';

/** B4.6: ad spend from an Excel file. First the check, then the load; one wrong row stops the whole file. */
export function SpendImportForm() {
  const form = useRef<HTMLFormElement>(null);
  const [checked, setChecked] = useState<SpendImport | null>(null);
  const [loaded, setLoaded] = useState<SpendImport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const clear = () => {
    setChecked(null);
    setLoaded(null);
    setError(null);
  };
  const send = (mode: 'check' | 'load') => {
    const data = new FormData(form.current!);
    data.set('mode', mode);
    if (checked?.changed) data.set('replace', '1');
    start(async () => {
      // A file changed on the disk after it was chosen cannot be sent: the browser throws.
      const r = await importAdSpend(data).catch(() => ({
        ok: false as const,
        error: 'Fayl yuborilmadi. Uni qaytadan tanlang',
      }));
      clear();
      if (!r.ok) return setError(r.error);
      if (mode === 'load' && r.data!.errors.length === 0) {
        form.current?.reset();
        return setLoaded(r.data!);
      }
      setChecked(r.data!);
    });
  };
  const fresh = checked ? checked.added + checked.changed : 0;
  return (
    <Card aria-label="Excel’dan yuklash">
      <CardTitle>Excel’dan yuklash</CardTitle>
      <form
        ref={form}
        className="flex flex-col gap-3 px-5 pb-5"
        onSubmit={(e) => {
          e.preventDefault();
          send('check');
        }}
      >
        <p className="text-sm text-subtle">
          Ustunlar: Sana, Manba, Summa (so‘m).{' '}
          <a
            href="/api/shablon/reklama"
            className="font-semibold whitespace-nowrap text-primary-strong hover:underline"
          >
            <Download className="inline size-4 align-text-bottom" aria-hidden /> Shablon
          </a>
        </p>
        <input
          type="file"
          name="file"
          required
          aria-label="Excel fayl"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={clear}
          disabled={pending}
          className="w-full min-w-0 rounded-xl border border-dashed border-line bg-muted p-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:font-semibold file:text-primary-strong"
        />
        {error && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        )}
        {checked && checked.errors.length > 0 && (
          <div role="alert" className="text-sm">
            <p className="font-semibold text-danger">
              {number(checked.errors.length)} ta qatorda xato. Hech narsa yozilmadi, faylni tuzatib qayta tanlang.
            </p>
            <ul className="crm-pane-scroll mt-2 flex max-h-48 flex-col gap-1 overflow-y-auto">
              {checked.errors.slice(0, 200).map((e) => (
                <li key={e.row} className="break-words">
                  <b>{e.row}-qator:</b> {e.error}
                </li>
              ))}
            </ul>
          </div>
        )}
        {checked && checked.errors.length === 0 && (
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm" data-testid="spend-check">
            <Line label="Yangi kun" value={number(checked.added)} />
            {checked.changed > 0 && <Line label="Summasi almashadi" value={number(checked.changed)} warn />}
            {checked.same > 0 && <Line label="O‘zgarmagan" value={number(checked.same)} />}
            <Line label="Fayldagi jami summa" value={money(checked.total)} />
          </dl>
        )}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {loaded && (
            <span role="status" className="text-sm font-semibold text-success">
              {number(loaded.added + loaded.changed)} kun yozildi
            </span>
          )}
          {checked && checked.errors.length === 0 && fresh > 0 ? (
            <Button variant={checked.changed ? 'danger' : undefined} disabled={pending} onClick={() => send('load')}>
              {checked.changed ? 'Almashtirib yuklash' : 'Yuklash'}
            </Button>
          ) : (
            <Button type="submit" variant="outline" disabled={pending}>
              {pending ? 'Tekshirilmoqda…' : 'Tekshirish'}
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

function Line({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <>
      <dt className={warn ? 'font-semibold text-warning-strong' : 'text-subtle'}>{label}</dt>
      <dd className="text-right font-semibold tabular-nums">{value}</dd>
    </>
  );
}
