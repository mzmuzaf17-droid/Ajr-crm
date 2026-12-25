'use client';
import {
  ArrowRight,
  Check,
  CircleAlert,
  CircleSlash,
  PhoneCall,
  Plus,
  Search,
  ThumbsUp,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { Objections, type Objection } from '@/features/objections/objections';
import { saveField, saveIllness, saveScriptAnswer } from '../actions';
import type { SalesScript } from '../queries';
import { BodyMap, LETTERS, numbered } from './body-map';
import { useCard } from './card-context';
import { scriptFor } from './client-fields';
import {
  findIllness,
  GROUPS,
  illnessById,
  ILLNESSES,
  illnessesIn,
  PROOF,
  readScale,
  zonesOf,
  type Group,
  type Illness,
  type Marked,
  type Tone,
} from './illness';
import { InsidePicture } from './illness-art';
import { INPUT } from './kit';
import { adviseProducts, type Advice, type Person, type ProductRow, type Verdict } from './products';

export type Script = SalesScript;
export interface ClientHealth extends Person {
  problem: string;
  /** answers saved before: "bosim:0" → "150/95" */
  answers: Record<string, string>;
  /** not asked yet */
  missing: { allergy: boolean; chronic: boolean };
  products: ProductRow[];
  /** the product of this lead */
  chosen: string | null;
  /** ready answers (B3.3); none on a closed lead */
  objections: Objection[];
}

const CARD = 'rounded-2xl bg-card px-5 py-4 @max-[640px]:px-4 @max-[640px]:py-4';
const H3 = 'text-[16px] font-semibold';
const NEVER = '«Davolaydi», «100% kafolat», «boshqasini ichmang»';
const NAV = 'flex min-w-0 max-[700px]:flex-nowrap max-[700px]:overflow-x-auto max-[700px]:[scrollbar-width:none]';

/** Until a doctor has checked the texts (Muzaffar, 2026-12-25). */
const Draft = () => (
  <span
    title="Shifokor hali tekshirmagan"
    className="rounded-md bg-warning-soft px-2 py-0.5 text-[12.5px] font-medium whitespace-nowrap text-warning-strong"
  >
    Taxminiy
  </span>
);

/**
 * "Kasallik skriptlari" (U36, U37): an operator who does not know the illness sees at once its signs on the body and
 * its stages, marks those of the client, and reads which product fits; beside it what to ask and say. The illnesses
 * stand in groups; the client's own come first. A script the admin wrote for the same illness stands in it as one
 * more part; a script for another one has its own tab.
 */
export function IllnessView({
  scripts,
  health,
  typed,
  setTyped,
}: {
  scripts: Script[];
  health: ClientHealth;
  /** what was typed here: answers by question, the number of a scale by "<illness>" */
  typed: Record<string, string>;
  setTyped: (v: Record<string, string>) => void;
}) {
  const { lead, act, illness: asked, openIllness } = useCard();
  /** taps the server has not sent back yet */
  const [mine, setMine] = useState<Record<string, Marked[string] | null>>({});
  const marked: Marked = Object.fromEntries(
    Object.entries({ ...health.marked, ...mine }).filter((e): e is [string, Marked[string]] => e[1] !== null),
  );
  const mark = async (x: Illness, to: Marked[string] | null) => {
    setMine((m) => ({ ...m, [x.id]: to }));
    const r = await act(() => saveIllness(lead.id, x.id, to && { ...to, name: x.tab }), true);
    // Not accepted: back to what the server has.
    if (!r.ok) setMine((m) => Object.fromEntries(Object.entries(m).filter(([key]) => key !== x.id)));
  };

  const own = scripts.map((s) => ({ s, illness: illnessesIn(s.title)[0] }));
  const other = own.filter((x) => !x.illness).map((x) => x.s);
  const said = illnessesIn(health.problem);
  const ours = [...new Set([...Object.keys(marked), ...said, ...illnessesIn(health.chronic)])].filter(illnessById);
  const id =
    asked ?? said.find((x) => marked[x]) ?? said[0] ?? ours[0] ?? scriptFor(health.problem, other) ?? ILLNESSES[0]!.id;
  const illness = illnessById(id);
  const script = other.find((x) => x.id === id);

  type Tab = Group | 'mijoz' | 'boshqa';
  const [picked, setPicked] = useState<Tab | null>(null);
  const group: Tab = picked ?? (ours.includes(id) ? 'mijoz' : (illness?.group ?? 'boshqa'));
  const groups: [Tab, string][] = [
    ...(ours.length ? [['mijoz', 'Shu mijoz'] as [Tab, string]] : []),
    ...GROUPS.map(([key, name]): [Tab, string] => [key, name]),
    ...(other.length ? [['boshqa', 'Boshqa'] as [Tab, string]] : []),
  ];
  const [query, setQuery] = useState('');
  const page = useRef<HTMLDivElement>(null);
  const found = findIllness(query);
  const open = (to: string) => {
    openIllness(to);
    page.current?.scrollTo({ top: 0 });
  };
  const pages =
    group === 'boshqa'
      ? other.map((s) => ({ id: s.id, name: s.title }))
      : (group === 'mijoz' ? ours.map((x) => illnessById(x)!) : ILLNESSES.filter((x) => x.group === group)).map(
          (x) => ({
            id: x.id,
            name: x.tab,
          }),
        );
  return (
    <div className="@container flex min-h-[260px] flex-[1_1_0px] flex-col bg-muted max-[700px]:flex-none">
      <div className="flex-none border-b border-line bg-card px-[22px] pt-2.5 pb-2 @max-[640px]:px-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div role="group" aria-label="Kasallik turlari" className={cx(NAV, 'flex-wrap gap-x-5 @max-[930px]:gap-x-4')}>
            {groups.map(([key, name]) => (
              <button
                key={key}
                type="button"
                data-flat
                aria-pressed={key === group}
                onClick={() => setPicked(key)}
                className={cx(
                  'h-8 flex-none text-[14px] whitespace-nowrap max-[700px]:h-11',
                  key === group ? 'font-semibold text-fg' : 'font-medium text-subtle hover:text-fg',
                )}
              >
                {name}
              </button>
            ))}
          </div>
          <label className="flex h-[36px] w-[236px] items-center gap-2 rounded-[10px] border border-k-field px-3 text-subtle focus-within:border-k-accent focus-within:shadow-[0_0_0_1px_var(--link)] @max-[930px]:w-full max-[700px]:h-11">
            <Search size={16} aria-hidden className="flex-none" />
            <input
              type="search"
              autoComplete="off"
              aria-label="Belgi bo‘yicha izlash"
              placeholder="Kasallik yoki belgi"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="kc-bare min-w-0 flex-1 bg-transparent text-[14px] text-ellipsis text-fg outline-none max-[700px]:text-[16px]"
            />
          </label>
        </div>
        {query.trim().length > 2 ? (
          <div role="status" className="mt-2 flex flex-wrap items-center gap-2 text-[13.5px] text-subtle">
            {found.map(({ illness: x, symptoms }) => (
              <button
                key={x.id}
                type="button"
                onClick={() => {
                  setPicked(null);
                  setQuery('');
                  open(x.id);
                }}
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
        ) : (
          <div role="group" aria-label="Kasalliklar" className={cx(NAV, 'mt-1.5 -ml-1 flex-wrap gap-1')}>
            {pages.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === id}
                onClick={() => open(p.id)}
                className={cx(
                  'inline-flex h-9 flex-none items-center gap-1.5 rounded-[10px] px-3 text-[14.5px] whitespace-nowrap max-[700px]:h-11',
                  p.id === id ? 'bg-k-13 font-semibold text-k-accent' : 'font-medium text-k-strong hover:bg-k-8',
                )}
              >
                {p.name}
                {ours.includes(p.id) && (
                  <>
                    <span aria-hidden className="size-1.5 rounded-full bg-k-accent" />
                    <span className="sr-only">, shu mijoz</span>
                  </>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
      <div
        ref={page}
        className="min-h-0 flex-1 overflow-y-auto px-[22px] pt-4 pb-6 [scrollbar-width:thin] @max-[640px]:px-3 @max-[640px]:pt-3.5"
      >
        {illness ? (
          <IllnessPage
            key={illness.id}
            illness={illness}
            script={own.find((x) => x.illness === illness.id && !x.s.is_sample)?.s}
            health={{ ...health, marked }}
            mark={(to) => void mark(illness, to)}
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
              <Objections rows={health.objections} product={health.chosen} className={cx(CARD, 'mt-3.5')} />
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

const NUMBER =
  'flex size-[22px] flex-none items-center justify-center rounded-full text-[12.5px] font-semibold not-italic';
const ZONE: Record<Tone, string> = {
  ok: 'bg-success-soft text-success-strong',
  mid: 'bg-warning-soft text-warning-strong',
  hi: 'bg-danger-soft text-danger-strong',
};
const SAY: Record<Tone, string> = { ok: 'text-success-strong', mid: 'text-warning-strong', hi: 'text-danger-strong' };

interface Page {
  illness: Illness;
  health: ClientHealth;
  typed: Record<string, string>;
  setTyped: (v: Record<string, string>) => void;
}

function IllnessPage({
  illness: x,
  script,
  health,
  mark,
  typed,
  setTyped,
}: Page & {
  script: Script | undefined;
  /** what the client has of this illness; null: nothing of it */
  mark: (to: Marked[string] | null) => void;
}) {
  const { lead } = useCard();
  const has = health.marked[x.id];
  const on = has?.symptoms ?? [];
  const tap = (text: string) =>
    mark({ stage: has?.stage ?? null, symptoms: on.includes(text) ? on.filter((s) => s !== text) : [...on, text] });
  return (
    // Wide: what it is on the left, the call on the right. Narrow: the call comes right after the advice.
    <div className="mx-auto grid max-w-[1180px] grid-cols-[minmax(0,1fr)_304px] items-start gap-5 text-[14.5px] leading-[1.42] @max-[830px]:grid-cols-[minmax(0,1fr)] @max-[830px]:gap-3.5">
      <div className="grid min-w-0 gap-4 @max-[830px]:contents [&>*]:@max-[830px]:order-1 [&>[data-later]]:@max-[830px]:order-3">
        <section>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="text-[24px] leading-tight font-semibold @max-[640px]:text-[21px]">{x.title}</h2>
            <Draft />
            {lead.own && (
              <button
                type="button"
                aria-pressed={!!has}
                onClick={() => mark(has ? null : { symptoms: [], stage: null })}
                className={cx(
                  'ml-auto inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3.5 text-[14px] font-semibold max-[700px]:h-11 @max-[640px]:ml-0',
                  has ? 'bg-primary text-primary-fg' : 'border border-k-field bg-card text-k-accent hover:bg-k-8',
                )}
              >
                {has ? <Check size={16} aria-hidden /> : <Plus size={16} aria-hidden />}
                Mijozda shu bor
              </button>
            )}
          </div>
          <p className="mt-1.5 max-w-[70ch] text-[16px] leading-[1.5] text-k-strong">{x.plain}</p>
        </section>
        <section
          className={cx(
            CARD,
            'grid grid-cols-[minmax(0,1.1fr)_minmax(180px,264px)_minmax(0,0.85fr)] items-start gap-[18px] @max-[640px]:grid-cols-[minmax(0,1fr)_165px_minmax(0,1fr)] @max-[640px]:gap-2.5 @max-[540px]:grid-cols-[minmax(0,1fr)_150px]',
          )}
        >
          <div>
            <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2.5">
              <h3 className={cx(H3, 'text-k-accent')}>Belgilari</h3>
              {lead.own && <p className="text-[13px] text-subtle">Borini bosing</p>}
            </div>
            <ul className="-ml-2 grid gap-0.5">
              {numbered(x).map((s) => {
                const yes = on.includes(s.text);
                const body = (
                  <>
                    <i className={cx(NUMBER, yes ? 'bg-primary text-primary-fg' : 'bg-k-13 text-k-accent')}>
                      {yes ? <Check size={14} strokeWidth={3} aria-hidden /> : s.no}
                    </i>
                    {s.text}
                  </>
                );
                const row = 'flex w-full items-start gap-2 rounded-[9px] px-2 py-1 text-left';
                return (
                  <li key={s.text}>
                    {!s.no ? (
                      <p className="mx-2 my-1 rounded-[9px] bg-warning-soft px-2.5 py-1.5 text-warning-strong">
                        {s.text}
                      </p>
                    ) : lead.own ? (
                      <button
                        type="button"
                        aria-pressed={yes}
                        aria-label={s.text}
                        onClick={() => tap(s.text)}
                        className={cx(row, 'max-[700px]:min-h-11', yes ? 'bg-k-13 font-semibold' : 'hover:bg-k-8')}
                      >
                        {body}
                      </button>
                    ) : (
                      <div className={cx(row, yes && 'bg-k-13 font-semibold')}>{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
          <BodyMap illness={x} on={on} />
          <div className="@max-[540px]:col-span-full">
            <h3 className={cx(H3, 'mb-3 text-danger-strong')}>Davolanmasa</h3>
            <ul className="grid gap-2.5">
              {x.consequences.map((c, i) => (
                <li key={c.title} className="flex gap-2">
                  <i className={cx(NUMBER, 'bg-[#b3322f] text-white')}>{LETTERS[i]}</i>
                  <span className="text-k-strong">
                    <b className="block font-semibold text-fg">{c.title}</b>
                    {c.text}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <Stages
          illness={x}
          gender={health.gender}
          value={typed[x.id] ?? ''}
          onChange={(v) => setTyped({ ...typed, [x.id]: v })}
          stage={has?.stage ?? null}
          pick={lead.own ? (stage) => mark({ symptoms: on, stage }) : null}
        />
        <Products illness={x} health={health} />
        <section data-later className={CARD}>
          <h3 className={cx(H3, 'mb-3')}>Tananing ichida nima bo‘ladi?</h3>
          <div className="grid grid-cols-[minmax(0,1fr)_24px_minmax(0,1fr)] gap-3 @max-[640px]:grid-cols-2 @max-[640px]:gap-2.5">
            <Inside illness={x} ill={false} />
            <ArrowRight size={20} aria-hidden className="self-center text-subtle @max-[640px]:hidden" />
            <Inside illness={x} ill />
          </div>
        </section>
        {x.nutrients.length > 0 && (
          <section data-later className={CARD}>
            <h3 className={cx(H3, 'mb-3')}>Qaysi vitamin va element yordam beradi?</h3>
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
        )}
        <section data-later className={CARD}>
          <h3 className={cx(H3, 'mb-3')}>Shifokor qanday davolaydi?</h3>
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
            <h3 className={cx(H3, 'mb-3')}>Savdo skripti</h3>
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
      <OnCall illness={x} health={health} typed={typed} setTyped={setTyped} />
    </div>
  );
}

/** From light to heavy: the client's number points at one, a tap marks it for the client. */
function Stages({
  illness: x,
  gender,
  value,
  onChange,
  stage,
  pick,
}: {
  illness: Illness;
  gender: string | null;
  value: string;
  onChange: (v: string) => void;
  stage: string | null;
  /** null: only to read */
  pick: ((stage: string | null) => void) | null;
}) {
  const zones = zonesOf(x, gender);
  const at = readScale(x, zones, value);
  return (
    <section aria-label="Bosqichlari" className={CARD}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className={H3}>{x.stages.heading ?? 'Bosqichlari'}</h3>
        {pick && <p className="text-[13px] text-subtle">Mijoznikini bosing</p>}
      </div>
      <ol className="grid auto-cols-fr grid-flow-col gap-2 @max-[640px]:grid-flow-row">
        {x.stages.list.map((s) => {
          const yes = s.name === stage;
          const here = at?.zone.stage === s.name;
          const body = (
            <>
              <span className="flex items-start justify-between gap-2">
                <b className="font-semibold text-fg">{s.name}</b>
                {yes && (
                  <span className="mt-px flex size-[18px] flex-none items-center justify-center rounded-full bg-primary text-primary-fg">
                    <Check size={12} strokeWidth={3} aria-hidden />
                  </span>
                )}
              </span>
              <span className="mt-0.5 block text-[13.5px] leading-[1.4] text-k-strong">{s.text}</span>
              {here && !yes && (
                <span className={cx('mt-1 block text-[13px] font-semibold', SAY[s.tone])}>
                  Raqam shuni ko‘rsatyapti
                </span>
              )}
            </>
          );
          const box = cx(
            'relative block h-full w-full overflow-hidden rounded-xl border px-3 pt-3.5 pb-2.5 text-left before:absolute before:inset-x-0 before:top-0 before:h-1.5',
            s.tone === 'ok' ? 'before:bg-[#3aa66b]' : s.tone === 'mid' ? 'before:bg-[#e0a43a]' : 'before:bg-[#d9534f]',
            yes ? 'border-k-accent bg-k-8 shadow-[0_0_0_1px_var(--link)]' : here ? 'border-k-dim' : 'border-line',
          );
          return (
            <li key={s.name}>
              {pick ? (
                <button
                  type="button"
                  aria-pressed={yes}
                  onClick={() => pick(yes ? null : s.name)}
                  className={cx(box, !yes && 'hover:border-k-accent')}
                >
                  {body}
                </button>
              ) : (
                <div className={box}>{body}</div>
              )}
            </li>
          );
        })}
      </ol>
      {x.scale && (
        <div className="mt-4 border-t border-line pt-3.5">
          <label className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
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
                  'flex flex-1 items-center justify-center px-1 py-1.5 text-center text-[13.5px] font-medium first:rounded-l-[9px] last-of-type:rounded-r-[9px]',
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
          <p
            role="status"
            className={cx('mt-2.5 leading-[1.45]', at ? cx('font-medium', SAY[at.zone.tone]) : 'text-subtle')}
          >
            {at ? at.zone.say : 'Mijoz aytgan raqamni yozing, qaysi bosqich ekani chiqadi.'}
          </p>
        </div>
      )}
    </section>
  );
}

const VERDICT: Record<Verdict, { text: string; tone: string; Icon: LucideIcon }> = {
  fit: { text: 'To‘g‘ri kelishi mumkin', tone: ZONE.ok, Icon: ThumbsUp },
  care: { text: 'Ehtiyot bo‘ling', tone: ZONE.mid, Icon: TriangleAlert },
  none: { text: 'Aloqasi yo‘q', tone: '', Icon: CircleSlash },
  no: { text: 'Taklif qilmang', tone: ZONE.hi, Icon: CircleSlash },
};

/** Which product fits this illness and this very client. */
function Products({ illness: x, health }: { illness: Illness; health: ClientHealth }) {
  const { lead, act, say, setEdit, setTab } = useCard();
  const [busy, setBusy] = useState(false);
  const list = adviseProducts(x.id, health, health.products);
  const good = list.filter((a) => a.verdict === 'fit' || a.verdict === 'care');
  const rest = list.filter((a) => !good.includes(a));
  const choose = async (a: Advice) => {
    setBusy(true);
    const r = await act(() => saveField(lead.id, 'product_id', a.id), true);
    setBusy(false);
    if (r.ok) say(`Mahsulot tanlandi: ${a.name}`);
  };
  return (
    <section aria-label="Qaysi mahsulot to‘g‘ri keladi?" className={CARD}>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className={H3}>Qaysi mahsulot to‘g‘ri keladi?</h3>
        <Draft />
        {(!health.gender || health.age === null) && lead.own && (
          <button
            type="button"
            onClick={() => {
              setEdit('age');
              if (window.matchMedia('(max-width: 700px)').matches) setTab('info');
            }}
            className="ml-auto min-h-8 text-[13.5px] font-medium text-warning-strong underline max-[700px]:min-h-11 @max-[640px]:ml-0"
          >
            Aniqroq bo‘lishi uchun yoshi va jinsini kiriting
          </button>
        )}
      </div>
      {good.length ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-3">
          {good.map((a) => {
            const v = VERDICT[a.verdict];
            return (
              <article key={a.id} data-verdict={a.verdict} className="flex flex-col rounded-xl bg-muted p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-[15.5px] font-semibold">{a.name}</h4>
                  <span
                    className={cx(
                      'inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[13px] font-semibold',
                      v.tone,
                    )}
                  >
                    <v.Icon size={14} aria-hidden />
                    {v.text}
                  </span>
                </div>
                <p className="mt-1.5">{a.why}</p>
                {[...a.risks, a.info!.care].map((t) => (
                  <p key={t} className="mt-1.5 flex gap-1.5 text-[13.5px] text-warning-strong">
                    <CircleAlert size={15} aria-hidden className="mt-0.5 flex-none" />
                    {t}
                  </p>
                ))}
                <Contents advice={a} />
                {lead.own &&
                  (a.id === health.chosen ? (
                    <p className="mt-auto flex items-center gap-1.5 pt-3 text-[14px] font-semibold text-success-strong">
                      <Check size={16} aria-hidden /> Kartada tanlangan
                    </p>
                  ) : (
                    <div className="mt-auto pt-3">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void choose(a)}
                        className="h-9 rounded-[10px] border border-k-field bg-card px-3.5 text-[14px] font-semibold text-k-accent hover:bg-k-8 max-[700px]:h-11"
                      >
                        Shuni tanlash
                      </button>
                    </div>
                  ))}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="rounded-xl bg-muted px-3.5 py-3">
          <b className="font-semibold">Bu muammoga aniq to‘g‘ri keladigan mahsulotimiz yo‘q.</b> Mijozga shunday deng va
          shifokorga borishini maslahat bering. «Shu kasallikka yordam beradi» demang.
        </p>
      )}
      <ul className="mt-3 grid gap-1 text-[13.5px]">
        {rest.map((a) => (
          <li key={a.id} data-verdict={a.verdict} className="flex flex-wrap gap-x-2">
            <b className="font-semibold">{a.name}</b>
            <span className={a.verdict === 'no' ? 'text-danger-strong' : 'text-subtle'}>
              {a.verdict === 'no' ? `Taklif qilmang. ${a.why}` : a.why}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What is in the product, from its page on our site. */
function Contents({ advice: { info } }: { advice: Advice }) {
  if (!info) return null;
  return (
    <details className="mt-2 text-[13.5px]">
      <summary className="min-h-7 cursor-pointer py-1 font-medium text-k-accent">Tarkibi</summary>
      <p className="mt-1">{info.about}</p>
      <dl className="mt-1.5 grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-x-4">
        {info.contents.map((c) => (
          <div key={c.name} className="flex justify-between gap-2 border-b border-line py-0.5">
            <dt>{c.name}</dt>
            {c.amount && <dd className="font-semibold whitespace-nowrap">{c.amount}</dd>}
          </div>
        ))}
      </dl>
      <p className="mt-1.5 text-subtle">
        {info.note}{' '}
        <a href={info.url} target="_blank" rel="noopener noreferrer" className="text-k-accent underline">
          Sayt
        </a>
      </p>
    </details>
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

const H4 = 'col-span-full mt-3.5 mb-2 text-[14.5px] font-semibold';

/** What to do in the call itself: when to send to a doctor, what to ask (saved with the client) and what to say. */
function OnCall({ illness: x, health, typed, setTyped }: Page) {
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
      <Objections rows={health.objections} product={health.chosen} className="col-span-full mt-3.5" />
      <h4 className={H4}>Aytmang</h4>
      <p className="col-span-full text-danger-strong">{NEVER}</p>
    </aside>
  );
}
