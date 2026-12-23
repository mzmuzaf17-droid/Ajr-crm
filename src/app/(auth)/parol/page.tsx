import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { PasswordForm } from './password-form';

export const metadata = { title: 'Yangi parol' };

export default async function PasswordPage() {
  const me = await getMe();
  if (!me) redirect('/kirish');
  return (
    <div className="rounded-card border border-panel-line bg-card p-6 shadow-card">
      <h1 className="text-lg font-bold">Yangi parol o‘rnating</h1>
      <p className="mb-5 text-sm text-subtle">
        {me.must_change_password
          ? 'Birinchi kirish: vaqtinchalik parolni almashtirmaguningizcha boshqa sahifalar ochilmaydi.'
          : 'Parolingizni almashtirish.'}
      </p>
      <PasswordForm />
    </div>
  );
}
