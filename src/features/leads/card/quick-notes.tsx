'use client';
import { useState } from 'react';
import { useDialog } from '@/components/overlay';
import { cx } from '@/components/ui';
import { addNoteTemplate, deleteNoteTemplate } from '../actions';
import { CloseIcon } from './icons';
import { Alert, GO } from './kit';

/** A ready phrase of mine ("Tezkor izoh"): only I see it. */
export interface MyTemplate {
  id: string;
  text: string;
}

const OFFLINE = { ok: false as const, error: 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.' };

/** "Sozlamalar: tezkor izohlar": my own ready phrases, added and removed one by one. */
export function QuickNotes({
  list,
  onChange,
  onClose,
}: {
  list: MyTemplate[];
  onChange: (list: MyTemplate[]) => void;
  onClose: () => void;
}) {
  const box = useDialog(onClose);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    const r = await addNoteTemplate(t).catch(() => OFFLINE);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.data) onChange([...list.filter((x) => x.id !== r.data!.id), r.data]);
    setText('');
  };
  const remove = async (id: string) => {
    setBusy(true);
    const r = await deleteNoteTemplate(id).catch(() => OFFLINE);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onChange(list.filter((x) => x.id !== id));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tezkor izohlar"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-k-veil px-3 py-9"
    >
      <div
        ref={box}
        tabIndex={-1}
        className="flex w-full max-w-[520px] flex-col gap-3.5 rounded-[22px] bg-k-pop px-[22px] pt-5 pb-[22px] outline-none"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[20px] font-semibold">Sozlamalar: tezkor izohlar</h2>
          <button
            type="button"
            aria-label="Yopish"
            title="Yopish"
            onClick={onClose}
            className="flex size-11 flex-none items-center justify-center rounded-full bg-muted text-fg"
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <div className="flex flex-col gap-1.5">
          {list.map((q) => (
            <div
              key={q.id}
              className="flex min-h-[46px] items-center gap-2.5 rounded-xl border border-line pl-3.5 text-[15px]"
            >
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{q.text}</span>
              <button
                type="button"
                aria-label={`O‘chirish: ${q.text}`}
                title="O‘chirish"
                disabled={busy}
                onClick={() => void remove(q.id)}
                className="flex size-11 flex-none items-center justify-center text-subtle"
              >
                <CloseIcon size={16} />
              </button>
            </div>
          ))}
          {!list.length && <p className="text-subtle">Hali tezkor izoh yo‘q. Ko‘p yozadigan gaplaringizni qo‘shing.</p>}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input
            aria-label="Yangi tezkor izoh"
            placeholder="Yangi izoh matni…"
            maxLength={300}
            value={text}
            onChange={(e) => (setText(e.target.value), setError(null))}
            className="h-[46px] min-w-0 flex-1 rounded-xl border border-k-field bg-card px-[13px] text-[15px] text-fg max-[700px]:text-[16px]"
          />
          <button type="submit" disabled={busy} className={cx(GO, 'flex-none rounded-xl px-5 text-[15px]')}>
            Qo‘shish
          </button>
        </form>
        {error && <Alert>{error}</Alert>}
      </div>
    </div>
  );
}
