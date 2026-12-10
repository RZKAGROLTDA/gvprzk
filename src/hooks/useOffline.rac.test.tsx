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
const task = { id: 'local-task', submissionId: 'submission-original', name: 'Visita', createdBy: 'user',
  clientCode: 'cliente-real', racOpportunityIds: ['pop-1', 'checklist-2'], startDate: '2026-12-10', endDate: '2026-12-10' };
const pending = () => JSON.parse(localStorage.getItem(key) ?? '{}');
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  localStorage.clear();
  localStorage.setItem(key, JSON.stringify({ tasks: [task], syncQueue: [{ id: 'queue-1', action: 'create', data: task, attempts: 0 }] }));
  mocks.insert.mockResolvedValue({ task: { id: 'server-task-original' }, reused: true });
});

describe('Fila offline integrada ao Pipeline RAC', () => {
  it('sincroniza a atividade e lê o vínculo confirmado antes de remover a fila', async () => {
    mocks.rpc.mockImplementation(async () => {
      expect(pending().syncQueue).toHaveLength(1);
      return { error: null };
    });
    const hook = renderHook(() => useOffline(), { wrapper });
    await waitFor(() => expect(pending().syncQueue).toHaveLength(0));
    expect(mocks.rpc).toHaveBeenCalledWith('rac_register_activity', {
      p_task_id: 'server-task-original', p_lines: [{ id: 'pop-1', worked: true }, { id: 'checklist-2', worked: true }],
    });
    expect(pending().tasks).toHaveLength(0);
    hook.unmount();
  });

  it('preserva vínculos após três falhas e retoma sem trocar a atividade ou submission_id', async () => {
    mocks.rpc.mockResolvedValue({ error: new Error('falha no vínculo') });
    const hook = renderHook(() => useOffline(), { wrapper });
    await waitFor(() => expect(pending().syncQueue[0].attempts).toBe(1));
    await act(async () => { await hook.result.current.syncData(); });
    await act(async () => { await hook.result.current.syncData(); });
    expect(pending().syncQueue[0].attempts).toBe(3);
    expect(pending().syncQueue[0].data.racOpportunityIds).toEqual(['pop-1', 'checklist-2']);
    mocks.rpc.mockResolvedValue({ error: null });
    await act(async () => { await hook.result.current.syncData(); });
    expect(pending().syncQueue).toHaveLength(0);
    expect(mocks.rpc.mock.calls.map(call => call[1].p_task_id)).toEqual(Array(4).fill('server-task-original'));
    expect(mocks.insert.mock.calls.map(call => call[1])).toEqual(Array(4).fill('submission-original'));
    hook.unmount();
  });
});