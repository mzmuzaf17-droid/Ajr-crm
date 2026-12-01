'use client';
import { useActionState } from 'react';
import { PasswordInput } from '@/components/password-input';
import { Button, Field, Input } from '@/components/ui';
import { login } from '@/features/auth/actions';

export function LoginForm() {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Field label="Login" htmlFor="login">
        <Input id="login" name="login" key={state?.login ?? ''} defaultValue={state?.login} autoComplete="username" autoCapitalize="none" spellCheck={false} required />
      </Field>
      <Field label="Parol" htmlFor="password">
        <PasswordInput id="password" name="password" autoComplete="current-password" required />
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
