import { describe, it, expect, vi, afterEach } from 'vitest';
import { prepareServiceWorkerForUpdate } from './appUpdate';

type Listener = () => void;
const worker = (state: string) => {
  const ls: Listener[] = [];
  return {
    state, scriptURL: 'https://gvprzk.lovable.app/sw.js', postMessage: vi.fn(),
    addEventListener: (_: string, l: Listener) => ls.push(l),
    removeEventListener: (_: string, l: Listener) => { const i = ls.indexOf(l); if (i >= 0) ls.splice(i, 1); },
    set(s: string) { this.state = s; [...ls].forEach((l) => l()); },
  };
};

const install = (reg: Record<string, unknown>) => {
  const sw = { getRegistration: vi.fn(async () => reg), controller: null, register: vi.fn() };
  Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
  const cachesMock = { keys: vi.fn(async () => []), delete: vi.fn(), open: vi.fn() };
  vi.stubGlobal('caches', cachesMock);
  return { sw, cachesMock };
};

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('update installs over the current version', () => {
  it('waits for the new service worker to finish installing and activate, never unregistering or deleting caches', async () => {
    const oldW = worker('activated');
    const newW = worker('installing');
    const reg: Record<string, unknown> = { active: oldW, installing: null, waiting: null, unregister: vi.fn(), update: vi.fn(async () => { reg.installing = newW; }) };
    const { cachesMock } = install(reg);
    let done = false;
    const p = prepareServiceWorkerForUpdate(5000).then((r) => { done = true; return r; });
    await new Promise((r) => setTimeout(r, 0));
    expect(done).toBe(false); // still downloading files
    reg.installing = null; reg.active = newW; newW.set('activating');
    await new Promise((r) => setTimeout(r, 0));
    expect(done).toBe(false); // not active yet
    newW.set('activated');
    expect(await p).toEqual({ ok: true });
    expect(reg.unregister).not.toHaveBeenCalled();
    expect(cachesMock.delete).not.toHaveBeenCalled();
  });

  it('keeps the current version (no reload) when the new installation fails', async () => {
    const oldW = worker('activated');
    const newW = worker('installing');
    const reg: Record<string, unknown> = { active: oldW, installing: null, waiting: null, unregister: vi.fn(), update: vi.fn(async () => { reg.installing = newW; }) };
    const { cachesMock } = install(reg);
    const p = prepareServiceWorkerForUpdate(5000);
    await new Promise((r) => setTimeout(r, 0));
    reg.installing = null; newW.set('redundant');
    expect(await p).toEqual({ ok: false, reason: 'unavailable' });
    expect(reg.unregister).not.toHaveBeenCalled();
    expect(cachesMock.delete).not.toHaveBeenCalled();
  });

  it('gives up without reloading when installation never finishes', async () => {
    const newW = worker('installing');
    const reg: Record<string, unknown> = { active: worker('activated'), installing: null, waiting: null, unregister: vi.fn(), update: vi.fn(async () => { reg.installing = newW; }) };
    install(reg);
    expect(await prepareServiceWorkerForUpdate(20)).toEqual({ ok: false, reason: 'unavailable' });
  });
});
