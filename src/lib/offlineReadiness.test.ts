import { describe, it, expect } from 'vitest';
import { evaluateReadiness, parsePrecacheManifest } from './offlineReadiness';

const scope = 'https://gvprzk.lovable.app/';
const sw = 'define(["./workbox-x"],function(e){e.precacheAndRoute([{url:"assets/a.js",revision:null},{url:"assets/b.css",revision:null},{url:"index.html",revision:"r1"}],{})});';

describe('offline readiness', () => {
  const manifest = parsePrecacheManifest(sw, scope);
  const base = { hasController: true, hasActive: true, installing: false, installFailed: false, manifest, pageEntry: `${scope}assets/a.js` };

  it('reads the generated precache list with Workbox cache keys', () => {
    expect(manifest).toEqual([`${scope}assets/a.js`, `${scope}assets/b.css`, `${scope}index.html?__WB_REVISION__=r1`]);
  });
  it('shows real progress while files are still missing', () => {
    expect(evaluateReadiness({ ...base, cachedKeys: new Set([manifest[0]]) })).toEqual({ state: 'preparing', done: 1, total: 3 });
  });
  it('is ready only when every file is stored and the service worker controls the page', () => {
    const all = new Set(manifest);
    expect(evaluateReadiness({ ...base, cachedKeys: all })).toEqual({ state: 'ready', total: 3 });
    expect(evaluateReadiness({ ...base, cachedKeys: all, hasController: false }).state).toBe('preparing');
    expect(evaluateReadiness({ ...base, cachedKeys: all, installing: true }).state).toBe('preparing');
    expect(evaluateReadiness({ ...base, cachedKeys: all, hasActive: false }).state).toBe('preparing');
  });
  it('an older index.html revision does not count as stored', () => {
    const old = new Set([manifest[0], manifest[1], `${scope}index.html?__WB_REVISION__=r0`]);
    expect(evaluateReadiness({ ...base, cachedKeys: old })).toEqual({ state: 'preparing', done: 2, total: 3 });
  });
  it('reports a failed installation', () => {
    expect(evaluateReadiness({ ...base, cachedKeys: new Set(), installFailed: true })).toEqual({ state: 'failed', done: 0, total: 3 });
  });
  it('a page older than the stored version waits for the update instead of reporting ready', () => {
    expect(evaluateReadiness({ ...base, cachedKeys: new Set(manifest), pageEntry: `${scope}assets/old.js` }).state).toBe('update-pending');
  });
});
