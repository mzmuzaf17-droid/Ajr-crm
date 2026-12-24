'use client';
import { useTheme } from 'next-themes';
import { AUTO_THEME, THEMES } from '@/lib/themes';
import { useMounted } from '@/lib/use-now';
import { cx } from './ui';

/** The two halves of a sample: a look's class and the token painted there. "Avto" is day and night. */
const HALVES: Record<string, [string, string][]> = {
  light: [
    ['light', '--background'],
    ['light', '--primary'],
  ],
  asal: [
    ['asal', '--action'],
    ['asal', '--primary'],
  ],
  dark: [
    ['dark', '--background'],
    ['dark', '--primary'],
  ],
  system: [
    ['light', '--background'],
    ['dark', '--background'],
  ],
};

/** The look's own colours: the class puts its tokens on this small sample. */
export function ThemeSample({ id }: { id: string }) {
  return (
    <span
      aria-hidden
      className="flex h-5 w-[34px] shrink-0 overflow-hidden rounded-[7px] shadow-[0_0_0_1px_var(--n-field,var(--border))]"
    >
      {HALVES[id]!.map(([look, token], i) => (
        <span key={i} className={cx(look, 'flex-1')} style={{ background: `var(${token})` }} />
      ))}
    </span>
  );
}

/** The look of the CRM: four samples in a row (operator menu, "Yana" on a phone). */
export function ThemeChoice({ inMenu = false }: { inMenu?: boolean }) {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  return (
    <div role="group" aria-label="Rang" className="grid grid-cols-4 gap-1 px-1">
      {[...THEMES, AUTO_THEME].map((t) => {
        const on = mounted && theme === t.id;
        return (
          <button
            key={t.id}
            type="button"
            {...(inMenu ? { role: 'menuitemradio', 'aria-checked': on, tabIndex: -1 } : { 'aria-pressed': on })}
            title={t.hint}
            onClick={() => setTheme(t.id)}
            className={cx(
              'flex h-14 flex-col items-center justify-center gap-[5px] rounded-xl text-[12.5px] leading-4',
              on ? 'bg-primary-soft font-semibold text-primary-strong' : 'font-medium text-fg hover:bg-muted',
            )}
          >
            <ThemeSample id={t.id} />
            {t.name}
          </button>
        );
      })}
    </div>
  );
}
