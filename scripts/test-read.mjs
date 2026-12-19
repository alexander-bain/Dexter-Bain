import assert from "node:assert/strict";
import test from "node:test";
import {registerReadRoutes} from "../read-api.js";
import {opening, bonus} from "../read/story.js";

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
      return {ok:true,json:async()=>({status:"completed",output:[{type:"message",content:[
        {type:"output_text",text:JSON.stringify(bonus)}
      ]}]})};
    },
    ...options
  });
  async function chapter(body,origin = "https://dexterbain.com") {
    const res = {
      set(){},status(value){this.code=value;return this;},json(data){this.data=data;}
    };
    await routes["/api/read/chapter"]({body,ip:"test",is:()=>true,get:()=>origin},res);
    return res;
  }
  return {calls,chapter};
}

test("blank ideas continue from the published first chapter",async()=>{
  const {calls,chapter}=setup();
  const result=await chapter({number:2,idea:"  ",last:{body:"ignored"}});
  assert.equal(result.code,200);
  assert.deepEqual(result.data,bonus);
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
