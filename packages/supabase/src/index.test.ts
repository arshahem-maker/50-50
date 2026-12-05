import { describe, expect, it } from 'vitest';

import { createMobileClient, type StorageAdapter } from './index';

describe('supabase package', () => {
  const memory = new Map<string, string>();
  const storage: StorageAdapter = {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => {
      memory.set(key, value);
    },
    removeItem: (key) => {
      memory.delete(key);
    },
  };

  it('builds a mobile client from config and a storage adapter', () => {
    const client = createMobileClient(
      { url: 'http://127.0.0.1:54321', publishableKey: 'sb_publishable_test' },
      storage,
    );
    expect(client).toBeDefined();
    expect(typeof client.from).toBe('function');
  });
});
