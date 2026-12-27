'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Overlay } from '@/components/overlay';
import { Button } from '@/components/ui';
import { DuePicker, quickDue } from '@/features/leads/due-picker';
import { rescheduleTask } from './actions';

/** "Vazifa vaqti": a new due time for one open task. */
export function RescheduleDialog({
  id,
  label,
  onSaved,
  onClose,
}: {
  id: string;
  label: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [due, setDue] = useState(() => quickDue('1h'));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Overlay title="Vazifa vaqti" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!due) return setError('Sana va vaqtni tanlang');
          start(async () => {
            const r = await rescheduleTask(id, due).catch(() => ({
              ok: false as const,
              error: 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.',
            }));
            if (!r.ok) return setError(r.error);
            onSaved();
            router.refresh();
          });
        }}
      >
        <p className="text-sm font-semibold">{label}</p>
        <DuePicker value={due} onChange={setDue} label="Qachon?" />
        {error && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" disabled={pending}>
            Saqlash
          </Button>
        </div>
      </form>
    </Overlay>
  );
}
