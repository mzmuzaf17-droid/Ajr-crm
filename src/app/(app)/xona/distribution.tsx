'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button, Card, CardTitle, cx, Field, Input } from '@/components/ui';
import { setDistribution, setOperatorOff, type Distribution, type DistributionMode } from '@/features/room/actions';
import { date, groupDigits, localDateISO, money, number } from '@/lib/format';

const MODES: { id: DistributionMode; label: string; text: string }[] = [
  { id: 'manual', label: 'Qo‘lda', text: 'Yangi lid “Biriktirilmagan”da turadi, uni ROP beradi.' },
  { id: 'auto', label: 'Avtomatik', text: 'Yangi lid bugun eng kam lid olgan operatorga darhol o‘tadi.' },
  {
    id: 'quota',
    label: 'Samaradorlikka qarab',
    text: 'Operator bir necha lid oladi. Zakazlari belgilangan summaga yetsa, yana shuncha oladi.',
  },
];

/** 18.4: how new leads of the room are given out. The numbers on the right are the ones the rule itself uses. */
export function DistributionCard({ roomId, data }: { roomId: string; data: Distribution }) {
  const router = useRouter();
  const [mode, setMode] = useState(data.mode);
  const [leads, setLeads] = useState(String(data.leads));
  const [sum, setSum] = useState(groupDigits(String(data.sum)));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const n = Number(leads.replace(/\D/g, '')) || 0;
  const s = Number(sum.replace(/\D/g, '')) || 0;
  const changed = !data.chosen || mode !== data.mode || (mode === 'quota' && (n !== data.leads || s !== data.sum));
  // Leads that already wait are not touched when the way changes.
  const stay = mode !== 'manual' && (mode !== data.mode || !data.chosen) ? data.waiting : 0;

  return (
    <Card>
      <CardTitle>Yangi lidlarni taqsimlash</CardTitle>
      <div className="grid gap-5 px-5 pb-5 lg:grid-cols-2">
        <form
          className="flex min-w-0 flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              // Numbers that are not on the screen stay as they were.
              const r = await setDistribution(
                roomId,
                mode,
                mode === 'quota' ? n : data.leads,
                mode === 'quota' ? s : data.sum,
              );
              setMsg(
                r.ok
                  ? { ok: true, text: r.data ? `Saqlandi. Kutib turgan ${number(r.data)} ta lid berildi` : 'Saqlandi' }
                  : { ok: false, text: r.error },
              );
              if (r.ok) router.refresh();
            });
          }}
        >
          <fieldset className="flex flex-col gap-1">
            <legend className="sr-only">Taqsimlash usuli</legend>
            {MODES.map((m) => (
              <label
                key={m.id}
                className={cx(
                  'flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5',
                  mode === m.id ? 'border-primary bg-primary-soft' : 'border-line hover:bg-muted',
                )}
              >
                <input
                  type="radio"
                  name="mode"
                  value={m.id}
                  checked={mode === m.id}
                  onChange={() => {
                    setMode(m.id);
                    setMsg(null);
                  }}
                  aria-describedby={`dist-${m.id}`}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                <span className="min-w-0 text-sm">
                  <span className="block font-semibold">{m.label}</span>
                  <span id={`dist-${m.id}`} className="block text-subtle">
                    {m.text}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          {mode === 'quota' && (
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap gap-3">
                <Field label="Bir martada, ta lid" htmlFor="dist-leads">
                  <Input
                    id="dist-leads"
                    inputMode="numeric"
                    value={leads}
                    onChange={(e) => {
                      setLeads(e.target.value.replace(/\D/g, '').slice(0, 3));
                      setMsg(null);
                    }}
                    className="w-32"
                  />
                </Field>
                <Field label="Keyingisi uchun zakaz, so‘m" htmlFor="dist-sum">
                  <Input
                    id="dist-sum"
                    inputMode="numeric"
                    value={sum}
                    onChange={(e) => {
                      setSum(groupDigits(e.target.value.slice(0, 15)));
                      setMsg(null);
                    }}
                    className="w-44"
                  />
                </Field>
              </div>
              <p className="text-xs text-subtle">
                Hamma zakazlar jami: yangi lid ham, Bazadagi mijoz ham. Faqat lidlar berilgandan keyingisi sanaladi.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending || !changed}>
              {pending ? 'Saqlanmoqda…' : 'Saqlash'}
            </Button>
            {msg ? (
              <p
                role={msg.ok ? 'status' : 'alert'}
                className={cx('text-sm font-semibold', msg.ok ? 'text-success' : 'text-danger')}
              >
                {msg.text}
              </p>
            ) : (
              stay > 0 && (
                <p className="text-sm text-subtle">
                  Hozir kutib turgan {number(stay)} ta lidni ROP o‘zi beradi. Usul yangi kelganlarga tegishli.
                </p>
              )
            )}
          </div>
        </form>

        <State data={data} />
      </div>
    </Card>
  );
}

function State({ data }: { data: Distribution }) {
  if (!data.chosen || data.mode === 'manual')
    return (
      <p className="self-start text-sm text-subtle">
        {data.chosen
          ? 'Hozir: ROP qo‘lda beradi.'
          : data.mode === 'auto'
            ? 'Usul hali tanlanmagan. Xonada bitta operator bor, shuning uchun yangi lid unga o‘zi o‘tadi.'
            : 'Usul hali tanlanmagan. Hozir ROP qo‘lda beradi.'}
      </p>
    );
  if (data.operators.length === 0)
    return <p className="self-start text-sm text-subtle">Xonada faol operator yo‘q: yangi lidlar kutib turadi.</p>;
  const quota = data.mode === 'quota';
  const allOff = data.operators.every((o) => o.off_until);
  return (
    <div className="flex min-w-0 flex-col gap-2 self-start">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Operatorlar olgan lidlar</caption>
          <thead className="border-y border-line bg-muted text-left text-xs text-subtle">
            <tr>
              <th className="px-3 py-2 font-semibold">Operator</th>
              <th className="px-3 py-2 font-semibold">{quota ? 'Olgan lidi' : 'Bugun olgan lidi'}</th>
              {quota && <th className="px-3 py-2 font-semibold">Shundan keyingi zakazi</th>}
            </tr>
          </thead>
          <tbody>
            {data.operators.map((o) => (
              <tr key={o.id} className="border-b border-line align-top last:border-0">
                <td className="px-3 py-2">
                  <div className="font-semibold break-words">{o.name}</div>
                  <DayOff operator={o} />
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {quota ? `${o.given} / ${data.leads}` : `${o.today} ta`}
                </td>
                {quota && (
                  <td className="px-3 py-2">
                    <div className="font-semibold whitespace-nowrap">{money(o.sold)}</div>
                    <div
                      className={cx('text-xs', o.ready && !o.off_until ? 'font-semibold text-success' : 'text-subtle')}
                    >
                      {o.off_until && !allOff
                        ? 'dam olyapti: yangi lid berilmaydi'
                        : o.given < data.leads
                          ? `yana ${data.leads - o.given} ta lid oladi`
                          : o.ready
                            ? `yetdi: yana ${data.leads} ta lid oladi`
                            : `yana ${money(data.sum - o.sold)} kerak`}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={cx('text-xs', allOff ? 'font-semibold text-warning-strong' : 'text-subtle')}>
        {allOff
          ? 'Hamma dam olyapti. Lid egasiz qolmasligi uchun odatdagi navbat bilan beriladi.'
          : 'Dam olayotgan operatorga yangi lid o‘zi o‘tmaydi. Eski mijozlari o‘zida qoladi.'}
      </p>
    </div>
  );
}

/** Off today or until a day the ROP picks; it ends by itself after that day. */
function DayOff({ operator: o }: { operator: Distribution['operators'][number] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const today = localDateISO();
  const [day, setDay] = useState(today);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = (until: string | null) =>
    start(async () => {
      const r = await setOperatorOff(o.id, until);
      setError(r.ok ? null : r.error);
      if (!r.ok) return;
      setOpen(false);
      router.refresh();
    });

  return (
    <div className="mt-0.5 text-xs">
      {o.off_until ? (
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="font-semibold text-warning-strong">
            {o.off_until === today ? 'Bugun dam' : `Oxirgi dam kuni: ${date(`${o.off_until}T12:00:00+05:00`)}`}
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => save(null)}
            aria-label={`${o.name}: ishga qaytdi`}
            className="min-h-7 font-semibold text-primary hover:underline disabled:opacity-50"
          >
            Ishga qaytdi
          </button>
        </div>
      ) : open ? (
        <form
          className="mt-1 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save(day);
          }}
        >
          <label className="flex flex-col gap-1 text-subtle">
            Oxirgi dam kuni
            <Input
              type="date"
              value={day}
              min={today}
              onChange={(e) => setDay(e.target.value)}
              required
              className="w-36 px-2"
              aria-label={`${o.name}: oxirgi dam kuni`}
            />
          </label>
          <Button size="sm" type="submit" disabled={pending}>
            Saqlash
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
            Bekor
          </Button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            setDay(today);
            setOpen(true);
          }}
          aria-label={`${o.name}: dam berish`}
          className="min-h-7 font-semibold text-primary hover:underline"
        >
          Dam berish
        </button>
      )}
      {error && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
