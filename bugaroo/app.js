const API_BASE = "https://dexter-bain.onrender.com/api/bugaroo";
const API_URL = `${API_BASE}/playtest`;
const JOB_STORAGE_KEY = "bugaroo-active-playtest-v1";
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
const etaTime = document.querySelector("#eta-time");
const etaChange = document.querySelector("#eta-change");
let countdownTimer = null;
let countdownDeadline = 0;
let playtestRunning = false;
let currentStep = "open_site";
let activityCount = 0;
let activeJobId = "";
let jobPollTimer = null;
let pollingJob = false;
let lastJobEventCount = 0;
let pollFailures = 0;
let reportRendered = false;
let reportJobId = "";

const stepEstimates = {
  open_site: 150,
  learn_controls: 120,
  play_rounds: 85,
  stress_test: 45,
  write_report: 18,
};

const stepReasons = {
  learn_controls: "The site opened and Bugaroo can begin learning it.",
  play_rounds: "The controls are understood, so the main play check is underway.",
  stress_test: "The main loop is covered and only edge cases remain.",
  write_report: "Testing is complete and the report is being assembled.",
};

function normalizeUrl(value) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function createJobId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (digit) => {
    const random = globalThis.crypto?.getRandomValues
      ? globalThis.crypto.getRandomValues(new Uint8Array(1))[0]
      : Math.floor(Math.random() * 256);
    return (Number(digit) ^ (random & (15 >> (Number(digit) / 4)))).toString(16);
  });
}

function saveActiveJob(jobId, url) {
  activeJobId = jobId;
  try {
    localStorage.setItem(JOB_STORAGE_KEY, JSON.stringify({ jobId, url, startedAt: Date.now() }));
  } catch {
    // The live page can still finish even when browser storage is unavailable.
  }
}

function readActiveJob() {
  try {
    const saved = JSON.parse(localStorage.getItem(JOB_STORAGE_KEY) || "null");
    return saved && typeof saved.jobId === "string" && typeof saved.url === "string" ? saved : null;
  } catch {
    return null;
  }
}

function clearActiveJob(jobId = activeJobId) {
  try {
    const saved = readActiveJob();
    if (!saved || saved.jobId === jobId) localStorage.removeItem(JOB_STORAGE_KEY);
  } catch {
    // Nothing else is required when storage is unavailable.
  }
  if (activeJobId === jobId) activeJobId = "";
}

function stopJobPolling() {
  pollingJob = false;
  clearTimeout(jobPollTimer);
  jobPollTimer = null;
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

function formatCountdown(seconds) {
  const safe = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safe / 60);
  return `${minutes}:${String(safe % 60).padStart(2, "0")}`;
}

function remainingSeconds() {
  return countdownDeadline ? Math.max(0, Math.ceil((countdownDeadline - Date.now()) / 1000)) : 0;
}

function renderCountdown() {
  etaTime.textContent = countdownDeadline ? formatCountdown(remainingSeconds()) : "—";
}

function announceAdjustment(delta, reason) {
  if (Math.abs(delta) < 5) {
    etaChange.textContent = reason;
    return;
  }
  const verb = delta > 0 ? "Added" : "Took away";
  etaChange.textContent = `${verb} ${formatCountdown(Math.abs(delta))} — ${reason}`;
  etaChange.classList.remove("time-added", "time-removed");
  etaChange.classList.add(delta > 0 ? "time-added" : "time-removed");
}

function adjustCountdown(targetSeconds, reason) {
  if (!countdownDeadline) return;
  const before = remainingSeconds();
  countdownDeadline = Date.now() + targetSeconds * 1000;
  announceAdjustment(targetSeconds - before, reason);
  renderCountdown();
}

function addCountdown(seconds, reason) {
  if (!countdownDeadline) return;
  countdownDeadline += seconds * 1000;
  announceAdjustment(seconds, reason);
  renderCountdown();
}

function startCountdown() {
  clearInterval(countdownTimer);
  playtestRunning = true;
  activityCount = 0;
  currentStep = "open_site";
  countdownDeadline = Date.now() + stepEstimates.open_site * 1000;
  etaChange.classList.remove("time-added", "time-removed");
  etaChange.textContent = "Starting estimate — it will change as Bugaroo learns the site.";
  renderCountdown();
  countdownTimer = setInterval(() => {
    if (!playtestRunning) return;
    if (remainingSeconds() <= 0) {
      addCountdown(30, "The browser is still working, so the estimate has been extended.");
    } else {
      renderCountdown();
    }
  }, 1000);
}

function finishCountdown(label) {
  playtestRunning = false;
  clearInterval(countdownTimer);
  countdownTimer = null;
  countdownDeadline = 0;
  etaTime.textContent = label;
}

function updateOrigin() {
  try {
    permissionOrigin.textContent = new URL(normalizeUrl(urlInput.value)).origin;
  } catch {
    permissionOrigin.textContent = "the game address above";
  }
}

function setRunning(running) {
  playtestRunning = running;
  startButton.disabled = running;
  urlInput.disabled = running;
  permissionInput.disabled = running;
  startButton.textContent = running ? "Playing…" : "Start playtest";
  if (running) statePill.textContent = "Live";
  else if (!['Complete', 'Stopped'].includes(statePill.textContent)) statePill.textContent = "Ready";
  statePill.classList.toggle("is-running", running);
}

function setStep(step, complete = false) {
  const changed = step !== currentStep;
  currentStep = step;
  if (!complete && changed && countdownDeadline && stepEstimates[step]) {
    adjustCountdown(stepEstimates[step], stepReasons[step] || "The estimate changed with the playtest stage.");
  }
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

async function submitAdviceRating(container, score) {
  const improvementIndex = Number(container.dataset.ratingIndex);
  const status = container.querySelector(".rating-status");
  const buttons = [...container.querySelectorAll(".rating-button")];
  buttons.forEach((button) => { button.disabled = true; });
  status.textContent = "Saving your rating…";
  status.classList.remove("rating-error");
  try {
    const response = await fetch(`${API_BASE}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId: reportJobId, improvementIndex, score }),
    });
    if (!response.ok) throw new Error((await response.text()) || "The rating could not be saved.");
    buttons.forEach((button) => {
      const selected = Number(button.dataset.score) === score;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    status.textContent = "Saved — Bugaroo will use this in future reports.";
  } catch (error) {
    status.textContent = error.message || "The rating could not be saved.";
    status.classList.add("rating-error");
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

function renderReport(report) {
  reportRendered = true;
  const completedJobId = activeJobId;
  reportJobId = completedJobId;
  stopJobPolling();
  clearActiveJob(completedJobId);
  const improvements = Array.isArray(report.improvements) ? report.improvements : [];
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
        <div><strong>${improvements.length}</strong><span>ways to improve</span></div>
        <div><strong>${report.tested.length}</strong><span>checks completed</span></div>
      </div>
      <section class="findings">
        <div class="subheading-row"><div><p class="eyebrow">Observed findings</p><h3>What needs fixing</h3></div><span>${report.bugs.length ? "Verified in play" : "No confirmed bugs"}</span></div>
        ${findings}
      </section>
      <section class="improvements">
        <div class="subheading-row"><div><p class="eyebrow">Always included</p><h3>10 ways to make it better</h3></div><span>Actionable polish</span></div>
        <div class="improvement-grid">
          ${improvements.map((improvement, index) => `
            <article class="improvement-card">
              <div class="improvement-top"><span class="improvement-number">${String(index + 1).padStart(2, "0")}</span><span class="priority priority-${escapeHtml(improvement.priority)}">${escapeHtml(improvement.priority)}</span></div>
              <h4>${escapeHtml(improvement.title)}</h4>
              <p>${escapeHtml(improvement.whyItHelps)}</p>
              <div><strong>Do this</strong><span>${escapeHtml(improvement.suggestion)}</span></div>
              <div class="improvement-check"><strong>Done when</strong><span>${escapeHtml(improvement.acceptanceCheck)}</span></div>
              <div class="advice-rating" data-rating-index="${index}">
                <strong>Rate this advice</strong>
                <div class="rating-buttons" role="group" aria-label="Rate ${escapeHtml(improvement.title)} from 1 to 5">
                  ${[1, 2, 3, 4, 5].map((score) => `<button class="rating-button" type="button" data-score="${score}" aria-pressed="false" aria-label="${score} out of 5">${score}</button>`).join("")}
                </div>
                <small class="rating-status" aria-live="polite">1 = not useful · 5 = excellent</small>
              </div>
            </article>`).join("")}
        </div>
      </section>
      <section class="repair-card">
        <div class="repair-heading"><div><p class="eyebrow">Hand off every change</p><h3>AI agent prompt</h3></div><button class="copy-button" id="copy-prompt" type="button">Copy AI agent prompt</button></div>
        <pre><code id="repair-prompt"></code></pre>
      </section>
      <div class="coverage-grid">
        <section><h3>What Bugaroo tested</h3><ul>${listHtml(report.tested)}</ul></section>
        <section><h3>Run limits</h3>${report.limitations.length ? `<ul>${listHtml(report.limitations)}</ul>` : "<p>No important limitations were reported.</p>"}</section>
      </div>
    </div>`;
  document.querySelectorAll(".advice-rating").forEach((container) => {
    container.querySelectorAll(".rating-button").forEach((button) => {
      button.addEventListener("click", () => submitAdviceRating(container, Number(button.dataset.score)));
    });
  });
  document.querySelector("#repair-prompt").textContent = report.repairPrompt;
  document.querySelector("#copy-prompt").addEventListener("click", async (event) => {
    await navigator.clipboard.writeText(report.repairPrompt);
    event.currentTarget.textContent = "Copied!";
    setTimeout(() => { event.currentTarget.textContent = "Copy AI agent prompt"; }, 2200);
  });
  runStats.hidden = false;
  runStats.innerHTML = `<div><dt>Time tested</dt><dd>${escapeHtml(formatDuration(report.game.durationSeconds))}</dd></div><div><dt>Rounds</dt><dd>${escapeHtml(report.game.roundsPlayed)}</dd></div><div><dt>Actions</dt><dd>${escapeHtml(report.game.actionsTaken)}</dd></div>`;
  progressTitle.textContent = "Field report ready";
  statePill.textContent = "Complete";
  finishCountdown("Done");
  etaChange.textContent = "Finished — the estimate is no longer changing.";
  etaChange.classList.remove("time-added", "time-removed");
  setStep("write_report", true);
  setRunning(false);
}

function prepareRunningView(message) {
  errorBox.hidden = true;
  reportRendered = false;
  reportJobId = "";
  setRunning(true);
  startCountdown();
  setStep("open_site");
  progressTitle.textContent = "Following the run";
  activity.textContent = message;
  reportPanel.innerHTML = `<div class="empty-report running-report"><span class="waiting-orb">B</span><div><p class="eyebrow">Playtest underway</p><h2>Bugaroo is testing the game.</h2><p>You can lock your screen or close this tab. The report will be restored when you return.</p></div></div>`;
  liveView.hidden = true;
  waitingView.hidden = false;
  runStats.hidden = true;
}

function handleUpdate(update) {
  if (update.type === "job" && typeof update.jobId === "string") {
    activeJobId = update.jobId;
  } else if (update.type === "status") {
    setStep(update.step);
    activity.textContent = update.message;
  } else if (update.type === "activity") {
    activityCount += 1;
    if (activityCount % 4 === 0 && currentStep !== "write_report") {
      addCountdown(20, "Bugaroo found more interactions worth checking.");
    }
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
    const error = new Error(update.message || "The playtest stopped unexpectedly.");
    error.terminal = true;
    throw error;
  }
}

function stopWithError(message, jobId = activeJobId) {
  stopJobPolling();
  clearActiveJob(jobId);
  showError(message || "The playtest stopped unexpectedly. Please try again.");
  activity.textContent = "Playtest stopped.";
  statePill.textContent = "Stopped";
  finishCountdown("Stopped");
  etaChange.textContent = "The countdown stopped with the playtest.";
  setRunning(false);
}

async function pollJob(jobId) {
  if (!pollingJob || activeJobId !== jobId) return;
  try {
    const response = await fetch(`${API_BASE}/jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" });
    if (response.status === 404) {
      stopWithError("This saved playtest is no longer available. Please start a new one.", jobId);
      return;
    }
    if (!response.ok) throw new Error("Bugaroo could not reconnect yet.");
    const job = await response.json();
    pollFailures = 0;
    const events = Array.isArray(job.events) ? job.events : [];
    for (const update of events.slice(lastJobEventCount)) {
      handleUpdate(update);
      if (reportRendered) return;
    }
    lastJobEventCount = events.length;
    if (job.status === "completed") {
      if (job.report && !reportRendered) handleUpdate({ type: "result", report: job.report });
      return;
    }
    if (job.status === "failed") {
      stopWithError(job.error || "The playtest stopped before it could finish.", jobId);
      return;
    }
    activity.textContent = "Bugaroo is still playing on the server. It is safe to lock this screen.";
    jobPollTimer = setTimeout(() => pollJob(jobId), 2500);
  } catch (error) {
    if (!pollingJob || activeJobId !== jobId) return;
    if (error.terminal) {
      stopWithError(error.message, jobId);
      return;
    }
    pollFailures += 1;
    activity.textContent = "Reconnecting to the playtest that is still running on the server…";
    jobPollTimer = setTimeout(() => pollJob(jobId), Math.min(8000, 2500 + pollFailures * 500));
  }
}

function beginJobPolling(jobId, resumed = false) {
  stopJobPolling();
  pollingJob = true;
  pollFailures = 0;
  if (resumed) activity.textContent = "Restoring the playtest that kept running while you were away…";
  void pollJob(jobId);
}

function resumeSavedJob() {
  const saved = readActiveJob();
  if (!saved) return;
  activeJobId = saved.jobId;
  lastJobEventCount = 0;
  urlInput.value = saved.url;
  permissionInput.checked = true;
  updateOrigin();
  prepareRunningView("Restoring the playtest that kept running while you were away…");
  beginJobPolling(saved.jobId, true);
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

  stopJobPolling();
  const jobId = createJobId();
  saveActiveJob(jobId, targetUrl);
  lastJobEventCount = 0;
  prepareRunningView("Starting a protected browser session…");

  let serverRejected = false;
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: targetUrl, permission: true, jobId }),
    });
    if (!response.ok || !response.body) {
      serverRejected = true;
      const message = (await response.text()) || "The playtest could not start.";
      throw new Error(message);
    }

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
        lastJobEventCount += 1;
        handleUpdate(JSON.parse(line));
        if (reportRendered) return;
      }
      if (done) break;
    }
    if (!reportRendered) beginJobPolling(jobId);
  } catch (error) {
    if (!serverRejected && !error.terminal && activeJobId && !reportRendered) {
      activity.textContent = "The screen connection paused, but Bugaroo is still running on the server…";
      beginJobPolling(jobId);
      return;
    }
    stopWithError(error.message || "The playtest stopped unexpectedly. Please try again.", jobId);
  } finally {
    if (!pollingJob && !reportRendered && statePill.textContent !== "Stopped") setRunning(false);
  }
});

updateOrigin();
resumeSavedJob();
