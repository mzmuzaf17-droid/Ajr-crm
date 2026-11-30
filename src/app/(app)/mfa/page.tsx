import { redirect } from 'next/navigation';
import { Card, Notice, PageHeader } from '@/components/ui';
import { beginEnrollment } from '@/features/auth/mfa';
import { requireMe } from '@/lib/auth';
import { EnrollForm } from './enroll-form';

export const metadata = { title: '2 bosqichli kirish' };

export default async function MfaPage() {
  const me = await requireMe(['admin']);
  if (me.mfa_enabled) redirect(me.aal === 2 ? '/sozlamalar' : '/kirish/kod');
  const r = await beginEnrollment();
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <PageHeader title="2 bosqichli kirishni yoqish" subtitle="Sozlamalar va eksport faqat parol + telefondagi kod bilan ochiladi (spec 9.8)." />
      {'error' in r ? (
        <Notice tone="danger">{r.error}</Notice>
      ) : (
        <Card className="flex flex-col gap-4 p-6">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Telefoningizga Google Authenticator yoki Microsoft Authenticator ilovasini o‘rnating.</li>
            <li>Ilovada “QR kodni skanerlash”ni tanlang va quyidagi kodni skanerlang.</li>
            <li>Ilova ko‘rsatgan 6 xonali kodni pastga yozing.</li>
          </ol>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={r.qr} alt="2 bosqichli kirish uchun QR kod" width={220} height={220} className="self-center rounded-xl border border-line bg-white p-2" />
          <p className="text-center text-xs text-subtle">
            Skanerlab bo‘lmasa, kalitni qo‘lda kiriting: <code className="font-mono break-all">{r.secret}</code>
          </p>
          <EnrollForm />
        </Card>
      )}
    </div>
  );
}
