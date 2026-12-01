import { prisma } from "./prisma";
import { getDatasetVersion } from "./redis";

const globalForCache = globalThis as unknown as {
  __mapApiCache?: { version: string; store: Map<string, unknown> };
};

export async function getCachedMapData<T>(
  cacheKey: string,
  loader: (datasetId: string) => Promise<T>
): Promise<{ data: T; version: string; datasetId: string }> {
  const version = await getDatasetVersion();
  const datasetId = await getActiveDatasetId();
  if (!datasetId) {
    throw new Error("NO_ACTIVE_DATASET");
  }

  const fullKey = `${datasetId}:${cacheKey}`;
  if (!globalForCache.__mapApiCache || globalForCache.__mapApiCache.version !== version) {
    globalForCache.__mapApiCache = { version, store: new Map() };
  }

  const hit = globalForCache.__mapApiCache.store.get(fullKey);
  if (hit !== undefined) {
    return { data: hit as T, version, datasetId };
  }

  const data = await loader(datasetId);
  globalForCache.__mapApiCache.store.set(fullKey, data);
  return { data, version, datasetId };
}

export async function getActiveDatasetId(): Promise<string | null> {
  const setting = await prisma.setting.findUnique({
    where: { key: "active_dataset_id" },
  });
  if (setting && typeof setting.value === "string" && setting.value) {
    return setting.value;
  }
  const active = await prisma.dataset.findFirst({
    where: { status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return active?.id ?? null;
}

export function pickMonthValue(annual: number, monthly: number[], month: number): number {
  if (month >= 1 && month <= 12) {
    return monthly[month - 1] ?? 0;
  }
  return annual;
}

export function sumMonthlyArrays(arrays: number[][]): number[] {
  const out = new Array<number>(12).fill(0);
  for (const arr of arrays) {
    for (let i = 0; i < 12; i++) {
      out[i] += arr[i] ?? 0;
    }
  }
  return out;
}
