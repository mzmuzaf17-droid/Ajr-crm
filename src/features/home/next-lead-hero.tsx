'use client';
import { ArrowUpRight, Phone } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { cx } from '@/components/ui';
import { logCallAttempt } from '@/features/leads/actions';
import { StageChip } from '@/features/leads/lead-chip';
import type { Stage } from '@/lib/labels';

export interface NextLead {
  id: string;
  full_name: string | null;
  phone_masked: string;
  product: string | null;
  stage: Stage;
  reason: string;
  urgent: boolean;
  is_returning: boolean;
}

/** The first thing an operator sees (ui.md 1.1, AC-150): who to call now. */
export function NextLeadHero({ lead, fullPhone, waiting }: { lead: NextLead | null; fullPhone: string | null; waiting: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!lead) {
    return (
      <section className="flex flex-col justify-center gap-2 rounded-[22px] border border-line bg-card p-7" data-testid="next-lead">
        <h2 className="text-xl font-bold">Hozircha navbat bo‘sh</h2>
        <p className="text-sm text-subtle">Ish boshqaruvchi lid biriktirganda shu yerda paydo bo‘ladi. Yangi lidni o‘zingiz ham qo‘shishingiz mumkin.</p>
        <Link href="/lid/yangi" className="mt-2 self-start rounded-xl border border-line px-4 py-2 text-sm font-semibold hover:bg-muted">
          Yangi lid qo‘shish
        </Link>
      </section>
    );
  }
  return (
    <section
      className="relative flex flex-col gap-5 overflow-hidden rounded-[22px] border border-primary/40 bg-[linear-gradient(135deg,rgb(123_108_255/0.22),rgb(123_108_255/0.04)_55%)] p-7"
      data-testid="next-lead"
      aria-labelledby="next-lead-name"
    >
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold text-subtle">Keyingi lid</p>
        <p className={cx('text-sm font-semibold', lead.urgent ? 'text-[#FBBF24]' : 'text-primary-strong')}>{lead.reason}</p>
        <h2 id="next-lead-name" className="text-[30px] leading-tight font-bold tracking-tight">
          {lead.full_name ?? 'Ismsiz'}
        </h2>
        <div className="flex flex-wrap items-center gap-2 text-sm text-subtle">
          <span className="tabular-nums">{lead.phone_masked}</span>
          {lead.product && <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary-strong">{lead.product}</span>}
          <StageChip stage={lead.stage} />
          {lead.is_returning && <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-xs font-semibold text-[#92400E]">Eski mijoz</span>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {fullPhone ? (
          <a
            href={`callto:${fullPhone}`}
            onClick={() =>
              start(async () => {
                await logCallAttempt(lead.id);
                router.refresh();
              })
            }
            aria-disabled={pending}
            className="flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 text-[15px] font-bold text-white hover:bg-primary-hover"
          >
            <Phone size={18} aria-hidden="true" /> Qo‘ng‘iroq qilish
          </a>
        ) : (
          <span className="rounded-xl bg-muted px-4 py-3 text-sm text-subtle">Raqam noto‘g‘ri — kartochkada tekshiring</span>
        )}
        <Link href={`/lid/${lead.id}`} className="flex min-h-12 items-center gap-1.5 rounded-xl border border-line px-5 text-[15px] font-semibold hover:bg-muted">
          Kartochkani ochish <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <p className="text-sm text-subtle">
        Navbatda yana {waiting} ta lid.{' '}
        <Link href="/mijozlar?v=navbat" className="font-semibold text-primary-strong hover:underline">
          Navbatni ochish
        </Link>
      </p>
    </section>
  );
}
