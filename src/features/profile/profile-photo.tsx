'use client';
import { Camera, Trash2 } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { Avatar } from '@/components/ui';
import { savePhoto } from './actions';

const SIDE = 320;

/** The middle square of the picture as a small JPEG. Drawing it anew also drops the place and the phone it was taken with. */
async function smallJpeg(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const c = canvas.getContext('2d')!;
  // A see-through PNG would turn black.
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, SIDE, SIDE);
  const cut = Math.min(img.width, img.height);
  c.drawImage(img, (img.width - cut) / 2, (img.height - cut) / 2, cut, cut, 0, 0, SIDE, SIDE);
  return canvas.toDataURL('image/jpeg', 0.86).split(',')[1]!;
}

/** My photo and the buttons to change it or take it away. */
export function ProfilePhoto({ name, src }: { name: string; src: string | null }) {
  const file = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const save = (jpeg: () => Promise<string | null>) => {
    setError(null);
    start(async () => {
      let body: string | null;
      try {
        body = await jpeg();
      } catch {
        return setError('Bu faylni ochib bo‘lmadi. JPG yoki PNG rasm tanlang');
      }
      const r = await savePhoto(body).catch(() => ({ ok: false as const, error: 'Internet bilan aloqa yo‘q' }));
      if (!r.ok) setError(r.error);
    });
  };

  const button =
    'flex size-9 items-center justify-center rounded-full border border-line bg-card text-fg hover:bg-primary-soft hover:text-primary-strong disabled:opacity-50 touch:size-11';
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="relative" aria-busy={pending}>
        <span className={pending ? 'opacity-50' : undefined}>
          <Avatar name={name} src={src} size={104} />
        </span>
        <span className="absolute -right-2 -bottom-1 flex gap-1">
          {src && (
            <button
              type="button"
              className={button}
              disabled={pending}
              aria-label="Rasmni o‘chirish"
              title="Rasmni o‘chirish"
              onClick={() => save(async () => null)}
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          )}
          <button
            type="button"
            className={button}
            disabled={pending}
            aria-label={src ? 'Rasmni almashtirish' : 'Rasm qo‘yish'}
            title={src ? 'Rasmni almashtirish' : 'Rasm qo‘yish'}
            onClick={() => file.current?.click()}
          >
            <Camera className="size-4" aria-hidden />
          </button>
        </span>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          aria-label="Rasm fayli"
          onChange={(e) => {
            const f = e.target.files?.[0];
            // The same file can be picked again.
            e.target.value = '';
            if (f) save(() => smallJpeg(f));
          }}
        />
      </div>
      {error && (
        <p role="alert" className="max-w-56 text-xs font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
