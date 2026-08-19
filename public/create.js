const form = document.getElementById("form");
const submitBtn = document.getElementById("submit");
const errorBox = document.getElementById("error");
const resultBox = document.getElementById("result");

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorBox.style.display = "none";
  resultBox.style.display = "none";
  submitBtn.disabled = true;
  submitBtn.textContent = "Encrypting...";

  try {
    const secretText = document.getElementById("secret").value;
    const ttlSeconds = Number(document.getElementById("ttl").value);
    const passphrase = document.getElementById("passphrase").value || null;

    const { body, keyFragment } = await encryptForShare(secretText, passphrase);

    const res = await fetch("/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, ttlSeconds }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Server error (${res.status})`);
    }

    const { id } = await res.json();
    const url = keyFragment
      ? `${location.origin}/view.html?id=${id}#${keyFragment}`
      : `${location.origin}/view.html?id=${id}`;

    resultBox.style.display = "block";
    resultBox.innerHTML = `
      <div>${url}</div>
      <div class="hint">${
        keyFragment
          ? "Anyone with this link can view it once. Send it over a trusted channel."
          : "Share this link and the passphrase separately (e.g. link by email, passphrase by text)."
      }</div>
    `;
    form.reset();
  } catch (err) {
    errorBox.style.display = "block";
    errorBox.textContent = err.message;
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Create secure link";
  }
});
