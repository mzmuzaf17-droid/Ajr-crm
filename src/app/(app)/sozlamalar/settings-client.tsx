'use client';
import { Copy } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Overlay } from '@/components/overlay';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, Select } from '@/components/ui';
import {
  createSource,
  saveProduct,
  saveRoom,
  saveSetting,
  saveTelephony,
  saveUser,
  setExtension,
  updateSource,
} from '@/features/admin/actions';
import type { DialSettings } from '@/features/telephony/parse';
import { money } from '@/lib/format';
import { ROLE_LABEL, SOURCE_LABEL, type Role, type SourceKind } from '@/lib/labels';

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
  rooms: { id: string; name: string; is_active: boolean }[];
  products: { id: string; name: string; price: number; is_active: boolean; sort: number }[];
  sources: { id: string; name: string; kind: SourceKind; public_key: string; is_active: boolean }[];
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
  return { pending, error, save };
}

export function SettingsClient({ data }: { data: SettingsData }) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Rooms data={data} />
      <Users data={data} />
      <Products data={data} />
      <Sources data={data} />
      <Telephony data={data} />
      <Pay data={data} />
    </div>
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
          <li key={u.id} className="flex items-center justify-between gap-3 rounded-xl px-2 py-2 hover:bg-muted">
            <span>
              <span className="font-semibold">{u.full_name}</span>{' '}
              <span className="font-mono text-xs text-subtle">{u.login}</span>
            </span>
            <span className="flex items-center gap-2">
              {u.sip_ext && <span className="font-mono text-xs text-subtle">☎ {u.sip_ext}</span>}
              {u.room_name && <span className="text-xs text-subtle">{u.room_name}</span>}
              <Badge className="bg-muted text-subtle">{ROLE_LABEL[u.role]}</Badge>
              {!u.is_active && <Badge className="bg-[#FEF2F2] text-danger">O‘chirilgan</Badge>}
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
            <option value="admin">Admin</option>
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
  const { pending, error, save } = useSave();
  return (
    <Card>
      <CardTitle>Mahsulotlar</CardTitle>
      <div className="flex flex-col gap-2 px-5 pb-5">
        {[...data.products, null].map((p) => (
          <form
            key={p?.id ?? 'new'}
            className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto_auto]"
            action={(f) => {
              const v = Object.fromEntries(f) as Record<string, string>;
              save(() =>
                saveProduct({
                  id: p?.id,
                  name: v.name ?? '',
                  price: Number((v.price ?? '0').replace(/\D/g, '')),
                  is_active: p ? v.is_active === 'on' : true,
                  sort: p?.sort ?? data.products.length + 1,
                }),
              );
            }}
          >
            <Input
              name="name"
              defaultValue={p?.name}
              placeholder={p ? undefined : 'Yangi mahsulot nomi'}
              aria-label="Mahsulot nomi"

              required
            />
            <Input
              name="price"
              defaultValue={p ? String(p.price) : ''}
              placeholder="Narxi"
              aria-label="Bir dona narxi (so‘m)"
              inputMode="numeric"
            />
            {p && (
              <label className="flex items-center gap-1 text-xs">
                <input type="checkbox" name="is_active" defaultChecked={p.is_active} className="size-4" /> faol
              </label>
            )}
            <Button size="sm" type="submit" variant={p ? 'outline' : 'primary'} disabled={pending}>
              {p ? 'Saqlash' : 'Qo‘shish'}
            </Button>
          </form>
        ))}
        <Err error={error} />
        <p className="text-xs text-subtle">Narx — ma’lumot uchun. Buyurtma summasi hozircha qo‘lda yoziladi.</p>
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
  const t = data.telephony;
  const [token, setToken] = useState<string | null>(null);
  const read = (f: HTMLFormElement) => {
    const v = Object.fromEntries(new FormData(f)) as Record<string, string>;
    return { scheme: v.scheme as DialSettings['scheme'], format: v.format as DialSettings['format'] };
  };
  const url = `${data.baseUrl}/api/telephony`;
  return (
    <Card>
      <CardTitle>Telefoniya (MicroSIP + SIP server)</CardTitle>
      <form
        className="flex flex-col gap-3 px-5 pb-5 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          save(() => saveTelephony(read(e.currentTarget), false));
        }}
      >
        <p className="text-subtle">
          Kartadagi qo‘ng‘iroq tugmasi MicroSIP’ni ochadi. MicroSIP sozlamasida “sip:/tel:/callto: havolalarini
          ochish”ni yoqing.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Havola turi" htmlFor="tel-scheme">
            <Select id="tel-scheme" name="scheme" defaultValue={t.dial.scheme}>
              {DIAL_SCHEMES.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Raqam ko‘rinishi" htmlFor="tel-format" hint="SIP server qaysi formatni kutsa">
            <Select id="tel-format" name="format" defaultValue={t.dial.format}>
              {DIAL_FORMATS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={pending}>
            Saqlash
          </Button>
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
            onClick={(e) => {
              const f = (e.currentTarget as HTMLButtonElement).form!;
              save(
                () => saveTelephony(read(f), true),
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
      </form>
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
  const { pending, error, save } = useSave();
  const s = data.settings;
  return (
    <Card>
      <CardTitle>Oylik qoidasi</CardTitle>
      <div className="flex flex-col gap-3 px-5 pb-5">
        <p className="text-sm text-subtle">
          Hozir: sotuvning {s.pay_percent}% + har {money(s.bonus_step ?? 0)} uchun {money(s.bonus_amount ?? 0)} bonus.
        </p>
        {PAY_FIELDS.map(([k, label]) => (
          <form
            key={k}
            className="flex items-end gap-2"
            action={(f) => {
              const n = Number(String(f.get('v') ?? '').replace(/[^\d.]/g, ''));
              save(() => saveSetting(k, n));
            }}
          >
            <Field label={label} htmlFor={`set-${k}`}>
              <Input id={`set-${k}`} name="v" defaultValue={String(s[k] ?? '')} inputMode="decimal" />
            </Field>
            <Button size="sm" variant="outline" type="submit" disabled={pending}>
              Saqlash
            </Button>
          </form>
        ))}
        <Err error={error} />
      </div>
    </Card>
  );
}

function Rooms({ data }: { data: SettingsData }) {
  const { pending, error, save } = useSave();
  return (
    <Card>
      <CardTitle>Xonalar</CardTitle>
      <div className="flex flex-col gap-2 px-5 pb-5">
        {[...data.rooms, null].map((r) => (
          <form
            key={r?.id ?? 'new'}
            className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              save(() => saveRoom({ id: r?.id, name: v.name ?? '', is_active: r ? v.is_active === 'on' : true }));
            }}
          >
            <Input
              name="name"
              defaultValue={r?.name}
              placeholder={r ? undefined : 'Yangi xona nomi'}
              aria-label="Xona nomi"
              required
            />
            {r ? (
              <label className="flex items-center gap-1 text-xs">
                <input type="checkbox" name="is_active" defaultChecked={r.is_active} className="size-4" /> faol
              </label>
            ) : (
              <span />
            )}
            <Button size="sm" type="submit" variant={r ? 'outline' : 'primary'} disabled={pending}>
              {r ? 'Saqlash' : 'Qo‘shish'}
            </Button>
          </form>
        ))}
        <Err error={error} />
        <p className="text-xs text-subtle">Rejalar va dam olish kunlari — “Xona” sahifasida (ROP).</p>
      </div>
    </Card>
  );
}
