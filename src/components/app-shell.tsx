'use client';
import {
  ArrowRight,
  DoorOpen,
  BarChart3,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useState } from 'react';
import { logout } from '@/features/auth/actions';
import { CommandSearch } from '@/features/leads/command-search';
import { NewLeadButton } from '@/features/leads/new-lead';
import type { Me } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/labels';
import { useMounted } from '@/lib/use-now';
import { Avatar, cx } from './ui';

const NAV = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/lidlar', label: 'Lidlar', icon: Users },
  { href: '/vazifalar', label: 'Vazifalar', icon: ListChecks },
  { href: '/analitika', label: 'Analitika', icon: BarChart3 },
  { href: '/ai', label: 'AI agent', icon: Sparkles },
];

export type ProductOption = { id: string; name: string; price: number };

export function AppShell({
  me,
  demo,
  products,
  children,
}: {
  me: Me;
  demo: boolean;
  products: ProductOption[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const items = [
    ...NAV,
    ...(me.role !== 'operator' ? [{ href: '/xona', label: 'Xona', icon: DoorOpen }] : []),
    ...(me.role === 'admin' ? [{ href: '/sozlamalar', label: 'Sozlamalar', icon: Settings }] : []),
  ];
  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(href + '/');

  const nav = (
    <nav aria-label="Asosiy menyu" className="flex flex-1 flex-col gap-1">
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          window.dispatchEvent(new Event('ajr:search'));
        }}
        className="flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium text-sidebar-fg hover:bg-white/5 hover:text-white"
      >
        <Search className="size-[18px]" aria-hidden />
        <span className="flex-1 text-left">Qidirish</span>
        <kbd className="rounded border border-white/15 px-1.5 text-[11px]">Ctrl K</kbd>
      </button>
      {items.map((n) => {
        const Icon = n.icon;
        const active = isActive(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={() => setOpen(false)}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
              active ? 'bg-white/10 text-white' : 'text-sidebar-fg hover:bg-white/5 hover:text-white',
            )}
          >
            <Icon className="size-[18px]" aria-hidden />
            {n.label}
          </Link>
        );
      })}
    </nav>
  );

  const footer = (
    <div className="flex flex-col gap-1 border-t border-white/10 pt-3">
      <div className="flex items-center gap-3 px-2 py-1">
        <Avatar name={me.full_name} size={32} />
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{me.full_name}</div>
          <div className="text-xs text-sidebar-fg">{ROLE_LABEL[me.role]}</div>
        </div>
      </div>
      <ThemeToggle />
      <Link
        href="/parol"
        className="flex min-h-9 items-center gap-3 rounded-xl px-3 text-sm text-sidebar-fg hover:bg-white/5 hover:text-white"
      >
        <KeyRound className="size-4" aria-hidden /> Parolni almashtirish
      </Link>
      <form action={logout}>
        <button
          type="submit"
          className="flex min-h-9 w-full items-center gap-3 rounded-xl px-3 text-sm text-sidebar-fg hover:bg-white/5 hover:text-white"
        >
          <LogOut className="size-4" aria-hidden /> Chiqish
        </button>
      </form>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-60">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col gap-4 bg-sidebar p-4 lg:flex">
        <Brand />
        <div className="flex flex-col gap-2">
          <NewLeadButton products={products} />
          <Link
            href="/keyingi"
            prefetch={false}
            className="flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/15 text-sm font-semibold text-white hover:bg-white/10"
          >
            Keyingi lid <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        {nav}
        {footer}
      </aside>

      {/* Mobile top bar + drawer */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-sidebar px-4 py-2 lg:hidden">
        <Brand />
        <div className="flex items-center gap-2">
          <NewLeadButton products={products} compact />
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex size-10 items-center justify-center rounded-xl text-white hover:bg-white/10"
            aria-label="Menyuni ochish"
          >
            <Menu className="size-5" aria-hidden />
          </button>
        </div>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menyu">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Menyuni yopish"
            onClick={() => setOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col gap-4 bg-sidebar p-4">
            <div className="flex items-center justify-between">
              <Brand />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex size-10 items-center justify-center rounded-xl text-white hover:bg-white/10"
                aria-label="Yopish"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            {nav}
            {footer}
          </div>
        </div>
      )}

      <main className="mx-auto flex max-w-[1500px] flex-col gap-5 px-4 py-5 lg:px-8 lg:py-7">
        {demo && (
          <div className="rounded-xl border border-dashed border-line bg-card px-3 py-1.5 text-xs text-subtle">
            Demo rejim: barcha ma’lumotlar soxta.
          </div>
        )}
        {children}
      </main>
      <CommandSearch />
    </div>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-xs font-bold text-white">
        AJR
      </span>
      <span className="text-[15px] font-bold text-white">AJR CRM</span>
    </Link>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = mounted && resolvedTheme === 'dark';
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      className="flex min-h-9 items-center gap-3 rounded-xl px-3 text-sm text-sidebar-fg hover:bg-white/5 hover:text-white"
    >
      {dark ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
      {dark ? 'Kunduzgi rejim' : 'Tungi rejim'}
    </button>
  );
}
