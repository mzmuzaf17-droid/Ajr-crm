'use client';
import {
  BarChart3,
  Bell,
  DoorOpen,
  Database,
  Download,
  LayoutDashboard,
  ListChecks,
  Menu,
  Moon,
  Package,
  FileSpreadsheet,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sparkles,
  Sun,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { WorkspaceToolbarTarget } from '@/components/workspace-toolbar';
import { usePathname, useSearchParams } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Suspense, useEffect, useRef, useState } from 'react';
import { CommandSearch } from '@/features/leads/command-search';
import { NewLeadButton } from '@/features/leads/new-lead';
import { getNotifications } from '@/features/notifications/actions';
import type { Notifications } from '@/features/notifications/queries';
import type { Me } from '@/lib/auth';
import { when } from '@/lib/format';
import { ROLE_LABEL, SALES_ROLES, TASK_LABEL } from '@/lib/labels';
import { SIDEBAR_COOKIE, SIDEBAR_PINNED } from '@/lib/ui-prefs';
import { useMounted } from '@/lib/use-now';
import { Avatar, cx } from './ui';

export type ProductOption = { id: string; name: string; price: number };
export type SourceOption = { id: string; name: string };
type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: { n: number; tone: 'primary' | 'danger'; title: string };
};

const EXPORT_KEYS = ['q', 'etap', 'manba', 'mahsulot', 'masul', 'sabab', 'dan', 'gacha', 'navbat'];

export function AppShell({
  me,
  demo,
  products,
  sources,
  sipExt,
  notifications,
  pinned: initialPinned,
  children,
}: {
  me: Me;
  demo: boolean;
  products: ProductOption[];
  sources: SourceOption[];
  sipExt: string | null;
  notifications: Notifications;
  /** sidebar kept open (otherwise a narrow rail that opens on hover) */
  pinned: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(initialPinned);
  const [hover, setHover] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const expanded = pinned || hover;
  const togglePin = () => {
    const next = !pinned;
    setPinned(next);
    setHover(false);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? SIDEBAR_PINNED : ''}; path=/; max-age=31536000; samesite=lax`;
  };
  // Opens a moment after the mouse arrives (a pass-by does not flash it) and closes a moment after it leaves.
  const later = (open: boolean, ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHover(open), ms);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const pathname = usePathname();
  const cardPage = pathname.startsWith('/lid/');
  const boardPage = pathname === '/lidlar' || pathname === '/baza';
  return (
    // The lead card is a focused, full-screen workspace: no sidebar, no top bar, only the way back (docs/loyiha.md 16, V4).
    <div
      className={cx(
        'min-h-screen transition-[padding] duration-200',
        !cardPage && (pinned ? 'lg:pl-64' : 'lg:pl-[76px]'),
      )}
    >
      {!cardPage && (
        <>
          {/* Desktop sidebar: a narrow icon rail that opens over the page while the mouse (or keyboard focus) is on it. */}
          <aside
            aria-label="Yon panel"
            onMouseEnter={() => {
              // Not while a kanban card is being dragged past it.
              if (!pinned && !document.body.classList.contains('kanban-dragging')) later(true, 120);
            }}
            onMouseLeave={() => !pinned && later(false, 220)}
            onFocus={() => !pinned && later(true, 0)}
            onBlur={(e) => {
              if (!pinned && !e.currentTarget.contains(e.relatedTarget as Node | null)) later(false, 0);
            }}
            className={cx(
              'fixed inset-y-0 left-0 z-40 hidden flex-col gap-4 overflow-hidden bg-sidebar p-3 whitespace-nowrap transition-[width,box-shadow] duration-200 ease-out lg:flex',
              expanded ? 'w-64' : 'w-[76px]',
              hover && !pinned && 'shadow-[8px_0_32px_rgb(0_0_0/0.35)]',
            )}
          >
            <div className="flex items-center gap-1">
              <ProfileLink me={me} collapsed={!expanded} />
              {expanded && (
                <button
                  type="button"
                  onClick={togglePin}
                  aria-pressed={pinned}
                  title={pinned ? 'Panelni yig‘ish' : 'Panelni ochiq qoldirish'}
                  aria-label={pinned ? 'Panelni yig‘ish' : 'Panelni ochiq qoldirish'}
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg text-sidebar-fg hover:bg-white/10 hover:text-white"
                >
                  {pinned ? (
                    <PanelLeftClose className="size-[18px]" aria-hidden />
                  ) : (
                    <PanelLeftOpen className="size-[18px]" aria-hidden />
                  )}
                </button>
              )}
            </div>
            <SideNav me={me} collapsed={!expanded} counts={notifications} />
          </aside>
        </>
      )}

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menyu">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Menyuni yopish"
            onClick={() => setOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col gap-4 bg-sidebar p-3">
            <div className="flex items-center gap-1">
              <ProfileLink me={me} collapsed={false} onNavigate={() => setOpen(false)} />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex size-10 shrink-0 items-center justify-center rounded-xl text-white hover:bg-white/10"
                aria-label="Yopish"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <SideNav me={me} collapsed={false} counts={notifications} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}

      {cardPage ? (
        <header data-workspace-header="card" className="sticky top-0 z-30 border-b border-line bg-bg">
          <div ref={setToolbar} className="flex min-h-11 min-w-0 items-center gap-2 px-3 py-1 lg:px-4" />
        </header>
      ) : (
        <TopBar
          me={me}
          demo={demo}
          products={products}
          sources={sources}
          sipExt={sipExt}
          notifications={notifications}
          onMenu={() => setOpen(true)}
          workspace={boardPage ? 'board' : null}
          toolbarRef={setToolbar}
        />
      )}

      <main
        className={cx(
          'flex flex-col gap-5',
          cardPage
            ? 'w-full px-3 pt-2 pb-3 lg:px-4'
            : cx('mx-auto max-w-[1500px] px-4 lg:px-8', boardPage ? 'py-2 lg:px-6' : 'py-5 lg:py-6'),
        )}
      >
        <WorkspaceToolbarTarget.Provider value={boardPage || cardPage ? toolbar : null}>
          {children}
        </WorkspaceToolbarTarget.Provider>
      </main>
      {SALES_ROLES.includes(me.role) && <CommandSearch />}
    </div>
  );
}

function ProfileLink({ me, collapsed, onNavigate }: { me: Me; collapsed: boolean; onNavigate?: () => void }) {
  const active = usePathname() === '/profil';
  return (
    <Link
      href="/profil"
      onClick={onNavigate}
      title={collapsed ? `${me.full_name} — profil` : undefined}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1.5 hover:bg-white/10',
        active && 'bg-white/10',
        collapsed && 'justify-center',
      )}
    >
      <Avatar name={me.full_name} size={36} />
      <span className={cx('min-w-0', collapsed && 'sr-only')}>
        <span className="block truncate text-sm font-semibold text-white">{me.full_name}</span>
        <span className="block text-xs text-sidebar-fg">{ROLE_LABEL[me.role]}</span>
      </span>
    </Link>
  );
}

function SideNav({
  me,
  collapsed,
  counts,
  onNavigate,
}: {
  me: Me;
  collapsed: boolean;
  /** same numbers as the bell: new leads waiting for a call, overdue tasks */
  counts: Pick<Notifications, 'newLeads' | 'overdue'>;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(href + '/');
  const orders: NavItem = { href: '/buyurtmalar', label: 'Buyurtmalar', icon: Package };
  const report: NavItem[] =
    me.role === 'admin' || me.role === 'rop' || me.role === 'accountant'
      ? [{ href: '/hisobot', label: 'Hisobot', icon: FileSpreadsheet }]
      : [];
  const groups: { title: string; items: NavItem[] }[] = !SALES_ROLES.includes(me.role)
    ? [{ title: 'Ish', items: [orders, ...report] }]
    : [
        {
          title: 'Ish',
          items: [
            { href: '/', label: 'Dashboard', icon: LayoutDashboard },
            {
              href: '/lidlar',
              label: 'Lidlar',
              icon: Users,
              badge: { n: counts.newLeads, tone: 'primary', title: 'yangi lid qo‘ng‘iroq kutmoqda' },
            },
            { href: '/baza', label: 'Baza', icon: Database },
            {
              href: '/vazifalar',
              label: 'Vazifalar',
              icon: ListChecks,
              badge: { n: counts.overdue, tone: 'danger', title: 'kechikkan vazifa' },
            },
            orders,
            ...(me.role !== 'operator' ? [{ href: '/xona', label: 'Xona', icon: DoorOpen }] : []),
          ],
        },
        {
          title: 'O‘sish',
          items: [
            { href: '/analitika', label: 'Analitika', icon: BarChart3 },
            ...report,
            { href: '/ai', label: 'AI agent', icon: Sparkles },
          ],
        },
      ];
  const link = (n: NavItem) => {
    const Icon = n.icon;
    const active = isActive(n.href);
    return (
      <Link
        key={n.href}
        href={n.href}
        onClick={onNavigate}
        title={collapsed ? n.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cx(
          'relative flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
          collapsed && 'justify-center px-0',
          active ? 'bg-white/10 text-white' : 'text-sidebar-fg hover:bg-white/5 hover:text-white',
        )}
      >
        {active && <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-primary" />}
        <Icon className="size-[18px] shrink-0" aria-hidden />
        <span className={cx('flex-1', collapsed && 'sr-only')}>{n.label}</span>
        {n.badge && n.badge.n > 0 && (
          <span
            title={`${n.badge.n} ta ${n.badge.title}`}
            className={cx(
              'min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-bold',
              n.badge.tone === 'danger' ? 'bg-danger-solid text-danger-solid-fg' : 'bg-primary text-primary-fg',
              collapsed && 'absolute top-0.5 right-1 min-w-4 px-1 text-[10px] leading-4',
            )}
          >
            <span className="sr-only">{n.badge.title}: </span>
            {n.badge.n > 99 ? '99+' : n.badge.n}
          </span>
        )}
      </Link>
    );
  };
  return (
    <nav aria-label="Asosiy menyu" className="flex flex-1 flex-col gap-4 overflow-y-auto">
      {groups.map((g, i) => (
        <div key={g.title} className="flex flex-col gap-1">
          <div className={cx('px-3 text-xs font-semibold text-sidebar-fg/70', collapsed && 'sr-only')} aria-hidden>
            {g.title}
          </div>
          {collapsed && i > 0 && <div aria-hidden className="mx-3 mb-1 h-px bg-white/10" />}
          {g.items.map(link)}
        </div>
      ))}
      {me.role === 'admin' && (
        <div className="mt-auto flex flex-col gap-1 border-t border-white/10 pt-3">
          {link({ href: '/sozlamalar', label: 'Sozlamalar', icon: Settings })}
        </div>
      )}
    </nav>
  );
}

const iconBtn =
  'relative flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-card text-fg hover:bg-muted';

function TopBar({
  me,
  demo,
  products,
  sources,
  sipExt,
  notifications,
  onMenu,
  workspace,
  toolbarRef,
}: {
  me: Me;
  demo: boolean;
  products: ProductOption[];
  sources: SourceOption[];
  sipExt: string | null;
  notifications: Notifications;
  onMenu: () => void;
  workspace: 'card' | 'board' | null;
  toolbarRef: (node: HTMLDivElement | null) => void;
}) {
  const pathname = usePathname();
  const baza = pathname === '/baza' || pathname.startsWith('/baza/');
  const sales = SALES_ROLES.includes(me.role);
  return (
    <header data-workspace-header={workspace ?? undefined} className="sticky top-0 z-30 border-b border-line bg-bg">
      <div
        className={cx(
          'mx-auto flex max-w-[1500px] items-center gap-2 px-4 lg:gap-2.5 lg:px-6',
          workspace === 'card'
            ? 'min-h-14 flex-wrap py-2 lg:min-h-11 lg:flex-nowrap lg:py-0.5'
            : workspace === 'board'
              ? 'min-h-14 flex-wrap py-2'
              : 'h-16 lg:px-8',
        )}
      >
        <button type="button" onClick={onMenu} className={cx(iconBtn, 'lg:hidden')} aria-label="Menyuni ochish">
          <Menu className="size-5" aria-hidden />
        </button>
        {sales && (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('ajr:search'))}
            aria-label="Qidirish (Ctrl K)"
            title="Umumiy qidiruv (Ctrl K)"
            className={
              workspace
                ? iconBtn
                : 'flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-line bg-card px-3 text-left text-sm text-subtle hover:bg-muted sm:max-w-md'
            }
          >
            <Search className="size-4 shrink-0" aria-hidden />
            {!workspace && (
              <>
                <span className="flex-1 truncate">Lid, mijoz yoki telefon…</span>
                <kbd className="hidden rounded border border-line px-1.5 font-sans text-[11px] sm:inline">Ctrl K</kbd>
              </>
            )}
          </button>
        )}
        {workspace ? (
          <div
            ref={toolbarRef}
            className={cx(
              'min-w-0 flex-1',
              workspace === 'board'
                ? 'order-last basis-full xl:order-none xl:basis-0'
                : 'order-last basis-full sm:order-none sm:basis-0',
            )}
          />
        ) : null}
        <span className={workspace ? 'flex-1 xl:hidden' : 'hidden flex-1 sm:block'} />
        {demo && (
          <span
            className="hidden h-7 items-center rounded-full border border-dashed border-warning/60 px-2.5 text-xs font-semibold text-warning md:flex"
            title="Demo rejim: barcha ma’lumotlar soxta"
          >
            Demo
          </span>
        )}
        {sipExt && (
          <span
            className="hidden h-10 items-center gap-2 rounded-xl border border-line bg-card px-3 text-sm font-semibold md:flex"
            title={`Ichki raqam (MicroSIP): ${sipExt}`}
          >
            <span aria-hidden className="size-2 rounded-full bg-success" />
            <span className="sr-only">Ichki raqam:</span>
            {sipExt}
          </span>
        )}
        {(me.role === 'rop' || me.role === 'admin') && (
          <Suspense fallback={null}>
            <ExportButton />
          </Suspense>
        )}
        {sales && <NotificationBell initial={notifications} />}
        <ThemeButton />
        {sales && (
          <>
            <span className="hidden sm:block">
              <NewLeadButton key={String(baza)} baza={baza} products={products} sources={sources} />
            </span>
            <span className="sm:hidden">
              <NewLeadButton key={String(baza)} baza={baza} products={products} sources={sources} compact />
            </span>
          </>
        )}
      </div>
    </header>
  );
}

/** Excel export; on the leads page it follows the current filter. */
function ExportButton() {
  const pathname = usePathname();
  const sp = useSearchParams();
  const qs = new URLSearchParams();
  if (pathname === '/baza') qs.set('oqim', 'baza');
  if (pathname === '/lidlar' || pathname === '/baza') for (const k of EXPORT_KEYS) if (sp.get(k)) qs.set(k, sp.get(k)!);
  const label =
    pathname === '/baza'
      ? 'Baza Excel eksporti'
      : pathname === '/lidlar' && qs.size
        ? 'Excel eksport (filtr bo‘yicha)'
        : 'Excel eksport';
  return (
    <a
      href={`/api/eksport${qs.size ? `?${qs}` : ''}`}
      className={cx(iconBtn, 'hidden md:flex')}
      title={label}
      aria-label={label}
    >
      <Download className="size-[18px]" aria-hidden />
    </a>
  );
}

function NotificationBell({ initial }: { initial: Notifications }) {
  const pathname = usePathname();
  const [data, setData] = useState(initial);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const first = useRef(true);

  // Fresh numbers after every page change (the layout itself is not re-rendered on navigation).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    let alive = true;
    getNotifications()
      .then((n) => alive && setData(n))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const total = data.overdue + data.newLeads;
  const now = new Date();
  const close = () => setOpen(false);
  return (
    <div ref={box} className="relative">
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={total ? `Bildirishnomalar: ${total} ta` : 'Bildirishnomalar'}
        title="Bildirishnomalar"
        className={iconBtn}
      >
        <Bell className="size-[18px]" aria-hidden />
        {total > 0 && (
          <span
            aria-hidden
            className={cx(
              'absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold',
              data.overdue || data.lateLeads ? 'bg-danger-solid text-danger-solid-fg' : 'bg-primary text-primary-fg',
            )}
          >
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Bildirishnomalar"
          className="absolute right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-card shadow-xl"
        >
          <div className="border-b border-line px-4 py-3 text-sm font-bold">Bildirishnomalar</div>
          {total === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-subtle">Kechikkan ish yo‘q. Hammasi joyida.</p>
          ) : (
            <div className="flex flex-col p-1.5">
              {data.lateLeads > 0 && (
                <Link
                  href="/lidlar?view=list&etap=new"
                  onClick={close}
                  className="flex items-center gap-3 rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-danger hover:brightness-95"
                >
                  <span aria-hidden>⏰</span>
                  <span className="flex-1">
                    <b>{data.lateLeads} ta</b> yangi lidga {data.sla.minutes} daqiqadan beri qo‘ng‘iroq qilinmadi
                  </span>
                </Link>
              )}
              {data.staleCallbacks > 0 && (
                <Link
                  href="/vazifalar"
                  onClick={close}
                  className="flex items-center gap-3 rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-danger hover:brightness-95"
                >
                  <span aria-hidden>⚠️</span>
                  <span className="flex-1">
                    <b>{data.staleCallbacks} ta</b> qayta qo‘ng‘iroq {data.sla.days} kundan beri bajarilmadi
                  </span>
                </Link>
              )}
              {data.newLeads > 0 && (
                <Link
                  href="/lidlar?view=list&etap=new"
                  onClick={close}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-muted"
                >
                  <span aria-hidden className="size-2 shrink-0 rounded-full bg-primary" />
                  <span className="flex-1">
                    <b>{data.newLeads} ta</b> yangi lid qo‘ng‘iroq kutyapti
                  </span>
                </Link>
              )}
              {data.overdue > 0 && (
                <div className="px-3 pt-2 pb-1 text-xs font-semibold text-danger">
                  Kechikkan vazifalar: {data.overdue} ta
                </div>
              )}
              {data.items.map((t) => (
                <Link
                  key={t.id}
                  href={t.lead_id ? `/lid/${t.lead_id}` : '/vazifalar'}
                  onClick={close}
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm hover:bg-muted"
                >
                  <span aria-hidden className="size-2 shrink-0 rounded-full bg-danger" />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-semibold">
                      {t.kind === 'other' ? (t.title ?? TASK_LABEL.other) : TASK_LABEL[t.kind]}
                    </span>
                    {t.full_name && <span className="text-subtle"> · {t.full_name}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-danger">{when(new Date(t.due_at), now)}</span>
                </Link>
              ))}
              {data.overdue > data.items.length && (
                <Link
                  href="/vazifalar"
                  onClick={close}
                  className="rounded-xl px-3 py-2 text-sm font-semibold text-primary hover:bg-muted"
                >
                  Hammasini ko‘rish →
                </Link>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = mounted && resolvedTheme === 'dark';
  const label = dark ? 'Kunduzgi rejim' : 'Tungi rejim';
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      className={cx(iconBtn, 'hidden sm:flex')}
      aria-label={label}
      title={label}
    >
      {dark ? <Sun className="size-[18px]" aria-hidden /> : <Moon className="size-[18px]" aria-hidden />}
    </button>
  );
}
