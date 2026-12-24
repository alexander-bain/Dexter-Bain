// Only the last confirmation can replace a story. All earlier steps are reversible.
export function installRestart(onRestart) {
  const $=id=>document.getElementById(id);
  const dialog=$("restartDialog"), title=$("restartTitle"), text=$("restartText");
  const advance=$("restartAdvance"), final=$("restartFinal"), letter=$("restartLetter");
  const number=$("restartNumber"), optOut=$("optOut");
  let stage, timer;

  function cancel() {
    clearTimeout(timer);
    stage=null;
    if (dialog.open) dialog.close();
  }

  function prompt(step,label,heading,copy,action) {
    stage=step;
    dialog.dataset.stage=step;
    $("restartLabel").textContent=label;
    title.textContent=heading;
    text.textContent=copy;
    text.hidden=!copy;
    letter.hidden=step!=="letter";
    number.hidden=true;
    advance.hidden=false;
    advance.textContent=action;
    final.hidden=true;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=letter.scrollTop=0;
    (step==="letter" ? letter : title).focus({preventScroll:true});
  }

  const countdown=[
    ["Are you sure?","Choosing “Yes, restart” permanently clears your saved story and takes you back to Chapter One."],
    ["ARE YOU ABSOLUTELY SURE?!","THIS IS INSANE! The toddlers have stormed Centre Court. The Queen is negotiating with a banana."],
    ["Are you REALLY sure?","An emergency meeting has been called. The toddlers have seized the royal cookie tin."],
    ["Are you sure?","The Queen has put down her teacup. Even the toddler has stopped chewing."]
  ];

  function tick(n) {
    if (!dialog.open || stage!=="countdown") return;
    number.hidden=false;
    number.textContent=String(n);
    dialog.dataset.count=String(n);
    [title.textContent,text.textContent]=countdown[n];
    if (n===0) {
      stage="final";
      $("restartLabel").textContent="One last time";
      final.hidden=false;
    } else {
      timer=setTimeout(()=>tick(n-1),2000);
    }
  }

  $("restartBook").onclick=()=>{
    $("library").close();
    prompt("ask","Restart book","Are you sure?",
      "Restarting clears later chapters, bookmarks, your saved place and draft ideas on every device signed in to this account. Your text size and reading theme will stay the same.","Yes");
  };
  advance.onclick=event=>{
    if (!dialog.open || event.detail>1) return;
    if (stage==="ask") {
      prompt("letter","1,000 words from Her Majesty","A royal warning","","I agree");
    } else if (stage==="letter") {
      prompt("ready","Agreement received","Ready for the countdown?",
        "Reset starts the countdown. You can opt out at any number, including zero.","Reset");
    } else if (stage==="ready") {
      stage="countdown";
      dialog.dataset.stage=stage;
      $("restartLabel").textContent="Royal countdown";
      advance.hidden=true;
      optOut.focus({preventScroll:true});
      tick(3);
    }
  };
  final.onclick=()=>{
    if (!dialog.open || stage!=="final") return;
    cancel();
    onRestart();
  };
  optOut.onclick=cancel;
  dialog.addEventListener("cancel",cancel);
  dialog.addEventListener("close",()=>{ if (!dialog.open) cancel(); });
  addEventListener("pagehide",cancel);
}
