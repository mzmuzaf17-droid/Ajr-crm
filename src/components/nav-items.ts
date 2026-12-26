import {
  ChartColumn,
  ClipboardCheck,
  DoorOpen,
  House,
  Inbox,
  ListChecks,
  Megaphone,
  PackageCheck,
  Settings,
  ShoppingBag,
  Sparkles,
  Truck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { News } from '@/features/notifications/queries';
import type { Role } from '@/lib/labels';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: { n: number; late: boolean; title: string };
}

/** The menu of the CRM, the same on the side panel and in the button row of a phone. */
export function navItems(role: Role, counts: Pick<News, 'newLeads' | 'overdue' | 'toApprove' | 'applications'>) {
  const orders: NavItem = { href: '/zakazlar', label: 'Zakazlar', icon: PackageCheck };
  const couriers: NavItem = { href: '/kuryerlar', label: 'Kuryerlar', icon: Truck };
  // B1.4: the logistics has its orders and the couriers' day, nothing else.
  if (role === 'logistics') return { work: [orders, couriers], team: [], grow: [], admin: [] };
  const work: NavItem[] = [
    { href: '/', label: 'Bosh ekran', icon: House },
    {
      href: '/lidlar',
      label: 'Lidlar',
      icon: Users,
      badge: { n: counts.newLeads, late: false, title: 'yangi lid qo‘ng‘iroq kutmoqda' },
    },
    // B1.5: every order and how it went (the logistics keeps its own "Zakazlar").
    { href: '/buyurtmalar', label: 'Buyurtmalar', icon: ShoppingBag },
    {
      href: '/vazifalar',
      label: 'Vazifalar',
      icon: ListChecks,
      badge: { n: counts.overdue, late: true, title: 'kechikkan vazifa' },
    },
  ];
  const team: NavItem[] =
    role === 'operator'
      ? []
      : [
          {
            href: '/tasdiqlash',
            label: 'Tasdiqlash',
            icon: ClipboardCheck,
            badge: { n: counts.toApprove, late: false, title: 'zakaz tasdiq kutmoqda' },
          },
          { href: '/xona', label: 'Xona', icon: DoorOpen },
          {
            href: '/arizalar',
            label: 'Arizalar',
            icon: Inbox,
            badge: { n: counts.applications, late: true, title: 'arizadan lid ochilmagan' },
          },
          ...(role === 'admin' ? [orders] : []),
          couriers,
        ];
  const grow: NavItem[] = [
    { href: '/analitika', label: 'Analitika', icon: ChartColumn },
    { href: '/ai', label: 'AI agent', icon: Sparkles },
  ];
  const ads: NavItem = { href: '/reklama', label: 'Reklama', icon: Megaphone };
  const admin: NavItem[] =
    role === 'admin'
      ? [ads, { href: '/sozlamalar', label: 'Sozlamalar', icon: Settings }]
      : role === 'rop'
        ? [ads]
        : [];
  return { work, team, grow, admin };
}

/** "Baza" is the second board of "Lidlar" (the switch above it), not a page of its own. */
export function isActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/';
  const under = (p: string) => pathname === p || pathname.startsWith(`${p}/`);
  return under(href) || (href === '/lidlar' && under('/baza'));
}

export const badgeText = (n: number) => (n > 99 ? '99+' : String(n));
