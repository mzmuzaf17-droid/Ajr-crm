import Link from 'next/link';
import { Card, Input, LinkButton, PageHeader, Select, buttonClass, cx } from '@/components/ui';
import { filterQuery, filterSql, parseFilter } from '@/features/leads/filters';
import { StageChip } from '@/features/leads/lead-chip';
import { PresetChips } from '@/features/leads/preset-chips';
import { DateField } from '@/components/date-field';
import type { LeadRow } from '@/features/leads/types';
import { db, requireMe } from '@/lib/auth';
import { money, when } from '@/lib/format';
import { LOST_LABEL, STAGE_LABEL, STAGES } from '@/lib/labels';

export const metadata = { title: 'Barcha lidlar' };
const PAGE = 50;

export default async function AllLeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireMe(['manager', 'director', 'admin']);
  const sp = await searchParams;
  const f = parseFilter(sp);
  const page = Math.max(1, Number(sp.sahifa ?? 1) || 1);
  const { where, params } = filterSql(f);

  const data = await db(me, async (tx) => {
    const rows = await tx.q<LeadRow>(`select v.* from public.v_leads v ${where} order by v.created_at desc limit ${PAGE} offset ${(page - 1) * PAGE}`, params);
    const [totals] = await tx.q<{ n: number; ordered: number; sum: number }>(
      `select count(*)::int as n, count(*) filter (where v.order_review = 'confirmed')::int as ordered,
              coalesce(sum(v.order_total) filter (where v.order_review = 'confirmed'), 0)::bigint as sum
       from public.leads v ${where}`,
      params,
    );
    const sources = await tx.q<{ id: string; name: string }>('select id, name from public.sources order by name');
    const operators = await tx.q<{ id: string; full_name: string }>(`select id, full_name from public.profiles where role = 'operator' order by full_name`);
    const rooms = await tx.q<{ id: string; name: string }>('select id, name from public.rooms order by name');
    return { rows, totals: totals!, sources, operators, rooms };
  });
  const pages = Math.max(1, Math.ceil(data.totals.n / PAGE));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Barcha lidlar"
        subtitle={me.role === 'manager' ? `${me.room_name} · faqat o‘z xonangiz` : 'Hamma xonalar'}
        actions={
          me.role === 'admin' ? (
            <a className={buttonClass('outline')} href={`/api/export?${filterQuery(f)}`}>
              CSV eksport
            </a>
          ) : undefined
        }
      />
      <Card className="flex flex-col gap-3 p-4">
        <PresetChips path="/lidlar" filter={f} />
        <form className="grid gap-3 md:grid-cols-4 xl:grid-cols-8" action="/lidlar">
          {f.state && <input type="hidden" name="holat" value={f.state} />}
          {f.period && <input type="hidden" name="davr" value={f.period} />}
          <Input name="q" defaultValue={f.q ?? ''} placeholder="Ism yoki telefon" aria-label="Qidiruv" className="xl:col-span-2" />
          <Select name="etap" defaultValue={f.stage ?? ''} aria-label="Etap">
            <option value="">Barcha etaplar</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABEL[s]}
              </option>
            ))}
          </Select>
          <Select name="manba" defaultValue={f.source ?? ''} aria-label="Manba">
            <option value="">Barcha manbalar</option>
            {data.sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select name="operator" defaultValue={f.operator ?? ''} aria-label="Operator">
            <option value="">Barcha operatorlar</option>
            <option value="none">Biriktirilmagan</option>
            {data.operators.map((o) => (
              <option key={o.id} value={o.id}>
                {o.full_name}
              </option>
            ))}
          </Select>
          {me.role !== 'manager' && (
            <Select name="xona" defaultValue={f.room ?? ''} aria-label="Xona">
              <option value="">Barcha xonalar</option>
              {data.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          )}
          <DateField name="dan" value={f.from ?? ''} aria-label="Sanadan" placeholder="Sanadan" />
          <DateField name="gacha" value={f.to ?? ''} aria-label="Sanagacha" placeholder="Sanagacha" />
          <div className="flex gap-2 md:col-span-4 xl:col-span-8">
            <button type="submit" className={buttonClass('primary')}>
              Filtrlash
            </button>
            <LinkButton href="/lidlar" variant="ghost">
              Tozalash
            </LinkButton>
          </div>
        </form>
      </Card>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap gap-x-6 gap-y-1 px-5 py-3 text-sm">
          <span>
            Jami: <b data-testid="total">{data.totals.n}</b>
          </span>
          <span>
            Tasdiqlangan buyurtma: <b>{data.totals.ordered}</b>
          </span>
          <span>
            Summa: <b>{money(data.totals.sum)}</b>
          </span>
          <span className="text-subtle">(butun filtr bo‘yicha)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-sm">
            <thead className="bg-muted text-left text-xs text-subtle">
              <tr>
                <th className="px-5 py-2 font-semibold">Mijoz</th>
                <th className="px-3 py-2 font-semibold">Telefon</th>
                <th className="px-3 py-2 font-semibold">Etap</th>
                <th className="px-3 py-2 font-semibold">Operator</th>
                <th className="px-3 py-2 font-semibold">Xona</th>
                <th className="px-3 py-2 font-semibold">Manba</th>
                <th className="px-3 py-2 font-semibold">Summa</th>
                <th className="px-3 py-2 font-semibold">Keldi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.rows.map((l) => (
                <tr key={l.id} className={cx('hover:bg-muted', l.is_red && 'bg-[#FEF2F2] dark:bg-[#3b1111]')}>
                  <td className="px-5 py-2.5">
                    <Link href={`/lid/${l.id}`} className="font-semibold hover:underline">
                      {l.full_name ?? 'Ismsiz'}
                    </Link>
                    {l.is_returning && <span className="ml-2 rounded-full bg-[#FEF3C7] px-1.5 text-[11px] font-semibold text-[#92400E]">eski</span>}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-subtle">{l.phone_masked}</td>
                  <td className="px-3 py-2.5">
                    <StageChip stage={l.stage} lostLabel={l.lost_kind ? LOST_LABEL[l.lost_kind] : l.order_review === 'pending' ? 'tasdiq kutmoqda' : null} />
                  </td>
                  <td className="px-3 py-2.5">{l.assignee_name ?? '—'}</td>
                  <td className="px-3 py-2.5">{l.room_name ?? 'xonasiz'}</td>
                  <td className="px-3 py-2.5 text-subtle">{l.source_name ?? '—'}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{l.order_total ? money(l.order_total) : '—'}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-subtle">{when(l.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-line px-5 py-3 text-sm">
          {page > 1 && (
            <Link className="font-semibold text-primary-strong" href={`/lidlar?${filterQuery(f, { sahifa: String(page - 1) })}`}>
              ‹ Oldingi
            </Link>
          )}
          <span className="text-subtle">
            {page} / {pages}
          </span>
          {page < pages && (
            <Link className="font-semibold text-primary-strong" href={`/lidlar?${filterQuery(f, { sahifa: String(page + 1) })}`}>
              Keyingi ›
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
}
