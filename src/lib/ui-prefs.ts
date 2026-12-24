/**
 * Cookie that remembers a folded side panel (U33); read on the server, so the first paint has no jump.
 * Without it (and with the values used before U33) the panel is open.
 */
export const SIDEBAR_COOKIE = 'ajr_sidebar';
export const SIDEBAR_FOLDED = 'rail';

/**
 * "Oxirgi ochilganlar": "<user id>.<lead id>.<lead id>…", newest first. Only ids stay in the browser; names and
 * stages are read on the server with the user's own rights. Another login on the same computer starts empty.
 */
export const RECENT_COOKIE = 'ajr_recent';
const RECENT_MAX = 5;
export const LEAD_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export function parseRecent(v: string | undefined, me: string): string[] {
  const [owner, ...ids] = (v ?? '').split('.');
  return owner === me ? ids.filter((id) => LEAD_ID.test(id)).slice(0, RECENT_MAX) : [];
}

export function addRecent(v: string | undefined, me: string, lead: string): string {
  const ids = parseRecent(v, me);
  const next = LEAD_ID.test(lead) ? [lead, ...ids.filter((id) => id !== lead)] : ids;
  return [me, ...next.slice(0, RECENT_MAX)].join('.');
}

/**
 * Lead card: width of the client pane in % of the card (docs/loyiha.md 16, V7-8). A cookie, read on the
 * server, so the first paint already has the chosen width.
 */
export const CARD_SPLIT_COOKIE = 'ajr_card_split';
export const CARD_SPLIT_MIN = 20;
export const CARD_SPLIT_MAX = 30;
export const CARD_SPLIT_DEFAULT = 20;

export function clampSplit(v: number): number {
  return Math.min(CARD_SPLIT_MAX, Math.max(CARD_SPLIT_MIN, Math.round(v)));
}

export function parseSplit(v: string | undefined): number {
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? clampSplit(n) : CARD_SPLIT_DEFAULT;
}
