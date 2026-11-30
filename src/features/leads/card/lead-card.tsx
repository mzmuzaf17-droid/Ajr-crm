'use client';
import { ArrowLeft, ChevronLeft, ChevronRight, Phone } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, useTransition } from 'react';
import { Avatar, Button, Card, Input, Notice, Select, cx } from '@/components/ui';
import type { ActionResult } from '@/lib/action';
import { formatPhone } from '@/lib/phone';
import { money, when } from '@/lib/format';
import { LOST_LABEL, ROLE_LABEL, type PriceKind, type Stage, type TaskKind } from '@/lib/labels';
import { lockLead, logCallAttempt, unlockLead, updateLeadFields } from '../actions';
import { StageChip } from '../lead-chip';
import type { LeadRow, LeadTag } from '../types';
import { Cart } from './cart';
import { PinnedNote } from './pinned-note';
import { ScriptPanel } from './script-panel';
import { UndoBar } from './undo-bar';
import { TagEditor } from './tag-editor';
import { StageBar } from './stage-bar';
import { Timeline } from './timeline';

export interface CardData {
  lead: LeadRow;
  fullPhone: string | null;
  formAnswers: Record<string, unknown> | null;
  customerName: string | null;
  items: {
    product_id: string;
    qty: number;
    price_kind: PriceKind;
    unit_price: number;
    name: string;
    color: string;
    min_price: number;
  }[];
  products: {
    id: string;
    name: string;
    color: string;
    list_price: number;
    price_lead: number;
    price_standard: number;
    price_base: number;
    min_price: number;
  }[];
  reasons: { id: string; name: string; requires_note: boolean }[];
  regions: { id: string; name: string }[];
  districts: { id: string; region_id: string; name: string }[];
  timeline: {
    type: 'event' | 'message';
    id: string;
    kind: string;
    data: Record<string, unknown>;
    created_at: Date;
    actor_id: string | null;
    actor_name: string | null;
    body: string | null;
    mentions: string[];
  }[];
  tasks: {
    id: string;
    kind: TaskKind;
    due_at: Date;
    note: string | null;
    assignee_id: string;
    assignee_name: string | null;
  }[];
  previous: {
    id: string;
    created_at: Date;
    stage: string;
    lost_kind: string | null;
    order_total: number | null;
    assignee_name: string | null;
    room_name: string | null;
    can_open: boolean;
  }[];
  staff: { id: string; full_name: string; role: string; shift: string | null }[];
  apps: { received_at: Date; source_name: string | null; dedup_result: string }[];
  shifts: Record<string, { start: string; end: string }>;
  ordPattern: string;
  me: { id: string; role: 'operator' | 'manager' | 'director' | 'admin'; name: string };
  navIndex: number;
  navTotal: number;
  /** Operator list query the card was opened from (AC-102); kept on ‹ › and the back link. */
  navFrom: string | null;
  allTags: LeadTag[];
  script: { id: string; title: string; body: string }[];
  prevId: string | null;
  nextLead: { id: string; full_name: string | null; next_task_at: Date | null } | null;
  openPanel: 'callback' | 'ordered' | 'lost' | 'reopen' | null;
}

interface Ctx {
  data: CardData;
  readonly: boolean;
  canEditFields: boolean;
  isManager: boolean;
  act: (fn: () => Promise<ActionResult<unknown>>, onOk?: () => void) => void;
  pending: boolean;
  error: string | null;
  setError: (e: string | null) => void;
}

const CardCtx = createContext<Ctx | null>(null);
export const useCard = () => useContext(CardCtx)!;

export function LeadCard({ data }: { data: CardData }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [lock, setLock] = useState<{ ok: boolean; holder?: string } | null>(null);
  const l = data.lead;
  const isManager = data.me.role === 'manager' || data.me.role === 'admin';
  const confirmedLock = l.order_review === 'confirmed' && data.me.role !== 'admin';
  const lockedByOther = lock !== null && !lock.ok;
  const readonly = data.me.role === 'director' || confirmedLock || (lockedByOther && data.me.role === 'operator');
  const canEditFields = !readonly && l.stage !== 'lost' && l.order_review !== 'pending';

  // Soft lock (spec 6.9): take it on open, renew every 60 s, release on leave.
  useEffect(() => {
    if (data.me.role === 'director') return;
    let alive = true;
    const take = async () => {
      const r = await lockLead(l.id);
      if (alive && r.ok && r.data) setLock(r.data);
    };
    void take();
    const t = setInterval(() => void take(), 60_000);
    return () => {
      alive = false;
      clearInterval(t);
      void unlockLead(l.id);
    };
  }, [l.id, data.me.role]);

  const act: Ctx['act'] = (fn, onOk) => {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) {
        setError(r.error);
        if (r.code === 'VERSION_CONFLICT') router.refresh();
        return;
      }
      onOk?.();
      router.refresh();
    });
  };

  return (
    <CardCtx.Provider value={{ data, readonly, canEditFields, isManager, act, pending, error, setError }}>
      <div className="flex flex-col gap-4">
        <TopBar />
        {lockedByOther && (
          <Notice tone="warn">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                <b>{lock?.holder ?? 'Boshqa xodim'}</b> hozir shu kartochkada ishlayapti. O‘zgartirish tugmalari
                o‘chirilgan.
              </span>
              {isManager && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const r = await lockLead(l.id, true);
                    if (r.ok && r.data) setLock(r.data);
                  }}
                >
                  Baribir ochish
                </Button>
              )}
            </div>
          </Notice>
        )}
        {confirmedLock && (
          <Notice tone="success">
            Buyurtma tasdiqlangan: lidni endi faqat admin (keyin logistika) o‘zgartira oladi.
          </Notice>
        )}
        {l.phone_invalid && (
          <Notice tone="danger">
            Formadagi telefon raqami noto‘g‘ri. Mijozga boshqa yo‘l bilan bog‘laning yoki raqamni aniqlang.
          </Notice>
        )}
        {error && (
          <div role="alert">
            <Notice tone="danger">{error}</Notice>
          </div>
        )}
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]">
          <div className="flex flex-col gap-4">
            <CustomerCard />
            <ScriptPanel />
            <InfoCard />
            <Cart />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <StageBar />
            <PinnedNote />
            <Timeline />
            <UndoBar />
          </div>
        </div>
      </div>
    </CardCtx.Provider>
  );
}

function TopBar() {
  const { data } = useCard();
  const from = data.navFrom ? `?from=${encodeURIComponent(data.navFrom)}` : '';
  const back =
    data.me.role === 'operator' ? (data.navFrom ? `/mijozlar?${data.navFrom}` : '/mijozlar') : data.me.role === 'manager' ? '/xona' : '/lidlar';
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link href={back} className="inline-flex items-center gap-1 text-sm font-semibold text-primary-strong">
        <ArrowLeft size={16} aria-hidden="true" /> {data.me.role === 'operator' ? 'Mijozlarim' : 'Orqaga'}
      </Link>
      {data.navTotal > 0 && (
        <div className="flex items-center gap-1 rounded-xl border border-line bg-card px-1">
          {data.prevId ? (
            <Link
              href={`/lid/${data.prevId}${from}`}
              className="flex size-9 items-center justify-center rounded-lg hover:bg-muted"
              aria-label="Oldingi lid"
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </Link>
          ) : (
            <span className="flex size-9 items-center justify-center text-subtle/40" aria-hidden="true">
              <ChevronLeft size={18} />
            </span>
          )}
          <span className="px-1 text-sm font-semibold tabular-nums">
            {data.navIndex >= 0 ? data.navIndex + 1 : '–'} / {data.navTotal}
          </span>
          {data.nextLead ? (
            <Link
              href={`/lid/${data.nextLead.id}${from}`}
              className="flex size-9 items-center justify-center rounded-lg hover:bg-muted"
              aria-label="Keyingi lid"
            >
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          ) : (
            <span className="flex size-9 items-center justify-center text-subtle/40" aria-hidden="true">
              <ChevronRight size={18} />
            </span>
          )}
        </div>
      )}
      {data.nextLead && (
        <span className="text-sm text-subtle">
          Keyingi: <b className="text-fg">{data.nextLead.full_name ?? 'Ismsiz'}</b>
          {data.nextLead.next_task_at ? ` · ${when(data.nextLead.next_task_at)}` : ''}
        </span>
      )}
    </div>
  );
}

function CustomerCard() {
  const { data, readonly, act } = useCard();
  const l = data.lead;
  const lastCall = data.timeline.filter((t) => t.kind === 'call_attempt').at(-1);
  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-sidebar p-5 text-white">
      <div className="flex items-center gap-3">
        <Avatar name={l.full_name ?? data.customerName} size={52} />
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold">{l.full_name ?? data.customerName ?? 'Ismsiz'}</h1>
          <p className="text-sm text-sidebar-fg">{data.fullPhone ? formatPhone(data.fullPhone) : l.phone_masked}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <StageChip stage={l.stage} lostLabel={l.lost_kind ? LOST_LABEL[l.lost_kind] : null} />
        {l.is_returning && (
          <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 font-semibold text-[#92400E]">Eski mijoz</span>
        )}
      </div>
      <TagEditor />
      <p className="text-sm text-sidebar-fg">Mas’ul: {l.assignee_name ?? 'biriktirilmagan'}</p>
      {data.fullPhone && !readonly && l.assigned_to ? (
        <a
          href={`callto:${data.fullPhone}`}
          onClick={() => act(() => logCallAttempt(l.id))}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-bold text-white hover:bg-primary-hover"
        >
          <Phone size={18} aria-hidden="true" /> Qo‘ng‘iroq qilish
        </a>
      ) : (
        <p className="rounded-xl bg-white/10 px-3 py-2 text-xs text-sidebar-fg">
          {readonly
            ? 'Faqat ko‘rish rejimi'
            : !l.assigned_to
              ? 'Qo‘ng‘iroq uchun lid operatorga biriktirilishi kerak'
              : 'Raqam noto‘g‘ri'}
        </p>
      )}
      <p className="text-xs text-sidebar-fg" data-testid="attempts">
        {l.attempts_count} ta qo‘ng‘iroq{lastCall ? ` · oxirgisi ${when(lastCall.created_at)}` : ''}
      </p>
    </section>
  );
}

function InfoCard() {
  const { data, canEditFields, act } = useCard();
  const l = data.lead;
  const [edit, setEdit] = useState<string | null>(null);
  const [region, setRegion] = useState(l.region_id ?? '');
  const save = (fields: Record<string, string | null>) =>
    act(
      () => updateLeadFields({ leadId: l.id, fields, version: l.version }),
      () => setEdit(null),
    );

  const textField = (
    key: 'full_name' | 'street_address' | 'landmark' | 'ord_number' | 'product_interest',
    label: string,
    value: string | null,
    warn = false,
  ) => (
    <div className="flex flex-col gap-0.5 py-2">
      <dt className="text-xs text-subtle">{label}</dt>
      {edit === key ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save({ [key]: String(new FormData(e.currentTarget).get('v') ?? '') });
          }}
        >
          <Input
            name="v"
            defaultValue={value ?? ''}
            autoFocus
            aria-label={label}
            onKeyDown={(e) => e.key === 'Escape' && setEdit(null)}
          />
          <Button type="submit" size="sm">
            Saqlash
          </Button>
        </form>
      ) : (
        <dd>
          <button
            type="button"
            disabled={!canEditFields}
            onClick={() => setEdit(key)}
            className={cx(
              'w-full rounded-md text-left text-sm font-semibold enabled:hover:bg-muted',
              !value && warn && 'text-warning',
            )}
          >
            {value || (warn ? 'Kiritilmagan' : '—')}
          </button>
        </dd>
      )}
    </div>
  );

  return (
    <Card className="px-5 py-3">
      <h2 className="pt-1 text-[15px] font-bold">Ma’lumotlar</h2>
      <dl className="divide-y divide-line">
        {textField('full_name', 'Ism', l.full_name, true)}
        <div className="flex flex-col gap-0.5 py-2">
          <dt className="text-xs text-subtle">Viloyat, tuman</dt>
          {edit === 'region' ? (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                save({
                  region_id: String(f.get('region') || '') || null,
                  district_id: String(f.get('district') || '') || null,
                });
              }}
            >
              <Select name="region" value={region} onChange={(e) => setRegion(e.target.value)} aria-label="Viloyat">
                <option value="">Viloyat</option>
                {data.regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
              <Select name="district" defaultValue={l.district_id ?? ''} aria-label="Tuman" key={region}>
                <option value="">Tuman</option>
                {data.districts
                  .filter((d) => d.region_id === region)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </Select>
              <div className="flex gap-2">
                <Button type="submit" size="sm">
                  Saqlash
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>
                  Bekor qilish
                </Button>
              </div>
            </form>
          ) : (
            <dd>
              <button
                type="button"
                disabled={!canEditFields}
                onClick={() => setEdit('region')}
                className={cx(
                  'w-full rounded-md text-left text-sm font-semibold enabled:hover:bg-muted',
                  !l.region_id && 'text-warning',
                )}
              >
                {l.region_name ? `${l.region_name}${l.district_name ? `, ${l.district_name}` : ''}` : 'Kiritilmagan'}
              </button>
            </dd>
          )}
        </div>
        {textField('street_address', 'Ko‘cha, uy', l.street_address, true)}
        {textField('landmark', 'Mo‘ljal', l.landmark)}
        {textField('product_interest', 'Qiziqqan mahsulot', l.product_interest)}
        {textField('ord_number', 'Buyurtma raqami (ORD)', l.ord_number)}
        <div className="py-2">
          <dt className="text-xs text-subtle">Manba</dt>
          <dd className="text-sm font-semibold">{l.source_name ?? '—'}</dd>
        </div>
        <div className="py-2">
          <dt className="text-xs text-subtle">Lid keldi</dt>
          <dd className="text-sm font-semibold">{when(l.created_at)}</dd>
        </div>
        {data.formAnswers && Object.keys(data.formAnswers).length > 0 && (
          <div className="py-2">
            <dt className="text-xs text-subtle">Formadagi javob</dt>
            <dd>
              <ul className="text-sm">
                {Object.entries(data.formAnswers).map(([k, v]) => (
                  <li key={k}>
                    <span className="text-subtle">{k}:</span> {String(v)}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {data.apps.length > 1 && (
          <div className="py-2">
            <dt className="text-xs text-subtle">Arizalar</dt>
            <dd className="text-sm">
              {data.apps.map((a, i) => (
                <div key={i}>
                  {when(a.received_at)} · {a.source_name ?? '—'}
                </div>
              ))}
            </dd>
          </div>
        )}
        <div className="py-2">
          <dt className="text-xs text-subtle">Oldingi murojaatlar</dt>
          <dd className="text-sm">
            {data.previous.length === 0 ? (
              '—'
            ) : (
              <ul className="flex flex-col gap-1">
                {data.previous.map((p) => (
                  <li key={p.id}>
                    {p.can_open ? (
                      <Link href={`/lid/${p.id}`} className="font-semibold text-primary-strong hover:underline">
                        {when(p.created_at)}
                      </Link>
                    ) : (
                      <span className="font-semibold">{when(p.created_at)}</span>
                    )}{' '}
                    · {p.assignee_name ?? 'biriktirilmagan'} · <StageChip stage={p.stage as Stage} />
                    {p.order_total ? ` · ${money(p.order_total)}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
      </dl>
    </Card>
  );
}

export function roleName(role: string) {
  return ROLE_LABEL[role as keyof typeof ROLE_LABEL] ?? role;
}
