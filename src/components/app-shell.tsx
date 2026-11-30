'use client';
import { ArchiveRestore, BarChart3, Bell, ChevronDown, ClipboardList, FileUp, Inbox, LayoutDashboard, ListChecks, LogOut, Moon, Plus, Settings, Sun, TrendingUp, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { logout } from '@/features/auth/actions';
import { markNotificationsRead, saveTheme, setWorkStatus } from '@/features/common/actions';
import type { Me, Role } from '@/lib/auth';
import { when } from '@/lib/format';
import { ROLE_LABEL } from '@/lib/labels';
import { useMounted } from '@/lib/use-now';
import { cx } from './ui';

type NavItem = { href: string; label: string; icon: typeof Users; roles: Role[] };

const NAV: NavItem[] = [
  { href: '/mijozlar', label: 'Mijozlarim', icon: Users, roles: ['operator'] },
  { href: '/vazifalar', label: 'Vazifalarim', icon: ListChecks, roles: ['operator', 'manager'] },
  { href: '/xona', label: 'Xona', icon: LayoutDashboard, roles: ['manager', 'admin'] },
  { href: '/lidlar', label: 'Barcha lidlar', icon: ClipboardList, roles: ['manager', 'director', 'admin'] },
  { href: '/xonasiz', label: 'Xonasiz lidlar', icon: Inbox, roles: ['admin'] },
  { href: '/import', label: 'Import', icon: FileUp, roles: ['manager', 'admin'] },
  { href: '/yoqotilganlar', label: 'Yo‘qotilganlar', icon: ArchiveRestore, roles: ['manager', 'admin'] },
  { href: '/lid/yangi', label: 'Yangi lid', icon: Plus, roles: ['operator', 'manager', 'admin'] },
  { href: '/hisobot', label: 'Hisobot', icon: BarChart3, roles: ['manager', 'director', 'admin'] },
  { href: '/hisobot/analitika', label: 'Analitika', icon: TrendingUp, roles: ['manager', 'director', 'admin'] },
  { href: '/sozlamalar', label: 'Sozlamalar', icon: Settings, roles: ['admin'] },
];

export function AppShell({ me, demo, children }: { me: Me; demo: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const items = NAV.filter((n) => n.roles.includes(me.role));
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <nav
        aria-label="Asosiy menyu"
        className="order-last flex shrink-0 items-center gap-1 overflow-x-auto bg-sidebar px-2 py-2 md:order-first md:w-[72px] md:flex-col md:py-4"
      >
        <Link
          href="/"
          className="mb-0 hidden size-10 items-center justify-center rounded-xl bg-primary text-xs font-bold text-white md:mb-4 md:flex"
          aria-label="Bosh sahifa"
        >
          AJR
        </Link>
        {items.map((n) => {
          const under = (h: string) =>
            pathname === h || (h !== '/' && pathname.startsWith(h + '/') && h !== '/lid/yangi');
          // The most specific item wins (/hisobot/analitika is not also "Hisobot").
          const active = under(n.href) && !items.some((o) => o.href.length > n.href.length && under(o.href));
          const Icon = n.icon;
          return (
            <Link
              key={n.href}
              href={n.href}
              title={n.label}
              aria-label={n.label}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'group relative flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors',
                active ? 'bg-primary text-white' : 'text-sidebar-fg hover:bg-white/10',
              )}
            >
              <Icon size={20} aria-hidden="true" />
              <span className="pointer-events-none absolute left-14 z-50 hidden rounded-lg bg-sidebar px-2 py-1 text-xs whitespace-nowrap text-white shadow-lg group-hover:md:block">
                {n.label}
              </span>
            </Link>
          );
        })}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        {demo && (
          <div className="bg-[#FFFBEB] px-4 py-1.5 text-center text-xs font-semibold text-[#92400E] dark:bg-[#3a2a08] dark:text-[#fde68a]">
            Demo rejim: barcha ma’lumotlar soxta va vaqtinchalik (server qayta ishga tushsa, boshlang‘ich holatga
            qaytadi).
          </div>
        )}
        <header className="flex flex-wrap items-center justify-end gap-2 border-b border-line bg-card/60 px-4 py-2 backdrop-blur">
          <div className="mr-auto flex items-center gap-2 text-sm">
            <span className="font-semibold">{me.full_name}</span>
            <span className="text-subtle">
              {ROLE_LABEL[me.role]}
              {me.room_name ? ` · ${me.room_name}` : ''}
            </span>
          </div>
          {me.role !== 'director' && me.role !== 'admin' && <WorkStatus status={me.work_status} />}
          <NotificationBell />
          <ThemeToggle />
          <form action={logout}>
            <button
              type="submit"
              className="flex size-10 items-center justify-center rounded-xl text-subtle hover:bg-muted"
              aria-label="Chiqish"
              title="Chiqish"
            >
              <LogOut size={18} aria-hidden="true" />
            </button>
          </form>
        </header>
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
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

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = mounted && resolvedTheme === 'dark';
  return (
    <button
      type="button"
      className="flex size-10 items-center justify-center rounded-xl text-subtle hover:bg-muted"
      aria-label={dark ? 'Yorug‘ mavzu' : 'Qorong‘i mavzu'}
      title={dark ? 'Yorug‘ mavzu' : 'Qorong‘i mavzu'}
      onClick={() => {
        const next = dark ? 'light' : 'dark';
        setTheme(next);
        void saveTheme(next);
      }}
    >
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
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
