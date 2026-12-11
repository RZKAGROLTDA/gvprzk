import { describe, it, expect, beforeEach } from 'vitest';
import { saveOfflineProfile, readOfflineProfile, clearOfflineProfile, OFFLINE_PROFILE_KEY, OFFLINE_PROFILE_MAX_AGE_MS } from './offlineProfile';

const p = { id: 'p1', user_id: 'u1', name: 'Ana', role: 'consultant', filial_id: 'f1', filial_nome: 'Sinop', approval_status: 'approved' as const };

describe('offline minimal profile', () => {
  beforeEach(() => localStorage.clear());

  it('stores only the minimal fields, never tokens or e-mail', () => {
    saveOfflineProfile('u1', { ...p, email: 'a@b.c', access_token: 'x', refresh_token: 'y' } as never);
    const raw = localStorage.getItem(OFFLINE_PROFILE_KEY)!;
    expect(raw).not.toMatch(/token|a@b\.c/);
    expect(readOfflineProfile('u1')).toEqual(p);
  });
  it('is never given to another user', () => {
    saveOfflineProfile('u1', p);
    expect(readOfflineProfile('u2')).toBeNull();
    expect(readOfflineProfile(null)).toBeNull();
  });
  it('refuses a profile that belongs to someone else', () => {
    saveOfflineProfile('u2', p);
    expect(localStorage.getItem(OFFLINE_PROFILE_KEY)).toBeNull();
  });
  it('expires old records', () => {
    saveOfflineProfile('u1', p, 0);
    expect(readOfflineProfile('u1', OFFLINE_PROFILE_MAX_AGE_MS + 1)).toBeNull();
  });
  it('is cleared on sign-out and on user change', () => {
    saveOfflineProfile('u1', p);
    clearOfflineProfile('u1');
    expect(readOfflineProfile('u1')).toEqual(p);
    clearOfflineProfile('u2');
    expect(readOfflineProfile('u1')).toBeNull();
    saveOfflineProfile('u1', p);
    clearOfflineProfile();
    expect(readOfflineProfile('u1')).toBeNull();
  });
});
