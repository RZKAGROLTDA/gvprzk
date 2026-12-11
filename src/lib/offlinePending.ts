/**
 * Proteção das atividades offline contra limpeza de dados locais
 * (Sair, Limpar Cache, reset). Lê a mesma fila usada por useOffline.
 */
export const OFFLINE_QUEUE_KEY = 'visitapp_offline_data';

export const countPendingOfflineActivities = (): number => {
  try {
    const data = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || 'null');
    return Array.isArray(data?.syncQueue) ? data.syncQueue.length : 0;
  } catch {
    // Conteúdo ilegível: tratar como pendente para nunca apagar por engano.
    return localStorage.getItem(OFFLINE_QUEUE_KEY) ? 1 : 0;
  }
};

export const pendingBlockMessage = (count: number) =>
  `${count === 1 ? 'Existe 1 atividade' : `Existem ${count} atividades`} aguardando sincronização. ` +
  'Volte, conecte-se e use Sincronizar ou Tentar novamente no indicador offline antes de continuar.';

/** Limpa o armazenamento local, mantendo sempre a fila de atividades offline. */
export const clearLocalStoragePreservingQueue = () => {
  const queue = localStorage.getItem(OFFLINE_QUEUE_KEY);
  localStorage.clear();
  if (queue !== null) localStorage.setItem(OFFLINE_QUEUE_KEY, queue);
};
