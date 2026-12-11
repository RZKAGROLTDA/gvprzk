import { useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useSecurityMonitor } from '@/hooks/useSecurityMonitor';
import { isDeviceOffline, isNetworkFailure } from '@/lib/offlineProfile';

const SESSION_TIMEOUT = 30 * 60 * 1000; // 30 minutes
const WARNING_TIME = 5 * 60 * 1000; // 5 minutes before timeout

// Última atividade real do usuário, gravada no aparelho para sobreviver a fechar/reabrir.
const ACTIVITY_KEY_PREFIX = 'gvps_last_activity:';
let lastActivityAt = Date.now();
let activityUserId: string | null = null;

const persistActivity = (at: number) => {
  lastActivityAt = at;
  if (!activityUserId) return;
  try { localStorage.setItem(ACTIVITY_KEY_PREFIX + activityUserId, String(at)); } catch { /* armazenamento indisponível */ }
};

/** Recupera a última atividade gravada; um login mais recente que ela conta como atividade. */
export const loadLastActivity = (userId: string, lastSignInAt?: string | null): number | null => {
  let stored: number | null = null;
  try {
    const raw = localStorage.getItem(ACTIVITY_KEY_PREFIX + userId);
    const n = raw ? Number(raw) : NaN;
    stored = Number.isFinite(n) && n > 0 ? n : null;
  } catch { stored = null; }
  const signIn = lastSignInAt ? Date.parse(lastSignInAt) : NaN;
  if (Number.isFinite(signIn) && (stored === null || signIn > stored)) return signIn;
  return stored;
};

/** Falha de conexão (nunca motivo para encerrar a sessão). */
const isConnectionError = (error: unknown): boolean => {
  if (isNetworkFailure(error)) return true;
  const name = (error as { name?: string } | null)?.name;
  return name === 'AuthRetryableFetchError' || name === 'TypeError';
};

export const useSessionSecurity = () => {
  const { user, signOut } = useAuth();
  const { monitorSuspiciousActivity } = useSecurityMonitor();

  const handleInactivityTimeout = useCallback(async () => {
    monitorSuspiciousActivity('session_timeout', {
      reason: 'inactivity',
      duration: SESSION_TIMEOUT,
      forced_logout: true
    }, 3);
    
    // Enhanced session invalidation logging
    try {
      console.warn('[Security] Forced logout due to inactivity');
    } catch (error) {
      console.warn('Failed to log session activity:', error);
    }
    
    await signOut({ automatic: true });
  }, [signOut, monitorSuspiciousActivity]);

  const checkSessionHealth = useCallback(async () => {
    // a. Inatividade primeiro: vale online e offline (signOut automático nunca apaga a fila).
    if (Date.now() - lastActivityAt > SESSION_TIMEOUT) {
      await handleInactivityTimeout();
      return false;
    }
    // b. Sem internet: nunca validar/renovar/encerrar a sessão.
    if (isDeviceOffline()) return true;
    try {
      const { data: { session }, error } = await supabase.auth.getSession();

      if (error && isConnectionError(error)) {
        console.warn('Session check skipped (network failure):', error);
        return true;
      }
      
      if (error || !session) {
        console.warn('Session check failed:', error);
        monitorSuspiciousActivity('session_validation_failed', {
          error: error?.message || 'No session found',
          timestamp: new Date().toISOString()
        }, 3);
        await signOut({ automatic: true });
        return false;
      }
      
      // Enhanced session validation
      const expiresAt = new Date(session.expires_at * 1000);
      const now = new Date();
      const timeToExpiry = expiresAt.getTime() - now.getTime();
      
      // Check for concurrent session detection
      const sessionId = session.access_token.split('.')[2]; // Simple session fingerprint
      const storedSessionId = localStorage.getItem('session_fingerprint');
      
      if (storedSessionId && storedSessionId !== sessionId) {
        monitorSuspiciousActivity('concurrent_session_detected', {
          current_session: sessionId.substring(0, 8),
          stored_session: storedSessionId.substring(0, 8),
          timestamp: new Date().toISOString()
        }, 4);
        
        // Log the concurrent session activity
        try {
          console.warn('[Security] Concurrent session detected');
        } catch (logError) {
          console.warn('Failed to log concurrent session:', logError);
        }
      } else {
        localStorage.setItem('session_fingerprint', sessionId);
      }
      
      if (timeToExpiry < WARNING_TIME) {
        // Attempt to refresh session
        const { error: refreshError } = await supabase.auth.refreshSession();
        
        if (refreshError && isConnectionError(refreshError)) {
          console.warn('Session refresh skipped (network failure):', refreshError);
          return true;
        }

        if (refreshError) {
          console.warn('Session refresh failed:', refreshError);
          monitorSuspiciousActivity('session_refresh_failed', {
            error: refreshError.message,
            time_to_expiry: timeToExpiry
          }, 3);
          await signOut({ automatic: true });
          return false;
        }
        
        // Log successful refresh
        try {
          console.log('[Security] Session refreshed, time to expiry:', timeToExpiry);
        } catch (logError) {
          console.warn('Failed to log session refresh:', logError);
        }
      }
      
      return true;
    } catch (error) {
      if (isDeviceOffline() || isConnectionError(error)) {
        console.warn('Session health check skipped (network failure):', error);
        return true;
      }
      console.error('Session health check failed:', error);
      monitorSuspiciousActivity('session_health_check_error', {
        error: error instanceof Error ? error.message : 'Unknown error'
      }, 3);
      await signOut({ automatic: true });
      return false;
    }
  }, [signOut, monitorSuspiciousActivity, handleInactivityTimeout]);

  const resetInactivityTimer = useCallback(() => {
    // Clear existing timer
    persistActivity(Date.now());
    if (typeof window !== 'undefined') {
      clearTimeout(window.sessionTimeoutId);
      
      // Set new timer
      window.sessionTimeoutId = setTimeout(handleInactivityTimeout, SESSION_TIMEOUT);
    }
  }, [handleInactivityTimeout]);

  // Monitor user activity
  useEffect(() => {
    if (!user) return;

    const activityEvents = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart', 'click'];

    // Throttle: só reseta o timer uma vez a cada 30 segundos
    let lastReset = 0;
    const handleActivity = () => {
      const now = Date.now();
      if (now - lastReset > 30_000) {
        lastReset = now;
        resetInactivityTimer();
      }
    };

    // Add event listeners
    activityEvents.forEach(event => {
      document.addEventListener(event, handleActivity, true);
    });

    // Ao abrir/reabrir: recuperar a última atividade gravada antes de iniciar o timer.
    activityUserId = user.id;
    const restored = loadLastActivity(user.id, (user as { last_sign_in_at?: string | null }).last_sign_in_at);
    if (restored === null) {
      resetInactivityTimer();
    } else {
      lastActivityAt = restored;
      const remaining = SESSION_TIMEOUT - (Date.now() - restored);
      if (remaining <= 0) {
        void handleInactivityTimeout();
      } else if (typeof window !== 'undefined') {
        clearTimeout(window.sessionTimeoutId);
        window.sessionTimeoutId = setTimeout(handleInactivityTimeout, remaining);
      }
    }

    // Cleanup
    return () => {
      activityEvents.forEach(event => {
        document.removeEventListener(event, handleActivity, true);
      });
      
      if (typeof window !== 'undefined') {
        clearTimeout(window.sessionTimeoutId);
      }
    };
  }, [user, resetInactivityTimer, handleInactivityTimeout]);

  // Periodic session health checks
  useEffect(() => {
    if (!user) return;

    const interval = setInterval(checkSessionHealth, 15 * 60 * 1000); // Every 15 minutes
    
    return () => clearInterval(interval);
  }, [user, checkSessionHealth]);

  // Monitor for concurrent sessions (simplified detection)
  useEffect(() => {
    if (!user) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        // Check session when tab becomes visible
        setTimeout(checkSessionHealth, 1000);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user, checkSessionHealth]);

  return {
    checkSessionHealth,
    resetInactivityTimer
  };
};

// Extend window type for TypeScript
declare global {
  interface Window {
    sessionTimeoutId: ReturnType<typeof setTimeout>;
  }
}