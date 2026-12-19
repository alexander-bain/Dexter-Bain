import { timingScore, maxHits, maxNotes } from "./drum/rhythm.js";

const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const fields = ["level","bpm","mode","expected","landed","extra","early","late","wrongHand","meanErrorMs","precision"];

// Only aggregate performance numbers go to the shared server-side client.
export function parseTake(body) {
  if (!body || typeof body !== "object" || Array.isArray(body) ||
    Object.keys(body).some(k => !fields.includes(k))) return null;
  const {level,bpm,mode,expected,landed,extra,early,late,wrongHand,meanErrorMs,precision} = body;
  if (!integer(level,1,5) || !integer(bpm,40,160) || !["pads","mic"].includes(mode) ||
      !integer(expected,16,maxNotes) || !integer(landed,0,expected) || !integer(extra,0,maxHits-landed) ||
      landed + extra < 1 || !integer(early,0,landed) || !integer(late,0,landed-early) ||
      !integer(wrongHand,0,mode === "mic" ? 0 : landed) ||
      !(landed ? integer(meanErrorMs,0,190) : meanErrorMs === null) ||
      !integer(precision,0,100)) return null;
  return {level,bpm,mode,expected,landed,extra,early,late,wrongHand,meanErrorMs,precision};
}

const rubric = `You are a friendly drum teacher. Rate this finished rhythm from 1 to 100.
Return only JSON {"score": integer, "tip": one short actionable sentence under 140 characters}.
Use the timing benchmark, adjusting by at most 3 points for timing consistency.
Perfect timing with all hits and no extras earns 100. No matched hits earns 1.
Expected is the note count, landed is the count within tolerance, early and late are subsets
of landed, precision is timing quality from 0 to 100. Score only timing and missing or extra hits.
Never judge or infer the instrument, tone, volume, hands or technique. Give one timing tip.`;

export function registerDrumRoutes(app, {
  openai, hasKey = () => Boolean(process.env.OPENAI_API_KEY), now = Date.now
} = {}) {
  const windows = new Map();
  // Let the first count-in wake a sleeping server without making a model call.
  app.get("/api/drum/status", (_req,res) => {
    res.set("Cache-Control","private, no-store");
    res.json({ready: Boolean(openai && hasKey()),scale:100,maxNotes});
  });
  app.post("/api/drum/score", async (req,res) => {
    res.set("Cache-Control","private, no-store");
    const origin = req.get("origin");
    if (origin && !/^https:\/\/(www\.)?dexterbain\.com$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return res.status(403).json({error:"Open Drumroom on DexterBain."});
    }
    const take = parseTake(req.body);
    if (!take) return res.status(400).json({error:"Invalid performance data."});
    if (!openai || !hasKey()) return res.status(503).json({error:"Coach unavailable."});
    const time = now();
    for (const [key, times] of windows) {
      if (time - times.at(-1) >= 3600000) windows.delete(key);
    }
    const recent = (windows.get(req.ip) || []).filter(t => time - t < 3600000);
    if (recent.length >= 80 || recent.filter(t => time - t < 60000).length >= 10 ||
      (windows.size >= 2000 && !windows.has(req.ip))) {
      return res.status(429).json({error:"Give the coach a moment."});
    }
    windows.set(req.ip, [...recent, time]);
    const benchmark = timingScore(take);
    const {expected,landed,extra,early,late,meanErrorMs,precision} = take;
    try {
      const result = await openai.chat.completions.create({
        model: process.env.MINIGAMES_RESULT_MODEL || "gpt-4o-mini",
        response_format: { type:"json_object" },
        max_completion_tokens: 120,
        temperature: 0,
        messages: [
          { role:"system", content:rubric },
          { role:"user", content:JSON.stringify({expected,landed,extra,early,late,meanErrorMs,precision,benchmark}) }
        ]
      }, { timeout: 10000, maxRetries: 0 });
      const { score, tip } = JSON.parse(result.choices[0].message.content);
      if (!integer(score,1,100) || Math.abs(score-benchmark)>3 ||
          typeof tip !== "string" || !tip.trim() || tip.length>220) {
        return res.status(502).json({error:"Invalid coaching response."});
      }
      const rating = !landed || benchmark === 100 ? benchmark : Math.min(score,99);
      return res.json({score:rating, scale:100, tip:tip.trim()});
    } catch {
      return res.status(503).json({error:"Coach unavailable."});
    }
  });
}
