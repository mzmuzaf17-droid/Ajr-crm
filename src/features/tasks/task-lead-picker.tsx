'use client';

import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Button, Field, Input } from '@/components/ui';
import { searchTaskLeads } from './actions';
import type { TaskLead } from './lead-options';

const group = (pipeline: TaskLead['pipeline']) => (pipeline === 'baza' ? 'Baza' : 'Lidlar');

export function TaskLeadPicker({
  selected,
  onChange,
  disabled,
}: {
  selected: TaskLead | null;
  onChange: (lead: TaskLead | null) => void;
  disabled: boolean;
}) {
  const [value, setValue] = useState('');
  const [result, setResult] = useState<{ term: string; leads: TaskLead[] } | null>(null);
  const [failed, setFailed] = useState('');
  const term = value.trim();
  useEffect(() => {
    if (selected || term.length < 2) return;
    let current = true;
    const timeout = window.setTimeout(async () => {
      try {
        const leads = await searchTaskLeads(term);
        if (current) setResult({ term, leads });
      } catch {
        if (current) setFailed(term);
      }
    }, 180);
    return () => {
      current = false;
      window.clearTimeout(timeout);
    };
  }, [selected, term]);

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-muted px-3 py-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-subtle">Tanlangan karta</p>
          <p className="truncate text-sm font-semibold">
            {selected.full_name} <Badge className="bg-card text-subtle">{group(selected.pipeline)}</Badge>
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          disabled={disabled}
          onClick={() => {
            setValue('');
            setResult(null);
            setFailed('');
            onChange(null);
          }}
        >
          Almashtirish
        </Button>
      </div>
    );
  }

  const hits = result?.term === term ? result.leads : null;
  return (
    <div className="flex flex-col gap-1.5">
      <Field label="Lid yoki Baza kartasi" htmlFor="task-lead-search">
        <Input
          id="task-lead-search"
          value={value}
          disabled={disabled}
          maxLength={60}
          placeholder="Mijoz ismini yozing"
          onChange={(event) => {
            const next = event.target.value;
            setValue(next);
            if (next.trim() !== term) {
              setFailed('');
              setResult(null);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
        />
      </Field>
      <div aria-live="polite" className="text-xs text-subtle">
        {term.length < 2
          ? 'Qidirish uchun kamida 2 ta harf yozing'
          : failed === term
            ? 'Qidiruv ishlamadi. Ismni qayta kiriting.'
            : hits
              ? hits.length
                ? 'Quyidagi ro‘yxatdan kerakli kartani tanlang'
                : 'Mos karta topilmadi'
              : 'Qidirilmoqda…'}
      </div>
      {!!hits?.length && (
        <ul className="max-h-44 overflow-y-auto rounded-xl border border-line divide-y divide-line">
          {hits.map((lead) => (
            <li key={lead.id}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted"
                onClick={() => onChange(lead)}
                disabled={disabled}
              >
                <Search className="size-4 shrink-0 text-subtle" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{lead.full_name}</span>
                  {lead.product_name && <span className="block truncate text-xs text-subtle">{lead.product_name}</span>}
                </span>
                <Badge className="bg-muted text-subtle">{group(lead.pipeline)}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
