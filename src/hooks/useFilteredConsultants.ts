import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useUserRole } from '@/hooks/useUserRole';
import { useProfile } from '@/hooks/useProfile';
import { useUserFiliais } from '@/hooks/useUserFiliais';

/**
 * Consultores filtrados conforme o acesso do usuário:
 * - Admin/Manager: todos os usuários aprovados
 * - Supervisor: usuários da filial em foco (Filial Ativa do cabeçalho — M3)
 * - Demais: todos os aprovados (limitados pelo RLS)
 *
 * `filialId` permite que a tela alinhe a lista ao seu próprio filtro de filial.
 * `null` explícito = sem filtro de filial.
 */
export const useFilteredConsultants = (filialId?: string | null) => {
  const { isAdmin, isManager } = useUserRole();
  const { profile } = useProfile();
  const { activeFilialId } = useUserFiliais();

  // Padrão: a lista acompanha a Filial Ativa do cabeçalho.
  // Global com "Todas as filiais" => activeFilialId nulo => sem filtro.
  const scopeFilialId = filialId !== undefined ? filialId : activeFilialId;

  const { data: allConsultants = [], isLoading } = useQuery({
    queryKey: ['filtered-consultants', profile?.user_id, scopeFilialId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_filtered_consultants', {
        p_filial_id: scopeFilialId ?? null,
      });
      if (error) throw error;

      return (data || []).map(p => ({
        id: p.user_id,
        name: p.name,
        filial_id: p.filial_id,
        role: p.role ?? null,
      }));
    },
    enabled: !!(profile || isAdmin || isManager),
    staleTime: 15 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  return { consultants: allConsultants, isLoading };
};
