import test from "node:test";
import assert from "node:assert/strict";
import { assess, dayId, generate, levels, measure, streaks, timingScore, upgradeScores,
  sessionPlan, clockText, timingTargets, comboAt, maxNotes } from "../drum/rhythm.js";
import { Capture, Detector } from "../drum/onsets.js";
import { chooseBest, waveFile } from "../drum/recordings.js";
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
      assert.equal(timingScore(measure(ex,125,1,taps(ex,125),"pads")),100);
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
  assert.equal(timingScore(full),100);
  assert.equal(timingScore({...full,expected:512,landed:511}),99);
  const incomplete = measure(steady,80,1,taps().slice(2,10),"pads");
  assert.equal(incomplete.landed,8);
  assert.equal(timingScore(incomplete),50);
  assert.equal(timingScore(measure(steady,80,1,[],"pads")),1);
  const double = measure(steady,80,1,[...taps(),...taps()],"pads");
  assert.equal(double.extra,16);
  assert.ok(timingScore(double)<100);
  for(const offset of [-120,120]) {
    const m = measure(steady,80,1,taps(steady,80,offset),"pads");
    assert.equal(m[offset<0 ? "early":"late"],16);
    assert.ok(timingScore(m)<100);
  }
  const other = taps().map(h => ({...h,hand:h.hand==="L"?"R":"L"}));
  assert.equal(measure(steady,80,1,other,"pads").wrongHand,16);
  assert.equal(timingScore(measure(steady,80,1,other,"mic")),100);
  assert.equal(timingScore(measure(steady,80,2,[...taps(),...taps(steady,80,12000)],"pads")),100);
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
  assert.equal(assess([row(2,44)]).level,2);
  assert.equal(assess([row(2,44)]).bpm,70);
  assert.equal(assess([row(2,50),row(2,32)]).level,1);
  assert.equal(assess([row(1,94),row(1,80)]).level,2);
  assert.equal(assess([row(1,94),row(1,79)]).level,1);
  assert.equal(assess([row(1,90,45),row(1,80,45)]).level,1);
  assert.equal(assess([row(5,100),row(5,96)]).level,levels.length);
  assert.equal(assess([row(3,90),row(2,90)]).level,3);
});

function mockRoute(reply={score:100,tip:"Keep the same even pulse."},key=true) {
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
      fn({}, {set(){},json(payload){assert.deepEqual(payload,{ready:key,scale:100,maxNotes:6400});}});
    },
    post(path,fn){assert.equal(path,"/api/drum/score");handler=fn;}
  },{openai,hasKey:()=>key});
  return {calls, async send(body=full,origin="https://dexterbain.com") {
    const res={code:200,set(){},status(code){this.code=code;return this;},json(payload){this.payload=payload;}};
    await handler({body,ip:"test",get:()=>origin},res);
    return res;
  }};
}

test("shared API receives the same rhythm data for a physical pad or keyboard", async () => {
  const route=mockRoute({score:92,tip:"Try the same rhythm."});
  for(const mode of ["pads","mic"]) {
    const result=await route.send({...full,mode,landed:15});
    assert.equal(result.code,200);
    assert.equal(result.payload.score,92);
    assert.equal(result.payload.scale,100);
  }
  const first=route.calls[0].messages[1].content;
  assert.equal(first,route.calls[1].messages[1].content);
  assert.deepEqual(JSON.parse(first),{expected:16,landed:15,extra:0,early:0,late:0,precision:100,meanErrorMs:0,benchmark:94});
  assert.equal((await mockRoute({score:98,tip:"Keep it up."}).send()).payload.score,100);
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
  assert.equal((await mockRoute({score:101,tip:"bad"}).send()).code,502);
  assert.equal((await mockRoute({score:1,tip:"bad"}).send()).code,502);
  assert.equal((await mockRoute(new Error("unavailable")).send()).code,503);
  assert.equal((await mockRoute(undefined,false).send()).code,503);
  const route=mockRoute();
  for (let i=0;i<10;i++) assert.equal((await route.send()).code,200);
  assert.equal((await route.send()).code,429);
  assert.equal(route.calls.length,10);
});

test("new and old ratings use the same 100 point scale only once", () => {
  const old={history:[{score:8},{score:10}],days:[1,2,3],total:2};
  const updated=upgradeScores(old);
  assert.deepEqual(updated.history.map(h=>h.score),[80,100]);
  assert.deepEqual(updated.days,[1,2,3]);
  assert.equal(updated.total,2);
  updated.history.push({score:7});
  assert.equal(upgradeScores(updated).history[2].score,7);
});

test("soft pad and loud drum attacks with identical timing receive the same score", () => {
  function performance(volume) {
    const detector=new Detector();
    const hits=[];
    for(let i=-100;i<3000;i++){
      const time=i*.004;
      const pulse=i>=0 ? Math.exp(-(i%187.5)*.28) : 0;
      if(detector.sample(new Float32Array(128).fill(.0004 + volume*pulse),time)) {
        hits.push({time:time*1000});
      }
    }
    return measure(steady,80,1,hits,"mic");
  }
  const quiet=performance(.009);
  assert.equal(quiet.landed,16);
  assert.equal(quiet.extra,0);
  assert.equal(timingScore(quiet),100);
  assert.deepEqual(quiet,performance(.75));
});

test("capture cuts off count-in and tail, and produces a correctly sized mono WAV",async () => {
  const chunks=[];
  const capture=new Capture(255,4400,chunk=>chunks.push(chunk));
  const signal=new Float32Array(128).fill(.5);
  for(let offset=0;offset<4400;offset+=128) {
    assert.equal(capture.append(signal,offset),offset+128>=4400);
  }
  assert.equal(chunks.length,3);
  const file=waveFile({chunks,sampleRate:48000});
  assert.equal(file.type,"audio/wav");
  const wav=Buffer.from(await file.arrayBuffer());
  assert.equal(wav.toString("ascii",0,4),"RIFF");
  assert.equal(wav.toString("ascii",8,12),"WAVE");
  assert.equal(wav.readUInt32LE(4),wav.length-8);
  assert.equal(wav.readUInt16LE(22),1);
  assert.equal(wav.readUInt32LE(24),48000);
  assert.equal(wav.readUInt16LE(34),16);
  assert.equal(wav.readUInt32LE(40),(4400-255)*2);
  assert.equal(wav.length,(4400-255)*2+44);
  assert.equal(wav.readInt16LE(44),16384);
  assert.equal(waveFile({chunks:[],sampleRate:48000}),null);
});

test("retain one best microphone take, protect ties, handle a delayed rating", () => {
  const row=(at,score,ai=true)=>({at,score,ai,metrics:{...full,mode:"mic"}});
  const first=new Blob(["first"]),second=new Blob(["second"]);
  const best=chooseBest(null,row(1,89),first);
  assert.equal(best.blob,first);
  assert.equal(chooseBest(best,row(2,85),second),best);
  assert.equal(chooseBest(best,row(2,89),second),best);
  assert.equal(chooseBest(best,row(2,90,false),second,true),best);
  assert.equal(chooseBest(best,row(2,88),second),best);
  assert.equal(chooseBest(best,row(2,94),second).blob,second);
  assert.equal(chooseBest(best,{at:3,score:100,metrics:full},second),best);
  assert.equal(chooseBest(best,row(2,100),null),best);
  const provisional=chooseBest(best,row(3,98,false),second,true);
  assert.equal(provisional.blob,second);
  assert.equal(chooseBest(provisional,row(3,96),null).score,96);
  assert.equal(chooseBest(null,row(3,96),null),null);
});

test("practice runs 5 to 10 minutes, including partial sheets and unusual tempos", () => {
  assert.deepEqual(sessionPlan(80),{duration:300,beats:400,loops:25});
  assert.deepEqual(sessionPlan(80,10,true),{duration:12,beats:16,loops:1});
  assert.equal(sessionPlan(90,1).duration,300);
  assert.equal(sessionPlan(90,12).duration,600);
  for (const minutes of [5,6,7,8,9,10]) for (const tempo of [40,73,80,119,160]) {
    const {beats,loops,duration}=sessionPlan(tempo,minutes);
    const timeline=timingTargets(steady,tempo,loops);
    assert.equal(timeline.length,minutes*tempo);
    assert.equal(beats,minutes*tempo);
    assert.equal(duration,minutes*60);
    assert.ok(timeline.at(-1).time<duration*1000);
    assert.ok(Math.abs(timeline.at(-1).time+60000/tempo-duration*1000)<1e-6);
  }
  assert.equal(clockText(600),"10:00");
  assert.equal(clockText(59.9),"1:00");
  assert.equal(clockText(.01),"0:01");
  assert.equal(clockText(-1),"0:00");
});

test("live combo uses the same early and late cutoffs as scoring",() => {
  const targets=timingTargets(steady,80,1);
  const hits=[{time:-55},{time:805},{time:1500}];
  const live=comboAt(targets,hits,1510);
  assert.equal(live.current,3);
  assert.equal(live.best,3);
  assert.equal(live.deadline,2305);
  assert.equal(comboAt(targets,hits,2305).current,3);
  assert.equal(comboAt(targets,hits,2306).current,0);
  assert.equal(comboAt(targets,[...hits,{time:2250}],2350).current,4);
  for(const offset of [-56,56]) {
    const run=comboAt(targets,[...hits,{time:2250+offset},{time:3000}],3010);
    assert.deepEqual([run.current,run.best,run.perfect],[1,3,4]);
  }
});

test("missed, duplicate and extra strokes break runs without double counting", () => {
  const targets=timingTargets(steady,80,1);
  const first=taps().slice(0,5);
  const rest=taps().slice(5);
  for(const extra of [{time:3000},{time:3250},{time:3690}]) {
    const run=comboAt(targets,[...first,extra,...rest]);
    assert.deepEqual([run.best,run.current,run.perfect],[11,11,16]);
  }
  const missed=comboAt(targets,[...first,...rest.slice(1)]);
  assert.deepEqual([missed.best,missed.current,missed.perfect],[10,10,15]);
  const trailing=comboAt(targets,[...taps(),{time:11800}]);
  assert.equal(trailing.current,0);
  assert.equal(trailing.best,16);
  assert.equal(comboAt(targets,[]).best,0);
});

test("combo continues through repeats and scales to a full ten minutes at 160 BPM",async () => {
  const dense={level:4,notes:Array.from({length:64},(_,i)=>({beat:i/4,hand:i%2?"L":"R"}))};
  const {loops}=sessionPlan(160,10);
  const timeline=timingTargets(dense,160,loops);
  const hits=timeline.map(({time,hand})=>({time,hand}));
  assert.equal(timeline.length,maxNotes);
  assert.equal(timeline.length,6400);
  assert.equal(comboAt(timeline,hits).best,6400);
  assert.equal(comboAt(timeline,hits.slice(0,65),6000).current,65);
  assert.ok(timeline[1].tolerance<55);
  const metrics=measure(dense,160,loops,hits,"mic");
  assert.equal(metrics.landed,6400);
  assert.equal(timingScore(metrics),100);
  assert.equal((await mockRoute().send(metrics)).code,200);
  assert.equal(parseTake({...metrics,expected:6401}),null);
  assert.equal(parseTake({...metrics,combo:6400}),null);
});
