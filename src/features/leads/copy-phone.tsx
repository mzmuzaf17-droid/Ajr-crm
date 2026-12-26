'use client';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { cx } from '@/components/ui';
import { logPhoneCopy } from './actions';

/** Icon button: copies the full number and writes the copy to the lead history (`log`: another way to write it). */
export function CopyPhone({
  lead,
  log,
  phone,
  name,
  className,
}: ({ lead: string; log?: undefined } | { lead?: undefined; log: () => Promise<unknown> }) & {
  phone: string;
  name: string;
  className: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      data-action
      className={cx(
        className,
        copied && 'bg-success-solid text-success-solid-fg hover:bg-success-solid hover:text-success-solid-fg',
      )}
      aria-label={copied ? 'Nusxalandi' : `${name} raqamini nusxalash`}
      title="Raqamni nusxalash"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(phone);
        } catch {
          // Clipboard blocked: nothing was copied (the number is on the screen), so nothing to log.
          return;
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
        void (log ? log() : logPhoneCopy(lead));
      }}
    >
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
    </button>
  );
}
