'use client';
import { useActionState } from 'react';
import { PasswordInput } from '@/components/password-input';
import { Button, Field } from '@/components/ui';
import { changePassword } from '@/features/auth/actions';

/** `inProfile`: changing a known password from the profile page (returns there). */
export function PasswordForm({ inProfile = false }: { inProfile?: boolean }) {
  const [state, action, pending] = useActionState(changePassword, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      {inProfile && <input type="hidden" name="from" value="profil" />}
      <Field label={inProfile ? 'Hozirgi parol' : 'Hozirgi (vaqtinchalik) parol'} htmlFor="current">
        <PasswordInput id="current" name="current" autoComplete="current-password" required />
      </Field>
      <Field label="Yangi parol" htmlFor="next" hint="Kamida 8 belgi">
        <PasswordInput id="next" name="next" autoComplete="new-password" minLength={8} required />
      </Field>
      <Field label="Yangi parolni takrorlang" htmlFor="repeat">
        <PasswordInput id="repeat" name="repeat" autoComplete="new-password" required />
      </Field>
      {state?.error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        Saqlash
      </Button>
    </form>
  );
}
