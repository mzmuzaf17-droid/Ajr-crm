'use client';
import { useState } from 'react';
import { Overlay } from '@/components/overlay';
import { Button, Card, CardTitle, Field, Input, Select, Textarea } from '@/components/ui';
import { deleteObjection, saveObjection } from '@/features/admin/actions';
import { ClaimWarning } from '@/features/claims/claim-warning';
import type { Objection } from '@/features/objections/objections';
import { ConfirmDelete } from './confirm-delete';
import { Err, useSave } from './use-save';

export type ObjectionRow = Objection & { sort: number };
type Product = { id: string; name: string };

/** B3.3: what clients say and what to answer, per product. The lead card shows it to the operator. */
export function ObjectionLibrary({ rows, products }: { rows: ObjectionRow[]; products: Product[] }) {
  const [edit, setEdit] = useState<ObjectionRow | 'new' | null>(null);
  const groups = [{ id: null, name: 'Hamma mahsulotlar' }, ...products]
    .map((p) => ({ ...p, rows: rows.filter((r) => r.product_id === p.id) }))
    .filter((g) => g.rows.length);
  return (
    <Card aria-label="E’tirozlar va javoblar">
      <CardTitle
        action={
          <Button size="sm" variant="outline" onClick={() => setEdit('new')}>
            E’tiroz qo‘shish
          </Button>
        }
      >
        E’tirozlar va javoblar
      </CardTitle>
      {groups.length === 0 && <p className="px-5 text-sm text-subtle">Hali e’tiroz yozilmagan.</p>}
      <div className="crm-pane-scroll flex max-h-96 flex-col gap-2 overflow-y-auto px-3">
        {groups.map((g) => (
          <section key={g.id ?? 'all'} aria-label={g.name}>
            <h3 className="px-2 text-xs font-semibold text-subtle">{g.name}</h3>
            <ul>
              {g.rows.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 hover:bg-muted"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold break-words">{r.question}</span>
                    <span className="block truncate text-xs text-subtle">{r.answer}</span>
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`${r.question}: tahrirlash`}
                    className="shrink-0"
                    onClick={() => setEdit(r)}
                  >
                    Tahrirlash
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="px-5 pt-2 pb-5 text-xs text-subtle">
        Operator mijoz kartasida “Kasallik skriptlari” → “Qo‘ng‘iroqda” ichida lid mahsuloti va hamma mahsulotlar uchun
        yozilganini ko‘radi.
      </p>
      {edit && <ObjectionDialog row={edit === 'new' ? null : edit} products={products} onClose={() => setEdit(null)} />}
    </Card>
  );
}

function ObjectionDialog({
  row,
  products,
  onClose,
}: {
  row: ObjectionRow | null;
  products: Product[];
  onClose: () => void;
}) {
  const { pending, error, save } = useSave();
  const [answer, setAnswer] = useState(row?.answer ?? '');
  return (
    <Overlay title={row ? 'E’tiroz' : 'Yangi e’tiroz'} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          save(
            () =>
              saveObjection({
                id: row?.id,
                product_id: v.product_id ?? '',
                question: v.question ?? '',
                answer,
                sort: v.sort ?? '',
              }),
            onClose,
          );
        }}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
          <Field label="Mahsulot" htmlFor="ob-product">
            <Select id="ob-product" name="product_id" defaultValue={row?.product_id ?? ''}>
              <option value="">Hamma mahsulotlar</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tartib" htmlFor="ob-sort">
            <Input id="ob-sort" name="sort" inputMode="numeric" maxLength={4} defaultValue={row?.sort ?? 0} />
          </Field>
        </div>
        <Field label="Mijoz nima deydi" htmlFor="ob-question">
          <Input
            id="ob-question"
            name="question"
            maxLength={200}
            defaultValue={row?.question ?? ''}
            placeholder="Masalan: Qimmat ekan"
            required
          />
        </Field>
        <Field label="Operator nima deb javob beradi" htmlFor="ob-answer">
          <Textarea
            id="ob-answer"
            rows={5}
            maxLength={1000}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            required
          />
        </Field>
        <ClaimWarning text={answer} />
        <Err error={error} />
        <div className="flex justify-end gap-2">
          {row && <ConfirmDelete pending={pending} onDelete={() => save(() => deleteObjection(row.id), onClose)} />}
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
