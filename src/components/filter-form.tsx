'use client';
import Form from 'next/form';
import { useRef, type ReactNode } from 'react';

/** Filters of a page: a choice applies at once, the page changes in its place (no full reload, no extra button). */
export function FilterForm({
  action,
  className,
  children,
}: {
  action: string;
  className?: string;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <Form
      ref={form}
      action={action}
      scroll={false}
      className={className}
      data-auto
      onChange={(e) => {
        // A day chosen in DateField submits by itself (see `data-auto` there).
        if ((e.target as EventTarget) instanceof HTMLSelectElement) form.current?.requestSubmit();
      }}
    >
      {children}
    </Form>
  );
}
