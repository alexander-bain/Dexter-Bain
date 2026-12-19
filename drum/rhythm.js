// Each beat is a group of equal-length strokes on one drum.
export const levels = [
  { name: "Quarter notes", title: "Steady Hands", tip: "Play one hit per beat. Follow the R and L marks.", bpm: 80 },
  { name: "Eighth notes", title: "Double Time", tip: "Fit two even hits into each pair of joined notes.", bpm: 72 },
  { name: "Triplets", title: "Triple Threat", tip: "Space three hits evenly under each 3.", bpm: 68 },
  { name: "Sixteenth notes", title: "Quick Sticks", tip: "Fit four even hits under each double beam.", bpm: 64 },
  { name: "Mixed rhythms", title: "Switch It Up", tip: "Change your subdivision while the beat stays steady.", bpm: 76 }
];

export const counts = ["", "1", "1 &", "1 trip let", "1 e & a"];
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function generate(level, previous, random = Math.random) {
  const groups = Array(16).fill(1);
  const choices = ["RL", "LR", "RRLL", "LLRR", "RLRRLRLL", "LRLLRLRR"];
  const choose = list => list[Math.floor(random() * list.length)];
  let sticking = previous?.level === level ? choose(choices.slice(0, level === 1 ? 4 : 6)) : "RL";
  if (level > 1) {
    for (let bar = 0; bar < 4; bar++) {
      const featured = level === 5 ? bar + 1 : level;
      const start = bar * 4;
      for (let i = start; i < start + 4; i++) {
        groups[i] = choose(level === 5 ? [1,2,3,4] : [1,1,2,featured]);
      }
      groups[start + Math.floor(random() * 4)] = featured;
    }
  }
  // A new exercise must differ even when the randomizer repeats.
  if (previous && groups.join() === previous.groups.join() && sticking === previous.sticking) {
    sticking = sticking === "RL" ? "LR" : "RL";
  }
  let i = 0;
  const notes = groups.flatMap((n, beat) => Array.from({length:n}, (_, part) => ({
    beat: beat + part / n, hand: sticking[i++ % sticking.length], part, n
  })));
  return { level, groups, sticking, notes };
}

// Dates are local practice days. Convert the year/month/day only to a day ordinal
// so the spring and fall time changes don't break a streak.
export function dayId(date = new Date()) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

export function streaks(days, today = dayId()) {
  const sorted = [...new Set(days)].filter(d => Number.isInteger(d) && d <= today).sort((a,b) => a-b);
  let best = 0, run = 0, last;
  for (const d of sorted) {
    run = d === last + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    last = d;
  }
  return { current: last >= today - 1 ? run : 0, best };
}

// Hits and targets share one audio clock. Match the closest pairs first,
// so an extra stroke cannot steal a later note or earn double credit.
export function measure(exercise, bpm, loops, hits, mode) {
  const beatMs = 60000 / bpm;
  const targets = Array.from({length: loops}, (_, loop) => exercise.notes.map(note => ({
    ...note, time: (loop * 16 + note.beat) * beatMs
  }))).flat();
  const candidates = [];
  targets.forEach((note, i) => {
    const gap = Math.min(note.time - (targets[i-1]?.time ?? -beatMs),
      (targets[i+1]?.time ?? loops*16*beatMs) - note.time);
    const window = Math.min(190, gap * .48);
    hits.forEach(({time}, j) => {
      const distance = Math.abs(time - note.time);
      if (distance <= window) candidates.push({ i, j, distance, window });
    });
  });
  const used = new Set();
  const matched = new Set();
  let early = 0, late = 0, wrongHand = 0, precision = 0, totalOffset = 0;
  for (const { i, j, distance, window } of candidates.sort((a,b) => a.distance-b.distance)) {
    if (matched.has(i) || used.has(j)) continue;
    matched.add(i);
    used.add(j);
    const delta = hits[j].time - targets[i].time;
    const tolerance = Math.min(55, window * .56);
    if (delta < -tolerance) early++;
    if (delta > tolerance) late++;
    if (mode === "pads" && hits[j].hand !== targets[i].hand) wrongHand++;
    totalOffset += distance;
    precision += 1 - Math.max(0, distance - tolerance * .6) / (window - tolerance * .6);
  }
  const landed = matched.size;
  const expected = targets.length;
  const extra = hits.length - landed;
  return {
    level: exercise.level, bpm, mode, expected, landed, extra, early, late, wrongHand,
    meanErrorMs: landed ? Math.round(totalOffset / landed) : null,
    precision: landed ? Math.round(100 * precision / landed) : 0
  };
}

export function timingScore(m) {
  const earned = m.landed * (.55 + .45 * m.precision / 100);
  const perfect = m.landed === m.expected && m.extra === 0 && m.precision === 100;
  return clamp(Math.round(100 * earned / (m.expected + m.extra * .7)), 1, perfect ? 100 : 99);
}

export function upgradeScores(saved) {
  if (saved.scale !== 100) {
    for (const row of saved.history) row.score = clamp(row.score * 10, 1, 100);
    saved.scale = 100;
  }
  return saved;
}

export function tipFor(m) {
  if (m.extra > m.expected * .18) return "Let each beat finish before the next hit. Try the slower preview.";
  if (m.landed < m.expected * .75) return "Drop the tempo by 10 BPM and count each beat out loud.";
  if (m.wrongHand > m.expected * .1) return "Practice the R and L pattern slowly before turning up the tempo.";
  if (m.late > m.early + 1) return "Some hits came late. Lift the stick a little earlier on the next round.";
  if (m.early > m.late + 1) return "Some hits came early. Wait for the click before you strike.";
  if (timingScore(m) >= 90) return "Your timing was steady. Try a fresh pattern at the same pace.";
  return "Keep your stick heights even and count along with the beat.";
}

// Moving up requires two strong takes at the current level. A single rough
// attempt can lower the suggested tempo without changing the level.
export function assess(history) {
  if (!history.length) return { level: 1, bpm: levels[0].bpm, advice: "Play a session to find your starting level." };
  const [last, prior] = history;
  const { level, bpm } = last.metrics;
  const same = prior?.metrics.level === level;
  const strong = session => session.score >= 80 && session.metrics.bpm >= levels[level-1].bpm - 5
    && session.metrics.wrongHand <= session.metrics.expected * .2;
  if (same && strong(last) && strong(prior) && level < levels.length) {
    return { level: level + 1, bpm: levels[level].bpm, advice: "Two strong sessions in a row. Try " + levels[level].name.toLowerCase() + " next." };
  }
  if (level > 1 && same && last.score <= 50 && prior.score <= 50) {
    return {level: level - 1, bpm: Math.min(bpm, levels[level-2].bpm), advice: "Take one level back and focus on even spacing."};
  }
  const nextTempo = clamp(bpm + (last.score <= 50 ? -10 : last.score >= 80 ? 5 : 0), 40, 160);
  return {level, bpm: nextTempo, advice: last.score >= 80 && level < levels.length && last.metrics.wrongHand <= last.metrics.expected * .2
    ? "Aim for two scores of 80 or better at " + (levels[level-1].bpm - 5) + " BPM or faster to move up."
    : tipFor(last.metrics)};
}
