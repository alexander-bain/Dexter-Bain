import test from "node:test";
import assert from "node:assert/strict";
import { assess, dayId, generate, levels, measure, streaks, timingScore } from "../drum/rhythm.js";
import { Detector } from "../drum/onsets.js";
import { registerDrumRoutes, parseTake } from "../drum-api.js";
import { drawSheet, lessonExamples } from "../drum/sheet.js";

const steady = generate(1);
const taps = (exercise=steady, bpm=80, offset=0) => exercise.notes.map(({beat,hand}) => ({time:60000*beat/bpm + offset, hand}));
const full = measure(steady,80,1,taps(),"pads");

test("one credit per local day, including across DST, year boundaries and gaps", () => {
  const day = (m,d) => dayId(new Date(2026,m-1,d,23,59));
  assert.equal(day(3,9)-day(3,8),1);
  assert.equal(day(11,2)-day(11,1),1);
  assert.equal(day(1,1)-dayId(new Date(2025,11,31,23,59)),1);
  assert.deepEqual(streaks([],10), {current:0,best:0});
  const days = [2,1,3,3,5,6];
  assert.deepEqual(streaks(days,6),{current:2,best:3});
  assert.equal(streaks(days,7).current,2);
  assert.equal(streaks(days,8).current,0);
});

test("all exercises cover four bars, stay in level and change on shuffle", () => {
  for (let level=1;level<=5;level++) {
    let old;
    for (let i=0;i<32;i++) {
      const ex = generate(level,old,i<2 ? ()=>0 : Math.random);
      assert.notDeepEqual(ex.notes,old?.notes);
      assert.equal(ex.groups.length,16);
      assert.ok(ex.groups.includes(Math.min(level,4)));
      assert.ok(ex.groups.every(n => n>=1 && n<=Math.min(4,level)));
      assert.ok(ex.notes.every((n,i) => "RL".includes(n.hand) && n.beat<16 && (!i || n.beat>ex.notes[i-1].beat)));
      assert.equal(timingScore(measure(ex,125,1,taps(ex,125),"pads")),10);
      old=ex;
    }
  }
});

test("notation renders each note once across wide and narrow layouts", () => {
  for (const level of [1,2,3,4,5]) for (const width of [280,345,720,1040]) {
    const ex = generate(level);
    const stub={clientWidth:width,setAttribute(){},querySelector(){return {};},querySelectorAll(){return [];}};
    drawSheet(stub,ex);
    assert.equal(stub.innerHTML.match(/class="note"/g).length,ex.notes.length);
    assert.equal(stub.innerHTML.includes("NaN"),false);
    assert.match(lessonExamples(ex.groups),/Count/);
  }
});

test("hit matching distinguishes timing, omissions, extras, and wrong sticking", () => {
  assert.equal(full.landed,16);
  assert.equal(timingScore(full),10);
  const incomplete = measure(steady,80,1,taps().slice(2,10),"pads");
  assert.equal(incomplete.landed,8);
  assert.equal(timingScore(incomplete),5);
  assert.equal(timingScore(measure(steady,80,1,[],"pads")),1);
  const double = measure(steady,80,1,[...taps(),...taps()],"pads");
  assert.equal(double.extra,16);
  assert.ok(timingScore(double)<10);
  for(const offset of [-120,120]) {
    const m = measure(steady,80,1,taps(steady,80,offset),"pads");
    assert.equal(m[offset<0 ? "early":"late"],16);
    assert.ok(timingScore(m)<10);
  }
  const other = taps().map(h => ({...h,hand:h.hand==="L"?"R":"L"}));
  assert.equal(measure(steady,80,1,other,"pads").wrongHand,16);
  assert.equal(timingScore(measure(steady,80,1,other,"mic")),10);
  assert.equal(timingScore(measure(steady,80,2,[...taps(),...taps(steady,80,12000)],"pads")),10);
});

test("detector ignores background, reverb and duplicate attacks", () => {
  const d = new Detector();
  const hits=[];
  for(let frame=0;frame<500;frame++) {
    const after = frame%100;
    const amplitude = frame < 100 ? .009 : .4*Math.exp(-after*.09)+.005;
    if (d.sample(new Float32Array(128).fill(amplitude),frame*128/48000)) hits.push(frame);
  }
  assert.deepEqual(hits,[100,200,300,400]);
});

test("recommended level changes with results and respects limits", () => {
  const row = (level,score,bpm=80) => ({metrics:{...full,level,bpm},score});
  assert.equal(assess([]).level,1);
  assert.equal(assess([row(2,4)]).level,2);
  assert.equal(assess([row(2,4)]).bpm,70);
  assert.equal(assess([row(2,4),row(2,3)]).level,1);
  assert.equal(assess([row(1,9),row(1,8)]).level,2);
  assert.equal(assess([row(1,9,45),row(1,8,45)]).level,1);
  assert.equal(assess([row(5,10),row(5,9)]).level,levels.length);
  assert.equal(assess([row(3,9),row(2,9)]).level,3);
});

function mockRoute(reply={score:10,tip:"Keep the same even pulse."},key=true) {
  let handler;
  const calls=[];
  const openai={chat:{completions:{create:async request=>{
    calls.push(request);
    if(reply instanceof Error) throw reply;
    return {choices:[{message:{content:JSON.stringify(reply)}}]};
  }}}};
  registerDrumRoutes({
    get(path,fn){
      assert.equal(path,"/api/drum/status");
      fn({}, {set(){},json(payload){assert.deepEqual(payload,{ready:key});}});
    },
    post(path,fn){assert.equal(path,"/api/drum/score");handler=fn;}
  },{openai,hasKey:()=>key});
  return {calls, async send(body=full,origin="https://dexterbain.com") {
    const res={code:200,set(){},status(code){this.code=code;return this;},json(payload){this.payload=payload;}};
    await handler({body,ip:"test",get:()=>origin},res);
    return res;
  }};
}

test("shared API receives only summary data and returns its own score", async () => {
  const route=mockRoute({score:9,tip:"Try a slightly quicker tempo."});
  const result=await route.send();
  assert.equal(result.code,200);
  assert.equal(result.payload.score,9);
  assert.deepEqual(JSON.parse(route.calls[0].messages[1].content),{...full,benchmark:10});
  assert.ok(!("hits" in route.calls[0]));
});

test("rejects malformed metrics and disallowed origins before calling AI",async () => {
  const route=mockRoute();
  for(const body of [null,{...full,audio:"invalid"},{...full,expected:-1},{...full,bpm:200},
    {...full,mode:"text"},{...full,landed:0,extra:0},{...full,late:22}]) {
    assert.equal(parseTake(body),null);
    assert.equal((await route.send(body)).code,400);
  }
  assert.equal((await route.send(full,"https://example.org")).code,403);
  assert.equal(route.calls.length,0);
});

test("rate limits and unavailable or invalid responses leave a retryable local score",async () => {
  assert.equal((await mockRoute({score:11,tip:"bad"}).send()).code,502);
  assert.equal((await mockRoute({score:1,tip:"bad"}).send()).code,502);
  assert.equal((await mockRoute(new Error("unavailable")).send()).code,503);
  assert.equal((await mockRoute(undefined,false).send()).code,503);
  const route=mockRoute();
  for (let i=0;i<10;i++) assert.equal((await route.send()).code,200);
  assert.equal((await route.send()).code,429);
  assert.equal(route.calls.length,10);
});
