import {opening,bonus} from "./story.js?v=6";
import {installRestart} from "./restart.js?v=2";

// Retire only this book’s old playback data. Reading progress and bookmarks stay in place.
async function clearOldPlayback() {
  try {
    for (const name of Object.keys(localStorage)) {
      if (name==="rosemere.narrator.v1" || name.startsWith("rosemere.listen.v1.")) localStorage.removeItem(name);
    }
  } catch {}
  try {
    const retired=["rosemere-fable-v1","rosemere-marin-v1","rosemere-shimmer-v1"];
    for (const name of await caches.keys()) {
      if (retired.includes(name)) await caches.delete(name);
    }
  } catch {}
}

function reader(opening, bonus, icons) {
  clearOldPlayback();
  const $ = id => document.getElementById(id);
  const bookKey="rosemere.reader.v1";
  const words=["Zero","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
  const tens=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
  function label(n) {
    return "Chapter "+(words[n] || (n<100 ? tens[Math.floor(n/10)]+(n%10?"-"+words[n%10]:"") : n));
  }
  const newBook=()=>({chapters:[],active:0,position:0,marks:{},step:0,dark:false,draft:"",opened:false,ahead:null});
  let book=newBook(), superseded=false;
  let blocked=false, preparing=null, previousOpening=null, waiting=null, error="", toastTimer, progressTimer, restoring=false;
  function message(text) {
    $("message").textContent=text;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>$("message").textContent="",3600);
  }
  function save() {
    if (superseded) return;
    try { localStorage.setItem(bookKey, JSON.stringify(book)); }
    catch {
      if(!blocked) message("Your browser can’t save this book. Keep this tab open.");
      blocked=true;
      $("storage").textContent="This browser can only keep chapters until you close this tab.";
    }
  }
  try {
    const s=JSON.parse(localStorage.getItem(bookKey));
    if (s && Array.isArray(s.chapters) && s.chapters.every(c=>c && typeof c.body==="string" && typeof c.title==="string") &&
        Number.isInteger(s.active) && s.active>=0 && s.active<=s.chapters.length) {
      Object.assign(book,s);
      book.marks ||= {};
      // Only replace the short, bundled edition of The First Book.
      const old=book.chapters[0];
      if(old?.title===bonus.title && old.body.length===3178 && old.body.startsWith("I shut the book on Henry’s nose.")
        && old.body.endsWith("how much of that photograph have you worked out?”")) book.chapters[0]=bonus;
      if(book.ahead?.number!==book.chapters.length+2 || !valid(book.ahead?.chapter)) book.ahead=null;
      let migrated=false;
      for (const chapter of [...book.chapters,book.ahead?.chapter]) {
        if (chapter && Object.hasOwn(chapter,"audioTicket")) {
          delete chapter.audioTicket;
          migrated=true;
        }
      }
      if (migrated) save();
      // Keep older chapters and their continuity notes in the same setting.
      for(const saved of book.chapters){
        for(const field of ["title","body","memory"]){
          if(typeof saved[field]==="string") saved[field]=saved[field].replace(/\bAlderwick\b/g,"England");
        }
      }
    }
  } catch {}
  if("scrollRestoration" in history) history.scrollRestoration="manual";
  const chapter=i=>i===0?opening:book.chapters[i-1];
  const latest=()=>book.chapters.length;
  function progress() {
    if(restoring || !book.opened) return;
    const max=document.documentElement.scrollHeight-innerHeight;
    const start=document.querySelector("main").offsetTop;
    const v=Math.min(100,Math.max(0,Math.round((scrollY-start)/Math.max(1,max-start)*100)));
    $("progress").value=v;
    $("percent").textContent=v+"% read";
    book.position=max>0?Math.max(0,Math.min(1,scrollY/max)):0;
    clearTimeout(progressTimer);
    progressTimer=setTimeout(save,220);
  }
  function restore(position) {
    restoring=true;
    requestAnimationFrame(()=>{
      scrollTo(0,position==="start" ? document.querySelector("main").offsetTop :
        Math.round(position*Math.max(0,document.documentElement.scrollHeight-innerHeight)));
      restoring=false;
      progress();
    });
  }
  function appearance(){
    document.documentElement.dataset.theme=book.dark?"dark":"light";
    const mode=book.dark?"Day mode":"Night mode";
    $("theme").title=mode;
    $("theme").setAttribute("aria-label",mode);
    const base=matchMedia("(max-width:820px)").matches ? 1.19 : 1.33;
    document.documentElement.style.setProperty("--size",(base+book.step*.125)+"rem");
    $("minus").disabled=book.step<=-2;
    $("plus").disabled=book.step>=5;
  }
  function mark(){
    const selected=Object.hasOwn(book.marks,book.active);
    $("bookmark").setAttribute("aria-pressed",String(selected));
    $("bookmark").title=selected?"Remove bookmark":"Bookmark this place";
    $("bookmark").setAttribute("aria-label",$("bookmark").title);
  }
  function render(index,position="start"){
    book.opened=true;
    $("front").hidden=true;
    $("readerPage").hidden=false;
    book.active=index;
    const c=chapter(index);
    document.title=c.title+" · The Queen’s Second Serve";
    $("number").textContent=label(index+1);
    $("title").textContent=c.title;
    $("story").replaceChildren();
    for (const chunk of c.body.split(/\n+/)) {
      const p=document.createElement("p");
      const line=chunk.trim();
      if(!line) continue;
      if(line==="***"){
        p.textContent="✧ ✧ ✧";
        p.className="break";
        p.setAttribute("aria-hidden","true");
      }else{
        if(line.startsWith("*") && line.endsWith("*"))p.className="letter";
        for (const piece of line.split(/(\*[^*]+\*)/g)) {
          if(!piece)continue;
          if(piece[0]==="*" && piece.endsWith("*") && piece.length>1) {
            const em=document.createElement("em");
            em.textContent=piece.slice(1,-1);p.append(em);
          }else p.append(document.createTextNode(piece));
        }
      }
      $("story").append(p);
    }
    mark();
    restore(position);
    $("change").hidden=index!==latest();
    prepareAhead();
    if(position==="start") $("title").focus({preventScroll:true});
  }
  function showFront(){
    for(const id of ["library","settings","write"]){
      if($(id).open) $(id).close();
    }
    book.opened=false;
    $("readerPage").hidden=true;
    $("front").hidden=false;
    $("openLabel").textContent=book.active || book.position || latest() ? "Continue reading":"Open book";
    document.title="The Queen’s Second Serve";
    scrollTo(0,0);
  }
  $("openBook").onclick=()=>{
    render(book.active,book.position);
    $("title").focus({preventScroll:true});
    save();
  };
  $("showCover").onclick=$("coverTitle").onclick=()=>{
    showFront();
    $("openBook").focus({preventScroll:true});
    save();
  };
  if(document.fullscreenEnabled && document.documentElement.requestFullscreen){
    $("full").hidden=false;
    document.addEventListener("fullscreenchange",()=>{
      const label=document.fullscreenElement?"Exit full screen":"Enter full screen";
      $("full").setAttribute("aria-label",label);
      $("full").title=label;
    });
    $("full").onclick=async()=>{
      try {
        if(document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { message("Full screen isn’t available in this browser."); }
    };
  }
  function showLibrary(){
    const entries=$("entries");
    entries.replaceChildren();
    for(let i=0;i<=latest();i++){
      const item=document.createElement("button");
      const name=document.createElement("span");
      const number=document.createElement("small");
      const marked=Object.hasOwn(book.marks,i);
      item.className="entry";
      item.setAttribute("aria-current",String(i===book.active));
      number.textContent=label(i+1)+(marked?" · Bookmarked":"");
      name.append(number,document.createTextNode(chapter(i).title));
      item.append(name);
      if(marked)item.insertAdjacentHTML("beforeend",icons.flag);
      item.onclick=()=>{$("library").close();render(i,marked?book.marks[i]:"start");};
      entries.append(item);
    }
    $("library").showModal();
  }
  for(const modal of document.querySelectorAll("dialog")){
    const close=document.createElement("button");
    close.type="button";close.className="icon close";close.innerHTML=icons.close;
    close.setAttribute("aria-label","Close");
    close.onclick=()=>modal.close();
    modal.prepend(close);
    modal.addEventListener("click",e=>{if(e.target===modal)modal.close()});
  }
  $("chapters").onclick=showLibrary;
  installRestart(()=>{
    // Ignore late results for the previous story, including a requested rewrite.
    // The writer accepts only one automatic Chapter Two request at a time.
    if (preparing?.index===0) previousOpening=preparing.task;
    preparing=waiting=null;
    clearTimeout(progressTimer);
    clearTimeout(toastTimer);
    error=$("idea").value=$("message").textContent="";
    $("entries").replaceChildren();
    book={...newBook(),step:book.step,dark:book.dark,opened:true,restartId:crypto.randomUUID()};
    save();
    render(0);
  });
  // An older tab must not restore the previous story on its next save or pagehide.
  addEventListener("storage",event=>{
    if (event.key!==bookKey || !event.newValue) return;
    let id;
    try { id=JSON.parse(event.newValue).restartId; } catch { return; }
    if (id && id!==book.restartId) {
      superseded=true;
      location.reload();
    }
  });
  $("theme").onclick=()=>{book.dark=!book.dark;appearance();save()};
  $("type").onclick=()=>$("settings").showModal();
  $("bookmark").onclick=()=>{
    if(Object.hasOwn(book.marks,book.active)){
      delete book.marks[book.active];message("Bookmark removed");
    } else {
      book.marks[book.active]=book.position;message("Place bookmarked in Chapters");
    }
    mark(); save();
  };
  for(const [key,value] of [["plus",1],["minus",-1],["reset",0]]){
    $(key).onclick=()=>{book.step=value?book.step+value:0;appearance();restore(book.position);save()};
  }
  function valid(c){
    return c && ["title","body","memory"].every(k=>typeof c[k]==="string" && c[k].trim());
  }
  function showWriter(){
    const withIdea=!!book.draft.trim();
    $("which").textContent=label(latest()+2);
    $("editor").hidden=!!waiting;
    $("busy").hidden=!waiting;
    $("busyTitle").textContent=waiting?.guided?"Writing your version…":"Finishing your chapter…";
    $("idea").placeholder=latest()===0?"Maybe Henry could help Nell…":"I’d love to see…";
    $("action").textContent=withIdea?"Write chapter":error?"Try again":"Next Chapter";
    $("problem").hidden=!error;
    $("problem").textContent=error;
    $("alternate").hidden=!error || latest()!==0;
    if(!$("write").open)$("write").showModal();
  }
  function accept(c){
    if($("write").open)$("write").close();
    book.ahead=null;
    preparing=null;
    book.chapters.push(c);
    book.draft="";$("idea").value="";
    book.position=0;
    error="";
    render(latest());
    save();
  }
  async function requestChapter(idea){
    try{
      const response=await fetch(endpoint+"/chapter",{
        credentials:"omit",
        method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({number:latest()+2,idea,last:chapter(latest())}),
        signal:AbortSignal.timeout(195000)
      });
      const data=await response.json();
      if(!response.ok)return {error:data.error || "Please try again."};
      if(!valid(data))throw new Error("Incomplete");
      return {chapter:data};
    }catch{
      return {error:"Couldn’t connect to the writer. Check your connection and try again."};
    }
  }
  // A draft stays separate from the chapter list. Only opening it starts the following one.
  function prepareAhead(){
    if(!book.opened || book.active!==latest() || book.ahead || preparing ||
       waiting?.guided || document.visibilityState==="hidden")return;
    const index=latest();
    const job={index};
    preparing=job;
    const task=previousOpening
      ? previousOpening.then(()=>preparing===job ? requestChapter("") : {})
      : requestChapter("");
    previousOpening=null;
    job.task=task.then(result=>{
      if(preparing===job && index===latest() && !book.ahead && result.chapter){
        book.ahead={number:index+2,chapter:result.chapter};
        save();
      }
      return result;
    });
  }
  async function finish(task,guided){
    const job={guided};
    waiting=job;
    error="";
    showWriter();
    const result=await task;
    if(waiting!==job)return;
    waiting=null;
    if(!result.chapter){
      if(!guided)preparing=null;
      error=result.error;
      if($("write").open)showWriter();
      else if(guided)message("Your idea is saved. Use Change story to try again.");
      return;
    }
    if(guided){
      preparing=null;
      book.ahead={number:latest()+2,chapter:result.chapter};
      book.draft="";$("idea").value="";
      save();
    }
    if($("write").open)accept(result.chapter);
  }
  function nextChapter(){
    if(book.active<latest())return render(book.active+1);
    if(waiting)return showWriter();
    if(book.ahead)return accept(book.ahead.chapter);
    prepareAhead();
    if(preparing)return finish(preparing.task,false);
  }
  $("next").onclick=nextChapter;
  $("change").onclick=()=>{
    if(waiting && !waiting.guided)waiting=null;
    showWriter();
  };
  $("cancel").onclick=$("return").onclick=()=>$("write").close();
  $("alternate").onclick=()=>accept(bonus);
  $("idea").value=book.draft;
  $("idea").oninput=()=>{
    book.draft=$("idea").value;
    error="";
    showWriter();save();
  };
  $("form").onsubmit=async e=>{
    e.preventDefault();
    if(waiting || book.active!==latest())return;
    const idea=book.draft.trim();
    if(!idea)return nextChapter();
    return finish(requestChapter(idea),true);
  };
  document.addEventListener?.("visibilitychange",prepareAhead);
  addEventListener("scroll",progress,{passive:true});
  addEventListener("resize",()=>{appearance();progress()});
  addEventListener("pagehide",save);
  // Back/forward navigation can restore a chapter without running startup again.
  addEventListener("pageshow",event=>{if(event.persisted)showFront()});
  appearance();
  showFront();
}


const endpoint = "https://dexter-bain.onrender.com/api/read";
function startReader(){
  reader(opening,bonus,{
    flag:document.querySelector("#bookmark svg").outerHTML,
    close:'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg>'
  });
}
const root=document.documentElement;
if(root.classList.contains("personal-access-locked")){
  const waitForAccess=new MutationObserver(()=>{
    if(!root.classList.contains("personal-access-locked")){
      waitForAccess.disconnect();
      startReader();
    }
  });
  waitForAccess.observe(root,{attributeFilter:["class"]});
}else startReader();
