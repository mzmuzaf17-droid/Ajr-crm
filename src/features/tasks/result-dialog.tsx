'use client';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Overlay } from '@/components/overlay';
import { LeadOrderWindow } from '@/features/leads/order-window';
import { StageForm } from '@/features/leads/stage-forms';
import { allowedActions, type Action } from '@/features/leads/stage-rules';
import type { OrderInput } from '@/features/leads/schemas';
import type { ActionResult } from '@/lib/action';
import { formatPhone } from '@/lib/phone';
import { STAGE_HINT, STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';

/** The call result without leaving "Vazifalar": pick it, then fill in only what that stage needs. */
export function ResultDialog({
  lead,
  products,
  pending,
  error,
  cardHref,
  onPick,
  onOrder,
  onClose,
}: {
  lead: { id: string; full_name: string; phone: string; stage: Stage };
  products: ProductOption[];
  pending: boolean;
  error: string | null;
  cardHref: string;
  onPick: (stage: Action, payload?: Record<string, unknown>) => void;
  /** "Tasdiqladi": the order window waits for the answer and shows the error itself */
  onOrder: (order: OrderInput) => Promise<ActionResult>;
  onClose: () => void;
}) {
  const [stage, setStage] = useState<Action | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const stepped = useRef(false);
  const step = (to: Action | null) => {
    stepped.current = true;
    setStage(to);
  };
  useEffect(() => {
    // The pressed button is gone after a step: keep the keyboard in the dialog (a form may have taken focus itself).
    if (!stepped.current || box.current?.contains(document.activeElement)) return;
    box.current?.focus({ preventScroll: true });
  }, [stage]);
  if (stage === 'confirmed')
    return <LeadOrderWindow lead={lead.id} products={products} onSave={onOrder} onClose={() => step(null)} />;
  return (
    <Overlay
      title={stage ? `${lead.full_name} → ${STAGE_LABEL[stage]}` : `${lead.full_name}: qo‘ng‘iroq natijasi`}
      onClose={() => !pending && onClose()}
    >
      <div ref={box} tabIndex={-1} className="flex flex-col gap-3 outline-none">
        <p className="text-sm text-subtle">
          <span className="font-semibold text-fg tabular-nums">{formatPhone(lead.phone)}</span> · hozir:{' '}
          {STAGE_LABEL[lead.stage]}
        </p>
        {stage ? (
          <StageForm stage={stage} pending={pending} onSubmit={(p) => onPick(stage, p)} />
        ) : (
          <div role="group" aria-label="Natijani tanlang" className="grid grid-cols-2 gap-2">
            {allowedActions(lead.stage, false).map((a) => (
              <button
                key={a}
                type="button"
                disabled={pending}
                title={STAGE_HINT[a]}
                onClick={() => (a === 'no_answer' ? onPick(a) : step(a))}
                className="flex min-h-11 items-center gap-2.5 rounded-xl border border-line px-3 text-left text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
              >
                <span
                  aria-hidden
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: stageStyle(a).dot }}
                />
                {STAGE_LABEL[a]}
              </button>
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        )}
        <div className="flex min-h-8 items-center justify-between gap-2 text-xs">
          {stage ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => step(null)}
              className="inline-flex min-h-8 items-center gap-1 text-subtle hover:text-fg"
            >
              <ArrowLeft className="size-3.5" aria-hidden /> Boshqa natija
            </button>
          ) : (
            <span />
          )}
          <Link href={cardHref} className="inline-flex min-h-8 items-center font-semibold text-primary hover:underline">
            Kartani ochish →
          </Link>
        </div>
      </div>
    </Overlay>
  );
}
