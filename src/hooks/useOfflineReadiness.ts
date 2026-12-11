import { useCallback, useEffect, useRef, useState } from 'react';
import { getOfflineReadiness, retryOfflinePreparation, type OfflineReadiness } from '@/lib/offlineReadiness';

/** Sem avanço por esse tempo, com internet, a preparação é considerada falha. */
export const PREPARATION_STALL_MS = 90 * 1000;

/** Acompanha a preparação offline deste aparelho com o progresso real do cache. */
export function useOfflineReadiness() {
  const [readiness, setReadiness] = useState<OfflineReadiness>({ state: 'checking' });
  const [retrying, setRetrying] = useState(false);
  const installFailed = useRef(false);
  const latest = useRef<OfflineReadiness>({ state: 'checking' });
  const progress = useRef<{ done: number; at: number }>({ done: -1, at: Date.now() });

  const refresh = useCallback(async () => {
    let next = await getOfflineReadiness(installFailed.current);
    if (next.state === 'preparing') {
      if (next.done !== progress.current.done) progress.current = { done: next.done, at: Date.now() };
      else if (navigator.onLine !== false && Date.now() - progress.current.at > PREPARATION_STALL_MS) {
        next = { state: 'failed', done: next.done, total: next.total };
      }
    } else {
      progress.current = { done: -1, at: Date.now() };
    }
    if (next.state === 'ready') installFailed.current = false;
    latest.current = next;
    setReadiness(next);
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      setReadiness({ state: 'unsupported' });
      return;
    }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watched = new Set<ServiceWorker>();

    const watch = (w: ServiceWorker | null | undefined) => {
      if (!w || watched.has(w)) return;
      watched.add(w);
      w.addEventListener('statechange', () => {
        if (w.state === 'redundant' && navigator.serviceWorker.controller !== w) {
          // Instalação abortada (ex.: arquivo não baixado). A versão atual continua intacta.
          installFailed.current = true;
        }
        void refresh();
      });
    };

    const loop = async () => {
      if (stopped) return;
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          watch(reg.installing);
          watch(reg.waiting);
          if (!(reg as unknown as { __gvpsWatched?: boolean }).__gvpsWatched) {
            (reg as unknown as { __gvpsWatched?: boolean }).__gvpsWatched = true;
            reg.addEventListener('updatefound', () => { installFailed.current = false; watch(reg.installing); void refresh(); });
          }
        }
        await refresh();
      } catch { /* ignore */ }
      if (stopped) return;
      const r = latest.current;
      const delay = r.state === 'preparing' || r.state === 'checking' ? 2000 : 30000;
      clearTimeout(timer);
      timer = setTimeout(loop, delay);
    };

    void loop();
    const onChange = () => void refresh();
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
    window.addEventListener('online', onChange);
    window.addEventListener('offline', onChange);
    return () => {
      stopped = true;
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('controllerchange', onChange);
      window.removeEventListener('online', onChange);
      window.removeEventListener('offline', onChange);
    };
  }, [refresh]);

  const retry = useCallback(async () => {
    setRetrying(true);
    installFailed.current = false;
    progress.current = { done: -1, at: Date.now() };
    try {
      await retryOfflinePreparation();
    } finally {
      setRetrying(false);
      await refresh();
    }
  }, [refresh]);

  return { readiness, retry, retrying };
}
