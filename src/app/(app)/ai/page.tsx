import { Sparkles } from 'lucide-react';
import { Card, PageHeader } from '@/components/ui';
import { requireMe } from '@/lib/auth';

export const metadata = { title: 'AI agent' };

const PLANNED = [
  [
    'Ma’lumotga savol',
    '“Bu hafta qaysi mahsulot yaxshi sotildi?” — javob raqamlar bilan. Mijozning ismi va telefoni AI’ga yuborilmaydi.',
  ],
  ['Keyingi qadam va skript', 'Lid uchun nima deyish kerakligi: mahsulot va mijoz e’tiroziga qarab tayyor gaplar.'],
  ['Kunlik xulosa', 'Kun oxirida: nima qilindi, nima kechikdi, ertaga nimadan boshlash kerak.'],
];

export default async function AiPage() {
  await requireMe();
  return (
    <>
      <PageHeader title="AI agent" subtitle="Keyingi bosqichda qo‘shiladi (ERP E6)" />
      <Card className="flex flex-col gap-4 p-6">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <Sparkles className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="font-bold">Rejadagi imkoniyatlar</h2>
            <p className="text-sm text-subtle">CRM to‘liq ishga tushgandan keyin shu tartibda quriladi.</p>
          </div>
        </div>
        <ol className="flex flex-col gap-3">
          {PLANNED.map(([t, d], i) => (
            <li key={t} className="rounded-2xl border border-line bg-muted p-4">
              <div className="font-semibold">
                {i + 1}. {t}
              </div>
              <div className="text-sm text-subtle">{d}</div>
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}
