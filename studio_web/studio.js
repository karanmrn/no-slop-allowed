const form = document.querySelector("#brief-form");
const brief = document.querySelector("#brief");
const button = form.querySelector("button");
const status = document.querySelector("#status");
const film = document.querySelector("#film");
const emptyScreen = document.querySelector("#empty-screen");
const screenMessage = document.querySelector("#screen-message");
const artifacts = document.querySelector("#artifacts");

async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (button.disabled) return;
  button.disabled = true;
  status.textContent = "Submitting your brief…";
  try {
    const { status: jobUrl } = await request("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brief: brief.value })
    });
    status.textContent = "Rendering your film. Keep this tab open.";
    if (film.hidden) screenMessage.textContent = "Rendering…";
    let job;
    do {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      job = await request(jobUrl);
    } while (job.state === "running");
    if (job.state !== "ready") throw new Error(job.error || "The cut could not finish.");
    film.src = job.movie;
    film.hidden = false;
    emptyScreen.hidden = true;
    document.querySelector("#download").href = job.download;
    document.querySelector("#trace").href = job.trace;
    artifacts.hidden = false;
    status.textContent = "Your cut is ready.";
  } catch (error) {
    status.textContent = error.message;
    screenMessage.textContent = "Your film will appear here.";
  } finally {
    button.disabled = false;
  }
});
