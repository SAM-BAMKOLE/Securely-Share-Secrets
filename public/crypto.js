// Everything in this file runs in the recipient's/creator's browser.
// The server never sees a plaintext secret, a data key, or a passphrase.

const PBKDF2_ITERATIONS_DEFAULT = 250_000;

function bufToBase64url(buf) {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64urlToBuf(b64url) {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function generateDataKey() {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

async function encryptText(text, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(text);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  return { ciphertext: bufToBase64url(ciphertext), iv: bufToBase64url(iv) };
}

async function decryptText(ciphertextB64, ivB64, key) {
  const ciphertext = base64urlToBuf(ciphertextB64);
  const iv = base64urlToBuf(ivB64);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return new TextDecoder().decode(plainBuf);
}

async function exportKeyRaw(key) {
  return crypto.subtle.exportKey("raw", key);
}

async function importKeyRaw(rawBuf) {
  return crypto.subtle.importKey("raw", rawBuf, "AES-GCM", true, ["encrypt", "decrypt"]);
}

async function deriveKeyFromPassphrase(passphrase, saltBuf, iterations) {
  const passphraseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: saltBuf, iterations, hash: "SHA-256" },
    passphraseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptForShare(secretText, passphrase) {
  const dataKey = await generateDataKey();
  const { ciphertext, iv } = await encryptText(secretText, dataKey);

  if (!passphrase) {
    const rawKey = await exportKeyRaw(dataKey);
    return {
      body: { ciphertext, iv },
      keyFragment: bufToBase64url(rawKey),
    };
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = PBKDF2_ITERATIONS_DEFAULT;
  const wrappingKey = await deriveKeyFromPassphrase(passphrase, salt, iterations);

  const rawDataKey = await exportKeyRaw(dataKey);
  const wrapIv = crypto.getRandomValues(new Uint8Array(12));
  const wrappedKeyBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv: wrapIv }, wrappingKey, rawDataKey);

  return {
    body: {
      ciphertext,
      iv,
      wrappedKey: bufToBase64url(wrappedKeyBuf),
      wrappedKeyIv: bufToBase64url(wrapIv),
      passphraseSalt: bufToBase64url(salt),
      passphraseIterations: iterations,
    },
    keyFragment: null,
  };
}

async function decryptFromShare(secret, keyFragment, passphrase) {
  let dataKey;

  if (secret.wrappedKey) {
    if (!passphrase) throw new Error("This secret requires a passphrase");
    const salt = base64urlToBuf(secret.passphraseSalt);
    const wrappingKey = await deriveKeyFromPassphrase(passphrase, salt, secret.passphraseIterations);
    const wrapIv = base64urlToBuf(secret.wrappedKeyIv);
    const wrappedKeyBuf = base64urlToBuf(secret.wrappedKey);
    let rawDataKey;
    try {
      rawDataKey = await crypto.subtle.decrypt({ name: "AES-GCM", iv: wrapIv }, wrappingKey, wrappedKeyBuf);
    } catch {
      throw new Error("Incorrect passphrase");
    }
    dataKey = await importKeyRaw(rawDataKey);
  } else {
    if (!keyFragment) throw new Error("Missing decryption key in the URL");
    dataKey = await importKeyRaw(base64urlToBuf(keyFragment));
  }

  try {
    return await decryptText(secret.ciphertext, secret.iv, dataKey);
  } catch {
    throw new Error("Decryption failed — wrong key or corrupted data");
  }
}
