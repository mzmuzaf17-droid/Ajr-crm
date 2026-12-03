import { LeadBoard, type SP } from '@/features/leads/board-page';

export const metadata = { title: 'Lidlar' };

export default function LeadsPage({ searchParams }: { searchParams: Promise<SP> }) {
  return <LeadBoard searchParams={searchParams} pipeline="lidlar" />;
}
