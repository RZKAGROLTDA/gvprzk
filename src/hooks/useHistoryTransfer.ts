import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { EMPTY_SCOPE, scopeError, scopeParams } from '@/lib/historyTransfer';
import type {
  RolePeriod, TransferPreview, TransferRecord, TransferSale, TransferScope, TransferUser, TransferUserFilial,
} from '@/lib/historyTransfer';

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

/** Períodos por cargo do vendedor de origem; se a consulta falhar, as datas ficam só manuais. */
export const useTransferRolePeriods = (originId: string | null) =>
  useQuery({
    queryKey: ['history-transfer', 'role-periods', originId],
    enabled: !!originId,
    staleTime: STALE,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('get_history_transfer_role_periods', { p_origin: originId });
      if (error) return [] as RolePeriod[];
      return (data ?? []) as RolePeriod[];
    },
  });

export const useTransferPreview = (originId: string | null, targetId: string | null, scope: TransferScope = EMPTY_SCOPE) =>
  useQuery({
    queryKey: ['history-transfer', 'preview', originId, targetId, scope.from, scope.to, scope.filialId, scope.role],
    enabled: !!originId && !scopeError(scope),
    staleTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('get_history_transfer_preview', {
        p_origin: originId as string,
        p_target: targetId ?? null,
        ...scopeParams(scope),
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
    mutationFn: async (v: { originId: string; targetId: string; scope?: TransferScope; includeRac?: boolean }) => {
      const { data, error } = await (supabase.rpc as any)('execute_history_transfer', {
        p_origin: v.originId,
        p_target: v.targetId,
        ...scopeParams(v.scope ?? EMPTY_SCOPE),
        // Só é enviado quando marcado: sem a opção, a chamada é a mesma de sempre.
        ...(v.includeRac ? { p_include_rac: true } : {}),
      });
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

export interface ReceivedHolder {
  holder_id: string;
  holder_name: string;
  filial_nome: string | null;
  origens: number;
}

/** Vendedores com histórico recebido que o gestor pode consultar; se a consulta falhar, a lista fica vazia. */
export const useReceivedHolders = (enabled: boolean) =>
  useQuery({
    queryKey: ['history-received', 'holders'],
    enabled,
    staleTime: STALE,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('get_received_history_holders');
      if (error) return [] as ReceivedHolder[];
      return (data ?? []) as ReceivedHolder[];
    },
  });

/** Sem vendedor informado, é o histórico recebido pelo próprio usuário (chamada de sempre). */
export const useReceivedSources = (holder: string | null = null) =>
  useQuery({
    queryKey: ['history-received', 'sources', holder],
    staleTime: STALE,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('get_received_history_sources', holder ? { p_holder: holder } : {});
      if (error) throw error;
      return (data ?? []) as unknown as ReceivedSource[];
    },
  });

export const RECEIVED_PAGE = 50;

export const useReceivedHistory = (origin: string | null, search: string, page: number, enabled: boolean, holder: string | null = null) =>
  useQuery({
    queryKey: ['history-received', 'list', origin, search, page, holder],
    enabled,
    staleTime: STALE,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('get_received_history', {
        p_origin: origin ?? null,
        p_search: search || null,
        p_limit: RECEIVED_PAGE,
        p_offset: page * RECEIVED_PAGE,
        ...(holder ? { p_holder: holder } : {}),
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
