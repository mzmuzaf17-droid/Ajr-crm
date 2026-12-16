import Link from 'next/link';
import { PageHeader } from '@/components/ui';
import { ImportForm } from '@/features/excel/import-form';
import { requirePerm } from '@/lib/auth';

export const metadata = { title: 'Excel import' };

export default async function ImportPage() {
  await requirePerm('import', ['rop', 'admin']);
  return (
    <>
      <PageHeader
        title="Excel import"
        subtitle={
          <>
            <Link href="/lidlar" className="hover:text-fg">
              Lidlar
            </Link>{' '}
            / Excel’dan lid qo‘shish
          </>
        }
      />
      <ImportForm />
    </>
  );
}
