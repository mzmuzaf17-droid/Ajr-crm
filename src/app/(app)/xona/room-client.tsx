'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button, Card, CardTitle, EmptyState, Input, Notice, Select, cx } from '@/components/ui';
import { assignLeads, reassignAllOpen, reassignLeads, reviewOrder, setLeadCost } from '@/features/leads/actions';
import type { LeadRow } from '@/features/leads/types';
import type { ActionResult } from '@/lib/action';
import { duration, fromLocal, localDateISO, money, when } from '@/lib/format';
import { LOST_LABEL, STAGE_LABEL, type LostKind, type Stage } from '@/lib/labels';

export type Unassigned = {
  id: string;
  full_name: string | null;
  phone_masked: string;
  source_name: string | null;
  product_interest: string | null;
  created_at: Date;
  is_returning: boolean;
  waiting: number;
  prev_count: number | null;
  prev_at: Date | null;
  prev_owner: string | null;
  prev_stage: Stage | null;
  prev_lost: LostKind | null;
  prev_total: number | null;
  prev_reason: string | null;
};

export type Operator = {
  operator_id: string;
  full_name: string;
  shift: 'morning' | 'evening' | null;
  work_status: 'working' | 'day_closed';
  active_leads: number;
  red_leads: number;
  pending_orders: number;
  orders_today: number;
  sum_today: number;
  orders_month: number;
  sum_month: number;
  b_count: number | null;
  b_at: Date | null;
  b_open: number | null;
  b_ordered: number | null;
  b_pct: number | null;
  b_sum: number | null;
  b_cost: number | null;
};

export type Attention = {
  id: string;
  full_name: string | null;
  phone_masked: string;
  assignee_name: string | null;
  assigned_to: string | null;
  stage: Stage;
  reason: 'overdue' | 'red' | 'waiting';
  next_task_at: Date | null;
  waiting: number;
};

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const act = (fn: () => Promise<ActionResult<unknown>>, ok?: string, after?: () => void) => {
    setError(null);
    setInfo(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error);
      else {
        if (ok) setInfo(ok);
        after?.();
        router.refresh();
      }
    });
  };
  return { pending, error, info, act };
}

export function LeadCost({ roomId, cost }: { roomId: string; cost: number }) {
  const [edit, setEdit] = useState(false);
  const [value, setValue] = useState(String(cost));
  const { act, error, pending } = useAct();
  if (!edit)
    return (
      <span className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2 text-sm">
        1 lid xarajati: <b>{money(cost)}</b>
        <button type="button" className="font-semibold text-primary-strong" onClick={() => setEdit(true)}>
          O‘zgartirish
        </button>
      </span>
    );
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        act(
          () => setLeadCost(roomId, Number(value.replace(/\D/g, '')) || 0),
          undefined,
          () => setEdit(false),
        );
      }}
    >
      <Input
        aria-label="1 lid xarajati"
        inputMode="numeric"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-36"
      />
      <Button type="submit" size="sm" disabled={pending}>
        Saqlash
      </Button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </form>
  );
}

export function AssignPanel({ leads, operators }: { leads: Unassigned[]; operators: { id: string; name: string }[] }) {
  const [sel, setSel] = useState<string[]>([]);
  const [op, setOp] = useState('');
  const { act, error, info, pending } = useAct();
  const all = leads.length > 0 && sel.length === leads.length;
  return (
    <Card>
      <CardTitle action={<span className="text-sm text-subtle">{leads.length} ta</span>}>
        Taqsimlanmagan lidlar
      </CardTitle>
      {leads.length === 0 ? (
        <div className="px-5 pb-5">
          <EmptyState title="Hammasi taqsimlangan">
            Yangi ariza kelsa, shu yerda 10 soniya ichida paydo bo‘ladi.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 border-b border-line px-5 pb-2 text-sm">
            <input
              id="sel-all"
              type="checkbox"
              className="size-4"
              checked={all}
              onChange={() => setSel(all ? [] : leads.map((l) => l.id))}
            />
            <label htmlFor="sel-all" className="text-subtle">
              Hammasini belgilash
            </label>
          </div>
          <ul className="max-h-[520px] divide-y divide-line overflow-auto">
            {leads.map((l) => (
              <li key={l.id} className="flex items-start gap-3 px-5 py-2.5">
                <input
                  type="checkbox"
                  className="mt-1 size-4"
                  aria-label={`${l.full_name ?? 'Ismsiz'} ni belgilash`}
                  checked={sel.includes(l.id)}
                  onChange={() => setSel((s) => (s.includes(l.id) ? s.filter((x) => x !== l.id) : [...s, l.id]))}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/lid/${l.id}`} className="font-semibold hover:underline">
                      {l.full_name ?? 'Ismsiz'}
                    </Link>
                    {l.is_returning && (
                      <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-xs font-semibold text-[#92400E]">
                        Eski mijoz
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-subtle">
                    {l.phone_masked} · {l.source_name ?? '—'}
                    {l.product_interest ? ` · ${l.product_interest}` : ''}
                  </div>
                  {l.is_returning && l.prev_count ? (
                    <div className="mt-1 rounded-lg bg-muted px-2 py-1 text-xs">
                      {l.prev_count} ta oldingi lid · oxirgisi {l.prev_at ? when(l.prev_at) : '—'} ·{' '}
                      {l.prev_owner ?? 'biriktirilmagan'} · {l.prev_stage ? STAGE_LABEL[l.prev_stage] : ''}
                      {l.prev_lost ? `: ${LOST_LABEL[l.prev_lost]}` : ''}
                      {l.prev_reason ? ` (${l.prev_reason})` : ''}
                      {l.prev_total ? ` · ${money(l.prev_total)}` : ''}
                    </div>
                  ) : null}
                </div>
                <span
                  className={cx(
                    'text-xs font-semibold whitespace-nowrap',
                    l.waiting >= 30 ? 'text-danger' : 'text-subtle',
                  )}
                >
                  kutyapti {duration(l.waiting)}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
            <Select
              aria-label="Operator"
              value={op}
              onChange={(e) => setOp(e.target.value)}
              className="w-auto min-w-52 flex-1"
            >
              <option value="">Operatorni tanlang (faqat ishdagilar)</option>
              {operators.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
            <Button
              disabled={!op || sel.length === 0 || pending}
              onClick={() =>
                act(
                  () => assignLeads({ leadIds: sel, operatorId: op }),
                  `${sel.length} ta lid biriktirildi`,
                  () => {
                    setSel([]);
                  },
                )
              }
            >
              {sel.length ? `${sel.length} ta lidni biriktirish` : 'Lidlarni belgilang'}
            </Button>
          </div>
          {(error || info) && (
            <div className="px-5 pb-4">
              <Notice tone={error ? 'danger' : 'success'}>{error ?? info}</Notice>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

export function PendingOrders({ leads }: { leads: LeadRow[] }) {
  const { act, error, pending } = useAct();
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [day, setDay] = useState(localDateISO());
  const [hour, setHour] = useState('15:00');
  return (
    <Card>
      <CardTitle action={<span className="text-sm text-subtle">{leads.length} ta</span>}>
        Tasdiq kutayotgan buyurtmalar
      </CardTitle>
      {leads.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-subtle">Tasdiq kutayotgan buyurtma yo‘q.</p>
      ) : (
        <ul className="divide-y divide-line">
          {leads.map((l) => (
            <li key={l.id} className="flex flex-col gap-2 px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/lid/${l.id}`} className="font-semibold hover:underline">
                  {l.full_name}
                </Link>
                <span className="text-xs text-subtle">
                  {l.assignee_name} · {l.ord_number} · {l.closed_at ? when(l.closed_at) : ''}
                </span>
                <b className="ml-auto">{money(l.order_total)}</b>
              </div>
              <div className="text-xs text-subtle">
                {l.items_label} · {l.region_name}, {l.district_name}, {l.street_address}
              </div>
              {rejecting === l.id ? (
                <form
                  className="flex flex-col gap-2 rounded-xl bg-muted p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    act(
                      () =>
                        reviewOrder({
                          leadId: l.id,
                          decision: 'reject',
                          reason,
                          dueAt: fromLocal(day, hour).toISOString(),
                          version: l.version,
                        }),
                      undefined,
                      () => {
                        setRejecting(null);
                        setReason('');
                      },
                    );
                  }}
                >
                  <Input
                    aria-label="Qaytarish sababi"
                    placeholder="Sabab (majburiy)"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Input
                      type="date"
                      aria-label="Qayta qo‘ng‘iroq kuni"
                      value={day}
                      min={localDateISO()}
                      onChange={(e) => setDay(e.target.value)}
                      className="w-auto"
                    />
                    <Input
                      type="time"
                      aria-label="Soat"
                      value={hour}
                      onChange={(e) => setHour(e.target.value)}
                      className="w-auto"
                      step={900}
                    />
                    <Button type="submit" size="sm" disabled={reason.trim().length < 3 || pending}>
                      Operatorga qaytarish
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setRejecting(null)}>
                      Bekor qilish
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="success"
                    disabled={pending}
                    onClick={() => act(() => reviewOrder({ leadId: l.id, decision: 'confirm', version: l.version }))}
                  >
                    Tasdiqlash
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setRejecting(l.id)}>
                    Qaytarish
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <div className="px-5 pb-4">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
    </Card>
  );
}

const REASON_LABEL = {
  overdue: '3 kundan ko‘p kechikdi',
  red: 'Keyingi qadam yo‘q',
  waiting: 'taqsimlanmagan',
} as const;

export function AttentionList({ items, operators }: { items: Attention[]; operators: { id: string; name: string }[] }) {
  const { act, error, info, pending } = useAct();
  const [moving, setMoving] = useState<string | null>(null);
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  return (
    <Card>
      <CardTitle action={<span className="text-sm text-subtle">{items.length} ta</span>}>Diqqat talab qiladi</CardTitle>
      {items.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-subtle">Hammasi joyida.</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((a) => (
            <li key={a.id} className="flex flex-col gap-2 px-5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cx(
                    'rounded-full px-2 py-0.5 text-xs font-semibold',
                    a.reason === 'waiting' ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-[#FEE2E2] text-[#991B1B]',
                  )}
                >
                  {a.reason === 'waiting' ? `${duration(a.waiting)} kutyapti` : REASON_LABEL[a.reason]}
                </span>
                <Link href={`/lid/${a.id}`} className="font-semibold hover:underline">
                  {a.full_name ?? 'Ismsiz'}
                </Link>
                <span className="text-xs text-subtle">
                  {a.phone_masked} · {a.assignee_name ?? 'biriktirilmagan'}
                  {a.next_task_at ? ` · ${when(a.next_task_at)}` : ''}
                </span>
                {a.assigned_to && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="ml-auto"
                    onClick={() => setMoving(moving === a.id ? null : a.id)}
                  >
                    O‘tkazish
                  </Button>
                )}
              </div>
              {moving === a.id && (
                <form
                  className="flex flex-wrap gap-2 rounded-xl bg-muted p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    act(
                      () => reassignLeads({ leadIds: [a.id], toId: to, reason }),
                      'Lid o‘tkazildi',
                      () => {
                        setMoving(null);
                        setReason('');
                      },
                    );
                  }}
                >
                  <Select aria-label="Kimga" value={to} onChange={(e) => setTo(e.target.value)} className="w-auto">
                    <option value="">Kimga</option>
                    {operators
                      .filter((o) => o.id !== a.assigned_to)
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                  </Select>
                  <Input
                    aria-label="Sabab"
                    placeholder="Sabab (majburiy)"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="min-w-48 flex-1"
                  />
                  <Button type="submit" size="sm" disabled={!to || reason.trim().length < 3 || pending}>
                    O‘tkazish
                  </Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {(error || info) && (
        <div className="px-5 pb-4">
          <Notice tone={error ? 'danger' : 'success'}>{error ?? info}</Notice>
        </div>
      )}
    </Card>
  );
}

/** "Operator ketdi" (spec 6.5): move all open leads of one operator at once. */
export function OperatorLeft({ operators }: { operators: { id: string; name: string; working: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('Operator ishdan ketdi');
  const { act, error, info, pending } = useAct();
  if (!open)
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Operator ketdi
      </Button>
    );
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        act(
          () => reassignAllOpen({ fromId: from, toId: to, reason }),
          'Ochiq lidlar o‘tkazildi',
          () => setOpen(false),
        );
      }}
    >
      <Select aria-label="Kimdan" value={from} onChange={(e) => setFrom(e.target.value)} className="w-auto">
        <option value="">Kimdan</option>
        {operators.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
      <Select aria-label="Kimga" value={to} onChange={(e) => setTo(e.target.value)} className="w-auto">
        <option value="">Kimga (ishdagilar)</option>
        {operators
          .filter((o) => o.working && o.id !== from)
          .map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
      </Select>
      <Input aria-label="Sabab" value={reason} onChange={(e) => setReason(e.target.value)} className="w-48" />
      <Button type="submit" size="sm" disabled={!from || !to || pending}>
        Hammasini o‘tkazish
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
        Bekor qilish
      </Button>
      {(error || info) && (
        <span className={cx('text-xs', error ? 'text-danger' : 'text-success')}>{error ?? info}</span>
      )}
    </form>
  );
}
