'use client';
import { Copy } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useState, useTransition } from 'react';
import { Overlay } from '@/components/overlay';
import { Badge, Button, Card, CardTitle, cx, Field, Input, Notice, Select } from '@/components/ui';
import {
  addStage,
  createApiKey,
  createSource,
  revokeApiKey,
  saveField,
  saveLossReason,
  saveRule,
  saveWebhook,
  saveProduct,
  saveRoom,
  saveSettingsBatch,
  saveTelephony,
  saveUser,
  setExtension,
  setPerm,
  setStageActive,
  setTelegram,
  updateSource,
} from '@/features/admin/actions';
import type { DialSettings } from '@/features/telephony/parse';
import { groupDigits, money } from '@/lib/format';
import {
  ROLE_LABEL,
  SOURCE_LABEL,
  STAGE_LABEL,
  STAGES,
  TASK_LABEL,
  type Role,
  type SourceKind,
  type Stage,
  type TaskKind,
} from '@/lib/labels';

type AssignMode = 'manual' | 'round_robin' | 'least_open';
const ASSIGN_MODES: Record<AssignMode, string> = {
  manual: 'Qo‘lda',
  round_robin: 'Navbat bilan',
  least_open: 'Kam yuklanganga',
};

type FieldKind = 'text' | 'number' | 'date' | 'select';
const FIELD_KINDS: Record<FieldKind, string> = {
  text: 'Matn',
  number: 'Son',
  date: 'Sana',
  select: 'Ro‘yxatdan tanlash',
};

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
    telegram_chat_id: string | null;
  }[];
  rooms: { id: string; name: string; is_active: boolean; assign_mode: AssignMode }[];
  products: { id: string; name: string; price: number; is_active: boolean; sort: number }[];
  stages: { code: string; name: string; sort: number; is_active: boolean }[];
  reasons: { id: string; name: string; sort: number; is_active: boolean }[];
  sources: { id: string; name: string; kind: SourceKind; public_key: string; is_active: boolean }[];
  fields: {
    id: string;
    code: string;
    label: string;
    kind: FieldKind;
    options: string[];
    is_secret: boolean;
    is_active: boolean;
  }[];
  perms: { role: Role; perm: 'export' | 'import' | 'reports'; allowed: boolean }[];
  webhooks: { id: string; name: string; url: string; events: HookEvent[]; is_active: boolean }[];
  rules: { id: string; to_stage: Stage; task_kind: TaskKind; due_hours: number; title: string; is_active: boolean }[];
  apiKeys: { id: string; name: string; user_name: string; last_used_at: string | null }[];
  settings: Record<string, number>;
  telephony: { dial: DialSettings; has_token: boolean; last_call_at: string | null; calls_today: number };
}

type Result = { ok: true; data?: unknown } | { ok: false; error: string };

function useSave() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = (fn: () => Promise<Result>, after?: (r: Result & { ok: true }) => void) => {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) return setError(r.error);
      after?.(r);
      router.refresh();
    });
  };
  return { pending, error, save, clear: () => setError(null) };
}

const PAY_KEYS = [
  'pay_percent',
  'bonus_step',
  'bonus_amount',
  'max_attempts',
  'sla_response_minutes',
  'sla_callback_days',
] as const;
type PayKey = (typeof PAY_KEYS)[number];
const MONEY_KEYS: PayKey[] = ['bonus_step', 'bonus_amount'];

/** Edits of existing rows, saved together by one "Saqlash" (strings as typed; digits are grouped). */
interface Draft {
  rooms: Record<string, { name: string; is_active: boolean; assign_mode: AssignMode }>;
  products: Record<string, { name: string; price: string; is_active: boolean }>;
  stages: Record<string, { name: string; sort: string }>;
  reasons: Record<string, { name: string; is_active: boolean }>;
  pay: Record<PayKey, string>;
  dial: DialSettings;
}

function initialDraft(d: SettingsData): Draft {
  return {
    rooms: Object.fromEntries(
      d.rooms.map((r) => [r.id, { name: r.name, is_active: r.is_active, assign_mode: r.assign_mode }]),
    ),
    products: Object.fromEntries(
      d.products.map((p) => [p.id, { name: p.name, price: groupDigits(String(p.price)), is_active: p.is_active }]),
    ),
    stages: Object.fromEntries(d.stages.map((s) => [s.code, { name: s.name, sort: String(s.sort) }])),
    reasons: Object.fromEntries(d.reasons.map((r) => [r.id, { name: r.name, is_active: r.is_active }])),
    pay: Object.fromEntries(
      PAY_KEYS.map((k) => [
        k,
        MONEY_KEYS.includes(k) ? groupDigits(String(d.settings[k] ?? '')) : String(d.settings[k] ?? ''),
      ]),
    ) as Record<PayKey, string>,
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
      .map((p) => ({ id: p.id, sort: p.sort, ...draft.products[p.id]!, price: num(draft.products[p.id]!.price) }));
    const stages = data.stages
      .filter((s) => JSON.stringify(draft.stages[s.code]) !== JSON.stringify(base.stages[s.code]))
      .map((s) => ({ code: s.code, name: draft.stages[s.code]!.name, sort: num(draft.stages[s.code]!.sort) }));
    const reasons = data.reasons
      .filter((r) => JSON.stringify(draft.reasons[r.id]) !== JSON.stringify(base.reasons[r.id]))
      .map((r) => ({ id: r.id, sort: r.sort, ...draft.reasons[r.id]! }));
    const settings = Object.fromEntries(
      PAY_KEYS.filter((k) => draft.pay[k] !== base.pay[k]).map((k) => [k, num(draft.pay[k])]),
    );
    const dial = JSON.stringify(draft.dial) !== JSON.stringify(base.dial) ? draft.dial : undefined;
    const count =
      rooms.length + products.length + stages.length + reasons.length + Object.keys(settings).length + (dial ? 1 : 0);
    return { rooms, products, stages, reasons, settings, telephony: dial, count };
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
        <Stages data={data} />
        <Reasons data={data} />
        <Sources data={data} />
        <Fields data={data} />
        <Perms data={data} />
        <Webhooks data={data} />
        <Rules data={data} />
        <ApiKeys data={data} />
        <Telephony data={data} />
        <Pay data={data} />
        <Sla />
      </div>
      {(changes.count > 0 || error) && (
        <div
          role="region"
          aria-label="Saqlanmagan o‘zgarishlar"
          className="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-2xl flex-wrap items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 shadow-xl"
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
              const { rooms, products, stages, reasons, settings, telephony } = changes;
              save(() => saveSettingsBatch({ rooms, products, stages, reasons, settings, telephony }));
            }}
          >
            {pending ? 'Saqlanmoqda…' : 'Saqlash'}
          </Button>
        </div>
      )}
    </DraftCtx.Provider>
  );
}

function Err({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm font-semibold text-danger">
      {error}
    </p>
  ) : null;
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
              {u.sip_ext && <span className="font-mono text-xs text-subtle">☎ {u.sip_ext}</span>}
              {u.room_name && <span className="text-xs text-subtle">{u.room_name}</span>}
              <Badge className="bg-muted text-subtle">{ROLE_LABEL[u.role]}</Badge>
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
            if (!r.ok || !user) return r;
            if ((v.sip_ext ?? '') !== (user.sip_ext ?? '')) {
              const e = await setExtension(user.id, v.sip_ext ?? '');
              if (!e.ok) return e;
            }
            if ((v.telegram_chat_id ?? '') === (user.telegram_chat_id ?? '')) return r;
            return setTelegram(user.id, v.telegram_chat_id ?? '');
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
            <option value="admin">Admin</option>
            <option value="logistics">Logistika</option>
            <option value="courier">Kuryer</option>
            <option value="accountant">Buxgalter</option>
          </Select>
        </Field>
        <Field label="Xona" htmlFor="u-room" hint="Operator va ROP uchun majburiy">
          <Select id="u-room" name="room_id" defaultValue={user?.room_id ?? rooms[0]?.id ?? ''}>
            <option value="">— (admin)</option>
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
        ) : null}
        {user ? (
          <Field
            label="Telegram chat ID"
            htmlFor="u-tg"
            hint="Kechikish ogohlantirishlari va ertalabki xabar (09:00 dan keyin) shu chatga boradi. Xodim botga /start yozadi; ID ni @userinfobot ko‘rsatadi."
          >
            <Input
              id="u-tg"
              name="telegram_chat_id"
              defaultValue={user.telegram_chat_id ?? ''}
              inputMode="numeric"
              maxLength={21}
            />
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
  const edit = (id: string, patch: Partial<Draft['products'][string]>) =>
    set((d) => ({ ...d, products: { ...d.products, [id]: { ...d.products[id]!, ...patch } } }));
  return (
    <Card>
      <CardTitle>Mahsulotlar</CardTitle>
      <div className="flex flex-col gap-2 px-5 pb-5">
        {data.products.map((p) => {
          const v = draft.products[p.id]!;
          return (
            <div key={p.id} className="grid grid-cols-[minmax(0,1fr)_7.5rem_auto] items-center gap-2">
              <Input value={v.name} onChange={(e) => edit(p.id, { name: e.target.value })} aria-label="Mahsulot nomi" />
              <Input
                value={v.price}
                onChange={(e) => edit(p.id, { price: groupDigits(e.target.value) })}
                aria-label={`${p.name}: bir dona narxi (so‘m)`}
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
          className="mt-1 grid grid-cols-[minmax(0,1fr)_7.5rem_auto] items-center gap-2 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            save(
              () => saveProduct({ name, price: num(price) || 0, is_active: true, sort: data.products.length + 1 }),
              () => {
                setName('');
                setPrice('');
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
          <Button size="sm" type="submit" disabled={pending}>
            Qo‘shish
          </Button>
        </form>
        <Err error={error} />
        <p className="text-xs text-subtle">Narx — ma’lumot uchun. Buyurtma summasi hozircha qo‘lda yoziladi.</p>
      </div>
    </Card>
  );
}

function Stages({ data }: { data: SettingsData }) {
  const { draft, set } = useDraft();
  const { pending, error, save } = useSave();
  const [name, setName] = useState('');
  const edit = (code: string, patch: Partial<Draft['stages'][string]>) =>
    set((d) => ({ ...d, stages: { ...d.stages, [code]: { ...d.stages[code]!, ...patch } } }));
  return (
    <Card>
      <CardTitle>Voronka bosqichlari</CardTitle>
      <div className="flex flex-col gap-2 px-5 pb-5">
        {data.stages.map((s) => {
          const v = draft.stages[s.code]!;
          return (
            <div key={s.code} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-2">
              <Input
                value={v.sort}
                onChange={(e) => edit(s.code, { sort: e.target.value.replace(/\D/g, '') })}
                aria-label={`${s.name}: tartib raqami`}
                inputMode="numeric"
                className="text-center"
              />
              <Input
                value={v.name}
                onChange={(e) => edit(s.code, { name: e.target.value })}
                aria-label={s.is_active ? 'Bosqich nomi' : 'Bosqich nomi (o‘chirilgan)'}
                className={s.is_active ? undefined : 'text-subtle line-through'}
              />
              {/^s_/.test(s.code) ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  aria-label={`${s.is_active ? 'O‘chirish' : 'Yoqish'}: ${s.name}`}
                  onClick={() => save(() => setStageActive(s.code, !s.is_active))}
                >
                  {s.is_active ? 'O‘chirish' : 'Yoqish'}
                </Button>
              ) : (
                <span />
              )}
            </div>
          );
        })}
        <form
          className="flex gap-2 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            save(
              () => addStage(name),
              () => setName(''),
            );
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Yangi bosqich nomi"
            placeholder="Yangi bosqich nomi"
            maxLength={60}
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="outline" disabled={pending || !name.trim()}>
            Qo‘shish
          </Button>
        </form>
        <Err error={error} />
        <p className="text-xs text-subtle">
          Tartib raqami kichigi chapda turadi. Yangi bosqich “Buyurtma” oldiga qo‘shiladi va “Qayta aloqa” kabi
          ishlaydi: vaqt so‘raladi, vazifa yaratiladi. Asosiy bosqichlar o‘chirilmaydi.
        </p>
      </div>
    </Card>
  );
}

function Reasons({ data }: { data: SettingsData }) {
  const { draft, set } = useDraft();
  const { pending, error, save } = useSave();
  const [name, setName] = useState('');
  const edit = (id: string, patch: Partial<Draft['reasons'][string]>) =>
    set((d) => ({ ...d, reasons: { ...d.reasons, [id]: { ...d.reasons[id]!, ...patch } } }));
  return (
    <Card>
      <CardTitle>Rad etish sabablari</CardTitle>
      <div className="flex flex-col gap-2 px-5 pb-5">
        {data.reasons.map((r) => {
          const v = draft.reasons[r.id]!;
          return (
            <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <Input value={v.name} onChange={(e) => edit(r.id, { name: e.target.value })} aria-label="Sabab nomi" />
              <label className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={v.is_active}
                  onChange={(e) => edit(r.id, { is_active: e.target.checked })}
                  className="size-4"
                />{' '}
                faol
              </label>
            </div>
          );
        })}
        <form
          className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            save(
              () => saveLossReason({ name, sort: data.reasons.length + 1, is_active: true }),
              () => setName(''),
            );
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Yangi sabab"
            aria-label="Yangi rad etish sababi"
            required
          />
          <Button size="sm" type="submit" disabled={pending}>
            Qo‘shish
          </Button>
        </form>
        <Err error={error} />
      </div>
    </Card>
  );
}

function Sources({ data }: { data: SettingsData }) {
  const { pending, error, save } = useSave();
  const [shown, setShown] = useState<{ key: string; token: string } | null>(null);
  const url = (key: string) => `${data.baseUrl}/api/inbound/${key}`;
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
              () => createSource({ name: v.name ?? '', kind: (v.kind as 'website') ?? 'website' }),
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
          <Button type="submit" disabled={pending}>
            Qo‘shish
          </Button>
        </form>
        <Err error={error} />
        <p className="text-xs text-subtle">
          JSON yoki forma yuboring: <code>name</code>, <code>phone</code>, ixtiyoriy <code>product</code>,{' '}
          <code>region</code>, <code>address</code>, <code>note</code>.
        </p>
      </div>
    </Card>
  );
}

function Fields({ data }: { data: SettingsData }) {
  const { pending, error, save } = useSave();
  const [kind, setKind] = useState<FieldKind>('text');
  return (
    <Card>
      <CardTitle>Qo‘shimcha maydonlar</CardTitle>
      <div className="flex flex-col gap-3 px-5 pb-5 text-sm">
        <p className="text-xs text-subtle">
          Lid kartasidagi “Mijoz ma’lumoti”ga qo‘shiladi. “Maxfiy” maydon Anketada turadi, qiymati tarixga yozilmaydi.
        </p>
        {data.fields.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {data.fields.map((f) => (
              <li
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2"
              >
                <span className={f.is_active ? 'font-semibold' : 'font-semibold text-subtle line-through'}>
                  {f.label}{' '}
                  <span className="text-xs font-normal text-subtle">
                    · {FIELD_KINDS[f.kind]}
                    {f.kind === 'select' ? `: ${f.options.join(', ')}` : ''}
                    {f.is_secret ? ' · maxfiy' : ''}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  aria-label={`${f.is_active ? 'O‘chirish' : 'Yoqish'}: ${f.label}`}
                  onClick={() => save(() => saveField({ ...f, is_active: !f.is_active }))}
                >
                  {f.is_active ? 'O‘chirish' : 'Yoqish'}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="grid gap-2 border-t border-line pt-3 sm:grid-cols-2"
          action={(form) => {
            const v = Object.fromEntries(form) as Record<string, string>;
            save(() =>
              saveField({
                code: v.code ?? '',
                label: v.label ?? '',
                kind,
                options: kind === 'select' ? (v.options ?? '').split(',') : [],
                is_secret: v.is_secret === 'on',
              }),
            );
          }}
        >
          <Field label="Maydon nomi" htmlFor="fd-label">
            <Input id="fd-label" name="label" placeholder="Masalan: Vazni" required />
          </Field>
          <Field label="Kod (lotin, o‘zgarmaydi)" htmlFor="fd-code">
            <Input id="fd-code" name="code" placeholder="vazn" pattern="[a-z][a-z0-9_]{0,30}" required />
          </Field>
          <Field label="Turi" htmlFor="fd-kind">
            <Select id="fd-kind" value={kind} onChange={(e) => setKind(e.target.value as FieldKind)}>
              {(Object.keys(FIELD_KINDS) as FieldKind[]).map((k) => (
                <option key={k} value={k}>
                  {FIELD_KINDS[k]}
                </option>
              ))}
            </Select>
          </Field>
          {kind === 'select' && (
            <Field label="Variantlar (vergul bilan)" htmlFor="fd-options">
              <Input id="fd-options" name="options" placeholder="Toshkent, Samarqand" required />
            </Field>
          )}
          <label className="flex min-h-9 items-center gap-2 self-end text-sm">
            <input type="checkbox" name="is_secret" className="size-4" /> Maxfiy (sog‘liq haqida)
          </label>
          <div className="flex items-end justify-end sm:col-span-2">
            <Button type="submit" disabled={pending}>
              Qo‘shish
            </Button>
          </div>
        </form>
        <Err error={error} />
      </div>
    </Card>
  );
}

const PERM_LABEL = { export: 'Excel eksport', import: 'Excel import', reports: 'Oylik hisoboti' } as const;

function Perms({ data }: { data: SettingsData }) {
  const { pending, error, save } = useSave();
  return (
    <Card>
      <CardTitle>Ruxsatlar</CardTitle>
      <div className="flex flex-col gap-2 px-5 pb-5 text-sm">
        <p className="text-xs text-subtle">
          Admin hammasini qila oladi. Boshqa rollardan ruxsatni olib qo‘yish mumkin.
        </p>
        <ul className="flex flex-col gap-1">
          {data.perms.map((p) => (
            <li key={`${p.role}-${p.perm}`}>
              <label className="flex min-h-9 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4"
                  key={String(p.allowed)}
                  defaultChecked={p.allowed}
                  disabled={pending}
                  onChange={(e) => save(() => setPerm(p.role, p.perm, e.target.checked))}
                />
                {ROLE_LABEL[p.role]}: {PERM_LABEL[p.perm]}
              </label>
            </li>
          ))}
        </ul>
        <Err error={error} />
      </div>
    </Card>
  );
}

type HookEvent = 'lead.created' | 'lead.stage_changed';
const HOOK_EVENTS: Record<HookEvent, string> = { 'lead.created': 'Yangi lid', 'lead.stage_changed': 'Etap o‘zgardi' };

function Webhooks({ data }: { data: SettingsData }) {
  const { pending, error, save } = useSave();
  const [secret, setSecret] = useState<string | null>(null);
  const shown = (r: Result) => r.ok && setSecret((r.data as { secret: string | null }).secret);
  return (
    <Card>
      <CardTitle>Webhooklar</CardTitle>
      <div className="flex flex-col gap-3 px-5 pb-5 text-sm">
        <p className="text-xs text-subtle">
          Hodisa bo‘lganda shu manzilga JSON yuboriladi: lid ID, etap va vaqt (ism va telefon yo‘q). Imzo:{' '}
          <code>X-Ajr-Signature: sha256=HMAC(kalit, body)</code>. Javob 2xx bo‘lmasa, qayta urinadi.
        </p>
        {secret && (
          <Notice tone="success">
            <p className="mb-1 font-semibold">Kalitni hozir nusxalab oling — u qayta ko‘rsatilmaydi.</p>
            <Copyable label="Kalit" value={secret} />
          </Notice>
        )}
        {data.webhooks.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {data.webhooks.map((w) => (
              <li
                key={w.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2"
              >
                <span className={cx('min-w-0 break-all', !w.is_active && 'text-subtle line-through')}>
                  <b>{w.name}</b>{' '}
                  <span className="text-xs text-subtle">· {w.events.map((e) => HOOK_EVENTS[e]).join(', ')}</span>
                  <br />
                  <span className="text-xs">{w.url}</span>
                </span>
                <span className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    aria-label={`${w.is_active ? 'O‘chirish' : 'Yoqish'}: ${w.name}`}
                    onClick={() => save(() => saveWebhook({ ...w, is_active: !w.is_active }, false))}
                  >
                    {w.is_active ? 'O‘chirish' : 'Yoqish'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => save(() => saveWebhook(w, true), shown)}
                  >
                    Yangi kalit
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <form
          className="grid gap-2 border-t border-line pt-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const events = (Object.keys(HOOK_EVENTS) as HookEvent[]).filter((e) => f.get(e) === 'on');
            save(
              () => saveWebhook({ name: String(f.get('name') ?? ''), url: String(f.get('url') ?? ''), events }, true),
              shown,
            );
          }}
        >
          <Field label="Webhook nomi" htmlFor="wh-name">
            <Input id="wh-name" name="name" placeholder="Masalan: 1C" required />
          </Field>
          <Field label="Manzil (https://)" htmlFor="wh-url">
            <Input id="wh-url" name="url" type="url" placeholder="https://..." required />
          </Field>
          <fieldset className="flex flex-wrap gap-3 sm:col-span-2">
            <legend className="sr-only">Hodisalar</legend>
            {(Object.keys(HOOK_EVENTS) as HookEvent[]).map((e) => (
              <label key={e} className="flex min-h-9 items-center gap-2">
                <input type="checkbox" name={e} defaultChecked className="size-4" /> {HOOK_EVENTS[e]}
              </label>
            ))}
          </fieldset>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" disabled={pending}>
              Webhook qo‘shish
            </Button>
          </div>
        </form>
        <Err error={error} />
      </div>
    </Card>
  );
}

function Rules({ data }: { data: SettingsData }) {
  const { pending, error, save } = useSave();
  return (
    <Card>
      <CardTitle>Avtomatik vazifalar</CardTitle>
      <div className="flex flex-col gap-3 px-5 pb-5 text-sm">
        <p className="text-xs text-subtle">Lid shu etapga o‘tganda mas’ul operatorga vazifa qo‘shiladi.</p>
        {data.rules.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {data.rules.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2"
              >
                <span className={cx(!r.is_active && 'text-subtle line-through')}>
                  {STAGE_LABEL[r.to_stage]} → <b>{r.title}</b>{' '}
                  <span className="text-xs text-subtle">
                    · {TASK_LABEL[r.task_kind]}, {r.due_hours} soatdan keyin
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  aria-label={`${r.is_active ? 'O‘chirish' : 'Yoqish'}: ${r.title}`}
                  onClick={() => save(() => saveRule({ id: r.id, is_active: !r.is_active }))}
                >
                  {r.is_active ? 'O‘chirish' : 'Yoqish'}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="grid gap-2 border-t border-line pt-3 sm:grid-cols-2"
          action={(f) => {
            const v = Object.fromEntries(f) as Record<string, string>;
            save(() =>
              saveRule({
                to_stage: v.to_stage as Stage,
                task_kind: v.task_kind as TaskKind,
                due_hours: Number(v.due_hours),
                title: v.title ?? '',
              }),
            );
          }}
        >
          <Field label="Etapga o‘tganda" htmlFor="rl-stage">
            <Select id="rl-stage" name="to_stage" defaultValue="no_answer">
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {STAGE_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Vazifa turi" htmlFor="rl-kind">
            <Select id="rl-kind" name="task_kind" defaultValue="call">
              {(Object.keys(TASK_LABEL) as TaskKind[]).map((k) => (
                <option key={k} value={k}>
                  {TASK_LABEL[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Vazifa matni" htmlFor="rl-title">
            <Input id="rl-title" name="title" required maxLength={120} />
          </Field>
          <Field label="Necha soatdan keyin" htmlFor="rl-hours">
            <Input id="rl-hours" name="due_hours" type="number" min={0} max={720} defaultValue={24} required />
          </Field>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" disabled={pending}>
              Qoida qo‘shish
            </Button>
          </div>
        </form>
        <Err error={error} />
      </div>
    </Card>
  );
}

function ApiKeys({ data }: { data: SettingsData }) {
  const { pending, error, save } = useSave();
  const [key, setKey] = useState<string | null>(null);
  return (
    <Card>
      <CardTitle>API kalitlar</CardTitle>
      <div className="flex flex-col gap-3 px-5 pb-5 text-sm">
        <p className="text-xs text-subtle">
          Kalit tanlangan xodim nomidan, uning huquqlari bilan ishlaydi. So‘rovda:{' '}
          <code>Authorization: Bearer KALIT</code>. Yo‘llar: <code>GET /api/v1/leads?q=</code>,{' '}
          <code>POST /api/v1/leads</code>, <code>GET /api/v1/orders?lead=</code>.
        </p>
        {key && (
          <Notice tone="success">
            <p className="mb-1 font-semibold">Kalitni hozir nusxalab oling — u qayta ko‘rsatilmaydi.</p>
            <Copyable label="API kalit" value={key} />
          </Notice>
        )}
        {data.apiKeys.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {data.apiKeys.map((k) => (
              <li
                key={k.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2"
              >
                <span>
                  <b>{k.name}</b>{' '}
                  <span className="text-xs text-subtle">
                    · {k.user_name} · {k.last_used_at ? 'ishlatilgan' : 'hali ishlatilmagan'}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  aria-label={`Bekor qilish: ${k.name}`}
                  onClick={() => save(() => revokeApiKey(k.id))}
                >
                  Bekor qilish
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="grid gap-2 border-t border-line pt-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save(
              () => createApiKey(String(f.get('user') ?? ''), String(f.get('name') ?? '')),
              (r) => r.ok && setKey((r.data as { key: string }).key),
            );
          }}
        >
          <Field label="Kalit nomi" htmlFor="ak-name">
            <Input id="ak-name" name="name" placeholder="Masalan: Sayt" required maxLength={60} />
          </Field>
          <Field label="Kim nomidan" htmlFor="ak-user">
            <Select id="ak-user" name="user" required>
              {data.users
                .filter((u) => u.is_active)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({ROLE_LABEL[u.role]})
                  </option>
                ))}
            </Select>
          </Field>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" disabled={pending}>
              Kalit yaratish
            </Button>
          </div>
        </form>
        <Err error={error} />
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
            qo‘ng‘iroq — avtomatik “Aloqa o‘rnatilmadi”.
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
  ['max_attempts', '“Aloqa o‘rnatilmadi” urinishlari chegarasi'],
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

const SLA_FIELDS = [
  ['sla_response_minutes', 'Yangi lidga qo‘ng‘iroq (daqiqa)'],
  ['sla_callback_days', 'Qayta qo‘ng‘iroq kechiksa (kun)'],
] as const;

function Sla() {
  const { draft, set } = useDraft();
  return (
    <Card>
      <CardTitle>Kechikish chegaralari</CardTitle>
      <div className="flex flex-col gap-3 px-5 pb-5">
        <p className="text-sm text-subtle">
          Shu vaqt o‘tsa, qo‘ng‘iroqcha va ROPning Telegramiga ogohlantirish chiqadi.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {SLA_FIELDS.map(([k, label]) => (
            <Field key={k} label={label} htmlFor={`set-${k}`}>
              <Input
                id={`set-${k}`}
                value={draft.pay[k]}
                onChange={(e) => set((d) => ({ ...d, pay: { ...d.pay, [k]: e.target.value } }))}
                inputMode="numeric"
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
          <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
            <Input
              value={draft.rooms[r.id]!.name}
              onChange={(e) => edit(r.id, { name: e.target.value })}
              aria-label="Xona nomi"
            />
            <Select
              value={draft.rooms[r.id]!.assign_mode}
              onChange={(e) => edit(r.id, { assign_mode: e.target.value as AssignMode })}
              aria-label={`${r.name}: yangi lidni kim oladi`}
            >
              {Object.entries(ASSIGN_MODES).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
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
        <p className="text-xs text-subtle">
          Yangi lid: “Qo‘lda” — ROP beradi; “Navbat bilan” — xona operatorlariga navbatma-navbat; “Kam yuklanganga” —
          ochiq lidi eng kam operatorga. Rejalar va dam olish kunlari — “Xona” sahifasida (ROP).
        </p>
      </div>
    </Card>
  );
}
