'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button, Card, EmptyState, Input, Notice, Select } from '@/components/ui';
import { reopenToOperator } from '@/features/leads/actions';
import { when } from '@/lib/format';
import { LOST_LABEL, type LostKind } from '@/lib/labels';

export interface PoolLead {
  id: string;
  full_name: string | null;
  phone_masked: string;
  lost_kind: LostKind;
  refuse_reason_name: string | null;
  lost_note: string | null;
  assignee_name: string | null;
  closed_at: Date | null;
  source_name: string | null;
}

/** Select lost leads and give them to an operator again (AC-142). */
export function PoolTable({ leads, operators }: { leads: PoolLead[]; operators: { id: string; full_name: string; working: boolean }[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>([]);
  const [operator, setOperator] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ tone: 'danger' | 'success'; text: string } | null>(null);
  const [pending, start] = useTransition();
  // Keep the confirmation when the last lead has just been given away.
  if (leads.length === 0)
    return (
      <div className="flex flex-col gap-3">
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <EmptyState title="Bu filtr bo‘yicha yo‘qotilgan lid yo‘q" />
      </div>
    );
  const all = picked.length === leads.length;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-3">
        <span className="text-sm font-semibold">{picked.length} ta tanlandi</span>
        <div className="flex flex-col gap-1">
          <label htmlFor="pool-operator" className="text-xs font-semibold text-subtle">
            Operator
          </label>
          <Select id="pool-operator" value={operator} onChange={(e) => setOperator(e.target.value)} className="w-56">
            <option value="">Operatorni tanlang</option>
            {operators.map((o) => (
              <option key={o.id} value={o.id} disabled={!o.working}>
                {o.full_name}
                {o.working ? '' : ' (kun yopilgan)'}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex min-w-64 flex-1 flex-col gap-1">
          <label htmlFor="pool-note" className="text-xs font-semibold text-subtle">
            Sabab (tarixga yoziladi)
          </label>
          <Input id="pool-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Masalan: aksiya boshlandi, qayta taklif qilamiz" maxLength={300} />
        </div>
        <Button
          disabled={pending || picked.length === 0 || !operator || note.trim().length < 3}
          onClick={() =>
            start(async () => {
              setMsg(null);
              const r = await reopenToOperator({ leadIds: picked, operatorId: operator, note });
              if (!r.ok) return setMsg({ tone: 'danger', text: r.error });
              setMsg({ tone: 'success', text: `${picked.length} ta lid qayta ochildi va operatorga berildi` });
              setPicked([]);
              router.refresh();
            })
          }
        >
          Qayta ishlashga berish
        </Button>
      </div>
      {msg && (
        <div className="px-5 pt-3">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm" data-testid="pool">
          <thead className="bg-muted text-left text-xs text-subtle">
            <tr>
              <th className="w-10 px-5 py-2">
                <input type="checkbox" aria-label="Hammasini tanlash" checked={all} onChange={() => setPicked(all ? [] : leads.map((l) => l.id))} className="size-4" />
              </th>
              {['Mijoz', 'Telefon', 'Sabab', 'Izoh', 'Avvalgi mas’ul', 'Manba', 'Yo‘qotilgan'].map((h) => (
                <th key={h} className="px-3 py-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {leads.map((l) => (
              <tr key={l.id} className="hover:bg-muted">
                <td className="px-5 py-2">
                  <input type="checkbox" aria-label={`${l.full_name ?? 'Ismsiz'} ni tanlash`} checked={picked.includes(l.id)} onChange={() => toggle(l.id)} className="size-4" />
                </td>
                <td className="px-3 py-2">
                  <Link href={`/lid/${l.id}`} className="font-semibold hover:underline">
                    {l.full_name ?? 'Ismsiz'}
                  </Link>
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-subtle">{l.phone_masked}</td>
                <td className="px-3 py-2">{l.lost_kind === 'refused' ? (l.refuse_reason_name ?? 'Sababsiz') : LOST_LABEL[l.lost_kind]}</td>
                <td className="max-w-56 truncate px-3 py-2 text-subtle" title={l.lost_note ?? ''}>
                  {l.lost_note ?? '—'}
                </td>
                <td className="px-3 py-2">{l.assignee_name ?? '—'}</td>
                <td className="px-3 py-2 text-subtle">{l.source_name ?? '—'}</td>
                <td className="px-3 py-2 whitespace-nowrap text-subtle">{l.closed_at ? when(l.closed_at) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
