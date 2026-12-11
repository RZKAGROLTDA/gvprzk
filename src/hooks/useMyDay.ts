import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import type {
  MyDayBlock,
  MyDayBucket,
  MyDayDetails,
  MyDaySummary,
  MyDayTeamFilters,
  MyDayTeamSummary,
} from '@/lib/myDay';
import type { MyDayTrainingProgress } from '@/lib/myDayTraining';
import type { CommercialData, CommercialPeriod } from '@/lib/myDayPerformance';
import { selectCommercialPeriod } from '@/lib/myDayPerformance';


const STALE_TIME = 5 * 60 * 1000; // 5 minutos
const GC_TIME = 10 * 60 * 1000;

/** Resumo do Meu Dia: 1 única chamada ao abrir a tela. */
export interface CustomRange { start: string; end: string }
const panelArgs = (period: CommercialPeriod, range: CustomRange | null) =>
  period === 'custom' && range ? { p_period: 'custom', p_start: range.start, p_end: range.end } : { p_period: 'current_week' };

export const useMyDaySummary = (period: CommercialPeriod = 'current_week', range: CustomRange | null = null, filialIds: string[] | null = null, enabled = true) => {
  const { user } = useAuth();
  const custom = period === 'custom' ? range : null;

  const query = useQuery({
    queryKey: ['my-day-summary', user?.id ?? null, 'commercial', filialIds, custom],
    queryFn: async (): Promise<MyDaySummary & CommercialData> => {
      const { data, error } = await supabase.rpc('get_my_day_commercial_panel' as never, { ...panelArgs(period, custom), p_team: false, p_filial_ids: filialIds } as never);
      if (error?.code === 'PGRST202' && !filialIds && !custom) {
        const existing = await supabase.rpc('get_my_day_summary');
        if (existing.error) throw existing.error;
        return existing.data as unknown as MyDaySummary & CommercialData;
      }
      if (error) throw error;
      return data as unknown as MyDaySummary & CommercialData;
    },
    enabled: enabled && !!user?.id && (period !== 'custom' || !!custom),
    placeholderData: (prev) => prev,
    select: (data) => selectCommercialPeriod(data, period),
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    refetchOnWindowFocus: false,
    // Ao voltar de outra tela (visita/retorno/treinamento concluído), o resumo
    // é revalidado sem reload da página. Continua sendo 1 única chamada.
    refetchOnMount: 'always',

  });

  return query;
};

/**
 * Detalhes paginados (server-side). Só executa quando `enabled` = true,
 * ou seja, quando o modal "Ver todos" está aberto.
 */
export const useMyDayDetails = (
  block: MyDayBlock | null,
  bucket: MyDayBucket | null,
  page: number,
  pageSize: number,
  enabled: boolean,
) => {
  return useQuery({
    queryKey: ['my-day-details', block, bucket, page, pageSize],
    queryFn: async (): Promise<MyDayDetails> => {
      const { data, error } = await supabase.rpc('get_my_day_details', {
        p_block: block as string,
        p_bucket: bucket as string,
        p_limit: pageSize,
        p_offset: page * pageSize,
      });
      if (error) throw error;
      return data as unknown as MyDayDetails;
    },
    enabled: enabled && !!block && !!bucket,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    refetchOnWindowFocus: false,
  });
};

/**
 * Visão de equipe: UMA única chamada agregada (nunca 1 por colaborador).
 * O escopo (própria filial x global) é sempre validado no banco.
 */
export const useMyDayTeamSummary = (filters: MyDayTeamFilters, enabled: boolean, period: CommercialPeriod = 'current_week', filialIds: string[] | null = null, range: CustomRange | null = null) => {
  const { user } = useAuth();
  const custom = period === 'custom' ? range : null;
  return useQuery({
    queryKey: ['my-day-team-summary', user?.id, filters.filialId, filters.role, filters.userId, filialIds, 'commercial', custom],
    queryFn: async (): Promise<MyDayTeamSummary & CommercialData> => {
      const { data, error } = await supabase.rpc('get_my_day_commercial_panel' as never, { ...panelArgs(period, custom), p_team: true, p_filial_ids: filialIds } as never);
      if (error?.code === 'PGRST202' && filialIds === null && !custom) {
        const existing = await supabase.rpc('get_my_day_team_summary' as never, { p_filial_id: filters.filialId, p_role: filters.role, p_user_id: filters.userId } as never);
        if (existing.error) throw existing.error;
        return existing.data as unknown as MyDayTeamSummary & CommercialData;
      }
      if (error) throw error;
      return data as unknown as MyDayTeamSummary & CommercialData;
    },
    enabled: enabled && (period !== 'custom' || !!custom),
    placeholderData: (prev) => prev,
    select: (data) => selectCommercialPeriod(data, period),
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    refetchOnWindowFocus: false,
  });
};

/** Evolução anual de treinamentos, com acesso validado pela mesma regra do Meu Dia. */
export const useMyDayTrainingProgress = (
  userId: string | null,
  filialId: string | null,
  enabled: boolean,
) => useQuery({
  queryKey: ['my-day-training-progress', userId, filialId],
  queryFn: async (): Promise<MyDayTrainingProgress> => {
    const { data, error } = await supabase.rpc('get_my_day_training_progress' as never, {
      p_user_id: userId,
      p_filial_id: filialId,
    } as never);
    if (error) throw error;
    return data as unknown as MyDayTrainingProgress;
  },
  enabled,
  staleTime: STALE_TIME,
  gcTime: GC_TIME,
  refetchOnWindowFocus: false,
});

/** Meu Dia de um colaborador — somente sob demanda (ao abrir o detalhe). Segue a Filial Ativa. */
export const useMyDayUserSummary = (userId: string | null, filialId: string | null, enabled: boolean, filialIds: string[] | null = null) => {
  return useQuery({
    queryKey: ['my-day-user-summary', userId, filialId, filialIds],
    queryFn: async (): Promise<MyDaySummary> => {
      const { data, error } = await supabase.rpc('get_my_day_user_summary' as never, {
        p_user_id: userId,
        p_filial_id: filialId,
        p_filial_ids: filialIds,
      } as never);
      if (error) throw error;
      return data as unknown as MyDaySummary;
    },
    enabled: enabled && !!userId,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    refetchOnWindowFocus: false,
  });
};

/** Drill-down do colaborador — só quando o modal de "Ver todos" está aberto. */
export const useMyDayUserDetails = (
  userId: string | null,
  block: MyDayBlock | null,
  bucket: MyDayBucket | null,
  page: number,
  pageSize: number,
  filialId: string | null,
  enabled: boolean,
  filialIds: string[] | null = null,
) => {
  return useQuery({
    queryKey: ['my-day-user-details', userId, filialId, filialIds, block, bucket, page, pageSize],
    queryFn: async (): Promise<MyDayDetails> => {
      const { data, error } = await supabase.rpc('get_my_day_user_details' as never, {
        p_user_id: userId,
        p_block: block as string,
        p_bucket: bucket as string,
        p_limit: pageSize,
        p_offset: page * pageSize,
        p_filial_id: filialId,
        p_filial_ids: filialIds,
      } as never);
      if (error) throw error;
      return data as unknown as MyDayDetails;
    },
    enabled: enabled && !!userId && !!block && !!bucket,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    refetchOnWindowFocus: false,
  });
};

/** Detalhe somente leitura de uma atividade do colaborador (sem fotos/documentos). */
export const useMyDayActivityDetail = (
  userId: string | null,
  block: MyDayBlock | null,
  id: string | null,
  filialId: string | null,
  filialIds: string[] | null = null,
) => {
  return useQuery({
    queryKey: ['my-day-activity-detail', userId, block, id, filialId, filialIds],
    queryFn: async (): Promise<Record<string, any>> => {
      const { data, error } = await supabase.rpc('get_my_day_activity_detail' as never, {
        p_user_id: userId,
        p_block: block,
        p_id: id,
        p_filial_id: filialId,
        p_filial_ids: filialIds,
      } as never);
      if (error) throw error;
      return data as unknown as Record<string, any>;
    },
    enabled: !!block && !!id,
    retry: false,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    refetchOnWindowFocus: false,
  });
};
