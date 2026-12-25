import { AlertIcon } from './card/icons';

/** B4.3: this client sent back 3 orders or more. Only advice: the order can still be placed. */
export function PrepayAdvice({ returns }: { returns: number }) {
  return (
    <div
      role="note"
      aria-label="Oldindan to‘lov"
      className="flex items-start gap-2 rounded-xl bg-warning-soft px-[13px] py-[9px] leading-[1.4] text-warning-strong"
    >
      <span className="flex pt-px">
        <AlertIcon size={16} />
      </span>
      <span className="min-w-0">
        <b className="font-semibold">{returns} ta buyurtmasi qaytgan.</b> Oldindan to‘lov oling.
      </span>
    </div>
  );
}
