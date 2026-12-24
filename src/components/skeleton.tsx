import { cx } from './ui';

/** Grey placeholder block while a page loads (no spinner; respects reduced motion). */
export function Bone({ className }: { className?: string }) {
  return <div aria-hidden className={cx('animate-pulse rounded-lg bg-muted motion-reduce:animate-none', className)} />;
}

export function PageSkeleton({ variant = 'cards' }: { variant?: 'cards' | 'board' | 'card' }) {
  return (
    <div role="status" aria-label="Yuklanmoqda" className="flex flex-col gap-5">
      <span className="sr-only">Yuklanmoqda…</span>
      {/* A board has its tools in the top row: its lanes start where the real ones do. */}
      {variant !== 'board' && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-2">
            <Bone className="h-6 w-48" />
            <Bone className="h-4 w-72 max-w-[60vw]" />
          </div>
          <Bone className="hidden h-10 w-44 rounded-xl sm:block" />
        </div>
      )}
      {variant === 'board' && (
        <div className="flex gap-2.5 overflow-hidden">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex h-[calc(100dvh-6.5rem)] w-[236px] shrink-0 flex-col gap-2 rounded-[18px] bg-lane p-2 max-md:w-full">
              <Bone className="h-5 w-32" />
              {Array.from({ length: 3 }, (_, j) => (
                <Bone key={j} className="h-[122px] rounded-[14px]" />
              ))}
            </div>
          ))}
        </div>
      )}
      {variant === 'card' && (
        <div className="grid gap-3.5 lg:grid-cols-[380px_minmax(0,1fr)]">
          <div className="flex flex-col gap-3">
            <Bone className="h-64 rounded-2xl" />
            <Bone className="h-72 rounded-2xl" />
          </div>
          <Bone className="h-[560px] rounded-2xl" />
        </div>
      )}
      {variant === 'cards' && (
        <>
          <Bone className="h-48 rounded-2xl" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Bone key={i} className="h-24 rounded-2xl" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Bone className="h-72 rounded-2xl lg:col-span-2" />
            <Bone className="h-72 rounded-2xl" />
          </div>
        </>
      )}
    </div>
  );
}
