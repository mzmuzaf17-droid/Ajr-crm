/**
 * Cookie that remembers a pinned (always open) sidebar; read on the server, so the first paint has no jump.
 * Without it the sidebar is a narrow icon rail that opens while the mouse is over it.
 */
export const SIDEBAR_COOKIE = 'ajr_sidebar';
export const SIDEBAR_PINNED = 'pin';
