'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Overlay } from '@/components/overlay';
import { Button, Field, Input } from '@/components/ui';
import { DuePicker, quickDue } from '@/features/leads/due-picker';
import { createTask } from './actions';

/** "Vazifa qo‘shish": a personal task. */
export function NewTask({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(() => quickDue('1h'));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Overlay title="Yangi vazifa" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return setError('Vazifa nomini yozing');
          if (!due) return setError('Sana va vaqtni tanlang');
          start(async () => {
            const r = await createTask({ title, due_at: due });
            if (!r.ok) return setError(r.error);
            onClose();
            router.refresh();
          });
        }}
      >
        <Field label="Nima qilish kerak?" htmlFor="task-title" error={error}>
          <Input
            id="task-title"
            value={title}
            autoFocus
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
          />
        </Field>
        <DuePicker value={due} onChange={setDue} label="Qachon?" />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" disabled={pending}>
            Qo‘shish
          </Button>
        </div>
      </form>
    </Overlay>
  );
}
