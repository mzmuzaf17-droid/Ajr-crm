'use client';
import type { ProductOption } from '@/components/app-shell';
import { Overlay } from '@/components/overlay';
import { LeadOrderWindow } from '@/features/leads/order-window';
import type { OrderInput } from '@/features/leads/schemas';
import { StageForm } from '@/features/leads/stage-forms';
import type { Action } from '@/features/leads/stage-rules';
import type { ActionResult } from '@/lib/action';
import { STAGE_LABEL, type Stage } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';

/** The call result picked in "Vazifalar": only what that stage needs, without leaving the queue. */
export function ResultDialog({
  lead,
  stage,
  products,
  pending,
  error,
  onSave,
  onOrder,
  onClose,
}: {
  lead: { id: string; full_name: string; phone: string; stage: Stage };
  stage: Action;
  products: ProductOption[];
  pending: boolean;
  error: string | null;
  onSave: (payload?: Record<string, unknown>) => void;
  /** "Zakaz": the order window waits for the answer and shows the error itself */
  onOrder: (order: OrderInput) => Promise<ActionResult>;
  onClose: () => void;
}) {
  if (stage === 'confirmed')
    return <LeadOrderWindow lead={lead.id} products={products} onSave={onOrder} onClose={onClose} />;
  return (
    <Overlay title={`${lead.full_name} → ${STAGE_LABEL[stage]}`} onClose={() => !pending && onClose()}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-subtle">
          <span className="font-semibold text-fg tabular-nums">{formatPhone(lead.phone)}</span> · hozir:{' '}
          {STAGE_LABEL[lead.stage]}
        </p>
        <StageForm stage={stage} pending={pending} onSubmit={onSave} />
        {error && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        )}
      </div>
    </Overlay>
  );
}
