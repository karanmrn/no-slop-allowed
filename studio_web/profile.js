(() => {
  const section = document.querySelector("#profile-settings");
  if (!section) return;

  const content = document.createElement("div");
  const scope = document.createElement("p");
  scope.textContent = "Profiles are saved in this local Studio. Everyone using this Studio shares its film library.";
  const status = document.createElement("p");
  status.className = "profile-status";
  status.setAttribute("role", "status");
  section.append(scope, content, status);

  function button(label, type = "button") {
    const control = document.createElement("button");
    control.textContent = label;
    control.type = type;
    return control;
  }

  function addField(form, label, attributes) {
    const field = document.createElement("label");
    field.textContent = label;
    const input = document.createElement("input");
    Object.assign(input, attributes);
    field.append(input);
    form.append(field);
    return input;
  }

  function render(profile, creating = false) {
    const summary = document.querySelector("[data-profile-summary]");
    if (summary) {
      const name = profile && (profile.displayName || profile.username);
      summary.textContent = name || "Settings";
      summary.closest("button")?.setAttribute("aria-label", name ? name + " · Settings" : "Settings");
    }
    const form = document.createElement("form");
    form.className = "profile-form";
    const username = addField(form, "Username", {
      name: "username", autocomplete: "username", required: true,
      minLength: 3, maxLength: 32, autocapitalize: "none", spellcheck: false,
      value: profile?.username || "",
    });
    if (profile || creating) {
      addField(form, "Display name (optional)", {
        name: "displayName", autocomplete: "nickname", maxLength: 60, value: profile?.displayName || "",
      });
    }
    if (profile) {
      addField(form, "Current password (to change username or password)", {
        name: "currentPassword", type: "password", autocomplete: "current-password", maxLength: 128,
      });
      addField(form, "New password (optional)", {
        name: "newPassword", type: "password", autocomplete: "new-password", minLength: 8, maxLength: 128,
      });
    } else {
      addField(form, "Password", {
        name: "password", type: "password", required: true, minLength: creating ? 8 : 1,
        maxLength: 128, autocomplete: creating ? "new-password" : "current-password",
      });
    }

    const actions = document.createElement("div");
    actions.className = "profile-actions";
    const submit = button(profile ? "Save profile" : creating ? "Create profile" : "Sign in", "submit");
    const alternate = button(profile ? "Sign out" : creating ? "Back to sign in" : "Create a profile");
    actions.append(submit, alternate);
    form.append(actions);
    content.replaceChildren(form);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      const action = profile ? "" : creating ? "/register" : "/sign-in";
      await update(action, data, profile ? "Profile saved." : creating ? "Profile created." : "Signed in.");
    });
    alternate.addEventListener("click", async () => {
      if (profile) {
        await update("/sign-out", {}, "Signed out.");
        return;
      }
      const previous = username.value;
      status.textContent = "";
      const next = render(null, !creating);
      next.value = previous;
      next.focus();
    });
    return username;
  }

  async function request(action = "", data) {
    const options = data === undefined ? {} : {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    };
    const response = await fetch("/api/profile" + action, options);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result.profile;
  }

  async function update(action, data, message) {
    const controls = Array.from(content.querySelectorAll("button"));
    controls.forEach((control) => { control.disabled = true; });
    status.textContent = "";
    try {
      const profile = await request(action, data);
      const shouldRestoreFocus = content.contains(document.activeElement) || document.activeElement === document.body;
      const username = render(profile);
      status.textContent = message;
      if (shouldRestoreFocus && section.closest("dialog")?.open) username.focus();
    } catch (error) {
      status.textContent = error instanceof TypeError ? "Could not connect to the local Studio." : error.message;
    } finally {
      controls.forEach((control) => { control.disabled = false; });
    }
  }

  async function load() {
    content.replaceChildren();
    status.textContent = "Loading profile…";
    try {
      render(await request());
      status.textContent = "";
    } catch {
      status.textContent = "Could not load local profiles.";
      const retry = button("Retry");
      retry.addEventListener("click", load);
      content.append(retry);
    }
  }

  load();
})();
