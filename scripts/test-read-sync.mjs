import {test} from "node:test";
import assert from "node:assert/strict";
import {connectBook,snapshot} from "../read/sync.js";
import {previousBook,importStory} from "../read/account.js";
import {opening,bonus} from "../read/story.js";

const original={chapters:[bonus],active:1,position:.25,opened:true,marks:{1:.25},step:1,dark:true,
  draft:"Give Nell the serve.",ahead:{number:3,chapter:{...opening,title:"The old note"}}};
const storage=()=>{
  const m=new Map();
  return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
};
const store=()=>{
  let state={version:0,book:null};
  const calls=[];
  const call=async (op,body={})=>{
    calls.push({op,...body});
    if(op==="load")return body.version===state.version?{unchanged:true}:structuredClone(state);
    if(op==="save"){
      if(body.version!==state.version)throw Object.assign(new Error("stale"),{status:409});
      state={version:state.version+1,book:structuredClone({...state.book,...body.page,...body.story})};
      if(!body.page.restartId)delete state.book.restartId;
      if(!body.page.anchor)delete state.book.anchor;
      return {version:state.version};
    }
    if(op==="logout")return {};
    throw new Error(op);
  };
  return {call,calls};
};
async function device(server,cache=storage(),id="one"){
  const cloud=connectBook({call:server.call,storage:cache,initial:await server.call("load"),id,report(){}});
  let book=cloud.initial;
  await cloud.listen(next=>{book=next});
  return {cloud,get book(){return book},async set(patch){Object.assign(book,patch);await cloud.save(book)}};
}
test("import keeps the full existing book and never replaces a different saved book",async()=>{
  const laptop=storage(),s=store();
  laptop.setItem("rosemere.reader.v1",JSON.stringify(original));
  const existing=previousBook(laptop);
  assert.deepEqual(existing,snapshot(original));
  await importStory(s.call,await s.call("load"),existing);
  const phone=await device(s);
  assert.deepEqual(phone.book,existing);
  assert.equal(phone.book.ahead.chapter.title,"The old note");
  await assert.rejects(importStory(s.call,await s.call("load"),snapshot({})));
  laptop.setItem("rosemere.reader.imported","one");
  assert.equal(previousBook(laptop),null);
});
test("scrolls share a paragraph without retransmitting the novel",async()=>{
  const server=store(),a=await device(server);
  await a.set(original);
  const b=await device(server);
  await a.set({position:.55,anchor:{line:28,offset:.4}});
  assert.ok(!Object.hasOwn(server.calls.at(-1),"story"));
  await b.cloud.refresh();
  assert.equal(b.book.position,.55);
  assert.equal(b.book.anchor.line,28);
  assert.deepEqual(b.book.chapters,[bonus]);
});
test("a stale phone cannot undo another device's new chapter or restart",async()=>{
  const s=store(),a=await device(s),b=await device(s);
  await a.set(original);
  await b.set({position:.9});
  assert.deepEqual(b.book.chapters,[bonus]);
  await a.set({...snapshot({}),restartId:"restart"});
  await b.set({draft:"an old draft"});
  assert.equal(b.book.restartId,"restart");
  assert.deepEqual((await s.call("load")).book.chapters,[]);
  assert.equal(b.book.draft,"");
});
test("when prefetches overlap both devices get the same next chapter",async()=>{
  const s=store(),a=await device(s),b=await device(s);
  await a.set({ahead:{number:2,chapter:bonus}});
  await b.set({ahead:{number:2,chapter:opening}});
  assert.deepEqual(b.book.ahead.chapter,bonus);
  await b.set({chapters:[bonus],ahead:null,active:1});
  await a.cloud.refresh();
  assert.deepEqual(a.book.chapters,[bonus]);
  assert.equal(a.book.ahead,null);
});
test("a pending local save stays tied to the right account and retries",async()=>{
  const s=store(),cache=storage();
  let offline=false;
  const a=await device({call:async(...args)=>{if(offline)throw Error();return s.call(...args)}},cache);
  offline=true;
  await a.set(original);
  assert.ok(cache.getItem("rosemere.pending.one"));
  const other=await device(store(),cache,"two");
  assert.deepEqual(other.book.chapters,[]);
  offline=false;
  await a.cloud.refresh();
  assert.deepEqual((await s.call("load")).book.chapters,[bonus]);
  assert.equal(cache.getItem("rosemere.pending.one"),undefined);
});
