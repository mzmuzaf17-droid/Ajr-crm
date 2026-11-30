'use client';
import {
  ArchiveRestore,
  BarChart3,
  Bell,
  ChevronDown,
  ChevronsUpDown,
  ClipboardList,
  FileUp,
  Home,
  Inbox,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Sun,
  TrendingUp,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { logout } from '@/features/auth/actions';
import { markNotificationsRead, saveTheme, searchLeadsAction, setWorkStatus } from '@/features/common/actions';
import { StageChip } from '@/features/leads/lead-chip';
import type { SearchHit } from '@/features/search/search';
import type { Me, Role } from '@/lib/auth';
import { initials, when } from '@/lib/format';
import { LOST_LABEL, ROLE_LABEL } from '@/lib/labels';
import { useMounted } from '@/lib/use-now';
import { cx } from './ui';

type NavItem = {
  href: string;
  label: string;
  icon: typeof Users;
  roles: Role[];
  group: 'ish' | 'boshqaruv' | 'osish' | 'sozlama';
};

/** D-39 / AC-151: labeled, grouped menu. */
const NAV: NavItem[] = [
  { href: '/', label: 'Bosh sahifa', icon: Home, roles: ['operator'], group: 'ish' },
  { href: '/mijozlar', label: 'Mijozlarim', icon: Users, roles: ['operator'], group: 'ish' },
  { href: '/vazifalar', label: 'Vazifalarim', icon: ListChecks, roles: ['operator', 'manager'], group: 'ish' },
  { href: '/xona', label: 'Xona', icon: LayoutDashboard, roles: ['manager', 'admin'], group: 'ish' },
  {
    href: '/lidlar',
    label: 'Barcha lidlar',
    icon: ClipboardList,
    roles: ['manager', 'director', 'admin'],
    group: 'boshqaruv',
  },
  { href: '/xonasiz', label: 'Xonasiz lidlar', icon: Inbox, roles: ['admin'], group: 'boshqaruv' },
  {
    href: '/yoqotilganlar',
    label: 'Yo‘qotilganlar',
    icon: ArchiveRestore,
    roles: ['manager', 'admin'],
    group: 'boshqaruv',
  },
  { href: '/import', label: 'Import', icon: FileUp, roles: ['manager', 'admin'], group: 'boshqaruv' },
  { href: '/hisobot', label: 'Hisobot', icon: BarChart3, roles: ['manager', 'director', 'admin'], group: 'osish' },
  {
    href: '/hisobot/analitika',
    label: 'Analitika',
    icon: TrendingUp,
    roles: ['manager', 'director', 'admin'],
    group: 'osish',
  },
  { href: '/sozlamalar', label: 'Sozlamalar', icon: Settings, roles: ['admin'], group: 'sozlama' },
];
const GROUPS: { id: NavItem['group']; label: string | null }[] = [
  { id: 'ish', label: 'Ish' },
  { id: 'boshqaruv', label: 'Boshqaruv' },
  { id: 'osish', label: 'O‘sish' },
  { id: 'sozlama', label: null },
];
const NAV_KEY = 'ajr-nav-collapsed';
function navSubscribe(cb: () => void) {
  window.addEventListener(NAV_KEY, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(NAV_KEY, cb);
    window.removeEventListener('storage', cb);
  };
}
function navCollapsed(): boolean {
  try {
    return localStorage.getItem(NAV_KEY) === '1';
  } catch {
    return false;
  }
}

export function AppShell({ me, demo, children }: { me: Me; demo: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const items = NAV.filter((n) => n.roles.includes(me.role));
  // Remembered per viewer (D-39); the server renders the open menu.
  const collapsed = useSyncExternalStore(navSubscribe, navCollapsed, () => false);
  const toggle = () => {
    try {
      localStorage.setItem(NAV_KEY, collapsed ? '0' : '1');
    } catch {
      /* storage may be blocked */
    }
    window.dispatchEvent(new Event(NAV_KEY));
  };
  const under = (h: string) =>
    pathname === h ||
    (h !== '/' && pathname.startsWith(h + '/')) ||
    // A lead card belongs to "Mijozlarim" for an operator (D-39).
    (h === '/mijozlar' && pathname.startsWith('/lid/') && pathname !== '/lid/yangi');
  // The most specific item wins (/hisobot/analitika is not also "Hisobot").
  const isActive = (n: NavItem) => under(n.href) && !items.some((o) => o.href.length > n.href.length && under(o.href));
  const canCreate = me.role !== 'director';

  return (
    <div className="flex min-h-screen flex-col md:flex-row md:gap-3 md:p-3">
      <nav
        aria-label="Asosiy menyu"
        className={cx(
          'order-last flex shrink-0 items-center gap-1 overflow-x-auto border-t border-line bg-sidebar px-2 py-2 md:sticky md:top-3 md:order-first md:h-[calc(100vh-1.5rem)] md:flex-col md:items-stretch md:overflow-visible md:rounded-[22px] md:border md:px-3 md:py-4',
          collapsed ? 'md:w-[76px]' : 'md:w-[236px]',
        )}
      >
        <div className="mb-3 hidden items-center gap-2.5 px-1 md:flex">
          <Link
            href="/"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-xs font-bold text-white"
            aria-label="AJR CRM — bosh sahifa"
          >
            AJR
          </Link>
          {!collapsed && (
            <span className="min-w-0 leading-tight">
              <span className="block text-[15px] font-bold text-white">AJR CRM</span>
              <span className="block truncate text-xs text-sidebar-fg">{me.room_name ?? 'AJR Sedana'}</span>
            </span>
          )}
          <button
            type="button"
            onClick={toggle}
            className={cx(
              'ml-auto flex size-8 shrink-0 items-center justify-center rounded-lg text-sidebar-fg hover:bg-white/10',
              collapsed && 'hidden',
            )}
            aria-label="Menyuni yig‘ish"
            title="Menyuni yig‘ish"
          >
            <PanelLeftClose size={17} aria-hidden="true" />
          </button>
        </div>
        {collapsed && (
          <button
            type="button"
            onClick={toggle}
            className="mb-2 hidden size-10 items-center justify-center self-center rounded-lg text-sidebar-fg hover:bg-white/10 md:flex"
            aria-label="Menyuni ochish"
            title="Menyuni ochish"
          >
            <PanelLeftOpen size={17} aria-hidden="true" />
          </button>
        )}
        <div className="flex items-center gap-1 md:flex-1 md:flex-col md:items-stretch md:gap-0.5 md:overflow-y-auto">
          {GROUPS.map((g) => {
            const list = items.filter((n) => n.group === g.id);
            if (list.length === 0) return null;
            return (
              <div
                key={g.id}
                className="flex items-center gap-1 md:mt-2 md:flex-col md:items-stretch md:gap-0.5 md:first:mt-0"
              >
                {g.label && !collapsed && (
                  <span className="hidden px-3 pt-1 pb-1 text-xs font-semibold text-sidebar-fg/70 md:block">
                    {g.label}
                  </span>
                )}
                {list.map((n) => {
                  const active = isActive(n);
                  const Icon = n.icon;
                  return (
                    <Link
                      key={n.href}
                      href={n.href}
                      title={collapsed ? n.label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={cx(
                        'flex size-11 shrink-0 items-center gap-3 rounded-xl text-sm font-semibold transition-colors md:size-auto md:min-h-10',
                        collapsed ? 'justify-center md:px-0' : 'justify-center md:justify-start md:px-3',
                        active ? 'bg-primary text-white' : 'text-sidebar-fg hover:bg-white/8 hover:text-white',
                      )}
                    >
                      <Icon size={19} aria-hidden="true" className="shrink-0" />
                      <span className={cx('truncate', collapsed ? 'sr-only' : 'sr-only md:not-sr-only')}>
                        {n.label}
                      </span>
                    </Link>
                  );
                })}
              </div>
            );
          })}
          {canCreate && (
            <Link
              href="/lid/yangi"
              aria-current={pathname === '/lid/yangi' ? 'page' : undefined}
              title={collapsed ? 'Yangi lid' : undefined}
              className={cx(
                'flex size-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 text-sm font-semibold text-white hover:border-primary hover:bg-primary/20 md:mt-3 md:size-auto md:min-h-10',
                !collapsed && 'md:px-3',
              )}
            >
              <Plus size={18} aria-hidden="true" />
              <span className={collapsed ? 'sr-only' : 'sr-only md:not-sr-only'}>Yangi lid</span>
            </Link>
          )}
        </div>
        <UserMenu me={me} collapsed={collapsed} />
      </nav>
      <div className="flex min-w-0 flex-1 flex-col md:gap-3">
        {demo && (
          <div className="bg-[#FFFBEB] px-4 py-1.5 text-center text-xs font-semibold text-[#92400E] md:rounded-xl dark:bg-[#2a2108] dark:text-[#fde68a]">
            Demo rejim: barcha ma’lumotlar soxta va vaqtinchalik (server qayta ishga tushsa, boshlang‘ich holatga
            qaytadi).
          </div>
        )}
        <header className="flex flex-wrap items-center gap-2 border-b border-line bg-card/70 px-4 py-2 backdrop-blur md:rounded-[18px] md:border">
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-2">
            {me.role !== 'director' && me.role !== 'admin' && <WorkStatus status={me.work_status} />}
            <NotificationBell />
          </div>
        </header>
        <main className="flex-1 p-4 md:p-1 md:pr-0">{children}</main>
      </div>
    </div>
  );
}

/** AC-151: who I am, password, theme, sign out. */
function UserMenu({ me, collapsed }: { me: Me; collapsed: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = !mounted || resolvedTheme !== 'light';
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);
  const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted';
  return (
    <div className="relative ml-auto md:mt-2 md:ml-0 md:border-t md:border-white/10 md:pt-3" ref={box}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Foydalanuvchi menyusi: ${me.full_name}`}
        onClick={() => setOpen((v) => !v)}
        className={cx(
          'flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left hover:bg-white/8',
          collapsed && 'md:justify-center',
        )}
      >
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/30 text-xs font-bold text-white"
          aria-hidden="true"
        >
          {initials(me.full_name)}
        </span>
        {!collapsed && (
          <span className="hidden min-w-0 flex-1 leading-tight md:block">
            <span className="block truncate text-sm font-semibold text-white">{me.full_name}</span>
            <span className="block truncate text-xs text-sidebar-fg">{ROLE_LABEL[me.role]}</span>
          </span>
        )}
        {!collapsed && (
          <ChevronsUpDown size={15} className="hidden shrink-0 text-sidebar-fg md:block" aria-hidden="true" />
        )}
      </button>
      {open && (
        <div className="absolute right-0 bottom-full z-50 mb-2 w-60 rounded-2xl border border-line bg-card p-1.5 text-fg shadow-2xl md:right-auto md:left-0">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold">{me.full_name}</p>
            <p className="truncate text-xs text-subtle">
              {ROLE_LABEL[me.role]}
              {me.room_name ? `, ${me.room_name}` : ''}
            </p>
          </div>
          <Link href="/parol" className={item} onClick={() => setOpen(false)}>
            <KeyRound size={16} aria-hidden="true" /> Parolni o‘zgartirish
          </Link>
          <button
            type="button"
            className={item}
            onClick={() => {
              const next = dark ? 'light' : 'dark';
              setTheme(next);
              void saveTheme(next);
              setOpen(false);
            }}
          >
            {dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            {dark ? 'Yorug‘ mavzu' : 'Tungi mavzu'}
          </button>
          <form action={logout}>
            <button type="submit" className={cx(item, 'text-danger')}>
              <LogOut size={16} aria-hidden="true" /> Chiqish
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

/** AC-152: Ctrl+K — name, full phone or last 4 digits; Enter opens the lead. */
function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [cursor, setCursor] = useState(0);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 0);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const t = setTimeout(async () => {
      if (q.trim().length < 2) {
        if (alive) setHits([]);
        return;
      }
      setBusy(true);
      const r = await searchLeadsAction(q).catch(() => []);
      if (alive) {
        setHits(r);
        setCursor(0);
        setBusy(false);
      }
    }, 200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, open]);
  const go = (h: SearchHit) => {
    setOpen(false);
    setQ('');
    router.push(`/lid/${h.id}`);
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-10 w-full max-w-sm items-center gap-2 rounded-xl border border-line bg-muted px-3 text-sm text-subtle hover:text-fg"
        aria-label="Lid yoki telefon qidirish (Ctrl+K)"
      >
        <Search size={16} aria-hidden="true" />
        <span className="flex-1 text-left">Lid yoki telefon qidirish</span>
        <kbd className="rounded-md border border-line px-1.5 py-0.5 font-sans text-[11px] font-semibold">Ctrl K</kbd>
      </button>
      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center bg-[rgb(6_9_20/0.6)] px-4 pt-[12vh]"
          onMouseDown={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Qidiruv"
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-line px-4">
              <Search size={18} className="text-subtle" aria-hidden="true" />
              <input
                ref={input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setOpen(false);
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setCursor((c) => Math.min(c + 1, hits.length - 1));
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setCursor((c) => Math.max(c - 1, 0));
                  }
                  if (e.key === 'Enter' && hits[cursor]) go(hits[cursor]!);
                }}
                placeholder="Ism, telefon yoki oxirgi 4 raqam"
                aria-label="Qidiruv so‘zi"
                role="combobox"
                aria-expanded={hits.length > 0}
                aria-controls="search-results"
                className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-subtle/70 focus-visible:outline-none"
              />
              <kbd className="rounded-md border border-line px-1.5 py-0.5 font-sans text-[11px] text-subtle">Esc</kbd>
            </div>
            <ul
              id="search-results"
              role="listbox"
              aria-label="Topilgan lidlar"
              className="max-h-[50vh] overflow-auto p-1.5"
            >
              {q.trim().length >= 2 && !busy && hits.length === 0 && (
                <li className="px-3 py-6 text-center text-sm text-subtle">
                  Hech narsa topilmadi. Ismni yoki raqamni tekshiring.
                </li>
              )}
              {hits.map((h, i) => (
                <li key={h.id} role="option" aria-selected={i === cursor}>
                  <button
                    type="button"
                    onMouseEnter={() => setCursor(i)}
                    onClick={() => go(h)}
                    className={cx(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left',
                      i === cursor && 'bg-muted',
                    )}
                  >
                    <span
                      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary-strong"
                      aria-hidden="true"
                    >
                      {initials(h.full_name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{h.full_name ?? 'Ismsiz'}</span>
                      <span className="block truncate text-xs text-subtle">
                        {h.phone_masked}
                        {h.assignee_name ? `, ${h.assignee_name}` : ''}
                      </span>
                    </span>
                    <StageChip stage={h.stage} lostLabel={h.lost_kind ? LOST_LABEL[h.lost_kind] : null} />
                  </button>
                </li>
              ))}
            </ul>
            {q.trim().length < 2 && (
              <p className="px-4 pb-4 text-xs text-subtle">
                Masalan: “Bekzod”, “90 123 45 67” yoki “4567”. ↑ ↓ bilan tanlang, Enter — ochish.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function WorkStatus({ status }: { status: Me['work_status'] }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const working = status === 'working';
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await setWorkStatus(working ? 'day_closed' : 'working');
          router.refresh();
        })
      }
      aria-pressed={working}
      className={cx(
        'flex min-h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold',
        working
          ? 'border-[#86EFAC] bg-[#F0FDF4] text-[#166534] dark:bg-[#0f2a18] dark:text-[#bbf7d0]'
          : 'border-line bg-muted text-subtle',
      )}
    >
      <span className={cx('size-2 rounded-full', working ? 'bg-[#16A34A]' : 'bg-[#94A3B8]')} aria-hidden="true" />
      {working ? 'Ishdaman' : 'Kun yopildi'}
    </button>
  );
}

type Notif = {
  id: string;
  kind: string;
  lead_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
  read_at: string | null;
  actor_name: string | null;
  lead_name: string | null;
};

function notifText(n: Notif): string {
  const who = n.actor_name ?? 'Tizim';
  switch (n.kind) {
    case 'mention':
      return `${who} sizni belgiladi`;
    case 'lead_message':
      return `${who} mijozingiz chatiga yozdi`;
    case 'leads_assigned':
      return `${n.payload.count ?? ''} ta yangi lid sizga biriktirildi`;
    case 'task_due':
      return 'Vazifa vaqti keldi';
    case 'callback_overdue':
      return 'Qayta qo‘ng‘iroq 3 kundan ortiq kechikdi';
    case 'lead_reassigned':
      return n.payload.direction === 'in' ? `${who} lidni sizga o‘tkazdi` : `${who} lidni boshqa operatorga o‘tkazdi`;
    case 'order_pending':
      return `${who} buyurtma chiqardi — tasdiqlang`;
    case 'order_rejected':
      return `${who} buyurtmani qaytardi`;
    default:
      return 'Bildirishnoma';
  }
}

/** AC-116: notifications of one kind collapse into a single row ("N ta …"); one of a kind stays as is. */
function groupByKind(items: Notif[]) {
  const groups: { kind: string; items: Notif[]; unread: number }[] = [];
  for (const n of items) {
    const g = groups.find((x) => x.kind === n.kind);
    if (g) {
      g.items.push(n);
      if (!n.read_at) g.unread++;
    } else groups.push({ kind: n.kind, items: [n], unread: n.read_at ? 0 : 1 });
  }
  return groups;
}

function groupLabel(n: Notif): string {
  switch (n.kind) {
    case 'task_due':
      return 'vazifa vaqti keldi';
    case 'mention':
      return 'sizni belgilashdi';
    case 'lead_message':
      return 'mijozingiz chatiga yozildi';
    case 'leads_assigned':
      return 'lidlar biriktirildi';
    case 'callback_overdue':
      return 'qayta qo‘ng‘iroq kechikdi';
    case 'lead_reassigned':
      return 'lid o‘tkazildi';
    case 'order_pending':
      return 'buyurtma tasdiq kutmoqda';
    case 'order_rejected':
      return 'buyurtma qaytarildi';
    default:
      return notifText(n);
  }
}

const TABS = [
  { id: 'all', label: 'Hammasi', match: () => true },
  { id: 'mention', label: 'Meni belgilashgan', match: (n: Notif) => n.kind === 'mention' },
  { id: 'tasks', label: 'Vazifalar', match: (n: Notif) => n.kind === 'task_due' || n.kind === 'callback_overdue' },
] as const;

function NotificationBell() {
  const [data, setData] = useState<{ unread: number; items: Notif[] }>({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const prevUnread = useRef<number | null>(null);
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      if (!res.ok) return;
      const next = (await res.json()) as { unread: number; items: Notif[] };
      if (prevUnread.current !== null && next.unread > prevUnread.current) beep();
      prevUnread.current = next.unread;
      setData(next);
    } catch {
      /* offline: keep the last state */
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 8000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const current = TABS.find((t) => t.id === tab)!;
  const shown = data.items.filter(current.match);
  const item = (n: Notif) => (
    <button
      type="button"
      className={cx('flex w-full gap-3 rounded-xl p-3 text-left hover:bg-muted', !n.read_at && 'bg-muted/60')}
      onClick={async () => {
        await markNotificationsRead([n.id]);
        setOpen(false);
        void load();
        if (n.lead_id) router.push(`/lid/${n.lead_id}`);
        else if (n.kind === 'leads_assigned') router.push('/mijozlar');
      }}
    >
      <span className="flex-1">
        <span className="block text-sm font-semibold">{notifText(n)}</span>
        <span className="block text-xs text-subtle">
          {n.lead_name ? `${n.lead_name} · ` : ''}
          {when(n.created_at)}
        </span>
        {typeof n.payload.excerpt === 'string' && <span className="mt-1 block text-[13px]">{n.payload.excerpt}</span>}
      </span>
      {!n.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="O‘qilmagan" />}
    </button>
  );

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        className="relative flex size-10 items-center justify-center rounded-xl text-subtle hover:bg-muted"
        aria-label={`Bildirishnomalar, o‘qilmagan: ${data.unread}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Bell size={18} aria-hidden="true" />
        {data.unread > 0 && (
          <span
            className="absolute -top-0.5 -right-0.5 flex min-w-5 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[11px] font-bold text-white"
            data-testid="unread-count"
          >
            {data.unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 flex max-h-[70vh] w-[min(420px,calc(100vw-2rem))] flex-col overflow-hidden rounded-[20px] border border-line bg-card shadow-2xl">
          <div className="flex items-center gap-2 px-4 pt-4 pb-2">
            <h2 className="flex-1 text-[17px] font-bold">Bildirishnomalar</h2>
            <button
              type="button"
              className="text-sm font-semibold text-primary-strong"
              onClick={async () => {
                await markNotificationsRead(null);
                await load();
              }}
            >
              Hammasi o‘qildi
            </button>
          </div>
          <div role="group" aria-label="Saralash" className="flex gap-1 px-4 pb-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cx(
                  'rounded-[10px] px-3 py-1.5 text-[13px] font-semibold',
                  tab === t.id ? 'bg-primary text-white' : 'bg-muted text-subtle',
                )}
              >
                {t.label} · {data.items.filter((n) => t.match(n) && !n.read_at).length}
              </button>
            ))}
          </div>
          <ul className="flex-1 overflow-auto px-2 pb-2">
            {shown.length === 0 && <li className="p-6 text-center text-sm text-subtle">Hozircha bildirishnoma yo‘q</li>}
            {groupByKind(shown).map((g) =>
              g.items.length === 1 ? (
                <li key={g.items[0]!.id}>{item(g.items[0]!)}</li>
              ) : (
                <li key={`g-${g.kind}`}>
                  <button
                    type="button"
                    aria-expanded={expanded === g.kind}
                    onClick={() => setExpanded((k) => (k === g.kind ? null : g.kind))}
                    className={cx(
                      'flex w-full items-start gap-3 rounded-xl p-3 text-left hover:bg-muted',
                      g.unread > 0 && 'bg-muted/60',
                    )}
                  >
                    <span className="flex-1">
                      <span className="block text-sm font-semibold">
                        {g.items.length} ta: {groupLabel(g.items[0]!)}
                        {g.unread > 0 ? ` · ${g.unread} o‘qilmagan` : ''}
                      </span>
                      <span className="block text-xs text-subtle">
                        {[...new Set(g.items.map((n) => n.lead_name).filter(Boolean))].slice(0, 2).join(', ')}
                        {g.items.length > 2 ? ` va yana ${g.items.length - 2} ta` : ''} · {when(g.items[0]!.created_at)}
                      </span>
                    </span>
                    <ChevronDown
                      size={16}
                      className={cx(
                        'mt-1 shrink-0 text-subtle transition-transform',
                        expanded === g.kind && 'rotate-180',
                      )}
                      aria-hidden="true"
                    />
                  </button>
                  {expanded === g.kind && (
                    <ul className="ml-4 border-l border-line pl-1">
                      {g.items.map((n) => (
                        <li key={n.id}>{item(n)}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ),
            )}
          </ul>
          <p className="border-t border-line bg-muted px-4 py-3 text-xs text-subtle">
            Yangi xabar kelganda ovoz beradi (sahifa ochiq bo‘lsa).
          </p>
        </div>
      )}
    </div>
  );
}

function beep() {
  try {
    const Ctx =
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.08, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.26);
  } catch {
    /* sound is optional */
  }
}
