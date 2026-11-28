(() => {
  const scheme = matchMedia("(prefers-color-scheme: dark)");
  let preference = "system";
  try {
    const stored = window.cut36NativeTheme ?? localStorage.getItem("cut36.theme");
    if (stored === "light" || stored === "dark") preference = stored;
  } catch {}
  function applyTheme() {
    document.documentElement.dataset.theme = preference === "system"
      ? (scheme.matches ? "dark" : "light") : preference;
  }
  applyTheme();
  window.webkit?.messageHandlers?.studioTheme?.postMessage(preference);
  scheme.addEventListener("change", applyTheme);

  document.addEventListener("DOMContentLoaded", () => {
    const dialog = document.getElementById("settings-dialog");
    const theme = document.getElementById("theme-choice");
    theme.value = preference;
    theme.onchange = () => {
      preference = theme.value;
      try { localStorage.setItem("cut36.theme", preference); } catch {}
      applyTheme();
      window.webkit?.messageHandlers?.studioTheme?.postMessage(preference);
    };
    document.getElementById("settings-trigger").onclick = () => dialog.showModal();
    document.getElementById("settings-close").onclick = () => dialog.close();
    dialog.querySelectorAll("[data-section]").forEach(button => {
      button.onclick = () => {
        for (const tab of dialog.querySelectorAll("[data-section]")) {
          const selected = tab === button;
          tab.setAttribute("aria-pressed", String(selected));
          document.getElementById(tab.dataset.section + "-settings").hidden = !selected;
        }
      };
    });

    document.getElementById("open-connectors").onclick = () => {
      dialog.showModal();
      const tab = dialog.querySelector("[data-section=connector]");
      tab.click();
      tab.focus();
    };
    const files = document.getElementById("documents");
    const list = document.getElementById("document-list");
    document.getElementById("attach-documents").onclick = () => files.click();
    let attached = [];
    function showFiles() {
      attached = Array.from(files.files);
      list.replaceChildren();
      list.hidden = !files.files.length;
      Array.from(files.files).forEach((file, index) => {
        const item = document.createElement("li");
        const name = document.createElement("span");
        name.textContent = file.name;
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "×";
        remove.setAttribute("aria-label", "Remove " + file.name);
        remove.onclick = () => {
          const keep = new DataTransfer();
          Array.from(files.files).forEach((other, i) => { if (i !== index) keep.items.add(other); });
          files.files = keep.files;
          showFiles();
          document.getElementById("attach-documents").focus();
        };
        item.append(name, remove);
        list.append(item);
      });
    }
    files.addEventListener("change", () => {
      const picked = new DataTransfer();
      const seen = new Set();
      for (const file of [...attached, ...files.files]) {
        const identity = JSON.stringify([file.name, file.size, file.lastModified]);
        if (!seen.has(identity)) { picked.items.add(file); seen.add(identity); }
      }
      files.files = picked.files;
      showFiles();
    });
    files.form.addEventListener("reset", () => queueMicrotask(showFiles));
  });
})();
