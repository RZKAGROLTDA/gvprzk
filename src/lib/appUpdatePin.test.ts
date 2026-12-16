import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

const cookieWrites: string[] = [];
const respond = (hash: string) =>
  vi.fn(async () => new Response(JSON.stringify({ version: 'dev', buildHash: hash }), { headers: { 'content-type': 'application/json' } }));

beforeEach(() => {
  cookieWrites.length = 0;
  vi.resetModules();
  Object.defineProperty(document, 'cookie', { configurable: true, get: () => '', set: (v: string) => { cookieWrites.push(v); } });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('deployment pin (__dpl) never hides a new publication', () => {
  it('reads version.json without cookies', async () => {
    const fetchMock = respond('dev');
    vi.stubGlobal('fetch', fetchMock);
    const { fetchRemoteVersion } = await import('./appUpdate');
    await fetchRemoteVersion();
    expect((fetchMock.mock.calls[0] as unknown[])[1]).toMatchObject({ credentials: 'omit', cache: 'no-store' });
  });

  it('removes only the __dpl cookie when a newer publication exists', async () => {
    vi.stubGlobal('fetch', respond('newer-build'));
    const { fetchRemoteVersion } = await import('./appUpdate');
    await fetchRemoteVersion();
    expect(cookieWrites).toEqual(['__dpl=; Max-Age=0; Path=/; Secure; SameSite=Lax']);
  });

  it('leaves the cookie alone when the device is already on the published version', async () => {
    vi.stubGlobal('fetch', respond('dev'));
    const { fetchRemoteVersion } = await import('./appUpdate');
    await fetchRemoteVersion();
    expect(cookieWrites).toEqual([]);
  });
});
