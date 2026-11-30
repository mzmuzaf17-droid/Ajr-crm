'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Button } from '@/components/ui';
import { setWorkStatus } from '@/features/common/actions';

/** AC-133: no arrival today yet → one button records it (first "Ishdaman" of the day). */
export function ArriveBanner({ shiftStart }: { shiftStart: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-card px-5 py-3" data-testid="arrive">
      <p className="flex-1 text-sm">
        <b>Davomat</b> · bugun kelish hali belgilanmagan{shiftStart ? ` · smena ${shiftStart.slice(0, 5)} da boshlanadi` : ''}
      </p>
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            await setWorkStatus('working');
            router.refresh();
          })
        }
      >
        Keldim
      </Button>
    </div>
  );
}
