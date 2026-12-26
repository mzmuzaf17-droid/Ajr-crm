'use client';
import { Copy } from 'lucide-react';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Overlay } from '@/components/overlay';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, Select, Textarea } from '@/components/ui';
import { ClaimWarning } from '@/features/claims/claim-warning';
import {
  createSource,
  deleteScript,
  saveCourier,
  saveProduct,
  saveProductCaution,
  saveRoom,
  saveScript,
  saveSettingsBatch,
  saveTelephony,
  saveUser,
  setExtension,
  setSourceRoom,
  updateSource,
} from '@/features/admin/actions';
import { PRICE_FORMATS, PRICE_LABEL, PRICE_QTY, type PriceFormat, type PriceTable } from '@/features/leads/prices';
import type { SalesScript } from '@/features/leads/queries';
import type { DialSettings } from '@/features/telephony/parse';
import { groupDigits, money } from '@/lib/format';
import { ROLE_LABEL, SOURCE_LABEL, type Role, type SourceKind } from '@/lib/labels';
import { ClaimRules, type ClaimRow } from './claim-rules';
import { ObjectionLibrary, type ObjectionRow } from './objection-library';
import { Err, useSave } from './use-save';

export interface SettingsData {
  meId: string;
  baseUrl: string;
  users: {
    id: string;
    login: string;
    full_name: string;
    role: Role;
    is_active: boolean;
    room_id: string | null;
    room_name: string | null;
    sip_ext: string | null;
  }[];
  /** is_first: gets the leads of a source without a room */
  rooms: { id: string; name: string; is_active: boolean; is_first: boolean | null }[];
  products: { id: string; name: string; price: number; is_active: boolean; sort: number; course_days: number }[];
  cautions: {
    product_id: string;
    pregnancy: string | null;
    chronic: string | null;
    allergy: string | null;
    min_age: number | null;
    max_age: number | null;
    age_note: string | null;
  }[];
  claims: ClaimRow[];
  objections: ObjectionRow[];
  couriers: { id: string; full_name: string; phone: string; is_active: boolean }[];
  sources: {
    id: string;
    name: string;
    kind: SourceKind;
    public_key: string;
    is_active: boolean;
    room_id: string | null;
  }[];
  scripts: SalesScript[];
  prices: PriceTable;
  settings: Record<string, number>;
  telephony: { dial: DialSettings; has_token: boolean; last_call_at: string | null; calls_today: number };
}

const PAY_KEYS = ['pay_percent', 'bonus_step', 'bonus_amount', 'max_attempts'] as const;
type PayKey = (typeof PAY_KEYS)[number];
const MONEY_KEYS: PayKey[] = ['bonus_step', 'bonus_amount'];

/** Edits of existing rows, saved together by one "Saqlash" (strings as typed; digits are grouped). */
interface Draft {
  rooms: Record<string, { name: string; is_active: boolean }>;
  products: Record<string, { name: string; price: string; course_days: string; is_active: boolean }>;
  pay: Record<PayKey, string>;
  /** the sums of 2 … 6 pieces, then one piece from the 7th on */
  prices: Record<PriceFormat, string[]>;
  dial: DialSettings;
}

function initialDraft(d: SettingsData): Draft {
  return {
    rooms: Object.fromEntries(d.rooms.map((r) => [r.id, { name: r.name, is_active: r.is_active }])),
    products: Object.fromEntries(
      d.products.map((p) => [
        p.id,
        {
          name: p.name,
          price: groupDigits(String(p.price)),
          course_days: String(p.course_days),
          is_active: p.is_active,
        },
      ]),
    ),
    pay: Object.fromEntries(
      PAY_KEYS.map((k) => [
        k,
        MONEY_KEYS.includes(k) ? groupDigits(String(d.settings[k] ?? '')) : String(d.settings[k] ?? ''),
      ]),
    ) as Record<PayKey, string>,
    prices: Object.fromEntries(
      PRICE_FORMATS.map((f) => [f, [...d.prices[f].totals, d.prices[f].above].map((v) => groupDigits(String(v)))]),
    ) as Draft['prices'],
    dial: d.telephony.dial,
  };
}

const num = (v: string) => Number(v.replace(/\s/g, '').replace(',', '.'));

const DraftCtx = createContext<{ draft: Draft; set: (fn: (d: Draft) => Draft) => void } | null>(null);
function useDraft() {
  return useContext(DraftCtx)!;
}

export function SettingsClient({ data }: { data: SettingsData }) {
  // Fresh server data (after a save) starts a fresh draft.
  const base = useMemo(() => initialDraft(data), [data]);
  return <Editor key={JSON.stringify(base)} data={data} base={base} />;
}

function Editor({ data, base }: { data: SettingsData; base: Draft }) {
  const [draft, setDraft] = useState(base);
  const { pending, error, save, clear } = useSave();
  const changes = useMemo(() => {
    const rooms = data.rooms
      .filter((r) => JSON.stringify(draft.rooms[r.id]) !== JSON.stringify(base.rooms[r.id]))
      .map((r) => ({ id: r.id, ...draft.rooms[r.id]! }));
    const products = data.products
      .filter((p) => JSON.stringify(draft.products[p.id]) !== JSON.stringify(base.products[p.id]))
      .map((p) => ({
        id: p.id,
        sort: p.sort,
        ...draft.products[p.id]!,
        price: num(draft.products[p.id]!.price),
        course_days: num(draft.products[p.id]!.course_days),
      }));
    const settings = Object.fromEntries(
      PAY_KEYS.filter((k) => draft.pay[k] !== base.pay[k]).map((k) => [k, num(draft.pay[k])]),
    );
    const dial = JSON.stringify(draft.dial) !== JSON.stringify(base.dial) ? draft.dial : undefined;
    const prices =
      JSON.stringify(draft.prices) !== JSON.stringify(base.prices)
        ? (Object.fromEntries(
            PRICE_FORMATS.map((f) => {
              const v = draft.prices[f].map(num);
              return [f, { totals: v.slice(0, -1), above: v.at(-1)! }];
            }),
          ) as PriceTable)
        : undefined;
    const count = rooms.length + products.length + Object.keys(settings).length + (dial ? 1 : 0) + (prices ? 1 : 0);
    return { rooms, products, settings, telephony: dial, prices, count };
  }, [draft, base, data]);

  useEffect(() => {
    if (!changes.count) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changes.count]);

  return (
    <DraftCtx.Provider value={{ draft, set: setDraft }}>
      <div className="grid gap-4 pb-24 xl:grid-cols-2 [&>*]:min-w-0">
        <Rooms data={data} />
        <Users data={data} />
        <Products data={data} />
        <Prices />
        <ProductCautions data={data} />
        <ObjectionLibrary rows={data.objections} products={data.products} />
        <ClaimRules rows={data.claims} />
        <Couriers data={data} />
        <Scripts data={data} />
        <Sources data={data} />
        <Telephony data={data} />
        <Pay data={data} />
      </div>
      {(changes.count > 0 || error) && (
        <div
          role="region"
          aria-label="Saqlanmagan o‘zgarishlar"
          className="fixed inset-x-4 bottom-[calc(var(--page-end,0px)+1rem)] z-30 mx-auto flex max-w-2xl flex-wrap items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 shadow-xl"
        >
          <span className="min-w-0 flex-1 text-sm">
            {error ? (
              <span role="alert" className="font-semibold text-danger">
                {error}
              </span>
            ) : (
              <>
                <b>{changes.count} ta</b> o‘zgarish saqlanmagan
              </>
            )}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => {
              clear();
              setDraft(base);
            }}
          >
            Bekor qilish
          </Button>
          <Button
            size="sm"
            disabled={pending || !changes.count}
            onClick={() => {
              const { rooms, products, settings, telephony, prices } = changes;
              save(() => saveSettingsBatch({ rooms, products, settings, telephony, prices }));
            }}
          >
            {pending ? 'Saqlanmoqda…' : 'Saqlash'}
          </Button>
        </div>
      )}
    </DraftCtx.Provider>
  );
}

function Users({ data }: { data: SettingsData }) {
  const [edit, setEdit] = useState<SettingsData['users'][number] | 'new' | null>(null);
  return (
    <Card>
      <CardTitle
        action={
          <Button size="sm" variant="outline" onClick={() => setEdit('new')}>
            Foydalanuvchi qo‘shish
          </Button>
        }
      >
        Foydalanuvchilar
      </CardTitle>
      <ul className="flex flex-col px-3 pb-3">
        {data.users.map((u) => (
          <li
            key={u.id}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl px-2 py-2 hover:bg-muted"
          >
            <span className="min-w-0">
              <span className="font-semibold">{u.full_name}</span>{' '}
              <span className="font-mono text-xs text-subtle">{u.login}</span>
            </span>
            <span className="flex flex-wrap items-center gap-2">
              {u.sip_ext && <span className="text-xs text-subtle">ichki raqam {u.sip_ext}</span>}
              {u.room_name && <span className="text-xs text-subtle">{u.room_name}</span>}
              <span className="text-xs text-subtle">{ROLE_LABEL[u.role]}</span>
              {!u.is_active && <Badge className="bg-danger-soft text-danger-strong">O‘chirilgan</Badge>}
              <Button size="sm" variant="ghost" onClick={() => setEdit(u)}>
                Tahrirlash
              </Button>
            </span>
          </li>
        ))}
      </ul>
      {edit && (
        <UserDialog
          rooms={data.rooms}
          user={edit === 'new' ? null : edit}
          self={edit !== 'new' && edit.id === data.meId}
          onClose={() => setEdit(null)}
        />
      )}
    </Card>
  );
}

function UserDialog({
  user,
  self,
  rooms,
  onClose,
}: {
  user: SettingsData['users'][number] | null;
  self: boolean;
  rooms: SettingsData['rooms'];
  onClose: () => void;
}) {
  const { pending, error, save } = useSave();
  return (
    <Overlay title={user ? 'Foydalanuvchini tahrirlash' : 'Yangi foydalanuvchi'} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        action={(f) => {
          const v = Object.fromEntries(f) as Record<string, string>;
          save(async () => {
            const r = await saveUser({
              id: user?.id,
              login: v.login ?? '',
              full_name: v.full_name ?? '',
              role: (v.role as Role) ?? 'operator',
              room_id: v.room_id ?? '',
              is_active: self ? true : v.is_active === 'on',
              password: v.password || undefined,
            });
            if (!r.ok || !user || (v.sip_ext ?? '') === (user.sip_ext ?? '')) return r;
            return setExtension(user.id, v.sip_ext ?? '');
          }, onClose);
        }}
      >
        <Field label="Ism familiya" htmlFor="u-name">
          <Input id="u-name" name="full_name" defaultValue={user?.full_name} required />
        </Field>
        <Field label="Login" htmlFor="u-login" hint="Lotin harflar, raqam, . _ -">
          <Input id="u-login" name="login" defaultValue={user?.login} autoCapitalize="none" required />
        </Field>
        <Field label="Rol" htmlFor="u-role">
          <Select id="u-role" name="role" defaultValue={user?.role ?? 'operator'} disabled={self}>
            <option value="operator">Operator</option>
            <option value="rop">ROP (xona boshlig‘i)</option>
            <option value="logistics">Logistika (hamma xona zakazlari)</option>
            <option value="admin">Admin</option>
          </Select>
        </Field>
        <Field label="Xona" htmlFor="u-room" hint="Operator va ROP uchun majburiy">
          <Select id="u-room" name="room_id" defaultValue={user?.room_id ?? rooms[0]?.id ?? ''}>
            <option value="">— (admin, logistika)</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        {self && <input type="hidden" name="role" value="admin" />}
        {user ? (
          <Field
            label="Ichki raqam (MicroSIP)"
            htmlFor="u-ext"
            hint="SIP serverdagi raqami, masalan 101. Qo‘ng‘iroq natijasi shu bo‘yicha operatorga bog‘lanadi."
          >
            <Input id="u-ext" name="sip_ext" defaultValue={user.sip_ext ?? ''} inputMode="numeric" maxLength={8} />
          </Field>
        ) : (
          <p className="text-xs text-subtle">Ichki raqamni (MicroSIP) saqlagandan keyin “Tahrirlash”da qo‘shasiz.</p>
        )}
        <Field
          label={user ? 'Yangi vaqtinchalik parol (ixtiyoriy)' : 'Vaqtinchalik parol'}
          htmlFor="u-pass"
          hint="Kamida 8 belgi. Birinchi kirishda o‘zgartiriladi."
        >
          <Input id="u-pass" name="password" type="text" autoComplete="off" />
        </Field>
        {!self && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_active" defaultChecked={user?.is_active ?? true} className="size-4" /> Faol
            (tizimga kira oladi)
          </label>
        )}
        <Err error={error} />
        <div className="flex justify-end gap-2">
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

function Products({ data }: { data: SettingsData }) {
  const { draft, set } = useDraft();
  const { pending, error, save } = useSave();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [days, setDays] = useState('30');
  const edit = (id: string, patch: Partial<Draft['products'][string]>) =>
    set((d) => ({ ...d, products: { ...d.products, [id]: { ...d.products[id]!, ...patch } } }));
  return (
    <Card>
      <CardTitle>Mahsulotlar</CardTitle>
      <div className="flex flex-col gap-2 px-5 pb-5">
        <div className="grid grid-cols-[minmax(0,1fr)_7.5rem_4.5rem_auto] gap-2 text-xs text-subtle" aria-hidden="true">
          <span>Nomi</span>
          <span className="text-right">1 dona narxi</span>
          <span className="text-right">1 dona, kun</span>
          <span className="invisible">faol</span>
        </div>
        {data.products.map((p) => {
          const v = draft.products[p.id]!;
          return (
            <div key={p.id} className="grid grid-cols-[minmax(0,1fr)_7.5rem_4.5rem_auto] items-center gap-2">
              <Input value={v.name} onChange={(e) => edit(p.id, { name: e.target.value })} aria-label="Mahsulot nomi" />
              <Input
                value={v.price}
                onChange={(e) => edit(p.id, { price: groupDigits(e.target.value) })}
                aria-label={`${p.name}: bir dona narxi (so‘m)`}
                inputMode="numeric"
                className="text-right"
              />
              <Input
                value={v.course_days}
                onChange={(e) => edit(p.id, { course_days: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                aria-label={`${p.name}: 1 dona necha kun`}
                title="1 dona necha kunga yetadi"
                inputMode="numeric"
                className="text-right"
              />
              <label className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={v.is_active}
                  onChange={(e) => edit(p.id, { is_active: e.target.checked })}
                  className="size-4"
                />{' '}
                faol
              </label>
            </div>
          );
        })}
        <form
          className="mt-1 grid grid-cols-[minmax(0,1fr)_7.5rem_4.5rem_auto] items-center gap-2 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            save(
              () =>
                saveProduct({
                  name,
                  price: num(price) || 0,
                  course_days: num(days) || 30,
                  is_active: true,
                  sort: data.products.length + 1,
                }),
              () => {
                setName('');
                setPrice('');
                setDays('30');
              },
            );
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Yangi mahsulot nomi"
            aria-label="Yangi mahsulot nomi"
            required
          />
          <Input
            value={price}
            onChange={(e) => setPrice(groupDigits(e.target.value))}
            placeholder="Narxi"
            aria-label="Yangi mahsulot narxi (so‘m)"
            inputMode="numeric"
            className="text-right"
          />
          <Input
            value={days}
            onChange={(e) => setDays(e.target.value.replace(/\D/g, '').slice(0, 3))}
            aria-label="Yangi mahsulot: 1 dona necha kun"
            title="1 dona necha kunga yetadi"
            inputMode="numeric"
            className="text-right"
          />
          <Button size="sm" type="submit" disabled={pending}>
            Qo‘shish
          </Button>
        </form>
        <Err error={error} />
        <p className="text-xs text-subtle">
          Narx — bitta dona uchun, 2 donadan boshlab «Narxlar» jadvali ishlaydi. «1 dona, kun» — bir dona necha kunga
          yetadi: yetkazilgach kurs tugash sanasi va «Qayta sotuv» vazifasi shundan hisoblanadi.
        </p>
      </div>
    </Card>
  );
}

type CautionRow = SettingsData['cautions'][number];

/** B2.3: what 2, 3, 4 … pieces cost, in three tables; the order window fills the sum in from here. */
function Prices() {
  const { draft, set } = useDraft();
  const rows = [...PRICE_QTY.map((n) => `${n} dona`), `${PRICE_QTY.at(-1)! + 1}+ dona, har biri`];
  return (
    <Card>
      <CardTitle>Narxlar</CardTitle>
      <div className="flex flex-col gap-2 px-5 pb-5">
        <table className="-mx-2 w-[calc(100%+1rem)] border-separate border-spacing-x-2 border-spacing-y-1 text-sm [&_th]:font-normal">
          <thead className="text-xs text-subtle">
            <tr>
              <th scope="col" className="text-left">
                Jami narx, so‘m
              </th>
              {PRICE_FORMATS.map((f) => (
                <th key={f} scope="col" className="text-right">
                  {PRICE_LABEL[f]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row}>
                <th scope="row" className="text-left whitespace-nowrap">
                  {row}
                </th>
                {PRICE_FORMATS.map((f) => (
                  <td key={f}>
                    <Input
                      value={draft.prices[f][i]}
                      onChange={(e) => {
                        const v = groupDigits(e.target.value);
                        set((d) => ({
                          ...d,
                          prices: { ...d.prices, [f]: d.prices[f].map((x, n) => (n === i ? v : x)) },
                        }));
                      }}
                      aria-label={`${PRICE_LABEL[f]}: ${row} (so‘m)`}
                      inputMode="numeric"
                      className="text-right"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-subtle">
          Har xil mahsulotlar donasi birga sanaladi. Lidlarda Lead, Bazada Baza narxi o‘zi tanlanadi. Operator narx
          turini almashtira oladi va summani qo‘lda ham yoza oladi: farqini ROP «Tasdiqlash»da ko‘radi.
        </p>
      </div>
    </Card>
  );
}

/** Which questions a product has a rule for: "homiladorlik, 18–60 yosh". */
function cautionSummary(c: CautionRow | undefined): string {
  if (!c) return 'Qoida yozilmagan';
  const age =
    c.min_age !== null && c.max_age !== null
      ? `${c.min_age}–${c.max_age} yosh`
      : c.min_age !== null
        ? `${c.min_age} yoshdan`
        : c.max_age !== null
          ? `${c.max_age} yoshgacha`
          : null;
  return [c.pregnancy && 'homiladorlik', c.chronic && 'surunkali kasallik', c.allergy && 'allergiya', age]
    .filter(Boolean)
    .join(', ');
}

/** B3.1: caution rules per product; the lead card compares them with the client's questionnaire. */
function ProductCautions({ data }: { data: SettingsData }) {
  const [edit, setEdit] = useState<SettingsData['products'][number] | null>(null);
  const rule = (id: string) => data.cautions.find((c) => c.product_id === id);
  return (
    <Card aria-label="Ehtiyot qoidalari">
      <CardTitle>Ehtiyot qoidalari</CardTitle>
      <ul className="flex flex-col px-3">
        {data.products.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 hover:bg-muted">
            <span className="min-w-0">
              <span className="block text-sm font-semibold break-words">{p.name}</span>
              <span className="block text-xs text-subtle">{cautionSummary(rule(p.id))}</span>
            </span>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`${p.name}: ehtiyot qoidalari`}
              className="shrink-0"
              onClick={() => setEdit(p)}
            >
              Tahrirlash
            </Button>
          </li>
        ))}
      </ul>
      <p className="px-5 pt-2 pb-5 text-xs text-subtle">
        Mijoz anketasidagi javob qoidaga to‘g‘ri kelsa, kartada va zakaz oynasida ogohlantirish chiqadi. Sotuv
        to‘xtatilmaydi.
      </p>
      {edit && <CautionDialog product={edit} rule={rule(edit.id)} onClose={() => setEdit(null)} />}
    </Card>
  );
}

function CautionDialog({
  product,
  rule,
  onClose,
}: {
  product: SettingsData['products'][number];
  rule: CautionRow | undefined;
  onClose: () => void;
}) {
  const { pending, error, save } = useSave();
  return (
    <Overlay title={`Ehtiyot qoidalari: ${product.name}`} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          save(
            () =>
              saveProductCaution({
                product_id: product.id,
                pregnancy: v.pregnancy ?? '',
                chronic: v.chronic ?? '',
                allergy: v.allergy ?? '',
                min_age: v.min_age ?? '',
                max_age: v.max_age ?? '',
                age_note: v.age_note ?? '',
              }),
            onClose,
          );
        }}
      >
        {(
          [
            ['pregnancy', 'Homilador yoki emizikli bo‘lsa', 'Masalan: sotilmaydi'],
            ['chronic', 'Surunkali kasalligi bo‘lsa', 'Masalan: avval shifokoridan so‘rasin'],
            ['allergy', 'Allergiyasi bo‘lsa', 'Masalan: tarkibida nima borligini ayting'],
          ] as const
        ).map(([k, label, ph]) => (
          <Field key={k} label={label} htmlFor={`pc-${k}`}>
            <Textarea
              id={`pc-${k}`}
              name={k}
              rows={2}
              maxLength={300}
              defaultValue={rule?.[k] ?? ''}
              placeholder={ph}
              className="min-h-14"
            />
          </Field>
        ))}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Yosh: dan" htmlFor="pc-min">
            <Input id="pc-min" name="min_age" inputMode="numeric" maxLength={3} defaultValue={rule?.min_age ?? ''} />
          </Field>
          <Field label="Yosh: gacha" htmlFor="pc-max">
            <Input id="pc-max" name="max_age" inputMode="numeric" maxLength={3} defaultValue={rule?.max_age ?? ''} />
          </Field>
        </div>
        <Field label="Yosh to‘g‘ri kelmasa nima deyiladi (ixtiyoriy)" htmlFor="pc-age-note">
          <Input id="pc-age-note" name="age_note" maxLength={300} defaultValue={rule?.age_note ?? ''} />
        </Field>
        <p className="text-xs text-subtle">Bo‘sh qoldirilgan savol bo‘yicha qoida bo‘lmaydi.</p>
        <Err error={error} />
        <div className="flex justify-end gap-2">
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

/** B1: the company's own couriers. Each row saves by itself (not part of the bottom "Saqlash"). */
function Couriers({ data }: { data: SettingsData }) {
  const { pending, error, save } = useSave();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  return (
    <Card aria-label="Kuryerlar">
      <CardTitle>Kuryerlar</CardTitle>
      <div className="flex flex-col gap-2 px-5 pb-5">
        {data.couriers.length === 0 && <p className="text-sm text-subtle">Hali kuryer yo‘q.</p>}
        {data.couriers.map((c) => (
          <CourierRow key={`${c.id}-${c.full_name}-${c.phone}-${c.is_active}`} courier={c} />
        ))}
        <form
          className="mt-1 grid grid-cols-[minmax(0,1fr)_9rem_4.75rem] items-center gap-2 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            save(
              () => saveCourier({ full_name: name, phone, is_active: true }),
              () => {
                setName('');
                setPhone('');
              },
            );
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Kuryer ismi"
            aria-label="Yangi kuryer ismi"
            required
          />
          <Input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="90 123 45 67"
            aria-label="Yangi kuryer telefoni"
            inputMode="tel"
            required
          />
          <Button size="sm" type="submit" disabled={pending}>
            Qo‘shish
          </Button>
        </form>
        <Err error={error} />
        <p className="text-xs text-subtle">
          Faol kuryerlar buyurtmada “Kuryerga berish”da chiqadi. O‘chirilgan kuryerning eski buyurtmalari saqlanadi.
        </p>
      </div>
    </Card>
  );
}

function CourierRow({ courier }: { courier: SettingsData['couriers'][number] }) {
  const { pending, error, save } = useSave();
  const [name, setName] = useState(courier.full_name);
  const [phone, setPhone] = useState(courier.phone);
  const changed = name !== courier.full_name || phone !== courier.phone;
  const send = (is_active: boolean) => save(() => saveCourier({ id: courier.id, full_name: name, phone, is_active }));
  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-[minmax(0,1fr)_9rem_4.75rem] items-center gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Kuryer ismi" />
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} aria-label={`${courier.full_name}: telefon`} />
        {changed ? (
          <Button size="sm" disabled={pending} onClick={() => send(courier.is_active)}>
            Saqlash
          </Button>
        ) : (
          <label className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={courier.is_active}
              disabled={pending}
              onChange={(e) => send(e.target.checked)}
              className="size-4"
            />{' '}
            faol
          </label>
        )}
      </div>
      <Err error={error} />
    </div>
  );
}

/** U31: "Kasallik skriptlari" of the client card. Each one is opened, changed and saved by itself. */
function Scripts({ data }: { data: SettingsData }) {
  const [open, setOpen] = useState<SalesScript | 'new' | null>(null);
  return (
    <Card aria-label="Kasallik skriptlari">
      <CardTitle>Kasallik skriptlari</CardTitle>
      <div className="flex flex-col gap-2 px-5 pb-5">
        {data.scripts.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setOpen(s)}
            className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-line px-3.5 text-left text-sm font-semibold hover:bg-muted"
          >
            {s.title}
            <span className="text-xs font-medium text-subtle">
              {s.is_sample ? 'Namuna matn' : `${s.questions.length} ta savol`}
            </span>
          </button>
        ))}
        {data.scripts.length === 0 && <p className="text-sm text-subtle">Hali skript yo‘q.</p>}
        <Button size="sm" variant="outline" className="self-start" onClick={() => setOpen('new')}>
          Skript qo‘shish
        </Button>
        <p className="text-xs text-subtle">
          Operator buni mijoz kartasidagi “Kasallik skriptlari”da ko‘radi. Hozirgi matnlar namuna: o‘zingiznikini
          yozing.
        </p>
      </div>
      {open && <ScriptForm script={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
    </Card>
  );
}

function ScriptForm({ script, onClose }: { script: SalesScript | null; onClose: () => void }) {
  const { pending, error, save } = useSave();
  const [v, setV] = useState({
    title: script?.title ?? '',
    greeting: script?.greeting ?? '',
    questions: (script?.questions ?? []).join('\n'),
    explain: script?.explain ?? '',
    objection: script?.objection ?? '',
  });
  const [sure, setSure] = useState(false);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  return (
    <Overlay title={script ? `Skript: ${script.title}` : 'Yangi skript'} onClose={() => !pending && onClose()}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save(
            () =>
              saveScript({
                ...(script ? { id: script.id } : {}),
                ...v,
                questions: v.questions.split('\n').filter((q) => q.trim()),
              }),
            onClose,
          );
        }}
      >
        <Field label="Kasallik" htmlFor="script-title">
          <Input id="script-title" value={v.title} maxLength={60} onChange={set('title')} required />
        </Field>
        <Field label="Salomlashish" htmlFor="script-greeting" hint="{ism} o‘rniga mijoz ismi chiqadi">
          <Textarea id="script-greeting" rows={2} maxLength={1000} value={v.greeting} onChange={set('greeting')} />
        </Field>
        <Field label="So‘rang" htmlFor="script-questions" hint="Har savol yangi qatordan">
          <Textarea id="script-questions" rows={4} value={v.questions} onChange={set('questions')} />
        </Field>
        <Field label="Tushuntiring" htmlFor="script-explain">
          <Textarea id="script-explain" rows={3} maxLength={1000} value={v.explain} onChange={set('explain')} />
        </Field>
        <Field label="«Qimmat» desa" htmlFor="script-objection">
          <Textarea id="script-objection" rows={3} maxLength={1000} value={v.objection} onChange={set('objection')} />
        </Field>
        <ClaimWarning text={[v.greeting, v.questions, v.explain, v.objection].join('\n')} />
        <p className="rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning-strong">
          Yozmang: «davolaydi», «100% kafolat», «boshqasini ichmang». BAD dori emas.
        </p>
        <Err error={error} />
        <div className="flex items-center justify-between gap-2">
          <Button type="submit" disabled={pending}>
            Saqlash
          </Button>
          {script &&
            (sure ? (
              <Button variant="danger" disabled={pending} onClick={() => save(() => deleteScript(script.id), onClose)}>
                Ha, o‘chirilsin
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => setSure(true)}>
                O‘chirish
              </Button>
            ))}
        </div>
      </form>
    </Overlay>
  );
}

function Sources({ data }: { data: SettingsData }) {
  const { pending, error, save } = useSave();
  const [shown, setShown] = useState<{ key: string; token: string } | null>(null);
  const url = (key: string) => `${data.baseUrl}/api/inbound/${key}`;
  const rooms = data.rooms.filter((r) => r.is_active);
  const first = rooms.find((r) => r.is_first)?.name;
  const roomOptions = (
    <>
      <option value="">Belgilanmagan{first ? ` (${first})` : ''}</option>
      {rooms.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </>
  );
  return (
    <Card>
      <CardTitle>Lid manbalari (webhook)</CardTitle>
      <div className="flex flex-col gap-3 px-5 pb-5 text-sm">
        {shown && (
          <Notice tone="success">
            <p className="mb-1 font-semibold">Manba tayyor. Tokenni hozir nusxalab oling — u qayta ko‘rsatilmaydi.</p>
            <Copyable label="URL" value={url(shown.key)} />
            <Copyable label="Token (X-Ajr-Token sarlavhasi yoki ?token=)" value={shown.token} />
          </Notice>
        )}
        <ul className="flex flex-col gap-2">
          {data.sources.map((s) => (
            <li key={s.id} className="flex flex-col gap-1 rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  {s.name} <span className="text-xs font-normal text-subtle">· {SOURCE_LABEL[s.kind]}</span>
                </span>
                <span className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => save(() => updateSource(s.id, s.name, !s.is_active, false))}
                  >
                    {s.is_active ? 'O‘chirish' : 'Yoqish'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() =>
                      save(
                        () => updateSource(s.id, s.name, s.is_active, true),
                        (r) => setShown({ key: s.public_key, token: (r.data as { token: string }).token }),
                      )
                    }
                  >
                    Yangi token
                  </Button>
                </span>
              </div>
              <Copyable label="URL" value={url(s.public_key)} />
              <label className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-subtle">Lidlar qaysi xonaga tushadi:</span>
                <Select
                  aria-label={`${s.name}: lidlar qaysi xonaga tushadi`}
                  className="w-auto min-w-44"
                  disabled={pending}
                  value={rooms.some((r) => r.id === s.room_id) ? s.room_id! : ''}
                  onChange={(e) => {
                    const room = e.target.value;
                    save(() => setSourceRoom(s.id, s.name, room));
                  }}
                >
                  {roomOptions}
                </Select>
              </label>
              {!s.is_active && (
                <span className="text-xs font-semibold text-danger">O‘chirilgan: lid qabul qilmaydi</span>
              )}
            </li>
          ))}
        </ul>
        <form
          className="flex flex-wrap items-end gap-2 border-t border-line pt-3"
          action={(f) => {
            const v = Object.fromEntries(f) as Record<string, string>;
            save(
              () =>
                createSource({
                  name: v.name ?? '',
                  kind: (v.kind as 'website') ?? 'website',
                  room_id: v.room_id ?? '',
                }),
              (r) => setShown(r.data as { key: string; token: string }),
            );
          }}
        >
          <Field label="Yangi manba nomi" htmlFor="src-name">
            <Input id="src-name" name="name" placeholder="Masalan: Instagram reklama" required />
          </Field>
          <Field label="Turi" htmlFor="src-kind">
            <Select id="src-kind" name="kind" defaultValue="website">
              {(['website', 'facebook', 'instagram', 'telegram', 'other'] as const).map((k) => (
                <option key={k} value={k}>
                  {SOURCE_LABEL[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Xona" htmlFor="src-room">
            <Select id="src-room" name="room_id" defaultValue="">
              {roomOptions}
            </Select>
          </Field>
          <Button type="submit" disabled={pending}>
            Qo‘shish
          </Button>
        </form>
        <Err error={error} />
        <p className="text-xs text-subtle">
          JSON yoki forma yuboring: <code>name</code>, <code>phone</code>, ixtiyoriy <code>product</code>,{' '}
          <code>region</code>, <code>address</code>, <code>note</code>.
        </p>
        <p className="text-xs text-subtle">
          Zapier yoki Make’da <code>lead_id</code> ham qo‘shing (Facebook’dagi Lead ID, Form ID yoki Ad ID emas): bitta
          ariza ikki marta yuborilsa, CRM ikkinchisini hisobga olmaydi.
        </p>
      </div>
    </Card>
  );
}

function Copyable({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="shrink-0 text-subtle">{label}:</span>
      <code className="min-w-0 flex-1 truncate rounded bg-muted px-1.5 py-0.5">{value}</code>
      <button
        type="button"
        aria-label={`${label} nusxalash`}
        className="flex size-7 items-center justify-center rounded hover:bg-muted"
        onClick={() => {
          void navigator.clipboard?.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        <Copy className="size-3.5" aria-hidden />
      </button>
      {copied && <span className="text-success">nusxalandi</span>}
    </div>
  );
}

const DIAL_SCHEMES = [
  ['sip', 'sip: (MicroSIP — tavsiya)'],
  ['callto', 'callto:'],
  ['tel', 'tel:'],
] as const;
const DIAL_FORMATS = [
  ['plus', '+998901234567'],
  ['998', '998901234567'],
  ['local9', '901234567'],
  ['local0', '0901234567'],
] as const;

function Telephony({ data }: { data: SettingsData }) {
  const { pending, error, save } = useSave();
  const { draft, set } = useDraft();
  const t = data.telephony;
  const [token, setToken] = useState<string | null>(null);
  const dial = (patch: Partial<DialSettings>) => set((d) => ({ ...d, dial: { ...d.dial, ...patch } }));
  const url = `${data.baseUrl}/api/telephony`;
  return (
    <Card>
      <CardTitle>Telefoniya (MicroSIP + SIP server)</CardTitle>
      <div className="flex flex-col gap-3 px-5 pb-5 text-sm">
        <p className="text-subtle">
          Kartadagi qo‘ng‘iroq tugmasi MicroSIP’ni ochadi. MicroSIP sozlamasida “sip:/tel:/callto: havolalarini
          ochish”ni yoqing.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Havola turi" htmlFor="tel-scheme">
            <Select
              id="tel-scheme"
              value={draft.dial.scheme}
              onChange={(e) => dial({ scheme: e.target.value as DialSettings['scheme'] })}
            >
              {DIAL_SCHEMES.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Raqam ko‘rinishi" htmlFor="tel-format" hint="SIP server qaysi formatni kutsa">
            <Select
              id="tel-format"
              value={draft.dial.format}
              onChange={(e) => dial({ format: e.target.value as DialSettings['format'] })}
            >
              {DIAL_FORMATS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b>Qo‘ng‘iroq natijasi (webhook)</b>
            <span className="text-xs text-subtle">
              {t.has_token ? 'Token bor' : 'Token yo‘q'} · bugun {t.calls_today} ta qo‘ng‘iroq
            </span>
          </div>
          <Copyable label="URL" value={url} />
          {token && (
            <Notice tone="success">
              <p className="mb-1 font-semibold">Tokenni hozir nusxalab oling — u qayta ko‘rsatilmaydi.</p>
              <Copyable label="Token (X-Ajr-Token yoki ?token=)" value={token} />
            </Notice>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => {
              save(
                () => saveTelephony(t.dial, true),
                (r) => setToken((r.data as { token: string }).token),
              );
            }}
          >
            {t.has_token ? 'Yangi token (eskisi ishlamay qoladi)' : 'Token yaratish'}
          </Button>
          <p className="text-xs text-subtle">
            SIP server har qo‘ng‘iroqdan keyin POST yuboradi: <code>call_id</code>, <code>ext</code> (ichki raqam),{' '}
            <code>phone</code>, <code>direction</code> (in/out), <code>status</code> (answered/no_answer/busy/failed),{' '}
            <code>duration</code>, <code>recording_url</code>. Asterisk CDR nomlari ham bo‘ladi: <code>uniqueid</code>,{' '}
            <code>src</code>, <code>dst</code>, <code>disposition</code>, <code>billsec</code>. Javob bermagan chiquvchi
            qo‘ng‘iroq — avtomatik “Ko‘tarmadi”.
          </p>
        </div>
        <Err error={error} />
      </div>
    </Card>
  );
}

const PAY_FIELDS = [
  ['pay_percent', 'Sotuvdan foiz (%)'],
  ['bonus_step', 'Bonus qadami (so‘m)'],
  ['bonus_amount', 'Bonus miqdori (so‘m)'],
  ['max_attempts', '“Ko‘tarmadi” urinishlari chegarasi'],
] as const;

function Pay({ data }: { data: SettingsData }) {
  const { draft, set } = useDraft();
  const s = data.settings;
  return (
    <Card>
      <CardTitle>Oylik qoidasi</CardTitle>
      <div className="flex flex-col gap-3 px-5 pb-5">
        <p className="text-sm text-subtle">
          Hozir: sotuvning {s.pay_percent}% + har {money(s.bonus_step ?? 0)} uchun {money(s.bonus_amount ?? 0)} bonus.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {PAY_FIELDS.map(([k, label]) => (
            <Field key={k} label={label} htmlFor={`set-${k}`}>
              <Input
                id={`set-${k}`}
                value={draft.pay[k]}
                onChange={(e) =>
                  set((d) => ({
                    ...d,
                    pay: { ...d.pay, [k]: MONEY_KEYS.includes(k) ? groupDigits(e.target.value) : e.target.value },
                  }))
                }
                inputMode={k === 'pay_percent' ? 'decimal' : 'numeric'}
              />
            </Field>
          ))}
        </div>
      </div>
    </Card>
  );
}

function Rooms({ data }: { data: SettingsData }) {
  const { draft, set } = useDraft();
  const { pending, error, save } = useSave();
  const [name, setName] = useState('');
  const edit = (id: string, patch: Partial<Draft['rooms'][string]>) =>
    set((d) => ({ ...d, rooms: { ...d.rooms, [id]: { ...d.rooms[id]!, ...patch } } }));
  return (
    <Card>
      <CardTitle>Xonalar</CardTitle>
      <div className="flex flex-col gap-2 px-5 pb-5">
        {data.rooms.map((r) => (
          <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <Input
              value={draft.rooms[r.id]!.name}
              onChange={(e) => edit(r.id, { name: e.target.value })}
              aria-label="Xona nomi"
            />
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={draft.rooms[r.id]!.is_active}
                onChange={(e) => edit(r.id, { is_active: e.target.checked })}
                className="size-4"
              />{' '}
              faol
            </label>
          </div>
        ))}
        <form
          className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            save(
              () => saveRoom({ name, is_active: true }),
              () => setName(''),
            );
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Yangi xona nomi"
            aria-label="Yangi xona nomi"
            required
          />
          <Button size="sm" type="submit" disabled={pending}>
            Qo‘shish
          </Button>
        </form>
        <Err error={error} />
        <p className="text-xs text-subtle">Rejalar va dam olish kunlari — “Xona” sahifasida (ROP).</p>
      </div>
    </Card>
  );
}
