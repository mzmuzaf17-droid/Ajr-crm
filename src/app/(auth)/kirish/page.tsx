import Image from 'next/image';
import { redirect } from 'next/navigation';
import { panelClass } from '@/components/ui';
import { getMe } from '@/lib/auth';
import { isDemo } from '@/lib/db';
import { DEMO_PASSWORD } from '@/lib/db/seed-demo';
import { greeting } from '@/lib/greeting';
import { LoginForm } from './login-form';
import logo from './logo.webp';
import { SedanaFlower, Seeds } from './sedana-flower';

export const metadata = { title: 'Kirish' };

export default async function LoginPage() {
  const me = await getMe();
  if (me) redirect(me.must_change_password ? '/parol' : '/');
  return (
    <main className="ks">
      <div className="ks-stage">
        <Seeds />
        <SedanaFlower />
        <div className="ks-brand">
          <Image src={logo} alt="AJR" unoptimized loading="eager" />
          <span>AJR CRM</span>
        </div>
        <p className="ks-motto">
          O‘zingizga e’tibor.
          <br />
          Oilangizga g‘amxo‘rlik.
        </p>
      </div>
      <div className="ks-side">
        <div className="ks-form">
          <h1 className="text-[28px] leading-tight font-bold tracking-tight lg:text-[34px]">{greeting()}!</h1>
          <p className="mt-1.5 mb-6 text-[15px] text-subtle lg:mb-8">Login va parolingiz bilan kiring</p>
          <LoginForm />
          {isDemo && (
            <div className={`${panelClass} mt-6 p-4 text-sm`}>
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
      </div>
    </main>
  );
}
