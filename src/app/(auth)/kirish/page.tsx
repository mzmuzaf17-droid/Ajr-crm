import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { isDemo } from '@/lib/db';
import { DEMO_PASSWORD } from '@/lib/db/seed-demo';
import { LoginForm } from './login-form';

export const metadata = { title: 'Kirish' };

export default async function LoginPage() {
  const me = await getMe();
  if (me) redirect(me.must_change_password ? '/parol' : '/');
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-card border border-panel-line bg-card p-6 shadow-card">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-fg">
            AJR
          </span>
          <div>
            <h1 className="text-lg font-bold">AJR CRM</h1>
            <p className="text-sm text-subtle">Login va parolingiz bilan kiring</p>
          </div>
        </div>
        <LoginForm />
      </div>
      {isDemo && (
        <div className="rounded-card border border-panel-line bg-card p-5 text-sm shadow-card">
          <p className="mb-2 font-semibold">Demo: soxta ma’lumotlar bilan sinov</p>
          <ul className="flex flex-col gap-1">
            <li className="flex justify-between gap-3">
              <span className="text-subtle">Operator</span>
              <span className="font-mono">operator / {DEMO_PASSWORD}</span>
            </li>
            <li className="flex justify-between gap-3">
              <span className="text-subtle">Admin</span>
              <span className="font-mono">admin / {DEMO_PASSWORD}</span>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
