/** Address of a person's photo; it changes with every new photo, so the browser may keep the old one for good. */
export const photoSrc = (id: string, at: Date | null | undefined): string | null =>
  at ? `/api/rasm/${id}?v=${at.getTime()}` : null;
