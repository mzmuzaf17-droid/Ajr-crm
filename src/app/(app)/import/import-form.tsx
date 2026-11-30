'use client';
import { FileUp } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, Card, Kpi, Notice, Select } from '@/components/ui';

type Result = {
  mode: 'preview' | 'import';
  rows: number;
  created: number;
  new_customers: number;
  returning: number;
  duplicates: number;
  errors: { row: number; reason: string }[];
};

/** Choose a file → "Ko‘rib chiqish" (nothing written) → "Import qilish". */
export function ImportForm({ rooms, needsRoom }: { rooms: { id: string; name: string }[]; needsRoom: boolean }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [room, setRoom] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (mode: 'preview' | 'import') => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const body = new FormData();
    body.set('file', file);
    body.set('mode', mode);
    if (room) body.set('room', room);
    try {
      const res = await fetch('/api/import', { method: 'POST', body });
      const json = (await res.json()) as Result & { error?: string };
      if (!res.ok) {
        setResult(null);
        setError(json.error ?? 'Xatolik yuz berdi');
      } else {
        setResult(json);
        if (mode === 'import') router.refresh();
      }
    } catch {
      setError('Server bilan aloqa yo‘q. Qayta urinib ko‘ring');
    } finally {
      setBusy(false);
    }
  };

  const ready = !!file && (!needsRoom || !!room);
  const writable = result?.mode === 'preview' && result.new_customers + result.returning > 0;
  return (
    <Card className="flex flex-col gap-4 p-5">
      <p className="text-sm text-subtle">
        CSV yoki Excel (.xlsx) fayl, 5 MB va 5000 qatorgacha. Ustunlar: <b>Ism</b>, <b>Telefon</b> (majburiy), Mahsulot, qolganlari (Viloyat, Izoh, forma savollari) lid kartochkasidagi
        “Formadagi javob”ga tushadi. Facebook reklama formasidan yuklab olingan CSV’ni o‘zgartirmasdan yuklang. Avval yuklangan qatorlar qayta yaratilmaydi.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        {needsRoom && (
          <div className="flex min-w-48 flex-col gap-1">
            <label htmlFor="import-room" className="text-xs font-semibold text-subtle">
              Xona
            </label>
            <Select id="import-room" value={room} onChange={(e) => (setRoom(e.target.value), setResult(null))}>
              <option value="">Xonani tanlang</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-subtle">Fayl</span>
          <div className="flex items-center gap-3">
            {/* Native input hidden (its button text is in the browser's language); the label is the button. */}
            <input
              id="import-file"
              type="file"
              aria-label="Fayl"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setResult(null);
                setError(null);
              }}
              className="peer sr-only"
            />
            <label
              htmlFor="import-file"
              className="inline-flex min-h-10 cursor-pointer items-center rounded-[12px] border border-line bg-card px-4 text-sm font-semibold hover:bg-muted peer-focus-visible:ring-2 peer-focus-visible:ring-primary"
            >
              Faylni tanlash
            </label>
            <span className="max-w-64 truncate text-sm text-subtle">{file ? file.name : 'Fayl tanlanmagan'}</span>
          </div>
        </div>
        <Button variant="outline" disabled={!ready || busy} onClick={() => send('preview')}>
          <FileUp size={16} aria-hidden="true" /> Ko‘rib chiqish
        </Button>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
      {result && (
        <div className="flex flex-col gap-3" data-testid="import-result">
          <p className="text-sm font-semibold">
            {result.mode === 'preview' ? `Ko‘rib chiqish: ${result.rows} qator, hali hech narsa yozilmadi.` : `Import tugadi: ${result.created} ta lid yaratildi.`}
          </p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Yangi mijoz" value={result.new_customers} />
            <Kpi label="Eski mijoz" value={result.returning} hint="lid yaratiladi, “Eski mijoz” belgisi bilan" />
            <Kpi label="Avval yuklangan" value={result.duplicates} hint="qayta yaratilmaydi" />
            <Kpi label="Xato qator" value={result.errors.length} tone={result.errors.length ? 'danger' : undefined} />
          </div>
          {result.errors.length > 0 && (
            <details className="rounded-xl border border-line px-4 py-2 text-sm">
              <summary className="cursor-pointer font-semibold">Xato qatorlar ({result.errors.length})</summary>
              <ul className="mt-2 max-h-60 overflow-auto">
                {result.errors.map((e) => (
                  <li key={`${e.row}-${e.reason}`}>
                    {e.row}-qator: {e.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {writable && (
            <div>
              <Button disabled={busy} onClick={() => send('import')}>
                {result.new_customers + result.returning} ta lidni import qilish
              </Button>
            </div>
          )}
          {result.mode === 'import' && (
            <Link href="/xona" className="text-sm font-semibold text-primary-strong hover:underline">
              Rahbar paneliga o‘tib, lidlarni taqsimlash →
            </Link>
          )}
        </div>
      )}
    </Card>
  );
}
