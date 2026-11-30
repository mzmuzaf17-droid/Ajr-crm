import { redirect } from 'next/navigation';
import { getMe, homeFor } from '@/lib/auth';
import { isDemo } from '@/lib/db';
import { DEMO_PASSWORD } from '@/lib/db/seed-demo';
import { LoginForm } from './login-form';

export const metadata = { title: 'Kirish' };

const DEMO_ACCOUNTS = [
  ['Operator (2-xona, 1-smena)', '90 111 11 11'],
  ['Operator (2-xona, 2-smena)', '90 222 22 22'],
  ['Ish boshqaruvchi (2-xona)', '90 000 00 03'],
  ['Direktor', '90 000 00 02'],
  ['Admin', '90 000 00 01'],
];

export default async function LoginPage() {
  const me = await getMe();
  if (me) redirect(me.must_change_password ? '/parol' : homeFor(me.role));
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[20px] border border-line bg-card p-6 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-sm font-bold text-white">AJR</span>
          <div>
            <h1 className="text-lg font-bold">AJR CRM</h1>
            <p className="text-sm text-subtle">Telefon raqamingiz va parolingiz bilan kiring</p>
          </div>
        </div>
        <LoginForm />
      </div>
      {isDemo && (
        <div className="rounded-[20px] border border-line bg-card p-5 text-sm">
          <p className="mb-2 font-semibold">Demo: soxta ma’lumotlar bilan sinov</p>
          <p className="mb-3 text-subtle">
            Barcha hisoblar uchun parol: <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{DEMO_PASSWORD}</code>
          </p>
          <ul className="flex flex-col gap-1">
            {DEMO_ACCOUNTS.map(([role, phone]) => (
              <li key={phone} className="flex justify-between gap-3">
                <span className="text-subtle">{role}</span>
                <span className="font-mono">{phone}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
