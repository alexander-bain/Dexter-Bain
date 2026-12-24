import {connectBook,snapshot} from "./sync.js?v=1";

const endpoint="https://rosemere-reader-sync.dexterhbain.chatgpt.site";
const $=id=>document.getElementById(id);
const legacyKey="rosemere.reader.v1";
const claimKey="rosemere.reader.imported";
const local={
  getItem:key=>{try{return localStorage.getItem(key)}catch{return null}},
  setItem:(key,value)=>{try{localStorage.setItem(key,value)}catch{}},
  removeItem:key=>{try{localStorage.removeItem(key)}catch{}}
};

async function passwordProof(username,password){
  const encode=v=>new TextEncoder().encode(v);
  const key=await crypto.subtle.importKey("raw",encode(password),"PBKDF2",false,["deriveBits"]);
  const value=await crypto.subtle.deriveBits({
    name:"PBKDF2",hash:"SHA-256",iterations:600000,salt:encode("rosemere.reader.v1/"+username)
  },key,256);
  return Array.from(new Uint8Array(value),n=>n.toString(16).padStart(2,"0")).join("");
}

async function request(path,body,token,keepalive=false){
  const headers={"Content-Type":"application/json"};
  if(token)headers["X-Reader-Session"]=token;
  const response=await fetch(endpoint+"/"+path,{method:"POST",headers,credentials:"omit",cache:"no-store",
    redirect:"error",referrerPolicy:"no-referrer",keepalive,body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
  const result=await response.json();
  if(!response.ok)throw Object.assign(new Error(result.error),{status:response.status});
  return result;
}

export function previousBook(storage){
  if(storage.getItem(claimKey))return null;
  try{
    const old=JSON.parse(storage.getItem(legacyKey));
    if(!Array.isArray(old?.chapters) || !old.chapters.every(c=>typeof c?.title==="string" && typeof c.body==="string"))return null;
    if(old.chapters.length || old.ahead || old.position || old.draft || Object.keys(old.marks||{}).length)return snapshot(old);
  }catch{}
  return null;
}
export async function importStory(call,state,book){
  if(state.book?.chapters?.length || state.book?.restartId)throw new Error("An account story already exists.");
  const {chapters,ahead,...page}=snapshot(book);
  const result=await call("save",{version:state.version,page,story:{chapters,ahead}});
  return {version:result.version,book:{...page,chapters,ahead}};
}
async function chooseCopy(old){
  $("accountForm").hidden=true;
  $("importChoice").hidden=false;
  $("importHint").textContent="This device has a saved book with "+(old.chapters.length+1)+
    " chapter"+(old.chapters.length?"s":"")+". Your account is still on Chapter One.";
  const result=await new Promise(resolve=>{
    $("importBook").onclick=()=>resolve(true);
    $("keepCloud").onclick=()=>resolve(false);
  });
  $("importChoice").hidden=true;
  $("accountForm").hidden=false;
  return result;
}

export function requireAccount(start){
  const legacy=previousBook(local);
  const form=$("accountForm"),password=$("password"),user=$("username");
  let register=false,busy=false;
  function note(message){
    $("accountNote").textContent=message;
    $("accountNote").hidden=!message;
  }
  function mode(create){
    if(busy)return;
    register=create;
    note("");
    $("registerTab").setAttribute("aria-pressed",String(create));
    $("loginTab").setAttribute("aria-pressed",String(!create));
    password.autocomplete=create?"new-password":"current-password";
    password.placeholder=create?"At least 10 characters":"Enter your password";
    user.placeholder=create?"Choose a username":"Enter your username";
    $("accountSubmit").textContent=create?"Create account":"Sign in";
    $("bringLabel").hidden=!create || !legacy;
    $("accountHelp").textContent=create ? (legacy?"Use the same username and password on your other device.":"Already reading? Create your account on the device with your story first.") :
      "Sign in with the same account you use on your other device.";
  }
  if(legacy)$("bringText").textContent="Bring my saved book from this device, including Chapter "+(legacy.active+1)+" and my bookmarks.";
  $("registerTab").onclick=()=>mode(true);
  $("loginTab").onclick=()=>mode(false);
  $("seePass").onclick=()=>{
    password.type=password.type==="password"?"text":"password";
    $("seePass").textContent=password.type==="password"?"Show":"Hide";
  };
  mode(!local.getItem("rosemere.returning"));
  $("account").hidden=false;
  form.onsubmit=async event=>{
    event.preventDefault();
    if(busy)return;
    const username=user.value.trim().toLowerCase();
    if(!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)){
      note("Use 3–32 letters, numbers, periods, underscores or dashes. Start with a letter or number.");return;
    }
    const create=register,bring=create&&legacy&&$("bring").checked;
    const lock=value=>{
      busy=value;
      for(const control of form.elements)control.disabled=value;
    };
    lock(true);
    note(create?"Creating your account…":"Finding your book…");
    let signed=false;
    try{
      const proof=await passwordProof(username,password.value);
      const auth=await request(create?"register":"login",{username,proof});
      signed=true;
      password.value="";
      const call=(path,body,keepalive)=>request(path,body,auth.token,keepalive);
      local.setItem("rosemere.returning","1");
      let state=await call("load",{});
      note("");
      if(legacy && !state.book?.chapters?.length && !state.book?.restartId &&
          (bring || !create && await chooseCopy(legacy))){
        note("Saving your existing book…");
        state=await importStory(call,state,legacy);
        // Mark the old copy only after the database confirms the import.
        local.setItem(claimKey,auth.id);
      }
      const report=(status,detail)=>{
        const problem=status==="expired"||status==="offline";
        const msg=status==="expired"?"Sign in again to sync your book.":
          status==="offline"?detail||"Not synced. Keep this tab open and reconnect.":
          status==="saving"?"Saving…":"Synced";
        $("storage").textContent=auth.username+" · "+msg;
        $("syncWarning").hidden=!problem;
        $("syncText").textContent=msg;
        $("syncRetry").textContent=status==="expired"?"Sign in":"Retry";
        $("syncRetry").onclick=()=>status==="expired"?location.reload():cloud.refresh();
        $("accountLogout").onclick=$("signOut").onclick=async()=>{
          if(status==="expired" || await cloud.logout())location.reload();
          else $("storage").textContent="Reconnect to finish saving before signing out.";
        };
      };
      const cloud=connectBook({call,id:auth.id,storage:local,initial:state,report});
      $("account").hidden=true;
      $("signedIn").textContent=auth.username;
      report("saved");
      start(cloud);
    }catch(err){
      lock(false);
      if(signed)mode(false);
      note(signed?"Your account is ready. Sign in again to finish syncing. The original book is still on this device.":
        err.status?err.message:"Couldn’t reach the book service. Check your connection and try again.");
    }
  };
}
