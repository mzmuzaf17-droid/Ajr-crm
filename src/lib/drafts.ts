/**
 * Unsent "Ichki izoh" text kept in this browser, so a closed tab does not lose it.
 * Only on this computer, removed when the note is saved, and dropped after 3 days.
 */
export type DraftStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const KEY = 'ajr_note_draft:';
const MAX_AGE = 3 * 86400_000;

export function readDraft(store: DraftStore, lead: string, now = Date.now()): string {
  try {
    const raw = store.getItem(KEY + lead);
    if (!raw) return '';
    const d = JSON.parse(raw) as { text?: unknown; at?: unknown };
    if (typeof d.text !== 'string' || typeof d.at !== 'number' || now - d.at > MAX_AGE) {
      store.removeItem(KEY + lead);
      return '';
    }
    return d.text;
  } catch {
    return '';
  }
}

export function writeDraft(store: DraftStore, lead: string, text: string, now = Date.now()): void {
  try {
    if (text.trim()) store.setItem(KEY + lead, JSON.stringify({ text, at: now }));
    else store.removeItem(KEY + lead);
  } catch {
    /* storage full or blocked: the note box still works */
  }
}

export function clearDraft(store: DraftStore, lead: string): void {
  try {
    store.removeItem(KEY + lead);
  } catch {
    /* ignore */
  }
}

/** All drafts of this browser (on logout: a note may hold health details, the next person must not see it). */
export function clearAllDrafts(store: Pick<Storage, 'key' | 'length' | 'removeItem'>): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k?.startsWith(KEY)) keys.push(k);
    }
    for (const k of keys) store.removeItem(k);
  } catch {
    /* ignore */
  }
}

/** localStorage, or a no-op store when the browser blocks it (reading the property itself can throw). */
export function browserStore(): Storage | DraftStore {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  }
}
