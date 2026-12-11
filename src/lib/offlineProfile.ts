/**
 * Perfil mínimo para abrir o app sem internet.
 *
 * - Guarda somente os campos que o servidor já devolveu ao liberar o acesso
 *   (sem senha, token, e-mail ou credencial).
 * - Vinculado ao usuário da sessão local: outro usuário nunca o recebe.
 * - Usado apenas quando NÃO há conexão; com internet o perfil vem sempre do servidor
 *   e as permissões continuam decididas pelo servidor (RLS/has_role).
 * - Expira em OFFLINE_PROFILE_MAX_AGE_MS e é apagado ao sair ou trocar de usuário.
 */

export interface OfflineProfileData {
  id: string;
  user_id: string;
  name: string;
  role: string;
  filial_id: string | null;
  filial_nome: string | null;
  approval_status: 'pending' | 'approved' | 'rejected';
}

interface StoredRecord {
  userId: string;
  savedAt: number;
  profile: OfflineProfileData;
}

export const OFFLINE_PROFILE_KEY = 'gvps-offline-profile-v1';
export const OFFLINE_PROFILE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const pick = (p: Partial<OfflineProfileData>, userId: string): OfflineProfileData | null => {
  if (!p || typeof p.id !== 'string' || p.user_id !== userId) return null;
  const status = p.approval_status;
  if (status !== 'pending' && status !== 'approved' && status !== 'rejected') return null;
  return {
    id: p.id,
    user_id: p.user_id,
    name: typeof p.name === 'string' ? p.name : '',
    role: typeof p.role === 'string' ? p.role : '',
    filial_id: typeof p.filial_id === 'string' ? p.filial_id : null,
    filial_nome: typeof p.filial_nome === 'string' ? p.filial_nome : null,
    approval_status: status,
  };
};

export const saveOfflineProfile = (userId: string, profile: Partial<OfflineProfileData>, now = Date.now()) => {
  const clean = pick(profile, userId);
  if (!clean) return;
  try {
    localStorage.setItem(OFFLINE_PROFILE_KEY, JSON.stringify({ userId, savedAt: now, profile: clean } satisfies StoredRecord));
  } catch { /* armazenamento indisponível: apenas não haverá abertura offline */ }
};

/** Atualiza só o nome da filial do registro do mesmo usuário. */
export const saveOfflineFilialName = (userId: string, filialId: string, nome: string | null) => {
  const current = readOfflineProfile(userId);
  if (!current || current.filial_id !== filialId) return;
  saveOfflineProfile(userId, { ...current, filial_nome: nome });
};

export const readOfflineProfile = (userId: string | null, now = Date.now()): OfflineProfileData | null => {
  if (!userId) return null;
  try {
    const rec = JSON.parse(localStorage.getItem(OFFLINE_PROFILE_KEY) || 'null') as StoredRecord | null;
    if (!rec || rec.userId !== userId) return null;
    if (!Number.isFinite(rec.savedAt) || now - rec.savedAt > OFFLINE_PROFILE_MAX_AGE_MS || rec.savedAt > now + 60_000) return null;
    return pick(rec.profile, userId);
  } catch {
    return null;
  }
};

/** Apaga o registro salvo, exceto se pertencer a `keepUserId`. */
export const clearOfflineProfile = (keepUserId: string | null = null) => {
  try {
    const raw = localStorage.getItem(OFFLINE_PROFILE_KEY);
    if (!raw) return;
    const rec = JSON.parse(raw) as StoredRecord | null;
    if (keepUserId && rec?.userId === keepUserId) return;
    localStorage.removeItem(OFFLINE_PROFILE_KEY);
  } catch {
    try { localStorage.removeItem(OFFLINE_PROFILE_KEY); } catch { /* ignore */ }
  }
};

export const isDeviceOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** Falha de transporte (sem resposta do servidor), não um erro de permissão/dados. */
export const isNetworkFailure = (error: unknown): boolean => {
  const msg = error instanceof Error ? error.message : (error as { message?: string } | null)?.message;
  return typeof msg === 'string' && /Failed to fetch|Load failed|NetworkError|Network request failed|fetch failed/i.test(msg);
};
