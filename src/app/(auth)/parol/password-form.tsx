'use client';
import { useActionState } from 'react';
import { Button, Field, Input } from '@/components/ui';
import { changePassword } from '@/features/auth/actions';

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Hozirgi (vaqtinchalik) parol" htmlFor="current">
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </Field>
      <Field label="Yangi parol" htmlFor="next" hint="Kamida 10 belgi">
        <Input id="next" name="next" type="password" autoComplete="new-password" minLength={10} required />
      </Field>
      <Field label="Yangi parolni takrorlang" htmlFor="repeat">
        <Input id="repeat" name="repeat" type="password" autoComplete="new-password" required />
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
