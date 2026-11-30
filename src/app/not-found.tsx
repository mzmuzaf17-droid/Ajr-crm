import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-2xl font-bold">Topilmadi</h1>
      <p className="text-subtle">Bu sahifa yo‘q yoki sizga yopiq.</p>
      <Link href="/" className="font-semibold text-primary-strong">
        Bosh sahifaga qaytish
      </Link>
    </main>
  );
}
