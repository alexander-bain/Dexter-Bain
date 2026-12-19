import assert from "node:assert/strict";
import test from "node:test";
import {registerReadRoutes} from "../read-api.js";
import {opening, bonus} from "../read/story.js";
import {passages} from "../read/narration.js";
import {createNarrator} from "../read/audio.js";

function modelReply(chapter) {
  const {title,body,memory}=chapter;
  const paragraphs=body.split("\n\n");
  const step=Math.ceil(paragraphs.length/4);
  const data={title,memory};
  for(let i=0;i<4;i++)data["scene"+(i+1)]=paragraphs.slice(step*i,step*(i+1)).join("\n\n");
  return {ok:true,json:async()=>({status:"completed",output:[{type:"message",content:[
    {type:"output_text",text:JSON.stringify(data)}
  ]}]})};
}

function setup(options = {}) {
  const calls = [];
  const routes = {};
  const expose = (path, fn) => { routes[path] = fn; };
  registerReadRoutes({get:expose, post:expose}, {
    key: () => "test-only",
    request: async (url, init) => {
      assert.equal(url,"https://api.openai.com/v1/responses");
      assert.equal(init.headers.Authorization,"Bearer test-only");
      const body=JSON.parse(init.body);
      assert.equal(body.store,false);
      assert.match(body.instructions,/Queen of England/);
      calls.push(JSON.parse(body.input));
      assert.ok(body.max_output_tokens >= 5000);
      assert.match(body.instructions,/1,800–2,100/);
      return modelReply(bonus);
    },
    ...options
  });
  async function call(path,body,origin = "https://dexterbain.com") {
    const res = {
      set(name,value){this[name]=value;},send(data){this.data=data;},status(value){this.code=value;return this;},json(data){this.data=data;}
    };
    await routes["/api/read/"+path]({body,ip:"test",is:()=>true,get:()=>origin},res);
    return res;
  }
  return {calls,chapter:call.bind(null,"chapter"),narrate:call.bind(null,"narrate")};
}

test("blank ideas continue from the published first chapter",async()=>{
  const {calls,chapter}=setup();
  const result=await chapter({number:2,idea:"  ",last:{body:"ignored"}});
  assert.equal(result.code,200);
  const {audioTicket,...story}=result.data;
  assert.match(audioTicket,/^[0-9a-f]{64}$/);
  assert.deepEqual(story,bonus);
  assert.equal(calls[0].idea,"");
  assert.equal(calls[0].previousChapter.body,opening.body);
  assert.match(opening.body,/^The Queen of England/);
  assert.match(calls[0].storySoFar,/Queen of England/);
});
test("the next chapter receives the idea, previous text and continuity notes",async()=>{
  const {calls,chapter}=setup();
  const idea="The photograph is a clue to a doubles tournament.";
  await chapter({number:3,idea,last:bonus});
  assert.equal(calls[0].idea,idea);
  assert.equal(calls[0].previousChapter.body,bonus.body);
  assert.equal(calls[0].storySoFar,bonus.memory);
});
test("requests outside the site and malformed requests never reach the model",async()=>{
  const {calls,chapter}=setup();
  assert.equal((await chapter({number:2,idea:""},"https://example.org")).code,403);
  assert.equal((await chapter({number:3,idea:""})).code,400);
  assert.equal((await chapter({number:2,idea:"x".repeat(901)})).code,400);
  assert.equal(calls.length,0);
});
test("service errors and incomplete output do not overwrite the story",async()=>{
  for(const options of [
    {key:()=>""},
    {request:async()=>({ok:false,status:429})},
    {request:async()=>({ok:true,json:async()=>({status:"incomplete"})})},
    {request:async()=>{throw new Error("private failure");}}
  ]){
    const response=await setup(options).chapter({number:2,idea:""});
    assert.ok(response.code>=400);
    assert.ok(response.data.error);
    assert.equal(response.data.body,undefined);
    assert.ok(!response.data.error.includes("private failure"));
  }
});
test("duplicate requests and hourly limits are checked before generation",async()=>{
  let clock=0;
  const {calls,chapter}=setup({now:()=>clock});
  const ask=()=>chapter({number:2,idea:""});
  const pair=await Promise.all([ask(),ask()]);
  assert.deepEqual(pair.map(r=>r.code),[200,429]);
  for(let i=1;i<15;i++)await ask();
  assert.equal((await ask()).code,429);
  assert.equal(calls.length,15);
  clock+=3600001;
  assert.equal((await ask()).code,200);
});

test("both written chapters are roughly triple the original length",()=>{
  for(const c of [opening,bonus]){
    const n=c.body.split(/\s+/).length;
    assert.ok(n>1700 && n<2050);
  }
});
test("a short model draft gets one expansion before being shown",async()=>{
  let count=0;
  const {chapter}=setup({request:async(_url,request)=>{
    count++;
    if(count===1)return modelReply({...bonus,body:"Short.\n\nOld.\n\nShort.\n\nEnd."});
    const input=JSON.parse(JSON.parse(request.body).input);
    assert.equal(input.revision.wordCount,4);
    return modelReply(bonus);
  }});
  const result=await chapter({number:2,idea:""});
  assert.equal(result.code,200);
  assert.equal(result.data.body,bonus.body);
  assert.equal(count,2);
});
test("a requested change can run alongside the background draft",async()=>{
  const {chapter,calls}=setup();
  const results=await Promise.all([chapter({number:2,idea:""}),chapter({number:2,idea:"A secret passage."})]);
  assert.deepEqual(results.map(r=>r.code),[200,200]);
  assert.equal(calls.length,2);
});

test("audio passages cover the complete text, without markup or oversized clips",()=>{
  for (const chapter of [opening,bonus,{title:"Little title",body:"Long line! ".repeat(550)}]) {
    const parts=passages(chapter);
    assert.ok(parts[0].length<=240);
    assert.ok(parts.every(p=>p && p.length<=780 && !p.includes("*")));
    const normalize=s=>s.replace(/\*/g,"").replace(/\s+/g," ").trim();
    assert.equal(normalize(parts.join(" ")), normalize(chapter.title+" "+chapter.body));
  }
});

const recorded=()=>({ok:true,json:async()=>({
  choices:[{finish_reason:"stop",message:{audio:{data:Buffer.from("mp3").toString("base64")}}}]
})});
test("only the two bundled stories and unmodified chapters issued by this writer can be recorded",async()=>{
  const audio=[];
  const {chapter,narrate}=setup({request:async(url,init)=>{
    if (url.endsWith("/responses")) return modelReply(bonus);
    assert.equal(url,"https://api.openai.com/v1/chat/completions");
    assert.equal(init.headers.Authorization,"Bearer test-only");
    audio.push(JSON.parse(init.body));
    return recorded();
  }});
  const result=await chapter({number:2,idea:""});
  const signed={...result.data,part:0};
  for (const bad of [{part:0,body:"read this"}, {...signed,body:"swapped"},
      {...signed,title:"swapped"},{...signed,part:-1},{...signed,part:200},{...signed,part:1.1}])
    assert.equal((await narrate(bad)).code,400);
  assert.equal((await narrate(signed,"https://example.org")).code,403);
  assert.equal(audio.length,0);
  const responses=await Promise.all([narrate(signed),narrate(signed)]);
  responses.push(await narrate({book:"bonus",part:0}),await narrate({book:"opening",part:0}));
  assert.equal(audio.length,2);
  for (const res of responses) {
    assert.equal(res["Content-Type"],"audio/mpeg");
    assert.equal(res["X-Reader-Voice"],"marin");
    assert.match(res["Access-Control-Expose-Headers"],/X-Reader-Voice/);
    assert.equal(res.data.toString(),"mp3");
  }
  assert.equal(audio[0].store,false);
  assert.deepEqual(audio[0].audio,{voice:"marin",format:"mp3"});
  assert.match(audio[0].messages[0].content,/soft-spoken British woman/);
  assert.match(audio[0].messages[0].content,/southern British English accent/);
  assert.equal(audio[0].messages[1].content,passages(bonus)[0]);
  assert.equal(audio[1].messages[1].content,passages(opening)[0]);
});
test("failed recordings can be retried but are rate limited",async()=>{
  let count=0,now=0;
  const {narrate}=setup({now:()=>now,request:async()=>{count++;return {ok:false};}});
  const ask=()=>narrate({book:"opening",part:0});
  for (let i=0;i<60;i++) assert.equal((await ask()).code,502);
  assert.equal((await ask()).code,429);
  assert.equal(count,60);
  now=3600001;
  assert.equal((await ask()).code,502);
});

function player(t,serverVoice) {
  const elements={},cache=new Map(),storage=new Map(),requests=[],spoken=[];
  const el=id=>elements[id]??={
    hidden:id==="player",options:[{},{},{}],setAttribute(k,v){this[k]=v;},focus(){},
    classList:{toggle(){}},removeAttribute(){},readyState:1,currentTime:0,
    pause(){this.paused=true;},play(){this.paused=false;},load(){this.currentTime=0;}
  };
  const mock=(k,v)=>{
    const original=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{value:v,configurable:true});
    t.after(()=>original ? Object.defineProperty(globalThis,k,original) : delete globalThis[k]);
  };
  mock("document",{getElementById:el});
  mock("location",{href:"https://dexterbain.com/read/"});
  mock("localStorage",{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)});
  mock("caches",{open:async name=>({match:k=>cache.get(name+k)?.clone(),put:(k,v)=>cache.set(name+k,v)})});
  mock("speechSynthesis",{getVoices:()=>[{lang:"en-US",name:"Female"},{lang:"en-GB",name:"Daniel"},{lang:"en-GB",name:"Serena"}],
    speak:line=>spoken.push(line),cancel(){},resume(){},pause(){},addEventListener(){}});
  mock("SpeechSynthesisUtterance",class { constructor(text){this.text=text;} });
  mock("addEventListener",()=>{});
  mock("fetch",async(_url,init)=>{
    requests.push(JSON.parse(init.body));
    return new Response("mp3",{headers:{"Content-Type":"audio/mpeg","X-Reader-Voice":serverVoice || JSON.parse(init.body).voice}});
  });
  const narrator=createNarrator("/api/read",opening,bonus);
  narrator.setChapter(opening,0);
  return {el,narrator,requests,spoken,storage,cache};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test("player waits for Play, loads only one clip ahead, remembers time and reuses saved audio",async t=>{
  const {el,narrator,requests}=player(t);
  const audio=el("recording");
  el("listen").onclick();
  assert.equal(requests.length,0);
  await el("play").onclick();
  await tick();
  assert.deepEqual(requests.map(r=>r.part),[0,1]);
  audio.currentTime=7;
  el("play").onclick();
  assert.ok(audio.paused);
  await el("play").onclick();
  assert.equal(audio.currentTime,7);
  el("speed").onclick();
  assert.equal(audio.playbackRate,1.25);
  narrator.close();
  narrator.setChapter(opening,0);
  el("listen").onclick();
  await el("play").onclick();
  await tick();
  assert.equal(audio.currentTime,7);
  assert.equal(requests.length,2);
  audio.onended();
  await tick();
  assert.equal(el("passage").value,"2");
  assert.equal(requests.length,3);
  narrator.setChapter(bonus,1);
  assert.ok(audio.paused);
  assert.ok(el("player").hidden);
});
test("changing chapters while a clip loads cannot start old audio",async t=>{
  const {el,narrator}=player(t);
  el("listen").onclick();
  el("recording").paused=true;
  const pending=el("play").onclick();
  narrator.setChapter(bonus,1);
  await pending;
  assert.ok(el("recording").paused);
});
test("older chapters can use a UK device voice without sending their text",async t=>{
  const {el,narrator,requests,spoken}=player(t);
  narrator.setChapter({title:"Original",body:"A very old save."},2);
  el("listen").onclick();
  await el("play").onclick();
  assert.equal(spoken[0].voice.lang,"en-GB");
  assert.equal(spoken[0].voice.name,"Serena");
  assert.equal(requests.length,0);
  spoken[0].onend();
  assert.equal(el("audioState").textContent,"Chapter complete");
});

test("a browser requiring a second tap can start a ready recording without paying twice",async t=>{
  const {el,requests,narrator}=player(t);
  el("listen").onclick();
  const audio=el("recording");
  const allow=audio.play;
  audio.play=()=>Promise.reject(new DOMException("Tap again","NotAllowedError"));
  await el("play").onclick();
  assert.equal(el("play").title,"Play");
  assert.equal(el("audioState").textContent,"Ready · tap Play");
  audio.play=allow;
  await el("play").onclick();
  assert.equal(audio.paused,false);
  assert.equal(requests.filter(r=>r.part===0).length,1);
  narrator.close();
});
test("device voice can be chosen for a new chapter and stopped without an API call",async t=>{
  const {el,spoken,requests,narrator}=player(t);
  el("listen").onclick();
  assert.equal(el("voice").disabled,false);
  el("voice").value="device";
  el("voice").onchange();
  el("passage").value="3";
  el("passage").onchange();
  await el("play").onclick();
  assert.equal(spoken[0].text,passages(opening)[2]);
  narrator.close();
  spoken[0].onend();
  assert.equal(spoken.length,1);
  assert.equal(requests.length,0);
});

test("a new voice keeps the same passage without reusing the previous MP3 or its timing",async t=>{
  const {el,requests,storage,cache,narrator}=player(t);
  storage.set("rosemere.listen.v1.opening",JSON.stringify({part:2,offset:34}));
  const clip="https://dexterbain.com/read/audio-cache/opening/2";
  cache.set("rosemere-marin-v1"+clip,new Response("previous recording"));
  el("listen").onclick();
  await el("play").onclick();
  assert.equal(requests[0].part,2);
  assert.equal(el("recording").currentTime,0);
  assert.ok(cache.has("rosemere-shimmer-v1"+clip));
  narrator.close();
});
test("a stale server cannot play or save old recordings or switch voices",async t=>{
  const {el,spoken,cache,narrator}=player(t,"fable");
  el("listen").onclick();
  await el("play").onclick();
  assert.equal(el("voice").value,"shimmer");
  assert.equal(el("audioState").textContent,"Tap Play to retry");
  assert.equal(cache.size,0);
  assert.equal(spoken.length,0);
  narrator.close();
});

test("voices request distinct MP3s for an identical line, even when generated concurrently",async()=>{
  const calls=[];
  const {narrate}=setup({request:async(_url,init)=>{
    const body=JSON.parse(init.body);
    calls.push(body);
    const data=Buffer.from(body.audio.voice).toString("base64");
    return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{audio:{data}}}]})};
  }});
  const ask=voice=>narrate({book:"preview",voice,part:0,body:"ignored"});
  const pair=await Promise.all([ask("shimmer"),ask("marin")]);
  for (const [i,voice] of ["shimmer","marin"].entries()) {
    assert.equal(pair[i]["X-Reader-Voice"],voice);
    assert.equal(pair[i].data.toString(),voice);
    assert.equal((await ask(voice)).data.toString(),voice);
    assert.equal(calls[i].messages[1].content,opening.body.split("\n")[0].replace(/\*/g,""));
    assert.match(calls[i].messages[0].content,/southern British English accent/);
  }
  assert.notEqual(calls[0].messages[0].content,calls[1].messages[0].content);
  assert.equal((await ask("unlisted")).code,400);
  assert.equal(calls.length,2);
});

test("voice changes replace playing and queued recordings and survive reopening",async t=>{
  const {el,requests,narrator}=player(t);
  el("listen").onclick();
  assert.equal(el("voice").value,"shimmer");
  assert.equal(el("voice").disabled,false);
  await el("play").onclick();
  await tick();
  el("voice").value="marin";
  el("voice").onchange();
  await tick();
  assert.deepEqual(requests.map(r=>[r.voice,r.part]),[["shimmer",0],["shimmer",1],["marin",0],["marin",1]]);
  el("recording").onended();
  await tick();
  assert.equal(requests.at(-1).voice,"marin");
  assert.equal(requests.at(-1).part,2);
  narrator.close();
  const next=createNarrator("/api/read",opening,bonus);
  next.setChapter(bonus,1);
  el("listen").onclick();
  assert.equal(el("voice").value,"marin");
  next.close();
});

test("a preview pauses reading without advancing the chapter or preparing more passages",async t=>{
  const {el,narrator,requests}=player(t);
  el("listen").onclick();
  el("passage").value="4";
  el("passage").onchange();
  await el("play").onclick();
  await tick();
  el("recording").currentTime=6;
  await el("previewVoice").onclick();
  assert.ok(el("recording").paused);
  assert.equal(el("sample").paused,false);
  assert.deepEqual(requests.at(-1),{book:"preview",part:0,voice:"shimmer"});
  el("sample").onended();
  assert.equal(el("sample").paused,true);
  assert.equal(el("audioState").textContent,"Part 4 of "+passages(opening).length);
  await el("play").onclick();
  assert.equal(el("recording").currentTime,6);
  assert.equal(requests.length,3);
  narrator.close();
});

test("changing narrators cancels a pending sample, and the new sample is reusable",async t=>{
  const {el,narrator,requests}=player(t);
  el("listen").onclick();
  const pending=el("previewVoice").onclick();
  el("voice").value="marin";
  el("voice").onchange();
  await pending;
  assert.notEqual(el("sample").paused,false);
  await el("previewVoice").onclick();
  el("sample").onended();
  await el("previewVoice").onclick();
  assert.deepEqual(requests.map(r=>r.voice),["shimmer","marin"]);
  assert.equal(el("sample").paused,false);
  narrator.close();
  assert.equal(el("sample").paused,true);
});
