'use client';
import { Pin } from 'lucide-react';
import { useState } from 'react';
import { Button, Textarea } from '@/components/ui';
import { setPinnedNote } from '../actions';
import { useCard } from './lead-card';

/** One pinned note above the history (S19, AC-115): what everyone must know before calling. */
export function PinnedNote() {
  const { data, readonly, act, pending } = useCard();
  const note = data.lead.pinned_note;
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(note ?? '');

  if (!note && (readonly || !edit)) {
    return readonly ? null : (
      <button
        type="button"
        onClick={() => {
          setText('');
          setEdit(true);
        }}
        className="flex items-center gap-2 self-start rounded-xl px-2 py-1 text-sm font-semibold text-primary-strong hover:bg-muted"
      >
        <Pin size={15} aria-hidden="true" /> Doimiy izoh qo‘shish
      </button>
    );
  }
  if (edit) {
    return (
      <form
        className="flex flex-col gap-2 rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-3 dark:border-[#78350f] dark:bg-[#2a1f06]"
        onSubmit={(e) => {
          e.preventDefault();
          act(() => setPinnedNote(data.lead.id, text), () => setEdit(false));
        }}
      >
        <label htmlFor="pinned-note" className="text-xs font-semibold text-subtle">
          Doimiy izoh (hamma xodim kartochka tepasida ko‘radi)
        </label>
        <Textarea id="pinned-note" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} autoFocus />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setEdit(false)}>
            Bekor qilish
          </Button>
          <Button type="submit" size="sm" disabled={pending}>
            Izohni saqlash
          </Button>
        </div>
      </form>
    );
  }
  return (
    <div
      className="flex items-start gap-2 rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm dark:border-[#78350f] dark:bg-[#2a1f06]"
      data-testid="pinned-note"
    >
      <Pin size={16} className="mt-0.5 shrink-0 text-[#B45309]" aria-label="Doimiy izoh" />
      <p className="flex-1 whitespace-pre-wrap">{note}</p>
      {!readonly && (
        <button
          type="button"
          className="text-xs font-semibold text-primary-strong hover:underline"
          onClick={() => {
            setText(note ?? '');
            setEdit(true);
          }}
        >
          O‘zgartirish
        </button>
      )}
    </div>
  );
}
