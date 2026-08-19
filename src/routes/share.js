import { Router } from "express";
import { nanoid } from "nanoid";
import { saveSecret, burnSecret } from "../lib/redis.js";

const MAX_TTL_SECONDS = Number(process.env.MAX_TTL_SECONDS ?? 604_800); // 7 days
const MAX_PAYLOAD_BYTES = Number(process.env.MAX_PAYLOAD_BYTES ?? 65_536); // 64KB
const MIN_TTL_SECONDS = 60;

export const shareRoutes = Router();

shareRoutes.post("/share", async (req, res) => {
  const { ciphertext, iv, ttlSeconds, wrappedKey, wrappedKeyIv, passphraseSalt, passphraseIterations } = req.body ?? {};

  if (typeof ciphertext !== "string" || typeof iv !== "string") {
    return res.status(400).json({ error: "ciphertext and iv are required strings" });
  }

  if (ciphertext.length > MAX_PAYLOAD_BYTES) {
    return res.status(413).json({ error: `Payload exceeds ${MAX_PAYLOAD_BYTES} bytes` });
  }

  const ttl = Math.floor(ttlSeconds);
  if (!Number.isFinite(ttl) || ttl < MIN_TTL_SECONDS || ttl > MAX_TTL_SECONDS) {
    return res.status(400).json({
      error: `ttlSeconds must be between ${MIN_TTL_SECONDS} and ${MAX_TTL_SECONDS}`,
    });
  }

  const passphraseFields = [wrappedKey, wrappedKeyIv, passphraseSalt, passphraseIterations];
  const hasPassphrase = passphraseFields.some((f) => f !== undefined);
  const hasAllPassphraseFields =
    typeof wrappedKey === "string" &&
    typeof wrappedKeyIv === "string" &&
    typeof passphraseSalt === "string" &&
    typeof passphraseIterations === "number";
  if (hasPassphrase && !hasAllPassphraseFields) {
    return res.status(400).json({
      error: "wrappedKey, wrappedKeyIv, passphraseSalt and passphraseIterations must all be provided together",
    });
  }

  const id = nanoid(21); // ~126 bits of entropy — not guessable

  const record = {
    ciphertext,
    iv,
    createdAt: Date.now(),
    ...(hasAllPassphraseFields ? { wrappedKey, wrappedKeyIv, passphraseSalt, passphraseIterations } : {}),
  };

  await saveSecret(id, record, ttl);

  res.status(201).json({ id, expiresAt: Date.now() + ttl * 1000 });
});

shareRoutes.get("/share/:id", async (req, res) => {
  const secret = await burnSecret(req.params.id);

  if (!secret) {
    // Deliberately identical response whether the id never existed, already
    // expired, or was already viewed — don't leak which case it was.
    return res.status(404).json({ error: "This secret does not exist or has already been viewed" });
  }

  res.status(200).json(secret);
});
