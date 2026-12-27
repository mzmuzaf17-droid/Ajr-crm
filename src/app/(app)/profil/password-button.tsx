'use client';
import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { PasswordDialog } from '@/components/operator-menu';
import { Button } from '@/components/ui';

export function PasswordButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <KeyRound className="size-4" aria-hidden /> Parolni almashtirish
      </Button>
      {open && <PasswordDialog onClose={() => setOpen(false)} />}
    </>
  );
}
