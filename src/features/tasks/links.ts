import { z } from 'zod';

/** The lead card opened from "Vazifalar": it goes back there, and "Keyingi" is the next call by time (U27). */
export function taskLeadHref(lead: string, due: string | Date): string {
  return `/lid/${lead}?${new URLSearchParams({ from: 'vazifalar', due: new Date(due).toISOString() })}`;
}

/** The place in the calls from the address; anything else than a date is ignored. */
export function dueCursor(raw: string | string[] | undefined): string | null {
  const r = z.iso.datetime({ offset: true }).safeParse(raw);
  return r.success ? r.data : null;
}
