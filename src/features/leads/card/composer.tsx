'use client';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/components/ui';
import { ClaimWarning } from '@/features/claims/claim-warning';
import { createTask } from '@/features/tasks/actions';
import { browserStore, clearDraft, readDraft, writeDraft } from '@/lib/drafts';
import { useNow } from '@/lib/use-now';
import { addNote } from '../actions';
import { TASK_TIMES, times } from './asks';
import { useCard } from './card-context';
import { useCardShortcut } from './card-keys';
import { BoltIcon, CheckIcon, CloseIcon, ReplyIcon, SlidersIcon, UpIcon } from './icons';
import { DayTime } from './kit';
import { QuickNotes, type MyTemplate } from './quick-notes';
import { ANSWER_EVENT } from './shortcuts';
import {
  atQuery,
  brief,
  matchColleagues,
  mentionsIn,
  unclearName,
  type Colleague,
  type TalkCall,
  type TalkDay,
  type TalkMessage,
} from './talk';

type Mode = 'note' | 'task';
type Said = TalkMessage | TalkCall;
const call = (m: Said | null) => (m?.by.tag ? `@${m.by.tag} ` : '');

/** The box under the talk: "Izoh" (with "@" and answers) or "Vazifa" (with a time). Enter sends. Keys: N and T. */
export function Composer({ days, staff, templates }: { days: TalkDay[]; staff: Colleague[]; templates: MyTemplate[] }) {
  const { lead, toast, say, act, setTab, setFilter, setFresh } = useCard();
  const now = useNow();
  const box = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>('note');
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  /** where the caret goes after a text change made by a button */
  const jump = useRef<number | null>(null);
  const [replyId, setReplyId] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [atOff, setAtOff] = useState(false);
  const [quick, setQuick] = useState(false);
  const [settings, setSettings] = useState(false);
  const [mine, setMine] = useState(templates);
  const [when, setWhen] = useState('tomorrow');
  const [custom, setCustom] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const said = useMemo(
    () => days.flatMap((d) => d.items).filter((x): x is Said => x.type === 'msg' || x.type === 'call'),
    [days],
  );
  const target = mode === 'note' ? (said.find((x) => x.id === replyId) ?? null) : null;
  const query = mode === 'note' && !atOff ? atQuery(text, caret) : null;
  const found = query === null ? [] : matchColleagues(staff, query);
  const at = Math.min(active, found.length - 1);
  const choices = times(TASK_TIMES, new Date(now));

  // An unsent note comes back after the page was closed by accident.
  useEffect(() => {
    const t = setTimeout(() => {
      const draft = readDraft(browserStore(), lead.id);
      if (draft) setText((v) => v || draft);
    });
    return () => clearTimeout(t);
  }, [lead.id]);

  const put = useCallback((t: string, to = t.length) => {
    jump.current = to;
    setText(t);
    setCaret(to);
  }, []);
  useLayoutEffect(() => {
    if (jump.current === null || !box.current) return;
    box.current.focus({ preventScroll: true });
    box.current.setSelectionRange(jump.current, jump.current);
    jump.current = null;
  });
  const type = (t: string, to: number) => {
    // The name of the one being answered was taken out: it is a note again.
    if (target && call(target) && !t.includes(call(target).trim())) setReplyId(null);
    setText(t);
    setCaret(to);
    setActive(0);
    setAtOff(false);
    if (mode === 'note') writeDraft(browserStore(), lead.id, t);
  };

  useEffect(() => {
    const answer = (e: Event) => {
      const m = said.find((x) => x.id === (e as CustomEvent<number>).detail);
      if (!m) return;
      const old = call(target);
      let t = mode === 'note' ? text : '';
      if (old && t.startsWith(old)) t = t.slice(old.length);
      const name = call(m);
      if (name && !t.includes(name.trim())) t = name + t;
      setMode('note');
      setReplyId(m.id);
      setAtOff(false);
      put(t);
    };
    window.addEventListener(ANSWER_EVENT, answer);
    return () => window.removeEventListener(ANSWER_EVENT, answer);
  }, [said, target, text, mode, put]);

  useCardShortcut(['note', 'task'], (a) => {
    setTab('chat');
    setMode(a === 'task' && lead.own ? 'task' : 'note');
    setTimeout(() => box.current?.focus());
  });

  const mention = (c: Colleague) => {
    const head = text.slice(0, caret).replace(/@[^\s@]*$/, `@${c.tag} `);
    const tail = text.slice(caret).replace(/^ /, '');
    if (!target) {
      // Naming somebody who wrote here answers their last message.
      const last = said.findLast((x) => x.type === 'msg' && x.by.id === c.id);
      if (last) setReplyId(last.id);
    }
    setActive(0);
    put(head + tail, head.length);
  };

  const send = async () => {
    const t = text.trim();
    if (saving) return;
    if (!t) return say(mode === 'note' ? 'Avval izoh yozing' : 'Vazifani yozing', 'warn');
    if (mode === 'task') {
      const c = choices.find((x) => x.key === when) ?? choices[0]!;
      const due = c.more ? custom : c.due;
      if (!due) return say('Kun va soatni tanlang', 'warn');
      setSaving(true);
      const r = await act(() => createTask({ title: t, due_at: due, lead_id: lead.id }));
      setSaving(false);
      if (!r.ok) return;
      put('');
      setMode('note');
      setTab('chat');
      return say('Vazifa qo‘yildi');
    }
    if (target && t === call(target).trim()) return say('Avval javobni yozing', 'warn');
    const twin = unclearName(t, staff);
    if (twin) return say(`${twin} ismli xodim bir nechta, ro‘yxatdan tanlang`, 'warn');
    const mentions = mentionsIn(t, staff);
    setSaving(true);
    const r = await act(() => addNote(lead.id, t, { ...(target ? { reply_to: target.id } : {}), mentions }));
    setSaving(false);
    if (!r.ok) return;
    clearDraft(browserStore(), lead.id);
    put('');
    setReplyId(null);
    setQuick(false);
    setTab('chat');
    setFilter('all');
    setFresh(r.data ?? null);
    say(mentions.length ? `Xabar ketdi: ${mentions.map((m) => m.tag).join(', ')}` : 'Izoh saqlandi');
  };

  const onKey = (e: React.KeyboardEvent) => {
    const n = found.length;
    if (e.nativeEvent.isComposing) return;
    if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setActive((at + (e.key === 'ArrowDown' ? 1 : -1) + n) % n);
    } else if (n && e.key === 'Escape') {
      e.preventDefault();
      setAtOff(true);
    } else if (target && e.key === 'Escape') {
      e.preventDefault();
      setReplyId(null);
    } else if (n && (e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) {
      e.preventDefault();
      mention(found[at]!);
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const tab = (m: Mode, label: string, key: string) => (
    <button
      type="button"
      aria-pressed={mode === m}
      aria-keyshortcuts={key}
      title={`${label} (${key})`}
      onClick={() => (setMode(m), setQuick(false), box.current?.focus())}
      className={cx(
        'min-h-8 rounded-2xl px-[13px] text-[13px] font-semibold max-[700px]:min-h-11',
        mode === m ? 'bg-k-on text-fg' : 'text-subtle',
      )}
    >
      {label}
    </button>
  );

  return (
    <div
      data-composer
      className="relative mx-3.5 mt-2 mb-3 flex flex-none flex-col gap-1.5 rounded-[25px] border border-k-field bg-card px-[7px] py-1.5 has-[textarea:focus]:border-k-accent has-[textarea:focus]:shadow-[0_0_0_1px_var(--link)] max-[700px]:mx-2 max-[700px]:mb-2.5"
    >
      {quick && (
        <div className="flex flex-wrap items-center gap-[7px]">
          {mine.map((q) => (
            <button
              key={q.id}
              type="button"
              onClick={() => {
                const t = `${text.trim() ? `${text.trim()} ` : ''}${q.text}.`;
                setQuick(false);
                writeDraft(browserStore(), lead.id, t);
                put(t);
              }}
              className="min-h-9 rounded-[30px] border border-k-field bg-card px-[13px] text-left text-[13px] font-semibold text-fg max-[700px]:min-h-11"
            >
              {q.text}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSettings(true)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-2xl px-2 text-[13px] font-semibold whitespace-nowrap text-k-accent max-[700px]:min-h-11"
          >
            <SlidersIcon size={15} />
            Sozlash
          </button>
        </div>
      )}
      {mode === 'task' && (
        <div role="group" aria-label="Vazifa vaqti" className="flex flex-wrap items-center gap-[7px]">
          {choices.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={when === c.key}
              onClick={() => (setWhen(c.key), setCustom(null))}
              className={cx(
                'min-h-[38px] rounded-[19px] border px-[13px] text-[13px] font-semibold text-fg max-[700px]:min-h-11',
                when === c.key ? 'border-k-accent bg-k-13' : 'border-k-field bg-card',
              )}
            >
              {c.label}
            </button>
          ))}
          {when === 'time' && <DayTime onChange={setCustom} />}
        </div>
      )}
      {found.length > 0 && (
        <div
          ref={list}
          role="listbox"
          id="at-list"
          aria-label="Xodimlar"
          className="absolute bottom-[calc(100%+6px)] left-2 z-[3] max-h-[262px] w-[268px] overflow-y-auto rounded-xl border border-line bg-k-pop p-[5px] shadow-k-menu [scrollbar-width:thin] max-[700px]:right-2 max-[700px]:w-auto"
        >
          {found.map((c, i) => (
            <button
              key={c.id}
              type="button"
              role="option"
              id={`at-${c.id}`}
              tabIndex={-1}
              aria-selected={i === at}
              // Keep the caret in the box: the name goes where it stands.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => mention(c)}
              className={cx(
                'flex min-h-[34px] w-full items-baseline gap-2 rounded-lg px-2.5 py-1.5 text-left text-[14px] font-semibold text-fg max-[700px]:min-h-11',
                i === at && 'bg-k-10',
              )}
            >
              {c.name}
              <span className="text-[13px] font-normal text-subtle">{c.sub}</span>
            </button>
          ))}
        </div>
      )}
      <div
        role="status"
        data-toast
        className="absolute right-[92px] bottom-[9px] z-[2] max-[700px]:right-1.5 max-[700px]:bottom-[calc(100%+7px)]"
      >
        {toast && (
          <span
            key={toast.n}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-[9px] px-[11px] py-1.5 text-[13px] font-semibold',
              toast.tone === 'ok'
                ? 'bg-success-soft text-success-strong'
                : toast.tone === 'warn'
                  ? 'bg-warning-soft text-warning-strong'
                  : 'bg-k-late text-k-late-fg',
            )}
          >
            {toast.tone === 'ok' && <CheckIcon size={14} />}
            {toast.text}
          </span>
        )}
      </div>
      {target && (
        <div
          data-reply
          className="flex min-h-[34px] items-center gap-2 rounded-[18px] bg-k-reply pr-[3px] pl-[13px] text-[13px] text-subtle"
        >
          <span aria-hidden className="flex text-k-accent">
            <ReplyIcon size={15} strokeWidth={2.2} />
          </span>
          <b className="flex-none font-semibold text-k-accent">
            {target.by.kind === 'me' ? 'O‘z yozuvingizga' : `${target.by.name}ga javob`}
          </b>
          <span className="min-w-0 flex-1 truncate">{brief(target)}</span>
          <button
            type="button"
            aria-label="Javobni bekor qilish"
            title="Javobni bekor qilish"
            onClick={() => (setReplyId(null), box.current?.focus())}
            className="flex size-8 flex-none items-center justify-center rounded-full text-subtle max-[700px]:min-h-11 max-[700px]:min-w-10"
          >
            <CloseIcon size={15} />
          </button>
        </div>
      )}
      <ClaimWarning text={text} />
      <div className="flex flex-wrap items-end gap-1">
        {lead.own && (
          <span role="group" aria-label="Nima yozasiz" className="flex flex-none rounded-[20px] bg-k-track p-0.5">
            {tab('note', 'Izoh', 'N')}
            {tab('task', 'Vazifa', 'T')}
          </span>
        )}
        <textarea
          ref={box}
          rows={1}
          aria-label={mode === 'note' ? 'Izoh' : 'Vazifa'}
          aria-autocomplete="list"
          aria-controls={found.length ? 'at-list' : undefined}
          aria-activedescendant={found.length ? `at-${found[at]!.id}` : undefined}
          placeholder={mode === 'note' ? 'Izoh yozing, @ bilan xodimni belgilang' : 'Nima qilish kerak?'}
          maxLength={mode === 'note' ? 2000 : 200}
          value={text}
          onChange={(e) => type(e.target.value, e.target.selectionStart)}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
          onKeyDown={onKey}
          className="field-sizing-content max-h-[110px] min-h-9 min-w-0 flex-[1_1_200px] resize-none rounded-lg bg-transparent px-2 py-[7px] text-[14px] leading-[1.55] text-fg max-[700px]:order-[-1] max-[700px]:flex-[1_1_100%] max-[700px]:text-[16px]"
        />
        <span className="ml-auto flex items-center gap-0.5">
          <button
            type="button"
            aria-label="Tezkor izoh"
            aria-expanded={quick}
            title="Tezkor izoh"
            onClick={() => (setQuick((q) => !q), setMode('note'))}
            className="mr-1 flex h-9 w-8 flex-none items-center justify-center rounded-2xl text-subtle max-[700px]:min-h-11 max-[700px]:min-w-10"
          >
            <BoltIcon size={17} />
          </button>
          <button
            type="button"
            aria-label={mode === 'note' ? 'Izohni saqlash' : 'Vazifani qo‘yish'}
            title={mode === 'note' ? 'Izohni saqlash' : 'Vazifani qo‘yish'}
            disabled={saving}
            onClick={() => void send()}
            className="flex size-9 flex-none items-center justify-center rounded-full bg-call text-call-fg disabled:opacity-60 max-[700px]:min-h-11 max-[700px]:min-w-11"
          >
            <UpIcon size={17} strokeWidth={2.4} />
          </button>
        </span>
      </div>
      {settings && <QuickNotes list={mine} onChange={setMine} onClose={() => setSettings(false)} />}
    </div>
  );
}
