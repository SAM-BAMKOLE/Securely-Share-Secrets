import Redis from "ioredis";

function getRedis() {
  if (!globalThis.__secretShareRedis) {
    globalThis.__secretShareRedis = new Redis(
      process.env.REDIS_URL ?? "redis://localhost:6379",
      { maxRetriesPerRequest: 3 },
    );
  }
  return globalThis.__secretShareRedis;
}

const WINDOW_SECONDS = 60;
const MAX_REQUESTS = 20;

/**
 * Fixed-window rate limit via INCR + EXPIRE. Why this has to be Redis and
 * not an in-memory Map: on Vercel, concurrent requests can land on
 * different serverless instances, each with its own process memory. An
 * in-memory counter would only ever see a slice of the real traffic —
 * it would look like it's working in local dev (one process) and do
 * nothing useful in production (many processes). Redis is the one piece
 * of shared state every instance can see, so it's the only place a
 * cross-instance counter can correctly live.
 */
export async function checkRateLimit(ip) {
  const key = `ratelimit:${ip}`;
  const redis = getRedis();

  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, WINDOW_SECONDS);
  }

  return count <= MAX_REQUESTS;
}
