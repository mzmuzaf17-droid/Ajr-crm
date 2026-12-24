'use client';
import { useEffect, useState } from 'react';
import { cx } from '@/components/ui';
import { DELIVERY_LABEL } from '@/features/delivery/rules';
import { assignLeads, loadOwners, type OwnerChoice, type OwnerPeriod } from '@/features/room/actions';
import { date, localDateISO, money } from '@/lib/format';
import { plain } from '@/lib/places';
import { useCard } from './card-context';
import { BagIcon, CloseIcon, LeftIcon, SwapIcon } from './icons';
import { GO, Heading, HR, ICON, INPUT } from './kit';
import { firstName, type Colleague } from './talk';

export interface OwnerView {
  id: string | null;
  /** "Siz" or the first name */
  name: string | null;
  /** open tasks of the lead: they go with it */
  tasks: number;
}

/** ROP and admin: who worked with the client, when, what was sold then; and giving the client to somebody else. */
export function OwnerPanel({ owner, staff, onClose }: { owner: OwnerView; staff: Colleague[]; onClose: () => void }) {
  const { lead, act } = useCard();
  const [data, setData] = useState<{ history: OwnerPeriod[]; choices: OwnerChoice[] } | null>(null);
  const [picking, setPicking] = useState(!owner.id);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    let live = true;
    void act(() => loadOwners(lead.id)).then((r) => {
      if (live && r.ok && r.data) setData(r.data);
    });
    return () => {
      live = false;
    };
  }, [act, lead.id, turn]);

  const head = (title: string, back?: () => void) => (
    <>
      <div className={HR} />
      <div className="flex flex-none items-center justify-between gap-1.5">
        <div className="flex items-center gap-0.5">
          {back && (
            <button type="button" aria-label="Orqaga" title="Orqaga" onClick={back} className={cx(ICON, '-ml-2.5')}>
              <LeftIcon size={16} />
            </button>
          )}
          <Heading>{title}</Heading>
        </div>
        <button type="button" aria-label="Yopish" title="Yopish" onClick={onClose} className={cx(ICON, '-mr-2')}>
          <CloseIcon size={16} />
        </button>
      </div>
    </>
  );
  const box = 'flex flex-[1_1_0px] flex-col gap-2 max-[700px]:min-h-0 max-[700px]:flex-none';
  if (!data)
    return (
      <div className={cx(box, 'min-h-[260px]')}>
        {head('Mas’ul xodim')}
        <p className="text-[13px] text-subtle">Yuklanmoqda…</p>
      </div>
    );
  if (picking)
    return (
      <div className={cx(box, 'min-h-[300px]')}>
        {head('Kimga beramiz?', owner.id ? () => setPicking(false) : undefined)}
        <Pick
          owner={owner}
          choices={data.choices}
          onDone={() => {
            setPicking(false);
            setTurn((t) => t + 1);
          }}
        />
      </div>
    );
  return (
    <div className={cx(box, 'min-h-[260px]')}>
      {head('Mas’ul xodim')}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:thin] max-[700px]:flex-none max-[700px]:overflow-visible">
        {data.history.map((h, i) => (
          <Period
            key={`${h.user_id}-${String(h.since)}-${i}`}
            period={h}
            current={i === 0 && h.user_id === owner.id}
            last={i === data.history.length - 1}
            sub={staff.find((s) => s.id === h.user_id)?.sub ?? 'Operator'}
            onSwap={() => setPicking(true)}
          />
        ))}
        {!data.history.length && <p className="text-[13px] text-subtle">Hali mas’ul bo‘lmagan</p>}
      </div>
    </div>
  );
}

function Period({
  period: h,
  current,
  last,
  sub,
  onSwap,
}: {
  period: OwnerPeriod;
  current: boolean;
  last: boolean;
  sub: string;
  onSwap: () => void;
}) {
  const since = localDateISO(h.since) === localDateISO() ? 'Bugundan' : `${date(h.since)}dan beri`;
  return (
    <div className="grid grid-cols-[9px_minmax(0,1fr)] gap-x-[11px]">
      <span aria-hidden className="flex flex-col items-center">
        <span className={cx('mt-1.5 size-[9px] flex-none rounded-full', current ? 'bg-k-accent' : 'bg-k-dim')} />
        <span className={cx('mt-1 -mb-1 w-px flex-1', !last && 'bg-line')} />
      </span>
      <div className="min-w-0 pb-4">
        <div className="text-[14px] leading-[1.45]">
          <b className="font-semibold">{h.name}</b> <span className="text-[13px] text-subtle">{sub}</span>
        </div>
        <div className="text-[13px] leading-[1.4] text-subtle">
          {h.until ? `${date(h.since)} – ${date(h.until)}` : since}
        </div>
        {h.reason && <div className="text-[13px] leading-[1.4] text-subtle">Sababi: {h.reason}</div>}
        {h.orders.map((o) => (
          <div key={o.id} className="flex gap-[7px] pt-1 text-[13px] leading-[1.4]">
            <span className="flex flex-none pt-px text-k-accent">
              <BagIcon size={15} />
            </span>
            <span className="min-w-0">
              <span className="font-semibold whitespace-nowrap">
                {date(o.at)} · {money(o.total)}
              </span>
              <span className="flex flex-wrap gap-x-2 text-subtle">
                <span>{(o.items ?? []).map((x) => `${x.name} × ${x.qty}`).join(', ')}</span>
                <span>{o.state ? DELIVERY_LABEL[o.state] : 'Yangi'}</span>
              </span>
            </span>
          </div>
        ))}
        {!h.orders.length && <div className="pt-0.5 text-[13px] text-subtle">Buyurtma yo‘q</div>}
        {current && (
          <button
            type="button"
            onClick={onSwap}
            className="mt-2 inline-flex min-h-[34px] items-center gap-[7px] rounded-[17px] border border-k-field bg-card px-3 text-[14px] font-semibold text-fg max-[700px]:min-h-11"
          >
            <SwapIcon size={15} />
            Almashtirish
          </button>
        )}
      </div>
    </div>
  );
}

function Pick({ owner, choices, onDone }: { owner: OwnerView; choices: OwnerChoice[]; onDone: () => void }) {
  const { lead, act, say } = useCard();
  const [q, setQ] = useState('');
  const [to, setTo] = useState<OwnerChoice | null>(null);
  const [why, setWhy] = useState('');
  const [saving, setSaving] = useState(false);
  const list = choices.filter((c) => plain(c.name).includes(plain(q)));
  const give = async () => {
    if (!to) return;
    setSaving(true);
    const r = await act(() => assignLeads([lead.id], to.id, why), true);
    setSaving(false);
    if (!r.ok) return;
    say(`Mas’ul almashdi: ${firstName(to.name)}`);
    onDone();
  };
  return (
    <>
      <input
        aria-label="Xodim qidirish"
        placeholder="Xodim ismi"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className={cx(INPUT, 'h-[38px] flex-none max-[700px]:h-11')}
      />
      <div
        role="radiogroup"
        aria-label="Xodimlar"
        className="-mx-1.5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto [scrollbar-width:thin] max-[700px]:flex-none max-[700px]:overflow-visible"
      >
        {list.map((c) => {
          const on = to?.id === c.id;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setTo(on ? null : c)}
              className={cx(
                'grid min-h-11 w-full flex-none grid-cols-[16px_minmax(0,1fr)] gap-x-2.5 rounded-[10px] px-[9px] py-[7px] text-left text-fg',
                on && 'bg-k-9',
              )}
            >
              <span
                className={cx(
                  'mt-0.5 flex size-4 items-center justify-center rounded-full border-[1.5px]',
                  on ? 'border-k-accent' : 'border-k-dim',
                )}
              >
                <span className={cx('size-2 rounded-full', on && 'bg-k-accent')} />
              </span>
              <span className="min-w-0 leading-[1.4]">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-[14px] font-semibold">{c.name}</span>
                  <span className="text-[13px] whitespace-nowrap text-subtle">{c.open_leads} ta lid</span>
                </span>
                <span className="flex justify-between gap-2 text-[13px]">
                  <span className="text-k-accent">
                    {c.sold_at ? `Shu mijozga sotgan: ${date(c.sold_at)}` : c.worked ? 'Shu mijoz bilan ishlagan' : ''}
                  </span>
                  <span className="whitespace-nowrap text-k-late-fg">
                    {c.overdue > 0 ? `${c.overdue} kechikkan` : ''}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
        {!list.length && <div className="px-[9px] py-2 text-[14px] text-subtle">Bunday xodim yo‘q</div>}
      </div>
      {to && (
        <div className="flex flex-none flex-col gap-2 border-t border-line pt-2.5">
          <div className="text-[14px] leading-[1.45]">
            <b className="font-semibold">
              {owner.name ? `${owner.name} → ` : ''}
              {firstName(to.name)}
            </b>
            <div className="text-[13px] text-subtle">
              {owner.tasks > 0 ? `${owner.tasks} ta ochiq vazifa ham o‘tadi` : 'Ochiq vazifa yo‘q'}
            </div>
          </div>
          <input
            aria-label="Sababi"
            placeholder="Sababi, shart emas"
            maxLength={300}
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            className={cx(INPUT, 'h-9 max-[700px]:h-11')}
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => void give()}
            className={cx(
              GO,
              'min-h-[38px] flex-none rounded-[19px] border border-k-accent px-[13px] text-[14px] whitespace-nowrap max-[700px]:min-h-11',
            )}
          >
            Almashtirish
          </button>
        </div>
      )}
    </>
  );
}
