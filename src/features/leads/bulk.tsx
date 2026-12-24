'use client';
import { useRouter } from 'next/navigation';
import { createContext, use, useState, useTransition } from 'react';
import { Button } from '@/components/ui';
import { assignLeads } from '@/features/room/actions';
import { INVALID_REASONS, REASON_LABEL, REFUSE_REASONS, type LostReason } from '@/lib/labels';
import { closeLeads } from './actions';

interface Ctx {
  ids: string[];
  selected: Set<string>;
  toggle: (id: string) => void;
  setAll: (on: boolean) => void;
}
const BulkCtx = createContext<Ctx | null>(null);

/** "Tanlash" mode on the list: row checkboxes + a bar to give leads to an operator or close them. */
export function BulkProvider({
  ids,
  operators,
  children,
}: {
  ids: string[];
  /** ROP / admin only */
  operators?: { id: string; name: string }[];
  children: React.ReactNode;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [done, setDone] = useState<string | null>(null);
  const ctx: Ctx = {
    ids,
    selected,
    toggle: (id) =>
      setSelected((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
    setAll: (on) => setSelected(on ? new Set(ids) : new Set()),
  };
  return (
    <BulkCtx value={ctx}>
      {children}
      {selected.size > 0 ? (
        <BulkBar
          ids={[...selected]}
          operators={operators}
          onCancel={() => setSelected(new Set())}
          onDone={(text) => {
            setDone(text);
            setSelected(new Set());
          }}
        />
      ) : (
        done && (
          <p role="status" className="text-sm font-semibold text-success">
            {done}
          </p>
        )
      )}
    </BulkCtx>
  );
}

export function RowCheck({ id, name }: { id: string; name: string }) {
  const c = use(BulkCtx);
  if (!c) return null;
  return (
    <input
      type="checkbox"
      aria-label={`Tanlash: ${name}`}
      checked={c.selected.has(id)}
      onChange={() => c.toggle(id)}
      className="size-4 accent-[var(--primary)]"
    />
  );
}

export function AllCheck() {
  const c = use(BulkCtx);
  if (!c) return null;
  const all = c.ids.length > 0 && c.selected.size === c.ids.length;
  return (
    <input
      type="checkbox"
      aria-label="Sahifadagi hammasini tanlash"
      checked={all}
      onChange={() => c.setAll(!all)}
      className="size-4 accent-[var(--primary)]"
    />
  );
}

const CLOSE_OPTIONS: { value: string; label: string }[] = [
  ...REFUSE_REASONS.filter((r) => r !== 'other').map((r) => ({
    value: `refused:${r}`,
    label: `Atkaz — ${REASON_LABEL[r]}`,
  })),
  ...INVALID_REASONS.map((r) => ({ value: `invalid:${r}`, label: `Spam — ${REASON_LABEL[r]}` })),
];

function BulkBar({
  ids,
  operators,
  onDone,
  onCancel,
}: {
  ids: string[];
  operators?: { id: string; name: string }[];
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [close, setClose] = useState('');
  const [confirm, setConfirm] = useState(false);

  const finish = (r: { ok: true; data?: number } | { ok: false; error: string }, text: (n: number) => string) => {
    if (!r.ok) return setError(r.error);
    onDone(text(r.data ?? ids.length));
    router.refresh();
  };

  return (
    <div
      role="region"
      aria-label="Tanlangan lidlar"
      className="sticky bottom-[calc(var(--page-end,0px)+0.75rem)] z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-primary/50 bg-card p-3 shadow-2xl"
    >
      <b className="mr-1 text-sm">{ids.length} ta tanlandi</b>
      {operators && (
        <select
          aria-label="Operatorga berish"
          defaultValue=""
          disabled={pending}
          className="min-h-10 rounded-xl border border-line bg-card px-3 text-sm"
          onChange={(e) => {
            const op = e.target.value;
            if (!op) return;
            const name = operators.find((o) => o.id === op)?.name ?? '';
            start(async () => finish(await assignLeads(ids, op), (n) => `${n} ta lid ${name}ga berildi`));
          }}
        >
          <option value="">Operatorga berish…</option>
          {operators.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}
      <select
        aria-label="Yopish sababi"
        value={close}
        disabled={pending}
        onChange={(e) => {
          setClose(e.target.value);
          setConfirm(false);
        }}
        className="min-h-10 rounded-xl border border-line bg-card px-3 text-sm"
      >
        <option value="">Yopish…</option>
        {CLOSE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {close &&
        (confirm ? (
          <Button
            variant="danger"
            disabled={pending}
            onClick={() => {
              const [stage, reason] = close.split(':') as ['refused' | 'invalid', LostReason];
              start(async () => finish(await closeLeads({ ids, stage, reason }), (n) => `${n} ta lid yopildi`));
            }}
          >
            Ha, {ids.length} ta lidni yopish
          </Button>
        ) : (
          <Button variant="outline" onClick={() => setConfirm(true)}>
            {ids.length} ta lidni yopish
          </Button>
        ))}
      <span className="flex-1" />
      {error && (
        <span role="alert" className="text-sm font-semibold text-danger">
          {error}
        </span>
      )}
      <Button variant="ghost" onClick={onCancel}>
        Bekor qilish
      </Button>
    </div>
  );
}
