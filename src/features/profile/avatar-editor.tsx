'use client';

import { Camera, Trash2 } from 'lucide-react';
import Image from 'next/image';
import { useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { Avatar, Button } from '@/components/ui';
import { removeProfileAvatar, saveProfileAvatar } from './avatar-actions';

const AVATAR_EVENT = 'ajr-demo-avatar';
const listenDemoAvatar = (listener: () => void) => {
  window.addEventListener(AVATAR_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(AVATAR_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
};
const emptyAvatar = () => null;

export function AvatarEditor({ name, initial, demoKey }: { name: string; initial: string | null; demoKey?: string }) {
  const [savedPhoto, setSavedPhoto] = useState(initial);
  const key = demoKey ? `ajr-demo-avatar:${demoKey}` : null;
  // Demo server instances do not share a database. Its fake-login photo stays in this browser.
  const demoPhoto = useSyncExternalStore(
    listenDemoAvatar,
    () => {
      if (!key) return null;
      try {
        return window.localStorage.getItem(key);
      } catch {
        return undefined;
      }
    },
    emptyAvatar,
  );
  const photo = key && demoPhoto !== undefined ? demoPhoto : savedPhoto;
  function setPhoto(value: string | null) {
    setSavedPhoto(value);
    if (!key) return;
    try {
      if (value) window.localStorage.setItem(key, value);
      else window.localStorage.removeItem(key);
      window.dispatchEvent(new Event(AVATAR_EVENT));
    } catch {
      /* When browser storage is disabled the current screen still updates. */
    }
  }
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
            {pending
              ? 'Saqlanmoqda…'
              : message || (key ? 'Demo: rasm shu brauzerda saqlanadi.' : 'JPG, PNG yoki WebP · 3 MB gacha')}
          </p>
        )}
      </div>
    </div>
  );
}
