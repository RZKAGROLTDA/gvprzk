import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import {
  clearOfflineProfile,
  isDeviceOffline,
  isNetworkFailure,
  readOfflineProfile,
  saveOfflineFilialName,
  saveOfflineProfile,
} from '@/lib/offlineProfile';

interface Profile {
  id: string;
  user_id: string;
  name: string;
  email: string;
  role: string;
  filial_id: string | null;
  filial_nome?: string | null;
  approval_status: 'pending' | 'approved' | 'rejected';
}

type ProfileResult = Profile & { fromOfflineCache?: boolean };

export const OFFLINE_NO_PROFILE_MESSAGE =
  'Sem conexão. Conecte-se à internet uma vez com esta conta para preparar o acesso offline.';

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Não foi possível carregar os dados do usuário.';

/**
 * Perfil mínimo necessário para liberar o acesso.
 * Compartilhado por React Query (uma única consulta para todas as instâncias do hook).
 */
export const useProfile = () => {
  let userId: string | null = null;
  let contextAvailable = true;

  let authEmail: string | null = null;
  try {
    const auth = useAuth();
    userId = auth.user?.id ?? null;
    authEmail = auth.user?.email ?? null;
  } catch (error) {
    console.warn('useProfile: AuthProvider context not available:', error);
    contextAvailable = false;
  }

  const queryClient = useQueryClient();
  const enabled = contextAvailable && !!userId;

  // 1) Caminho crítico: apenas profiles. Sem AbortController/timeout.
  const profileQuery = useQuery({
    queryKey: ['profile', userId],
    queryFn: async (): Promise<ProfileResult | null> => {
      // Sem internet: abre com o perfil mínimo deste mesmo usuário, se existir.
      const offlineFallback = () => {
        const cached = readOfflineProfile(userId);
        if (!cached) throw new Error(OFFLINE_NO_PROFILE_MESSAGE);
        return { ...cached, email: authEmail ?? '', fromOfflineCache: true };
      };
      if (isDeviceOffline()) return offlineFallback();

      const { data, error } = await supabase
        .from('profiles')
        .select('id, user_id, name, email, role, filial_id, approval_status')
        .eq('user_id', userId as string)
        .maybeSingle();

      if (error) {
        if (isDeviceOffline() || isNetworkFailure(error)) return offlineFallback();
        throw error;
      }
      if (data) {
        const previous = readOfflineProfile(userId);
        const keepName = previous && previous.filial_id === (data as Profile).filial_id ? previous.filial_nome : null;
        saveOfflineProfile(userId as string, { ...(data as Profile), filial_nome: keepName });
      }
      else clearOfflineProfile();
      return (data as Profile | null) ?? null;
    },
    enabled,
    // Executa mesmo offline (para usar o perfil local); com internet sempre consulta o servidor.
    networkMode: 'always',
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    // Perfil vindo do aparelho é revalidado no servidor assim que a conexão volta.
    refetchOnReconnect: (query) => ((query.state.data as ProfileResult | null)?.fromOfflineCache ? 'always' : true),
    retry: (count, error) => !isDeviceOffline() && !isNetworkFailure(error) && count < 1,
  });

  const filialId = profileQuery.data?.filial_id ?? null;

  // 2) Dado secundário: nome da filial. Falha/lentidão aqui NUNCA invalida o profile.
  const filialQuery = useQuery({
    queryKey: ['profile-filial-nome', filialId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('filiais')
        .select('id, nome')
        .eq('id', filialId as string)
        .maybeSingle();

      if (error) throw error;
      saveOfflineFilialName(userId as string, filialId as string, data?.nome ?? null);
      return data?.nome ?? null;
    },
    enabled: !!filialId,
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: 1,
  });

  const profile = useMemo<Profile | null>(() => {
    if (!profileQuery.data) return null;
    const { fromOfflineCache: _offline, ...base } = profileQuery.data as ProfileResult;
    return { ...base, filial_nome: filialQuery.data ?? base.filial_nome ?? null };
  }, [profileQuery.data, filialQuery.data]);

  const loadProfile = async () => {
    if (!enabled) return;
    await queryClient.invalidateQueries({ queryKey: ['profile', userId] });
  };

  return {
    profile,
    // O gate depende apenas do profile mínimo.
    loading: enabled ? profileQuery.isLoading : false,
    error: profileQuery.error ? getErrorMessage(profileQuery.error) : null,
    filialLoading: filialQuery.isLoading,
    isAdmin: profile?.role === 'manager',
    loadProfile,
  };
};
