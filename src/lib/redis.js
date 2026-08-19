import Redis from "ioredis";

const KEY_PREFIX = "secret:";

/**
 * Serverless functions can be invoked many times against a "warm" instance
 * that reuses its process between requests, or spun up fresh ("cold start")
 * at any time. If we called `new Redis(...)` at module load in the normal
 * way, a warm instance would still only make one connection — fine — but
 * under concurrent cold starts you can rack up far more open connections
 * than a normal long-running server would, since each fresh instance opens
 * its own. Stashing the client on `globalThis` means a warm instance reuses
 * its existing connection across invocations instead of reconnecting.
 * (This is the same pattern commonly used for DB clients in Next.js API
 * routes on Vercel — not specific to Redis.)
 */
function getRedis() {
  if (!globalThis.__secretShareRedis) {
    globalThis.__secretShareRedis = new Redis(
      process.env.REDIS_URL ?? "redis://localhost:6379",
      { maxRetriesPerRequest: 3 },
    );
  }
  return globalThis.__secretShareRedis;
}

const BURN_SCRIPT = `
local value = redis.call("GET", KEYS[1])
if value then
  redis.call("DEL", KEYS[1])
end
return value
`;

export async function saveSecret(id, secret, ttlSeconds) {
  await getRedis().set(KEY_PREFIX + id, JSON.stringify(secret), "EX", ttlSeconds);
}

export async function burnSecret(id) {
  const raw = await getRedis().eval(BURN_SCRIPT, 1, KEY_PREFIX + id);
  if (!raw) return null;
  return JSON.parse(raw);
}

export async function deleteSecret(id) {
  const deleted = await getRedis().del(KEY_PREFIX + id);
  return deleted === 1;
}
