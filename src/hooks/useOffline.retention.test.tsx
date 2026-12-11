import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), insert: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('@/lib/taskSubmission', () => ({ insertTaskIdempotent: mocks.insert }));
vi.mock('@/lib/mediaStorage', () => ({ uploadPendingPhotos: vi.fn(), TASK_PHOTOS_BUCKET: 'photos', PRODUCT_PHOTOS_BUCKET: 'products' }));
vi.mock('@/components/ui/use-toast', () => ({ toast: vi.fn() }));
import { useOffline } from './useOffline';

const key = 'visitapp_offline_data';
const task = { id: 'local-call', submissionId: 'sub-call', name: 'Ligação', taskType: 'ligacao', createdBy: 'user',
  responsible: 'Ana', client: 'Cliente', clientCode: '123', salesValue: 1500, salesType: 'ganho',
  startDate: '2026-12-10', endDate: '2026-12-10' };
const stored = () => JSON.parse(localStorage.getItem(key) ?? '{}');
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  localStorage.clear();
  localStorage.setItem(key, JSON.stringify({ tasks: [task], syncQueue: [{ id: 'q1', action: 'create', data: task, attempts: 0 }] }));
});

describe('Fila offline nunca descarta atividades comuns', () => {
  it('sincronização normal remove da fila apenas após sucesso', async () => {
    mocks.insert.mockResolvedValue({ task: { id: 'srv-1' }, reused: false });
    const hook = renderHook(() => useOffline(), { wrapper });
    await waitFor(() => expect(stored().syncQueue).toHaveLength(0));
    expect(mocks.insert).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  it('três falhas marcam erro, sobrevive ao recarregamento e nova tentativa não duplica', async () => {
    mocks.insert.mockRejectedValue(new Error('rede'));
    const hook = renderHook(() => useOffline(), { wrapper });
    await waitFor(() => expect(stored().syncQueue[0].attempts).toBe(1));
    await act(async () => { await hook.result.current.syncData(); });
    await act(async () => { await hook.result.current.syncData(); });
    const item = stored().syncQueue[0];
    expect(item.attempts).toBe(3);
    expect(item.syncError).toBe(true);
    expect(item.data).toEqual(task);
    expect(stored().tasks).toHaveLength(1);
    expect(hook.result.current.failedSync).toBe(1);
    hook.unmount();

    // Recarregar o aplicativo: dados continuam no dispositivo.
    mocks.insert.mockResolvedValue({ task: { id: 'srv-1' }, reused: true });
    const reloaded = renderHook(() => useOffline(), { wrapper });
    await waitFor(() => expect(stored().syncQueue).toHaveLength(0));
    expect(reloaded.result.current.failedSync).toBe(0);
    expect(mocks.insert.mock.calls.map(c => c[1])).toEqual(Array(4).fill('sub-call'));
    reloaded.unmount();
  });
});

describe('Lixeira do indicador offline', () => {
  it('não apaga pendências ou falhas', async () => {
    mocks.insert.mockRejectedValue(new Error('rede'));
    const hook = renderHook(() => useOffline(), { wrapper });
    await waitFor(() => expect(stored().syncQueue[0].attempts).toBe(1));
    act(() => { hook.result.current.clearOfflineData(); });
    expect(stored().syncQueue).toHaveLength(1);
    expect(stored().tasks).toHaveLength(1);
    hook.unmount();
  });

  it('limpa quando não há pendências', async () => {
    localStorage.setItem(key, JSON.stringify({ tasks: [], syncQueue: [] }));
    const hook = renderHook(() => useOffline(), { wrapper });
    act(() => { hook.result.current.clearOfflineData(); });
    expect(localStorage.getItem(key)).toBeNull();
    hook.unmount();
  });
});
