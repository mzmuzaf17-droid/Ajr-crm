'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { z } from 'zod';
import { getMe, homeFor, requireMe, type Role } from '@/lib/auth';
import { MFA_PENDING_COOKIE, SESSION_COOKIE, SESSION_HOURS, signSession, verifyMfaPending } from '@/lib/auth/token';
import { checkCode, newSecret, otpauthUri } from '@/lib/auth/totp';
import { asService } from '@/lib/db';
import { formatPhone } from '@/lib/phone';

export type CodeState = { error?: string } | undefined;

async function setSession(uid: string, aal: 1 | 2) {
  const store = await cookies();
  store.set(SESSION_COOKIE, await signSession(uid, aal), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_HOURS * 3600,
  });
}

/** Admin: create (or recreate, while not yet turned on) the TOTP secret and return the QR code. */
export async function beginEnrollment(): Promise<{ qr: string; secret: string } | { error: string }> {
  const me = await requireMe(['admin']);
  if (me.mfa_enabled) return { error: '2 bosqichli kirish allaqachon yoqilgan' };
  const secret = newSecret();
  const [p] = await asService(async (tx) => {
    await tx.q(
      `insert into app_private.mfa_totp (profile_id, secret) values ($1, $2)
       on conflict (profile_id) do update set secret = excluded.secret, failed_attempts = 0, locked_until = null where not app_private.mfa_totp.enabled`,
      [me.id, secret],
    );
    return tx.q<{ phone_e164: string }>('select phone_e164 from public.profiles where id = $1', [me.id]);
  });
  const qr = await QRCode.toDataURL(otpauthUri(secret, formatPhone(p!.phone_e164)), { margin: 1, width: 220 });
  return { qr, secret };
}

const codeSchema = z.object({ code: z.string().trim().min(6).max(8) });

/** Checks a code with a lock after 5 wrong tries for 10 minutes. */
async function verifyFor(uid: string, code: string, requireEnabled: boolean): Promise<string | null> {
  return asService(async (tx) => {
    const [row] = await tx.q<{ secret: string; enabled: boolean; failed_attempts: number; locked: boolean }>(
      `select secret, enabled, failed_attempts, coalesce(locked_until > now(), false) as locked from app_private.mfa_totp where profile_id = $1 for update`,
      [uid],
    );
    if (!row || (requireEnabled && !row.enabled)) return 'Avval 2 bosqichli kirishni yoqing';
    if (row.locked) return 'Juda ko‘p noto‘g‘ri urinish. 10 daqiqadan keyin qayta urinib ko‘ring';
    if (!checkCode(row.secret, code)) {
      await tx.q(
        `update app_private.mfa_totp set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '10 minutes' end
         where profile_id = $1`,
        [uid],
      );
      return 'Kod noto‘g‘ri';
    }
    await tx.q('update app_private.mfa_totp set failed_attempts = 0, locked_until = null where profile_id = $1', [uid]);
    return null;
  });
}

export async function confirmEnrollment(_: CodeState, form: FormData): Promise<CodeState> {
  const me = await requireMe(['admin']);
  const parsed = codeSchema.safeParse({ code: form.get('code') });
  if (!parsed.success) return { error: '6 xonali kodni kiriting' };
  const err = await verifyFor(me.id, parsed.data.code, false);
  if (err) return { error: err };
  await asService(async (tx) => {
    await tx.q('update app_private.mfa_totp set enabled = true, enabled_at = now() where profile_id = $1', [me.id]);
    await tx.q(`insert into public.audit_log (actor_id, action, entity, entity_id) values ($1, 'settings_changed', 'mfa_enabled', $1)`, [me.id]);
  });
  await setSession(me.id, 2);
  redirect('/sozlamalar');
}

/** Second step of the login (or step-up for an existing admin session). */
export async function verifyLoginCode(_: CodeState, form: FormData): Promise<CodeState> {
  const store = await cookies();
  const pending = await verifyMfaPending(store.get(MFA_PENDING_COOKIE)?.value);
  // Step-up for a signed-in admin: getMe() also rejects sessions ended by a password change.
  const current = pending ? null : await getMe();
  const uid = pending ?? current?.id;
  if (!uid) redirect('/kirish');
  const parsed = codeSchema.safeParse({ code: form.get('code') });
  if (!parsed.success) return { error: '6 xonali kodni kiriting' };
  const err = await verifyFor(uid, parsed.data.code, true);
  if (err) return { error: err };
  const [row] = await asService((tx) =>
    tx.q<{ role: Role; must_change_password: boolean }>('select role, must_change_password from public.profiles where id = $1 and is_active', [uid]),
  );
  if (!row) redirect('/kirish');
  store.delete(MFA_PENDING_COOKIE);
  await setSession(uid, 2);
  redirect(row.must_change_password ? '/parol' : row.role === 'admin' && !pending ? '/sozlamalar' : homeFor(row.role));
}

export async function mfaPendingUser(): Promise<boolean> {
  const store = await cookies();
  return !!(await verifyMfaPending(store.get(MFA_PENDING_COOKIE)?.value)) || !!(await getMe());
}
