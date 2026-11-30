import { redirect } from 'next/navigation';
import { mfaPendingUser } from '@/features/auth/mfa';
import { CodeForm } from './code-form';

export const metadata = { title: 'Tasdiqlash kodi' };

export default async function CodePage() {
  if (!(await mfaPendingUser())) redirect('/kirish');
  return (
    <div className="rounded-[20px] border border-line bg-card p-6">
      <h1 className="text-lg font-bold">2 bosqichli kirish</h1>
      <p className="mb-5 text-sm text-subtle">Telefoningizdagi autentifikator ilovasidan (Google Authenticator va h.k.) 6 xonali kodni kiriting.</p>
      <CodeForm />
    </div>
  );
}
