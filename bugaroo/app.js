const API_URL = "https://dexter-bain.onrender.com/api/bugaroo/playtest";
const steps = ["open_site", "learn_controls", "play_rounds", "stress_test", "write_report"];
const form = document.querySelector("#playtest-form");
const urlInput = document.querySelector("#game-url");
const permissionInput = document.querySelector("#permission");
const permissionOrigin = document.querySelector("#permission-origin");
const startButton = document.querySelector("#start-button");
const errorBox = document.querySelector("#form-error");
const activity = document.querySelector("#activity");
const statePill = document.querySelector("#state-pill");
const progressTitle = document.querySelector("#progress-title");
const reportPanel = document.querySelector("#report-panel");
const waitingView = document.querySelector("#waiting-view");
const liveView = document.querySelector("#live-view");
const browserShot = document.querySelector("#browser-shot");
const runStats = document.querySelector("#run-stats");

function normalizeUrl(value) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  })[char]);
}

function formatDuration(seconds) {
  if (!seconds) return "Not recorded";
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

function updateOrigin() {
  try {
    permissionOrigin.textContent = new URL(normalizeUrl(urlInput.value)).origin;
  } catch {
    permissionOrigin.textContent = "the game address above";
  }
}

function setRunning(running) {
  startButton.disabled = running;
  urlInput.disabled = running;
  permissionInput.disabled = running;
  startButton.textContent = running ? "Playing…" : "Start playtest";
  statePill.textContent = running ? "Live" : "Ready";
  statePill.classList.toggle("is-running", running);
}

function setStep(step, complete = false) {
  const activeIndex = steps.indexOf(step);
  document.querySelectorAll("#progress-list li").forEach((item, index) => {
    const done = complete || index < activeIndex;
    const current = !complete && index === activeIndex;
    item.classList.toggle("complete", done);
    item.classList.toggle("current", current);
    item.querySelector(".step-mark").textContent = done ? "✓" : String(index + 1);
  });
}

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

function listHtml(items) {
  return (items || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
}

function renderReport(report) {
  const urgent = report.bugs.filter((bug) => bug.severity === "blocker" || bug.severity === "high").length;
  const findings = report.bugs.length
    ? report.bugs.map((bug, index) => `
      <details class="bug-card" ${index === 0 ? "open" : ""}>
        <summary>
          <span class="severity severity-${escapeHtml(bug.severity)}">${escapeHtml(bug.severity)}</span>
          <span class="bug-title">${escapeHtml(bug.title)}</span><span class="disclosure" aria-hidden="true">+</span>
        </summary>
        <div class="bug-body">
          <p class="impact">${escapeHtml(bug.whyItMatters)}</p>
          <div class="bug-grid">
            <div><h4>Evidence</h4><p class="evidence">${escapeHtml(bug.evidence)}</p>
              <dl class="expected-actual">
                <div><dt>Expected</dt><dd>${escapeHtml(bug.expected)}</dd></div>
                <div><dt>Actual</dt><dd>${escapeHtml(bug.actual)}</dd></div>
              </dl>
            </div>
            <div><h4>How to reproduce</h4><ol>${listHtml(bug.reproductionSteps)}</ol>
              <p class="acceptance"><strong>Repair check:</strong> ${escapeHtml(bug.acceptanceCheck)}</p>
            </div>
          </div>
        </div>
      </details>`).join("")
    : `<div class="no-bugs"><strong>No repeatable bugs were confirmed in this run.</strong><p>${escapeHtml(report.game.summary)}</p></div>`;

  reportPanel.innerHTML = `
    <div class="report-content">
      <header class="report-header">
        <div><p class="eyebrow">${escapeHtml(report.game.title)} · playtest report</p><h2>${escapeHtml(report.verdict.headline)}</h2><p>${escapeHtml(report.verdict.summary)}</p></div>
        <div class="score-card" aria-label="Game health score ${escapeHtml(report.verdict.score)} out of 10"><strong>${Number(report.verdict.score).toFixed(1)}</strong><span>/ 10</span><small>game health</small></div>
      </header>
      <div class="report-summary">
        <div><strong>${report.bugs.length}</strong><span>bugs found</span></div>
        <div><strong>${urgent}</strong><span>need attention</span></div>
        <div><strong>${report.tested.length}</strong><span>checks completed</span></div>
      </div>
      <section class="findings">
        <div class="subheading-row"><div><p class="eyebrow">Observed findings</p><h3>What needs fixing</h3></div><span>${report.bugs.length ? "Verified in play" : "No confirmed bugs"}</span></div>
        ${findings}
      </section>
      <section class="repair-card">
        <div class="repair-heading"><div><p class="eyebrow">Hand off the fix</p><h3>Repair prompt</h3></div><button class="copy-button" id="copy-prompt" type="button">Copy repair prompt</button></div>
        <pre><code id="repair-prompt"></code></pre>
      </section>
      <div class="coverage-grid">
        <section><h3>What Bugaroo tested</h3><ul>${listHtml(report.tested)}</ul></section>
        <section><h3>Run limits</h3>${report.limitations.length ? `<ul>${listHtml(report.limitations)}</ul>` : "<p>No important limitations were reported.</p>"}</section>
      </div>
    </div>`;
  document.querySelector("#repair-prompt").textContent = report.repairPrompt;
  document.querySelector("#copy-prompt").addEventListener("click", async (event) => {
    await navigator.clipboard.writeText(report.repairPrompt);
    event.currentTarget.textContent = "Copied!";
    setTimeout(() => { event.currentTarget.textContent = "Copy repair prompt"; }, 2200);
  });
  runStats.hidden = false;
  runStats.innerHTML = `<div><dt>Time tested</dt><dd>${escapeHtml(formatDuration(report.game.durationSeconds))}</dd></div><div><dt>Rounds</dt><dd>${escapeHtml(report.game.roundsPlayed)}</dd></div><div><dt>Actions</dt><dd>${escapeHtml(report.game.actionsTaken)}</dd></div>`;
  progressTitle.textContent = "Field report ready";
  statePill.textContent = "Complete";
  setStep("write_report", true);
}

urlInput.addEventListener("input", updateOrigin);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorBox.hidden = true;
  const targetUrl = normalizeUrl(urlInput.value);
  try {
    const parsed = new URL(targetUrl);
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Enter a normal public website address.");
    if (!permissionInput.checked) throw new Error("Confirm that you have permission to test this game.");
  } catch (error) {
    showError(error.message || "Enter a valid game URL.");
    return;
  }

  setRunning(true);
  setStep("open_site");
  activity.textContent = "Starting a protected browser session…";
  reportPanel.innerHTML = `<div class="empty-report running-report"><span class="waiting-orb">B</span><div><p class="eyebrow">Playtest underway</p><h2>Bugaroo is testing the game.</h2><p>The report will appear here as soon as the hosted browser finishes.</p></div></div>`;
  liveView.hidden = true;
  waitingView.hidden = false;
  runStats.hidden = true;

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: targetUrl, permission: true }),
    });
    if (!response.ok || !response.body) throw new Error((await response.text()) || "The playtest could not start.");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const update = JSON.parse(line);
        if (update.type === "status") {
          setStep(update.step);
          activity.textContent = update.message;
        } else if (update.type === "activity") {
          activity.textContent = update.title;
          if (update.screenshot) {
            browserShot.src = update.screenshot;
            liveView.hidden = false;
            waitingView.hidden = true;
          }
        } else if (update.type === "result") {
          renderReport(update.report);
          activity.textContent = "Playtest complete. Your report is ready.";
        } else if (update.type === "error") {
          throw new Error(update.message);
        }
      }
      if (done) break;
    }
  } catch (error) {
    showError(error.message || "The playtest stopped unexpectedly. Please try again.");
    activity.textContent = "Playtest stopped.";
    statePill.textContent = "Stopped";
  } finally {
    setRunning(false);
    if (statePill.textContent === "Ready" && document.querySelector("#repair-prompt")) statePill.textContent = "Complete";
  }
});
