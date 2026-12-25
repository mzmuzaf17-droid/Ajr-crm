'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Badge, Button, Card, CardTitle, EmptyState, Field, Input } from '@/components/ui';
import {
  dismissApplication,
  fixApplication,
  type FailedApplication,
  type FailReason,
} from '@/features/inbound/actions';
import { number, when } from '@/lib/format';

const REASON: Record<FailReason, string> = {
  no_phone: 'Telefon topilmadi',
  empty_phone: 'Telefon bo‘sh keldi',
  bad_phone: 'Telefon noto‘g‘ri',
  error: 'CRM xatosi',
};

interface Done {
  text: string;
  lead: string | null;
}

export function FailedList({ rows, total, now }: { rows: FailedApplication[]; total: number; now: Date }) {
  const [done, setDone] = useState<Done | null>(null);
  return (
    <Card>
      <CardTitle action={total > 0 && <span className="text-sm text-subtle">{number(total)} ta</span>}>
        Lid ochilmagan arizalar
      </CardTitle>
      <div className="flex flex-col gap-3 px-5 pb-5">
        {/* Always there: a screen reader reads the text that appears in it. */}
        <div role="status">
          {done && (
            <p className="rounded-xl bg-success-soft px-3 py-2 text-sm font-semibold break-words text-success-strong">
              {done.text}{' '}
              {done.lead && (
                <Link href={`/lid/${done.lead}`} className="underline underline-offset-2">
                  Kartani ochish
                </Link>
              )}
            </p>
          )}
        </div>
        {/* keep_application stops at 1000 open ones of a source. */}
        {total >= 1000 && (
          <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-strong">
            Ochiq arizalar juda ko‘p: yangilari saqlanmay qolishi mumkin. Keraksizlarini yoping, begona arizalar
            kelayotgan bo‘lsa, admin Sozlamalarda manba tokenini yangilasin.
          </p>
        )}
        {rows.length === 0 ? (
          <EmptyState title="Hamma ariza lidga aylangan">
            Telefoni yo‘q yoki noto‘g‘ri kelgan ariza shu yerda chiqadi.
          </EmptyState>
        ) : (
          <>
            <p className="text-sm text-subtle">Telefonni to‘g‘rilab, lid oching: mijoz qo‘ng‘iroq kutmoqda.</p>
            <ul className="flex flex-col divide-y divide-line border-y border-line">
              {rows.map((r) => (
                <Row key={r.id} row={r} now={now} onDone={setDone} />
              ))}
            </ul>
            {total > rows.length && (
              <p className="text-sm text-subtle">
                Oxirgi {number(rows.length)} tasi ko‘rinib turibdi, jami {number(total)} ta.
              </p>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

function Row({ row, now, onDone }: { row: FailedApplication; now: Date; onDone: (d: Done | null) => void }) {
  const router = useRouter();
  const [name, setName] = useState(row.full_name ?? '');
  const [phone, setPhone] = useState(row.phone ?? row.phones[0]?.value ?? '');
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  const about = [row.product, row.region, row.address].filter(Boolean).join(' · ');

  return (
    <li className="grid gap-3 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-6">
      <div className="flex min-w-0 flex-col gap-1.5 text-sm">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Badge className="bg-danger-soft text-danger-strong">{REASON[row.reason]}</Badge>
          <span className="font-semibold break-words">{row.source}</span>
          <span className="text-subtle">
            {when(row.last_at, now)}
            {row.times > 1 && `, ${number(row.times)} marta kelgan`}
          </span>
        </div>
        {about && <p className="break-words">{about}</p>}
        {row.note && <p className="break-words whitespace-pre-line">{row.note}</p>}
        {row.phones.length > 0 && (
          <p className="break-words">
            Topilgan raqam:{' '}
            {row.phones.map((p, i) => (
              <span key={i}>
                {i > 0 && ', '}
                <span className="font-semibold whitespace-nowrap">{p.value}</span> ({p.field})
              </span>
            ))}
          </p>
        )}
        {row.reason === 'no_phone' && row.fields.length > 0 && (
          <p className="text-xs break-words text-subtle">
            {row.fields.includes('update_id')
              ? 'Telegram botga matn qilib yozilgan.'
              : `Kelgan maydonlar: ${row.fields.join(', ')}. Formada telefon maydonini “phone” deb nomlang.`}
          </p>
        )}
      </div>
      <form
        className="flex min-w-0 flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          onDone(null);
          start(async () => {
            const r = await fixApplication(row.id, phone, name);
            if (!r.ok) return setError(r.error);
            const { id, duplicate } = r.data!;
            onDone({
              text: !duplicate
                ? `Lid ochildi: ${name.trim() || 'Ismsiz'}.`
                : id
                  ? 'Bu mijozning ochiq kartasi bor, ariza o‘sha kartaga yozildi.'
                  : 'Bu mijozning kartasi avvaldan bor, yangi lid ochilmadi.',
              lead: id,
            });
            router.refresh();
          });
        }}
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label="Ism" htmlFor={`name-${row.id}`}>
            <Input id={`name-${row.id}`} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Telefon" htmlFor={`phone-${row.id}`}>
            <Input
              id={`phone-${row.id}`}
              type="tel"
              inputMode="tel"
              value={phone}
              maxLength={60}
              placeholder="+998 90 123 45 67"
              aria-invalid={!!error}
              aria-describedby={error ? `error-${row.id}` : undefined}
              onChange={(e) => {
                setPhone(e.target.value);
                setError(null);
              }}
            />
          </Field>
        </div>
        {error && (
          <p id={`error-${row.id}`} role="alert" className="text-xs font-semibold text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={pending || !phone.trim()}>
            {pending && !sure ? 'Ochilmoqda…' : 'Lid ochish'}
          </Button>
          {sure ? (
            <>
              <Button
                variant="danger"
                disabled={pending}
                onClick={() => {
                  setError(null);
                  onDone(null);
                  start(async () => {
                    const r = await dismissApplication(row.id);
                    if (!r.ok) return setError(r.error);
                    onDone({ text: 'Ariza ro‘yxatdan olindi.', lead: null });
                    router.refresh();
                  });
                }}
              >
                Ha, o‘chirilsin
              </Button>
              <Button variant="ghost" disabled={pending} onClick={() => setSure(false)}>
                Qolsin
              </Button>
            </>
          ) : (
            <Button variant="ghost" disabled={pending} onClick={() => setSure(true)}>
              Keraksiz
            </Button>
          )}
        </div>
      </form>
    </li>
  );
}
