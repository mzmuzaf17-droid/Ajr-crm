'use client';
import { Download, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { NewLeadButton } from '@/features/leads/new-lead';
import { MessagesButton } from '@/features/notifications/messages';
import type { ProductOption, SourceOption } from './app-shell';
import type { Person } from './operator-menu';
import { ThemeSwitch } from './theme-switch';
import { cx } from './ui';

const round = 'flex size-11 flex-none items-center justify-center rounded-full text-fg hover:text-primary-strong';
const search = () => window.dispatchEvent(new Event('ajr:search'));

/**
 * The top of the home screen (U40): the greeting is the search itself, no strip behind it. It leaves with the page;
 * once it is out of sight its buttons stay as a small island in the corner.
 */
export function HomeBar({
  me,
  products,
  sources,
  toolbarRef,
}: {
  me: Person;
  products: ProductOption[];
  sources: SourceOption[];
  toolbarRef: (node: HTMLDivElement | null) => void;
}) {
  const bar = useRef<HTMLElement>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => setGone(!e!.isIntersecting));
    seen.observe(bar.current!);
    return () => seen.disconnect();
  }, []);
  const name = me.full_name.split(' ')[0];
  return (
    <header ref={bar} className="nv relative z-30 px-2 pt-2 pb-2 text-sm leading-[1.35] md:p-3 print:hidden">
      <div className="relative mx-auto flex h-11 max-w-[1636px] items-center gap-2 md:h-12">
        <button
          type="button"
          onClick={search}
          aria-label="Kimni qidiramiz? Qidirish (Ctrl K)"
          title="Umumiy qidiruv (Ctrl K)"
          className="flex h-full min-w-0 flex-1 items-center gap-[9px] rounded-3xl bg-n-strip px-3.5 text-left shadow-n-strip hover:bg-n-pop md:gap-3 md:px-5 md:text-base lg:max-w-[27.5rem] min-[89.75rem]:max-w-[35rem]"
        >
          <Search className="size-[17px] flex-none text-[var(--link)] md:size-[18px]" aria-hidden />
          <span className="truncate text-subtle md:hidden">
            <b className="text-fg">{name},</b> kimni qidiramiz?
          </span>
          <span className="truncate text-subtle max-md:hidden">
            <b className="text-fg">Salom, {name}.</b> Kimni qidiramiz?
          </span>
        </button>
        <div className="flex flex-none items-center gap-2 lg:ml-auto">
          <div ref={toolbarRef} className="contents" />
          {me.role !== 'operator' && (
            <a
              href="/api/eksport"
              className={cx(round, 'bg-n-strip hover:bg-primary-soft max-md:hidden')}
              title="Excel eksport"
              aria-label="Excel eksport"
            >
              <Download className="size-[18px]" aria-hidden />
            </a>
          )}
          <ThemeSwitch className="bg-n-strip max-md:hidden" />
          <div
            data-island={gone || undefined}
            className={
              gone
                ? 'ajr-pop fixed top-2.5 right-2 z-30 flex gap-0.5 rounded-[26px] bg-n-strip p-1 shadow-n-island md:right-5'
                : 'flex gap-2'
            }
          >
            {gone && (
              <button
                type="button"
                onClick={search}
                aria-label="Qidiruv"
                title="Umumiy qidiruv (Ctrl K)"
                className={cx(round, 'hover:bg-muted')}
              >
                <Search className="size-[18px]" aria-hidden />
              </button>
            )}
            <MessagesButton
              floating={gone}
              className={cx(round, gone ? 'hover:bg-muted' : 'bg-n-strip hover:bg-primary-soft')}
            />
            <NewLeadButton products={products} sources={sources} look={gone ? 'small' : 'home'} />
          </div>
        </div>
      </div>
    </header>
  );
}
