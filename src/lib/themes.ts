/**
 * The looks of the CRM (U30). `id` is the class on <html> and the value kept in the browser: "light" and "dark"
 * keep their old names, so a choice made before U30 still works. Colours: src/app/globals.css.
 */
export const THEMES = [
  { id: 'light', name: 'Sedana', hint: 'Iliq oq, qora va oltin' },
  { id: 'asal', name: 'Asal', hint: 'Sariq va qora' },
  { id: 'dark', name: 'Tun', hint: 'Qora va oltin, tungi' },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

/** Follows the computer: "Sedana" by day, "Tun" when the computer is in its dark mode. */
export const AUTO_THEME = { id: 'system', name: 'Avto', hint: 'Kompyuter sozlamasiga qarab' } as const;
