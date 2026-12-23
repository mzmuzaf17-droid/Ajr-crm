'use client';
import { useState } from 'react';
import { Button } from '@/components/ui';

/** Two presses, so nothing disappears by accident. */
export function ConfirmDelete({ pending, onDelete }: { pending: boolean; onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <Button
      variant="ghost"
      disabled={pending}
      className="mr-auto text-danger"
      onClick={() => (sure ? onDelete() : setSure(true))}
      onBlur={() => setSure(false)}
    >
      {sure ? 'Rostdan o‘chirilsinmi?' : 'O‘chirish'}
    </Button>
  );
}
