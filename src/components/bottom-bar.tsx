'use client';
import { Ellipsis } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef, useState } from 'react';
import type { News } from '@/features/notifications/queries';
import { badgeText, isActive, navItems, type NavItem } from './nav-items';
import { OperatorSettings, PasswordDialog, type Person } from './operator-menu';
import { Overlay } from './overlay';
import { cx } from './ui';

/** Phones and tablets: the menu under the thumb. What does not fit is in "Yana", with the operator's settings. */
export function BottomBar({ me, demo, news }: { me: Person; demo: boolean; news: News }) {
  const pathname = usePathname();
  const [more, setMore] = useState(false);
  const [password, setPassword] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const { work, team, grow, admin } = navItems(me.role, news);
  // The ROP and the admin answer orders all day (B1.4): their list takes the place an operator has for "Analitika".
  const fourth = team[0] ?? grow[0];
  // B1.5: a phone keeps four buttons; "Buyurtmalar" is the first line of "Yana".
  const orders = work.filter((n) => n.href === '/buyurtmalar');
  const daily = work.filter((n) => n.href !== '/buyurtmalar');
  const main = fourth ? [...daily, fourth] : daily;
  const rest = [...orders, ...grow, ...team, ...admin].filter((n) => n !== fourth);
  const inMore = pathname === '/profil' || rest.some((n) => isActive(n.href, pathname));

  // What is late in "Yana" shows on its button, or nobody on a phone would know.
  const hidden = rest.reduce((n, r) => n + (r.badge?.n ?? 0), 0);
  const count = (badge: NonNullable<NavItem['badge']>, extra: string) =>
    badge.n > 0 && (
      <span
        data-count
        className={cx(
          'h-[18px] min-w-[18px] rounded-[9px] px-[5px] text-center text-[11px] leading-[18px] font-semibold tabular-nums',
          extra,
          badge.late ? 'bg-danger-solid text-danger-solid-fg' : 'bg-primary text-primary-fg',
        )}
      >
        <span className="sr-only">{badge.title}: </span>
        {badgeText(badge.n)}
      </span>
    );
  const corner = 'absolute top-[3px] left-[calc(50%+4px)]';

  const look = (active: boolean) =>
    cx(
      'relative flex h-[58px] min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-2xl text-xs whitespace-nowrap',
      active ? 'font-semibold text-primary-strong' : 'font-medium text-subtle',
    );
  const pill = (active: boolean) =>
    cx('flex h-7 w-12 items-center justify-center rounded-2xl', active && 'bg-primary-soft');
  const item = (n: NavItem) => {
    const active = isActive(n.href, pathname);
    return (
      <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={look(active)}>
        <span className={pill(active)}>
          <n.icon className="size-5" aria-hidden />
        </span>
        {n.label}
        {n.badge && count(n.badge, corner)}
      </Link>
    );
  };

  return (
    <div className="nv lg:hidden print:hidden">
      <nav
        aria-label="Asosiy menyu"
        className="fixed inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom,0px))] z-40 flex h-[62px] rounded-[22px] bg-n-strip px-1 py-0.5 shadow-n-strip"
      >
        {main.map(item)}
        <button
          ref={moreButton}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={more}
          onClick={() => setMore(true)}
          className={look(inMore)}
        >
          <span className={pill(inMore)}>
            <Ellipsis className="size-5" aria-hidden />
          </span>
          Yana
          {count({ n: hidden, late: true, title: 'kutmoqda' }, corner)}
        </button>
      </nav>
      {more && (
        <Overlay title="Yana" onClose={() => setMore(false)} returnFocus={moreButton}>
          <div className="nv -m-2 flex flex-col text-sm leading-[1.35]">
            <nav aria-label="Boshqa bo‘limlar">
              {rest.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  onClick={() => setMore(false)}
                  aria-current={isActive(n.href, pathname) ? 'page' : undefined}
                  className="flex h-11 items-center gap-3 rounded-xl px-3 font-medium hover:bg-muted aria-[current]:bg-primary-soft aria-[current]:font-semibold aria-[current]:text-primary-strong"
                >
                  <n.icon className="size-[19px] text-subtle" aria-hidden /> {n.label}
                  {n.badge && count(n.badge, 'ml-auto')}
                </Link>
              ))}
            </nav>
            <div className="mx-1 my-[7px] h-px bg-line" />
            <OperatorSettings
              me={me}
              onClose={() => setMore(false)}
              onPassword={() => {
                setMore(false);
                setPassword(true);
              }}
            />
            {demo && <p className="px-3 pt-2 text-[13px] text-warning">Demo rejim: barcha ma’lumotlar soxta</p>}
          </div>
        </Overlay>
      )}
      {password && <PasswordDialog onClose={() => setPassword(false)} returnFocus={moreButton} />}
    </div>
  );
}
