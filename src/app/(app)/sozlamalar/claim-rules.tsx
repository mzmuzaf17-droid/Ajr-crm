'use client';
import { useState } from 'react';
import { Overlay } from '@/components/overlay';
import { Button, Card, CardTitle, Field, Input, Textarea } from '@/components/ui';
import { deleteClaimRule, saveClaimRule } from '@/features/admin/actions';
import type { ClaimRule } from '@/features/claims/match';
import { ConfirmDelete } from './confirm-delete';
import { Err, useSave } from './use-save';

export type ClaimRow = ClaimRule & { id: string };

/** B3.2: words an operator must not promise. Notes and ready answers are compared with this list. */
export function ClaimRules({ rows }: { rows: ClaimRow[] }) {
  const [edit, setEdit] = useState<ClaimRow | 'new' | null>(null);
  return (
    <Card aria-label="Taqiqlangan va’dalar">
      <CardTitle
        action={
          <Button size="sm" variant="outline" onClick={() => setEdit('new')}>
            So‘z qo‘shish
          </Button>
        }
      >
        Taqiqlangan va’dalar
      </CardTitle>
      {rows.length === 0 && <p className="px-5 text-sm text-subtle">Ro‘yxat bo‘sh: hech narsa tekshirilmaydi.</p>}
      <ul className="crm-pane-scroll flex max-h-96 flex-col overflow-y-auto px-3">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 hover:bg-muted">
            <span className="min-w-0">
              <span className="block text-sm font-semibold break-words">{r.phrase}</span>
              <span className="block text-xs break-words text-subtle">{r.hint ?? 'Maslahat yozilmagan'}</span>
            </span>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`${r.phrase}: tahrirlash`}
              className="shrink-0"
              onClick={() => setEdit(r)}
            >
              Tahrirlash
            </Button>
          </li>
        ))}
      </ul>
      <p className="px-5 pt-2 pb-5 text-xs text-subtle">
        Izohda yoki e’tiroz javobida shu so‘z yozilsa, ogohlantirish chiqadi. Saqlash to‘xtatilmaydi.
      </p>
      {edit && <ClaimDialog rule={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Card>
  );
}

function ClaimDialog({ rule, onClose }: { rule: ClaimRow | null; onClose: () => void }) {
  const { pending, error, save } = useSave();
  return (
    <Overlay title={rule ? 'Taqiqlangan so‘z' : 'Yangi taqiqlangan so‘z'} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          save(
            () =>
              saveClaimRule({
                id: rule?.id,
                phrase: v.phrase ?? '',
                hint: v.hint ?? '',
                exceptions: v.exceptions ?? '',
              }),
            onClose,
          );
        }}
      >
        <Field label="So‘z yoki ibora" htmlFor="cr-phrase">
          <Input id="cr-phrase" name="phrase" maxLength={60} defaultValue={rule?.phrase ?? ''} required />
        </Field>
        <p className="text-xs text-subtle">
          So‘zning boshini yozing: “davola” deb yozilsa, “davolaydi” va “davolash” ham topiladi.
        </p>
        <Field label="Operatorga maslahat (ixtiyoriy)" htmlFor="cr-hint">
          <Textarea id="cr-hint" name="hint" rows={2} maxLength={200} defaultValue={rule?.hint ?? ''} />
        </Field>
        <Field label="Ruxsat berilgan iboralar, vergul bilan (ixtiyoriy)" htmlFor="cr-exceptions">
          <Textarea
            id="cr-exceptions"
            name="exceptions"
            rows={2}
            maxLength={300}
            defaultValue={rule?.exceptions ?? ''}
            placeholder="Masalan: dori emas, dorixona"
          />
        </Field>
        <Err error={error} />
        <div className="flex justify-end gap-2">
          {rule && <ConfirmDelete pending={pending} onDelete={() => save(() => deleteClaimRule(rule.id), onClose)} />}
          <Button variant="outline" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" disabled={pending}>
            Saqlash
          </Button>
        </div>
      </form>
    </Overlay>
  );
}
