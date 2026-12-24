'use client';
import {
  Activity,
  ArrowRight,
  Bone,
  CircleAlert,
  Droplets,
  HeartPulse,
  MoonStar,
  PhoneCall,
  Search,
  Stethoscope,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { saveScriptAnswer } from '../actions';
import type { SalesScript } from '../queries';
import { useCard } from './card-context';
import { scriptFor } from './client-fields';
import { findIllness, ILLNESSES, PROOF, readScale, zonesOf, type Illness, type Tone } from './illness';
import { BodyMap, InsidePicture, LETTERS, numbered } from './illness-art';
import { INPUT } from './kit';

export type Script = SalesScript;
export interface ClientHealth {
  problem: string;
  gender: string | null;
  /** answers saved before: "bosim:0" → "150/95" */
  answers: Record<string, string>;
  /** not asked yet */
  missing: { allergy: boolean; chronic: boolean };
}

const ICONS: Record<Illness['id'], LucideIcon> = {
  bosim: HeartPulse,
  diabet: Droplets,
  temir: Activity,
  uyqu: MoonStar,
  bogim: Bone,
  gastrit: Stethoscope,
};
const byWords = ILLNESSES.map((x) => ({ id: x.id, title: x.words }));
const CARD = 'rounded-2xl bg-card px-5 py-[18px] @max-[640px]:px-4 @max-[640px]:py-4';
const H3 = 'mb-3 text-[16px] font-semibold';
const NEVER = '«Davolaydi», «100% kafolat», «boshqasini ichmang»';

/**
 * "Kasallik skriptlari" (U36): an operator who does not know the illness sees what it is, where it shows, what the
 * client's number means and how a substance may help, and beside it what to ask and say. A script the admin wrote for
 * the same illness stands in it as one more part; a script for another one has its own tab.
 */
export function IllnessView({
  scripts,
  health,
  objections,
  typed,
  setTyped,
}: {
  scripts: Script[];
  health: ClientHealth;
  /** ready answers to objections (B3.3), or nothing */
  objections: ReactNode;
  /** what was typed here: answers by question, the number of a scale by "<illness>" */
  typed: Record<string, string>;
  setTyped: (v: Record<string, string>) => void;
}) {
  const own = scripts.map((s) => ({ s, illness: scriptFor(s.title, byWords) }));
  const other = own.filter((x) => !x.illness).map((x) => x.s);
  const mine = scriptFor(health.problem, byWords) ?? scriptFor(health.problem, other);
  const [id, setId] = useState<string>(mine ?? ILLNESSES[0]!.id);
  const [query, setQuery] = useState('');
  const page = useRef<HTMLDivElement>(null);
  const illness = ILLNESSES.find((x) => x.id === id);
  const script = other.find((x) => x.id === id);
  const found = findIllness(query);
  const open = (to: string) => {
    setId(to);
    page.current?.scrollTo({ top: 0 });
  };
  const tab = (key: string, title: string, Icon?: LucideIcon) => (
    <button
      key={key}
      type="button"
      aria-pressed={key === id}
      title={key === mine ? 'Shu mijozning muammosi' : undefined}
      onClick={() => open(key)}
      className={cx(
        'inline-flex h-[38px] flex-none items-center gap-1.5 rounded-[10px] px-2.5 text-[14px] whitespace-nowrap max-[700px]:h-11',
        key === id ? 'bg-k-13 font-semibold text-k-accent' : 'font-medium text-k-strong hover:bg-k-8',
      )}
    >
      {Icon && <Icon size={17} strokeWidth={1.8} aria-hidden className={key === id ? undefined : 'text-subtle'} />}
      {title}
      {key === mine && (
        <>
          <span aria-hidden className="size-1.5 rounded-full bg-k-accent" />
          <span className="sr-only">, shu mijoz</span>
        </>
      )}
    </button>
  );
  return (
    <div className="@container flex min-h-[260px] flex-[1_1_0px] flex-col bg-muted max-[700px]:flex-none">
      <div className="grid flex-none grid-cols-[auto_minmax(190px,1fr)] items-center gap-x-3.5 gap-y-2.5 border-b border-line bg-card px-[22px] py-3 @max-[930px]:grid-cols-[minmax(0,1fr)] @max-[640px]:px-3">
        <div
          role="group"
          aria-label="Kasalliklar"
          className="flex min-w-0 flex-wrap gap-1 max-[700px]:flex-nowrap max-[700px]:overflow-x-auto max-[700px]:[scrollbar-width:none]"
        >
          {ILLNESSES.map((x) => tab(x.id, x.tab, ICONS[x.id]))}
          {other.map((s) => tab(s.id, s.title))}
        </div>
        <label className="flex h-[38px] items-center gap-2 rounded-[10px] border border-k-field px-3 text-subtle focus-within:border-k-accent focus-within:shadow-[0_0_0_1px_var(--link)] max-[700px]:h-11">
          <Search size={16} aria-hidden className="flex-none" />
          <input
            type="search"
            autoComplete="off"
            aria-label="Belgi bo‘yicha izlash"
            placeholder="Shikoyati: bosh aylanishi"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="kc-bare min-w-0 flex-1 bg-transparent text-[14px] text-ellipsis text-fg outline-none max-[700px]:text-[16px]"
          />
        </label>
        {query.trim().length > 2 && (
          <div role="status" className="col-span-full flex flex-wrap items-center gap-2 text-[13.5px] text-subtle">
            {found.map(({ illness: x, symptoms }) => (
              <button
                key={x.id}
                type="button"
                onClick={() => open(x.id)}
                className="min-h-9 rounded-[10px] bg-k-13 px-3 py-1.5 text-left text-[14px] text-fg max-[700px]:min-h-11"
              >
                <b className="mr-1.5 font-semibold text-k-accent">{x.tab}</b>
                {symptoms.join(', ').toLowerCase()}
              </button>
            ))}
            {found.length
              ? 'Taxmin xolos, tashxisni shifokor qo‘yadi.'
              : 'Bunday belgi topilmadi. Boshqa so‘z bilan yozib ko‘ring.'}
          </div>
        )}
      </div>
      <div
        ref={page}
        className="min-h-0 flex-1 overflow-y-auto px-[22px] pt-5 pb-6 [scrollbar-width:thin] @max-[640px]:px-3 @max-[640px]:pt-3.5"
      >
        {illness ? (
          <IllnessPage
            key={illness.id}
            illness={illness}
            script={own.find((x) => x.illness === illness.id && !x.s.is_sample)?.s}
            health={health}
            objections={objections}
            typed={typed}
            setTyped={setTyped}
          />
        ) : (
          script && (
            <div className="mx-auto max-w-[820px]">
              <h2 className="mb-3 flex items-baseline gap-2.5 text-[24px] leading-tight font-semibold">
                {script.title}
                {script.is_sample && <span className="text-[13px] font-normal text-subtle">Namuna matn</span>}
              </h2>
              <div className={CARD}>
                <ScriptText script={script} />
                <p className="mt-4 text-[14px] text-danger-strong">
                  <b className="font-semibold">Aytmang:</b> {NEVER}
                </p>
              </div>
              {objections && <div className={cx(CARD, 'mt-3.5')}>{objections}</div>}
            </div>
          )
        )}
      </div>
    </div>
  );
}

/** The words the admin wrote in "Sozlamalar". */
function ScriptText({ script: s }: { script: Script }) {
  const part = (title: string, text: ReactNode) =>
    text && (
      <div>
        <h4 className="text-[14.5px] font-semibold">{title}</h4>
        <p className="max-w-[68ch] text-[14.5px] leading-[1.5] whitespace-pre-wrap">{text}</p>
      </div>
    );
  return (
    <div className="grid gap-3">
      {part('Salomlashish', s.greeting)}
      {part('So‘rang', s.questions.join('\n'))}
      {part('Tushuntiring', s.explain)}
      {part('«Qimmat» desa', s.objection)}
    </div>
  );
}

const MARK =
  'flex size-[21px] flex-none items-center justify-center rounded-full text-[12.5px] font-semibold text-white';
const ZONE: Record<Tone, string> = {
  ok: 'bg-success-soft text-success-strong',
  mid: 'bg-warning-soft text-warning-strong',
  hi: 'bg-danger-soft text-danger-strong',
};
const SAY: Record<Tone, string> = { ok: 'text-success-strong', mid: 'text-warning-strong', hi: 'text-danger-strong' };

function IllnessPage({
  illness: x,
  script,
  health,
  objections,
  typed,
  setTyped,
}: {
  illness: Illness;
  script: Script | undefined;
  health: ClientHealth;
  objections: ReactNode;
  typed: Record<string, string>;
  setTyped: (v: Record<string, string>) => void;
}) {
  return (
    // Wide: what it is on the left, the call on the right. Narrow: the call comes right after the number.
    <div className="mx-auto grid max-w-[1180px] grid-cols-[minmax(0,1fr)_304px] items-start gap-5 text-[14.5px] leading-[1.42] @max-[830px]:grid-cols-[minmax(0,1fr)] @max-[830px]:gap-3.5">
      <div className="grid min-w-0 gap-5 @max-[830px]:contents [&>*]:@max-[830px]:order-1 [&>[data-later]]:@max-[830px]:order-3">
        <section>
          <h2 className="text-[24px] leading-tight font-semibold @max-[640px]:text-[21px]">{x.title}</h2>
          <p className="mt-1.5 max-w-[66ch] text-[16px] leading-[1.5] text-k-strong">{x.plain}</p>
        </section>
        <section
          aria-label="Tananing ichida"
          className="grid grid-cols-[minmax(0,1fr)_24px_minmax(0,1fr)] gap-3 rounded-2xl bg-card p-3.5 @max-[640px]:grid-cols-2 @max-[640px]:gap-2.5"
        >
          <Inside illness={x} ill={false} />
          <ArrowRight size={20} aria-hidden className="self-center text-subtle @max-[640px]:hidden" />
          <Inside illness={x} ill />
        </section>
        <section
          className={cx(
            CARD,
            'grid grid-cols-[minmax(0,1fr)_minmax(165px,230px)_minmax(0,1fr)] items-center gap-[18px] @max-[640px]:grid-cols-[minmax(0,1fr)_165px_minmax(0,1fr)] @max-[640px]:gap-2.5 @max-[500px]:grid-cols-[minmax(0,1fr)_140px]',
          )}
        >
          <div className="self-center @max-[500px]:self-start">
            <h3 className={cx(H3, 'text-k-accent')}>Belgilari</h3>
            <ul className="grid gap-2.5">
              {numbered(x).map((s) =>
                s.no ? (
                  <li key={s.text} className="flex gap-2">
                    <i className={cx(MARK, 'bg-primary text-primary-fg! not-italic')}>{s.no}</i>
                    {s.text}
                  </li>
                ) : (
                  <li key={s.text} className="rounded-[9px] bg-warning-soft px-2.5 py-1.5 text-warning-strong">
                    {s.text}
                  </li>
                ),
              )}
            </ul>
          </div>
          <BodyMap illness={x} />
          <div className="@max-[500px]:col-span-full">
            <h3 className={cx(H3, 'text-danger-strong')}>Davolanmasa</h3>
            <ul className="grid gap-2.5">
              {x.consequences.map((c, i) => (
                <li key={c.title} className="flex gap-2">
                  <i className={cx(MARK, 'bg-[#b3322f] not-italic')}>{LETTERS[i]}</i>
                  <span className="text-k-strong">
                    <b className="block font-semibold text-fg">{c.title}</b>
                    {c.text}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <Scale
          illness={x}
          gender={health.gender}
          value={typed[x.id] ?? ''}
          onChange={(v) => setTyped({ ...typed, [x.id]: v })}
        />
        <section data-later className={CARD}>
          <h3 className={H3}>Mahsulotdagi modda qanday yordam beradi?</h3>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
            {x.nutrients.map((n) => (
              <article key={n.name} className="max-w-[420px] rounded-xl bg-muted p-3.5 text-[14px]">
                <div className="mb-2 flex items-center gap-2.5 text-[15.5px]">
                  <span
                    aria-hidden
                    className="flex size-9 items-center justify-center rounded-[10px] bg-k-13 text-[14px] font-semibold text-k-accent"
                  >
                    {n.symbol}
                  </span>
                  <h4 className="font-semibold">{n.name}</h4>
                </div>
                <p>{n.why}</p>
                <p className="mt-2.5 flex items-center gap-2 text-[13.5px] font-semibold">
                  <span aria-hidden className="flex items-end gap-[3px]">
                    {[7, 11, 15].map((h, i) => (
                      <i
                        key={h}
                        style={{ height: h }}
                        className={cx(
                          'w-1.5 rounded-sm',
                          i > n.proof ? 'bg-k-dim' : ['bg-danger', 'bg-warning', 'bg-success'][n.proof],
                        )}
                      />
                    ))}
                  </span>
                  {n.lacking ? 'Yetishmasa foydali' : PROOF[n.proof]}
                </p>
                <p className="mt-1 text-subtle">{n.evidence}</p>
                <p className="mt-2 flex gap-1.5 text-warning-strong">
                  <CircleAlert size={15} aria-hidden className="mt-0.5 flex-none" />
                  {n.care}
                </p>
              </article>
            ))}
          </div>
        </section>
        <section data-later className={CARD}>
          <h3 className={H3}>Shifokor qanday davolaydi?</h3>
          <ol className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4">
            {x.treatment.map((t) => (
              <li key={t.title} className="text-k-strong">
                <b className="block font-semibold text-fg">{t.title}</b>
                {t.text}
              </li>
            ))}
          </ol>
        </section>
        {script && (
          <section data-later className={CARD}>
            <h3 className={H3}>Savdo skripti</h3>
            <ScriptText script={script} />
          </section>
        )}
        <p data-later className="px-0.5 text-[13px] text-subtle">
          Qoralama matn, shifokor tekshirishi kerak. Rasmlar sxema. Manba:{' '}
          {x.sources.map((s, i) => (
            <span key={s.url}>
              {i > 0 && ', '}
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-k-accent underline">
                {s.name}
              </a>
            </span>
          ))}
        </p>
      </div>
      <OnCall illness={x} health={health} objections={objections} typed={typed} setTyped={setTyped} />
    </div>
  );
}

const Inside = ({ illness: x, ill }: { illness: Illness; ill: boolean }) => (
  <figure className="min-w-0">
    <InsidePicture kind={x.picture.kind} ill={ill} />
    <figcaption className="px-0.5 pt-2 text-[14px] leading-[1.4] text-k-strong">
      <b className={cx('block text-[13.5px] font-semibold', ill ? 'text-danger-strong' : 'text-success-strong')}>
        {ill ? 'Kasallikda' : 'Sog‘lom'}
      </b>
      {ill ? x.picture.ill : x.picture.healthy}
    </figcaption>
  </figure>
);

/** "Raqami nimani bildiradi?": the client's number and where it stands. It is not saved. */
function Scale({
  illness: x,
  gender,
  value,
  onChange,
}: {
  illness: Illness;
  gender: string | null;
  value: string;
  onChange: (v: string) => void;
}) {
  const zones = zonesOf(x, gender);
  const at = readScale(x, zones, value);
  return (
    <section className={CARD}>
      <h3 className={H3}>{x.scale.heading}</h3>
      <label className="mb-3 flex items-center gap-3">
        {x.scale.question}
        <input
          inputMode="decimal"
          autoComplete="off"
          maxLength={5}
          placeholder={x.scale.sample}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-[38px] w-[84px] rounded-[10px] border border-k-field bg-card text-center text-[16px] font-semibold text-fg placeholder:font-normal max-[700px]:h-11"
        />
      </label>
      <div className="relative flex gap-[3px]">
        {zones.map((z) => (
          <span
            key={z.label}
            className={cx(
              'flex flex-1 items-center justify-center px-1 py-2 text-center text-[13.5px] font-medium first:rounded-l-[9px] last-of-type:rounded-r-[9px]',
              ZONE[z.tone],
            )}
          >
            {z.label}
          </span>
        ))}
        {at && (
          <i
            aria-hidden
            data-scale-mark
            style={{ left: `${at.left}%` }}
            className="absolute -inset-y-[5px] -ml-0.5 w-1 rounded-[3px] bg-fg shadow-[0_0_0_2px_var(--card)] transition-[left]"
          />
        )}
      </div>
      <p role="status" className={cx('mt-3 leading-[1.45]', at ? cx('font-medium', SAY[at.zone.tone]) : 'text-subtle')}>
        {at ? at.zone.say : 'Mijoz aytgan raqamni yozing.'}
      </p>
    </section>
  );
}

const H4 = 'col-span-full mt-3.5 mb-2 text-[14.5px] font-semibold';

/** What to do in the call itself: when to send to a doctor, what to ask (saved with the client) and what to say. */
function OnCall({
  illness: x,
  health,
  objections,
  typed,
  setTyped,
}: {
  illness: Illness;
  health: ClientHealth;
  objections: ReactNode;
  typed: Record<string, string>;
  setTyped: (v: Record<string, string>) => void;
}) {
  const { lead, act, setEdit, setTab } = useCard();
  const saved = useRef(health.answers);
  const ask = (field: 'allergy' | 'chronic') => {
    setEdit(field);
    // On a phone the client's details are a tab of their own.
    if (window.matchMedia('(max-width: 700px)').matches) setTab('info');
  };
  const save = async (key: string, value: string) => {
    const v = value.trim();
    if (v === (saved.current[key] ?? '')) return;
    const before = saved.current;
    saved.current = { ...before, [key]: v };
    const r = await act(() => saveScriptAnswer(lead.id, key, v), true);
    if (!r.ok) saved.current = before;
  };
  const need = [
    { field: 'allergy' as const, on: health.missing.allergy, text: 'Allergiyasi bormi?' },
    { field: 'chronic' as const, on: health.missing.chronic, text: 'Surunkali kasalligi bormi?' },
  ].filter((n) => n.on && lead.own);
  return (
    <aside
      aria-label="Qo‘ng‘iroqda"
      className="sticky top-0 rounded-2xl bg-card p-4 text-[14px] @max-[830px]:static @max-[830px]:order-2 @max-[830px]:grid @max-[830px]:grid-cols-2 @max-[830px]:items-end @max-[830px]:gap-x-[18px] @max-[640px]:grid-cols-1"
    >
      <h3 className="col-span-full mb-2.5 flex items-center gap-2 text-[16px] font-semibold">
        <PhoneCall size={17} aria-hidden className="text-k-accent" />
        Qo‘ng‘iroqda
      </h3>
      <p className="col-span-full flex gap-2 rounded-[10px] bg-danger-soft px-[11px] py-2.5 text-danger-strong">
        <TriangleAlert size={17} aria-hidden className="mt-px flex-none" />
        {x.urgent}
      </p>
      <h4 className={H4}>1. So‘rang</h4>
      {need.map((n) => (
        <button
          key={n.field}
          type="button"
          data-flat
          onClick={() => ask(n.field)}
          className="mb-1.5 flex min-h-9 w-full items-center justify-between rounded-[9px] bg-warning-soft px-[11px] text-left font-medium text-warning-strong hover:underline max-[700px]:min-h-11"
        >
          {n.text}
          <span className="underline">Kiritish</span>
        </button>
      ))}
      {x.questions.map((q, i) => {
        const key = `${x.id}:${i}`;
        return (
          <label key={key} className="mb-2 block text-k-strong">
            <span className="mb-1 block">{q}</span>
            <input
              placeholder="Javobi"
              maxLength={300}
              autoComplete="off"
              readOnly={!lead.own}
              value={typed[key] ?? health.answers[key] ?? ''}
              onChange={(e) => setTyped({ ...typed, [key]: e.target.value })}
              onBlur={(e) => void save(key, e.target.value)}
              className={cx(INPUT, 'h-9! font-medium max-[700px]:h-11!')}
            />
          </label>
        );
      })}
      <h4 className={H4}>2. Ayting</h4>
      <p className="col-span-full rounded-[10px] bg-k-13 px-3 py-2.5 text-fg">«{x.say}»</p>
      {objections && <div className="col-span-full mt-3.5">{objections}</div>}
      <h4 className={H4}>Aytmang</h4>
      <p className="col-span-full text-danger-strong">{NEVER}</p>
    </aside>
  );
}
