'use client';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef } from 'react';
import type { News } from '@/features/notifications/queries';
import { money } from '@/lib/format';
import { STAGE_LABEL, stageStyle } from '@/lib/labels';
import { LogoMark } from './logo';
import { badgeText, isActive, navItems, type NavItem } from './nav-items';
import { OperatorMenu, type Person } from './operator-menu';
import { cx } from './ui';

/** The left panel (U33): menu with counts, recently opened clients, month plan, and the operator at the bottom. */
export function SidePanel({
  me,
  demo,
  news,
  folded,
  onFold,
}: {
  me: Person;
  demo: boolean;
  news: News;
  folded: boolean;
  onFold: () => void;
}) {
  const pathname = usePathname();
  const { work, team, grow, admin } = navItems(me.role, news);
  // The two buttons stand in for each other: the focus goes to the one that came.
  const head = useRef<HTMLDivElement>(null);
  const turn = () => {
    onFold();
    requestAnimationFrame(() => head.current?.querySelector('button')?.focus({ preventScroll: true }));
  };
  const item = (n: NavItem) => {
    const active = isActive(n.href, pathname);
    return (
      <Link
        key={n.href}
        href={n.href}
        title={folded ? n.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cx(
          'relative flex h-10 flex-none items-center gap-3 rounded-xl whitespace-nowrap',
          folded ? 'justify-center' : 'px-3',
          active
            ? 'bg-n-on font-semibold text-primary-strong shadow-n-on'
            : 'font-medium text-n-item hover:bg-n-hover hover:text-fg',
        )}
      >
        <n.icon className="size-[19px] shrink-0" aria-hidden />
        <span className={cx(folded && 'sr-only')}>{n.label}</span>
        {!!n.badge?.n && (
          <span
            data-count
            title={`${n.badge.n} ta ${n.badge.title}`}
            className={cx(
              'text-center font-semibold tabular-nums',
              folded
                ? 'absolute top-px right-0 h-[18px] min-w-[18px] rounded-[9px] px-1 text-[11px] leading-[18px]'
                : 'ml-auto h-[22px] min-w-6 rounded-[11px] px-[7px] text-[12.5px] leading-[22px]',
              n.badge.late
                ? 'bg-n-late text-n-late-fg'
                : cx('text-primary-strong', active ? 'bg-n-chip' : 'bg-primary-soft'),
            )}
          >
            <span className="sr-only">{n.badge.title}: </span>
            {badgeText(n.badge.n)}
          </span>
        )}
      </Link>
    );
  };
  const heading = (text: string) =>
    folded ? (
      <div aria-hidden className="mx-2 my-[9px] h-px flex-none bg-line" />
    ) : (
      <h2 className="px-3 pt-3.5 pb-[5px] text-[12.5px] leading-[17px] font-medium text-subtle">{text}</h2>
    );
  const group = 'flex flex-col gap-0.5';

  return (
    <aside
      aria-label="Yon panel"
      className={cx(
        'nv nv-side fixed inset-y-3 left-3 z-40 hidden flex-col rounded-[22px] bg-n-side p-2.5 leading-[1.35] shadow-n-side transition-[width] duration-[180ms] ease-[ease] lg:flex print:hidden!',
        folded ? 'w-16' : 'w-[228px]',
      )}
    >
      <div ref={head} className={cx('flex h-11 flex-none items-center', !folded && 'gap-2 pl-1')}>
        {folded ? (
          // The logo opens the panel (U41); under the mouse it shows the sign of what it does.
          <button
            type="button"
            onClick={turn}
            aria-label="Panelni ochish"
            title="Panelni ochish"
            className="group relative flex size-11 items-center justify-center rounded-xl hover:bg-n-hover"
          >
            <LogoMark className="h-auto w-11 transition-opacity group-hover:opacity-20" />
            <PanelLeftOpen
              className="absolute size-5 text-fg opacity-0 transition-opacity group-hover:opacity-100"
              aria-hidden
            />
          </button>
        ) : (
          <>
            <LogoMark className="h-auto w-11 shrink-0" />
            <span className="flex min-w-0 flex-1 items-center gap-2 text-[16px] font-semibold whitespace-nowrap">
              <span>AJR CRM</span>
              {demo && (
                <span
                  title="Demo rejim: barcha ma’lumotlar soxta"
                  className="rounded-md border border-dashed border-warning/60 px-1 text-[11px] leading-4 font-medium text-warning"
                >
                  Demo
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={turn}
              aria-label="Panelni yig‘ish"
              title="Panelni yig‘ish"
              className="flex size-10 shrink-0 items-center justify-center rounded-xl text-subtle hover:bg-n-hover hover:text-fg"
            >
              <PanelLeftClose className="size-[19px]" aria-hidden />
            </button>
          </>
        )}
      </div>

      {/* Only the middle scrolls; the negative margin leaves room for the shadow of the current page. */}
      <div className="no-scrollbar -mx-2.5 min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2.5 pb-2.5">
        <nav aria-label="Asosiy menyu">
          {heading('Ish')}
          <div className={group}>{[...work, ...team].map(item)}</div>
          {grow.length > 0 && (
            <>
              {heading('O‘sish')}
              <div className={group}>{grow.map(item)}</div>
            </>
          )}
        </nav>
        {!folded && news.recent.length > 0 && (
          <nav aria-label="Oxirgi ochilganlar">
            {heading('Oxirgi ochilganlar')}
            {news.recent.map((r) => (
              <Link
                key={r.id}
                href={`/lid/${r.id}`}
                title={`${r.full_name}: ${STAGE_LABEL[r.stage]}`}
                className="flex h-8 items-center gap-[17px] rounded-[10px] pr-3 pl-[17px] text-[13.5px] hover:bg-n-hover"
              >
                <span
                  aria-hidden
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: stageStyle(r.stage).dot }}
                />
                <span className="truncate">{r.full_name}</span>
              </Link>
            ))}
          </nav>
        )}
      </div>

      {admin.length > 0 && (
        <nav aria-label="Boshqaruv" className={cx(group, 'mb-1.5 flex-none')}>
          {admin.map(item)}
        </nav>
      )}
      {!folded && news.plan && <MonthPlan plan={news.plan} />}
      <OperatorMenu me={me} folded={folded} />
    </aside>
  );
}

/** The same numbers as "Mening rejam" on the home screen. */
function MonthPlan({ plan }: { plan: NonNullable<News['plan']> }) {
  return (
    <div data-plan className="mb-2 flex-none rounded-[14px] bg-n-on px-[13px] py-[11px] text-[13px] shadow-n-on">
      <div className="flex items-baseline justify-between text-subtle">
        Oy rejasi
        <span className="text-[14px] font-semibold text-fg">
          {plan.progress === null ? 'qo‘yilmagan' : `${plan.progress}%`}
        </span>
      </div>
      {plan.progress !== null && (
        <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-[3px] bg-muted">
          <div className="h-full rounded-[3px] bg-primary" style={{ width: `${Math.min(100, plan.progress)}%` }} />
        </div>
      )}
      <div className="mt-2 text-subtle">
        Bugun <span className="font-semibold text-fg tabular-nums">{money(plan.today)}</span>
      </div>
    </div>
  );
}
