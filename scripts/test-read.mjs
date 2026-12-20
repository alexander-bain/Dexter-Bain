import assert from "node:assert/strict";
import test from "node:test";
import {registerReadRoutes} from "../read-api.js";
import {opening, bonus} from "../read/story.js";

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
  const calls = [], directions = [];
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
      directions.push(body.instructions);
      calls.push(JSON.parse(body.input));
      assert.ok(body.max_output_tokens >= 5000);
      assert.match(body.instructions,/1,800–2,100/);
      return modelReply(bonus);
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
  return {calls,directions,chapter};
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

test("both written chapters use accessible American wording and keep the English setting",()=>{
  assert.match(opening.body,/Queen of England/);
  assert.match(opening.body,/apartment above the library/);
  assert.match(opening.body,/seven and six[\s\S]{1,170}seven shillings and sixpence/i);
  assert.match(bonus.body,/Gran’s had breakfast/);
  assert.match(bonus.body,/muddy green rain boots/);
  for(const {body} of [opening,bonus]){
    assert.doesNotMatch(body,/\b(mackintosh|wellies|loos?|car park|fortnight|practising|waistcoat)\b/i);
  }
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

test("the two summers shape a new story while a reader’s own idea stays in charge",async()=>{
  const {chapter,calls,directions}=setup();
  const idea="Spend the afternoon at tea with Nell’s mother and the Queen.";
  await chapter({number:2,idea:""});
  await chapter({number:2,idea});
  assert.match(calls[0].storySoFar,/1968/);
  assert.match(calls[0].storyThread,/Kit Vale/);
  assert.equal(calls[1].idea,idea);
  assert.equal(calls[1].storyThread,undefined);
  for(const prompt of directions){
    assert.match(prompt,/American English spelling/);
    assert.match(prompt,/English setting/);
    assert.match(prompt,/friendship/);
    assert.match(prompt,/dry humor/);
    assert.match(prompt,/aristocratic society/);
    assert.match(prompt,/1968/);
  }
});
test("a saved story can continue its own history without repeating the opening plot",async()=>{
  const {chapter,calls,directions}=setup();
  const last={title:"Breakfast",body:"Mother laid an extra place.",memory:"It is July 2024. Henry knows the answer."};
  await chapter({number:7,idea:"",last});
  assert.equal(calls[0].storySoFar,last.memory);
  assert.deepEqual(calls[0].previousChapter,{title:last.title,body:last.body});
  assert.equal(calls[0].storyThread,undefined);
  assert.match(directions[0],/honor that continuity/);
  assert.match(directions[0],/American reader, even when earlier chapters use British wording/);
});
