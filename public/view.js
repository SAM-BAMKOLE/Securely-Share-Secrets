const params = new URLSearchParams(location.search);
const id = params.get("id");
const keyFragment = location.hash ? location.hash.slice(1) : null;

const sub = document.getElementById("sub");
const errorBox = document.getElementById("error");
const secretBox = document.getElementById("secretBox");
const passphraseGate = document.getElementById("passphraseGate");
const confirmGate = document.getElementById("confirmGate");

function showError(msg) {
  errorBox.style.display = "block";
  errorBox.textContent = msg;
  confirmGate.style.display = "none";
  passphraseGate.style.display = "none";
}

if (!id) {
  showError("No secret id in the URL.");
} else {
  confirmGate.style.display = "block";
}

document.getElementById("confirmBtn")?.addEventListener("click", async () => {
  confirmGate.style.display = "none";
  await revealSecret(null);
});

document.getElementById("unlockBtn")?.addEventListener("click", async () => {
  const passphrase = document.getElementById("passphrase").value;
  await finishDecrypt(window.__pendingSecret, passphrase);
});

async function revealSecret(passphrase) {
  try {
    const res = await fetch(`/share/${id}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "This secret does not exist or has already been viewed");
    }
    const secret = await res.json();
    await finishDecrypt(secret, passphrase);
  } catch (err) {
    showError(err.message);
  }
}

async function finishDecrypt(secret, passphrase) {
  if (!secret) return;

  if (secret.wrappedKey && !passphrase) {
    window.__pendingSecret = secret;
    passphraseGate.style.display = "block";
    sub.textContent = "Enter the passphrase to decrypt.";
    return;
  }

  try {
    const plaintext = await decryptFromShare(secret, keyFragment, passphrase);
    passphraseGate.style.display = "none";
    secretBox.style.display = "block";
    secretBox.textContent = plaintext;
    sub.textContent = "This secret has been deleted from the server.";
  } catch (err) {
    showError(err.message);
  }
}
