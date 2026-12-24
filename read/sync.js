// Only content that belongs to the book travels between devices. Open/closed is tab-local.
const clone=value=>JSON.parse(JSON.stringify(value));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const chapter=c=>({title:c.title,body:c.body,memory:c.memory||""});
const fraction=n=>Number.isFinite(n)?Math.min(1,Math.max(0,n)):0;
export function snapshot(book={}){
  const chapters=(book.chapters||[]).map(chapter);
  const marks={};
  for(const [i,p] of Object.entries(book.marks||{}))if(/^\d+$/.test(i)&&+i<=chapters.length)marks[i]=fraction(p);
  const ahead=book.ahead?.number===chapters.length+2 && book.ahead.chapter?.body ?
    {number:book.ahead.number,chapter:chapter(book.ahead.chapter)}:null;
  return {
    active:Number.isInteger(book.active)&&book.active>=0&&book.active<=chapters.length?book.active:0,
    position:fraction(book.position),
    ...(Number.isInteger(book.anchor?.line)?{anchor:{line:book.anchor.line,offset:fraction(book.anchor.offset)}}:{}),
    marks,step:Number.isInteger(book.step)?Math.min(5,Math.max(-2,book.step)):0,
    dark:!!book.dark,draft:typeof book.draft==="string"?book.draft.slice(0,900):"",
    ...(book.restartId?{restartId:book.restartId}:{}),chapters,ahead
  };
}

function content(book){return {chapters:book.chapters,ahead:book.ahead}}

// Preserve the first committed continuation when two devices finish a draft at once.
// A reset and a change in the chapter list both take precedence over stale progress.
export function reconcile(base,local,remote){
  if(remote.restartId!==base.restartId || !same(remote.chapters,base.chapters))return remote;
  if(local.restartId!==base.restartId)return local;
  const merged=clone(remote);
  if(!same(local.chapters,base.chapters)){
    const added=local.chapters[base.chapters.length];
    if(!same(remote.ahead,base.ahead) && !same(remote.ahead?.chapter,added))return remote;
    return local;
  }
  if(same(remote.ahead,base.ahead) && !same(local.ahead,base.ahead))merged.ahead=local.ahead;
  for(const k of ["marks","step","dark","draft"]){
    if(!same(base[k],local[k]) && same(remote[k],base[k]))merged[k]=local[k];
  }
  if(remote.active===base.active && remote.position===base.position){
    merged.active=local.active;
    merged.position=local.position;
    merged.anchor=local.anchor;
  }
  return snapshot(merged);
}

export function connectBook({call,id,storage,initial,report}){
  const key="rosemere.pending."+id;
  let version=initial.version, base=snapshot(initial.book||{}), wanted=base;
  let running=null, applying=false, listener, closed=false, retryTimer;
  let pending;
  try{pending=JSON.parse(storage.getItem(key))}catch{}
  if(pending?.version===version && pending.book)wanted=snapshot(pending.book);
  const backup=()=>{
    try{
      if(same(wanted,base))storage.removeItem(key);
      else storage.setItem(key,JSON.stringify({version,book:wanted}));
    }catch{}
  };
  const apply=book=>{
    applying=true;
    try{listener?.(clone(book))}finally{applying=false}
  };
  async function pull(){
    const data=await call("load",{version});
    if(data.unchanged || closed || data.version<=version)return;
    const remote=snapshot(data.book||{});
    const next=same(wanted,base)?remote:reconcile(base,wanted,remote);
    const changed=!same(next,wanted);
    version=data.version;
    base=remote;
    wanted=next;
    backup();
    if(changed)apply(wanted);
  }
  async function send(refresh,leaving){
    if(refresh)await pull();
    while(!closed && !same(wanted,base)){
      const copy=wanted;
      const {chapters,ahead,...page}=copy;
      const full=!version || !same(content(copy),content(base));
      const body={version,page,...(full?{story:{chapters,ahead}}:{})};
      report("saving");
      try{
        const result=await call("save",body,leaving && !full);
        version=result.version;
        base=copy;
        backup();
      }catch(err){
        if(err.status!==409)throw err;
        await pull();
      }
    }
    if(!closed)report("saved");
  }
  function run(refresh=false,leaving=false){
    if(closed)return Promise.resolve(false);
    if(running)return running;
    clearTimeout(retryTimer);
    running=send(refresh,leaving).then(()=>true).catch(err=>{
      if(closed)return false;
      if(err.status===401){closed=true;report("expired")}
      else{
        report("offline",err.status===413?err.message:"");
        retryTimer=setTimeout(()=>run(true),8000);
      }
      return false;
    }).finally(()=>{running=null});
    return running;
  }
  return {
    initial:clone(wanted),
    listen(fn){listener=fn;return run(true)},
    save(book,leaving=false){
      if(closed || applying)return;
      const next=snapshot(book);
      if(!same(next,wanted)){
        wanted=next;backup();
        return run(false,leaving);
      }
    },
    refresh:()=>run(true),
    async logout(){
      if(!await run())return false;
      closed=true;
      clearTimeout(retryTimer);
      try{await call("logout",{})}catch{}
      return true;
    }
  };
}
