import { LeadBoard, type SP } from '@/features/leads/board-page';

export const metadata = { title: 'Baza' };

export default function BazaPage({ searchParams }: { searchParams: Promise<SP> }) {
  return <LeadBoard searchParams={searchParams} pipeline="baza" />;
}
