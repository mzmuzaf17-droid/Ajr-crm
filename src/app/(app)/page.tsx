import { redirect } from 'next/navigation';
import { homeFor, requireMe } from '@/lib/auth';

export default async function Home() {
  const me = await requireMe();
  redirect(homeFor(me.role));
}
