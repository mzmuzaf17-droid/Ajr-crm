'use client';
import { Bell, ChevronRight, CircleAlert, MessagesSquare, PackageX, UserPlus, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { badgeText } from '@/components/nav-items';
import { cx } from '@/components/ui';
import { useMessages, Words } from '@/features/chat/chat-button';
import { RETURN_REASON_LABEL } from '@/features/delivery/rules';
import { chatWhen, money } from '@/lib/format';
import { ROLE_LABEL } from '@/lib/labels';

/**
 * "Xabarlar": one button for everything that came to me — messages of colleagues and new leads, unread first.
 * Late tasks are one line at the bottom; they are in the menu too, so they do not count in the badge.
 */
export function MessagesButton({
  className,
  floating,
}: {
  className: string;
  /** The button stands in a corner of the screen: on a phone its list takes the width of the screen. */
  floating?: boolean;
}) {
  const chat = useMessages();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  if (!chat) return null;
  const { threads, news } = chat;
  const count = threads.filter((t) => t.unread).length + news.unseen + news.atkazUnseen;
  const close = () => setOpen(false);

  const rows = [
    ...threads.map((t) => ({
      key: `m${t.lead}`,
      at: t.at,
      unread: t.unread,
      node: (
        <Row
          icon={MessagesSquare}
          title={t.role ? `${t.who}, ${t.role === 'operator' ? 'operator' : ROLE_LABEL[t.role]}` : t.who}
          at={t.at}
          unread={t.unread}
          onClick={() => (close(), chat.open(t))}
        >
          {t.customer}: <Words thread={t} me={chat.me} />
        </Row>
      ),
    })),
    ...news.leads.map((l) => ({
      key: `l${l.id}`,
      at: l.at,
      unread: l.unread,
      node: (
        <Row icon={UserPlus} title="Yangi lid" at={l.at} unread={l.unread} href={`/lid/${l.id}`} onClick={close}>
          {l.full_name} qo‘ng‘iroq kutmoqda
        </Row>
      ),
    })),
    // B1.5: the courier brought the order back; the operator should know why at once.
    ...news.atkaz.map((a) => ({
      key: `a${a.id}`,
      at: a.at,
      unread: a.unread,
      node: (
        <Row
          icon={PackageX}
          title={`Atkaz: ${a.full_name}`}
          at={a.at}
          unread={a.unread}
          href={`/lid/${a.id}`}
          onClick={close}
        >
          {[
            a.items,
            money(a.total),
            a.reason && `sabab: ${RETURN_REASON_LABEL[a.reason].toLowerCase()}`,
            a.courier && `kuryer ${a.courier}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Row>
      ),
    })),
  ].sort((a, b) => Number(b.unread) - Number(a.unread) || b.at.localeCompare(a.at));
  // More Atkaz than shown: one line to all of them on the "Buyurtmalar" page.
  const moreAtkaz = news.atkazCount - news.atkaz.length;
  if (moreAtkaz > 0) {
    const unread = news.atkazUnseen > news.atkaz.filter((a) => a.unread).length;
    rows.push({
      key: 'atkaz-rest',
      at: '',
      unread,
      node: (
        <Row icon={PackageX} title="Atkaz" unread={unread} href="/buyurtmalar?bolim=atkaz" onClick={close}>
          Yana {moreAtkaz} ta zakaz qaytdi (3 kun ichida)
        </Row>
      ),
    });
  }
  // The new leads that are not shown one by one stand right after the last of them.
  const rest = news.newLeads - news.leads.length;
  if (rest > 0) {
    const last = rows.findLastIndex((r) => r.key.startsWith('l'));
    const unread = news.unseen > news.leads.filter((l) => l.unread).length;
    rows.splice(last + 1, 0, {
      key: 'rest',
      at: '',
      unread,
      node: (
        <Row icon={UserPlus} title="Yangi lidlar" unread={unread} href="/lidlar?view=list&etap=new" onClick={close}>
          Yana {rest} ta mijoz qo‘ng‘iroq kutmoqda
        </Row>
      ),
    });
  }

  return (
    <div ref={box} className="md:relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={count ? `Xabarlar, ${count} ta yangi` : 'Xabarlar'}
        title="Xabarlar"
        className={cx('relative', className)}
      >
        <Bell className="size-[18px]" aria-hidden />
        {count > 0 && (
          <span
            aria-hidden
            className="absolute -top-[3px] -right-[3px] h-[18px] min-w-[18px] rounded-[9px] bg-primary px-1 text-center text-[11px] leading-[18px] font-semibold text-primary-fg tabular-nums"
          >
            {badgeText(count)}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Xabarlar"
          className={cx(
            'z-10 flex max-h-[min(600px,calc(100dvh-9.5rem))] flex-col rounded-[20px] bg-n-pop p-2 text-left leading-5 text-fg shadow-n-pop md:absolute md:top-[54px] md:right-0 md:w-[372px]',
            floating
              ? 'max-md:fixed max-md:inset-x-2 max-md:top-[4.25rem]'
              : 'max-md:absolute max-md:inset-x-0 max-md:top-[calc(100%+4px)]',
          )}
        >
          <div className="flex h-10 flex-none items-center justify-between pr-1 pl-3">
            <h2 className="text-[15px] font-semibold">Xabarlar</h2>
            {count > 0 && (
              <button
                type="button"
                onClick={chat.readAll}
                className="h-9 rounded-full px-2 text-[13px] font-semibold text-primary hover:bg-muted"
              >
                Hammasi o‘qildi
              </button>
            )}
          </div>
          <ul className="min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
            {rows.map((r) => (
              <li key={r.key}>{r.node}</li>
            ))}
            {rows.length === 0 && <li className="px-3 py-3 text-[13px] text-subtle">Yangi xabar yo‘q</li>}
          </ul>
          {news.lateCalls > 0 && (
            <Link
              href="/lidlar?view=list&etap=new"
              onClick={close}
              className="mt-1.5 flex min-h-11 flex-none items-center gap-2.5 rounded-[14px] bg-muted px-3 text-[13px] font-medium"
            >
              <CircleAlert className="size-4 shrink-0 text-danger" aria-hidden />
              {news.lateCalls} ta yangi lidga 15 daqiqada qo‘ng‘iroq qilinmagan
              <span className="ml-auto flex items-center font-semibold text-primary">
                Ko‘rish <ChevronRight className="size-4" aria-hidden />
              </span>
            </Link>
          )}
          {news.overdue > 0 && (
            <Link
              href="/vazifalar"
              onClick={close}
              className="mt-1.5 flex h-11 flex-none items-center gap-2.5 rounded-[14px] bg-muted px-3 text-[13px] font-medium"
            >
              <CircleAlert className="size-4 shrink-0 text-danger" aria-hidden />
              {news.overdue} ta vazifa kechikkan
              <span className="ml-auto flex items-center font-semibold text-primary">
                Ko‘rish <ChevronRight className="size-4" aria-hidden />
              </span>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function Row({
  icon: Icon,
  title,
  at,
  unread,
  href,
  onClick,
  children,
}: {
  icon: LucideIcon;
  title: string;
  at?: string;
  unread: boolean;
  href?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  const inside = (
    <>
      <span
        aria-hidden
        className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-n-avatar text-primary"
      >
        <Icon className="size-[17px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate font-semibold">
            {title}
            {unread && <span className="sr-only"> (yangi)</span>}
          </span>
          {at && <span className="shrink-0 text-[12.5px] text-subtle tabular-nums">{chatWhen(at)}</span>}
        </span>
        <span className="line-clamp-2 text-[13px] leading-[18px] [overflow-wrap:anywhere] text-subtle">{children}</span>
      </span>
      <span aria-hidden className={cx('size-2 shrink-0 rounded-full', unread && 'bg-primary')} />
    </>
  );
  const look = 'flex min-h-14 w-full items-center gap-[11px] rounded-[14px] px-3 py-[7px] text-left hover:bg-muted';
  return href ? (
    <Link href={href} onClick={onClick} className={look}>
      {inside}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={look}>
      {inside}
    </button>
  );
}
