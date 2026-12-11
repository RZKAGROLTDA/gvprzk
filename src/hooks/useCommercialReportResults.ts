import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { resultsFromFunnel, sumResults, type CommercialResults } from '@/lib/commercialReport';

/**
 * Resultados do CRM pela fonte oficial (get_funnel_metrics_v2), que aplica
 * no servidor o escopo e as permissões do usuário. Sem recorte → uma consulta;
 * com colaboradores ou filiais selecionados → consultas disjuntas somadas.
 */
export interface ReportResultsScope { start: string; end: string; userIds: string[] | null; filialIds: string[] | null }

const call = async (scope: ReportResultsScope, filial: string | null, user: string | null) => {
  const { data, error } = await supabase.rpc('get_funnel_metrics_v2', {
    p_start_date: scope.start, p_end_date: scope.end, p_filial_id: filial, p_responsible_user_id: user,
  } as never);
  if (error) throw error;
  return (data ?? {}) as Record<string, any>;
};

async function inBatches<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...await Promise.all(items.slice(i, i + size).map(fn)));
  return out;
}

export const useCommercialReportResults = (scope: ReportResultsScope | null, enabled: boolean) => useQuery({
  queryKey: ['commercial-report-results', scope],
  queryFn: async (): Promise<CommercialResults> => {
    const s = scope;
    if (!s) throw new Error('Período não definido');
    let result: CommercialResults;
    if (s.userIds && s.filialIds) {
      const slices = s.userIds.flatMap((user) => s.filialIds?.map((filial) => ({ user, filial })) ?? []);
      result = sumResults(await inBatches(slices, 3, ({ user, filial }) => call(s, filial, user)));
    } else if (s.userIds) {
      result = s.userIds.length === 1 ? resultsFromFunnel(await call(s, null, s.userIds[0]))
        : sumResults(await inBatches(s.userIds, 3, (id) => call(s, null, id)));
    } else if (s.filialIds && s.filialIds.length > 0) {
      result = s.filialIds.length === 1 ? resultsFromFunnel(await call(s, s.filialIds[0], null))
        : sumResults(await inBatches(s.filialIds, 3, (id) => call(s, id, null)));
    } else result = resultsFromFunnel(await call(s, null, null));
    const { data: clients, error: clientsError } = await supabase.rpc('get_report_unique_clients' as never, {
      p_start_date: s.start, p_end_date: s.end, p_filial_ids: s.filialIds, p_user_ids: s.userIds,
    } as never);
    if (clientsError) throw clientsError;
    return { ...result, uniqueClients: Number(clients ?? 0), clientsMayRepeat: false };
  },
  enabled: enabled && !!scope,
  staleTime: 5 * 60 * 1000,
  gcTime: 15 * 60 * 1000,
  refetchOnWindowFocus: false,
});
