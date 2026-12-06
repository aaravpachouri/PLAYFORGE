// PLAYFORGE Doubles Draw Maker — core generator.
// Pure JS, no dependencies. Runs in the browser (ES module) and in Node (tests).
//
// What it guarantees (these are hard guarantees, checked before a draw is shown):
//   - exact per-player match counts (6 players x 12 matches = 8 each;
//     5 players x 12 matches = 9 or 10 each)
//   - every rule the organiser set is respected, or the draw is refused with a
//     plain-language reason
// What it optimises (soft goals, best effort):
//   - balanced teams by player level (no strong pair vs new pair steamrolls)
//   - newer players get matches alongside stronger partners
//   - partnerships and matchups vary across the session

export class DrawError extends Error {}

// Deterministic RNG so draws are reproducible in tests and shareable.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const pairKey = (i, j) => (i < j ? i * 1000 + j : j * 1000 + i);
const foursomeKey = (four) => four.slice().sort((a, b) => a - b).join('.');

// ---- rule normalisation ------------------------------------------------
// rules: array of
//   { type: 'never-pair', a, b }
//   { type: 'only-pair-against', a, b, c, d }  // a&b may partner ONLY vs c&d
//   { type: 'max-consecutive', n }             // break after n straight matches
export function normaliseRules(rules) {
  const neverPairs = new Set();
  const onlyPairAgainst = new Map(); // pairKey -> Set of allowed opponent pairKeys
  let maxConsecutive = null;
  for (const r of rules || []) {
    if (r.type === 'never-pair') {
      if (r.a === r.b) throw new DrawError('A never-pair rule needs two different players.');
      neverPairs.add(pairKey(r.a, r.b));
    } else if (r.type === 'only-pair-against') {
      const ids = [r.a, r.b, r.c, r.d];
      if (new Set(ids).size !== 4) {
        throw new DrawError('An "only pair against" rule needs four different players.');
      }
      const k = pairKey(r.a, r.b);
      if (!onlyPairAgainst.has(k)) onlyPairAgainst.set(k, new Set());
      onlyPairAgainst.get(k).add(pairKey(r.c, r.d));
    } else if (r.type === 'max-consecutive') {
      maxConsecutive = Math.max(1, r.n | 0);
    } else {
      throw new DrawError(`Unknown rule type: ${r.type}`);
    }
  }
  for (const k of neverPairs) {
    if (onlyPairAgainst.has(k)) {
      throw new DrawError('The same pair cannot both "never pair up" and "only pair against" someone.');
    }
  }
  return { neverPairs, onlyPairAgainst, maxConsecutive };
}

// The three ways to split 4 players (w,x,y,z) into two teams of two.
const SPLITS = [
  [[0, 1], [2, 3]],
  [[0, 2], [1, 3]],
  [[0, 3], [1, 2]],
];

function splitViolatesRules(four, split, norm) {
  const [t1, t2] = split;
  const p1 = pairKey(four[t1[0]], four[t1[1]]);
  const p2 = pairKey(four[t2[0]], four[t2[1]]);
  if (norm.neverPairs.has(p1) || norm.neverPairs.has(p2)) return true;
  const o1 = norm.onlyPairAgainst.get(p1);
  if (o1 && !o1.has(p2)) return true;
  const o2 = norm.onlyPairAgainst.get(p2);
  if (o2 && !o2.has(p1)) return true;
  return false;
}

// ---- play-count targets -------------------------------------------------
export function playTargets(nPlayers, nMatches, rng) {
  const total = 4 * nMatches;
  const base = Math.floor(total / nPlayers);
  let rem = total - base * nPlayers;
  const targets = new Array(nPlayers).fill(base);
  for (const i of shuffle([...Array(nPlayers).keys()], rng)) {
    if (rem <= 0) break;
    targets[i] += 1;
    rem -= 1;
  }
  return targets;
}

// ---- schedule search ----------------------------------------------------
// Randomised backtracking over rounds. Each round: choose who sits (fixed sit
// counts, forced breaks), then choose the fairest legal team split.
function search(players, nMatches, rules, norm, rng, nodeBudget) {
  const n = players.length;
  const sitPerRound = n - 4;
  const targets = playTargets(n, nMatches, rng);
  const sitsLeft = targets.map((t) => nMatches - t);
  const runLen = new Array(n).fill(0);
  const maxRun = sitPerRound > 0 ? norm.maxConsecutive : null;
  const rounds = [];
  const pairCount = new Map();
  const matchupCount = new Map();
  const foursomeCount = new Map();
  let nodes = 0;
  let softScore = 0;

  function roundScore(four, split) {
    const [t1, t2] = split;
    const A = [four[t1[0]], four[t1[1]]];
    const B = [four[t2[0]], four[t2[1]]];
    const strA = players[A[0]].level + players[A[1]].level;
    const strB = players[B[0]].level + players[B[1]].level;
    let s = -Math.abs(strA - strB) * 2; // team balance first
    // new players alongside strong partners
    for (const [p, q] of [[A[0], A[1]], [B[0], B[1]]]) {
      const lo = players[p].level <= players[q].level ? p : q;
      const hi = lo === p ? q : p;
      s += (players[hi].level - players[lo].level) * 0.6;
    }
    // variety
    const ka = pairKey(...A), kb = pairKey(...B);
    const mk = Math.min(ka, kb) * 1e6 + Math.max(ka, kb);
    s -= (matchupCount.get(mk) || 0) * 6;
    s -= (pairCount.get(ka) || 0) * 1.5;
    s -= (pairCount.get(kb) || 0) * 1.5;
    s -= (foursomeCount.get(foursomeKey(four)) || 0) * 2;
    s += rng() * 0.5; // tie-break jitter
    return s;
  }

  function applySplit(four, split, sign) {
    const [t1, t2] = split;
    const A = [four[t1[0]], four[t1[1]]];
    const B = [four[t2[0]], four[t2[1]]];
    const ka = pairKey(...A), kb = pairKey(...B);
    const mk = Math.min(ka, kb) * 1e6 + Math.max(ka, kb);
    matchupCount.set(mk, (matchupCount.get(mk) || 0) + sign);
    pairCount.set(ka, (pairCount.get(ka) || 0) + sign);
    pairCount.set(kb, (pairCount.get(kb) || 0) + sign);
    const fk = foursomeKey(four);
    foursomeCount.set(fk, (foursomeCount.get(fk) || 0) + sign);
  }

  function rec(r) {
    if (++nodes > nodeBudget) return false;
    if (r === nMatches) return true;
    const roundsLeftAfter = nMatches - r - 1;
    const forced = [];
    if (maxRun != null) {
      for (let i = 0; i < n; i++) if (runLen[i] >= maxRun) forced.push(i);
    }
    for (let i = 0; i < n; i++) {
      if (sitsLeft[i] > roundsLeftAfter + 1 && !forced.includes(i)) forced.push(i);
    }
    if (forced.length > sitPerRound) return false;

    // candidate sit sets: forced + random others, a few shuffled tries
    const others = shuffle(
      [...Array(n).keys()].filter((i) => !forced.includes(i) && sitsLeft[i] > 0),
      rng
    );
    const tries = [];
    const need = sitPerRound - forced.length;
    if (need <= others.length) {
      // first try: those with the most sits left; then random tries
      const byMost = others.slice().sort((a, b) => sitsLeft[b] - sitsLeft[a]);
      tries.push(byMost.slice(0, need));
      for (let t = 0; t < 12; t++) tries.push(shuffle(others, rng).slice(0, need));
    }
    for (const extra of tries) {
      const sitters = forced.concat(extra);
      if (sitters.length !== sitPerRound) continue;
      if (sitters.some((i) => sitsLeft[i] <= 0)) continue;
      const four = [...Array(n).keys()].filter((i) => !sitters.includes(i));
      // feasible lookahead: non-sitters must still be able to place their sits
      let ok = true;
      for (const i of four) if (sitsLeft[i] > roundsLeftAfter) { ok = false; break; }
      if (!ok) continue;

      // pick the best legal split
      let best = null, bestS = -Infinity;
      for (const split of SPLITS) {
        if (splitViolatesRules(four, split, norm)) continue;
        const s = roundScore(four, split);
        if (s > bestS) { bestS = s; best = split; }
      }
      if (!best) continue;

      // commit
      const savedRuns = sitters.map((i) => runLen[i]);
      for (const i of sitters) { sitsLeft[i]--; runLen[i] = 0; }
      for (const i of four) runLen[i]++;
      applySplit(four, best, +1);
      softScore += bestS;
      rounds.push({ four, split: best, sitters });
      if (rec(r + 1)) return true;
      rounds.pop();
      softScore -= bestS;
      applySplit(four, best, -1);
      for (const i of four) runLen[i]--;
      sitters.forEach((i, idx) => { sitsLeft[i]++; runLen[i] = savedRuns[idx]; });
    }
    return false;
  }

  if (!rec(0)) return null;
  return { rounds, targets, softScore };
}

// ---- public API ---------------------------------------------------------
// players: [{ name, level }]  level 1-10 (higher = stronger)
// options: { matches = 12, rules = [], seed, restarts = 250 }
export function generateDraw(players, options = {}) {
  const n = players.length;
  const nMatches = options.matches ?? 12;
  if (n < 4) throw new DrawError('Doubles needs at least 4 players.');
  if (n > 10) throw new DrawError('This draw maker handles up to 10 players on a court.');
  if (nMatches < 1 || nMatches > 12) throw new DrawError('Matches per session must be between 1 and 12.');
  const norm = normaliseRules(options.rules || []);
  if (n === 4 && norm.maxConsecutive != null) {
    throw new DrawError('With exactly 4 players nobody can sit out, so a break rule cannot apply. Remove it or add players.');
  }
  for (const r of options.rules || []) {
    for (const k of ['a', 'b', 'c', 'd']) {
      if (r[k] != null && (r[k] < 0 || r[k] >= n)) throw new DrawError('A rule names a player who is not in the lineup.');
    }
  }

  // Break-rule feasibility: a player who plays p matches with runs of at most k
  // needs at least ceil(p/k) - 1 sit-out rounds. If the session cannot provide
  // that many sit-outs, no draw exists; say so and name the tightest workable
  // break rule instead of silently relaxing their rule.
  if (norm.maxConsecutive != null && n > 4) {
    const k = norm.maxConsecutive;
    const total = 4 * nMatches;
    const base = Math.floor(total / n);
    const rem = total - base * n;
    const minSitsNeeded = (p) => Math.max(0, Math.ceil(p / k) - 1);
    const needed = rem * minSitsNeeded(base + 1) + (n - rem) * minSitsNeeded(base);
    const available = (n - 4) * nMatches;
    if (needed > available) {
      let k2 = k;
      while (k2 < nMatches) {
        k2++;
        const need2 = rem * Math.max(0, Math.ceil((base + 1) / k2) - 1) + (n - rem) * Math.max(0, Math.ceil(base / k2) - 1);
        if (need2 <= available) break;
      }
      throw new DrawError(
        `With ${n} players each playing ${base}${rem ? `-${base + 1}` : ''} of ${nMatches} matches, a break after every ${k} matches is impossible: there are not enough sit-out rounds to go around. The tightest break rule that can work for this session is a break after ${k2} matches.`
      );
    }
  }

  const restarts = options.restarts ?? 250;
  const baseSeed = options.seed ?? Math.floor(Math.random() * 2 ** 31);
  let best = null;
  for (let attempt = 0; attempt < restarts; attempt++) {
    const rng = mulberry32(baseSeed + attempt * 7919);
    const got = search(players, nMatches, options.rules || [], norm, rng, 20000);
    if (got && (!best || got.softScore > best.softScore)) best = got;
  }
  if (!best) {
    throw new DrawError(
      'No draw can satisfy all of these rules together. Try removing or softening one rule.'
    );
  }

  const matches = best.rounds.map(({ four, split }, idx) => {
    const [t1, t2] = split;
    return {
      n: idx + 1,
      teamA: [four[t1[0]], four[t1[1]]],
      teamB: [four[t2[0]], four[t2[1]]],
    };
  });
  const counts = new Array(n).fill(0);
  for (const m of matches) for (const i of [...m.teamA, ...m.teamB]) counts[i]++;
  return { matches, counts, targets: best.targets, players };
}

// ---- validation ---------------------------------------------------------
// Returns a list of human-readable violations; empty list means the draw is
// fully valid. Used by tests and by the UI's "all rules hold" check.
export function validateDraw(draw, rules) {
  const problems = [];
  const { matches, counts, targets, players } = draw;
  const norm = normaliseRules(rules || []);
  const n = players.length;

  counts.forEach((c, i) => {
    if (c !== targets[i]) {
      problems.push(`${players[i].name} plays ${c} matches but should play ${targets[i]}.`);
    }
  });
  const minT = Math.min(...targets), maxT = Math.max(...targets);
  if (maxT - minT > 1) problems.push('Match counts are not balanced across players.');

  matches.forEach((m, idx) => {
    const four = [...m.teamA, ...m.teamB];
    if (new Set(four).size !== 4) problems.push(`Match ${idx + 1} does not have 4 distinct players.`);
    const pA = pairKey(...m.teamA), pB = pairKey(...m.teamB);
    if (norm.neverPairs.has(pA) || norm.neverPairs.has(pB)) {
      problems.push(`Match ${idx + 1} pairs two players who may never pair up.`);
    }
    const oA = norm.onlyPairAgainst.get(pA);
    if (oA && !oA.has(pB)) problems.push(`Match ${idx + 1} breaks an "only pair against" rule.`);
    const oB = norm.onlyPairAgainst.get(pB);
    if (oB && !oB.has(pA)) problems.push(`Match ${idx + 1} breaks an "only pair against" rule.`);
  });

  if (norm.maxConsecutive != null && n > 4) {
    const run = new Array(n).fill(0);
    matches.forEach((m, idx) => {
      const playing = new Set([...m.teamA, ...m.teamB]);
      for (let i = 0; i < n; i++) {
        if (playing.has(i)) {
          run[i]++;
          if (run[i] > norm.maxConsecutive) {
            problems.push(`${players[i].name} plays ${run[i]} matches in a row at match ${idx + 1} (rule: break after ${norm.maxConsecutive}).`);
          }
        } else run[i] = 0;
      }
    });
  }
  return problems;
}

// ---- WhatsApp formatting -------------------------------------------------
export function formatForWhatsApp(draw, title = 'Doubles Draw') {
  const { matches, counts, players } = draw;
  const name = (i) => players[i].name;
  const lines = [`*${title} — ${matches.length} matches*`, ''];
  for (const m of matches) {
    lines.push(`${m.n}. ${name(m.teamA[0])} & ${name(m.teamA[1])}  vs  ${name(m.teamB[0])} & ${name(m.teamB[1])}`);
  }
  lines.push('');
  lines.push('Matches each: ' + players.map((p, i) => `${p.name} ${counts[i]}`).join(' · '));
  return lines.join('\n');
}
