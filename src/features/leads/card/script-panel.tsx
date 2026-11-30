'use client';
import { ScrollText } from 'lucide-react';
import { useState } from 'react';
import { Card } from '@/components/ui';
import { useCard } from './lead-card';

/** Call script from Settings (S22, AC-140): read before and during the call. */
export function ScriptPanel() {
  const { data } = useCard();
  const [open, setOpen] = useState(false);
  if (data.script.length === 0) return null;
  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-5 py-3 text-left text-sm font-bold hover:bg-muted"
      >
        <ScrollText size={16} aria-hidden="true" /> Qo‘ng‘iroq skripti · {data.script.length} bosqich
        <span className="ml-auto text-xs font-semibold text-primary-strong">{open ? 'Yopish' : 'Ochish'}</span>
      </button>
      {open && (
        <ol className="flex flex-col gap-3 border-t border-line px-5 py-4" data-testid="script">
          {data.script.map((s, i) => (
            <li key={s.id} className="flex gap-3 text-sm">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary-strong">{i + 1}</span>
              <span>
                <b className="block">{s.title}</b>
                {s.body && <span className="whitespace-pre-wrap text-subtle">{s.body}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
