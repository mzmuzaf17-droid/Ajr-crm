import { cx } from '@/components/ui';

/** Shapes of the home screen and the rating (U34), from the approved picture. They live inside `.nv`. */
export const panel = 'rounded-[20px] bg-n-strip shadow-n-strip';

export const smallTrack = 'flex flex-none gap-0.5 rounded-[20px] bg-muted p-1';
export const smallItem = (on: boolean) =>
  cx(
    'flex h-8 items-center rounded-2xl px-2.5 text-[13px] font-semibold whitespace-nowrap md:px-[13px] touch:h-9',
    on ? 'bg-n-strip text-primary-strong shadow-n-card dark:bg-n-on dark:shadow-none' : 'hover:text-primary-strong',
  );
