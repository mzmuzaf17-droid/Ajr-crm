import Link from 'next/link';
import type { ProductOption } from '@/components/app-shell';
import { Badge, Notice } from '@/components/ui';
import type { Me } from '@/lib/auth';
import { db } from '@/lib/auth';
import { date, money, when } from '@/lib/format';
import { EVENT_LABEL, REASON_LABEL, STAGE_LABEL, TASK_LABEL, type LostReason, type Stage } from '@/lib/labels';
import { LeadActions } from './lead-actions';
import { EditLead, LeadDrawer, NoteForm, PhoneReveal } from './lead-bits';
import { leadDetail } from './queries';
import { StageBadge } from './stage-badge';

type Action = Exclude<Stage, 'new'>;

export async function LeadPanel({
  me,
  id,
  products,
  initial,
  duplicate,
}: {
  me: Me;
  id: string;
  products: ProductOption[];
  initial?: string;
  duplicate?: boolean;
}) {
  const d = await db(me, (tx) => leadDetail(tx, id));
  if (!d) {
    return (
      <LeadDrawer title="Lid">
        <Notice tone="warn">Lid topilmadi yoki uni ko‘rish huquqingiz yo‘q.</Notice>
      </LeadDrawer>
    );
  }
  const { lead, events, items, order, history } = d;
  const now = new Date();
  const overdue = lead.next_due && new Date(lead.next_due) < now;
  return (
    <LeadDrawer title={lead.full_name}>
      {duplicate && <Notice tone="warn">Bu raqam bilan ochiq lid bor edi — yangi ariza shu lidga qo‘shildi.</Notice>}

      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StageBadge stage={lead.stage} />
          {lead.is_repeat && <Badge className="bg-primary-soft text-primary-strong">Eski mijoz</Badge>}
          <Badge className="bg-muted text-subtle">{lead.source_name}</Badge>
          <span className="text-xs text-subtle">Keldi: {when(lead.created_at, now)}</span>
        </div>
        <PhoneReveal lead={lead.id} masked={lead.phone_masked} />
        <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-subtle">Mahsulot</dt>
          <dd className="font-medium">{lead.product_name ?? '—'}</dd>
          <dt className="text-subtle">Viloyat</dt>
          <dd>{lead.region ?? '—'}</dd>
          <dt className="text-subtle">Manzil</dt>
          <dd>{lead.address ?? '—'}</dd>
          {lead.note && (
            <>
              <dt className="text-subtle">Ariza izohi</dt>
              <dd>{lead.note}</dd>
            </>
          )}
        </dl>
        <div>
          <EditLead
            lead={lead.id}
            products={products}
            initial={{
              full_name: lead.full_name,
              region: lead.region,
              address: lead.address,
              product_id: lead.product_id,
            }}
          />
        </div>
      </section>

      {lead.is_open && (
        <div
          className={
            overdue
              ? 'rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-sm text-[#991B1B] dark:border-[#7f1d1d] dark:bg-[#3b1111] dark:text-[#fecaca]'
              : 'rounded-xl border border-line bg-muted px-3 py-2 text-sm'
          }
        >
          {lead.next_due ? (
            <>
              <b>Keyingi qadam:</b> {lead.next_task_kind ? TASK_LABEL[lead.next_task_kind] : ''} —{' '}
              {when(lead.next_due, now)}
              {overdue && ' (muddati o‘tgan)'}
            </>
          ) : (
            <b>Keyingi qadam yo‘q — natijani belgilang.</b>
          )}
        </div>
      )}

      {(lead.stage === 'refused' || lead.stage === 'invalid') && lead.lost_reason && (
        <Notice>
          <b>{STAGE_LABEL[lead.stage]}:</b> {REASON_LABEL[lead.lost_reason as LostReason]}
          {lead.lost_note ? ` — ${lead.lost_note}` : ''}
        </Notice>
      )}

      {order && (
        <section className="rounded-2xl border border-[#86EFAC] bg-[#F0FDF4] p-4 text-sm text-[#166534] dark:border-[#166534] dark:bg-[#0f2a18] dark:text-[#bbf7d0]">
          <div className="mb-1 text-base font-bold">Buyurtma: {money(order.total)}</div>
          <div>{items.map((i) => `${i.name} × ${i.qty}`).join(', ')}</div>
          {order.address && <div>Manzil: {order.address}</div>}
          {order.delivery_date && <div>Yetkazish: {date(order.delivery_date)}</div>}
          {order.note && <div>Izoh: {order.note}</div>}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-bold">Qo‘ng‘iroq natijasi</h3>
        <LeadActions
          lead={{
            id: lead.id,
            stage: lead.stage,
            attempts: lead.attempts,
            product_id: lead.product_id,
            address: lead.address,
          }}
          products={products}
          isAdmin={me.role === 'admin'}
          initial={initial as Action | undefined}
        />
      </section>

      <NoteForm lead={lead.id} />

      {history.length > 0 && (
        <section className="flex flex-col gap-1 text-sm">
          <h3 className="font-bold">Oldingi murojaatlari</h3>
          {history.map((h) => (
            <Link
              key={h.id}
              href={`/lidlar?lid=${h.id}`}
              className="flex items-center justify-between rounded-lg px-2 py-1 hover:bg-muted"
            >
              <span>{date(h.created_at)}</span>
              <StageBadge stage={h.stage} />
            </Link>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-bold">Tarix</h3>
        <ol className="flex flex-col gap-2 border-l-2 border-line pl-4">
          {events.map((e) => (
            <li key={e.id} className="text-sm">
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-subtle">
                <span>{when(e.created_at, now)}</span>
                <span>· {e.actor_name ?? 'Tizim'}</span>
              </div>
              <div className="font-medium">
                {e.kind === 'stage' && e.to_stage ? `${STAGE_LABEL[e.to_stage]}` : (EVENT_LABEL[e.kind] ?? e.kind)}
                {e.kind === 'stage' && e.data?.attempt ? ` (${String(e.data.attempt)}-urinish)` : ''}
                {e.kind === 'order' && e.data?.total ? ` — ${money(Number(e.data.total))}` : ''}
                {e.data?.reason ? ` — ${REASON_LABEL[e.data.reason as LostReason]}` : ''}
                {e.data?.due_at && e.kind !== 'task_created' ? ` · keyingi: ${when(String(e.data.due_at), now)}` : ''}
                {e.kind === 'task_created' && e.data?.due_at ? ` · ${when(String(e.data.due_at), now)}` : ''}
              </div>
              {e.note && <div className="whitespace-pre-wrap text-subtle">{e.note}</div>}
            </li>
          ))}
        </ol>
      </section>
    </LeadDrawer>
  );
}
