import Image from 'next/image';
import mark from './logo-mark.webp';
import full from './logo.webp';
import { cx } from './ui';

/**
 * The AJR logo in gold, without its background: it always stands on the dark stage of the sign-in page or on its own dark
 * tile. The browser tab and the phone screen have the same logo on a black square (src/app/icon.png, apple-icon.png).
 */
export function LogoFull({ className }: { className?: string }) {
  return <Image src={full} alt="AJR" unoptimized loading="eager" className={className} />;
}

/** The same picture made small on its own dark tile, for the side panel; the name stands beside it. */
export function LogoTile({ className }: { className?: string }) {
  return (
    <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-xl bg-(--brand-tile)', className)}>
      <Image src={mark} alt="" unoptimized loading="eager" className="h-auto w-9" />
    </span>
  );
}
