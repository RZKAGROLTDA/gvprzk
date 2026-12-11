/**
 * Preparação do uso offline (app shell no precache do Workbox).
 *
 * "Pronto" só é declarado quando TODAS as condições abaixo são verdadeiras:
 * - existe um Service Worker ativo controlando a página;
 * - não há outro Service Worker instalando/aguardando;
 * - todos os arquivos do manifesto de precache desse Service Worker estão no cache;
 * - o arquivo principal da página atual faz parte desse manifesto (página e SW da mesma versão).
 *
 * Este módulo apenas LÊ o cache; nunca apaga caches nem dados locais.
 */

export type OfflineReadiness =
  | { state: 'unsupported' }
  | { state: 'checking' }
  | { state: 'preparing'; done: number; total: number }
  | { state: 'update-pending'; total: number }
  | { state: 'ready'; total: number }
  | { state: 'failed'; done: number; total: number };

const MANIFEST_KEY = 'gvps-offline-manifest-v1';
const PRECACHE_PREFIX = 'workbox-precache-';

/** Converte o sw.js gerado pelo Workbox na lista de chaves de cache do precache. */
export const parsePrecacheManifest = (swText: string, scope: string): string[] => {
  const keys: string[] = [];
  const re = /\{\s*"?url"?\s*:\s*"([^"]+)"\s*,\s*"?revision"?\s*:\s*(null|"([^"]*)")\s*\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(swText))) {
    const url = new URL(m[1], scope);
    if (m[3]) url.searchParams.set('__WB_REVISION__', m[3]);
    keys.push(url.href);
  }
  return Array.from(new Set(keys));
};

/** Regra de decisão (pura, testável). */
export const evaluateReadiness = (input: {
  hasController: boolean;
  hasActive: boolean;
  installing: boolean;
  installFailed: boolean;
  manifest: string[] | null;
  cachedKeys: Set<string>;
  pageEntry: string | null;
}): OfflineReadiness => {
  const total = input.manifest?.length ?? 0;
  const done = input.manifest ? input.manifest.filter((k) => input.cachedKeys.has(k)).length : 0;
  if (input.installFailed) return { state: 'failed', done, total };
  if (!input.manifest || total === 0) return input.installing ? { state: 'preparing', done: 0, total: 0 } : { state: 'checking' };
  if (input.installing || !input.hasActive || !input.hasController || done < total) {
    return { state: 'preparing', done, total };
  }
  if (input.pageEntry && !input.manifest.includes(input.pageEntry)) return { state: 'update-pending', total };
  return { state: 'ready', total };
};

const manifestByWorker = new WeakMap<object, string[]>();

const readStoredManifest = (): string[] | null => {
  try {
    const v = JSON.parse(localStorage.getItem(MANIFEST_KEY) || 'null');
    return Array.isArray(v) && v.every((x) => typeof x === 'string') ? v : null;
  } catch {
    return null;
  }
};

/** Manifesto do Service Worker informado (rede quando online; cópia local quando offline). */
export const loadManifestFor = async (worker: ServiceWorker | null, scope: string): Promise<string[] | null> => {
  if (!worker) return readStoredManifest();
  const memo = manifestByWorker.get(worker);
  if (memo) return memo;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return readStoredManifest();
  try {
    const res = await fetch(worker.scriptURL, { cache: 'no-store' });
    if (!res.ok) return readStoredManifest();
    const keys = parsePrecacheManifest(await res.text(), scope);
    if (keys.length === 0) return readStoredManifest();
    manifestByWorker.set(worker, keys);
    return keys;
  } catch {
    return readStoredManifest();
  }
};

const rememberManifest = (keys: string[]) => {
  try { localStorage.setItem(MANIFEST_KEY, JSON.stringify(keys)); } catch { /* ignore */ }
};

export const readPrecachedKeys = async (): Promise<Set<string>> => {
  const out = new Set<string>();
  if (typeof caches === 'undefined') return out;
  try {
    const names = (await caches.keys()).filter((n) => n.startsWith(PRECACHE_PREFIX));
    for (const name of names) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) out.add(req.url);
    }
  } catch { /* ignore */ }
  return out;
};

const currentPageEntry = (): string | null => {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  if (!el?.src) return null;
  const u = new URL(el.src, location.href);
  // Em desenvolvimento o arquivo principal não faz parte do precache.
  return u.pathname.startsWith('/assets/') ? u.href : null;
};

/** Situação atual deste aparelho. `installFailed` vem de quem observa o Service Worker. */
export const getOfflineReadiness = async (installFailed = false): Promise<OfflineReadiness> => {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || typeof caches === 'undefined') {
    return { state: 'unsupported' };
  }
  let reg: ServiceWorkerRegistration | undefined;
  try { reg = await navigator.serviceWorker.getRegistration(); } catch { reg = undefined; }
  if (!reg) return installFailed ? { state: 'failed', done: 0, total: 0 } : { state: 'checking' };
  const target = reg.installing || reg.waiting || reg.active;
  const manifest = await loadManifestFor(target, reg.scope);
  const result = evaluateReadiness({
    hasController: !!navigator.serviceWorker.controller,
    hasActive: !!reg.active,
    installing: !!(reg.installing || reg.waiting),
    installFailed,
    manifest,
    cachedKeys: await readPrecachedKeys(),
    pageEntry: currentPageEntry(),
  });
  if (result.state === 'ready' && manifest) rememberManifest(manifest);
  return result;
};

/**
 * Tentar novamente: pede ao navegador uma nova instalação e, se o Service Worker
 * ativo estiver com arquivos faltando, baixa SOMENTE os arquivos faltantes para o
 * mesmo cache. Nada é apagado.
 */
export const retryOfflinePreparation = async (): Promise<void> => {
  if (!('serviceWorker' in navigator) || navigator.onLine === false) return;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
    return;
  }
  await reg.update().catch(() => undefined);
  if (reg.installing || reg.waiting || !reg.active) return;
  const manifest = await loadManifestFor(reg.active, reg.scope);
  if (!manifest) return;
  const cached = await readPrecachedKeys();
  const name = (await caches.keys()).find((n) => n.startsWith(PRECACHE_PREFIX));
  if (!name) return;
  const cache = await caches.open(name);
  const missing = manifest.filter((k) => !cached.has(k));
  // Arquivos versionados pelo nome (hash) podem ser baixados diretamente.
  for (const key of missing.filter((k) => !k.includes('__WB_REVISION__'))) {
    try {
      const res = await fetch(key, { cache: 'no-store' });
      if (res.ok) await cache.put(key, res);
    } catch { /* continua com os demais */ }
  }
  // Arquivos com revisão (ex.: index.html) só podem vir de uma instalação completa:
  // registra novamente o mesmo Service Worker. O cache existente é mantido.
  if (missing.some((k) => k.includes('__WB_REVISION__'))) {
    await reg.unregister().catch(() => undefined);
    await navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  }
};
