(() => {
  if (!chatPage) return;

  const key = "cut36.chat";
  const jobPath = /^\/api\/jobs\/[a-f0-9]{32}$/;
  const thread = $("#thread");
  const flow = thread.parentElement;
  const workspaceBrief = $("#workspace-brief");
  const reply = $(".cut-reply");
  const screen = $("#screen");
  const fresh = $("#new");
  const views = new Map();
  const submissions = new Map();
  let transcript = true;
  let currentReply;
  let busy = false;
  let viewVersion = 0;
  let turns = [];
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(saved)) turns = saved.filter(turn => typeof turn?.text === "string");
    brief.value = sessionStorage.getItem(draftKey) ?? "";
  } catch {}
  const picker = $("#brief-picker");
  const presetControl = $("#preset-control");
  let presets = [];
  request("/api/hidden-briefs").then(rows => {
    presets = rows;
    rows.forEach((row, index) => picker.add(new Option(row.title + " · " + row.treatment, String(index))));
    presetControl.hidden = !!turns.length || !rows.length;
  }).catch(() => {});
  picker.onchange = () => {
    if (picker.value !== "") {
      brief.value = presets[Number(picker.value)].brief;
      brief.dispatchEvent(new Event("input", { bubbles: true }));
    }
    brief.focus();
  };
  function restoreEngine(settings) {
    $("#engine").value = settings?.engine || "";
    $("#film-type").value = settings?.engine ? settings.format || "" : "";
    syncEngineControls();
  }
  restoreEngine(turns.at(-1)?.settings);
  const initialPlaceholder = brief.placeholder;
  resizeBrief();

  function save() {
    try { localStorage.setItem(key, JSON.stringify(turns)); } catch {}
  }

  function addTurn(turn) {
    const article = $("#chat-turn").content.firstElementChild.cloneNode(true);
    const archive = article.querySelector(".archived-reply");
    const movie = archive.querySelector("video");
    const actions = archive.querySelector(".result-actions");
    bindEnlarge(actions.querySelector("button"), movie);
    article.querySelector(".turn-text").textContent = turn.text || "Use the attached brief.";
    views.set(turn, {
      article, archive, movie, actions,
      message: archive.querySelector(".turn-status"),
      previewLabel: archive.querySelector(".storyboard-preview-label"),
      storyboards: archive.querySelector(".turn-storyboards"),
      preview: null,
    });
    updateTurn(turn);
    thread.append(article);
  }

  function updateTurn(turn) {
    const { movie, actions, message, preview: runningPreview, previewLabel, storyboards } = views.get(turn);
    message.textContent = turn.status || "";
    const finished = Boolean(turn.movie && jobPath.test(turn.job));
    const failedPreview = turn.done && storyboardPreviewUrl(turn.job, turn.failedPreview);
    const preview = runningPreview || failedPreview;
    const source = finished ? turn.job + "/film" : preview;
    setPlayerSource(movie, source);
    movie.setAttribute("aria-label", finished
      ? "Video for " + (turn.text.slice(0, 100) || "the attached brief")
      : "Storyboard preview");
    movie.hidden = !source;
    previewLabel.hidden = !preview || finished;
    if (preview) previewLabel.textContent = storyboardPreviewLabel(Boolean(failedPreview));
    actions.hidden = !source;
    const download = actions.querySelector("a");
    if (source) {
      download.href = finished ? turn.job + "/download" : preview + "-download";
      download.download = finished ? "Cut36.mp4" : "Cut36-storyboard.mp4";
      download.textContent = finished ? "Download video" : "Download preview";
    }
    showStoryboardChoices(storyboards, turn.job, turn.boards);
  }

  function setTranscript(visible, turn) {
    transcript = visible;
    presetControl.hidden = !!turns.length || !presets.length;
    thread.hidden = !visible || !turns.length;
    workspaceBrief.hidden = !thread.hidden;
    if (visible && turns.length) desk.classList.remove("composing");
    brief.placeholder = !turns.length ? initialPlaceholder
      : visible ? "What would you like to change?" : "Continue your current chat…";
    if (currentReply !== turn) {
      if (currentReply) views.get(currentReply).archive.hidden = false;
      if (turn) {
        const { article, archive, movie } = views.get(turn);
        movie.pause();
        archive.hidden = true;
        article.append(reply);
      } else {
        flow.append(reply);
      }
      currentReply = turn;
    }
  }

  async function openHistory(item) {
    ++viewVersion;
    const turn = turns.find(entry => entry.job === "/api/jobs/" + item.id && entry.movie);
    await openSaved(item, false, null, () => {
      setTranscript(Boolean(turn), turn);
      if (turn) views.get(turn).article.scrollIntoView({ block: "start" });
      else screen.scrollTop = 0;
    });
  }

  async function openTurn(turn, state, scroll) {
    await openSaved({ id: turn.job.split("/").pop(), title: turn.text.slice(0, 90) }, false, state, () => {
      setTranscript(true, turn);
      if (scroll) views.get(turn).article.scrollIntoView({ block: "start" });
    });
  }

  function context(end) {
    return turns.slice(0, end).map(turn => turn.text).filter(Boolean).join("\nRevision: ");
  }

  function setTurnStatus(turn, message, preview = views.get(turn).preview) {
    const view = views.get(turn);
    if (turn.status === message && view.preview === preview) return;
    turn.status = message;
    view.preview = preview;
    updateTurn(turn);
    save();
  }

  async function waitForJob(turn) {
    let delay = 1000;
    for (;;) {
      try {
        const job = await request(turn.job);
        if (job.storyboards && !turn.boards) {
          turn.boards = job.storyboards;
          updateTurn(turn);
          save();
        }
        if (job.state !== "running") return job;
        delay = 1000;
        const message = job.progress || (job.step ? "Completed · " + job.step : "Generating your video…");
        setTurnStatus(turn, message, storyboardPreviewUrl(turn.job, job.preview) || views.get(turn).preview);
      } catch (error) {
        if (error.status && error.status < 500) throw error;
        delay = Math.min(delay * 2, 10000);
        setTurnStatus(turn, "Reconnecting to check your video…");
      }
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  async function render() {
    if (busy || turns.every(turn => turn.done)) return;
    busy = true;
    fresh.disabled = true;
    try {
      for (const [index, turn] of turns.entries()) {
        if (turn.done) continue;
        const displayedVersion = viewVersion;
        let job;
        try {
          if (!jobPath.test(turn.job)) {
            setTurnStatus(turn, "Starting your video…");
            const queued = submissions.get(turn);
            if (!queued && (turn.hasAssets || turn.hasBrand))
              throw new Error("Attach the files again to render this message.");
            const options = queued || {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ treatment: turn.treatment, ...turn.settings, brief: context(index + 1) }),
            };
            const accepted = await request("/api/jobs", options);
            if (!jobPath.test(accepted.status)) throw new Error("The studio returned an invalid job.");
            turn.job = accepted.status;
            save();
          }
          job = await waitForJob(turn);
          if (job.state !== "ready") throw new Error(job.error || "The video could not finish.");
          Object.assign(turn, { movie: job.movie, download: job.download, status: "Your video is ready." });
        } catch (error) {
          turn.status = error.message;
          turn.failedPreview = storyboardPreviewUrl(turn.job, job?.preview) || views.get(turn).preview;
        }
        turn.done = true;
        views.get(turn).preview = null;
        submissions.delete(turn);
        updateTurn(turn);
        save();
        if (turn.movie) {
          try {
            if (transcript && displayedVersion === viewVersion)
              await openTurn(turn, job, index === turns.length - 1);
            await library(openHistory);
          } catch (error) {
            status.textContent = error.message;
          }
        }
      }
    } finally {
      busy = false;
      fresh.disabled = false;
    }
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    const text = brief.value.trim();
    if (!text && !$("#documents").files.length) {
      status.textContent = "Describe your video or attach a brief document.";
      brief.focus();
      return;
    }
    const message = [context(turns.length), text].filter(Boolean).join("\nRevision: ");
    if (message.length > 4000) {
      status.textContent = "This conversation has reached the brief limit. Shorten your message or start a new chat.";
      return;
    }
    const settings = creativeSettings();
    const treatment = turns[0]?.settings?.treatment || turns[0]?.treatment ||
      (picker.value !== "" && !turns.length ? presets[Number(picker.value)]?.treatment : undefined);
    if (compatibleWithStoryboard(settings))
      settings.treatment = treatment || (falConnected || $("#brand").files.length ? "editorial" : undefined);
    const hasAssets = ["documents", "brand", "audio", "footage", "evidence"].some(id => {
      const input = document.getElementById(id);
      return !input.disabled && input.files.length;
    });
    const turn = { text, status: busy ? "Queued for the next version." : "Starting your video…", settings, hasAssets };
    try {
      submissions.set(turn, submission(message, settings));
    } catch (error) {
      status.textContent = error.message;
      return;
    }
    turns.push(turn);
    addTurn(turn);
    save();
    if (!transcript) {
      newCut();
      setTranscript(true);
    } else {
      setTranscript(true, currentReply);
    }
    form.reset();
    restoreEngine(settings);
    saveDraft();
    $(".options").open = false;
    status.textContent = "";
    views.get(turn).article.scrollIntoView({ block: "start" });
    brief.focus({ preventScroll: true });
    render();
  });

  fresh.onclick = () => {
    if (busy) return;
    ++viewVersion;
    turns = [];
    setTranscript(true);
    views.clear();
    thread.replaceChildren();
    form.reset();
    saveDraft();
    save();
    newCut();
  };

  screen.addEventListener("play", event => {
    for (const video of screen.querySelectorAll("video")) {
      if (video !== event.target) video.pause();
    }
  }, true);

  async function restore() {
    turns.forEach(addTurn);
    setTranscript(true);
    for (const turn of turns) {
      if (!turn.done || turn.movie || turn.failedPreview || !jobPath.test(turn.job)) continue;
      request(turn.job).then(job => {
        const preview = storyboardPreviewUrl(turn.job, job.preview);
        if (job.state !== "failed" || !preview || !views.has(turn)) return;
        turn.failedPreview = preview;
        updateTurn(turn);
        save();
      }).catch(() => {});
    }
    const lastReady = turns.findLast(turn => turn.movie && jobPath.test(turn.job));
    const previousView = viewVersion;
    const previousSelection = selection;
    try {
      await library(openHistory);
      if (lastReady && previousView === viewVersion && previousSelection === selection)
        await openTurn(lastReady, null, false);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      if (turns.length && previousView === viewVersion)
        views.get(turns.at(-1)).article.scrollIntoView({ block: "start" });
    }
  }
  if (turns.some(turn => !turn.done)) fresh.disabled = true;
  restore().finally(render);
})();
