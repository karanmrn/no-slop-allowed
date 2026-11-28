const $ = selector => document.querySelector(selector);
const field = $("textarea");
const picker = $("#brief-picker");
let presets = [];
request("/api/hidden-briefs").then(rows => {
  presets = rows;
  rows.forEach((row, index) => picker.add(new Option(row.title + " · " + row.treatment, String(index))));
  picker.hidden = !!turns.length || !rows.length;
}).catch(() => {});
picker.onchange = () => {
  if (picker.value !== "") field.value = presets[Number(picker.value)].brief;
  field.focus();
};
let turns;
try { turns = JSON.parse(localStorage.getItem("cut36.chat") || "[]"); } catch { turns = []; }
let busy = false;
const attachments = new WeakMap();
let falConnected = false;
request("/api/session").then(session => { falConnected = session.mode === "fal connected"; }).catch(() => {});
function boards(turn) {
  const box = document.createElement("details");
  const title = document.createElement("summary");
  title.textContent = "Compare storyboard openings";
  box.append(title);
  for (const id of ["a", "b"]) {
    const image = document.createElement("img");
    image.src = turn.job + "/board-" + id;
    image.alt = "Storyboard " + id.toUpperCase() + (id === turn.boards.winner ? ", selected" : "");
    box.append(image);
  }
  const note = document.createElement("p");
  note.textContent = "Selected " + turn.boards.winner.toUpperCase() + ". " + turn.boards.reason;
  box.append(note);
  return box;
}
function submission(turn, brief) {
  const file = attachments.get(turn);
  const data = {brief, treatment:turn.treatment};
  if (!file && turn.hasBrand) throw Error("Reattach the brand image and send this request again.");
  if (!file) return {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)};
  const meta = new Blob([JSON.stringify({...data, sizes:{brand:file.size}})]);
  return {method:"POST",headers:{"Content-Type":"application/vnd.cut36.job",
    "X-Cut36-Metadata-Length":String(meta.size)},body:new Blob([meta,file])};
}
function save() { localStorage.setItem("cut36.chat", JSON.stringify(turns)); }
function bubble(content, user = false) {
  const el = document.createElement("article");
  el.textContent = content;
  if (user) el.className = "user";
  $("#thread").append(el);
  return el;
}
function show() {
  $("#thread").replaceChildren();
  picker.hidden = !!turns.length || !presets.length;
  $("h1").hidden = !!turns.length;
  $("#fresh").hidden = !turns.length || turns.some(t => !t.done);
  field.placeholder = turns.length ? "What would you like to change?" : "Describe your video…";
  for (const turn of turns) {
    bubble(turn.text, true);
    const reply = bubble(turn.status);
    if (turn.boards) reply.append(boards(turn));
    if (turn.movie) {
      const video = document.createElement("video");
      video.controls = true;
      video.preload = "metadata";
      video.src = turn.movie;
      const link = document.createElement("a");
      link.href = turn.download;
      link.download = "Cut36.mp4";
      link.textContent = "Download video";
      reply.append(video, link);
    }
  }
  $("main").scrollTop = $("main").scrollHeight;
}
async function request(url, options) {
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Request failed.");
  return result;
}
async function render() {
  if (busy) return;
  busy = true;
  try {
    for (const turn of turns) {
      if (turn.done) continue;
      try {
        if (!turn.job) {
          const brief = turns.slice(0, turns.indexOf(turn) + 1).map(t => t.text).join("\nRevision: ");
          const result = await request("/api/jobs", submission(turn, brief));
          turn.job = result.status;
          save();
        }
        for (;;) {
          const job = await request(turn.job);
          if (job.storyboards && !turn.boards) { turn.boards = job.storyboards; save(); show(); }
          if (job.state === "failed") throw Error(job.error || "Generation failed.");
          if (job.state === "ready") {
            Object.assign(turn, {movie:job.movie, download:job.download, status:"Your video is ready."});
            break;
          }
          const status = job.step ? "Completed · " + job.step : "Generating your video…";
          if (turn.status !== status) {
            turn.status = status;
            save();
            const index = turns.indexOf(turn);
            const reply = $("#thread").children[index * 2 + 1];
            reply.firstChild.textContent = status;
          }
          await new Promise(resolve => setTimeout(resolve, 1200));
        }
      } catch (error) { turn.status = error.message; }
      turn.done = true;
      save(); show();
    }
  } finally { busy = false; }
}
$("form").onsubmit = event => {
  event.preventDefault();
  const text = field.value.trim();
  if (!text) return;
  if ([...turns.map(t => t.text),text].join("\nRevision: ").length > 4000) {
    $("#note").textContent = "This conversation has reached the brief limit. Shorten your message or start a new chat.";
    return;
  }
  $("#note").textContent = "";
  const treatment = turns[0]?.treatment || (picker.value === "" ? undefined : presets[Number(picker.value)]?.treatment);
  const file = $("#brand").files[0];
  if (file && (!file.size || file.size > 8 * 1024 * 1024)) {
    $("#note").textContent = "Choose an image smaller than 8 MB."; return;
  }
  const turn = {text, treatment:treatment || (falConnected || file ? "editorial" : undefined),
    hasBrand:!!file, status:busy ? "Queued for the next version." : "Starting your video…"};
  if (file) attachments.set(turn,file);
  turns.push(turn);
  field.value = ""; save(); show(); render(); field.focus();
};
field.onkeydown = event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault(); $("form").requestSubmit();
  }
};
$("#fresh").onclick = () => { turns = []; picker.value = ""; $("#brand").value = ""; field.value = ""; save(); show(); field.focus(); };
show(); render();
