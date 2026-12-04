'use client';

import { Camera, Trash2 } from 'lucide-react';
import Image from 'next/image';
import { useRef, useState, useTransition } from 'react';
import { Avatar, Button } from '@/components/ui';
import { removeProfileAvatar, saveProfileAvatar } from './avatar-actions';

export function AvatarEditor({ name, initial }: { name: string; initial: string | null }) {
  const [photo, setPhoto] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="flex flex-wrap items-center gap-3">
      {photo ? (
        <Image
          width={64}
          height={64}
          src={`data:image/webp;base64,${photo}`}
          alt="Profil rasmi"
          unoptimized
          className="size-16 rounded-full border border-line object-cover"
        />
      ) : (
        <Avatar name={name} size={64} />
      )}
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap gap-1.5">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              setMessage('');
              setError(null);
              if (file.size > 3 * 1024 * 1024) {
                setError('Rasm hajmi 3 MB dan oshmasin.');
                return;
              }
              const form = new FormData();
              form.set('photo', file);
              start(async () => {
                try {
                  const result = await saveProfileAvatar(form);
                  if (!result.ok) return setError(result.error);
                  setPhoto(result.data ?? null);
                  setMessage('Profil rasmi saqlandi.');
                } catch {
                  setError('Rasm saqlanmadi. Yana urinib ko‘ring.');
                }
              });
            }}
          />
          <Button size="sm" variant="outline" disabled={pending} onClick={() => input.current?.click()}>
            <Camera className="size-4" aria-hidden /> {photo ? 'Rasmni almashtirish' : 'Rasm qo‘yish'}
          </Button>
          {photo && (
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setMessage('');
                setError(null);
                start(async () => {
                  try {
                    const result = await removeProfileAvatar();
                    if (!result.ok) return setError(result.error);
                    setPhoto(null);
                    setMessage('Profil rasmi olib tashlandi.');
                  } catch {
                    setError('Rasm olib tashlanmadi. Yana urinib ko‘ring.');
                  }
                });
              }}
            >
              <Trash2 className="size-4" aria-hidden /> Olib tashlash
            </Button>
          )}
        </div>
        {error ? (
          <p role="alert" className="text-xs font-semibold text-danger">
            {error}
          </p>
        ) : (
          <p role="status" className="text-xs text-subtle">
            {pending ? 'Saqlanmoqda…' : message || 'JPG, PNG yoki WebP · 3 MB gacha'}
          </p>
        )}
      </div>
    </div>
  );
}
