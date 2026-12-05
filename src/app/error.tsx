'use client';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-bold">Xatolik yuz berdi</h1>
      <p className="text-subtle">Internet bilan aloqani tekshiring va qayta urinib ko‘ring.</p>
      <button type="button" onClick={reset} className="rounded-xl bg-primary px-4 py-2 font-semibold text-primary-fg">
        Qayta urinish
      </button>
    </main>
  );
}
