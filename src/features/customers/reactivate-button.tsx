'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui';
import { startReactivation } from '@/features/leads/actions';

export function ReactivateButton({ leadId }: { leadId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <Button disabled={pending} onClick={() => {
        setError(null);
        start(async () => {
          const result = await startReactivation(leadId);
          if (!result.ok) return setError(result.error);
          router.push(`/lid/${result.data!.id}`);
        });
      }}>
        {pending ? 'Ochilmoqda…' : 'Qayta sotuvni boshlash'}
      </Button>
      {error && <p role="alert" className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  );
}
