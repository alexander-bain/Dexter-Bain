import {passages} from "./narration.js";

const narratorVoice="marin";
const cacheName="rosemere-"+narratorVoice+"-v1";

// Cache only complete recordings. A private window or a full disk must not prevent playback.
async function recording(endpoint,source,part) {
  const id=source.book || source.audioTicket;
  const url=new URL("./audio-cache/"+id+"/"+part,location.href).href;
  let cache;
  try {
    cache=await caches.open(cacheName);
    const saved=await cache.match(url);
    if (saved) return await saved.blob();
  } catch {}
  const response=await fetch(endpoint+"/narrate",{
    method:"POST",credentials:"omit",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({...source,part}),signal:AbortSignal.timeout(90000)
  });
  // During a staggered deployment, never save the previous voice under the new name.
  if (!response.ok || response.headers.get("X-Reader-Voice")!==narratorVoice ||
      !response.headers.get("Content-Type")?.startsWith("audio/mpeg"))
    throw new Error("Recording unavailable");
  const blob=await response.blob();
  if (!blob.size) throw new Error("Empty recording");
  try { await cache?.put(url,new Response(blob)); } catch {}
  return blob;
}

export function createNarrator(endpoint,opening,bonus) {
  const $=id=>document.getElementById(id);
  const panel=$("player"), listen=$("listen"), play=$("play"), slider=$("passage");
  const audio=$("recording"), speed=$("speed"), voice=$("voice"), state=$("audioState");
  const synth=globalThis.speechSynthesis;
  let parts=[], source, key, part=0, offset=0, rate=1, playing=false;
  let revision=0, url, speech, british, queued, lastSaved=0;

  function save() {
    if (!key) return;
    try { localStorage.setItem(key,JSON.stringify({part,offset,narratorVoice})); } catch {}
  }
  function display(active,notice="") {
    playing=active;
    play.classList.toggle("active",active);
    play.title=active ? "Pause" : "Play";
    play.setAttribute("aria-label",play.title);
    slider.value=String(part+1);
    const count="Part "+(part+1)+" of "+parts.length;
    slider.setAttribute("aria-valuetext",count);
    state.textContent=notice || count;
  }
  function voices() {
    const uk=synth?.getVoices().filter(v=>/^en[-_]GB\b/i.test(v.lang)) || [];
    // Web Speech exposes names and locales, but no gender field.
    british=uk.find(v=>/\b(sonia|libby|serena|stephanie|kate|hazel|susan|female)\b/i.test(v.name)) || uk[0];
    voice.options[0].disabled=!source;
    voice.options[1].hidden=!british && !!source;
    voice.disabled=!source || !british;
    if (!source) {
      voice.value="device";
      play.disabled=!british;
      if (!playing) display(false,british ? "" : "Needs a UK device voice");
    }
  }
  function pause(notice="") {
    revision++;
    if (speech) synth.pause();
    if (url) {
      audio.pause();
      if (audio.readyState) offset=audio.currentTime;
    }
    save();
    display(false,notice);
  }
  function release() {
    revision++;
    if (speech) {
      speech=null;
      synth.cancel();
    }
    if (url) {
      audio.onended=audio.onerror=null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
      url=null;
    }
    offset=0;
  }
  function close() {
    if (panel.hidden) return;
    pause();
    release();
    panel.hidden=true;
    listen.setAttribute("aria-expanded","false");
  }
  function setChapter(chapter,index) {
    close();
    queued=null;
    parts=passages(chapter);
    source=chapter===opening ? {book:"opening"} :
      chapter.title===bonus.title && chapter.body===bonus.body ? {book:"bonus"} :
      chapter.audioTicket ? {title:chapter.title,body:chapter.body,audioTicket:chapter.audioTicket} : null;
    key="rosemere.listen.v1."+(source?.book || source?.audioTicket || index+"."+chapter.title);
    voice.value=source ? "recording" : "device";
    play.disabled=false;
    slider.max=String(parts.length);
  }
  function open() {
    let place;
    try { place=JSON.parse(localStorage.getItem(key)); } catch {}
    part=Number.isInteger(place?.part) && parts[place.part] ? place.part : 0;
    // Retain the passage across voice changes. Different readings have different timings.
    offset=place?.narratorVoice===narratorVoice && Number.isFinite(place.offset) && place.offset>0 ? place.offset : 0;
    panel.hidden=false;
    listen.setAttribute("aria-expanded","true");
    display(false);
    voices();
    play.focus({preventScroll:true});
  }
  function move(index,run) {
    release();
    part=index;
    save();
    display(false);
    if (run) start();
  }
  function next() {
    if (part+1<parts.length) return move(part+1,true);
    move(0,false);
    display(false,"Chapter complete");
  }
  function deviceVoice() {
    if (speech) return synth.resume();
    const line=new SpeechSynthesisUtterance(parts[part]);
    speech=line;
    line.lang="en-GB";
    line.voice=british;
    line.rate=rate*0.94;
    line.onend=()=>{
      if (speech!==line) return;
      speech=null;
      if (playing) next();
    };
    line.onerror=()=>{
      if (speech!==line) return;
      speech=null;
      display(false,"Voice unavailable");
    };
    synth.resume();
    synth.speak(line);
  }
  function load(index) {
    if (queued?.index!==index) {
      queued={index,task:recording(endpoint,source,index).catch(()=>null)};
    }
    return queued.task;
  }
  function unavailable(id) {
    if (revision!==id) return;
    release();
    queued=null;
    display(false,"Tap Play to retry");
  }
  async function start() {
    const id=++revision;
    display(true);
    if (voice.value==="device") return deviceVoice();
    if (!url) {
      display(true,"Preparing audio…");
      const blob=await load(part);
      if (revision!==id) return;
      if (!blob) return unavailable(id);
      queued=null;
      url=URL.createObjectURL(blob);
      audio.src=url;
      if (offset) audio.currentTime=offset;
    }
    audio.playbackRate=rate;
    audio.onended=()=>{if (revision===id) next();};
    audio.onerror=()=>unavailable(id);
    try {
      await audio.play();
      if (revision!==id) return;
      display(true);
      // Stay at most one passage ahead, and only while the reader is listening.
      if (part+1<parts.length) load(part+1);
    } catch (error) {
      if (revision!==id) return;
      if (error.name==="NotAllowedError") pause("Ready · tap Play");
      else unavailable(id);
    }
  }

  listen.onclick=()=>panel.hidden ? open() : close();
  $("stopAudio").onclick=()=>{close();listen.focus({preventScroll:true});};
  play.onclick=()=>playing ? pause() : start();
  slider.oninput=()=>{
    const count="Part "+slider.value+" of "+parts.length;
    slider.setAttribute("aria-valuetext",count);
    state.textContent=count;
  };
  slider.onchange=()=>move(Number(slider.value)-1,playing);
  voice.onchange=()=>move(part,playing);
  speed.onclick=()=>{
    const rates=[1,1.25,1.5,0.85];
    rate=rates[(rates.indexOf(rate)+1)%rates.length];
    speed.textContent=rate+"×";
    speed.setAttribute("aria-label","Playback speed, "+rate+" times");
    audio.playbackRate=rate;
    if (speech) move(part,playing);
  };
  audio.ontimeupdate=()=>{
    if (!url || !audio.readyState) return;
    offset=audio.currentTime;
    if (Date.now()-lastSaved>=3000) { save(); lastSaved=Date.now(); }
  };
  synth?.addEventListener("voiceschanged",()=>{if (!panel.hidden) voices();});
  addEventListener("pagehide",close);
  return {setChapter,close};
}
