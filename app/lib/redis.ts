import { Redis } from "@upstash/redis";

interface RedisLike {
  get<T = string>(key: string): Promise<T | null>;
  set(key: string, value: unknown, opts?: { ex?: number }): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
}

const isProd = process.env.NODE_ENV === "production";
const redisUrl =
  process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
const redisToken =
  process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
const hasUpstash = Boolean(redisUrl && redisToken);

// In-memory fallback ONLY for local development when Upstash Dev isn't configured yet
const globalForDevRedis = globalThis as unknown as {
  __devRedisStore?: Map<string, { value: unknown; expiresAt: number | null }>;
};

function createDevMemoryRedis(): RedisLike {
  if (!globalForDevRedis.__devRedisStore) {
    globalForDevRedis.__devRedisStore = new Map();
  }
  const store = globalForDevRedis.__devRedisStore;

  const getValid = (key: string) => {
    const entry = store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      store.delete(key);
      return null;
    }
    return entry;
  };

  return {
    async get<T = string>(key: string): Promise<T | null> {
      const entry = getValid(key);
      return entry ? (entry.value as T) : null;
    },
    async set(key: string, value: unknown, opts?: { ex?: number }) {
      const expiresAt = opts?.ex ? Date.now() + opts.ex * 1000 : null;
      store.set(key, { value, expiresAt });
      return "OK";
    },
    async del(...keys: string[]) {
      let count = 0;
      for (const k of keys) {
        if (store.delete(k)) count++;
      }
      return count;
    },
    async incr(key: string) {
      const entry = getValid(key);
      const next = (entry ? Number(entry.value) || 0 : 0) + 1;
      store.set(key, { value: next, expiresAt: entry?.expiresAt ?? null });
      return next;
    },
    async expire(key: string, seconds: number) {
      const entry = getValid(key);
      if (!entry) return 0;
      entry.expiresAt = Date.now() + seconds * 1000;
      return 1;
    },
  };
}

let redisInstance: RedisLike;

if (hasUpstash) {
  redisInstance = new Redis({
    url: redisUrl,
    token: redisToken,
  }) as unknown as RedisLike;
} else if (isProd) {
  // Fail-closed in production: any Redis call throws if Upstash is not configured
  const fail = async (): Promise<never> => {
    throw new Error(
      "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required in production"
    );
  };
  redisInstance = {
    get: fail,
    set: fail,
    del: fail,
    incr: fail,
    expire: fail,
  };
} else {
  redisInstance = createDevMemoryRedis();
}

export const redis: RedisLike = redisInstance;
export const isRedisConfigured = hasUpstash;

// Helper for map cache invalidation across instances
export const DATASET_VERSION_KEY = "map:dataset_version";

export async function getDatasetVersion(): Promise<string> {
  try {
    const v = await redis.get<string | number>(DATASET_VERSION_KEY);
    return v !== null && v !== undefined ? String(v) : "1";
  } catch {
    return "1";
  }
}

export async function bumpDatasetVersion(): Promise<number> {
  return redis.incr(DATASET_VERSION_KEY);
}
