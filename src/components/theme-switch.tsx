'use client';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useMounted } from '@/lib/use-now';
import { cx } from './ui';

/** Until a look is picked the CRM follows the computer, so the switch asks what is on the screen now. */
function useNight() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const night = mounted && resolvedTheme === 'dark';
  return { night, flip: () => setTheme(night ? 'light' : 'dark') };
}

const face =
  'relative z-10 flex size-9 items-center justify-center rounded-full transition-colors duration-200 motion-reduce:transition-none';

/** Sun and moon in the top row, beside "Yangi lid". The class on <html> moves the knob, so the first paint is right. */
export function ThemeSwitch({ className }: { className?: string }) {
  const { night, flip } = useNight();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={night}
      aria-label="Tungi ko‘rinish"
      title={night ? 'Kunduzgi ko‘rinishga o‘tish' : 'Tungi ko‘rinishga o‘tish'}
      onClick={flip}
      className={cx('relative flex h-11 w-20 flex-none items-center rounded-full p-1', className)}
    >
      <span
        aria-hidden
        className="absolute left-1 size-9 rounded-full bg-primary-soft transition-transform duration-200 ease-out motion-reduce:transition-none dark:translate-x-9"
      />
      <span aria-hidden className={cx(face, 'text-primary-strong dark:text-subtle')}>
        <Sun className="size-[18px]" />
      </span>
      <span aria-hidden className={cx(face, 'text-subtle dark:text-primary-strong')}>
        <Moon className="size-[17px]" />
      </span>
    </button>
  );
}

/** The same switch as a line of a menu: for phones ("Yana") and for the logistics, who have no top row. */
export function ThemeRow({ className, inMenu = false }: { className: string; inMenu?: boolean }) {
  const { night, flip } = useNight();
  return (
    <button
      type="button"
      {...(inMenu
        ? { role: 'menuitemcheckbox', 'aria-checked': night, tabIndex: -1 }
        : { role: 'switch', 'aria-checked': night })}
      onClick={flip}
      className={className}
    >
      <Moon className="size-[18px] text-subtle" aria-hidden /> Tungi ko‘rinish
      <span aria-hidden className="ml-auto flex h-6 w-10 items-center rounded-full bg-muted p-[3px] dark:bg-primary">
        <span className="size-[18px] rounded-full bg-subtle transition-transform duration-200 motion-reduce:transition-none dark:translate-x-4 dark:bg-primary-fg" />
      </span>
    </button>
  );
}
