import Image from 'next/image';
import letters from './logo-letters.webp';
import full from './logo.webp';

/** The AJR logo in gold, without its background: it always stands on the seed black of the sign-in page. */
export function LogoFull() {
  return <Image src={full} alt="AJR" unoptimized loading="eager" />;
}

/** Only its letters: the whole picture cannot be read at the size of the side panel. The browser tab has the J alone. */
export function LogoLetters({ className }: { className?: string }) {
  return <Image src={letters} alt="AJR" unoptimized loading="eager" className={className} />;
}
