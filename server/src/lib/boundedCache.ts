/**
 * A small in-memory cache with a time-to-live and a maximum number of entries. Each `set` drops
 * the expired entries (sized for a few hundred entries at most); when still full,
 * the least recently used entry goes, where TTLCache (cache.ts) with `maxEntries` drops the
 * oldest set. Used by the story previews (one entry per story, which a crawler walking the
 * site would otherwise cycle through); it has no in-flight dedupe, which TTLCache's `cached()` has.
 */
export class BoundedCache<T> {
  private store = new Map<string, { value: T; expiresAt: number }>()

  constructor(
    private readonly maxEntries: number,
    private readonly ttlMs: number,
  ) {}

  get(key: string): T | undefined {
    const entry = this.store.get(key)
    if (!entry) return undefined
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key)
      return undefined
    }
    // Re-insert so Map order is least recently used first
    this.store.delete(key)
    this.store.set(key, entry)
    return entry.value
  }

  set(key: string, value: T): void {
    // Expired entries go here too, not only when their key is read again: a crawler walking the site
    // never asks twice, and the cache would otherwise sit full of dead entries (a page or image each)
    const now = Date.now()
    for (const [k, entry] of this.store) {
      if (now > entry.expiresAt) this.store.delete(k)
    }
    this.store.delete(key)
    this.store.set(key, { value, expiresAt: now + this.ttlMs })
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value as string
      this.store.delete(oldest)
    }
  }

  get size(): number {
    return this.store.size
  }

  clear(): void {
    this.store.clear()
  }
}
