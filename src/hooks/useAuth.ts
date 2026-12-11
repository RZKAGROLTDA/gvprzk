import { useState, useEffect, createContext, useContext } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { User, Session } from '@supabase/supabase-js';
import { clearAllActiveFiliais } from '@/lib/activeFilial';
import { clearOfflineProfile, isDeviceOffline } from '@/lib/offlineProfile';
import { clearLocalStoragePreservingQueue, countPendingOfflineActivities, pendingBlockMessage } from '@/lib/offlinePending';
import { toast } from '@/hooks/use-toast';

/**
 * Sem internet, o supabase-js não consegue renovar um token vencido e devolve
 * sessão nula, mas MANTÉM a sessão no armazenamento (falha temporária). Nesse caso
 * usamos essa mesma sessão só para identificar o usuário e abrir o app; nenhuma
 * credencial nova é guardada. Com a conexão de volta, o próprio supabase-js renova
 * ou encerra a sessão (SIGNED_OUT), e o servidor continua decidindo permissões.
 */
const readStoredSessionWhenOffline = async (): Promise<Session | null> => {
  if (!isDeviceOffline()) return null;
  try {
    const auth = supabase.auth as unknown as { storage?: { getItem: (k: string) => unknown }; storageKey?: string };
    if (!auth.storage || !auth.storageKey) return null;
    const raw = await auth.storage.getItem(auth.storageKey);
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const s = (parsed as { currentSession?: Session })?.currentSession ?? parsed;
    return s && typeof s === 'object' && (s as Session).user?.id && (s as Session).refresh_token ? (s as Session) : null;
  } catch {
    return null;
  }
};

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: any }>;
  signUp: (email: string, password: string, userData?: any) => Promise<{ error: any }>;
  signOut: (options?: { automatic?: boolean }) => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const useAuthProvider = () => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Sempre registra um novo listener a cada mount (nenhum guard global).
    let active = true;

    const applySession = (nextSession: Session | null) => {
      if (!active) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'INITIAL_SESSION' && !nextSession && isDeviceOffline()) {
        // Leitura inicial sem internet: a busca abaixo decide (sessão local, se existir).
        return;
      }
      applySession(nextSession);
      // Determinístico: qualquer evento de auth libera o gate.
      if (active) setLoading(false);
    });

    // Leitura da sessão já disponível no storage. O refresh (quando necessário)
    // acontece em background pelo fluxo padrão do supabase-js e chega via listener.
    (async () => {
      if (isDeviceOffline()) {
        // Sem internet: nunca esperar a rede. Sessão guardada (se houver) ou login.
        const stored = await readStoredSessionWhenOffline();
        applySession(stored);
        if (active) setLoading(false);
        return;
      }
      try {
        const { data } = await supabase.auth.getSession();
        applySession(data.session ?? (await readStoredSessionWhenOffline()));
      } catch (error) {
        console.warn('useAuthProvider: falha ao ler sessão local', error);
        applySession(null);
      } finally {
        // Liberação garantida, mesmo em erro/timeout de rede.
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    try {
      return await supabase.auth.signInWithPassword({ email, password });
    } catch (error) {
      return { error };
    }
  };

  const signUp = async (email: string, password: string, userData?: any) => {
    const redirectUrl = `${window.location.origin}/`;

    return await supabase.auth.signUp({
      email,
      password,
      options: {
        data: userData,
        emailRedirectTo: redirectUrl
      }
    });
  };

  /**
   * Sair manual é bloqueado enquanto houver atividades offline não sincronizadas.
   * Saída automática (segurança de sessão) encerra a sessão, mas nunca apaga a fila.
   */
  const signOut = async (options?: { automatic?: boolean }) => {
    const pending = countPendingOfflineActivities();
    if (pending > 0 && !options?.automatic) {
      toast({ title: 'Saída bloqueada', description: pendingBlockMessage(pending), variant: 'destructive' });
      return;
    }
    try {
      await supabase.auth.signOut();
      clearOfflineProfile();
      clearLocalStoragePreservingQueue();
      // Filial ativa é por usuário: nunca deve sobreviver ao logout.
      clearAllActiveFiliais();
      setTimeout(() => {
        window.location.href = '/';
      }, 100);
    } catch (error) {
      console.error('Erro no logout:', error);
    }
  };

  return {
    user,
    session,
    loading,
    signIn,
    signUp,
    signOut,
  };
};
