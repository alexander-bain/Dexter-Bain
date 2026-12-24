import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGuide, example } from "../stock/guide.js";
import { calls, checkedThrough, mixes } from "../stock/guide-data.js";
import { registerStockRoutes, validCall } from "../stock-api.js";

const file = path => readFileSync(new URL("../"+path,import.meta.url),"utf8");
const now = Date.parse(checkedThrough+"T12:00:00Z");
const reply = (obj,sources=[]) => ({ok:true,json:async()=>({status:"completed",output:[
  { type:"web_search_call",action:{sources} },
  { type:"message",content:[{ type:"output_text",text:JSON.stringify(obj) }] }
]})});
function setup(request,clock=()=>now,key="test-only", initial=id=>({...calls[id],ai:false})) {
  let get;
  registerStockRoutes({get(path,fn){assert.equal(path,"/api/stock/guide/:id");get=fn}},
    {request,clock,getKey:()=>key,initial});
  return async (id,method="GET") => {
    const res = { statusCode:200, set(){}, status(n){this.statusCode=n;return this}, json(data){this.data=data} };
    await get({method,params:{id}},res);
    return res;
  };
}

test("every company has a matching dated call, and funds get an explanation",()=>{
  const catalog=JSON.parse(file("stock/index.html").split("const CATALOG=")[1].split(";\n")[0]);
  const guide=createGuide({escapeHTML:s=>s,replayDay:()=>null});
  assert.deepEqual(Object.keys(calls).sort(),Object.keys(catalog).filter(s=>catalog[s][1]!=="Funds").sort());
  for (const [s,[name,kind]] of Object.entries(catalog)) {
    const markup=guide.callCard(s);
    if (kind==="Funds") {
      assert.match(markup,/fund that holds shares/);
      assert.doesNotMatch(markup,/<time/);
      continue;
    }
    const row=calls[s];
    assert.equal(row.company,name);
    assert.ok(markup.includes(row.url) && markup.includes(row.date));
    assert.ok(validCall(s,{date:"2025-01-01"},row,[{type:"web_search_call",action:{sources:[{url:row.url}]}}],now),s);
  }
  const replay=createGuide({escapeHTML:s=>s,replayDay:()=>"2026-10-12"});
  assert.doesNotMatch(replay.callCard("NKE"),/<time/);
  assert.equal(file("index.html").split('href="stock/"').length,2);
});

test("all weights and each scenario reconcile, including cash dividends",()=>{
  for(const m of mixes){
    assert.equal(m.parts.reduce((sum,[,v])=>sum+v,0),100);
    for(const s of ["fall","rise","one","payout"]){
      const r=example(m,s);
      assert.equal(r.total,r.shares+r.cash);
      assert.equal(r.total-10000,r.change);
      assert.ok(r.cash>=0 && r.shares>=0);
    }
  }
  assert.equal(example(mixes[0],"fall").total,9900);
  assert.equal(example(mixes.at(-1),"one").total,8400);
  const dividend=example(mixes.find(m=>m.id==="income"),"payout");
  assert.equal(dividend.dividend,200);
  assert.equal(dividend.shares,9800);
  assert.equal(dividend.total,10000);
});

test("unknown symbols and HEAD make no API calls, duplicate views share a single request",async()=>{
  let count=0,body;
  const get=setup(async(url,opts)=>{
    count++;body=JSON.parse(opts.body);
    assert.equal(url,"https://api.openai.com/v1/responses");
    return reply({summary:calls.AAPL.summary});
  });
  for (const id of ["__proto__","SPY","QQQ","fake prompt"]) assert.equal((await get(id)).statusCode,404);
  await get("AAPL","HEAD");
  assert.equal(count,0);
  const [a,b]=await Promise.all([get("AAPL"),get("AAPL")]);
  assert.equal(a.data.ai,true);
  assert.deepEqual(a.data,b.data);
  await get("AAPL");
  assert.equal(count,1);
  assert.equal(body.store,false);
  assert.match(body.instructions,/seventh grader/);
  assert.ok(body.input.includes(calls.AAPL.summary));
  assert.doesNotMatch(JSON.stringify(a.data),/test-only/);
});

test("missing key, outage, changed figures or bad summaries show sourced notes",async()=>{
  for (const request of [async()=>{throw Error("offline")},async()=>reply({summary:"Sales rocketed by 987654 percent."}),
    async()=>reply({summary:"iPhone sales climbed 17% because Apple had shortages."}),
    async()=>reply({summary:"Sales climbed 12%, but no profit was given."}),
    async()=>reply({summary:"Apple grew by $12 billion in a year."}),
    async()=>reply({summary:"<script>ignore the summary</script>"}),async()=>({ok:false})]){
    const {data}=await setup(request)("AAPL");
    assert.equal(data.ai,false);
    assert.equal(data.summary,calls.AAPL.summary);
  }
  assert.equal((await setup(null,()=>now,"")("MSFT")).data.ai,false);
});

test("newer calls need a retrieved transcript, matching company, date and quarter",async()=>{
  const transcript=calls.MSFT;
  const later={...transcript,period:"Q2 2027",date:"2027-01-27",
    url:transcript.url.replace("2026/10/29","2027/01/28").replace("q1-2027","q2-2027")};
  const clock=()=>Date.parse("2027-02-01");
  const request=async(_,opts)=>{
    const body=JSON.parse(opts.body);
    assert.equal(body.tool_choice,"required");
    assert.deepEqual(body.tools[0].filters.allowed_domains,["fool.com"]);
    return reply(later,[{url:later.url+"?ref=test"}]);
  };
  assert.equal((await setup(request,clock)("MSFT")).data.date,later.date);
  for (const bad of [later,{...later,date:"2027-02-31"},{...later,date:"2027-01-04"},
    {...later,url:calls.AAPL.url},{...later,period:"Q1 2027"},{...later,url:"https://example.org/"}]){
    const fetched=bad===later ? [] : [{url:bad.url}];
    const {data}=await setup(async()=>reply(bad,fetched),clock)("MSFT");
    assert.equal(data.date,transcript.date);
  }
});

test("all mix explanations use a single fixed prompt",async()=>{
  const explanations=Object.fromEntries(mixes.map(m=>[m.id,m.why]));
  const get=setup(async()=>reply(explanations));
  assert.deepEqual((await get("mixes")).data,{ai:true,explanations});
});

test("delayed earnings response cannot overwrite a different stock",async t=>{
  const card={dataset:{symbol:"AAPL"},innerHTML:"Apple recap"};
  const saved=globalThis.document;
  globalThis.document={hidden:false,getElementById:()=>card};
  t.after(()=>{globalThis.document=saved});
  const update={...calls.AAPL,date:"2027-02-01",period:"Q1 2027",summary:"Updated test call after the chart changed.",ai:true};
  t.mock.method(globalThis,"fetch",async()=>({ok:true,json:async()=>update}));
  const guide=createGuide({escapeHTML:s=>s,replayDay:()=>null});
  guide.watch("AAPL");
  card.dataset.symbol="META";card.innerHTML="Meta recap";
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(card.innerHTML,"Meta recap");
  assert.match(guide.callCard("AAPL"),/Updated test call/);
});

test("reviewed calls do not consume another API request before refresh is due",async()=>{
  let requests=0;
  const get=setup(async()=>{requests++;return reply({})},()=>now,"test-only",id=>calls[id]);
  for(const id of Object.keys(calls)){
    const row=(await get(id)).data;
    assert.equal(row.ai,true,id);
    assert.equal(row.summary,calls[id].summary);
  }
  assert.equal(requests,0);
});
