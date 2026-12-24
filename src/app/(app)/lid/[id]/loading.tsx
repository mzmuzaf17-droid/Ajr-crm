import { Bone } from '@/components/skeleton';

export default function Loading() {
  return (
    <div role="status" aria-label="Yuklanmoqda" className="kc flex min-h-dvh min-w-0 flex-col max-lg:overflow-x-clip">
      <span className="sr-only">Mijoz kartasi yuklanmoqda…</span>
      <div className="flex h-[74px] flex-none items-center gap-3 border-b border-line bg-k-panel px-3.5 min-[1231px]:h-16">
        <Bone className="h-10 flex-1 rounded-xl" />
      </div>
      <div className="flex min-w-0 flex-1 max-[700px]:flex-col">
        <div className="flex w-[max(272px,20%)] flex-none flex-col gap-4 border-line bg-k-panel p-[18px] max-[700px]:w-full min-[701px]:border-r">
          <Bone className="h-11 rounded-[10px]" />
          <Bone className="h-11 rounded-[10px]" />
          <Bone className="h-48 rounded-[10px] max-[700px]:hidden" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-4 bg-k-panel p-6">
          <Bone className="h-6 w-64 rounded-[10px]" />
          <Bone className="h-full min-h-60 flex-1 rounded-[14px]" />
          <Bone className="h-[104px] rounded-[14px]" />
        </div>
      </div>
    </div>
  );
}
