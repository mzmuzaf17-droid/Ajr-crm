'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { savePlace, saveField, type CardField } from '../actions';
import { findPlaces, placesOf, PLACE_REGIONS } from '@/lib/places';
import { PrepayAdvice } from '../prepay-advice';
import { useCard } from './card-context';
import { illnessById, type Marked } from './illness';
import { AlertIcon, CloseIcon, DownIcon, LeftIcon } from './icons';
import { Heading, HR, INPUT } from './kit';

/** What is known about the client, ready to show. Empty: not asked yet. */
export interface Facts {
  problem: string;
  for_whom: string;
  age: string;
  product_id: string;
  product: string;
  allergy: string;
  chronic: string;
  pregnancy: string;
  previous_product: string;
  /** illnesses marked on their pages, with symptoms and stage (U37) */
  marked: Marked;
  /** nothing to ask a man about pregnancy */
  man: boolean;
  region: string;
  district: string;
  address: string;
  source: string;
  came: string;
  owner: string;
  /** a risky answer: what to be careful about (B3.1) */
  /** orders sent back, from the third one on (B4.3) */
  returns: number | null;
  risks: Partial<Record<'allergy' | 'chronic' | 'pregnancy' | 'age', string>>;
}
export interface LastOrder {
  sum: string;
  state: string;
  items: string;
}

interface Line {
  field?: CardField;
  label: string;
  value: string;
  /** has to be asked before selling */
  ask?: boolean;
  risk?: string;
}

const healthLines = (f: Facts): Line[] => [
  { field: 'problem', label: 'Muammosi', value: f.problem },
  { field: 'allergy', label: 'Allergiya', value: f.allergy, ask: true, risk: f.risks.allergy },
  { field: 'chronic', label: 'Surunkali kasallik', value: f.chronic, ask: true, risk: f.risks.chronic },
];
const whoLines = (f: Facts): Line[] => [
  { field: 'for_whom', label: 'Kim uchun', value: f.for_whom },
  { field: 'age', label: 'Yoshi, jinsi', value: f.age, risk: f.risks.age },
  { field: 'product_id', label: 'Mahsulot', value: f.product },
];
const extraLines = (f: Facts): Line[] => [
  {
    field: 'pregnancy',
    label: 'Homiladorlik, emizish',
    value: f.pregnancy,
    ask: !f.man,
    risk: f.risks.pregnancy,
  },
  { field: 'previous_product', label: 'Oldin nima ichgan', value: f.previous_product },
  { label: 'Manba', value: f.source },
  { label: 'Kelgan', value: f.came },
  { label: 'Mas’ul', value: f.owner },
];
const TONE = { ok: 'text-success-strong', mid: 'text-warning-strong', hi: 'text-danger-strong' };
const count = (lines: { value: string }[]) => `${lines.filter((l) => l.value).length} / ${lines.length}`;

const LINES = 'flex flex-col gap-1.5';
const ROW = 'grid min-h-6 grid-cols-[104px_minmax(0,1fr)] items-baseline gap-2';
const LABEL = 'text-[13px] leading-[1.35] text-subtle';
const FIELD =
  'h-[34px] w-full rounded-[9px] border border-k-accent bg-card px-[9px] text-fg max-[700px]:h-11 max-[700px]:text-[16px]';

/**
 * "Salomatligi", "Kim uchun", "Manzil", "Qo‘shimcha", "Savdo" (U36). A value is edited in its own place: click, type,
 * Enter. In the client panel, and under "Ma’lumot" on a phone.
 */
export function ClientFacts({
  lead,
  facts,
  products,
  last,
  orders,
  className,
}: {
  lead: string;
  facts: Facts;
  products: { id: string; name: string }[];
  last: LastOrder | null;
  orders: number;
  className?: string;
}) {
  const { lead: view, act, setTab, edit, setEdit, openIllness } = useCard();
  const editing = useRef<CardField | null>(null);
  useEffect(() => {
    editing.current = edit;
  }, [edit]);
  /** what was typed, field by field, until the server has it: several answers can be on their way at once */
  const [typed, setTyped] = useState<Partial<Record<CardField, string>>>({});
  const forget = (field: CardField) => setTyped((t) => ({ ...t, [field]: undefined }));
  const [place, setPlace] = useState<'region' | 'district' | null>(null);
  const [more, setMore] = useState(false);
  const health = healthLines(facts);
  const marked = Object.entries(facts.marked);
  const who = whoLines(facts);
  const extra = extraLines(facts);
  const home = [facts.region, facts.district, facts.address];

  const save = async (field: CardField, text: string, was: string) => {
    setEdit(null);
    const v = text.trim();
    if (v === was) return;
    setTyped((t) => ({ ...t, [field]: v }));
    const r = await act(() => saveField(lead, field, v));
    if (r.ok) return forget(field);
    // Not accepted ("Masalan: 38, ayol"): the words stay in the field, unless the next one is being typed already.
    if (editing.current) forget(field);
    else setEdit(field);
  };

  if (place)
    return (
      <PlacePicker
        className={className}
        start={place}
        region={facts.region}
        district={facts.district}
        onClose={() => setPlace(null)}
        onPick={async (region, district) => {
          const same = region === facts.region && district === facts.district;
          setPlace(null);
          if (!same) {
            const r = await act(() => savePlace(lead, region, district));
            if (!r.ok) return;
          }
          // The street comes next: another place empties it.
          if (district && (!same || !facts.address)) {
            forget('address');
            setEdit('address');
          }
        }}
      />
    );

  const line = (l: Line) => {
    const mine = (l.field && typed[l.field]) ?? null;
    const busy = mine !== null && edit !== l.field;
    const shown =
      mine === null ? l.value : l.field === 'product_id' ? (products.find((p) => p.id === mine)?.name ?? '') : mine;
    const can = view.own && l.field;
    return (
      <div key={l.label} className={ROW} aria-busy={busy || undefined}>
        <span className={LABEL}>{l.label}</span>
        {can && edit === l.field ? (
          l.field === 'product_id' ? (
            <select
              autoFocus
              aria-label={l.label}
              defaultValue={facts.product_id}
              onChange={(e) => void save('product_id', e.target.value, facts.product_id)}
              onBlur={() => setEdit(null)}
              className={FIELD}
            >
              <option value="">Tanlanmagan</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : (
            <TextField
              label={l.label}
              value={mine ?? l.value}
              onDone={(text) => void save(l.field!, text, l.value)}
              onCancel={() => (setEdit(null), forget(l.field!))}
            />
          )
        ) : shown ? (
          <span className="flex min-w-0 items-baseline gap-[5px]">
            {can ? (
              <button
                type="button"
                title="O‘zgartirish"
                onClick={() => setEdit(l.field!)}
                className="min-w-0 text-left font-medium break-words text-fg [overflow-wrap:anywhere]"
              >
                {shown}
              </button>
            ) : (
              <span className="min-w-0 font-medium break-words [overflow-wrap:anywhere]">{shown}</span>
            )}
            {l.risk && (
              <span role="img" aria-label={l.risk} title={l.risk} className="flex self-center text-k-warn">
                <AlertIcon size={15} />
              </span>
            )}
          </span>
        ) : can ? (
          <button
            type="button"
            aria-label={l.ask ? `So‘rang va kiriting. Kiritish: ${l.label}` : `Kiritish: ${l.label}`}
            onClick={() => setEdit(l.field!)}
            title={l.ask ? 'Sotishdan oldin so‘rang' : undefined}
            className={cx(
              'inline-flex min-h-6 items-baseline gap-[5px] font-medium max-[700px]:min-h-9',
              l.ask ? 'text-warning-strong' : 'text-k-accent',
            )}
          >
            {l.ask && (
              <span aria-hidden className="self-center">
                <AlertIcon size={15} />
              </span>
            )}
            {l.ask ? 'So‘rang' : 'Kiritish'}
          </button>
        ) : (
          <span className="text-subtle">—</span>
        )}
      </div>
    );
  };

  const pick = (label: string, value: string, to: 'region' | 'district') => (
    <div className={ROW}>
      <span className={LABEL}>{label}</span>
      {view.own ? (
        <button
          type="button"
          aria-label={`${label}: ${value || 'tanlanmagan'}`}
          onClick={() => setPlace(to === 'district' && !facts.region ? 'region' : to)}
          className={cx(
            'flex items-baseline justify-between gap-1.5 text-left font-medium',
            value ? 'text-fg' : 'text-k-accent',
          )}
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{value || 'Tanlash'}</span>
          <span className="flex flex-none self-center text-subtle">
            <DownIcon size={15} />
          </span>
        </button>
      ) : (
        <span className="font-semibold [overflow-wrap:anywhere]">{value || '—'}</span>
      )}
    </div>
  );

  return (
    <div data-client-facts className={cx('flex flex-col gap-[11px]', className)}>
      <div className={HR} />
      <Heading count={count(health)}>Salomatligi</Heading>
      <div className={LINES}>
        {line(health[0]!)}
        {marked.map(([id, m]) => {
          const x = illnessById(id);
          return (
            <button
              key={id}
              type="button"
              data-illness={id}
              title="Kasallik sahifasini ochish"
              onClick={() => openIllness(id)}
              className="-mx-2 rounded-[10px] bg-k-8 px-2 py-1.5 text-left hover:bg-k-13"
            >
              <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                <b className="font-semibold text-fg">{x?.tab ?? id}</b>
                <span
                  className={cx(
                    'text-[13px] font-medium',
                    m.stage ? TONE[x?.stages.list.find((s) => s.name === m.stage)?.tone ?? 'mid'] : 'text-subtle',
                  )}
                >
                  {m.stage ?? 'Bosqichi belgilanmagan'}
                </span>
              </span>
              <span className="block text-[13px] leading-[1.4] text-k-strong">
                {m.symptoms.length ? m.symptoms.join(', ') : 'Belgilari so‘ralmagan'}
              </span>
            </button>
          );
        })}
        {!marked.length && view.own && (
          <div className={ROW}>
            <span className={LABEL}>Belgilari</span>
            <button
              type="button"
              aria-label="Kiritish: Belgilari va bosqichi"
              onClick={() => setTab('scripts')}
              className="inline-flex min-h-6 items-baseline font-medium text-k-accent max-[700px]:min-h-9"
            >
              Belgilash
            </button>
          </div>
        )}
        {health.slice(1).map(line)}
      </div>
      <div className={HR} />
      <Heading count={count(who)}>Kim uchun</Heading>
      <div className={LINES}>{who.map(line)}</div>
      <div className={HR} />
      <Heading count={`${home.filter(Boolean).length} / 3`}>Manzil</Heading>
      <div className={LINES}>
        {pick('Viloyat', facts.region, 'region')}
        {pick('Shahar, tuman', facts.district, 'district')}
        {line({ field: 'address', label: 'Ko‘cha, uy', value: facts.address })}
      </div>
      <div className={HR} />
      <button
        type="button"
        aria-expanded={more}
        onClick={() => setMore((m) => !m)}
        className="flex min-h-8 items-center justify-between text-left text-fg max-[700px]:min-h-11"
      >
        <Heading count={count(extra)}>Qo‘shimcha</Heading>
        <span className={cx('flex text-subtle', more && 'rotate-180')}>
          <DownIcon size={17} />
        </span>
      </button>
      {more && <div className="flex flex-col gap-[7px]">{extra.map(line)}</div>}
      <div className={HR} />
      <Heading>Savdo</Heading>
      {facts.returns !== null && <PrepayAdvice returns={facts.returns} />}
      <div className="flex justify-between gap-2 text-[13px] text-subtle">
        <span>{last ? 'Oxirgi zakaz' : 'Hali zakaz yo‘q'}</span>
        {last && (
          <button type="button" onClick={() => setTab('orders')} className="text-[13px] font-semibold text-k-accent">
            Hammasi {orders} ta
          </button>
        )}
      </div>
      {last && (
        <div className="-mt-2">
          <b className="font-semibold">{last.sum}</b> <span className="text-[13px] text-subtle">· {last.state}</span>
          <div className="text-[13px] text-subtle">{last.items}</div>
        </div>
      )}
    </div>
  );
}

function TextField({
  label,
  value,
  onDone,
  onCancel,
}: {
  label: string;
  value: string;
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const cancel = useRef(false);
  return (
    <input
      autoFocus
      aria-label={label}
      placeholder="Yozing, Enter bosing"
      defaultValue={value}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => (cancel.current ? onCancel() : onDone(e.target.value))}
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancel.current = true;
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
      }}
      className={FIELD}
    />
  );
}

/** Region → city or district, with a search over all of them. Takes the place of the details. */
function PlacePicker({
  start,
  region,
  district,
  onPick,
  onClose,
  className,
}: {
  start: 'region' | 'district';
  region: string;
  district: string;
  onPick: (region: string, district: string) => void;
  onClose: () => void;
  className?: string;
}) {
  const [q, setQ] = useState('');
  const [inside, setInside] = useState<string | null>(start === 'district' ? region : null);
  const typed = q.trim();
  const list: { name: string; sub: string; on: boolean; go: () => void }[] = typed
    ? findPlaces(typed).map((p) =>
        p.name
          ? {
              name: p.name,
              sub: p.region,
              on: p.region === region && p.name === district,
              go: () => onPick(p.region, p.name!),
            }
          : { name: p.region, sub: `${p.n} ta`, on: p.region === region, go: () => (setInside(p.region), setQ('')) },
      )
    : inside
      ? placesOf(inside).map((p) => ({
          name: p.name,
          sub: '',
          on: p.region === region && p.name === district,
          go: () => onPick(p.region, p.name),
        }))
      : PLACE_REGIONS.map((r) => ({
          name: r,
          sub: `${placesOf(r).length} ta`,
          on: r === region,
          go: () => setInside(r),
        }));
  return (
    <div
      className={cx('flex min-h-[300px] flex-[1_1_0px] flex-col gap-[9px]', className)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className={HR} />
      <div className="-mb-1 flex flex-none items-center justify-between">
        <Heading>Manzil</Heading>
        <button
          type="button"
          aria-label="Yopish"
          title="Yopish"
          onClick={onClose}
          className="flex h-9 w-8 flex-none items-center justify-center rounded-[18px] text-subtle max-[700px]:min-h-11 max-[700px]:min-w-10"
        >
          <CloseIcon size={16} />
        </button>
      </div>
      <input
        autoFocus
        aria-label="Shahar yoki tumanni qidirish"
        placeholder="Qidirish: Koson, Nukus…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className={cx(INPUT, 'flex-none')}
      />
      {inside && !typed ? (
        <button
          type="button"
          onClick={() => setInside(null)}
          className="flex min-h-[34px] flex-none items-center gap-1.5 rounded-[17px] bg-muted pr-2.5 pl-[7px] text-left text-[14px] font-semibold text-fg max-[700px]:min-h-11"
        >
          <LeftIcon size={15} />
          {inside}
          <span className="ml-auto text-[13px] font-medium text-subtle">Viloyatlar</span>
        </button>
      ) : (
        <div className="flex-none text-[13px] text-subtle">
          {typed ? `Topildi: ${list.length}` : 'Viloyatni tanlang'}
        </div>
      )}
      <div
        role="group"
        aria-label={typed || !inside ? 'Joylar' : inside}
        className="-mx-1.5 min-h-0 flex-[1_1_0px] overflow-y-auto [scrollbar-width:thin] max-[700px]:min-h-[300px]"
      >
        {list.map((p) => (
          <PlaceRow key={`${p.sub}/${p.name}`} {...p} />
        ))}
        {!list.length && (
          <div className="px-[9px] pt-2 pb-2.5 text-[14px] text-subtle">Topilmadi. Boshqacha yozib ko‘ring.</div>
        )}
      </div>
    </div>
  );
}

function PlaceRow({ name, sub, on, go }: { name: ReactNode; sub: string; on: boolean; go: () => void }) {
  return (
    <button
      type="button"
      aria-current={on || undefined}
      onClick={go}
      className={cx(
        'flex min-h-8 w-full items-center justify-between gap-2 rounded-lg px-[9px] py-[3px] text-left text-[14px] text-fg max-[700px]:min-h-11',
        on ? 'bg-k-12 font-bold' : 'font-medium',
      )}
    >
      <span className="min-w-0">{name}</span>
      <span className="flex-none text-[13px] font-normal text-subtle">{sub}</span>
    </button>
  );
}
