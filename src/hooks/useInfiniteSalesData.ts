import { useMemo } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { getSalesValueAsNumber } from '@/lib/securityUtils';
import { parseLocalDate } from '@/lib/utils';
import { formatDateToLocal } from '@/lib/utils';
import { matchesBranch, matchesResponsible, selectedValues } from '@/lib/salesDashboardFilters';
import { useCommercialTransferView } from '@/hooks/useCommercialTransferView';
import { applyTransferView, type TransferSyntheticRow } from '@/lib/commercialTransferView';

export interface SalesFilters {
  period?: string;
  consultantId?: string;
  filial?: string | string[];
  filialAtendida?: string | string[];
  activity?: string;
  /** IDs compatíveis com as funções comerciais escolhidas; null = sem restrição. */
  responsibleIds?: string[] | null;
  enabled?: boolean;
}

interface UnifiedSalesData {
  id: string;
  taskId: string;
  clientName: string;
  filial: string;
  filialAtendida: string | null;
  responsible: string;
  createdBy: string;
  taskType: string;
  status: string;
  salesStatus: 'prospect' | 'ganho' | 'perdido' | 'parcial';
  totalValue: number;
  taskSalesValue: number;
  taskPartialSalesValue: number;
  closedValue: number;
  partialValue: number;
  isProspect: boolean;
  salesConfirmed: boolean;
  startDate: Date;
  endDate: Date;
  createdAt: Date;
  updatedAt: Date;
  date: string;
  salesType?: string;
  hasOpportunity: boolean;
  hasTaskData: boolean;
  prospectValue?: number;
  /** Linha de atividade transferida: venda de um vendedor ou saldo recebido em aberto. */
  transfer?: 'sale' | 'open';
}

/** Venda ou saldo em aberto de uma atividade transferida, no formato das demais linhas. */
function transferRow(s: TransferSyntheticRow): UnifiedSalesData {
  const t = s.task;
  const status = s.kind === 'open' ? 'prospect' : s.closing ? 'ganho' : 'parcial';
  const date = t.start_date || t.created_at || '';
  return {
    id: `transfer-${s.kind}-${t.task_id}-${s.opportunityId ?? 'sem-negociacao'}`,
    taskId: t.task_id,
    clientName: t.client ?? '',
    filial: t.filial || 'Não informado',
    filialAtendida: t.filial_atendida || null,
    responsible: s.sellerName ?? '',
    createdBy: s.sellerId,
    taskType: s.kind === 'open' ? 'transfer_open' : 'transfer_sale',
    status: 'completed',
    salesStatus: status,
    totalValue: s.amount,
    taskSalesValue: s.amount,
    taskPartialSalesValue: s.kind === 'sale' && !s.closing ? s.amount : 0,
    closedValue: s.kind === 'sale' ? s.amount : 0,
    partialValue: s.kind === 'sale' && !s.closing ? s.amount : 0,
    isProspect: s.kind === 'open',
    salesConfirmed: s.kind === 'sale',
    startDate: parseLocalDate(date),
    endDate: parseLocalDate(date),
    createdAt: parseLocalDate(t.created_at),
    updatedAt: parseLocalDate(t.created_at),
    date,
    salesType: status,
    prospectValue: s.kind === 'open' ? s.amount : 0,
    hasOpportunity: !!s.opportunityId,
    hasTaskData: true,
    transfer: s.kind,
  };
}

const PAGE_SIZE = 200;

/**
 * Mapeia task_type para os tipos aceitos pelo filtro
 * Normaliza legado (visita -> prospection)
 */
function normalizeTaskType(taskType: string): string {
  if (taskType === 'visita') return 'prospection';
  return taskType;
}

/**
 * Hook com scroll infinito para dados de vendas
 * USA RPC COM FILTROS NO BACKEND para performance + paginação real
 * RLS continua valendo (função INVOKER)
 */
export const useInfiniteSalesData = (filters?: SalesFilters) => {
  const { user } = useAuth();
  const { view: transferView } = useCommercialTransferView();

  const {
    data,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch
  } = useInfiniteQuery({
    queryKey: ['infinite-sales-data', filters, user?.id],
    enabled: !!user?.id && filters?.enabled !== false,
    queryFn: async ({ pageParam = 0 }) => {
      try {
        const filialSelection = selectedValues(filters?.filial);
        const attendedSelection = selectedValues(filters?.filialAtendida);
        const responsibleSelection = filters?.responsibleIds ?? null;
        if (filialSelection?.length === 0 || attendedSelection?.length === 0 || responsibleSelection?.length === 0) {
          return { data: [], nextPage: undefined, totalCount: 0 };
        }
        const offset = (pageParam as number) * PAGE_SIZE;

        // "Todos os períodos" não pode impor um corte escondido de 90 dias.
        let startDate: string | null = null;
        if (filters?.period && filters.period !== 'all') {
          const daysAgo = parseInt(filters.period);
          const cutoffDate = new Date();
          cutoffDate.setDate(cutoffDate.getDate() - daysAgo);
          startDate = cutoffDate.toISOString();
        }

        // Mapear activity para array de task_types
        let taskTypes: string[] | null = null;
        if (filters?.activity && filters.activity !== 'all') {
          // UI usa "field_visit" para Visita, mas no banco existem registros como "prospection" (e legados "visita")
          if (filters.activity === 'field_visit') {
            taskTypes = ['prospection', 'visita'];
          } else {
            taskTypes = [filters.activity];
          }
        }

        // CHAMAR RPC COM FILTROS NO BACKEND (incluindo p_filial_atendida)
        const { data: tasksRaw, error: tasksError } = await supabase.rpc(
          'get_secure_tasks_paginated_filtered',
          {
            p_limit: PAGE_SIZE,
            p_offset: offset,
            p_start_date: startDate,
            p_end_date: null,
            p_created_by: filters?.consultantId && filters.consultantId !== 'all' 
              ? filters.consultantId 
              : null,
            // Seleções múltiplas são aplicadas abaixo sobre os mesmos registros;
            // a RPC antiga aceita apenas uma filial por chamada.
            p_filial: null,
            p_filial_atendida: null,
            p_task_types: taskTypes
          }
        );

        if (tasksError) {
          console.error('❌ Erro ao buscar tasks filtradas:', tasksError);
          throw tasksError;
        }

        // Total vem do window function (todas as linhas que passaram pelos filtros)
        const totalCount = tasksRaw?.[0]?.total_count ?? 0;
        const tasksRawCount = tasksRaw?.length || 0;

        console.log(`📊 [useInfiniteSalesData] Página ${pageParam}: ${tasksRawCount} tasks, total filtrado: ${totalCount}`);

        // Mapear tasks (filialAtendida já filtrada no backend)
        const filteredTasks = (tasksRaw || []).map((t: any) => ({
          id: t.id,
          client: t.client,
          filial: t.filial,
          filial_atendida: t.filial_atendida,
          responsible: t.responsible,
          task_type: normalizeTaskType(t.task_type),
          status: t.status,
          is_prospect: t.is_prospect,
          sales_confirmed: t.sales_confirmed,
          sales_type: t.sales_type,
          sales_value: t.sales_value,
          partial_sales_value: t.partial_sales_value,
          start_date: t.start_date,
          end_date: t.end_date,
          created_at: t.created_at,
          updated_at: t.updated_at,
          created_by: t.created_by
        })).filter((t: any) =>
          matchesBranch(t.filial, filialSelection)
          && matchesBranch(t.filial_atendida, attendedSelection)
          && matchesResponsible(t.created_by, responsibleSelection)
        );

        // OTIMIZAÇÃO: Buscar APENAS opportunities dos task_ids desta página
        const taskIds = filteredTasks.map((t: any) => t.id);
        
        let opportunities: any[] = [];
        if (taskIds.length > 0) {
          const { data: oppData, error: oppError } = await supabase
            .from('opportunities')
            .select('task_id, status, valor_total_oportunidade, valor_venda_fechada, cliente_nome, filial')
            .in('task_id', taskIds);
          
          if (oppError) {
            console.error('❌ [SALES DATA] ERRO ao buscar opportunities:', oppError);
            throw oppError;
          }
          opportunities = oppData || [];
        }
        
        console.log('✅ [SALES DATA] Opportunities carregadas:', opportunities.length);

        const opportunitiesMap = new Map(
          opportunities.map(opp => [opp.task_id, opp])
        );

        const unified: UnifiedSalesData[] = filteredTasks.map((task: any) => {
          const opportunity = opportunitiesMap.get(task.id);
          
          let salesStatus: 'prospect' | 'ganho' | 'perdido' | 'parcial' = 'prospect';
          
          if (opportunity) {
            if (opportunity.status === 'Venda Total') salesStatus = 'ganho';
            else if (opportunity.status === 'Venda Perdida') salesStatus = 'perdido';
            else if (opportunity.status === 'Venda Parcial') salesStatus = 'parcial';
            else salesStatus = 'prospect';
          } else if (task.sales_type) {
            salesStatus = task.sales_type as 'prospect' | 'ganho' | 'perdido' | 'parcial';
          } else if (task.is_prospect) {
            salesStatus = 'prospect';
          }
          
          const totalValue = opportunity?.valor_total_oportunidade || 
                           getSalesValueAsNumber(task.sales_value) || 0;
          
          const closedValue = opportunity?.valor_venda_fechada || 
                            (salesStatus === 'ganho' ? totalValue : 
                             salesStatus === 'parcial' ? (task.partial_sales_value || 0) : 0);
          
          const partialValue = salesStatus === 'parcial' ? closedValue : 0;

          return {
            id: opportunity ? `opp-${task.id}` : `task-${task.id}`,
            taskId: task.id,
            clientName: task.client,
            filial: task.filial || 'Não informado',
            filialAtendida: task.filial_atendida || null,
            responsible: task.responsible,
            createdBy: task.created_by,
            taskType: task.task_type,
            status: task.status,
            salesStatus,
            totalValue,
            taskSalesValue: getSalesValueAsNumber(task.sales_value) || 0,
            taskPartialSalesValue: Number(task.partial_sales_value) || 0,
            closedValue,
            partialValue,
            isProspect: task.is_prospect || false,
            salesConfirmed: task.sales_confirmed || false,
            startDate: parseLocalDate(task.start_date),
            endDate: parseLocalDate(task.end_date),
            createdAt: parseLocalDate(task.created_at),
            updatedAt: parseLocalDate(task.updated_at),
            date: task.start_date || task.created_at,
            salesType: task.sales_type,
            prospectValue: task.is_prospect ? totalValue : 0,
            hasOpportunity: !!opportunity,
            hasTaskData: !!task.sales_value
          };
        });

        return {
          data: unified,
          // Há próxima página se retornamos PAGE_SIZE registros E ainda não carregamos tudo
          nextPage: tasksRawCount === PAGE_SIZE && (offset + tasksRawCount) < Number(totalCount)
            ? pageParam + 1 
            : undefined,
          totalCount: Number(totalCount)
        };
        
      } catch (error) {
        console.error('❌ Erro ao carregar dados paginados:', error);
        throw error;
      }
    },
    getNextPageParam: (lastPage) => lastPage.nextPage,
    initialPageParam: 0,
    staleTime: 5 * 60 * 1000, // 5 minutos
    gcTime: 15 * 60 * 1000, // 15 minutos
    refetchOnWindowFocus: false,
    refetchOnMount: false
  });

  // Combinar todas as páginas
  const allData = useMemo(() => {
    const rows = data?.pages.flatMap(page => page.data) || [];
    // Sem atividades transferidas a lista segue exatamente como veio.
    if (!data || transferView.tasks.length === 0) return rows;
    const filialSelection = selectedValues(filters?.filial);
    const attendedSelection = selectedValues(filters?.filialAtendida);
    const types = !filters?.activity || filters.activity === 'all' ? null
      : filters.activity === 'field_visit' ? ['prospection'] : [filters.activity];
    let periodStart: string | null = null;
    if (filters?.period && filters.period !== 'all') {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - parseInt(filters.period));
      periodStart = formatDateToLocal(cutoff);
    }
    return applyTransferView(rows, transferView, {
      sellerId: filters?.consultantId && filters.consultantId !== 'all' ? filters.consultantId : null,
      responsibleIds: filters?.responsibleIds ?? null,
      periodStart,
      matchesTask: (t) => matchesBranch(t.filial, filialSelection)
        && matchesBranch(t.filial_atendida, attendedSelection)
        && (types === null || types.includes(normalizeTaskType(t.task_type ?? ''))),
    }, transferRow);
  }, [data, transferView, filters?.filial, filters?.filialAtendida, filters?.activity, filters?.period, filters?.consultantId, filters?.responsibleIds]);

  // Quando um filtro múltiplo/função é local, o total é o dos registros que
  // realmente passaram por ele — nunca o total geral devolvido pela RPC.
  const hasLocalScope = selectedValues(filters?.filial) !== null
    || selectedValues(filters?.filialAtendida) !== null
    || filters?.responsibleIds != null;
  const totalCount = hasLocalScope ? allData.length : (data?.pages[0]?.totalCount ?? 0);

  // Métricas calculadas
  const metrics = useMemo(() => {
    if (!allData.length) return null;

    const prospects = allData.filter(d => d.salesStatus === 'prospect');
    const wins = allData.filter(d => d.salesStatus === 'ganho');
    const losses = allData.filter(d => d.salesStatus === 'perdido');
    const partials = allData.filter(d => d.salesStatus === 'parcial');

    const totalProspectValue = prospects.reduce((sum, d) => sum + d.totalValue, 0);
    const totalWinValue = wins.reduce((sum, d) => sum + d.closedValue, 0);
    const totalPartialValue = partials.reduce((sum, d) => sum + d.partialValue, 0);
    const totalClosedValue = totalWinValue + totalPartialValue;

    const conversionRate = prospects.length > 0 
      ? ((wins.length + partials.length) / (prospects.length + wins.length + partials.length)) * 100
      : 0;

    // Vendas perdidas: usar totalValue (valor da oportunidade) ao invés de 0
    const totalLostValue = losses.reduce((sum, d) => sum + d.totalValue, 0);

    return {
      prospects: { count: prospects.length, value: totalProspectValue },
      wins: { count: wins.length, value: totalWinValue },
      losses: { count: losses.length, value: totalLostValue },
      partials: { count: partials.length, value: totalPartialValue },
      total: { count: allData.length, value: totalClosedValue },
      conversionRate,
      dataConsistency: {
        withOpportunity: allData.filter(d => d.hasOpportunity).length,
        withTaskData: allData.filter(d => d.hasTaskData).length,
        missingOpportunity: allData.filter(d => d.hasTaskData && !d.hasOpportunity).length
      }
    };
  }, [allData]);

  return {
    data: allData,
    metrics,
    isLoading,
    error,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    totalCount
  };
};
