'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button, Select } from '@/components/ui';
import { sendToRoom } from '@/features/leads/actions';

export function SendToRoom({ leadId, rooms }: { leadId: string; rooms: { id: string; name: string }[] }) {
  const [room, setRoom] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="flex items-center gap-2">
      <Select aria-label="Xona" value={room} onChange={(e) => setRoom(e.target.value)} className="w-auto">
        <option value="">Xonani tanlang</option>
        {rooms.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </Select>
      <Button
        size="sm"
        disabled={!room || pending}
        onClick={() =>
          start(async () => {
            const r = await sendToRoom(leadId, room);
            if (!r.ok) setError(r.error);
            else router.refresh();
          })
        }
      >
        Xonaga yuborish
      </Button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </div>
  );
}
