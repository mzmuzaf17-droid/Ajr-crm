'use client';
import { LoaderCircle } from 'lucide-react';
import { useActionState, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { PasswordInput } from '@/components/password-input';
import { Button, Field, Input } from '@/components/ui';
import { login } from '@/features/auth/actions';

export function LoginForm() {
  const [state, action, pending] = useActionState(login, undefined);
  const [caps, setCaps] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  // After a refusal the login stays and the password is typed again: the cursor is already there.
  useEffect(() => {
    if (state?.error) form.current?.querySelector<HTMLInputElement>(state.login ? '#password' : '#login')?.focus();
  }, [state]);

  const watchCaps = (e: KeyboardEvent) => setCaps(e.getModifierState?.('CapsLock') ?? false);
  const wrong = state?.error ? { 'aria-invalid': true, 'aria-describedby': 'login-error' } : {};

  return (
    <form ref={form} action={action} data-busy={pending || undefined} className="flex flex-col gap-4" noValidate>
      <Field label="Login" htmlFor="login">
        <Input
          id="login"
          name="login"
          key={state?.login ?? ''}
          defaultValue={state?.login}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          {...wrong}
        />
      </Field>
      <Field label="Parol" htmlFor="password">
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          required
          onKeyDown={watchCaps}
          onKeyUp={watchCaps}
          onBlur={() => setCaps(false)}
          {...wrong}
        />
      </Field>
      {caps && (
        <p role="status" className="text-sm text-warning">
          Caps Lock yoqilgan: harflar katta yoziladi
        </p>
      )}
      {state?.error && (
        <p
          id="login-error"
          role="alert"
          className="ajr-pop rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-semibold text-danger-strong"
        >
          {state.error}
        </p>
      )}
      <Button type="submit" variant="action" size="lg" disabled={pending} className="mt-2">
        {pending && <LoaderCircle className="size-4.5 animate-spin" aria-hidden />}
        {pending ? 'Tekshirilmoqda…' : 'Kirish'}
      </Button>
    </form>
  );
}
