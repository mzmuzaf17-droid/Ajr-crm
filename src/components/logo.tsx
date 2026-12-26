import Image from 'next/image';
import mark from './logo-mark.webp';
import full from './logo.webp';

/**
 * The AJR logo in gold, without its background: it always stands on the seed black of the sign-in page or the side
 * panel. The browser tab and the phone screen have the same logo on a black square (src/app/icon.png, apple-icon.png).
 */
export function LogoFull({ className }: { className?: string }) {
  return <Image src={full} alt="AJR" unoptimized loading="eager" className={className} />;
}

/** The same picture made small, for the side panel; the name stands beside it. */
export function LogoMark({ className }: { className?: string }) {
  return <Image src={mark} alt="" unoptimized loading="eager" className={className} />;
}
