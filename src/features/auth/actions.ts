'use server';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getMe, homeFor, type Role } from '@/lib/auth';
import { SESSION_COOKIE, SESSION_HOURS, signSession } from '@/lib/auth/token';
import { asService } from '@/lib/db';
import { normalizePhone } from '@/lib/phone';

const DUMMY_HASH = '$2b$10$SWlcv9RdtiEZmC95vO1pO.TnGJtyf9RztInM34kg7bM2N/K6UmGla';

export type FormState = { error?: string } | undefined;

const loginSchema = z.object({ phone: z.string().min(9).max(30), password: z.string().min(1).max(200) });

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ phone: form.get('phone'), password: form.get('password') });
  const phone = parsed.success ? normalizePhone(parsed.data.phone) : null;
  if (!parsed.success || !phone) return { error: 'Telefon yoki parol noto‘g‘ri' };

  const [row] = await asService((tx) =>
    tx.q<{ id: string; password_hash: string; is_active: boolean; must_change_password: boolean; role: Role }>(
      'select * from app_private.login_lookup($1)',
      [phone],
    ),
  );
  // Same work and the same answer whether the phone exists or not (no account probing).
  const ok = await bcrypt.compare(parsed.data.password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok || !row.is_active) return { error: 'Telefon yoki parol noto‘g‘ri' };

  const store = await cookies();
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
  redirect(homeFor(me.role));
}

export async function logout() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect('/kirish');
}
