/**
 * Lightweight In-Memory View Cache for Web Workbench State.
 * Preserves computed projections, simulation runs, and UI state across tab switches.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

const cache = new Map<string, unknown>();

/**
 * Retrieve a previously cached value by key.
 */
export function getCached<T>(key: string): T | undefined {
  return cache.get(key) as T | undefined;
}

/**
 * Store a typed value in the in-memory view cache.
 */
export function setCached<T>(key: string, value: T): void {
  cache.set(key, value);
}

/**
 * Clear all cached entries, or only entries belonging to a specific model (`${modelId}:`).
 */
export function clearModelCache(modelId?: string): void {
  if (!modelId) {
    cache.clear();
    return;
  }
  const needle = `${modelId}:`;
  for (const key of cache.keys()) {
    if (key.includes(needle)) {
      cache.delete(key);
    }
  }
}
