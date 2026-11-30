'use client';
import { useActionState } from 'react';
import { Button, Field, Input } from '@/components/ui';
import { verifyLoginCode } from '@/features/auth/mfa';

export function CodeForm() {
  const [state, action, pending] = useActionState(verifyLoginCode, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Kod" htmlFor="code">
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} autoFocus required className="text-center font-mono text-lg tracking-[0.4em]" />
      </Field>
      {state?.error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        Tasdiqlash
      </Button>
    </form>
  );
}
