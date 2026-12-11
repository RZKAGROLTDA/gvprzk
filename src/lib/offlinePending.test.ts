import { describe, it, expect, beforeEach } from 'vitest';
import { countPendingOfflineActivities, clearLocalStoragePreservingQueue, OFFLINE_QUEUE_KEY } from './offlinePending';

describe('offline pending protection', () => {
  beforeEach(() => localStorage.clear());
  it('counts pending and failed activities in the queue', () => {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify({ syncQueue: [{ id: 1 }, { id: 2, syncError: true }] }));
    expect(countPendingOfflineActivities()).toBe(2);
  });
  it('no pending activities allows the action', () => {
    expect(countPendingOfflineActivities()).toBe(0);
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify({ syncQueue: [] }));
    expect(countPendingOfflineActivities()).toBe(0);
  });
  it('clearing local data never removes the queue', () => {
    const q = JSON.stringify({ syncQueue: [{ id: 1 }] });
    localStorage.setItem(OFFLINE_QUEUE_KEY, q);
    localStorage.setItem('other', 'x');
    clearLocalStoragePreservingQueue();
    expect(localStorage.getItem(OFFLINE_QUEUE_KEY)).toBe(q);
    expect(localStorage.getItem('other')).toBeNull();
  });
});
