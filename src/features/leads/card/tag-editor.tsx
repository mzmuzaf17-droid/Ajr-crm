'use client';
import { Check, Tag } from 'lucide-react';
import { useState } from 'react';
import { Button, cx } from '@/components/ui';
import { setLeadTags } from '../actions';
import { TagChips } from '../tag-chips';
import { useCard } from './lead-card';

/** Lead tags in the customer card (S18, AC-105): pick from the admin's list; every change is logged. */
export function TagEditor() {
  const { data, readonly, act, pending } = useCard();
  const l = data.lead;
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>(l.tags.map((t) => t.id));

  if (readonly || data.allTags.length === 0) return <TagChips tags={l.tags} max={6} tone="dark" />;

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className="relative flex flex-wrap items-center gap-1.5">
      <TagChips tags={l.tags} max={6} tone="dark" />
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setPicked(l.tags.map((t) => t.id));
          setOpen((v) => !v);
        }}
        className="inline-flex items-center gap-1 rounded-full border border-white/25 px-2 py-0.5 text-[11.5px] font-semibold text-white hover:bg-white/10"
      >
        <Tag size={12} aria-hidden="true" /> {l.tags.length ? 'Teglar' : '+ Teg'}
      </button>
      {open && (
        <div className="absolute top-full left-0 z-40 mt-2 flex w-64 flex-col gap-2 rounded-2xl border border-line bg-card p-3 text-fg shadow-xl">
          <p className="text-xs font-semibold text-subtle">Teglarni tanlang</p>
          <ul className="flex flex-col gap-0.5">
            {data.allTags.map((t) => {
              const on = picked.includes(t.id);
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggle(t.id)}
                    className={cx(
                      'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted',
                      on && 'font-semibold',
                    )}
                  >
                    <span className="size-2.5 rounded-full" style={{ background: t.color }} aria-hidden="true" />
                    <span className="flex-1">{t.name}</span>
                    {on && <Check size={16} className="text-primary-strong" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex justify-end gap-2 border-t border-line pt-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Bekor qilish
            </Button>
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                act(
                  () => setLeadTags(l.id, picked),
                  () => setOpen(false),
                )
              }
            >
              Teglarni saqlash
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
