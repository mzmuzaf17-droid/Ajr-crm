'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Badge, Button, Card, Field, Input, Notice, Select, Textarea, cx } from '@/components/ui';
import { createSource, resetPassword, saveProduct, saveProfile, saveReason, saveRoom, saveSetting, saveScriptStep, saveTag, setPlan, updateSource } from '@/features/admin/actions';
import type { ActionResult } from '@/lib/action';
import { formatPhone } from '@/lib/phone';
import { money, when } from '@/lib/format';
import { ROLE_LABEL, SHIFT_LABEL } from '@/lib/labels';

export interface SettingsData {
  profiles: { id: string; full_name: string; phone_e164: string; role: keyof typeof ROLE_LABEL; room_id: string | null; shift: 'morning' | 'evening' | null; is_active: boolean; must_change_password: boolean; work_status: string }[];
  rooms: { id: string; name: string; manager_id: string | null; lead_cost: number; is_pilot: boolean; is_active: boolean }[];
  sources: { id: string; name: string; kind: string; public_key: string; room_id: string | null; is_active: boolean }[];
  products: { id: string; name: string; color: string; list_price: number; price_lead: number; price_standard: number; price_base: number; min_price: number; sort: number; is_active: boolean }[];
  reasons: { id: string; name: string; requires_note: boolean; sort: number; is_active: boolean }[];
  tags: { id: string; name: string; color: string; is_active: boolean }[];
  plans: { profile_id: string; full_name: string; room_name: string | null; month: string; orders_target: number | null; sum_target: number | null }[];
  months: string[];
  script: { id: string; title: string; body: string; sort: number; is_active: boolean }[];
  settings: Record<string, unknown>;
  audit: { created_at: Date; action: string; entity: string | null; meta: Record<string, unknown>; actor: string | null }[];
}

const TABS = [
  ['xodimlar', 'Xodimlar'],
  ['xonalar', 'Xonalar'],
  ['manbalar', 'Manbalar'],
  ['mahsulotlar', 'Mahsulotlar va narxlar'],
  ['sabablar', 'Rad sabablari'],
  ['teglar', 'Teglar'],
  ['rejalar', 'Rejalar'],
  ['skript', 'Skript'],
  ['jadval', 'Jadval'],
  ['audit', 'Audit jurnali'],
] as const;

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: 'danger' | 'success'; text: string } | null>(null);
  const act = <T,>(fn: () => Promise<ActionResult<T>>, ok?: (data: T | undefined) => string | void) => {
    setMsg(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) setMsg({ tone: 'danger', text: r.error });
      else {
        const text = ok?.(r.data);
        if (text) setMsg({ tone: 'success', text });
        router.refresh();
      }
    });
  };
  return { pending, msg, setMsg, act };
}

export function Settings({ data, tab }: { data: SettingsData; tab: string }) {
  return (
    <>
      <nav className="flex flex-wrap gap-1 border-b border-line" aria-label="Bo‘limlar">
        {TABS.map(([id, label]) => (
          <Link key={id} href={`/sozlamalar?bolim=${id}`} aria-current={tab === id ? 'page' : undefined} className={cx('-mb-px border-b-2 px-3 py-2 text-sm font-semibold', tab === id ? 'border-primary' : 'border-transparent text-subtle')}>
            {label}
          </Link>
        ))}
      </nav>
      {tab === 'xodimlar' && <Staff data={data} />}
      {tab === 'xonalar' && <Rooms data={data} />}
      {tab === 'manbalar' && <Sources data={data} />}
      {tab === 'mahsulotlar' && <Products data={data} />}
      {tab === 'sabablar' && <Reasons data={data} />}
      {tab === 'teglar' && <Tags data={data} />}
      {tab === 'rejalar' && <Plans data={data} />}
      {tab === 'skript' && <Script data={data} />}
      {tab === 'jadval' && <Schedule data={data} />}
      {tab === 'audit' && <Audit data={data} />}
    </>
  );
}

function Staff({ data }: { data: SettingsData }) {
  const { act, msg, pending } = useAct();
  const [edit, setEdit] = useState<SettingsData['profiles'][number] | 'new' | null>(null);
  const [secret, setSecret] = useState<{ name: string; password: string } | null>(null);
  const room = (id: string | null) => data.rooms.find((r) => r.id === id)?.name ?? '—';
  return (
    <div className="flex flex-col gap-3">
      {secret && (
        <Notice tone="warn">
          <b>{secret.name}</b> uchun vaqtinchalik parol (faqat hozir ko‘rinadi, nusxa oling):{' '}
          <code className="rounded bg-card px-2 py-0.5 font-mono text-base">{secret.password}</code>. Xodim birinchi kirganda o‘z parolini o‘rnatadi.
          <Button size="sm" variant="ghost" onClick={() => setSecret(null)}>
            Yashirish
          </Button>
        </Notice>
      )}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex justify-end">
        <Button onClick={() => setEdit('new')}>+ Xodim qo‘shish</Button>
      </div>
      {edit && (
        <ProfileForm
          data={data}
          initial={edit === 'new' ? null : edit}
          pending={pending}
          onCancel={() => setEdit(null)}
          onSave={(v) =>
            act(() => saveProfile(v), (d) => {
              setEdit(null);
              if (d?.password) setSecret({ name: v.full_name, password: d.password });
              return 'Saqlandi';
            })
          }
        />
      )}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-muted text-left text-xs text-subtle">
            <tr>
              {['Ism', 'Telefon', 'Rol', 'Xona', 'Smena', 'Holat', ''].map((h) => (
                <th key={h} className="px-3 py-2 font-semibold first:pl-5">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.profiles.map((p) => (
              <tr key={p.id} className={cx(!p.is_active && 'opacity-50')}>
                <td className="px-3 py-2 pl-5 font-semibold">{p.full_name}</td>
                <td className="px-3 py-2 whitespace-nowrap">{formatPhone(p.phone_e164)}</td>
                <td className="px-3 py-2">{ROLE_LABEL[p.role]}</td>
                <td className="px-3 py-2">{room(p.room_id)}</td>
                <td className="px-3 py-2">{p.shift ? SHIFT_LABEL[p.shift] : '—'}</td>
                <td className="px-3 py-2">
                  {!p.is_active ? <Badge className="bg-muted">Ishdan ketgan</Badge> : p.must_change_password ? <Badge className="bg-[#FEF3C7] text-[#92400E]">Parol almashtirilmagan</Badge> : <Badge className="bg-[#DCFCE7] text-[#166534]">Faol</Badge>}
                </td>
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  <Button size="sm" variant="ghost" onClick={() => setEdit(p)}>
                    Tahrirlash
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => act(() => resetPassword(p.id), (d) => (d?.password ? (setSecret({ name: p.full_name, password: d.password }), 'Parol tiklandi') : undefined))}
                  >
                    Parolni tiklash
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function ProfileForm({
  data,
  initial,
  pending,
  onSave,
  onCancel,
}: {
  data: SettingsData;
  initial: SettingsData['profiles'][number] | null;
  pending: boolean;
  onSave: (v: Parameters<typeof saveProfile>[0]) => void;
  onCancel: () => void;
}) {
  const [role, setRole] = useState(initial?.role ?? 'operator');
  return (
    <Card className="p-5">
      <form
        className="grid gap-3 md:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          onSave({
            id: initial?.id ?? null,
            full_name: String(f.get('full_name')),
            phone: String(f.get('phone')),
            role: role as 'operator',
            room_id: String(f.get('room_id') || '') || null,
            shift: role === 'operator' ? ((String(f.get('shift')) as 'morning') ?? 'morning') : null,
            is_active: f.get('is_active') === 'on',
          });
        }}
      >
        <Field label="Ism familiya" htmlFor="pf-name">
          <Input id="pf-name" name="full_name" defaultValue={initial?.full_name} required />
        </Field>
        <Field label="Telefon (login)" htmlFor="pf-phone">
          <Input id="pf-phone" name="phone" defaultValue={initial ? formatPhone(initial.phone_e164) : ''} required />
        </Field>
        <Field label="Rol" htmlFor="pf-role">
          <Select id="pf-role" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            {Object.entries(ROLE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Xona" htmlFor="pf-room" hint="Operator va ish boshqaruvchi uchun majburiy">
          <Select id="pf-room" name="room_id" defaultValue={initial?.room_id ?? ''}>
            <option value="">—</option>
            {data.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        {role === 'operator' && (
          <Field label="Smena" htmlFor="pf-shift">
            <Select id="pf-shift" name="shift" defaultValue={initial?.shift ?? 'morning'}>
              <option value="morning">{SHIFT_LABEL.morning}</option>
              <option value="evening">{SHIFT_LABEL.evening}</option>
            </Select>
          </Field>
        )}
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="is_active" defaultChecked={initial?.is_active ?? true} className="size-4" /> Faol (ishlayapti)
        </label>
        <div className="flex gap-2 md:col-span-3">
          <Button type="submit" disabled={pending}>
            {initial ? 'Saqlash' : 'Yaratish va parol berish'}
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Bekor qilish
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Rooms({ data }: { data: SettingsData }) {
  const { act, msg, pending } = useAct();
  const managers = data.profiles.filter((p) => p.role === 'manager' && p.is_active);
  const rows = [...data.rooms, null];
  return (
    <div className="flex flex-col gap-3">
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {rows.map((r) => (
        <Card key={r?.id ?? 'new'} className="p-4">
          <form
            className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto_auto_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              act(() => saveRoom({ id: r?.id ?? null, name: String(f.get('name')), manager_id: String(f.get('manager') || '') || null, is_pilot: f.get('pilot') === 'on', is_active: f.get('active') === 'on' }), () => 'Saqlandi');
            }}
          >
            <Field label={r ? 'Xona' : 'Yangi xona'}>
              <Input name="name" defaultValue={r?.name} required aria-label="Xona nomi" />
            </Field>
            <Field label="Ish boshqaruvchi">
              <Select name="manager" defaultValue={r?.manager_id ?? ''} aria-label="Ish boshqaruvchi">
                <option value="">—</option>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </Select>
            </Field>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input type="checkbox" name="pilot" defaultChecked={r?.is_pilot} className="size-4" /> Pilot
            </label>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input type="checkbox" name="active" defaultChecked={r?.is_active ?? true} className="size-4" /> Faol
            </label>
            <Button type="submit" disabled={pending}>
              {r ? 'Saqlash' : 'Qo‘shish'}
            </Button>
          </form>
          {r && <p className="mt-2 text-xs text-subtle">1 lid xarajati: {money(r.lead_cost)} (ish boshqaruvchi o‘z panelida o‘zgartiradi)</p>}
        </Card>
      ))}
    </div>
  );
}

function Sources({ data }: { data: SettingsData }) {
  const { act, msg, pending } = useAct();
  const [created, setCreated] = useState<{ url: string; token: string } | null>(null);
  const external = data.sources.filter((s) => s.kind === 'tilda' || s.kind === 'form_webhook');
  return (
    <div className="flex flex-col gap-3">
      {created && (
        <Notice tone="warn">
          <p className="mb-1 font-semibold">Webhook manzili va token (token faqat hozir ko‘rinadi):</p>
          <p>
            URL: <code className="font-mono break-all">{created.url}</code>
          </p>
          <p>
            Token (sarlavha <code>X-AJR-Token</code> yoki <code>?token=</code>): <code className="font-mono break-all">{created.token}</code>
          </p>
        </Notice>
      )}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <Card className="p-4">
        <form
          className="grid items-end gap-3 md:grid-cols-[2fr_1fr_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            act(() => createSource({ name: String(f.get('name')), kind: String(f.get('kind')) as 'tilda', room_id: String(f.get('room') || '') || null }), (d) => {
              if (d) setCreated(d);
              return 'Manba yaratildi';
            });
          }}
        >
          <Field label="Yangi manba nomi">
            <Input name="name" placeholder="Landing /toxir" required aria-label="Manba nomi" />
          </Field>
          <Field label="Turi">
            <Select name="kind" aria-label="Turi">
              <option value="tilda">Tilda forma</option>
              <option value="form_webhook">FB/IG forma (Zapier/Make)</option>
            </Select>
          </Field>
          <Field label="Xona">
            <Select name="room" aria-label="Xona">
              <option value="">Xonasiz</option>
              {data.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" disabled={pending}>
            Yaratish
          </Button>
        </form>
      </Card>
      <Card>
        <ul className="divide-y divide-line">
          {external.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <div className="min-w-56 flex-1">
                <b>{s.name}</b>
                <div className="font-mono text-xs break-all text-subtle">/api/inbound/{s.public_key}</div>
              </div>
              <Select
                aria-label="Xona"
                className="w-auto"
                defaultValue={s.room_id ?? ''}
                onChange={(e) => act(() => updateSource({ id: s.id, room_id: e.target.value || null, is_active: s.is_active }), () => 'Saqlandi')}
              >
                <option value="">Xonasiz</option>
                {data.rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" defaultChecked={s.is_active} onChange={(e) => act(() => updateSource({ id: s.id, room_id: s.room_id, is_active: e.target.checked }), () => 'Saqlandi')} /> Faol
              </label>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Products({ data }: { data: SettingsData }) {
  const { act, msg, pending } = useAct();
  const rows = [...data.products, null];
  const num = (f: FormData, k: string) => Number(String(f.get(k) ?? '').replace(/\D/g, '')) || 0;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-subtle">Narxlar 1 dona uchun. Operator qo‘lda “eng past narx”dan pastga tushira olmaydi. Asl narx faqat ma’lumot uchun.</p>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {rows.map((p) => (
        <Card key={p?.id ?? 'new'} className="p-4">
          <form
            className="grid items-end gap-2 md:grid-cols-[2fr_repeat(5,1fr)_70px_auto_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              act(
                () =>
                  saveProduct({
                    id: p?.id ?? null,
                    name: String(f.get('name')),
                    color: String(f.get('color')),
                    list_price: num(f, 'list'),
                    price_lead: num(f, 'lead'),
                    price_standard: num(f, 'standard'),
                    price_base: num(f, 'base'),
                    min_price: num(f, 'min'),
                    sort: num(f, 'sort'),
                    is_active: f.get('active') === 'on',
                  }),
                () => 'Saqlandi (audit jurnaliga yozildi)',
              );
            }}
          >
            <Field label={p ? 'Mahsulot' : 'Yangi mahsulot'}>
              <Input name="name" defaultValue={p?.name} required aria-label="Nomi" />
            </Field>
            {(
              [
                ['list', 'Asl narx', p?.list_price],
                ['lead', 'Lid narxi', p?.price_lead],
                ['standard', 'Standart', p?.price_standard],
                ['base', 'Baza narxi', p?.price_base],
                ['min', 'Eng past', p?.min_price],
              ] as const
            ).map(([k, label, v]) => (
              <Field key={k} label={label}>
                <Input name={k} inputMode="numeric" defaultValue={v ?? ''} required aria-label={label} />
              </Field>
            ))}
            <Field label="Tartib">
              <Input name="sort" inputMode="numeric" defaultValue={p?.sort ?? data.products.length + 1} aria-label="Tartib" />
            </Field>
            <input type="color" name="color" defaultValue={p?.color ?? '#6D4AFF'} aria-label="Rang" className="mb-1 h-10 w-12 rounded-lg border border-line" />
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-sm">
                <input type="checkbox" name="active" defaultChecked={p?.is_active ?? true} className="size-4" /> Faol
              </label>
              <Button type="submit" size="sm" disabled={pending}>
                Saqlash
              </Button>
            </div>
          </form>
        </Card>
      ))}
    </div>
  );
}

function Reasons({ data }: { data: SettingsData }) {
  const { act, msg, pending } = useAct();
  return (
    <div className="flex flex-col gap-2">
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {[...data.reasons, null].map((r) => (
        <form
          key={r?.id ?? 'new'}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card px-4 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            act(() => saveReason({ id: r?.id ?? null, name: String(f.get('name')), requires_note: f.get('note') === 'on', sort: Number(f.get('sort')) || 0, is_active: f.get('active') === 'on' }), () => 'Saqlandi');
          }}
        >
          <Input name="sort" defaultValue={r?.sort ?? data.reasons.length + 1} className="w-16" aria-label="Tartib" />
          <Input name="name" defaultValue={r?.name} placeholder="Yangi sabab" className="min-w-64 flex-1" required aria-label="Sabab" />
          <label className="flex items-center gap-1 text-sm">
            <input type="checkbox" name="note" defaultChecked={r?.requires_note} className="size-4" /> Matn majburiy
          </label>
          <label className="flex items-center gap-1 text-sm">
            <input type="checkbox" name="active" defaultChecked={r?.is_active ?? true} className="size-4" /> Faol
          </label>
          <Button type="submit" size="sm" disabled={pending}>
            {r ? 'Saqlash' : 'Qo‘shish'}
          </Button>
        </form>
      ))}
    </div>
  );
}

/** Call script (S22, AC-140): operators read it in the lead card. */
function Script({ data }: { data: SettingsData }) {
  const { act, msg, pending } = useAct();
  return (
    <div className="flex flex-col gap-2">
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <p className="text-sm text-subtle">Operator lid kartochkasida “Qo‘ng‘iroq skripti”ni ochib, bosqichlarni tartib bilan o‘qiydi.</p>
      {[...data.script, null].map((st) => (
        <form
          key={st?.id ?? 'new'}
          className="flex flex-col gap-2 rounded-2xl border border-line bg-card px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            act(
              () =>
                saveScriptStep({
                  id: st?.id ?? null,
                  title: String(f.get('title')),
                  body: String(f.get('body') ?? ''),
                  sort: Number(f.get('sort')) || 0,
                  is_active: f.get('active') === 'on',
                }),
              () => 'Saqlandi',
            );
            if (!st) e.currentTarget.reset();
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Input name="sort" defaultValue={st?.sort ?? data.script.length + 1} className="w-16" aria-label="Tartib" />
            <Input name="title" defaultValue={st?.title} placeholder="Yangi bosqich, masalan: Salomlashish" className="min-w-64 flex-1" maxLength={120} required aria-label="Bosqich nomi" />
            <label className="flex items-center gap-1 text-sm">
              <input type="checkbox" name="active" defaultChecked={st?.is_active ?? true} className="size-4" /> Faol
            </label>
            <Button type="submit" size="sm" disabled={pending}>
              {st ? 'Saqlash' : 'Qo‘shish'}
            </Button>
          </div>
          <Textarea name="body" defaultValue={st?.body} placeholder="Operator nima deydi (ixtiyoriy)" maxLength={2000} aria-label="Bosqich matni" />
        </form>
      ))}
    </div>
  );
}

/** Monthly plans (S21, AC-130): confirmed orders and money per operator. */
function Plans({ data }: { data: SettingsData }) {
  const { act, msg, pending } = useAct();
  const [month, setMonth] = useState(data.months[0]!);
  const rows = data.plans.filter((p) => p.month === month);
  return (
    <div className="flex flex-col gap-2">
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex items-center gap-2">
        <label htmlFor="plan-month" className="text-sm font-semibold">
          Oy
        </label>
        <Select id="plan-month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44">
          {data.months.map((m) => (
            <option key={m} value={m}>
              {m.slice(0, 7)}
            </option>
          ))}
        </Select>
        <p className="text-sm text-subtle">Reja tasdiqlangan buyurtmalar bo‘yicha hisoblanadi. Ish kunlari: dushanba–shanba.</p>
      </div>
      {rows.map((p) => (
        <form
          key={`${p.profile_id}-${month}`}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card px-4 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            act(() => setPlan({ profileId: p.profile_id, month, orders: Number(f.get('orders')) || 0, sum: Number(String(f.get('sum')).replace(/\D/g, '')) || 0 }), () => 'Saqlandi');
          }}
        >
          <span className="min-w-48 flex-1 font-semibold">
            {p.full_name} <span className="text-xs font-normal text-subtle">{p.room_name ?? ''}</span>
          </span>
          <label className="flex items-center gap-1 text-sm">
            Buyurtma
            <Input name="orders" type="number" min={0} defaultValue={p.orders_target ?? ''} className="w-24" aria-label={`${p.full_name}: buyurtma rejasi`} />
          </label>
          <label className="flex items-center gap-1 text-sm">
            Summa, so‘m
            <Input name="sum" inputMode="numeric" defaultValue={p.sum_target ?? ''} className="w-40" aria-label={`${p.full_name}: summa rejasi`} />
          </label>
          <Button type="submit" size="sm" disabled={pending}>
            Saqlash
          </Button>
        </form>
      ))}
    </div>
  );
}

/** Lead tags (S18, AC-105): operators pick from this list in the lead card. */
function Tags({ data }: { data: SettingsData }) {
  const { act, msg, pending } = useAct();
  return (
    <div className="flex flex-col gap-2">
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <p className="text-sm text-subtle">Operator lid kartochkasida shu ro‘yxatdan teg tanlaydi. Nofaol teg yangi lidlarga qo‘yilmaydi, eski lidlarda qoladi.</p>
      {[...data.tags, null].map((t) => (
        <form
          key={t?.id ?? 'new'}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card px-4 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            act(
              () => saveTag({ id: t?.id ?? null, name: String(f.get('name')), color: String(f.get('color')), is_active: f.get('active') === 'on' }),
              () => 'Saqlandi',
            );
            if (!t) e.currentTarget.reset();
          }}
        >
          <input type="color" name="color" defaultValue={t?.color ?? '#7C3AED'} className="h-9 w-10 cursor-pointer rounded-lg border border-line bg-card" aria-label="Rang" />
          <Input name="name" defaultValue={t?.name} placeholder="Yangi teg, masalan: VIP" className="min-w-64 flex-1" maxLength={40} required aria-label="Teg nomi" />
          <label className="flex items-center gap-1 text-sm">
            <input type="checkbox" name="active" defaultChecked={t?.is_active ?? true} className="size-4" /> Faol
          </label>
          <Button type="submit" size="sm" disabled={pending}>
            {t ? 'Saqlash' : 'Qo‘shish'}
          </Button>
        </form>
      ))}
    </div>
  );
}

function Schedule({ data }: { data: SettingsData }) {
  const { act, msg, pending } = useAct();
  const s = data.settings as {
    no_answer_schedule: string[];
    no_answer_max_days: number;
    callback_overdue_days: number;
    ord_pattern: string;
    shifts: Record<string, { start: string; end: string }>;
  };
  return (
    <Card className="p-5">
      {msg && (
        <div className="mb-3">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}
      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const shifts = {
            morning: { start: String(f.get('ms')), end: String(f.get('me')) },
            evening: { start: String(f.get('es')), end: String(f.get('ee')) },
            all: { start: String(f.get('ms')) < String(f.get('es')) ? String(f.get('ms')) : String(f.get('es')), end: String(f.get('me')) > String(f.get('ee')) ? String(f.get('me')) : String(f.get('ee')) },
          };
          act(async () => {
            for (const [k, v] of [
              ['no_answer_schedule', String(f.get('schedule')).split(',').map((x) => x.trim()).filter(Boolean)],
              ['no_answer_max_days', Number(f.get('max'))],
              ['callback_overdue_days', Number(f.get('overdue'))],
              ['ord_pattern', String(f.get('ord'))],
              ['shifts', shifts],
            ] as const) {
              const r = await saveSetting(k, v);
              if (!r.ok) return r;
            }
            return { ok: true as const };
          }, () => 'Saqlandi');
        }}
      >
        <Field label="Ko‘tarmadi jadvali" hint="vergul bilan: 15m, 1h, 3h, next_day_10:00, daily_10:00">
          <Input name="schedule" defaultValue={s.no_answer_schedule.join(', ')} />
        </Field>
        <Field label="Necha kundan keyin avtomatik “Bog‘lanib bo‘lmadi”">
          <Input name="max" type="number" min={1} max={30} defaultValue={s.no_answer_max_days} />
        </Field>
        <Field label="Qayta qo‘ng‘iroq necha kun kechiksa rahbarga signal">
          <Input name="overdue" type="number" min={1} max={30} defaultValue={s.callback_overdue_days} />
        </Field>
        <Field label="ORD raqami andozasi (regex)">
          <Input name="ord" defaultValue={s.ord_pattern} />
        </Field>
        <Field label="1-smena">
          <div className="flex gap-2">
            <Input name="ms" type="time" defaultValue={s.shifts.morning?.start} aria-label="1-smena boshlanishi" />
            <Input name="me" type="time" defaultValue={s.shifts.morning?.end} aria-label="1-smena tugashi" />
          </div>
        </Field>
        <Field label="2-smena">
          <div className="flex gap-2">
            <Input name="es" type="time" defaultValue={s.shifts.evening?.start} aria-label="2-smena boshlanishi" />
            <Input name="ee" type="time" defaultValue={s.shifts.evening?.end} aria-label="2-smena tugashi" />
          </div>
        </Field>
        <div className="md:col-span-2">
          <Button type="submit" disabled={pending}>
            Saqlash
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Audit({ data }: { data: SettingsData }) {
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-muted text-left text-xs text-subtle">
          <tr>
            {['Vaqt', 'Kim', 'Amal', 'Obyekt', 'Tafsilot'].map((h) => (
              <th key={h} className="px-3 py-2 font-semibold first:pl-5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {data.audit.map((a, i) => (
            <tr key={i}>
              <td className="px-3 py-2 pl-5 whitespace-nowrap">{when(a.created_at)}</td>
              <td className="px-3 py-2">{a.actor ?? 'tizim'}</td>
              <td className="px-3 py-2">{a.action}</td>
              <td className="px-3 py-2">{a.entity}</td>
              <td className="max-w-96 truncate px-3 py-2 font-mono text-xs text-subtle">{JSON.stringify(a.meta)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
