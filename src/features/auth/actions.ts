'use server';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getMe, homeFor, type Role } from '@/lib/auth';
import { MFA_PENDING_COOKIE, SESSION_COOKIE, SESSION_HOURS, signMfaPending, signSession } from '@/lib/auth/token';
import { asService } from '@/lib/db';
import { normalizePhone } from '@/lib/phone';

const DUMMY_HASH = '$2b$10$SWlcv9RdtiEZmC95vO1pO.TnGJtyf9RztInM34kg7bM2N/K6UmGla';

export type FormState = { error?: string } | undefined;

const loginSchema = z.object({ phone: z.string().min(9).max(30), password: z.string().min(1).max(200) });

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ phone: form.get('phone'), password: form.get('password') });
  const phone = parsed.success ? normalizePhone(parsed.data.phone) : null;
  if (!parsed.success || !phone) return { error: 'Telefon yoki parol noto‘g‘ri' };

  const [lock] = await asService((tx) =>
    tx.q<{ locked: boolean }>('select coalesce(locked_until > now(), false) as locked from app_private.login_attempts where phone_e164 = $1', [phone]),
  );
  if (lock?.locked) return { error: 'Juda ko‘p noto‘g‘ri urinish. 15 daqiqadan keyin qayta urinib ko‘ring' };

  const [row] = await asService((tx) =>
    tx.q<{ id: string; password_hash: string; is_active: boolean; must_change_password: boolean; role: Role }>(
      'select * from app_private.login_lookup($1)',
      [phone],
    ),
  );
  // Same work and the same answer whether the phone exists or not (no account probing).
  const ok = await bcrypt.compare(parsed.data.password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok || !row.is_active) {
    await asService((tx) =>
      tx.q(
        `insert into app_private.login_attempts (phone_e164, failed) values ($1, 1)
         on conflict (phone_e164) do update set
           failed = case when app_private.login_attempts.first_failed_at < now() - interval '15 minutes' then 1 else app_private.login_attempts.failed + 1 end,
           first_failed_at = case when app_private.login_attempts.first_failed_at < now() - interval '15 minutes' then now() else app_private.login_attempts.first_failed_at end,
           locked_until = case when app_private.login_attempts.failed + 1 >= 10 and app_private.login_attempts.first_failed_at >= now() - interval '15 minutes'
                               then now() + interval '15 minutes' end`,
        [phone],
      ),
    );
    return { error: 'Telefon yoki parol noto‘g‘ri' };
  }
  await asService((tx) => tx.q('delete from app_private.login_attempts where phone_e164 = $1', [phone]));

  const store = await cookies();
  const [mfa] = await asService((tx) => tx.q<{ enabled: boolean }>('select enabled from app_private.mfa_totp where profile_id = $1', [row.id]));
  if (mfa?.enabled) {
    // Password is right; the TOTP code is the second step (spec 9.8).
    store.set(MFA_PENDING_COOKIE, await signMfaPending(row.id), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 300 });
    redirect('/kirish/kod');
  }
  store.set(SESSION_COOKIE, await signSession(row.id), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_HOURS * 3600,
  });
  redirect(row.must_change_password ? '/parol' : homeFor(row.role));
}

const passwordSchema = z
  .object({ current: z.string().min(1), next: z.string().min(10, 'Yangi parol kamida 10 belgi bo‘lsin').max(200), repeat: z.string() })
  .refine((v) => v.next === v.repeat, { message: 'Parollar bir xil emas', path: ['repeat'] })
  .refine((v) => v.next !== v.current, { message: 'Yangi parol eskisidan farq qilsin', path: ['next'] });

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const me = await getMe();
  if (!me) redirect('/kirish');
  const parsed = passwordSchema.safeParse({ current: form.get('current'), next: form.get('next'), repeat: form.get('repeat') });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Ma’lumot noto‘g‘ri' };
  const [row] = await asService((tx) =>
    tx.q<{ password_hash: string }>('select password_hash from app_private.credentials where profile_id = $1', [me.id]),
  );
  if (!row || !(await bcrypt.compare(parsed.data.current, row.password_hash))) return { error: 'Hozirgi parol noto‘g‘ri' };
  const hash = await bcrypt.hash(parsed.data.next, 10);
  await asService((tx) => tx.q('select app_private.set_password($1, $2)', [me.id, hash]));
  // The new password ends every other session; this device gets a fresh one (same login level).
  const store = await cookies();
  store.set(SESSION_COOKIE, await signSession(me.id, me.aal), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_HOURS * 3600,
  });
  redirect(homeFor(me.role));
}

export async function logout() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect('/kirish');
}
