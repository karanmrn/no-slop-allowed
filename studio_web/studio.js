const $ = (selector) => document.querySelector(selector);
const form = $("#brief-form");
const brief = $("#brief");
const submit = form.querySelector("[type=submit]");
const status = $("#status");
const film = $("#film");
const studioPreview = $("#studio-preview");
const studioPreviewPlayer = studioPreview.querySelector("video");
const playerDialog = $("#player-dialog");
const caption = $("#caption");
const xDraft = $("#x-draft");
const nativeShare = $("#share");
const chatPage = location.pathname === "/chat";
const draftKey = chatPage ? "cut36.chat.draft" : "cut36.draft";
let selected;
let shareFile;
let selection = 0;
let displayVersion = 0;
let refreshVersion = 0;
let savingOpening = null;
let deferredPlayback = null;
let falConnected = false;
let enlargedPlayer;

function restoreEnlargedPlayer() {
  if (!enlargedPlayer) return;
  const { player, placeholder, button } = enlargedPlayer;
  enlargedPlayer = null;
  placeholder.replaceWith(player);
  if (button.isConnected) button.focus();
}
playerDialog.querySelector("button").onclick = () => playerDialog.close();
playerDialog.addEventListener("close", restoreEnlargedPlayer);

function bindEnlarge(button, player) {
  button.onclick = async () => {
    if (!player.getAttribute("src")) return;
    if (player.requestFullscreen && document.fullscreenEnabled) {
      try {
        await player.requestFullscreen();
        return;
      } catch {}
    }
    if (typeof player.webkitEnterFullscreen === "function" && player.webkitSupportsFullscreen) {
      try {
        player.webkitEnterFullscreen();
        return;
      } catch {}
    }
    if (enlargedPlayer || !player.isConnected || player.hidden || !player.getAttribute("src")) return;
    const placeholder = document.createComment("video location");
    player.before(placeholder);
    enlargedPlayer = { player, placeholder, button };
    playerDialog.append(player);
    playerDialog.showModal();
  };
}

bindEnlarge($("#expand"), film);
bindEnlarge($("#expand-preview"), studioPreviewPlayer);

function rememberWorkspace(id) {
  if (chatPage) return;
  try {
    localStorage.setItem("cut36.last-workspace", id);
  } catch {
    // The library remains accessible when storage is unavailable.
  }
}

async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(data.error || "The local studio could not complete the request."), { status: response.status });
  return data;
}
function storyboardPreviewUrl(jobUrl, url) {
  return /^\/api\/jobs\/[a-f0-9]{32}$/.test(jobUrl) && url === jobUrl + "/storyboard" ? url : null;
}
function storyboardPreviewLabel(failed) {
  return "Storyboard preview · " + (failed ? "Final render failed" : "Final cut is rendering");
}
function setPlayerSource(player, url) {
  if (player.getAttribute("src") === url) return;
  if (enlargedPlayer?.player === player) {
    playerDialog.close();
    restoreEnlargedPlayer();
  }
  if (document.fullscreenElement === player) document.exitFullscreen().catch(() => {});
  if (player.webkitDisplayingFullscreen) player.webkitExitFullscreen?.();
  if (url) {
    player.src = url;
  } else {
    player.pause();
    player.removeAttribute("src");
    player.load();
  }
}
function showStudioPreview(url, failed = false) {
  setPlayerSource(studioPreviewPlayer, url);
  if (url) {
    $("#preview-download").href = url + "-download";
    studioPreview.querySelector(".storyboard-preview-label").textContent = storyboardPreviewLabel(failed);
  }
  studioPreview.hidden = !url;
}
function showStoryboardChoices(host, jobUrl, choice) {
  const winner = choice?.winner;
  if (!/^\/api\/jobs\/[a-f0-9]{32}$/.test(jobUrl) || !["a", "b"].includes(winner)) {
    if (!host.hidden) host.replaceChildren();
    host.hidden = true;
    return;
  }
  const note = "Selected storyboard " + winner.toUpperCase() + ". " + (choice.reason || "");
  if (host.dataset.job === jobUrl && host.querySelector("p")?.textContent === note) return;
  const comparison = $("#storyboard-comparison").content.firstElementChild.cloneNode(true);
  for (const [index, image] of Array.from(comparison.querySelectorAll("img")).entries()) {
    const id = index === 0 ? "a" : "b";
    image.src = jobUrl + "/board-" + id;
    if (id === winner) image.nextElementSibling.append(" · Selected");
  }
  comparison.querySelector("p").textContent = note;
  host.replaceChildren(comparison);
  host.dataset.job = jobUrl;
  host.hidden = false;
}
function loadCaption(cut) {
  try {
    return localStorage.getItem("cut36.caption." + cut.id) ?? cut.caption;
  } catch {
    return cut.caption;
  }
}
function updateDraft() {
  const url = new URL("https://twitter.com/intent/tweet");
  url.searchParams.set("text", caption.value);
  xDraft.href = url.href;
}
caption.addEventListener("input", () => {
  try {
    localStorage.setItem("cut36.caption." + selected.id, caption.value);
  } catch {
    $("#share-status").textContent = "Caption edits apply to this session.";
  }
  updateDraft();
});
const desk = $("#desk");
const compact = matchMedia("(max-width: 760px)");
let drawer = null;
let drawerTrigger = null;
function setDrawer(id, trigger) {
  const previous = drawerTrigger;
  drawer = id;
  drawerTrigger = trigger;
  const active = id && compact.matches;
  desk.classList.toggle("cuts-open", id === "library");
  desk.classList.toggle("inspect-open", id === "inspector");
  if (compact.matches) desk.classList.toggle("inspector-off", id !== "inspector");
  $("#show-cuts").setAttribute("aria-expanded", String(id === "library"));
  $("#show-inspector").setAttribute("aria-expanded", String(!desk.classList.contains("inspector-off")));
  $("#shade").hidden = !active;
  $("main").inert = Boolean(active);
  for (const panel of [$("#library"), $("#inspector")]) {
    if (active && panel.id === id) {
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
      (id === "library" ? panel.querySelector("#new:not(:disabled), #search-chats") : $("#close")).focus();
    } else {
      panel.removeAttribute("role");
      panel.removeAttribute("aria-modal");
    }
  }
  if (!active && previous?.offsetWidth) previous.focus();
}
function inspector(open, trigger = $("#show-inspector")) {
  desk.classList.toggle("inspector-off", !open);
  setDrawer(compact.matches && open ? "inspector" : null, open ? trigger : null);
  if (!compact.matches && open && document.activeElement === trigger) $("#close").focus();
}
inspector(false);
compact.addEventListener("change", () => inspector(false));
$("#export-shortcut").onclick = event => inspector(true, compact.matches ? $("#show-inspector") : event.currentTarget);
$("#show-inspector").onclick = () => inspector(true);
$("#close").onclick = () => { inspector(false); $("#show-inspector").focus(); };
function setRail(closed) {
  desk.classList.toggle("rail-closed", closed);
  $("#show-cuts").setAttribute("aria-expanded", String(!closed && !compact.matches));
  try { localStorage.setItem("cut36.sidebar-closed", String(closed)); } catch {}
}
try { setRail(localStorage.getItem("cut36.sidebar-closed") === "true"); } catch {}
$("#show-cuts").onclick = event => {
  if (compact.matches) setDrawer("library", event.currentTarget);
  else { setRail(false); $("#close-library").focus(); }
};
$("#close-library").onclick = () => {
  if (compact.matches) setDrawer(null, null);
  else { setRail(true); $("#show-cuts").focus(); }
};
$("#shade").onclick = () => setDrawer(null, null);
const search = $("#chat-search");
function filterChats() {
  const query = search.value.trim().toLocaleLowerCase();
  const chats = Array.from($("#history").children);
  for (const chat of chats) chat.hidden = !chat.textContent.toLocaleLowerCase().includes(query);
  $("#no-chats").hidden = !query || chats.some(chat => !chat.hidden);
}
$("#search-chats").onclick = () => {
  search.hidden = !search.hidden;
  $("#search-chats").setAttribute("aria-expanded", String(!search.hidden));
  if (search.hidden) { search.value = ""; filterChats(); }
  else search.focus();
};
search.oninput = filterChats;
$("#library-connectors").onclick = () => $("#open-connectors").click();

document.addEventListener("keydown", event => {
  if ($("#settings-dialog").open) return;
  if (event.key === "Escape" && drawer) { setDrawer(null, null); return; }
  if (!drawer || event.key !== "Tab") return;
  const items = [...document.getElementById(drawer).querySelectorAll("button,a[href],textarea,summary")].filter(el => el.offsetWidth && !el.disabled);
  const edge = event.shiftKey ? items[0] : items.at(-1);
  if (document.activeElement === edge) {
    event.preventDefault();
    (event.shiftKey ? items.at(-1) : items[0]).focus();
  }
});
function renderTrace(trace, fallback) {
  const steps = trace?.steps || [];
  const review = steps.find(step => step.name === "Review the exported film")?.review;
  const reviewDetails = $("#final-review");
  reviewDetails.hidden = !review;
  reviewDetails.open = false;
  if (review) {
    const reason = review.comparison?.reason || review.first_review?.reason;
    const outcome = review.selected === "repair"
      ? "The review moved a middle excerpt to the opening."
      : "The review kept the original opening.";
    reviewDetails.querySelector("p").textContent = review.reason
      ? "Visual review was unavailable. The film keeps its original opening."
      : [outcome, reason].filter(Boolean).join(" ");
  }
  const plan = steps.map((s) => s.outputs).find((v) => v?.selected_concept);
  const input = steps.find((s) => s.inputs?.brief)?.inputs.brief || fallback;
  $("#brief-copy").textContent = input
    .split("\n")
    .filter((line) => !line.startsWith("URL:"))
    .join(" ")
    .replace(/^#\s*/, "")
    .trim();
  const renderRows = (id, lines) => {
    const rows = lines.map((line) => {
      const item = document.createElement("li");
      item.textContent = line;
      return item;
    });
    $(id).replaceChildren(...rows);
  };
  renderRows(
    "#events",
    steps.map((s) => s.name),
  );
  $("#timeline").hidden = !steps.length;
  renderRows(
    "#shots",
    (plan?.beats || []).map((b) => b.copy),
  );
  $(".sequence-heading").hidden = !plan?.beats?.length;
}
function showResult(active) {
  showStudioPreview(null);
  if (!active) showStoryboardChoices($("#studio-storyboards"), null, null);
  desk.classList.toggle("composing", !active);
  $("#export-shortcut").hidden = !active;
  $("#show-inspector").hidden = !active;
  if (!active) inspector(false);
  $("#decisions").hidden = !active;
  $("#result").hidden = !active;
  $("#inspect-content").hidden = !active;
  $("#inspect-empty").hidden = active;
  if (drawer === "library") setDrawer(null, null);
  $("#show-cuts").setAttribute("aria-expanded", "false");
}
function saveDraft() {
  try { sessionStorage.setItem(draftKey, brief.value); } catch {}
}
function resizeBrief() {
  brief.style.height = "auto";
  brief.style.height = brief.scrollHeight + "px";
}
brief.addEventListener("input", () => { saveDraft(); resizeBrief(); });
form.addEventListener("reset", () => queueMicrotask(resizeBrief));
window.addEventListener("resize", resizeBrief);
let submittedText = null;
function newCut() {
  ++selection;
  rememberWorkspace("new");
  film.pause();
  selected = null;
  shareFile = null;
  showResult(false);
  $("#kind").textContent = "Workspace";
  $("#cut-title").textContent = "New cut";
  $("#brief-copy").textContent = "";
  $(".options").open = false;
  document
    .querySelectorAll(".history-item")
    .forEach((item) => item.removeAttribute("aria-current"));
  if (submittedText !== null && brief.value === submittedText) {
    form.reset();
    saveDraft();
    submittedText = null;
  }
  status.textContent = "";
  brief.focus();
}
$("#new").onclick = newCut;
$("#play").onclick = () => {
  if (film.paused)
    film.play().catch((error) => {
      status.textContent = error.message;
    });
  else film.pause();
};
for (const event of ["play", "pause", "ended", "emptied"])
  film.addEventListener(event, () => {
    $("#play").textContent = film.paused || film.ended ? "Play cut" : "Pause";
  });
film.addEventListener("loadedmetadata", () => {
  $("#frame-size").textContent = film.videoWidth + " × " + film.videoHeight;
  $("#duration").textContent = Number.isFinite(film.duration)
    ? Math.round(film.duration) + " s"
    : "—";
});
function referenceLink(element, url) {
  element.removeAttribute("href");
  if (/^https?:\/\//i.test(url || "")) element.href = url;
}

function showEvidence(cut, opening) {
  const evidence = $("#signal-evidence");
  const decision = cut.record?.steps?.find(
    (step) => step.name === "Choose reference and audience evidence",
  )?.outputs?.decision;
  const reference = decision?.reference;
  const audience = decision?.audience;
  evidence.hidden = opening?.id !== "signal" || !(reference || audience?.question || opening.source_url);
  if (evidence.hidden) return;
  const referenceUrl = reference?.source_url || (!audience && opening.source_url);
  const link = $("#opening-source");
  $("#signal-reference").hidden = !(reference || referenceUrl);
  link.textContent = reference?.title || "Editing reference";
  referenceLink(link, referenceUrl);
  $("#reference-byline").textContent = [
    reference?.creator,
    reference?.observed && "Observed " + reference.observed,
  ].filter(Boolean).join(" · ");
  $("#reference-technique").textContent = reference?.editing_note || "";
  const ratio = reference?.views_per_follower;
  $("#reference-metric").textContent = Number.isFinite(ratio)
    ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(ratio) + " views per follower"
    : "";
  $("#signal-audience").hidden = !audience?.question;
  $("#audience-question").textContent = audience?.question || "";
  const comment = $("#audience-source");
  referenceLink(comment, audience?.source_url);
  comment.hidden = !comment.hasAttribute("href");
}

function showOpenings(cut, opening) {
  const options = $("#opening-options");
  options.replaceChildren();
  const hasChoice = cut.cuts?.length > 1;
  $("#opening-picker").hidden = !hasChoice;
  $("#result-label").textContent = hasChoice ? "Choose your opening" : "Finished cut";
  $("#opening-reason").textContent = opening?.reason || "";
  $("#opening-reason").hidden = !opening?.reason;
  showEvidence(cut, opening);
  $("#opening-status").textContent = "";
  if (!hasChoice) return;

  for (const variant of cut.cuts) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.cut = variant.id;
    button.setAttribute("aria-pressed", String(variant.id === opening?.id));
    const name = document.createElement("strong");
    name.textContent = variant.title;
    const preference = document.createElement("small");
    preference.textContent = variant.id === cut.recommended ? "Director's pick" : "Alternate opening";
    button.append(preference, name);
    button.onclick = () => chooseOpening(cut, variant);
    options.append(button);
  }
}
async function chooseOpening(cut, variant) {
  if (selected !== cut || cut.selected === variant.id) return;
  if (savingOpening === cut) return;
  savingOpening = cut;
  ++refreshVersion;
  const version = selection;
  const options = $("#opening-options");
  for (const button of options.children) button.disabled = true;
  const downloadLinks = [$("#download"), $("#film-download")];
  const downloadUrls = downloadLinks.map(link => link.getAttribute("href"));
  downloadLinks.forEach(link => link.removeAttribute("href"));
  nativeShare.disabled = true;
  $("#opening-status").textContent = "Saving opening…";
  try {
    const job = await request("/api/jobs/" + cut.id + "/selection", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: variant.id }),
    });
    if (version !== selection) return;
    if (job.selected !== variant.id)
      throw new Error("The studio returned a different opening. Reopen this cut to check the saved choice.");
    const time = film.ended ? 0 : film.currentTime;
    const playing = !film.paused && !film.ended;
    select({ ...cut, ...job }, playing, time);
    for (const button of options.children)
      if (button.dataset.cut === variant.id) button.focus({ preventScroll: true });
    $("#opening-status").textContent = variant.title + " selected for export.";
  } catch (error) {
    if (version !== selection) return;
    $("#opening-status").textContent = error.message;
    downloadLinks.forEach((link, index) => link.href = downloadUrls[index]);
    nativeShare.disabled = false;
    for (const button of options.children) button.disabled = false;
  } finally {
    if (savingOpening === cut) savingOpening = null;
  }
}

async function refreshOpening() {
  const cut = selected;
  if (document.hidden || !cut?.cuts?.length || savingOpening === cut || displayVersion !== selection) return;
  const view = selection;
  const refresh = ++refreshVersion;
  try {
    const job = await request("/api/jobs/" + cut.id);
    if (view !== selection || refresh !== refreshVersion || job.state !== "ready" ||
        !job.selected || job.selected === cut.selected || !job.cuts?.some(item => item.id === job.selected)) return;
    select({ ...cut, ...job }, false, film.ended ? 0 : film.currentTime, true);
  } catch {
    // Keep the current film playable through temporary studio disconnects.
  }
}
window.addEventListener("focus", refreshOpening);
document.addEventListener("visibilitychange", refreshOpening);
setInterval(refreshOpening, 4000);

film.addEventListener("pause", () => {
  if (film.paused && deferredPlayback?.version === selection)
    deferredPlayback.load(film.ended ? 0 : film.currentTime, false);
});
$("#replay-opening").onclick = () => {
  if (deferredPlayback?.version === selection) {
    deferredPlayback.load(0, true);
    return;
  }
  film.currentTime = 0;
  film.play().catch((error) => { status.textContent = error.message; });
};

async function select(cut, autoplay = false, resumeTime = null, external = false) {
  const version = ++selection;
  displayVersion = version;
  deferredPlayback = null;
  if (selected?.id !== cut.id) {
    $("#storyboard").open = false;
    $("#timeline").open = false;
  }
  selected = cut;
  rememberWorkspace(cut.id);
  const opening = cut.cuts?.find((variant) => variant.id === cut.selected);
  const movie = opening?.movie || cut.movie;
  nativeShare.disabled = false;
  shareFile = null;
  nativeShare.hidden = true;
  $("#native-share-tip").hidden = true;
  showResult(true);
  $("#selected-name").textContent = opening?.title || cut.title;
  $("#duration").textContent = "—";
  $("#frame-size").textContent = "—";
  renderTrace(cut.record, cut.brief || cut.title);
  showStoryboardChoices($("#studio-storyboards"), "/api/jobs/" + cut.id, cut.storyboards || cut.record?.storyboard_choice);
  showOpenings(cut, opening);
  if (opening) {
    const rows = (opening.shots || []).map((copy) => {
      const li = document.createElement("li");
      li.textContent = copy;
      return li;
    });
    $("#shots").replaceChildren(...rows);
    $(".sequence-heading").hidden = !rows.length;
  }
  $("#replay-opening").hidden = !(cut.cuts?.length > 1);
  function loadMovie(time, play) {
    deferredPlayback = null;
    film.pause();
    if (time !== null) {
      film.addEventListener("loadedmetadata", () => {
        if (version !== selection) return;
        if (Number.isFinite(time) && Number.isFinite(film.duration))
          film.currentTime = Math.min(time, film.duration);
        if (play) film.play().catch(() => {});
      }, { once: true });
    }
    film.src = movie;
    film.setAttribute("aria-label", opening?.title || cut.title);
    if (external) $("#opening-status").textContent = opening.title + " selected for export.";
    if (time === null && play && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      film.play().catch(() => {});
  }
  if (external && !film.paused && !film.ended) {
    if (new URL(movie, location.href).href !== film.src) {
      deferredPlayback = { version, load: loadMovie };
      $("#opening-status").textContent = "Playing " + film.getAttribute("aria-label") + ". " +
        opening.title + " is selected for export. Pause to switch.";
    }
  } else {
    loadMovie(resumeTime, autoplay);
  }
  $("#cut-title").textContent = cut.title;
  $("#film-name").textContent = cut.title;
  $("#kind").textContent = cut.kind;
  $("#direction").textContent = cut.note;
  $("#download").href = opening?.movie || cut.download;
  $("#download").download = cut.filename;
  $("#film-download").href = cut.download;
  $("#film-download").download = cut.filename;
  $("#trace").href = cut.trace;
  $("#share-status").textContent = "";
  caption.value = loadCaption(cut);
  updateDraft();
  document.querySelectorAll(".history-item").forEach((item) => {
    item.setAttribute("aria-current", String(item.dataset.id === cut.id));
  });
  if (!navigator.canShare || !navigator.share) return;
  try {
    if (
      !navigator.canShare({
        files: [new File([""], "video.mp4", { type: "video/mp4" })],
      })
    )
      return;
    const response = await fetch(movie);
    if (!response.ok) return;
    const file = new File([await response.blob()], cut.filename, {
      type: "video/mp4",
    });
    if (version === selection && navigator.canShare({ files: [file] })) {
      shareFile = file;
      nativeShare.hidden = false;
      $("#native-share-tip").hidden = false;
    }
  } catch {
    /* The MP4 download and X draft remain available. */
  }
}
$("#copy-caption").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(caption.value);
    $("#share-status").textContent = "Caption copied.";
  } catch {
    caption.focus();
    caption.select();
    $("#share-status").textContent = "Caption selected. Use Copy on your device.";
  }
});
nativeShare.addEventListener("click", async () => {
  if (!shareFile) return;
  const current = selected;
  try {
    await navigator.share({ files: [shareFile], text: caption.value });
  } catch (error) {
    if (selected === current && error.name !== "AbortError")
      $("#share-status").textContent =
        "Your share destination could not accept the file. Download the MP4 to share it.";
  }
});
async function openSaved(item, autoplay, finishedJob, onSelected) {
  const requestVersion = ++selection;
  const base = "/api/jobs/" + item.id;
  const [trace, job] = await Promise.all([
    request(base + "/trace"),
    finishedJob || request(base),
  ]);
  if (requestVersion !== selection) return;
  const data = trace.steps
    ?.map((step) => step.outputs)
    .find((step) => step?.selected_concept);
  const sourceBrief = trace.steps?.find(step => step.inputs?.brief)?.inputs.brief;
  const savedTitle = item.title || sourceBrief?.split("\n")[0]?.slice(0, 90) || "Document brief";
  const descriptions = data?.beats?.map((beat) => beat.copy).filter(Boolean);
  const playback = select(
    {
      ...job,
      id: item.id,
      record: trace,
      brief: sourceBrief || savedTitle,
      title: data?.selected_concept || savedTitle,
      note: data?.rationale || savedTitle,
      caption: descriptions?.join(" ") || savedTitle,
      movie: base + "/film",
      download: base + "/download",
      filename: "Cut36-" + item.id.slice(0, 8) + ".mp4",
      trace: base + "/trace",
      kind: "Your film",
    },
    autoplay,
  );
  onSelected?.();
  await playback;
}
async function library(openItem = async item => {
  await openSaved(item, false);
  $("#screen").scrollTop = 0;
}) {
  const items = await request("/api/library");
  const list = $("#history");
  list.replaceChildren();
  for (const item of items) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "history-item";
    button.dataset.id = item.id;
    button.setAttribute("aria-current", String(item.id === selected?.id));
    const title = document.createElement("span");
    title.textContent = item.title;
    const meta = document.createElement("small");
    meta.textContent = new Date(item.updated * 1000).toLocaleDateString();
    button.append(title);
    button.title = item.title + " · " + meta.textContent;
    button.addEventListener("click", async () => {
      try {
        await openItem(item);
      } catch (error) {
        status.textContent = error.message;
      }
    });
    list.append(button);
  }
  filterChats();
  return items;
}
function syncEngineControls() {
  const storyboard = $("#engine").value === "storyboard-first";
  for (const id of ["format", "music", "evidence", "animate"]) {
    const input = document.getElementById(id);
    input.hidden = storyboard;
    input.disabled = storyboard;
    for (const label of input.labels) label.hidden = storyboard;
  }
  const type = $("#film-type");
  type.hidden = !storyboard;
  for (const label of type.labels) label.hidden = !storyboard;
}
$("#engine").addEventListener("change", syncEngineControls);
form.addEventListener("reset", () => queueMicrotask(syncEngineControls));
function creativeSettings() {
  if ($("#engine").value === "storyboard-first") {
    const settings = { engine: "storyboard-first" };
    if ($("#film-type").value) settings.format = $("#film-type").value;
    return settings;
  }
  return {
    format: document.querySelector("#format").value,
    music: document.querySelector("#music").value,
    animate: document.querySelector("#animate").checked,
  };
}
function compatibleWithStoryboard(settings) {
  return !settings.format && !settings.music && settings.animate &&
    !["audio", "footage", "evidence"].some(id => document.getElementById(id).files.length);
}
function submission(text = brief.value, settings = creativeSettings()) {
  const data = { brief: text, ...settings, sizes: {} };
  const files = [];
  if (settings.engine !== "storyboard-first" && $("#brand").files.length) {
    if (!compatibleWithStoryboard(settings))
      throw new Error("Remove the brand image to use custom editing controls.");
    data.treatment ||= "editorial";
  }
  for (const [id, limit] of [
    ["brand", 8 * 1024 ** 2],
    ["audio", 12 * 1024 ** 2],
    ["footage", 32 * 1024 ** 2],
    ["evidence", 256 * 1024],
  ]) {
    if (id === "evidence" && settings.engine === "storyboard-first") continue;
    const file = document.getElementById(id).files[0];
    if (!file) continue;
    if (!file.size || file.size > limit)
      throw new Error("Check file sizes in Creative controls.");
    data.sizes[id] = file.size;
    files.push(file);
  }
  const documents = Array.from($("#documents")?.files || []);
  if (documents.length > 4) throw new Error("Attach up to four brief documents.");
  data.documents = documents.map(file => {
    if (!file.size || file.size > 4 * 1024 ** 2)
      throw new Error(file.name + " must contain data and be at most 4 MiB.");
    files.push(file);
    return { name: file.name, size: file.size };
  });
  const metadata = new Blob([JSON.stringify(data)]);
  return {
    method: "POST",
    headers: {
      "Content-Type": "application/vnd.cut36.job",
      "X-Cut36-Metadata-Length": String(metadata.size),
    },
    body: new Blob([metadata, ...files]),
  };
}
brief.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!submit.disabled) form.requestSubmit();
  }
});
form.addEventListener("submit", event => {
  if (chatPage) return;
  event.preventDefault();
  if (submit.disabled) return;
  if (!brief.value.trim() && !$("#documents").files.length) {
    status.textContent = "Describe your video or attach a brief document.";
    brief.focus();
    return;
  }
  $(".options").open = false;
  renderBrief(brief.value);
});
async function renderBrief(submittedBrief, existingUrl = null, background = false) {
  submittedText = submittedBrief;
  if (!existingUrl) saveDraft();
  const version = ++selection;
  const watching = () => !background && version === selection && brief.value === submittedBrief;
  let lastPreview = null;
  let retainedFailedPreview = false;
  submit.disabled = true;
  if (!background) {
    rememberWorkspace("rendering");
    status.textContent = "Sending brief…";
    showResult(false);
    film.pause();
    $("#brief-copy").textContent = submittedBrief.trim() || "Use the attached brief.";
    $("#decisions").hidden = false;
    $("#timeline").hidden = true;
    $("#direction").textContent = "Getting your brief ready…";
    desk.classList.remove("composing");
    $("#screen").scrollTop = 0;
    $("#kind").textContent = "Working";
    $("#cut-title").textContent = "New cut";
  }
  try {
    const jobUrl = existingUrl || (await request("/api/jobs", submission())).status;
    try { sessionStorage.setItem("cut36.pending", JSON.stringify({ jobUrl, submittedBrief })); } catch {}
    if (watching()) {
      $("#direction").textContent = "Choosing a creative direction…";
      status.textContent = "Choosing a creative direction…";
    }
    let job = { state: "running" };
    let delay = 850;
    do {
      await new Promise((resolve) => setTimeout(resolve, delay));
      try {
        job = await request(jobUrl);
        delay = 850;
      } catch (error) {
        if (error.status && error.status < 500) throw error;
        status.textContent = "Reconnecting to the studio to check your render…";
        delay = Math.min(delay * 2, 10000);
        continue;
      }
      lastPreview = storyboardPreviewUrl(jobUrl, job.preview) || lastPreview;
      if (watching() && job.state === "running") showStudioPreview(lastPreview);
      if (watching() && job.storyboards) showStoryboardChoices($("#studio-storyboards"), jobUrl, job.storyboards);
      if ((job.progress || job.step) && watching()) {
        $("#decisions").hidden = false;
        $("#timeline").hidden = true;
        $("#direction").textContent = job.progress || "Generating your video…";
        status.textContent = "";
      }
    } while (job.state === "running");
    if (job.state !== "ready")
      throw new Error(job.error || "The cut could not finish.");
    if (!watching()) {
      await library();
      if (!background && version === selection) {
        desk.classList.add("composing");
        $("#kind").textContent = "Workspace";
        $("#cut-title").textContent = "New cut";
        $("#brief-copy").textContent = "";
        $("#decisions").hidden = true;
        showStoryboardChoices($("#studio-storyboards"), null, null);
      }
      status.textContent = "Your previous film is ready in Cuts.";
      return;
    }
    const finishedId = jobUrl.split("/").pop();
    await openSaved(
      { id: finishedId, title: submittedBrief.slice(0, 90) },
      true,
      job,
    );
    if (selected?.id === finishedId) {
      status.textContent = "Your film is ready to play and share.";
      if (brief.value === submittedBrief) { form.reset(); saveDraft(); }
    }
    await library();
    if (selected?.id === finishedId) $("#screen").scrollTop = 0;
  } catch (error) {
    if (!background && version === selection) {
      $("#kind").textContent = "Render failed";
      $("#direction").textContent = error.message;
      showStudioPreview(lastPreview, true);
      retainedFailedPreview = Boolean(lastPreview);
    }
    status.textContent = error.message;
  } finally {
    if (version === selection && !retainedFailedPreview) showStudioPreview(null);
    try { sessionStorage.removeItem("cut36.pending"); } catch {}
    submit.disabled = false;
  }
}
async function restoreWorkspace() {
  let previous;
  try {
    previous = localStorage.getItem("cut36.last-workspace");
  } catch {
    // Private browsing may disable local storage.
  }
  const version = selection;
  const items = await library();
  if (selection !== version) return;
  let pending;
  try { pending = JSON.parse(sessionStorage.getItem("cut36.pending")); } catch {}
  let restoredDraft = null;
  try { restoredDraft = sessionStorage.getItem(draftKey); } catch {}
  if (restoredDraft !== null) { brief.value = restoredDraft; resizeBrief(); }
  const hasPending = typeof pending?.submittedBrief === "string" && /^\/api\/jobs\/[a-f0-9]{32}$/.test(pending.jobUrl);
  if (hasPending && previous === "rendering") {
    brief.value = restoredDraft ?? pending.submittedBrief;
    return renderBrief(pending.submittedBrief, pending.jobUrl);
  }
  const item = items.find((job) => job.id === previous);
  if (item) await openSaved(item, false);
  else newCut();
  if (hasPending) await renderBrief(pending.submittedBrief, pending.jobUrl, true);
}
if (!chatPage) restoreWorkspace().catch((error) => {
  status.textContent = error.message;
});

request("/api/session")
  .then(session => {
    $(".local").textContent = session.mode;
    falConnected = session.mode === "fal connected";
  })
  .catch(() => {});
