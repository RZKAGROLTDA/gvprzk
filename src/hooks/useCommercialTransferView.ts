import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { EMPTY_TRANSFER_VIEW, indexTransferView, type TransferView } from '@/lib/commercialTransferView';

/** Busca única; qualquer falha equivale a "sem transferências" (telas seguem como hoje). */
export async function fetchCommercialTransferView(): Promise<TransferView> {
  try {
    const { data, error } = await (supabase.rpc as any)('get_commercial_transfer_view');
    if (error || !data) return EMPTY_TRANSFER_VIEW;
    const v = data as Partial<TransferView>;
    return { viewer_id: v.viewer_id ?? null, tasks: Array.isArray(v.tasks) ? v.tasks : [] };
  } catch {
    return EMPTY_TRANSFER_VIEW;
  }
}

/** Responsável comercial atual das atividades transferidas que o usuário pode ver. */
export const useCommercialTransferView = () => {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['commercial-transfer-view', user?.id],
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: fetchCommercialTransferView,
  });
  const view = query.data ?? EMPTY_TRANSFER_VIEW;
  const index = useMemo(() => indexTransferView(view), [view]);
  return { view, index, isLoading: query.isLoading };
};
