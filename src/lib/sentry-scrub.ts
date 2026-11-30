/** Sentry gets technical errors only (Q-13): no phones, names, cookies, request bodies or health answers. */
const PHONE = /(\+?998[\s-]?)?\(?\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/g;

export function scrubText(s: string | undefined): string | undefined {
  return s?.replace(PHONE, '[phone]');
}

export function scrubEvent<T>(input: T): T {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const event = input as any;
  delete event.user;
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    delete event.request.query_string;
    if (event.request.headers) {
      for (const h of Object.keys(event.request.headers)) {
        if (/cookie|authorization|x-ajr-token/i.test(h)) delete event.request.headers[h];
      }
    }
  }
  if (typeof event.message === 'string') event.message = scrubText(event.message);
  for (const ex of event.exception?.values ?? []) ex.value = scrubText(ex.value);
  for (const b of event.breadcrumbs ?? []) {
    b.message = scrubText(b.message);
    delete b.data;
  }
  return event as T;
}
