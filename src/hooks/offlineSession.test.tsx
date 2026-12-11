import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({
  getSession: vi.fn(), refreshSession: vi.fn(), signOut: vi.fn(), from: vi.fn(),
  onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
  storage: { getItem: vi.fn() }, user: { id: 'u1' } as any,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getSession: h.getSession, refreshSession: h.refreshSession, onAuthStateChange: h.onAuthStateChange, storage: h.storage, storageKey: 'sb-key', signOut: vi.fn() },
    from: h.from,
  },
}));
vi.mock('@/hooks/useSecurityMonitor', () => ({ useSecurityMonitor: () => ({ monitorSuspiciousActivity: vi.fn() }) }));

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
const QUEUE = JSON.stringify({ tasks: [], syncQueue: [{ id: 'q1' }] });

describe('checkSessionHealth', () => {
  let useSessionSecurity: any;
  beforeEach(async () => {
    vi.resetModules();
    vi.doMock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, signOut: h.signOut }) }));
    ({ useSessionSecurity } = await import('./useSessionSecurity'));
    h.getSession.mockReset(); h.refreshSession.mockReset(); h.signOut.mockReset();
    localStorage.setItem('visitapp_offline_data', QUEUE);
  });
  afterEach(() => { setOnline(true); vi.useRealTimers(); });

  it('offline com atividade recente: não chama getSession, refresh nem signOut', async () => {
    setOnline(false);
    const { result } = renderHook(() => useSessionSecurity());
    result.current.resetInactivityTimer();
    expect(await result.current.checkSessionHealth()).toBe(true);
    expect(h.getSession).not.toHaveBeenCalled();
    expect(h.refreshSession).not.toHaveBeenCalled();
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it('offline após 30 min parado: logout por inatividade, fila intacta', async () => {
    setOnline(false);
    const { result } = renderHook(() => useSessionSecurity());
    result.current.resetInactivityTimer();
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 31 * 60 * 1000);
    expect(await result.current.checkSessionHealth()).toBe(false);
    expect(h.signOut).toHaveBeenCalledWith({ automatic: true });
    expect(h.getSession).not.toHaveBeenCalled();
    expect(localStorage.getItem('visitapp_offline_data')).toBe(QUEUE);
    vi.restoreAllMocks();
  });

  it('online com falha de rede: não encerra a sessão', async () => {
    setOnline(true);
    h.getSession.mockResolvedValue({ data: { session: null }, error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch' } });
    const { result } = renderHook(() => useSessionSecurity());
    result.current.resetInactivityTimer();
    expect(await result.current.checkSessionHealth()).toBe(true);
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it('online com refresh token inválido: signOut automático continua', async () => {
    setOnline(true);
    h.getSession.mockResolvedValue({ data: { session: { expires_at: Date.now() / 1000 + 60, access_token: 'a.b.c' } }, error: null });
    h.refreshSession.mockResolvedValue({ error: { name: 'AuthApiError', message: 'Invalid Refresh Token: Refresh Token Not Found' } });
    const { result } = renderHook(() => useSessionSecurity());
    result.current.resetInactivityTimer();
    expect(await result.current.checkSessionHealth()).toBe(false);
    expect(h.signOut).toHaveBeenCalledWith({ automatic: true });
  });
});

describe('useAuthProvider offline', () => {
  beforeEach(() => { vi.resetModules(); vi.doUnmock('@/hooks/useAuth'); h.getSession.mockReset(); h.storage.getItem.mockReset(); });
  afterEach(() => setOnline(true));

  it('com sessão guardada: libera na hora sem esperar a rede', async () => {
    setOnline(false);
    h.getSession.mockReturnValue(new Promise(() => {}));
    h.storage.getItem.mockResolvedValue(JSON.stringify({ user: { id: 'u1' }, refresh_token: 'r' }));
    const { useAuthProvider } = await import('./useAuth');
    const t = Date.now();
    const { result } = renderHook(() => useAuthProvider());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(Date.now() - t).toBeLessThan(1000);
    expect(result.current.user?.id).toBe('u1');
    expect(h.getSession).not.toHaveBeenCalled();
  });

  it('sem sessão guardada: libera na hora com sessão nula (vai ao login)', async () => {
    setOnline(false);
    h.getSession.mockReturnValue(new Promise(() => {}));
    h.storage.getItem.mockResolvedValue(null);
    const { useAuthProvider } = await import('./useAuth');
    const { result } = renderHook(() => useAuthProvider());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.session).toBeNull();
    expect(h.getSession).not.toHaveBeenCalled();
  });
});

describe('useUserRole', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doMock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: h.user }) }));
  });
  afterEach(() => setOnline(true));
  const wrap = (qc: QueryClient) => ({ children }: any) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const rolesReturning = (res: any) => h.from.mockReturnValue({ select: () => ({ eq: () => Promise.resolve(res) }) });

  it('falha de rede não fica guardada como none e é buscada de novo', async () => {
    setOnline(false);
    rolesReturning({ data: null, error: { message: 'TypeError: Failed to fetch' } });
    const { useUserRole } = await import('./useUserRole');
    const qc = new QueryClient();
    const { result } = renderHook(() => useUserRole(), { wrapper: wrap(qc) });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(qc.getQueryState(['user-role', 'u1'])?.status).toBe('error');
    setOnline(true);
    rolesReturning({ data: [{ role: 'admin' }], error: null });
    await qc.refetchQueries({ queryKey: ['user-role', 'u1'] });
    await waitFor(() => expect(result.current.isAdmin).toBe(true));
  });

  it('erro não de rede mantém comportamento atual (none)', async () => {
    rolesReturning({ data: null, error: { message: 'permission denied' } });
    const { useUserRole } = await import('./useUserRole');
    const qc = new QueryClient();
    const { result } = renderHook(() => useUserRole(), { wrapper: wrap(qc) });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(qc.getQueryState(['user-role', 'u1'])?.status).toBe('success');
    expect(result.current.role).toBe('none');
  });
});
