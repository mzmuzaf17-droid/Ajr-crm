import { Bone } from '@/components/skeleton';

export default function Loading() {
  return (
    <div role="status" aria-label="Yuklanmoqda" className="flex min-w-0 flex-col gap-2.5 max-lg:overflow-x-clip">
      <span className="sr-only">Mijoz kartasi yuklanmoqda…</span>
      <Bone className="h-[114px] rounded-[28px] lg:h-[58px]" />
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 lg:h-[max(24rem,calc(100dvh-88px))] lg:grid-cols-[minmax(17.5rem,20%)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <Bone className="h-[216px] rounded-card lg:h-auto" />
        <Bone className="h-[max(27rem,calc(100dvh-5rem))] rounded-card lg:h-auto" />
      </div>
    </div>
  );
}
