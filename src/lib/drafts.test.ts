import { describe, expect, it } from 'vitest';
import { clearAllDrafts, clearDraft, readDraft, writeDraft, type DraftStore } from './drafts';

function store(): DraftStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('note drafts', () => {
  it('a written note comes back for the same lead only', () => {
    const s = store();
    writeDraft(s, 'lead-1', 'Ertaga qo‘ng‘iroq', 1000);
    expect(readDraft(s, 'lead-1', 2000)).toBe('Ertaga qo‘ng‘iroq');
    expect(readDraft(s, 'lead-2', 2000)).toBe('');
  });
  it('an empty note removes the draft', () => {
    const s = store();
    writeDraft(s, 'lead-1', 'x', 1000);
    writeDraft(s, 'lead-1', '   ', 1000);
    expect(s.data.size).toBe(0);
  });
  it('old drafts (over 3 days) are dropped', () => {
    const s = store();
    writeDraft(s, 'lead-1', 'eski', 0);
    expect(readDraft(s, 'lead-1', 3 * 86400_000 + 1)).toBe('');
    expect(s.data.size).toBe(0);
  });
  it('saved note clears the draft; broken data is ignored', () => {
    const s = store();
    writeDraft(s, 'lead-1', 'x', 0);
    clearDraft(s, 'lead-1');
    expect(readDraft(s, 'lead-1', 0)).toBe('');
    s.setItem('ajr_note_draft:lead-3', '{bad json');
    expect(readDraft(s, 'lead-3', 0)).toBe('');
  });
  it('a blocked storage never breaks the page', () => {
    const broken: DraftStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readDraft(broken, 'a', 0)).toBe('');
    expect(() => writeDraft(broken, 'a', 'x', 0)).not.toThrow();
    expect(() => clearDraft(broken, 'a')).not.toThrow();
  });
  it('logging out removes every draft, other keys stay', () => {
    const data = new Map<string, string>([['theme', 'dark']]);
    const s = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
      key: (i: number) => [...data.keys()][i] ?? null,
      get length() {
        return data.size;
      },
    };
    writeDraft(s, 'lead-1', 'a', 1);
    writeDraft(s, 'lead-2', 'b', 1);
    clearAllDrafts(s);
    expect([...data.keys()]).toEqual(['theme']);
  });
  it('blocked storage does not break anything', () => {
    const bad = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
      key: () => {
        throw new Error('blocked');
      },
      length: 1,
    };
    expect(() => clearAllDrafts(bad)).not.toThrow();
    expect(readDraft(bad, 'x')).toBe('');
  });
});
