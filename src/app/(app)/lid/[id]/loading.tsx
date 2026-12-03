import { Bone } from '@/components/skeleton';

export default function Loading() {
  return (
    <div role="status" aria-label="Yuklanmoqda" className="flex min-w-0 flex-col gap-2 max-lg:overflow-x-clip">
      <span className="sr-only">Mijoz kartasi yuklanmoqda…</span>
      <div className="flex min-h-8 items-center justify-between gap-3 px-1">
        <Bone className="h-4 w-36" />
        <Bone className="h-8 w-28 shrink-0" />
      </div>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3.5 lg:h-[max(24rem,calc(100dvh-131px))] lg:grid-cols-[minmax(16rem,31.5%)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <div className="contents lg:flex lg:min-h-0 lg:flex-col lg:gap-3 lg:overflow-hidden">
          <Bone className="order-1 h-[228px] shrink-0 rounded-2xl lg:order-none" />
          <Bone className="order-3 h-72 rounded-2xl lg:order-none" />
          <Bone className="order-4 h-20 rounded-2xl lg:order-none" />
        </div>
        <Bone className="order-2 h-[max(27rem,calc(100dvh-5rem))] rounded-2xl lg:order-none lg:h-auto" />
      </div>
    </div>
  );
}
