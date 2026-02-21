import * as fs from 'fs';
import * as path from 'path';

interface FrameIndexEntry {
  timestamp: string;
  importance: number;
  tags: string;
  content: string;
  updatedAt: string;
}

type FrameIndex = Record<string, FrameIndexEntry>;

interface CacheEntry<T> {
  data: T;
  expiry: number;
}

class TimedCache<T> {
  private cache = new Map<string, CacheEntry<T>>();
  private ttl: number;

  constructor(ttlMs: number = 30000) {
    this.ttl = ttlMs;
  }

  get(key: string): T | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiry) {
      this.cache.delete(key);
      return undefined;
    }
    return entry.data;
  }

  set(key: string, data: T, ttl?: number): void {
    this.cache.set(key, {
      data,
      expiry: Date.now() + (ttl ?? this.ttl),
    });
  }

  invalidate(key: string): void {
    this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }
}

const frameIndexCache = new TimedCache<FrameIndex>(30000);

export function getFrameIndex(brainPath: string): FrameIndex {
  const resolved = brainPath.replace(/^~/, process.env.HOME || '');
  const cacheKey = `frameIndex:${resolved}`;
  
  const cached = frameIndexCache.get(cacheKey);
  if (cached) return cached;

  const frameIndexPath = path.join(path.dirname(resolved), 'memory', 'frame-index.json');
  let frameIndex: FrameIndex = {};

  if (fs.existsSync(frameIndexPath)) {
    try {
      frameIndex = JSON.parse(fs.readFileSync(frameIndexPath, 'utf8'));
    } catch {}
  }

  frameIndexCache.set(cacheKey, frameIndex);
  return frameIndex;
}

export function invalidateFrameIndex(brainPath: string): void {
  const resolved = brainPath.replace(/^~/, process.env.HOME || '');
  frameIndexCache.invalidate(`frameIndex:${resolved}`);
}

export function invalidateAllCaches(): void {
  frameIndexCache.clear();
}
