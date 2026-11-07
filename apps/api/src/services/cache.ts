interface Entry<V> {
  readonly value: V;
  readonly expiresAt: number;
}

export class TtlCache<K, V> {
  readonly #entries = new Map<K, Entry<V>>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 1000,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: K): V | undefined {
    const entry = this.#entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt > this.now()) return entry.value;
    this.#entries.delete(key);
    return undefined;
  }

  set(key: K, value: V): void {
    this.#entries.delete(key);
    if (this.#entries.size >= this.maxEntries) this.#evictOldest();
    this.#entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }

  clear(): void {
    this.#entries.clear();
  }

  #evictOldest(): void {
    const oldestKey = this.#entries.keys().next();
    if (!oldestKey.done) this.#entries.delete(oldestKey.value);
  }
}
