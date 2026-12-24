/** The address of another page of the CRM behind a link, or null: other sites, files, `tel:` and this same page. */
export function pageHref(href: string, here: string): string | null {
  let to: URL;
  const from = new URL(here);
  try {
    to = new URL(href, from);
  } catch {
    return null;
  }
  if (to.origin !== from.origin || to.pathname.startsWith('/api/')) return null;
  if (to.pathname === from.pathname && to.search === from.search) return null;
  return to.pathname + to.search;
}
