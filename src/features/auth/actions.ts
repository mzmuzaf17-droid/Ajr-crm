'use server';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getMe } from '@/lib/auth';
import { SESSION_COOKIE, SESSION_HOURS, signSession } from '@/lib/auth/token';
import { asService } from '@/lib/db';
import { RECENT_COOKIE } from '@/lib/ui-prefs';

const DUMMY_HASH = '$2b$10$SWlcv9RdtiEZmC95vO1pO.TnGJtyf9RztInM34kg7bM2N/K6UmGla';
const MAX_FAILED = 5;

async function setSession(userId: string) {
  const store = await cookies();
  store.set(SESSION_COOKIE, await signSession(userId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.INSECURE_COOKIES !== '1',
    path: '/',
    maxAge: SESSION_HOURS * 3600,
  });
}

export type FormState = { error?: string; login?: string } | undefined;

const loginSchema = z.object({
  login: z.string().trim().toLowerCase().min(1).max(32),
  password: z.string().min(1).max(200),
});

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ login: form.get('login'), password: form.get('password') });
  if (!parsed.success)
    return { error: 'Login yoki parol noto‘g‘ri', login: String(form.get('login') ?? '').slice(0, 32) };
  const name = parsed.data.login;

  const [lock] = await asService((tx) =>
    tx.q<{ locked: boolean }>(
      'select coalesce(locked_until > now(), false) as locked from app_private.login_attempts where login = $1',
      [name],
    ),
  );
  if (lock?.locked)
    return { error: 'Juda ko‘p noto‘g‘ri urinish. 15 daqiqadan keyin qayta urinib ko‘ring', login: name };

  const [row] = await asService((tx) =>
    tx.q<{ id: string; password_hash: string; is_active: boolean; must_change_password: boolean }>(
      'select * from app_private.login_lookup($1)',
      [name],
    ),
  );
  // Same work and the same answer whether the login exists or not (no account probing).
  const ok = await bcrypt.compare(parsed.data.password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok || !row.is_active) {
    await asService((tx) =>
      tx.q(
        `insert into app_private.login_attempts (login, failed) values ($1, 1)
         on conflict (login) do update set
           failed = case when app_private.login_attempts.first_failed_at < now() - interval '15 minutes' then 1 else app_private.login_attempts.failed + 1 end,
           first_failed_at = case when app_private.login_attempts.first_failed_at < now() - interval '15 minutes' then now() else app_private.login_attempts.first_failed_at end,
           locked_until = case when app_private.login_attempts.failed + 1 >= $2 and app_private.login_attempts.first_failed_at >= now() - interval '15 minutes'
                               then now() + interval '15 minutes' end`,
        [name, MAX_FAILED],
      ),
    );
    return { error: 'Login yoki parol noto‘g‘ri', login: name };
  }
  await asService((tx) => tx.q('delete from app_private.login_attempts where login = $1', [name]));

  await setSession(row.id);
  redirect(row.must_change_password ? '/parol' : '/');
}

const passwordSchema = z
  .object({
    current: z.string().min(1),
    next: z.string().min(8, 'Yangi parol kamida 8 belgi bo‘lsin').max(200),
    repeat: z.string(),
  })
  .refine((v) => v.next === v.repeat, { message: 'Parollar bir xil emas', path: ['repeat'] })
  .refine((v) => v.next !== v.current, { message: 'Yangi parol eskisidan farq qilsin', path: ['next'] });

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const me = await getMe();
  if (!me) redirect('/kirish');
  const parsed = passwordSchema.safeParse({
    current: form.get('current'),
    next: form.get('next'),
    repeat: form.get('repeat'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Ma’lumot noto‘g‘ri' };
  const [row] = await asService((tx) =>
    tx.q<{ password_hash: string }>('select password_hash from app_private.credentials where user_id = $1', [me.id]),
  );
  if (!row || !(await bcrypt.compare(parsed.data.current, row.password_hash)))
    return { error: 'Hozirgi parol noto‘g‘ri' };
  const hash = await bcrypt.hash(parsed.data.next, 10);
  await asService((tx) => tx.q('select app_private.set_password($1, $2)', [me.id, hash]));
  // The change ends every session signed before it (public.session_me), this one too: sign a new one here.
  await setSession(me.id);
  redirect(form.get('from') === 'profil' ? '/profil?parol=ok' : '/');
}

export async function logout() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  // The next person at this computer does not see whose cards were opened.
  store.delete(RECENT_COOKIE);
  redirect('/kirish');
}
