'use client';
import { useRouter } from 'next/navigation';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { changeStage, markChatRead } from '../actions';
import type { ActionResult } from '@/lib/action';
import { updateOrder } from '@/features/delivery/actions';
import { STAGE_LABEL, type Role, type Stage } from '@/lib/labels';
import type { OrderInput } from '../schemas';
import type { CardField } from '../actions';
import type { Action } from '../stage-rules';
import { CHAT_EVENT, MESSAGE_EVENT } from './shortcuts';
import type { TalkFilter } from './talk';

export type CardTab = 'chat' | 'info' | 'scripts' | 'orders';

/** What every part of the card needs to know about the client it shows. */
export interface CardLeadView {
  id: string;
  name: string;
  phone: string;
  stage: Stage;
  version: number;
  me: string;
  role: Role;
  /** false: a colleague mentioned in the talk; reads the card and answers there, changes nothing else */
  own: boolean;
  /** stages the lead can move to */
  allowed: Action[];
  /** the order of this lead while it can be corrected: the order window writes into it (B1.4) */
  fix: { order: string; version: number } | null;
}

type Tone = 'ok' | 'warn' | 'bad';
interface Say {
  text: string;
  tone: Tone;
  /** a new number for every message, so the same words show again */
  n: number;
}

interface Card {
  lead: CardLeadView;
  tab: CardTab;
  setTab: (t: CardTab) => void;
  filter: TalkFilter;
  setFilter: (f: TalkFilter) => void;
  toast: Say | null;
  say: (text: string, tone?: Tone) => void;
  /** Runs a server action; a refusal is told to the user in its own words. */
  act: <T>(run: () => Promise<ActionResult<T>>, refresh?: boolean) => Promise<ActionResult<T>>;
  /** Moves the lead to a stage. */
  move: (stage: Action, payload?: Record<string, unknown>) => Promise<boolean>;
  moving: boolean;
  /** the stage whose question stands under the stages */
  asked: Action | null;
  ask: (stage: Action | null) => void;
  /** the answer of the client panel that is being typed */
  edit: CardField | null;
  setEdit: (field: CardField | null) => void;
  /** the open illness page; null: the one of this client */
  illness: string | null;
  openIllness: (id: string) => void;
  /** "Ko‘tarmadi" for the 5th time: offer to close */
  suggest: boolean;
  setSuggest: (v: boolean) => void;
  /** the message shown with a ring around it */
  lit: number | null;
  /** my message that was just written */
  fresh: number | null;
  setFresh: (id: number | null) => void;
  go: (message: number) => void;
  /** the order window is open */
  order: boolean;
  openOrder: () => void;
  closeOrder: () => void;
  saveOrder: (order: OrderInput) => Promise<ActionResult>;
}

const Context = createContext<Card | null>(null);
export function useCard(): Card {
  const c = use(Context);
  if (!c) throw new Error('useCard outside the card');
  return c;
}

const OFFLINE = { ok: false as const, code: 'NETWORK', error: 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.' };

export function CardProvider({
  lead,
  unread,
  startOrder,
  startAsk,
  children,
}: {
  lead: CardLeadView;
  /** somebody wrote to me here and I have not seen it */
  unread: boolean;
  startOrder: boolean;
  /** a stage to ask about right away (a link from another page) */
  startAsk: Action | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<CardTab>('chat');
  const [filter, setFilter] = useState<TalkFilter>('all');
  const [toast, setToast] = useState<Say | null>(null);
  const [moving, setMoving] = useState(false);
  const [suggest, setSuggest] = useState(false);
  const [lit, setLit] = useState<number | null>(null);
  const [fresh, setFresh] = useState<number | null>(null);
  const [order, setOrder] = useState(startOrder);
  const [asked, ask] = useState<Action | null>(startAsk);
  const [edit, setEdit] = useState<CardField | null>(null);
  const [illness, setIllness] = useState<string | null>(null);
  const busy = useRef(false);
  const count = useRef(0);

  const say = useCallback((text: string, tone: Tone = 'ok') => {
    count.current += 1;
    setToast({ text, tone, n: count.current });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.tone === 'bad' ? 8000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const act = useCallback<Card['act']>(
    async (run, refresh = false) => {
      const r = await run().catch(() => OFFLINE);
      if (!r.ok) {
        // Somebody else changed the lead meanwhile: show how it is now.
        if (r.code === 'STALE_STAGE') router.refresh();
        say(r.error, 'bad');
      } else if (refresh) router.refresh();
      return r;
    },
    [router, say],
  );

  const move = useCallback<Card['move']>(
    async (stage, payload = {}) => {
      if (busy.current) return false;
      busy.current = true;
      setMoving(true);
      const r = await act(() => changeStage({ ...payload, lead: lead.id, stage, expected_version: lead.version }));
      busy.current = false;
      setMoving(false);
      if (!r.ok) return false;
      setSuggest(Boolean((r.data as { suggest_close?: boolean } | undefined)?.suggest_close));
      say(`Saqlandi: ${STAGE_LABEL[stage]}`);
      return true;
    },
    [act, lead.id, lead.version, say],
  );

  const openIllness = useCallback((id: string) => {
    setIllness(id);
    setTab('scripts');
  }, []);

  const openOrder = useCallback(() => setOrder(true), []);
  const closeOrder = useCallback(() => setOrder(false), []);
  const saveOrder = useCallback<Card['saveOrder']>(
    async (o) => {
      const fix = lead.fix;
      const r: ActionResult<{ approval?: string }> = await (
        fix
          ? updateOrder({ order: fix.order, expected_version: fix.version, ...o })
          : changeStage({ lead: lead.id, stage: 'confirmed', expected_version: lead.version, order: o }).then((x) =>
              x.ok ? { ok: true as const } : x,
            )
      ).catch(() => OFFLINE);
      if (!r.ok) {
        if (r.code === 'STALE_STAGE' || r.code === 'STALE_DELIVERY') router.refresh();
        return r;
      }
      if (fix) router.refresh();
      setOrder(false);
      setTab('chat');
      setFilter('all');
      say(
        fix
          ? r.data?.approval === 'ok'
            ? 'Zakaz qayta yuborildi: logistikada'
            : 'Zakaz ROP tasdig‘iga yuborildi'
          : `Saqlandi: ${STAGE_LABEL.confirmed}`,
      );
      return r;
    },
    [lead.id, lead.version, lead.fix, router, say],
  );

  const go = useCallback((id: number) => {
    setTab('chat');
    setFilter('all');
    setLit(id);
    // After the tab and the filter are drawn.
    setTimeout(() => document.getElementById(`m${id}`)?.scrollIntoView({ block: 'center' }), 80);
  }, []);
  useEffect(() => {
    if (lit === null) return;
    const t = setTimeout(() => setLit(null), 2600);
    return () => clearTimeout(t);
  }, [lit]);
  // "Chat" opens a card at one message: by the address, or by an event when this card is open already.
  useEffect(() => {
    const t = setTimeout(() => {
      const m = /^#m(\d+)$/.exec(window.location.hash);
      if (m) go(Number(m[1]));
    });
    const on = (e: Event) => go((e as CustomEvent<number>).detail);
    window.addEventListener(MESSAGE_EVENT, on);
    return () => {
      clearTimeout(t);
      window.removeEventListener(MESSAGE_EVENT, on);
    };
  }, [go]);

  useEffect(() => {
    if (!unread) return;
    void markChatRead(lead.id)
      .then(() => window.dispatchEvent(new Event(CHAT_EVENT)))
      .catch(() => undefined);
  }, [unread, lead.id]);

  const value = useMemo<Card>(
    () => ({
      lead,
      tab,
      setTab,
      filter,
      setFilter,
      toast,
      say,
      act,
      move,
      moving,
      asked,
      ask,
      edit,
      setEdit,
      illness,
      openIllness,
      suggest,
      setSuggest,
      lit,
      fresh,
      setFresh,
      go,
      order,
      openOrder,
      closeOrder,
      saveOrder,
    }),
    [
      lead,
      tab,
      filter,
      toast,
      say,
      act,
      move,
      moving,
      asked,
      edit,
      illness,
      openIllness,
      suggest,
      lit,
      fresh,
      go,
      order,
      openOrder,
      closeOrder,
      saveOrder,
    ],
  );
  return <Context value={value}>{children}</Context>;
}
