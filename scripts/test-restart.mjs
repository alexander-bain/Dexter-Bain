import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {opening,bonus} from "../read/story.js";

const html=readFileSync(new URL("../read/index.html",import.meta.url),"utf8");
const key="rosemere.reader.v1";
const chapter={title:"A lucky serve",body:"The Queen won.",memory:"Nell played doubles."};
const fresh=()=>({chapters:[chapter],active:1,position:.25,opened:true,marks:{1:.25},dark:true,step:1,
  ahead:{number:3,chapter:{...chapter,title:"Tomorrow"}},draft:"A secret door."});

test("the Queen’s warning has exactly 1,000 words",()=>{
  const letter=html.match(/id="restartLetter"[^>]*>([\s\S]*?)<\/div>/)[1].replace(/<[^>]+>/g," ");
  assert.equal(letter.trim().split(/\s+/).length,1000);
  assert.match(letter,/toddler/);
  assert.match(letter,/banana/);
});

class Element extends EventTarget {
  dataset={}; style={setProperty(){}}; classList={contains:()=>false};
  offsetTop=0; scrollHeight=1000; open=false; children=[];
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  prepend(item){this.children.unshift(item);}
  showModal(){this.open=true;}
  close(){if (this.open){this.open=false;this.dispatchEvent(new Event("close"));}}
  click(){this.onclick({detail:1});}
  focus(){} setAttribute(){} insertAdjacentHTML(){}
}

async function loadCover(t,initial=fresh()) {
  const nodes=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  const doc=new Element(), windowEvents=new EventTarget();
  Object.assign(doc,{documentElement:new Element(),getElementById:id=>nodes[id],
    createElement:()=>new Element(),createTextNode:value=>value,querySelector:()=>new Element(),
    querySelectorAll:()=>[nodes.library,nodes.write,nodes.settings,nodes.restartDialog]});
  const storage=new Map([[key,JSON.stringify(initial)],["other","leave alone"]]);
  const pending=[],timers=new Map();
  const globals={
    document:doc,history:{},addEventListener:windowEvents.addEventListener.bind(windowEvents),
    innerHeight:400,scrollY:150,scrollTo:(_x,y)=>{globalThis.scrollY=y;},
    matchMedia:()=>({matches:false}),requestAnimationFrame:fn=>fn(),
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    fetch:(_url,options)=>new Promise(resolve=>pending.push({data:JSON.parse(options.body),
      finish:result=>resolve(Response.json(result))})),
    setInterval:()=>0,setTimeout:(fn,ms)=>{timers.set(fn,ms);return fn;},clearTimeout:fn=>timers.delete(fn)
  };
  for (const [k,v] of Object.entries(globals)) {
    const previous=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{value:v,writable:true,configurable:true});
    t.after(()=>previous ? Object.defineProperty(globalThis,k,previous) : delete globalThis[k]);
  }
  const {reader}=await import("../read/reader.js");
  reader(opening,bonus,{close:"",flag:""},{
    initial:structuredClone(initial),listen(){},refresh:async()=>true,
    save(book){storage.set(key,JSON.stringify(book))}
  });
  const nextTick=()=>{
    const next=[...timers].find(([,ms])=>ms===2000);
    if (!next) return false;
    timers.delete(next[0]);
    next[0]();
    return true;
  };
  const start=()=>{
    nodes.chapters.click();
    nodes.restartBook.click();
    assert.equal(nodes.restartDialog.open,true);
    assert.equal(nodes.restartTitle.textContent,"Are you sure?");
  };
  const toThree=()=>{
    start();
    for (const label of ["Yes","I agree","Reset"]) {
      assert.equal(nodes.restartAdvance.textContent,label);
      assert.equal(nodes.restartLetter.hidden,label!=="I agree");
      nodes.restartAdvance.click();
    }
  };
  return {n:nodes,nextTick,start,toThree,storage,pending,windowEvents,saved:()=>JSON.parse(storage.get(key))};
}

async function setup(t,initial) {
  const reader=await loadCover(t,initial);
  await reader.n.openBook.onclick();
  return reader;
}

test("a first visit waits at the cover before opening Chapter One and preparing Chapter Two",async t=>{
  const {n,pending}=await loadCover(t,null);
  assert.equal(n.front.hidden,false);
  assert.equal(n.readerPage.hidden,true);
  assert.equal(n.openLabel.textContent,"Open book");
  assert.equal(pending.length,0);
  await n.openBook.onclick();
  assert.equal(n.front.hidden,true);
  assert.equal(n.readerPage.hidden,false);
  assert.equal(n.title.textContent,opening.title);
  assert.equal(pending.length,1);
  assert.equal(pending[0].data.number,2);
});

test("a saved book starts on the cover and continues at the saved chapter and position",async t=>{
  const {n,saved,pending}=await loadCover(t);
  assert.equal(n.front.hidden,false);
  assert.equal(n.readerPage.hidden,true);
  assert.equal(n.openLabel.textContent,"Continue reading");
  assert.equal(scrollY,0);
  assert.deepEqual(saved(),fresh());
  await n.openBook.onclick();
  assert.equal(n.title.textContent,chapter.title);
  assert.equal(scrollY,150);
  assert.deepEqual(saved(),fresh());
  assert.equal(pending.length,0);
});

test("returning from browser history reveals the cover without losing a draft or reading progress",async t=>{
  const {n,windowEvents,saved}=await setup(t);
  n.change.click();
  assert.equal(n.write.open,true);
  windowEvents.dispatchEvent(new Event("pagehide"));
  windowEvents.dispatchEvent(Object.assign(new Event("pageshow"),{persisted:true}));
  assert.equal(n.write.open,false);
  assert.equal(n.readerPage.hidden,true);
  assert.equal(n.front.hidden,false);
  assert.equal(n.openLabel.textContent,"Continue reading");
  windowEvents.dispatchEvent(new Event("scroll"));
  await n.openBook.onclick();
  assert.equal(scrollY,150);
  assert.equal(n.title.textContent,chapter.title);
  assert.deepEqual(saved(),fresh());
});

test("each number asks for confirmation and only the final Yes clears this book",async t=>{
  const {n,nextTick,toThree,saved,storage,pending}=await setup(t);
  toThree();
  for (const i of [3,2,1,0]) {
    assert.equal(n.restartNumber.textContent,String(i));
    assert.match(n.restartTitle.textContent,/sure/i);
    assert.equal(n.restartFinal.hidden,i!==0);
    if (i>0) n.restartFinal.click();
    assert.deepEqual(saved(),fresh());
    assert.equal(nextTick(),i>0);
  }
  assert.equal(pending.length,0);
  n.restartFinal.click();
  assert.equal(n.title.textContent,opening.title);
  assert.equal(n.restartDialog.open,false);
  const book=saved();
  assert.deepEqual(book.chapters,[]);
  assert.deepEqual(book.marks,{});
  assert.equal(book.ahead,null);
  assert.equal(book.draft,"");
  assert.equal(book.active,0);
  assert.equal(book.position,0);
  assert.equal(book.dark,true);
  assert.equal(book.step,1);
  assert.equal(storage.get("other"),"leave alone");
  assert.equal(pending.length,1);
  assert.equal(pending[0].data.number,2);
  assert.equal(pending[0].data.idea,"");
});

test("opt out before or during the countdown, including zero, keeps the story",async t=>{
  const {n,nextTick,start,saved}=await setup(t);
  for(let step=0;step<=6;step++){
    start();
    for(let i=0;i<step;i++) i<3 ? n.restartAdvance.click() : nextTick();
    n.optOut.click();
    assert.equal(n.restartDialog.open,false);
    assert.equal(nextTick(),false);
    assert.deepEqual(saved(),fresh());
    assert.equal(n.title.textContent,chapter.title);
  }
});

test("Escape and closing the dialog cancel all remaining ticks",async t=>{
  const {n,nextTick,toThree,saved}=await setup(t);
  toThree();
  n.restartDialog.dispatchEvent(new Event("cancel"));
  assert.equal(nextTick(),false);
  toThree();
  n.restartDialog.close();
  assert.equal(nextTick(),false);
  assert.deepEqual(saved(),fresh());
});

test("old background requests and rewrites cannot restore a restarted story",async t=>{
  const {n,nextTick,toThree,pending,saved}=await setup(t,{...fresh(),ahead:null});
  n.change.click();
  const rewrite=n.form.onsubmit({preventDefault(){}});
  n.return.click();
  toThree();
  for(let i=0;i<3;i++) nextTick();
  n.restartFinal.click();
  pending[0].finish(chapter);
  pending[1].finish(chapter);
  await rewrite;
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(saved().ahead,null);
  assert.equal(saved().chapters.length,0);
  pending[2].finish({...chapter,title:"New story"});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(saved().ahead.chapter.title,"New story");
});

test("restarting during the opening waits for the previous Chapter Two request to finish",async t=>{
  const {n,nextTick,toThree,pending,saved}=await setup(t,{...fresh(),chapters:[],active:0,ahead:null});
  toThree();
  for(let i=0;i<3;i++) nextTick();
  n.restartFinal.click();
  assert.equal(pending.length,1);
  pending[0].finish(chapter);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(pending.length,2);
  assert.equal(saved().ahead,null);
  pending[1].finish({...chapter,title:"Another serve"});
  await new Promise(resolve=>setImmediate(resolve));
  await n.next.onclick();
  assert.equal(n.title.textContent,"Another serve");
});
