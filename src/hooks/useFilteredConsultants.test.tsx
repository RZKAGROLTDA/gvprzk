import { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFilteredConsultants } from './useFilteredConsultants';

const rpcMock = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { rpc: (...args: unknown[]) => rpcMock(...args) },
}));
vi.mock('@/hooks/useUserRole', () => ({
  useUserRole: () => ({ isSupervisor: true, isAdmin: false, isManager: false }),
}));
vi.mock('@/hooks/useProfile', () => ({
  useProfile: () => ({ profile: { user_id: 'supervisor-id' } }),
}));
vi.mock('@/hooks/useUserFiliais', () => ({
  useUserFiliais: () => ({ activeFilialId: 'filial-ativa' }),
}));

const wrapper = ({ children }: { children: ReactNode }) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};

describe('useFilteredConsultants', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({
      data: [{ user_id: 'vendedor-id', name: 'Vendedor da filial adicional', filial_id: 'filial-adicional', role: 'sales_consultant' }],
      error: null,
    });
  });

  it('usa a consulta protegida para identificar vendedores de uma filial adicional', async () => {
    const { result } = renderHook(() => useFilteredConsultants('filial-adicional'), { wrapper });

    await waitFor(() => expect(result.current.consultants).toHaveLength(1));
    expect(rpcMock).toHaveBeenCalledWith('get_filtered_consultants', { p_filial_id: 'filial-adicional' });
    expect(result.current.consultants[0]).toEqual({
      id: 'vendedor-id',
      name: 'Vendedor da filial adicional',
      filial_id: 'filial-adicional',
      role: 'sales_consultant',
    });
  });

  it('preserva a seleção global sem transformar ausência de filial em escopo digitado pelo usuário', async () => {
    const { result } = renderHook(() => useFilteredConsultants(null), { wrapper });

    await waitFor(() => expect(result.current.consultants).toHaveLength(1));
    expect(rpcMock).toHaveBeenCalledWith('get_filtered_consultants', { p_filial_id: null });
  });
});
