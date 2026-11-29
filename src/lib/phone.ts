/** Phone rules (spec 6.8): accept common Uzbek formats, store E.164 +998XXXXXXXXX. Mirrors public.normalize_phone. */
export function normalizePhone(raw: string | null | undefined): string | null {
  const d = (raw ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('998')) return `+${d}`;
  if (d.length === 9) return `+998${d}`;
  if (d.length === 13 && d.startsWith('0998')) return `+${d.slice(1)}`;
  return null;
}

/** +998 90 123 45 67 */
export function formatPhone(e164: string): string {
  const d = e164.replace(/\D/g, '');
  if (d.length !== 12) return e164;
  return `+${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10, 12)}`;
}

/** +998 90 *** 45 67 */
export function maskPhone(e164: string): string {
  const d = e164.replace(/\D/g, '');
  if (d.length !== 12) return 'Noto‘g‘ri raqam';
  return `+${d.slice(0, 3)} ${d.slice(3, 5)} *** ${d.slice(8, 10)} ${d.slice(10, 12)}`;
}
