import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { isRacEquivalentRole } from '@/lib/roles';
import { isDeviceOffline, isNetworkFailure } from '@/lib/offlineProfile';

export const useUserRole = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: userRole, isLoading } = useQuery({
    queryKey: ['user-role', user?.id ?? null],
    queryFn: async () => {
      if (!user) {
        console.log('🔒 useUserRole: Nenhum usuário autenticado');
        return null;
      }

      console.log('🔒 useUserRole: Verificando papéis para usuário:', user.id);

      // SECURITY FIX: Only use user_roles table as single source of truth
      const { data: roles, error: rolesError } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id);

      if (rolesError && (isDeviceOffline() || isNetworkFailure(rolesError))) {
        // Falha de rede: não guardar 'none' como resultado válido.
        throw new Error(rolesError.message || 'Failed to fetch');
      }

      if (rolesError) {
        console.error('❌ useUserRole: Erro ao buscar roles:', rolesError);
        return {
          isAdmin: false,
          isSupervisor: false,
          isManager: false,
          isRacEquivalent: false,
          role: 'none',
          rawRoles: [] as string[]
        };
      }

      const isAdmin = roles?.some(r => r.role === 'admin') ?? false;
      const isSupervisor = roles?.some(r => r.role === 'supervisor') ?? false;
      // Check for admin, manager, or supervisor role for manager privileges
      const isManager = roles?.some(r => r.role === 'admin' || r.role === 'manager') ?? false;

      // Determine primary role for display
      // CPA/CSA são reconhecidos EXPLICITAMENTE (nunca caem em consultant)
      let primaryRole = 'none';
      if (roles && roles.length > 0) {
        // Priority: admin > supervisor > rac > cpa > csa > demais comerciais
        if (roles.some(r => r.role === 'admin')) primaryRole = 'admin';
        else if (roles.some(r => r.role === 'supervisor')) primaryRole = 'supervisor';
        else if (roles.some(r => r.role === 'rac')) primaryRole = 'rac';
        else if (roles.some(r => r.role === 'cpa')) primaryRole = 'cpa';
        else if (roles.some(r => r.role === 'csa')) primaryRole = 'csa';
        else if (roles.some(r => r.role === 'sales_consultant')) primaryRole = 'sales_consultant';
        else if (roles.some(r => r.role === 'technical_consultant')) primaryRole = 'technical_consultant';
        else primaryRole = 'consultant';
      }

      const isRacEquivalent = roles?.some(r => isRacEquivalentRole(r.role as string)) ?? false;

      const result = {
        isAdmin,
        isSupervisor,
        isManager,
        isRacEquivalent,
        role: primaryRole,
        rawRoles: roles?.map((entry) => entry.role) ?? []
      };

      console.log('✅ useUserRole: Resultado final:', result);

      return result;
    },
    enabled: !!user?.id,
    staleTime: 15 * 60 * 1000, // 15 minutos - OTIMIZAÇÃO Disk IO (dados estáticos)
    gcTime: 30 * 60 * 1000, // 30 minutos
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    ...(isDeviceOffline() ? { networkMode: 'always' as const, retry: false } : {}),
  });

  // Conexão voltou: buscar os papéis no servidor se a última tentativa falhou ou não há dados.
  useEffect(() => {
    if (!user?.id || typeof window === 'undefined') return;
    const key = ['user-role', user.id];
    const onOnline = () => {
      const state = queryClient.getQueryState(key);
      if (!state || state.status === 'error' || state.data === undefined) {
        void queryClient.refetchQueries({ queryKey: key, exact: true });
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [user?.id, queryClient]);

  return {
    isAdmin: userRole?.isAdmin ?? false,
    isSupervisor: userRole?.isSupervisor ?? false,
    isManager: userRole?.isManager ?? false,
    isRacEquivalent: userRole?.isRacEquivalent ?? false,
    role: userRole?.role || 'none',
    rawRoles: userRole?.rawRoles ?? [],
    isLoading
  };
};
