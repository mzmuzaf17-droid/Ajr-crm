'use client';
import { useState, useTransition } from 'react';
import { Button, Card, CardTitle } from '@/components/ui';
import { dayLabelLong } from '@/lib/calendar';
import { money } from '@/lib/format';
import { deleteAdSpend } from './actions';

export interface SpendRow {
  source_id: string;
  source_name: string;
  day: string;
  amount: number;
  author: string | null;
}

/** Every written day of the period, newest first. */
export function SpendList({ rows, canWrite }: { rows: SpendRow[]; canWrite: boolean }) {
  const [sure, setSure] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card aria-label="Yozilgan xarajatlar">
      <CardTitle>Yozilgan xarajatlar</CardTitle>
      {error && (
        <p role="alert" className="px-5 pb-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-subtle">Shu davrda xarajat yozilmagan.</p>
      ) : (
        <ul className="crm-pane-scroll flex max-h-96 flex-col overflow-y-auto px-3 pb-3 lg:max-h-[36rem]">
          {rows.map((r) => {
            const key = `${r.source_id} ${r.day}`;
            return (
              <li key={key} className="flex items-center gap-3 rounded-xl px-2 py-1 text-sm hover:bg-muted">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{r.source_name}</span>
                  <span className="block text-xs text-subtle">
                    {dayLabelLong(r.day)}
                    {r.author && ` · ${r.author}`}
                  </span>
                </span>
                <span className="font-semibold whitespace-nowrap tabular-nums">{money(r.amount)}</span>
                {canWrite && (
                  <Button
                    size="sm"
                    variant={sure === key ? 'danger' : 'ghost'}
                    disabled={pending}
                    aria-label={`${r.source_name}, ${dayLabelLong(r.day)}: ${sure === key ? 'rostdan o‘chirilsinmi?' : 'o‘chirish'}`}
                    onBlur={() => setSure(null)}
                    onClick={() => {
                      if (sure !== key) return setSure(key);
                      start(async () => {
                        const x = await deleteAdSpend(r.source_id, r.day);
                        setError(x.ok ? null : x.error);
                        setSure(null);
                      });
                    }}
                  >
                    {sure === key ? 'Rostdanmi?' : 'O‘chirish'}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
