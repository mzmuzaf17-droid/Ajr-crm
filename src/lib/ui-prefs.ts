/**
 * Cookie that remembers a pinned (always open) sidebar; read on the server, so the first paint has no jump.
 * Without it the sidebar is a narrow icon rail that opens while the mouse is over it.
 */
export const SIDEBAR_COOKIE = 'ajr_sidebar';
export const SIDEBAR_PINNED = 'pin';

/**
 * Lead card: width of the client pane in % of the card (docs/loyiha.md 16, V7-8). A cookie, read on the
 * server, so the first paint already has the chosen width.
 */
export const CARD_SPLIT_COOKIE = 'ajr_card_split';
export const CARD_SPLIT_MIN = 20;
export const CARD_SPLIT_MAX = 30;
export const CARD_SPLIT_DEFAULT = 26;

export function clampSplit(v: number): number {
  return Math.min(CARD_SPLIT_MAX, Math.max(CARD_SPLIT_MIN, Math.round(v)));
}

export function parseSplit(v: string | undefined): number {
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? clampSplit(n) : CARD_SPLIT_DEFAULT;
}
