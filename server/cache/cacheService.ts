interface CacheAdapter {
  readonly type: 'memory';
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlSeconds?: number): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
  deleteMatching(test: (key: string) => boolean): Promise<void>;
}

export class InMemoryCacheAdapter implements CacheAdapter {
  public readonly type = 'memory';
  private store = new Map<string, { value: unknown; expiresAt: number }>();

  public async get<T>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  public async set<T>(key: string, value: T, ttlSeconds = 60): Promise<void> {
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  public async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  public async deleteMatching(test: (key: string) => boolean): Promise<void> {
    for (const key of [...this.store.keys()]) if (test(key)) this.store.delete(key);
  }

  public async clear(): Promise<void> {
    this.store.clear();
  }
}

// The desktop app runs one server process, so an in-memory map is the whole cache. The old optional Redis client
// (REDIS_URL) is in _archive/cleanup-9D/test-only-code.patch.
export const cacheService = new InMemoryCacheAdapter();
