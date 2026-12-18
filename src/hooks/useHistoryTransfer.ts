import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { TransferPreview, TransferRecord, TransferSale, TransferUser, TransferUserFilial } from '@/lib/historyTransfer';

const STALE = 5 * 60 * 1000;

export const useTransferUsers = (enabled: boolean) =>
  useQuery({
    queryKey: ['history-transfer', 'users'],
    enabled,
    staleTime: STALE,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_history_transfer_users');
      if (error) throw error;
      return (data ?? []) as unknown as TransferUser[];
    },
  });

/** Vínculos adicionais ativos de filial; se a consulta falhar, vale só a filial principal. */
export const useTransferUserFiliais = (enabled: boolean) =>
  useQuery({
    queryKey: ['history-transfer', 'user-filiais'],
    enabled,
    staleTime: STALE,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('get_history_transfer_user_filiais');
      if (error) return [] as TransferUserFilial[];
      return (data ?? []) as TransferUserFilial[];
    },
  });

export const useTransferPreview = (originId: string | null, targetId: string | null) =>
  useQuery({
    queryKey: ['history-transfer', 'preview', originId, targetId],
    enabled: !!originId,
    staleTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_history_transfer_preview', {
        p_origin: originId as string,
        p_target: (targetId ?? null) as unknown as string,
      });
      if (error) throw error;
      return data as unknown as TransferPreview;
    },
  });

export const useTransferHistory = (enabled: boolean) =>
  useQuery({
    queryKey: ['history-transfer', 'list'],
    enabled,
    staleTime: STALE,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_history_transfers');
      if (error) throw error;
      return (data ?? []) as unknown as TransferRecord[];
    },
  });

/** Depois de transferir ou resolver conflito, tudo que mostra pendências é recarregado. */
const useInvalidateAll = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries();
};

export const useExecuteTransfer = () => {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: async (v: { originId: string; targetId: string }) => {
      const { data, error } = await supabase.rpc('execute_history_transfer', { p_origin: v.originId, p_target: v.targetId });
      if (error) throw error;
      return data as string;
    },
    onSuccess: invalidate,
  });
};

export const useResolveScheduleConflict = () => {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: async (v: { transferId: string; scheduleId: string; newDate: string | null }) => {
      const { error } = await supabase.rpc('resolve_history_transfer_schedule', {
        p_transfer_id: v.transferId,
        p_schedule_id: v.scheduleId,
        p_new_date: (v.newDate ?? null) as unknown as string,
      });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
};

export const useTransferSales = (transferId: string, enabled: boolean) =>
  useQuery({
    queryKey: ['history-transfer', 'sales', transferId],
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_history_transfer_sales', { p_transfer_id: transferId });
      if (error) throw error;
      return ((data ?? []) as unknown as TransferSale[]).map((s) => ({ ...s, items: s.items ?? [] }));
    },
  });

/** Correção indicada pelo gestor: nunca cria venda nova nem muda o vendedor. */
export const useCorrectSale = () => {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: async (v: { creditId: string; newAmount: number; items: Record<string, number> | null }) => {
      const { data, error } = await supabase.rpc('correct_history_sale', {
        p_credit_id: v.creditId,
        p_new_amount: v.newAmount,
        p_items: (v.items ?? null) as never,
      });
      if (error) throw error;
      return data as boolean;
    },
    onSuccess: invalidate,
  });
};

export interface ReceivedSource {
  transfer_id: string;
  origin_user_id: string;
  origin_name: string;
  origin_filial_nome: string | null;
  period_start: string | null;
  transferred_at: string;
  counts: Record<string, number>;
}

export interface ReceivedItem {
  id: string;
  task_type: string;
  client: string | null;
  clientcode: string | null;
  property: string | null;
  filial: string | null;
  start_date: string | null;
  status: string | null;
  sales_type: string | null;
  sales_value: number | null;
  partial_sales_value: number | null;
  observations: string;
  origin_user_id: string;
  origin_name: string;
  transferred_at: string;
  is_my_responsibility: boolean;
}

export const useReceivedSources = () =>
  useQuery({
    queryKey: ['history-received', 'sources'],
    staleTime: STALE,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_received_history_sources');
      if (error) throw error;
      return (data ?? []) as unknown as ReceivedSource[];
    },
  });

export const RECEIVED_PAGE = 50;

export const useReceivedHistory = (origin: string | null, search: string, page: number, enabled: boolean) =>
  useQuery({
    queryKey: ['history-received', 'list', origin, search, page],
    enabled,
    staleTime: STALE,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_received_history', {
        p_origin: (origin ?? null) as unknown as string,
        p_search: (search || null) as unknown as string,
        p_limit: RECEIVED_PAGE,
        p_offset: page * RECEIVED_PAGE,
      });
      if (error) throw error;
      return data as unknown as { total: number; items: ReceivedItem[] };
    },
  });

export const useReceivedDetail = (taskId: string | null) =>
  useQuery({
    queryKey: ['history-received', 'detail', taskId],
    enabled: !!taskId,
    staleTime: STALE,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_received_history_detail', { p_task_id: taskId as string });
      if (error) throw error;
      return data as any;
    },
  });
