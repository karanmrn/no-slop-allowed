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
          const result = await request("/api/jobs", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({brief, treatment:turn.treatment})});
          turn.job = result.status;
          save();
        }
        for (;;) {
          const job = await request(turn.job);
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
            $("#thread").children[index * 2 + 1].textContent = status;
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
  turns.push({text,treatment,status:busy ? "Queued for the next version." : "Starting your video…"});
  field.value = ""; save(); show(); render(); field.focus();
};
field.onkeydown = event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault(); $("form").requestSubmit();
  }
};
$("#fresh").onclick = () => { turns = []; picker.value = ""; field.value = ""; save(); show(); field.focus(); };
show(); render();
