import { Bone } from '@/components/skeleton';

export default function Loading() {
  return (
    <div role="status" aria-label="Yuklanmoqda" className="flex min-w-0 flex-col gap-3">
      <span className="sr-only">Mijoz kartasi yuklanmoqda…</span>
      <div className="flex min-h-10 items-center justify-between gap-3 px-1">
        <Bone className="h-4 w-36" />
        <Bone className="h-8 w-28 shrink-0" />
      </div>
      <div className="grid min-w-0 items-start gap-3.5 xl:grid-cols-[minmax(18rem,380px)_minmax(0,1fr)]">
        <div className="contents xl:flex xl:flex-col xl:gap-3">
          <Bone className="order-1 h-[285px] rounded-2xl xl:order-none" />
          <Bone className="order-3 h-72 rounded-2xl xl:order-none" />
          <Bone className="order-4 h-20 rounded-2xl xl:order-none" />
        </div>
        <Bone className="order-2 h-[max(27rem,calc(100dvh-5rem))] rounded-2xl xl:order-none xl:h-[max(29rem,calc(100dvh-165px))]" />
      </div>
    </div>
  );
}
