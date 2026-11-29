'use client';
import { useActionState } from 'react';
import { Button, Field, Input } from '@/components/ui';
import { login } from '@/features/auth/actions';

export function LoginForm() {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Field label="Telefon" htmlFor="phone">
        <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="username" placeholder="+998 90 123 45 67" required />
      </Field>
      <Field label="Parol" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      {state?.error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? 'Tekshirilmoqda…' : 'Kirish'}
      </Button>
    </form>
  );
}
