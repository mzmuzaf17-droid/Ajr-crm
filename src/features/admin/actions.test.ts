import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signSession } from '@/lib/auth/token';

// Spec 9.8 / AC-63: every settings action needs the two-step login, not only the settings page.
const state = vi.hoisted(() => ({ token: '' }));
const asUser = vi.hoisted(() => vi.fn());

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: state.token }) }),
  headers: async () => new Headers(),
}));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('@/lib/db', () => ({
  isDemo: false,
  asUser,
  asService: vi.fn(),
  toAppError: (e: unknown) => e,
}));

const admin = {
  id: '00000000-0000-0000-0000-000000000001',
  full_name: 'Admin',
  role: 'admin',
  room_id: null,
  room_name: null,
  shift: null,
  work_status: 'working',
  theme: 'system',
  must_change_password: false,
};

const actions = await import('./actions');

describe('admin settings actions require the second login step (AC-63)', () => {
  beforeEach(async () => {
    asUser.mockReset();
    asUser.mockResolvedValue([{ me: admin, mfa: true, valid: true }]);
    state.token = await signSession(admin.id, 1); // password only, no TOTP code yet
  });

  const calls: [string, () => Promise<unknown>][] = [
    [
      'saveProfile',
      () =>
        actions.saveProfile({
          id: null,
          full_name: 'Test',
          phone: '901234567',
          role: 'admin',
          room_id: null,
          shift: null,
          is_active: true,
        }),
    ],
    ['resetPassword', () => actions.resetPassword(admin.id)],
    ['saveRoom', () => actions.saveRoom({ id: null, name: 'X', manager_id: null, is_pilot: false, is_active: true })],
    ['createSource', () => actions.createSource({ name: 'X', kind: 'tilda', room_id: null })],
    ['updateSource', () => actions.updateSource({ id: admin.id, room_id: null, is_active: false })],
    [
      'saveProduct',
      () =>
        actions.saveProduct({
          id: null,
          name: 'X',
          color: '#000000',
          list_price: 1,
          price_lead: 1,
          price_standard: 1,
          price_base: 1,
          min_price: 1,
          sort: 1,
          is_active: true,
        }),
    ],
    ['setPlan', () => actions.setPlan({ profileId: admin.id, month: '2026-12-01', orders: 10, sum: 1000 })],
    ['saveScriptStep', () => actions.saveScriptStep({ id: null, title: 'Salom', body: '', sort: 1, is_active: true })],
    ['saveTag', () => actions.saveTag({ id: null, name: 'VIP', color: '#7C3AED', is_active: true })],
    ['saveReason', () => actions.saveReason({ id: null, name: 'X', requires_note: false, sort: 1, is_active: true })],
    ['saveSetting', () => actions.saveSetting('k', 1)],
  ];

  it.each(calls)('%s stops at the code step', async (_, call) => {
    await expect(call()).rejects.toThrow('REDIRECT /kirish/kod');
    expect(asUser).toHaveBeenCalledTimes(1); // only the session lookup, nothing written
  });

  it('a session ended by a password change is sent to the login page', async () => {
    asUser.mockResolvedValue([{ me: admin, mfa: true, valid: false }]);
    await expect(actions.saveSetting('shifts', {})).rejects.toThrow('REDIRECT /kirish');
    expect(asUser).toHaveBeenCalledTimes(1);
  });

  it('every exported action is covered', () => {
    const exported = Object.keys(actions).filter((k) => typeof (actions as Record<string, unknown>)[k] === 'function');
    expect(exported.sort()).toEqual(calls.map(([n]) => n).sort());
  });
});
