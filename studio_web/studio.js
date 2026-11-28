const $ = (selector) => document.querySelector(selector);
const form = $("#brief-form");
const brief = $("#brief");
const submit = form.querySelector("[type=submit]");
const status = $("#status");
const film = $("#film");
const caption = $("#caption");
const xDraft = $("#x-draft");
const nativeShare = $("#share");
const exampleBrief =
  "I open our East London café at seven tomorrow. Make an Instagram Reel that gets people to come in for their first Minor Figures oat flat white.";
const example = {
  id: "example",
  title: "One continuous pour",
  kind: "Studio example",
  movie: "/preview.mp4",
  download: "/preview.mp4",
  trace: "/preview.json",
  filename: "Minor Figures.mp4",
  note: "Minor Figures · 12-second film",
  caption:
    "Start with a circle. Draw with oat. Leave a signature. Minor Figures.",
};
let selected;
let shareFile;
let selection = 0;

async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      data.error || "The local studio could not complete the request.",
    );
  return data;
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
async function select(cut, autoplay = false) {
  const version = ++selection;
  selected = cut;
  shareFile = null;
  nativeShare.hidden = true;
  film.pause();
  film.poster = cut.id === "example" ? "/preview.jpg" : "";
  film.src = cut.movie;
  film.setAttribute("aria-label", cut.title);
  $("#cut-title").textContent = cut.title;
  $("#kind").textContent = cut.kind;
  $("#direction").textContent = cut.note;
  $("#download").href = cut.download;
  $("#download").download = cut.filename;
  $("#trace").href = cut.trace;
  $("#share-status").textContent = "";
  caption.value = loadCaption(cut);
  updateDraft();
  document.querySelectorAll(".history-item").forEach((item) => {
    item.setAttribute("aria-current", String(item.dataset.id === cut.id));
  });
  if (autoplay && !matchMedia("(prefers-reduced-motion: reduce)").matches)
    film.play().catch(() => {});
  if (!navigator.canShare || !navigator.share) return;
  try {
    if (
      !navigator.canShare({
        files: [new File([""], "video.mp4", { type: "video/mp4" })],
      })
    )
      return;
    const response = await fetch(cut.movie);
    if (!response.ok) return;
    const file = new File([await response.blob()], cut.filename, {
      type: "video/mp4",
    });
    if (version === selection && navigator.canShare({ files: [file] })) {
      shareFile = file;
      nativeShare.hidden = false;
    }
  } catch {
    /* The MP4 download and X draft remain available. */
  }
}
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
$("#try").addEventListener("click", () => {
  if (brief.value.trim() && brief.value !== exampleBrief) {
    brief.focus();
    status.textContent = "Clear your current brief to try the café example.";
    return;
  }
  brief.value = exampleBrief;
  brief.focus();
});
async function openSaved(item, autoplay) {
  const requestVersion = ++selection;
  const base = "/api/jobs/" + item.id;
  const trace = await request(base + "/trace");
  if (requestVersion !== selection) return;
  const data = trace.steps
    ?.map((step) => step.outputs)
    .find((step) => step?.selected_concept);
  const descriptions = data?.beats?.map((beat) => beat.copy).filter(Boolean);
  await select(
    {
      id: item.id,
      title: data?.selected_concept || item.title,
      note: data?.rationale || item.title,
      caption: descriptions?.join(" ") || item.title,
      movie: base + "/film",
      download: base + "/download",
      filename: "Cut36-" + item.id.slice(0, 8) + ".mp4",
      trace: base + "/trace",
      kind: "Your film",
    },
    autoplay,
  );
}
async function library() {
  const items = await request("/api/library");
  const list = $("#history");
  list.replaceChildren();
  for (const item of [...items, example]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "history-item";
    button.dataset.id = item.id;
    button.setAttribute("aria-current", String(item.id === selected?.id));
    const title = document.createElement("span");
    title.textContent = item.title;
    const meta = document.createElement("small");
    meta.textContent =
      item.id === "example"
        ? "Example film"
        : new Date(item.updated * 1000).toLocaleDateString();
    button.append(title, meta);
    button.addEventListener("click", async () => {
      try {
        if (item.id === "example") await select(example);
        else await openSaved(item, false);
        $("#screen").scrollIntoView({ block: "nearest" });
      } catch (error) {
        status.textContent = error.message;
      }
    });
    list.append(button);
  }
}
function submission() {
  const data = {
    brief: brief.value,
    format: document.querySelector("#format").value,
    music: document.querySelector("#music").value,
    animate: document.querySelector("#animate").checked,
    sizes: {},
  };
  const files = [];
  for (const [id, limit] of [
    ["audio", 12 * 1024 ** 2],
    ["footage", 32 * 1024 ** 2],
    ["evidence", 256 * 1024],
  ]) {
    const file = document.getElementById(id).files[0];
    if (!file) continue;
    if (!file.size || file.size > limit)
      throw new Error("Check file sizes in Creative controls.");
    data.sizes[id] = file.size;
    files.push(file);
  }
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
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  status.textContent = "Sending brief…";
  try {
    const { status: jobUrl } = await request("/api/jobs", submission());
    status.textContent = "Choosing a creative direction…";
    let job;
    do {
      await new Promise((resolve) => setTimeout(resolve, 850));
      job = await request(jobUrl);
      if (job.step) status.textContent = "Completed · " + job.step;
    } while (job.state === "running");
    if (job.state !== "ready")
      throw new Error(job.error || "The cut could not finish.");
    await openSaved(
      { id: jobUrl.split("/").pop(), title: brief.value.slice(0, 90) },
      true,
    );
    status.textContent = "Your film is ready to play and share.";
    await library();
    $("#screen").scrollIntoView({ block: "nearest" });
  } catch (error) {
    status.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});
select(example);
library().catch((error) => {
  status.textContent = error.message;
});
