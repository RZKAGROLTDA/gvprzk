import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMyDayTeamSummary, useMyDayUserSummary, useMyDayUserDetails, useMyDayActivityDetail } from './useMyDay';
import { useCommercialReportResults } from './useCommercialReportResults';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'supervisor' } }) }));

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => rpc.mockReset().mockResolvedValue({ data: {}, error: null }));

describe('Meu Dia — seleção de filiais em todas as consultas', () => {
  it('envia Mineiros na equipe e troca para Querência com nova consulta', async () => {
    const { result, rerender } = renderHook(({ ids }) => useMyDayTeamSummary({ filialId: null, role: null, userId: null }, true, 'current_month', ids), { initialProps: { ids: ['mineiros'] }, wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(rpc).toHaveBeenCalledWith('get_my_day_commercial_panel', { p_period: 'current_week', p_team: true, p_filial_ids: ['mineiros'] });
    rerender({ ids: ['querencia'] });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('get_my_day_commercial_panel', { p_period: 'current_week', p_team: true, p_filial_ids: ['querencia'] }));
  });
  it('preserva seleção vazia sem retornar ao escopo global', async () => {
    const { result } = renderHook(() => useMyDayTeamSummary({ filialId: null, role: null, userId: null }, true, 'current_month', []), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(rpc.mock.calls[0][1].p_filial_ids).toEqual([]);
  });
  it('usa as duas filiais selecionadas no detalhe do colaborador sem impor a filial principal', async () => {
    const { result } = renderHook(() => useMyDayUserSummary('rac', null, true, ['mineiros', 'querencia']), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(rpc).toHaveBeenCalledWith('get_my_day_user_summary', { p_user_id: 'rac', p_filial_id: null, p_filial_ids: ['mineiros', 'querencia'] });
  });
  it('usa as filiais selecionadas também nos itens paginados', async () => {
    const { result } = renderHook(() => useMyDayUserDetails('rac', 'returns', 'overdue', 0, 20, null, true, ['mineiros']), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_user_id: 'rac', p_filial_ids: ['mineiros'], p_limit: 20, p_offset: 0 });
  });
  it('combina colaborador e filial no compartilhamento e nos clientes distintos', async () => {
    rpc.mockImplementation(async (name: string) => ({ data: name === 'get_report_unique_clients' ? 2 : {}, error: null }));
    const { result } = renderHook(() => useCommercialReportResults({ start: '2026-12-01', end: '2026-12-11', userIds: ['rac'], filialIds: ['mineiros', 'querencia'] }, true), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const calls = rpc.mock.calls.filter(([name]) => name === 'get_funnel_metrics_v2');
    expect(calls).toHaveLength(2);
    expect(calls.map(([, args]) => [args.p_filial_id, args.p_responsible_user_id])).toEqual([['mineiros', 'rac'], ['querencia', 'rac']]);
    expect(rpc).toHaveBeenCalledWith('get_report_unique_clients', { p_start_date: '2026-12-01', p_end_date: '2026-12-11', p_filial_ids: ['mineiros', 'querencia'], p_user_ids: ['rac'] });
    expect(result.current.data?.uniqueClients).toBe(2);
  });
  it('mantém a seleção também no detalhe final de uma atividade', async () => {
    const { result } = renderHook(() => useMyDayActivityDetail('rac', 'returns', 'atividade', null, ['mineiros']), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(rpc).toHaveBeenCalledWith('get_my_day_activity_detail', { p_user_id: 'rac', p_block: 'returns', p_id: 'atividade', p_filial_id: null, p_filial_ids: ['mineiros'] });
  });
});