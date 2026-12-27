'use client';
import { useState } from 'react';
import { Overlay } from '@/components/overlay';
import { Button } from '@/components/ui';
import { NOTE_MAX, RESULT_LABEL, type CourseResult } from './course';

/** B2.4: a few words of the customer; a complaint cannot be saved without them. */
export function CourseDialog({
  name,
  answer,
  pending,
  error,
  onSave,
  onClose,
}: {
  name: string;
  answer: CourseResult;
  pending: boolean;
  error: string | null;
  onSave: (note: string) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const complaint = answer === 'complaint';
  return (
    <Overlay title={`${name} → ${RESULT_LABEL[answer]}`} onClose={() => !pending && onClose()}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(note.trim());
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          {complaint ? 'Nimadan shikoyat qildi?' : 'Mijoz so‘zi (shart emas)'}
          <textarea
            autoFocus
            rows={3}
            maxLength={NOTE_MAX}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="rounded-xl border border-line bg-card px-3 py-2 text-base font-normal"
          />
        </label>
        <p className="text-xs text-subtle">
          {complaint ? 'ROPga vazifa tushadi. ' : ''}Bu so‘z faqat kartadagi zakazda ko‘rinadi, tarixga yozilmaydi.
        </p>
        {error && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" disabled={pending || (complaint && !note.trim())}>
            Saqlash
          </Button>
        </div>
      </form>
    </Overlay>
  );
}
