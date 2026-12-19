import { levels, generate, measure, dayId, streaks, timingScore, timingTargets, comboAt,
  tipFor, assess, clamp, upgradeScores, maxHits, sessionPlan, clockText } from "./rhythm.js?v=3";
import { drawIcon, drawSheet, lessonExamples } from "./sheet.js";
import { audioReady, snareAt, clickAt, silence, openMic } from "./audio.js?v=3";
import { waveFile, chooseBest, bestRecording } from "./recordings.js?v=3";

const $ = id => document.getElementById(id);
const set = (id, text) => { $(id).textContent = text; };
const endpoint = "https://dexter-bain.onrender.com/api/drum/score";
const storageKey = "drumroom-v1";
const empty = () => ({history:[], days:[], total:0, scale:100, bestCombo:0});
let data = empty();
let mode = "pads", current, sheet, take, selected;
let bpm = 80;
const requests = new Set();
let lastWarmup = 0;
let clip, clipUrl, temporary = false, removedThrough = 0;
let comparisons = Promise.resolve();

function displayClip(best, inMemory = false) {
  const audio = $("replay");
  if (best?.at !== clip?.at || !clipUrl) {
    audio.pause();
    if (clipUrl) URL.revokeObjectURL(clipUrl);
    clipUrl = best ? URL.createObjectURL(best.blob) : null;
    if (clipUrl) {
      audio.src = clipUrl;
      $("downloadClip").href = clipUrl;
      $("downloadClip").download = "Drumroom-" + new Date(best.at).toISOString().slice(0,10) + ".wav";
    } else {
      audio.removeAttribute("src");
      audio.load();
      $("downloadClip").removeAttribute("href");
    }
  }
  clip = best;
  temporary = inMemory;
  $("clipControls").hidden = !best;
  set("bestScore",best ? best.score + "/100" : "");
  set("clipInfo",best
    ? [levels[best.level-1].name,best.bpm+" BPM",formatDate.format(best.at),inMemory ? "Download before leaving" : ""].filter(Boolean).join(" · ")
    : "Play a microphone session to save your best take here.");
}

async function loadClip() {
  if (temporary) return;
  try { displayClip(await bestRecording()); }
  catch { set("clipInfo","Can’t open recordings in this browser. Check site storage."); }
}

async function compareClip(row,blob,provisional=false) {
  if (row.at <= removedThrough) return;
  const compare = old => chooseBest(old,row,blob,provisional);
  try {
    const best = await bestRecording(compare);
    if (row.at <= removedThrough) return;
    displayClip(best);
  } catch {
    const best = compare(clip);
    if (best !== clip) displayClip(best,true);
  }
  if (row !== selected || provisional) return;
  const won = clip?.at === row.at;
  set("clipStatus",won
    ? (temporary ? "Storage full or blocked. Download your take before leaving." : "Best recording saved in Progress.")
    : "Your previous recording is still your best.");
  $("playBest").hidden = !clip;
}

function keepRecording(row,mic,scored) {
  const blob = waveFile(mic);
  if (!blob) {
    set("clipStatus","No audio was captured. Your timing score is saved.");
    return;
  }
  set("clipStatus","Checking for a new best recording…");
  // Save clear winners immediately. Resolve close scores in playing order,
  // even if the coach answers the second request first.
  comparisons = comparisons.then(async () => {
    await compareClip(row,blob,true);
    await scored;
    await compareClip(row,blob);
  }).catch(() => {
    if (selected===row) set("clipStatus","Couldn’t save this recording.");
  });
}

function readHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && Array.isArray(saved.days) && Array.isArray(saved.history) &&
      saved.history.every(row => row && levels[row.metrics?.level-1] && Number.isFinite(row.score))) {
      data = upgradeScores(saved);
      // Keep in-flight responses attached to their history entries after a tab switch.
      for (const pending of requests) {
        const index = data.history.findIndex(r => r.at===pending.at);
        if (index>=0) data.history[index] = pending;
      }
    }
  } catch {
    set("message","Saved history is unavailable in this browser.");
  }
}
function save() {
  try { localStorage.setItem(storageKey,JSON.stringify(data)); }
  catch {
    $("warning").hidden = false;
    set("warning","Storage is unavailable. New sessions will only last until you leave this page.");
  }
}
const dayWord = n => n + (n === 1 ? " day" : " days");
const stats = () => streaks(data.days);
const formatDate = new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
function updateProgress() {
  const {best,current:run} = stats();
  set("days",run + "-day streak");
  const today = dayId();
  const monday = today - (new Date().getDay()+6)%7;
  const calendar = $("calendar");
  calendar.replaceChildren();
  let count = 0;
  for (let i=0; i<7; i++) {
    const id = monday + i;
    const date = new Date(id*86400000);
    const practiced = data.days.includes(id);
    if (practiced) count++;
    const cell = document.createElement("div");
    cell.textContent = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"][i];
    const badge = document.createElement("b");
    badge.textContent = practiced ? "✓" : date.getUTCDate();
    if (practiced) badge.classList.add("done");
    if (id === today) badge.classList.add("today");
    cell.title = date.toLocaleDateString(undefined,{timeZone:"UTC"}) + (practiced ? " · Practiced" : "");
    cell.append(badge);
    calendar.append(cell);
  }
  set("weekLabel",dayWord(count) + " of practice");
  set("current",run);
  set("best",best);
  set("total",data.total);
  set("comboRecord",data.bestCombo ? data.bestCombo+"×" : "—");
  const latest = data.history.slice(0,5);
  set("average",latest.length ? (latest.reduce((sum,x) => sum+x.score,0)/latest.length).toFixed(1)+"/100" : "—");
  const suggested = assess(data.history);
  set("recommend","Level " + suggested.level + " · " + levels[suggested.level-1].name + " · " + suggested.bpm + " BPM");
  set("advice",suggested.advice);
  const history = $("history");
  history.replaceChildren();
  if (!latest.length) history.append("Your first score will appear here.");
  for (const row of data.history.slice(0,20)) {
    const m = row.metrics;
    const item = document.createElement("div");
    item.className = "historyRow";
    const label = document.createElement("div");
    label.textContent = levels[m.level-1].name + " · " + m.bpm + " BPM";
    const meta = document.createElement("small");
    meta.textContent = formatDate.format(row.at) + (row.minutes ? " · "+row.minutes+" min" : "") + " · " + m.landed + "/" + m.expected + " hits · " +
      (m.mode === "mic" ? "Mic" : "Keys / tap") + " · " + (row.ai ? "AI" : requests.has(row) ? "Scoring…" : "Local") +
      (row.combo == null ? "" : " · " + row.combo + "× combo");
    label.append(meta);
    const detail = document.createElement("small");
    detail.textContent = row.tip;
    label.append(detail);
    if (!row.ai && !requests.has(row)) {
      const retry = document.createElement("button");
      retry.textContent = "Retry AI score";
      retry.onclick = () => requestScore(row,true);
      label.append(retry);
    }
    const score = document.createElement("b");
    score.textContent = row.score + "/100";
    item.append(label,score);
    history.append(item);
  }
}

function showPage(progress) {
  if (take) return;
  $("progress").hidden = !progress;
  $("practice").hidden = progress;
  $("practiceTab").setAttribute("aria-pressed",!progress);
  $("progressTab").setAttribute("aria-pressed",progress);
  if (progress) { updateProgress(); loadClip(); }
  else { $("replay").pause(); sheet = drawSheet($("sheet"),current); }
  window.scrollTo(0,0);
}
function setBpm(value) {
  bpm = clamp(Math.round(Number(value) || bpm),40,160);
  $("bpm").value = bpm;
}
function make(level, tempo) {
  current = generate(level,current);
  const info = levels[level-1];
  setBpm(tempo ?? info.bpm);
  $("level").value = level;
  set("levelName","Level " + level);
  set("topic",info.name);
  set("title",info.title);
  set("tip",current.sticking !== "RL" && level === 1 ? "One hit per beat. Watch for changes of hand." : info.tip);
  sheet = drawSheet($("sheet"),current);
  set("message","");
}
function setMode(which) {
  mode = which;
  const mic = mode === "mic";
  $("padsMode").setAttribute("aria-pressed",!mic);
  $("micMode").setAttribute("aria-pressed",mic);
  $("pads").hidden = mic;
  $("micHint").hidden = !mic;
  $("click").checked = !mic;
  set("message",mic ? "Watch the silent count-in. The mic records your practice pad. Only hit stats go to the coach." : "");
}
function updateResult(row) {
  if (row !== selected) return;
  const pending = requests.has(row);
  set("resultStreak",stats().current + "-day streak");
  set("score",row.score);
  set("source",row.ai ? "AI coach rating" : pending ? "Timing score · Getting your AI rating…" : "Local timing score · AI coach unavailable");
  set("feedback",row.tip);
  const advice = assess(data.history);
  set("nextStep","Up next · " + levels[advice.level-1].name + " at " + advice.bpm + " BPM");
  $("retry").hidden = pending || row.ai;
  const m = row.metrics;
  const full = row.combo === m.expected && !m.extra;
  $("comboResult").classList.toggle("celebrate",full || row.record);
  set("resultCombo",row.combo+"×");
  set("comboTitle",full ? "Full combo!" : row.record ? "New best combo!" : "Best combo this take");
  set("perfectHits",row.perfect+" of "+m.expected+" perfect hits"+(full && row.record ? " · New record" : ""));
  $("summary").replaceChildren();
  const badges = [row.minutes + " min", m.landed + "/" + m.expected + " hits", m.extra + " extra"];
  if (m.landed) badges.push(m.meanErrorMs + " ms avg. offset");
  if (m.mode === "pads" && m.landed) badges.push((m.landed-m.wrongHand) + "/" + m.landed + " correct hands");
  for (const badge of badges) {
    const span = document.createElement("span");
    span.textContent = badge;
    $("summary").append(span);
  }
}
async function requestScore(row,retry=false) {
  if (requests.has(row) || row.ai) return;
  requests.add(row);
  updateResult(row);
  updateProgress();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 60000);
  try {
    const response = await fetch(endpoint,{
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify(row.metrics),signal:abort.signal,credentials:"omit"
    });
    if (!response.ok) throw new Error("unavailable");
    const {score,tip,scale} = await response.json();
    if (scale!==100 || !Number.isInteger(score) || score<1 || score>100 || typeof tip !== "string" || !tip.trim()) throw new Error("invalid");
    Object.assign(row,{score,tip,ai:true});
    save();
    if (retry && row.metrics.mode==="mic") await compareClip(row,null);
  } catch {
    // Preserve the measured score and let the player retry without re-logging.
  } finally {
    clearTimeout(timer);
    requests.delete(row);
    updateResult(row);
    updateProgress();
  }
}

function finish(session) {
  stop();
  if (!session.hits.length) {
    set("message",mode === "mic" ? "No hits detected. Move closer to the drum or try Keys / Tap." : "No hits yet. After the count-in, press J and F or tap the hand buttons.");
    return;
  }
  const metrics = measure(current,session.tempo,session.loops,session.hits,mode);
  const combo = comboAt(session.targets,session.hits);
  const record = combo.best > (data.bestCombo || 0);
  if (record) data.bestCombo = combo.best;
  const row = {at:Date.now(),metrics,score:timingScore(metrics),tip:tipFor(metrics),ai:false,
    combo:combo.best,perfect:combo.perfect,record,minutes:session.length/60};
  data.minutes = row.minutes;
  data.history.unshift(row);
  data.history.length = Math.min(data.history.length,100);
  const day = dayId(new Date(row.at));
  if (!data.days.includes(day)) data.days.push(day);
  data.total++;
  save();
  selected = row;
  $("clipStatus").hidden = !session.mic;
  $("playBest").hidden = true;
  $("result").showModal();
  const scored = requestScore(row);
  if (session.mic) keepRecording(row,session.mic,scored);
}

function drawCombo(current,best) {
  set("comboCount",current+"×");
  set("takeBest",best+"×");
  const lit = current ? 1 + (current-1)%4 : 0;
  $("comboBar").dataset.lit = lit;
  $("comboBar").classList.toggle("milestone",lit===4);
}

function busy(kind) {
  const active = Boolean(kind);
  const playing = kind === "record";
  const preview = kind === "listen";
  for (const id of ["shuffle","learn","level","slower","faster","bpm","options","micMode","padsMode","click","minutes","progressTab","streak","viewProgress"]) {
    $(id).disabled = active;
  }
  $("player").classList.toggle("playing",playing);
  if (playing) drawCombo(0,0);
  $("start").disabled = preview;
  $("listen").disabled = playing;
  $("start").querySelector("span").textContent = playing ? "Cancel session" : "Start session";
  $("listen").querySelector("span").textContent = preview ? "Stop" : "Listen";
  drawIcon($("start").querySelector("i"),playing ? "stop" : "play");
  drawIcon($("listen").querySelector("i"),preview ? "stop" : "sound");
}

function stop(message="") {
  if (take) {
    cancelAnimationFrame(take.frame);
    clearInterval(take.schedule);
    take.mic?.release();
    take.screen?.release().catch(() => {});
    take = null;
  }
  silence();
  sheet.move(-1);
  busy(null);
  $("player").classList.remove("capturing");
  set("micHint","Practice pad · Best take saved here");
  $("track").firstElementChild.style.width = "0";
  set("meter","");
  set("timeLeft","");
  set("message",message);
}

function hit(session,time,hand) {
  if (!session || take!==session || !session.start || session.kind!=="record") return;
  const elapsed = time-session.start;
  if (elapsed < -.15 || elapsed > session.length || session.hits.length>=maxHits) return;
  session.hits.push({time:elapsed*1000,hand});
  const beat = elapsed/session.seconds;
  const local = beat - Math.max(0,Math.floor(beat/16))*16;
  let closest = 0;
  current.notes.forEach((n,i) => {
    if (Math.abs(n.beat-local) < Math.abs(current.notes[closest].beat-local)) closest = i;
  });
  const target = current.notes[closest];
  if (Math.abs(target.beat-local)*session.seconds <= .19) sheet.mark(closest, !hand || hand===target.hand);
}

async function pad(hand) {
  if (mode !== "pads" || take?.kind==="listen" || document.querySelector("dialog[open]")) return;
  const node = $(hand);
  node.classList.add("hit");
  clearTimeout(node.release);
  node.release = setTimeout(() => node.classList.remove("hit"),115);
  try {
    const context = await audioReady();
    hit(take,context.currentTime,hand);
    snareAt(context.currentTime,hand);
  } catch { set("message","This browser could not start audio."); }
}

async function begin(kind,tempo=bpm) {
  if (take) { stop(); return; }
  const recording = kind==="record";
  const {beats,loops,duration} = sessionPlan(tempo,$("minutes").value,!recording);
  const session = {kind,tempo,hits:[],loops,length:duration};
  take = session;
  if (recording) set("timeLeft",clockText(duration));
  busy(kind);
  sheet.clear();
  set("message","");
  set("meter",recording && mode==="mic" ? "Waiting for microphone…" : "Ready");
  $("player").scrollIntoView({block:"nearest"});
  try {
    const audio = await audioReady();
    if (take!==session) return;
    if (mode==="mic" && recording) {
      const mic = await openMic(time => hit(session,time),() => {
        if (take===session) stop("Microphone disconnected. Try another take.");
      });
      if (take!==session) { mic.release(); return; }
      session.mic = mic;
    }
    if (recording && Date.now()-lastWarmup > 600000) {
      lastWarmup = Date.now();
      fetch(endpoint.replace(/score$/, "status"),{credentials:"omit"}).catch(() => {});
    }
    if (recording && globalThis.navigator?.wakeLock) {
      navigator.wakeLock.request("screen").then(lock => {
        if (take===session) session.screen = lock;
        else return lock.release();
      }).catch(() => {});
    }
    const seconds = session.seconds = 60/tempo;
    if (recording) session.targets = timingTargets(current,tempo,session.loops);
    const start = session.start = audio.currentTime + .12 + (recording ? 4*seconds : 0);
    session.mic?.capture(start-.15,start+session.length);
    let beat = recording ? -4 : 0, note = 0, lastLoop = 0, previousLabel;
    let shownHits = -1, nextDeadline = Infinity, lastSecond = duration;
    // Schedule sound against the audio clock. Animation frames only move the cursor.
    function schedule() {
      const ahead = audio.currentTime+.13;
      while (beat<beats && start+beat*seconds<=ahead) {
        if ((beat<0 && mode==="pads") || $("click").checked) clickAt(start+beat*seconds,beat%4===0);
        beat++;
      }
      while (!recording && note<current.notes.length && start+current.notes[note].beat*seconds<=ahead) {
        const n = current.notes[note++];
        snareAt(start+n.beat*seconds,n.hand);
      }
    }
    schedule();
    session.schedule = setInterval(schedule,30);
    function tick() {
      if (take!==session) return;
      const elapsed = audio.currentTime-start;
      // Allow audio-thread messages to arrive before displaying a missed hit.
      // The actual hit window uses the audio timestamp and never changes.
      const through = elapsed*1000 - (session.mic ? 65 : 0);
      if (recording && (shownHits !== session.hits.length || through > nextDeadline)) {
        const combo = comboAt(session.targets,session.hits,through);
        drawCombo(combo.current,combo.best);
        shownHits = session.hits.length;
        nextDeadline = combo.deadline;
      }
      if (session.mic && !session.indicated && elapsed>=-.15) {
        session.indicated = true;
        $("player").classList.add("capturing");
        set("micHint","Recording practice pad");
      }
      const position = elapsed/seconds;
      if (elapsed>=duration) {
        if (recording) finish(session);
        else stop();
        return;
      }
      let label;
      if (position<0) {
        label = recording ? "Count in · " + Math.min(4,Math.ceil(-position)) : "Listen";
      } else {
        const loop = Math.floor(position/16);
        if (lastLoop!==loop) { sheet.clear(); lastLoop=loop; }
        const local = position-loop*16;
        const index = current.notes.findLastIndex(n => n.beat<=local);
        sheet.move(index);
        const left = Math.ceil(duration-elapsed);
        if (recording && left!==lastSecond) {
          set("timeLeft",clockText(left));
          lastSecond = left;
        }
        label = (recording ? "Play" : "Listen") + " · Bar " + (1+Math.floor(local/4)) + " / 4"
          + " · Beat " + (1+Math.floor(position)%4);
        $("track").firstElementChild.style.width = (100*position/beats)+"%";
      }
      if (label!==previousLabel) { set("meter",label); previousLabel=label; }
      session.frame = requestAnimationFrame(tick);
    }
    tick();
  } catch {
    if (take===session) stop(mode==="mic" && recording ? "Couldn’t open the mic. Allow microphone access or choose Keys / Tap." : "Audio could not start. Try again in another browser.");
  }
}

for (const node of document.querySelectorAll("i[data-icon]")) drawIcon(node);
levels.forEach((item,i) => $("level").add(new Option("Level "+(i+1)+" · "+item.name,i+1)));
$("level").onchange = () => make(Number($("level").value));
$("shuffle").onclick = () => make(current.level,bpm);
$("learn").onclick = () => {
  $("examples").innerHTML = lessonExamples(current.groups);
  set("simpleHint",current.level===1 ? "Try alternating right and left at a slower pace." : "Easier notes take you back one level at a slower tempo.");
  $("lesson").showModal();
};
$("slowListen").onclick = () => { $("lesson").close(); begin("listen", Math.max(32,Math.round(bpm*.6))); };
$("easier").onclick = () => {
  $("lesson").close();
  const level = Math.max(1,current.level-1);
  if (level===1) current = null;
  make(level, Math.min(levels[level-1].bpm,Math.max(40,bpm-15)));
  set("message","Try this slower pattern. Use Listen to hear it first.");
};
$("slower").onclick = () => setBpm(bpm-5);
$("faster").onclick = () => setBpm(bpm+5);
$("bpm").onchange = event => setBpm(event.target.value);
$("bpm").onkeydown = e => { if (e.key==="Enter") e.target.blur(); };
$("options").onclick = () => $("setup").showModal();
$("micMode").onclick = () => setMode("mic");
$("padsMode").onclick = () => setMode("pads");
$("click").onchange = () => {
  if (mode==="mic") set("message",$("click").checked ? "Use headphones so the mic won’t count the clicks." : "Watch the count-in. The metronome is muted.");
};
$("listen").onclick = () => begin("listen");
$("start").onclick = () => begin("record");
$("again").onclick = () => { $("result").close(); begin("record"); };
$("next").onclick = () => { $("result").close(); const next = assess(data.history); make(next.level,next.bpm); };
$("retry").onclick = () => requestScore(selected,true);
$("playBest").onclick = () => {
  $("result").close();
  showPage(true);
  $("replay").scrollIntoView({block:"center"});
  $("replay").play().catch(() => set("clipInfo","Use the audio controls to play your recording."));
};
$("deleteClip").onclick = async () => {
  if (!clip || !window.confirm("Delete this recording from this browser? Your scores and streak will stay.")) return;
  const item = clip;
  try {
    const remaining = temporary ? null : await bestRecording(old => old?.at===item.at ? null : old);
    removedThrough = Math.max(removedThrough,item.at);
    if (clip===item) displayClip(remaining);
  } catch { set("clipInfo","Couldn’t delete the recording. Please try again."); }
};
for (const id of ["progressTab","streak","viewProgress"]) $(id).onclick = () => showPage(true);
for (const id of ["back","practiceTab"]) $(id).onclick = () => showPage(false);
$("suggested").onclick = () => { const next = assess(data.history); showPage(false); make(next.level,next.bpm); };
for (const hand of ["L","R"]) {
  $(hand).onpointerdown = e => { if (e.button===0) { e.preventDefault(); pad(hand); } };
  $(hand).onclick = e => { if (e.detail===0) pad(hand); };
}
document.addEventListener("keydown",event => {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || $("practice").hidden ||
      document.documentElement.classList.contains("personal-access-locked") ||
      event.target.matches("input,select,textarea") || document.querySelector("dialog[open]")) return;
  if (event.key==="Escape" && take) stop();
  const hand = {KeyF:"L", KeyJ:"R"}[event.code];
  if (hand) { event.preventDefault(); pad(hand); }
});
document.addEventListener("visibilitychange",() => {
  if (document.hidden && take) stop("Session stopped when you left this tab. Nothing was scored.");
  if (!document.hidden) { readHistory(); updateProgress(); }
});
window.addEventListener("pagehide",() => { if (take) stop(); });
window.addEventListener("resize",() => { if (!$("practice").hidden) sheet=drawSheet($("sheet"),current); });
window.addEventListener("storage",event => { if (event.key===storageKey) { readHistory(); updateProgress(); } });
readHistory();
if (Number.isInteger(data.minutes) && data.minutes>=5 && data.minutes<=10) $("minutes").value = data.minutes;
const initial = assess(data.history);
make(initial.level,initial.bpm);
updateProgress();
setInterval(updateProgress,60000);
