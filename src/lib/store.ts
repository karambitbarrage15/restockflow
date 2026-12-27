import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AppState } from "../types/domain.ts";
import { createSeedState } from "../data/seed.ts";

const STORE_PATH =
  process.env.VERCEL === "1" || process.env.NOW_REGION
    ? path.join(os.tmpdir(), "restockflow-data", "store.json")
    : path.join(process.cwd(), "data", "store.json");

const globalLock = globalThis as typeof globalThis & {
  __rfWriteQueue?: Promise<unknown>;
};

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const previous = globalLock.__rfWriteQueue ?? Promise.resolve();
  const next = previous.then(fn, fn);
  globalLock.__rfWriteQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function writeAtomic(state: AppState): Promise<void> {
  const dir = path.dirname(STORE_PATH);
  await mkdir(dir, { recursive: true });
  const tmpPath = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmpPath, JSON.stringify(state, null, 2), "utf8");
  await rename(tmpPath, STORE_PATH);
}

async function readOrInitUnlocked(): Promise<AppState> {
  try {
    const raw = await readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as AppState;
    if (
      parsed &&
      typeof parsed === "object" &&
      Array.isArray(parsed.skus) &&
      Array.isArray(parsed.suppliers) &&
      Array.isArray(parsed.quotes)
    ) {
      if (!Array.isArray(parsed.escalations)) {
        parsed.escalations = [];
      }
      return parsed;
    }
  } catch {
    // Missing or unreadable store -> initialize fresh demo seed
  }
  const seed = createSeedState();
  await writeAtomic(seed);
  return seed;
}

export async function readStore(): Promise<AppState> {
  return enqueue(() => readOrInitUnlocked());
}

export async function mutateStore<T>(
  mutator: (current: AppState) => { state: AppState; result: T } | Promise<{ state: AppState; result: T }>
): Promise<{ state: AppState; result: T }> {
  return enqueue(async () => {
    const current = await readOrInitUnlocked();
    const { state, result } = await mutator(current);
    state.lastUpdatedAt = new Date().toISOString();
    await writeAtomic(state);
    return { state, result };
  });
}

export async function resetStore(): Promise<AppState> {
  return enqueue(async () => {
    const seed = createSeedState();
    await writeAtomic(seed);
    return seed;
  });
}
