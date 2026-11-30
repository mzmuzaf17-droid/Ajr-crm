'use client';
import { ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Input, Textarea, cx } from '@/components/ui';
import { date as fmtDate, fromLocal, localDateISO, money, time, when } from '@/lib/format';
import { LOST_LABEL, STAGE_LABEL, type LostKind, type Stage } from '@/lib/labels';
import { DateField } from '@/components/date-field';
import { changeStage, hourLoad, reviewOrder } from '../actions';
import { useNow } from '@/lib/use-now';
import { useCard } from './lead-card';

type Panel = 'callback' | 'ordered' | 'lost' | 'refused' | 'reopen' | 'reject' | null;
const FLOW: Stage[] = ['new', 'no_answer', 'callback', 'ordered'];

export function StageBar() {
  const { data, readonly, act, pending } = useCard();
  const l = data.lead;
  const [panel, setPanel] = useState<Panel>(() => {
    if (data.openPanel === 'lost') return 'lost';
    if (data.openPanel === 'reopen') return l.stage === 'lost' ? 'reopen' : null;
    if (data.openPanel === 'callback' && l.is_open) return 'callback';
    if (data.openPanel === 'ordered' && l.is_open) return 'ordered';
    return null;
  });
  const closed = l.stage === 'ordered' || l.stage === 'lost';
  const curIdx = FLOW.indexOf(l.stage);
  const canChange = !readonly && !closed;

  const missing = useMemo(() => {
    const m: string[] = [];
    if (!l.full_name) m.push('Ism');
    if (l.phone_invalid) m.push('To‘g‘ri telefon');
    if (!l.region_id || !l.district_id) m.push('Viloyat, tuman');
    if (data.items.length === 0) m.push('Savat');
    return m;
  }, [l, data.items.length]);

  function pick(s: Stage) {
    // Re-picking "Qayta qo'ng'iroq" reschedules: the old call task is canceled, a new one is set (spec 5.2).
    if (!canChange || (s === l.stage && s !== 'callback')) return;
    if (s === 'no_answer')
      act(
        () => changeStage({ leadId: l.id, to: 'no_answer', version: l.version }),
        () => setPanel(null),
      );
    else if (s === 'callback') setPanel('callback');
    else if (s === 'ordered') {
      const complete =
        missing.length === 0 && !!l.street_address && !!l.ord_number && new RegExp(data.ordPattern).test(l.ord_number);
      if (complete)
        act(
          () => changeStage({ leadId: l.id, to: 'ordered', version: l.version }),
          () => setPanel(null),
        );
      else setPanel('ordered');
    }
  }

  const sub = (s: Stage) => {
    if (s === 'new') return fmtDate(l.created_at) + ' ' + time(l.created_at);
    if (s === 'no_answer') return l.no_answer_count > 0 ? `${l.attempts_count} urinish` : '';
    if (s === 'callback')
      return panel === 'callback'
        ? 'vaqt tanlanmoqda'
        : l.stage === 'callback' && l.next_task_at
          ? when(l.next_task_at)
          : 'vaqt so‘raladi';
    return money(l.order_total ?? l.cart_total);
  };

  return (
    <Card className="p-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div role="group" aria-label="Etaplar" className="flex min-w-0 flex-1 gap-0.5">
          {FLOW.map((s, i) => {
            const isCur = s === l.stage;
            const done = curIdx >= 0 && i < curIdx;
            const target = (panel === 'callback' && s === 'callback') || (panel === 'ordered' && s === 'ordered');
            // Colours from tokens (globals.css), so both themes read (AC-155).
            let bg = 'var(--seg-bg)';
            let fg = 'var(--seg-fg)';
            if (l.stage === 'lost') {
              fg = 'var(--muted-foreground)';
            } else if (target) {
              bg = 'var(--seg-target-bg)';
              fg = 'var(--seg-target-fg)';
            } else if (isCur && s === 'ordered') {
              bg = '#15803D';
              fg = '#FFFFFF';
            } else if (isCur) {
              bg = 'var(--primary)';
              fg = '#FFFFFF';
            } else if (done) {
              bg = 'var(--seg-done-bg)';
              fg = 'var(--seg-done-fg)';
            }
            return (
              <button
                key={s}
                type="button"
                className="stage-seg flex min-h-[52px] min-w-0 flex-1 flex-col items-start justify-center px-6 text-left text-[13px] font-bold first:rounded-l-xl first:pl-3.5 last:rounded-r-xl disabled:cursor-default"
                style={{ background: bg, color: fg }}
                title={STAGE_LABEL[s]}
                aria-current={isCur ? 'step' : undefined}
                disabled={!canChange || s === 'new'}
                onClick={() => pick(s)}
              >
                <span className="truncate">{STAGE_LABEL[s]}</span>
                <small className="truncate text-[11.5px] font-medium">{sub(s)}</small>
              </button>
            );
          })}
        </div>
        <div className="relative">
          <button
            type="button"
            disabled={readonly || (closed && l.stage !== 'lost')}
            aria-expanded={panel === 'lost' || panel === 'refused' || panel === 'reopen'}
            onClick={() =>
              setPanel((p) =>
                p === 'lost' || p === 'refused' || p === 'reopen' ? null : l.stage === 'lost' ? 'reopen' : 'lost',
              )
            }
            className={cx(
              'flex min-h-[52px] w-full items-center justify-center gap-1.5 rounded-xl border px-3.5 text-[13px] font-bold disabled:opacity-60',
              l.stage === 'lost'
                ? 'border-[#B91C1C] bg-[#B91C1C] text-white'
                : 'border-[#FCA5A5] bg-card text-[#991B1B] dark:text-[#fca5a5]',
            )}
          >
            {l.stage === 'lost' ? `Yo‘qotildi · ${LOST_LABEL[l.lost_kind ?? 'refused']}` : 'Yo‘qotildi'}
            <ChevronDown size={16} aria-hidden="true" />
          </button>
          {panel === 'lost' && (
            <LostMenu onPick={(k) => (k === 'refused' ? setPanel('refused') : null)} onDone={() => setPanel(null)} />
          )}
        </div>
      </div>

      {l.stage === 'ordered' && <OrderReviewBlock onReject={() => setPanel('reject')} />}
      {l.stage === 'lost' && l.refuse_reason_name && (
        <p className="mt-2 text-sm text-subtle">
          Sabab: <b className="text-fg">{l.refuse_reason_name}</b>
          {l.lost_note ? ` — ${l.lost_note}` : ''}
        </p>
      )}

      {panel === 'callback' && <CallbackPanel onClose={() => setPanel(null)} />}
      {panel === 'ordered' && <OrderPanel missing={missing} onClose={() => setPanel(null)} />}
      {panel === 'refused' && <RefusedPanel onClose={() => setPanel(null)} />}
      {panel === 'reopen' && <ReopenPanel onClose={() => setPanel(null)} />}
      {panel === 'reject' && <RejectPanel onClose={() => setPanel(null)} />}
      {pending && <p className="mt-2 text-xs text-subtle">Saqlanmoqda…</p>}
    </Card>
  );
}

function LostMenu({ onPick, onDone }: { onPick: (k: LostKind) => void; onDone: () => void }) {
  const { data, act } = useCard();
  const l = data.lead;
  const items: { k: LostKind; hint: string }[] = [
    { k: 'refused', hint: 'sabab tanlanadi' },
    { k: 'unreachable', hint: 'barcha urinishlar tugadi' },
    { k: 'spam', hint: 'odam ariza qoldirmagan' },
    { k: 'duplicate', hint: 'bu raqam boshqa kartada bor' },
  ];
  const [dup, setDup] = useState(false);
  return (
    <div className="absolute right-0 z-30 mt-2 w-[300px] rounded-2xl border border-line bg-card p-2 shadow-2xl">
      <p className="px-2.5 pt-1.5 pb-1 text-xs font-bold text-subtle">Lidni yopish</p>
      {items.map((it) => (
        <button
          key={it.k}
          type="button"
          className="flex w-full flex-col items-start rounded-xl px-2.5 py-2 text-left text-sm font-semibold hover:bg-muted"
          onClick={() => {
            if (it.k === 'refused') onPick('refused');
            else if (it.k === 'duplicate') setDup(true);
            else
              act(
                () => changeStage({ leadId: l.id, to: 'lost', payload: { lost_kind: it.k }, version: l.version }),
                onDone,
              );
          }}
        >
          {LOST_LABEL[it.k]}
          <small className="text-xs font-medium text-subtle">{it.hint}</small>
        </button>
      ))}
      {dup && (
        <div className="mt-1 border-t border-line p-2.5">
          {data.previous.length === 0 ? (
            <p className="text-xs text-subtle">Shu mijozning boshqa lidi yo‘q.</p>
          ) : (
            <>
              <p className="mb-1 text-xs font-semibold">Qaysi lidning dublikati?</p>
              {data.previous.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="block w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted"
                  onClick={() =>
                    act(
                      () =>
                        changeStage({
                          leadId: l.id,
                          to: 'lost',
                          payload: { lost_kind: 'duplicate', duplicate_of: p.id },
                          version: l.version,
                        }),
                      onDone,
                    )
                  }
                >
                  {when(p.created_at)} · {p.assignee_name ?? '—'}
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function RefusedPanel({ onClose }: { onClose: () => void }) {
  const { data, act } = useCard();
  const l = data.lead;
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const r = data.reasons.find((x) => x.id === reason);
  const noteMissing = !!r?.requires_note && note.trim().length < 3;
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] p-4 dark:bg-[#3b1111]">
      <div className="flex flex-wrap items-baseline gap-2">
        <b className="text-[15px] text-[#991B1B] dark:text-[#fecaca]">Yo‘qotildi: mijoz rad etdi</b>
        <span className={cx('text-xs', tried && !reason ? 'font-semibold text-danger' : 'text-subtle')}>
          Sababni tanlang
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {data.reasons.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={reason === x.id}
            onClick={() => setReason(x.id)}
            className={cx(
              'min-h-9 rounded-full border px-3 text-[13px] font-semibold',
              reason === x.id ? 'border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]' : 'border-line bg-card text-fg',
            )}
          >
            {x.name}
          </button>
        ))}
      </div>
      {r?.requires_note && (
        <div>
          <label htmlFor="lost-note" className="text-xs font-semibold text-subtle">
            Sabab matni (majburiy)
          </label>
          <Textarea id="lost-note" value={note} onChange={(e) => setNote(e.target.value)} />
          {tried && noteMissing && <p className="text-xs font-semibold text-danger">Kamida 3 belgi yozing</p>}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            setTried(true);
            if (!reason || noteMissing) return;
            act(
              () =>
                changeStage({
                  leadId: l.id,
                  to: 'lost',
                  payload: { lost_kind: 'refused', refuse_reason_id: reason, note },
                  version: l.version,
                }),
              onClose,
            );
          }}
        >
          Yo‘qotildi deb yopish
        </Button>
      </div>
    </div>
  );
}

function ReopenPanel({ onClose }: { onClose: () => void }) {
  const { data, act, readonly } = useCard();
  const l = data.lead;
  const [note, setNote] = useState('');
  if (readonly) return null;
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-line bg-muted p-4">
      <b>Qayta ochish</b>
      <p className="text-sm text-subtle">
        Lid “Ko‘tarmadi” etapiga qaytadi va 15 daqiqaga qayta urinish vazifasi qo‘yiladi.
      </p>
      <label htmlFor="reopen-note" className="text-xs font-semibold text-subtle">
        Sabab (majburiy)
      </label>
      <Input
        id="reopen-note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Masalan: mijoz o‘zi qo‘ng‘iroq qildi"
      />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button
          disabled={note.trim().length < 3}
          onClick={() =>
            act(
              () => changeStage({ leadId: l.id, to: 'no_answer', payload: { reopen: true, note }, version: l.version }),
              onClose,
            )
          }
        >
          Qayta ochish
        </Button>
      </div>
    </div>
  );
}

/** Day + hour picker with the operator's load per hour (spec 5.3, ui.md 6.3.3). */
function useWhenPicker(defaultDay: 0 | 1 | 2 = 0) {
  const { data } = useCard();
  const l = data.lead;
  const assignee = data.staff.find((s) => s.id === l.assigned_to);
  const shift = (assignee?.shift ?? 'morning') as 'morning' | 'evening';
  const win = data.shifts[shift] ?? { start: '09:00', end: '18:00' };
  const startH = Number(win.start.slice(0, 2));
  const endH = Number(win.end.slice(0, 2));
  const nowMs = useNow();
  const days = [0, 1, 2].map((d) => localDateISO(new Date(nowMs + d * 86400_000)));
  const [day, setDay] = useState(days[defaultDay]!);
  const [hour, setHour] = useState<string | null>(null);
  const [load, setLoad] = useState<Record<number, number>>({});
  useEffect(() => {
    let alive = true;
    void hourLoad(l.id, day).then((r) => alive && r.ok && setLoad(r.data ?? {}));
    return () => {
      alive = false;
    };
  }, [l.id, day]);
  const hours: string[] = [];
  for (let h = startH; h < endH; h++) {
    for (const m of ['00', '30']) {
      const hh = `${String(h).padStart(2, '0')}:${m}`;
      if (fromLocal(day, hh).getTime() > nowMs + 5 * 60_000) hours.push(hh);
    }
  }
  const chosen = hour ? fromLocal(day, hour) : null;
  return { days, day, setDay, hour, setHour, hours, load, chosen, shift, nowMs };
}

function WhenPicker({
  p,
  quick,
  onQuick,
}: {
  p: ReturnType<typeof useWhenPicker>;
  quick?: boolean;
  onQuick?: (d: Date) => void;
}) {
  const dayLabels = ['Bugun', 'Ertaga', 'Indinga'];
  return (
    <>
      {quick && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-subtle">Tezkor</span>
          <div className="flex flex-wrap gap-1.5">
            {[30, 60].map((m) => {
              const d = new Date(p.nowMs + m * 60_000);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => onQuick?.(d)}
                  className="min-h-9 rounded-full border border-[#F59E0B] bg-card px-3 text-[13px] font-semibold text-[#92400E] dark:text-[#fde68a]"
                >
                  {m === 30 ? '30 daqiqadan keyin' : '1 soatdan keyin'} · {time(d)}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-subtle">Kun</span>
        <div className="flex flex-wrap gap-1.5">
          {p.days.map((d, i) => (
            <button
              key={d}
              type="button"
              aria-pressed={p.day === d}
              onClick={() => {
                p.setDay(d);
                p.setHour(null);
              }}
              className={cx(
                'flex min-h-11 min-w-24 flex-col items-start justify-center rounded-xl border px-3 text-[13px] font-bold',
                p.day === d ? 'border-[#F59E0B] bg-[#F59E0B] text-[#1E1B2E]' : 'border-[#FDE68A] bg-card',
              )}
            >
              {dayLabels[i]}
              <small className="text-[11.5px] font-medium">{fmtDate(new Date(`${d}T12:00:00+05:00`))}</small>
            </button>
          ))}
          <div className="flex flex-col justify-center gap-0.5 text-xs font-semibold text-[#92400E] dark:text-[#fde68a]">
            Boshqa sana
            <DateField
              value={p.days.includes(p.day) ? '' : p.day}
              min={p.days[0]}
              clearable={false}
              aria-label="Boshqa sana"
              className="w-40"
              onChange={(v) => {
                if (v) {
                  p.setDay(v);
                  p.setHour(null);
                }
              }}
            />
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-subtle">Soat · raqam = shu soatdagi qo‘ng‘iroqlar</span>
        <div className="flex flex-wrap gap-1.5">
          {p.hours.length === 0 && (
            <span className="text-sm text-subtle">Bu kunga smenada bo‘sh vaqt qolmadi — boshqa kunni tanlang</span>
          )}
          {p.hours.map((h) => {
            const n = p.load[Number(h.slice(0, 2))] ?? 0;
            const sel = p.hour === h;
            return (
              <button
                key={h}
                type="button"
                aria-pressed={sel}
                onClick={() => p.setHour(h)}
                className={cx(
                  'inline-flex min-h-10 items-center gap-1.5 rounded-[10px] border px-2.5 text-[13px] font-bold',
                  sel
                    ? 'border-primary bg-primary text-white'
                    : n >= 5
                      ? 'border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]'
                      : n === 0
                        ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                        : 'border-line bg-card',
                )}
              >
                {h}
                <small className="text-[11.5px] font-semibold opacity-85">{n} ta</small>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

function CallbackPanel({ onClose }: { onClose: () => void }) {
  const { data, act } = useCard();
  const l = data.lead;
  const p = useWhenPicker(1);
  const [note, setNote] = useState('');
  const submit = (d: Date) =>
    act(
      () =>
        changeStage({ leadId: l.id, to: 'callback', payload: { due_at: d.toISOString(), note }, version: l.version }),
      onClose,
    );
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-4 dark:border-[#78350f] dark:bg-[#2a1f06]">
      <div className="flex flex-wrap items-baseline gap-2">
        <b className="text-[15px] text-[#92400E] dark:text-[#fde68a]">Qachon qayta qo‘ng‘iroq qilasiz?</b>
        <span className="text-xs text-subtle">Vaqtsiz o‘tkazib bo‘lmaydi: shu vaqtga vazifa o‘zi qo‘yiladi</span>
      </div>
      <WhenPicker p={p} quick onQuick={submit} />
      <div className="flex flex-wrap items-end gap-2.5">
        <div className="flex min-w-56 flex-1 flex-col gap-1">
          <label htmlFor="cb-note" className="text-xs text-subtle">
            Izoh
          </label>
          <Input
            id="cb-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Masalan: Omega’ni ham taklif qilish"
          />
        </div>
        <span className="min-h-10 text-sm leading-10">
          Tanlandi: <b>{p.chosen ? when(p.chosen) : '—'}</b>
        </span>
        <Button variant="outline" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button disabled={!p.chosen} onClick={() => p.chosen && submit(p.chosen)}>
          Qayta qo‘ng‘iroqqa o‘tkazish
        </Button>
      </div>
    </div>
  );
}

function OrderPanel({ missing, onClose }: { missing: string[]; onClose: () => void }) {
  const { data, act } = useCard();
  const l = data.lead;
  const [street, setStreet] = useState(l.street_address ?? '');
  const [landmark, setLandmark] = useState(l.landmark ?? '');
  const [ord, setOrd] = useState(l.ord_number ?? 'ORD-');
  const [tried, setTried] = useState(false);
  const ordOk = new RegExp(data.ordPattern).test(ord.trim().toUpperCase());
  const streetOk = street.trim().length > 0;
  const count = missing.length + (streetOk ? 0 : 1) + (ordOk ? 0 : 1);
  const check = (ok: boolean, label: string, value: string) => (
    <div className="flex min-h-11 items-center gap-2.5 rounded-xl border border-line bg-card px-2.5 py-2">
      <span
        aria-hidden="true"
        className={cx(
          'flex size-[22px] shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white',
          ok ? 'bg-[#16A34A]' : 'bg-[#D97706]',
        )}
      >
        {ok ? '✓' : '!'}
      </span>
      <div className="min-w-0">
        <div className="text-xs text-subtle">{label}</div>
        <div className="truncate text-[13px] font-semibold">{value}</div>
      </div>
    </div>
  );
  const inputBorder = (ok: boolean) => (ok ? 'border-[#86EFAC]' : tried ? 'border-[#DC2626]' : 'border-[#F59E0B]');
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-[#86EFAC] bg-[#F0FDF4] p-4 dark:border-[#166534] dark:bg-[#0f2a18]">
      <div className="flex flex-wrap items-baseline gap-2">
        <b className="text-[15px] text-[#166534] dark:text-[#bbf7d0]">Buyurtmaga o‘tkazish</b>
        <span
          className={cx('text-[13px] font-semibold', count ? 'text-[#92400E] dark:text-[#fde68a]' : 'text-[#166534]')}
        >
          {count ? `${count} ta ma’lumot yetishmayapti — shu yerda to‘ldiring` : 'Hammasi to‘liq'}
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {check(!!l.full_name, 'Ism', l.full_name ?? 'chap ustunda kiriting')}
        {check(!l.phone_invalid, 'Telefon', l.phone_masked)}
        {check(
          !!l.region_id && !!l.district_id,
          'Viloyat, tuman',
          l.region_name ? `${l.region_name}, ${l.district_name ?? '—'}` : 'chap ustunda tanlang',
        )}
        {check(
          data.items.length > 0,
          'Savat',
          data.items.length ? `${l.items_label} · ${money(l.cart_total)}` : 'mahsulot qo‘shing',
        )}
        <div className={cx('flex flex-col gap-1 rounded-xl border bg-card px-2.5 py-2', inputBorder(streetOk))}>
          <label htmlFor="ord-street" className="text-xs text-subtle">
            Ko‘cha, uy
          </label>
          <input
            id="ord-street"
            className="bg-transparent text-sm outline-none"
            value={street}
            onChange={(e) => setStreet(e.target.value)}
            placeholder="Navoiy ko‘chasi 12"
          />
        </div>
        <div className="flex flex-col gap-1 rounded-xl border border-line bg-card px-2.5 py-2">
          <label htmlFor="ord-landmark" className="text-xs text-subtle">
            Mo‘ljal (ixtiyoriy)
          </label>
          <input
            id="ord-landmark"
            className="bg-transparent text-sm outline-none"
            value={landmark}
            onChange={(e) => setLandmark(e.target.value)}
            placeholder="Bozor yonida"
          />
        </div>
        <div className={cx('flex flex-col gap-1 rounded-xl border bg-card px-2.5 py-2', inputBorder(ordOk))}>
          <label htmlFor="ord-number" className="text-xs text-subtle">
            ORD raqami (eski ERP’dan)
          </label>
          <input
            id="ord-number"
            className="bg-transparent text-sm outline-none"
            value={ord}
            onChange={(e) => setOrd(e.target.value)}
            placeholder="ORD-48213"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2.5">
        <span className="flex-1 text-xs text-subtle">Hammasi to‘liq bo‘lsa, bu oyna chiqmaydi: lid darhol o‘tadi.</span>
        <Button variant="outline" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button
          variant="success"
          onClick={() => {
            setTried(true);
            if (missing.length || !streetOk || !ordOk) return;
            act(
              () =>
                changeStage({
                  leadId: l.id,
                  to: 'ordered',
                  payload: { street_address: street, landmark, ord_number: ord.trim().toUpperCase() },
                  version: l.version,
                }),
              onClose,
            );
          }}
        >
          Saqlash va o‘tkazish
        </Button>
      </div>
    </div>
  );
}

function OrderReviewBlock({ onReject }: { onReject: () => void }) {
  const { data, act, isManager } = useCard();
  const l = data.lead;
  const confirmed = l.order_review === 'confirmed';
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <span
        className={cx(
          'rounded-full px-3 py-1 text-sm font-semibold',
          confirmed ? 'bg-[#DCFCE7] text-[#166534]' : 'bg-[#FEF3C7] text-[#92400E]',
        )}
      >
        {confirmed ? `Tasdiqlandi${l.reviewed_at ? ` · ${when(l.reviewed_at)}` : ''}` : 'Tasdiq kutilmoqda'}
      </span>
      <span className="text-sm text-subtle">
        {l.ord_number} · {money(l.order_total)}
      </span>
      {!confirmed && isManager && (
        <span className="ml-auto flex gap-2">
          <Button variant="outline" onClick={onReject}>
            Qaytarish
          </Button>
          <Button
            variant="success"
            onClick={() => act(() => reviewOrder({ leadId: l.id, decision: 'confirm', version: l.version }))}
          >
            Tasdiqlash
          </Button>
        </span>
      )}
    </div>
  );
}

function RejectPanel({ onClose }: { onClose: () => void }) {
  const { data, act } = useCard();
  const l = data.lead;
  const p = useWhenPicker(0);
  const [reason, setReason] = useState('');
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-4 dark:border-[#78350f] dark:bg-[#2a1f06]">
      <b className="text-[15px] text-[#92400E] dark:text-[#fde68a]">Buyurtmani operatorga qaytarish</b>
      <div className="flex flex-col gap-1">
        <label htmlFor="rej-reason" className="text-xs font-semibold text-subtle">
          Sabab (majburiy)
        </label>
        <Textarea
          id="rej-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Masalan: manzil to‘liq emas, mijoz bilan qayta gaplashing"
        />
      </div>
      <WhenPicker p={p} />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button
          disabled={reason.trim().length < 3 || !p.chosen}
          onClick={() =>
            p.chosen &&
            act(
              () =>
                reviewOrder({
                  leadId: l.id,
                  decision: 'reject',
                  reason,
                  dueAt: p.chosen!.toISOString(),
                  version: l.version,
                }),
              onClose,
            )
          }
        >
          Operatorga qaytarish
        </Button>
      </div>
    </div>
  );
}
