'use client';
import { useActionState } from 'react';
import { Button, Field, Input } from '@/components/ui';
import { confirmEnrollment } from '@/features/auth/mfa';

export function EnrollForm() {
  const [state, action, pending] = useActionState(confirmEnrollment, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <Field label="Ilovadagi kod" htmlFor="code">
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required className="text-center font-mono text-lg tracking-[0.4em]" />
      </Field>
      {state?.error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        Yoqish
      </Button>
    </form>
  );
}
