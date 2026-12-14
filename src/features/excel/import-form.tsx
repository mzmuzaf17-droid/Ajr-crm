'use client';
import { Download, FileSpreadsheet } from 'lucide-react';
import Link from 'next/link';
import { startTransition, useActionState } from 'react';
import { Button, Card, cx } from '@/components/ui';
import { importExcel, type ImportReport } from './actions';

export function ImportForm() {
  const [r, action, pending] = useActionState<ImportReport | null, FormData>(importExcel, null);
  return (
    <div className="grid gap-4 lg:grid-cols-[420px_minmax(0,1fr)] [&>*]:min-w-0">
      <Card className="flex flex-col gap-4 p-5">
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm">
          <li>
            Shablonni yuklab oling va to‘ldiring: <b>Ism, Telefon</b> (majburiy), Mahsulot, Viloyat, Manzil, Sana, Etap.
          </li>
          <li>Faylni tanlang va avval “Tekshirish”ni bosing — hech narsa saqlanmaydi.</li>
          <li>
            Hammasi to‘g‘ri bo‘lsa — “Import qilish”. Lidlar xonangizga tushadi, keyin “Tanlash” bilan operatorlarga
            bering.
          </li>
        </ol>
        <a
          href="/api/shablon"
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold hover:bg-muted"
        >
          <Download className="size-4" aria-hidden /> Shablonni yuklab olish
        </a>
        {/* onSubmit (not action=) keeps the chosen file after "Tekshirish" */}
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
            startTransition(() => action(fd));
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Excel yoki CSV fayl (.xlsx, .csv, 5 MB gacha)
            <input
              type="file"
              name="file"
              required
              accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="rounded-[10px] border border-dashed border-line bg-muted p-3 text-sm font-normal file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:font-semibold file:text-primary-strong"
            />
          </label>
          <div className="flex gap-2">
            <Button type="submit" name="mode" value="check" variant="outline" disabled={pending} className="flex-1">
              Tekshirish
            </Button>
            <Button type="submit" name="mode" value="import" disabled={pending} className="flex-1">
              Import qilish
            </Button>
          </div>
        </form>
      </Card>

      <Card className="flex min-h-48 flex-col gap-3 p-5" aria-live="polite">
        {pending && <p className="text-sm text-subtle">Fayl o‘qilmoqda…</p>}
        {!pending && !r && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-sm text-subtle">
            <FileSpreadsheet className="size-8" aria-hidden />
            Natija shu yerda ko‘rinadi
          </div>
        )}
        {!pending && r && !r.ok && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {r.error}
          </p>
        )}
        {!pending && r?.ok && (
          <>
            <h2 className="text-[15px] font-bold">{r.dry ? 'Tekshiruv natijasi (saqlanmadi)' : 'Import tugadi'}</h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <Stat label="Qatorlar" value={r.total ?? 0} />
              <Stat label={r.dry ? 'Qo‘shiladi' : 'Qo‘shildi'} value={r.created ?? 0} tone="success" />
              <Stat label="Dubl (o‘tkazildi)" value={r.duplicates ?? 0} />
              <Stat label="Xato" value={r.errors?.length ?? 0} tone={r.errors?.length ? 'danger' : undefined} />
            </div>
            {!r.dry && (r.created ?? 0) > 0 && (
              <p role="status" className="text-sm font-semibold text-success">
                {r.created} ta lid qo‘shildi.{' '}
                <Link href="/lidlar?view=list&masul=none" className="underline">
                  Biriktirilmaganlarni ko‘rish
                </Link>
              </p>
            )}
            {r.dry && (r.created ?? 0) > 0 && (
              <p className="text-sm text-subtle">To‘g‘ri bo‘lsa — shu faylni “Import qilish” bilan yuboring.</p>
            )}
            {r.errors && r.errors.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-sm">
                  <thead className="bg-muted text-left text-xs text-subtle">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Qator</th>
                      <th className="px-3 py-2 font-semibold">Nima noto‘g‘ri</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.errors.slice(0, 200).map((e) => (
                      <tr key={e.row} className="border-t border-line">
                        <td className="px-3 py-2 font-mono">{e.row}</td>
                        <td className="px-3 py-2">{e.error}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'success' | 'danger' }) {
  return (
    <div className="rounded-xl border border-line bg-muted px-3 py-2.5">
      <div className="text-xs text-subtle">{label}</div>
      <div
        className={cx('text-xl font-bold', tone === 'success' && 'text-success', tone === 'danger' && 'text-danger')}
      >
        {value}
      </div>
    </div>
  );
}
