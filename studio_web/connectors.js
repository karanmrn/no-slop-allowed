(() => {
  const panel = document.querySelector("#connector-settings");
  const dialog = document.querySelector("#settings-dialog");
  const brief = document.querySelector("#brief");
  panel.innerHTML = `
    <details class="brief-connector">
      <summary>GitHub</summary>
      <form data-service="github" data-source="GitHub README" aria-label="Import GitHub README">
        <p>Add the README from a public repository to your brief.</p>
        <label>Repository URL
          <input name="url" type="url" maxlength="2048" placeholder="https://github.com/owner/repo" required>
        </label>
        <button type="submit">Import README</button>
        <p role="status"></p>
      </form>
    </details>
    <details class="brief-connector">
      <summary>Google Docs</summary>
      <form data-service="google-docs" data-source="Google Doc" aria-label="Import Google Doc">
        <p>Add text from a document that anyone with the link can view and download.</p>
        <label>Document URL
          <input name="url" type="url" maxlength="2048" placeholder="https://docs.google.com/document/d/…" required>
        </label>
        <button type="submit">Import document</button>
        <p role="status"></p>
      </form>
    </details>
    <details class="brief-connector">
      <summary>Lovable</summary>
      <div class="lovable-connector">
        <p>Open the current brief in Lovable as a prompt for a new project. Review it there before sending.</p>
        <a target="_blank" rel="noopener noreferrer" role="link" aria-disabled="true">Open brief in Lovable ↗</a>
        <p class="lovable-empty">Write or import a brief to continue.</p>
      </div>
    </details>`;

  const lovable = panel.querySelector(".lovable-connector a");
  const lovableEmpty = panel.querySelector(".lovable-empty");
  function updateLovable() {
    const text = brief.value.trim();
    if (text) {
      const params = new URLSearchParams({prompt: text});
      lovable.href = "https://lovable.dev/#" + params.toString().replaceAll("+", "%20");
      lovable.removeAttribute("aria-disabled");
    } else {
      lovable.removeAttribute("href");
      lovable.setAttribute("aria-disabled", "true");
    }
    lovableEmpty.hidden = Boolean(text);
  }
  brief.addEventListener("input", updateLovable);
  document.querySelector("[data-section=connector]").addEventListener("click", updateLovable);
  updateLovable();

  panel.querySelectorAll("form").forEach(form => {
    const button = form.querySelector("button");
    const status = form.querySelector("[role=status]");
    const url = form.elements.url;
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const request = new AbortController();
      const abort = () => request.abort();
      dialog.addEventListener("close", abort, {once: true});
      button.disabled = true;
      url.readOnly = true;
      status.textContent = "Importing…";
      try {
        const response = await fetch("/api/connectors/import", {
          method: "POST",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify({service: form.dataset.service, url: url.value}),
          signal: request.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not import this source.");
        if (request.signal.aborted || !dialog.open) return;
        const existing = brief.value.trimEnd();
        const prefix = existing ? existing + "\n\n" + form.dataset.source + "\n" : "";
        const space = brief.maxLength - prefix.length;
        const excerpt = result.text.slice(0, Math.max(0, space)).replace(/[\uD800-\uDBFF]$/, "").trimEnd();
        if (!excerpt) {
          status.textContent = "Shorten your current brief to make room for imported text.";
          return;
        }
        brief.value = prefix + excerpt;
        brief.dispatchEvent(new Event("input", {bubbles: true}));
        status.textContent = result.truncated || excerpt.length < result.text.length
          ? "An excerpt was added to the brief. It fits the 4,000-character limit."
          : "Text added to the brief.";
      } catch (error) {
        status.textContent = error.name === "AbortError" ? "" : error.message;
      } finally {
        dialog.removeEventListener("close", abort);
        button.disabled = false;
        url.readOnly = false;
      }
    });
  });
})();
