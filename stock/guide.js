import { calls, mixes, payers } from "./guide-data.js";

const service = "https://dexter-bain.onrender.com/api/stock/guide/";
const colors = ["#16ac80","#5c8ff0","#ffb23f","#a984ea","#ea7173"];
const scenarios = [
  ["fall","All stocks fall 10%"],["rise","All stocks rise 10%"],
  ["one","One stock falls 20%"],["payout","Dividends paid"]
];

export function example(mix, scenario) {
  const stocks = mix.parts.filter(([name]) => name !== "Cash");
  const exposed = stocks.reduce((total,[,n]) => total+n,0);
  const [biggest,weight] = stocks.reduce((a,b) => a[1] >= b[1] ? a : b);
  const payout = stocks.reduce((sum,[name,n]) => sum + (payers.includes(name) ? n*2 : 0),0);
  // $100 makes each percent one dollar. All changes below are in cents.
  const change = {fall:-10*exposed,rise:10*exposed,one:-20*weight,payout:0}[scenario];
  const dividend = scenario === "payout" ? payout : 0;
  return { change, dividend, biggest, weight, exposed, cash: (100-exposed)*100+dividend,
    shares: exposed*100+change-dividend, total: 10000+change };
}

export function createGuide({ dialog, escapeHTML, money, replayDay }) {
  const memo = new Map(), pending = new Set();
  const get = id => memo.get(id)?.data;
  const byId = id => document.getElementById(id);
  let current = mixes[0], scene = "fall";

  async function load(id) {
    if (pending.has(id) || memo.get(id)?.until > Date.now()) return;
    pending.add(id);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(),80000);
    try {
      const res = await fetch(service + id + "?v=3", { signal:controller.signal, credentials:"omit", referrerPolicy:"no-referrer" });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (!data.ai) throw Error();
      if (id === "mixes") {
        if (!mixes.every(m => typeof data.explanations?.[m.id] === "string")) throw Error();
      } else {
        const seed = calls[id];
        if (seed.ai && data.date === seed.date) data.summary = seed.summary;
        if (data.company !== seed.company || typeof data.summary !== "string" || data.date < seed.date ||
          !/^\d{4}-\d{2}-\d{2}$/.test(data.date) || !/^Q[1-4] 20\d\d$/.test(data.period) ||
          !/^https:\/\/www\.fool\.com\/earnings\/call-transcripts\/20\d\d\/\d\d\/\d\d\/[a-z0-9-]+\/$/.test(data.url) ||
          !data.url.includes("-"+id.toLowerCase()+"-")) throw Error();
      }
      memo.set(id,{ data, until:Date.now()+3600000 });
      const target = byId("callBrief");
      if (id === "mixes") updateExplanation();
      else if (target?.dataset.symbol === id && !replayDay()) target.innerHTML = brief(id);
    } catch {
      memo.set(id,{ data:get(id), until:Date.now()+300000 });
    } finally {
      clearTimeout(timer);
      pending.delete(id);
    }
  }

  function brief(s) {
    if (!calls[s]) return '<h2>Inside '+s+'</h2><p>This is a fund that holds shares in many companies. Each company has its own earnings call. The fund doesn’t have one of its own.</p>';
    const day = replayDay();
    const call = (!day && get(s)) || calls[s];
    if (day && day <= call.date) return '<h2>'+s+' earnings call</h2><p>No earlier call is saved for this replay day.</p>';
    const date = new Date(call.date+"T12:00:00Z").toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"UTC"});
    const label = call.ai ? "OpenAI summary" : "Saved recap";
    return '<div class="between briefHeading"><h2>'+s+' earnings call</h2><time datetime="'+call.date+'">'+date+'</time></div>'+
      '<p>'+escapeHTML(call.summary)+'</p>'+
      '<div class="between briefFoot"><a href="'+escapeHTML(call.url)+'" target="_blank" rel="noopener noreferrer">Read the call transcript ↗</a>'+
      '<span class="tiny muted">'+label+' · The Motley Fool</span></div>';
  }
  function callCard(s) {
    return '<section id="callBrief" data-symbol="'+s+'" class="panel callBrief">'+brief(s)+'</section>';
  }
  function watch(s) {
    if (Object.hasOwn(calls,s) && !replayDay() && !document.hidden) load(s);
  }
  function shortcut() {
    return '<button class="mixLink panel" data-act="mixes"><span class="mixBadge" aria-hidden="true"></span>'+
      '<span class="grow"><b>Practice mixes</b><small>5 ways to split $100</small></span><span class="mixGo" aria-hidden="true">→</span></button>';
  }
  function explanation() {
    const model = get("mixes")?.explanations?.[current.id];
    return escapeHTML(model || current.why) + (model ? ' <small>· OpenAI</small>' : '');
  }
  function updateExplanation() {
    const node = byId("mixWhy");
    if (node) node.innerHTML = explanation();
  }
  function result() {
    const r = example(current,scene);
    const paying = current.parts.filter(([name])=>payers.includes(name)).map(([name])=>name);
    const context = scene === "payout" ?
      (r.dividend ? "In this example, "+new Intl.ListFormat("en-US").format(paying) +
        " "+(paying.length===1?"pays":"pay")+" 2% in cash. Share values fall by the same amount. Companies can skip payments." : "None of these companies pays a dividend in this example.") :
      scene === "one" ? "Only "+r.biggest+" falls. It started at "+money(r.weight)+" of the $100." :
      money(r.exposed)+" started in stocks. "+(r.exposed===100?"The whole $100 moves with prices.":"The cash stays the same.");
    const delta = scene === "payout" ? money(r.dividend/100)+" paid in cash" :
      (r.change > 0 ? "+" : "−")+money(Math.abs(r.change)/100);
    return '<div class="between"><span><small>From $100</small><strong class="num">'+money(r.total/100)+'</strong></span>'+
      '<b class="num '+(r.change<0?"down":"up")+'">'+delta+'</b></div><p>'+escapeHTML(context)+'</p>'+
      '<div class="tiny muted num">'+money(r.cash/100)+' cash + '+money(r.shares/100)+' in stocks</div>';
  }
  function mixBody() {
    let start=0;
    const stops = current.parts.map(([,n],i) => colors[i]+' '+start+'% '+(start+=n)+'%');
    return '<div class="between mixHeading"><h3>'+current.name+'</h3><span class="mixRisk">'+current.risk+'</span></div>'+
      '<div class="mixWeights"><div class="mixDonut" style="background:conic-gradient('+stops.join(",")+')" aria-hidden="true"><span>$100</span></div>'+
      '<ul>'+current.parts.map(([name,n],i) => '<li><i style="background:'+colors[i]+'"></i><span class="grow">'+escapeHTML(name)+'</span><b class="num">'+n+'%</b></li>').join('')+'</ul></div>'+
      '<p class="sm" id="mixWhy">'+explanation()+'</p>';
  }
  function open() {
    dialog("Practice mixes",
      '<p class="sm muted">Try $100 with fictional companies. Each percent is $1. Your game balance stays the same.</p>'+
      '<div class="mixOptions" role="group" aria-label="Practice mix">'+mixes.map(m => '<button class="pill" data-act="mixChoice" data-s="'+m.id+'" aria-pressed="'+(m===current)+'">'+m.name+'</button>').join('')+'</div>'+
      '<section id="mixBody">'+mixBody()+'</section><div class="divider"></div>'+
      '<h3>What if this happened in three days?</h3>'+
      '<div class="mixOptions" role="group" aria-label="What happens to prices">'+scenarios.map(([k,v])=>'<button class="pill" data-act="mixScene" data-s="'+k+'" aria-pressed="'+(scene===k)+'">'+v+'</button>').join('')+'</div>'+
      '<section id="mixOutcome" aria-live="polite">'+result()+'</section>'+
      '<p class="tiny muted mixNote">These are examples. Even a mix of stocks can lose money in a few days. <a href="https://www.investor.gov/additional-resources/general-resources/publications-research/info-sheets/beginners-guide-asset" target="_blank" rel="noopener noreferrer">How risk works ↗</a></p>',true);
    load("mixes");
  }
  function select(action,id) {
    if (action==="mixChoice") {
      current=mixes.find(m=>m.id===id) || current;
      byId("mixBody").innerHTML=mixBody();
    } else if (scenarios.some(([k])=>k===id)) scene=id;
    document.querySelectorAll('[data-act="'+action+'"]').forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.s===id)));
    byId("mixOutcome").innerHTML=result();
  }
  return { callCard, watch, shortcut, open, select };
}
