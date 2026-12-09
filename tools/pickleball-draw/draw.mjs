// PLAYFORGE Doubles Draw Maker — core generator.
// Pure JS, no dependencies. Runs in the browser (ES module) and in Node (tests).
//
// What it guarantees (these are hard guarantees, checked before a draw is shown):
//   - exact per-player match counts (6 players x 12 matches = 8 each;
//     5 players x 12 matches = 9 or 10 each)
//   - every rule the organiser set is respected, or the draw is refused with a
//     plain-language reason
//   - (built in, hard) a pair of two strong players never plays a pair of two
//     new players: Anne's "unfair draw" rule. Strong players MAY partner each
//     other (her own example rule has John and Mark pairing against Paul and Ravi).
// What it optimises (soft goals, best effort):
//   - balanced teams by player level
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
//   { type: 'never-oppose', a, b }             // a and b never face each other
//   { type: 'max-consecutive', n }             // break after n straight matches
export function normaliseRules(rules) {
  const neverPairs = new Set();
  const neverOppose = new Set();
  const onlyPairAgainst = new Map(); // pairKey -> Set of allowed opponent pairKeys
  let maxConsecutive = null;
  for (const r of rules || []) {
    if (r.type === 'never-pair') {
      if (r.a === r.b) throw new DrawError('A never-pair rule needs two different players.');
      neverPairs.add(pairKey(r.a, r.b));
    } else if (r.type === 'never-oppose') {
      if (r.a === r.b) throw new DrawError('A never-oppose rule needs two different players.');
      neverOppose.add(pairKey(r.a, r.b));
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
  return { neverPairs, neverOppose, onlyPairAgainst, maxConsecutive };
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
  if (norm.neverOppose.size) {
    for (const x of [four[t1[0]], four[t1[1]]]) {
      for (const y of [four[t2[0]], four[t2[1]]]) if (norm.neverOppose.has(pairKey(x, y))) return true;
    }
  }
  if (norm.strong) {
    const kind = (t) => {
      const a = four[t[0]], b = four[t[1]];
      return norm.strong[a] && norm.strong[b] ? 'S' : norm.fresh[a] && norm.fresh[b] ? 'N' : '';
    };
    const k1 = kind(t1), k2 = kind(t2);
    if ((k1 === 'S' && k2 === 'N') || (k1 === 'N' && k2 === 'S')) return true;
  }
  const o1 = norm.onlyPairAgainst.get(p1);
  if (o1 && !o1.has(p2)) return true;
  const o2 = norm.onlyPairAgainst.get(p2);
  if (o2 && !o2.has(p1)) return true;
  return false;
}

// ---- play-count targets -------------------------------------------------
export function playTargets(nPlayers, nMatches, rng, levels) {
  const total = 4 * nMatches;
  const base = Math.floor(total / nPlayers);
  let rem = total - base * nPlayers;
  const targets = new Array(nPlayers).fill(base);
  let order = shuffle([...Array(nPlayers).keys()], rng);
  // when counts cannot be equal, the extra matches go to the newest players first
  if (levels) order = order.sort((a, b) => levels[a] - levels[b]);
  for (const i of order) {
    if (rem <= 0) break;
    targets[i] += 1;
    rem -= 1;
  }
  return targets;
}

// ---- schedule search ----------------------------------------------------
// Randomised backtracking over rounds. Each round: choose who sits (fixed sit
// counts, forced breaks), then choose the fairest legal team split.
function search(players, nMatches, rules, norm, rng, nodeBudget, extrasToStrong = false) {
  const n = players.length;
  const sitPerRound = n - 4;
  const targets = playTargets(n, nMatches, rng, players.map((p) => (extrasToStrong ? -p.level : p.level)));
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

  // True when this exact match (same two teams) is already in the draw.
  function matchupRepeated(four, split) {
    const [t1, t2] = split;
    const ka = pairKey(four[t1[0]], four[t1[1]]), kb = pairKey(four[t2[0]], four[t2[1]]);
    return (matchupCount.get(Math.min(ka, kb) * 1e6 + Math.max(ka, kb)) || 0) > 0;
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
      // preferBreaks: sit the players who have played the most matches in a row
      // first, so breaks are spread out instead of bunched up.
      const byMost = others.slice().sort((a, b) =>
        norm.preferBreaks && runLen[b] !== runLen[a] ? runLen[b] - runLen[a] : sitsLeft[b] - sitsLeft[a]);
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
        if (norm.noRepeats && matchupRepeated(four, split)) continue;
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


// ---- failure diagnosis ---------------------------------------------------
// When the search cannot produce a draw, the organiser deserves better than
// "it didn't work". explainFailure looks for the actual clash: first with
// exact arithmetic (provable impossibilities), then by building real draws
// with one rule softened or removed (verified, never guessed). Every claim in
// the returned message is backed by one of those two.

// Why is this exact pairing (teamA vs teamB) forbidden, in plain words?
// Returns null when the pairing is legal.
function forbiddenMatchReason(teamA, teamB, norm, players) {
  const nm = (i) => players[i].name;
  if (norm.neverPairs.has(pairKey(teamA[0], teamA[1]))) {
    return `${nm(teamA[0])} and ${nm(teamA[1])} may never pair up`;
  }
  if (norm.neverPairs.has(pairKey(teamB[0], teamB[1]))) {
    return `${nm(teamB[0])} and ${nm(teamB[1])} may never pair up`;
  }
  for (const x of teamA) {
    for (const y of teamB) {
      if (norm.neverOppose.has(pairKey(x, y))) {
        return `${nm(x)} and ${nm(y)} may never play against each other`;
      }
    }
  }
  if (norm.strong) {
    const kind = (t) =>
      norm.strong[t[0]] && norm.strong[t[1]] ? 'S' : norm.fresh[t[0]] && norm.fresh[t[1]] ? 'N' : '';
    const k1 = kind(teamA), k2 = kind(teamB);
    if ((k1 === 'S' && k2 === 'N') || (k1 === 'N' && k2 === 'S')) {
      const s = k1 === 'S' ? teamA : teamB;
      const f = k1 === 'S' ? teamB : teamA;
      return `${nm(s[0])} and ${nm(s[1])} are both strong and ${nm(f[0])} and ${nm(f[1])} are both new, and the built-in rule says a strong pair never plays a new pair`;
    }
  }
  return null;
}

// A bounded attempt used only for diagnosis. Recursion-safe: diagnose: false
// means a failed attempt never triggers another round of diagnosis.
function tryQuickDraw(players, options, rules, timeMs) {
  if (timeMs <= 20) return null;
  try {
    const d = generateDraw(players, {
      ...options,
      rules,
      restarts: 40,
      timeMs,
      diagnose: false,
      skipUnique: true,
      seed: (options.seed ?? 1) * 31 + 17,
    });
    return validateDraw(d, rules).length === 0 ? d : null;
  } catch {
    return null;
  }
}

function explainFailure(players, options, norm) {
  const n = players.length;
  const nMatches = options.matches ?? 12;
  const rules = options.rules || [];
  const deadline = Date.now() + (options.diagnoseMs ?? 2500);
  const findings = [];

  // (a) A pair that may neither partner nor face each other can never share a
  // court. Each player sits out at most (nMatches - base) times, so any two
  // players are forced onto the same court at least 2*base - nMatches times.
  // When that number is positive, the clash is provable, not a guess.
  const base = Math.floor((4 * nMatches) / n);
  const minShared = 2 * base - nMatches;
  if (minShared > 0) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const k = pairKey(i, j);
        if (norm.neverPairs.has(k) && norm.neverOppose.has(k)) {
          findings.push(
            `${players[i].name} and ${players[j].name} may neither pair up nor play against each other, so they can never share a court. ` +
            `With ${n} players and ${nMatches} matches each player sits out at most ${nMatches - base} times, so ${players[i].name} and ${players[j].name} would be forced onto the same court at least ${minShared} time${minShared === 1 ? '' : 's'}. Remove one of those two rules.`
          );
        }
      }
    }
  }

  // (b) An "only pair against" rule whose every allowed matchup is itself
  // ruled out by another rule (or by the built-in strong/new rule).
  for (const [k, allowed] of norm.onlyPairAgainst) {
    const a = Math.floor(k / 1000), b = k % 1000;
    const blocks = [];
    for (const ok of allowed) {
      const c = Math.floor(ok / 1000), d = ok % 1000;
      const reason = forbiddenMatchReason([a, b], [c, d], norm, players);
      if (!reason) { blocks.length = 0; break; }
      blocks.push({ c, d, reason });
    }
    if (blocks.length) {
      const first = blocks[0];
      findings.push(
        `${players[a].name} and ${players[b].name} may only pair up against ${players[first.c].name} and ${players[first.d].name}, but that match is ruled out: ${first.reason}. Soften one of these two rules.`
      );
    }
  }
  if (findings.length) return findings.join(' ');

  // (c) A break rule the session cannot meet. Relaxing it one notch at a time
  // and building a real, validated draw tells the organiser exactly which
  // break rule does work. Only a produced, fully checked draw is claimed.
  if (norm.maxConsecutive != null && Date.now() < deadline) {
    const k = norm.maxConsecutive;
    for (let k2 = k + 1; k2 <= Math.min(k + 4, nMatches); k2++) {
      const relaxed = rules.map((r) => (r.type === 'max-consecutive' ? { ...r, n: k2 } : r));
      const d = tryQuickDraw(players, options, relaxed, Math.min(300, deadline - Date.now()));
      if (d) {
        findings.push(
          `No draw with a break after every ${k} match${k === 1 ? '' : 'es'} could be found for this session, even after many tries. ` +
          `A break after ${k2} matches does work (I built and checked a full draw with it). Try "break after ${k2} matches" instead.`
        );
        break;
      }
      if (Date.now() >= deadline) break;
    }
  }

  // (d) Which typed rules are part of the clash: removing any one of these
  // produced a full, validated draw, so each is genuinely load-bearing.
  if (!findings.length && rules.length && Date.now() < deadline) {
    const removable = [];
    for (let idx = 0; idx < rules.length; idx++) {
      if (Date.now() >= deadline) break;
      const without = rules.filter((_, j) => j !== idx);
      const d = tryQuickDraw(players, options, without, Math.min(300, deadline - Date.now()));
      if (d) removable.push(`"${describeRule(rules[idx], players)}"`);
    }
    if (removable.length) {
      findings.push(
        `No draw can satisfy all of these rules together. Removing any one of these makes a draw possible: ${removable.join('; ')}.`
      );
    }
  }

  if (findings.length) return findings.join(' ');

  // (e) Nothing provable found: at least name every rule in play.
  const extras = rules.map((r) => `"${describeRule(r, players)}"`);
  if (extras.length) {
    return `No draw can satisfy all of these rules together, including the built-in rule that a strong pair never plays a new pair. The rules in play are: ${extras.join('; ')}. Remove or soften one of them.`;
  }
  return 'No draw can keep every count exact while a strong pair never plays a new pair for this lineup. Try changing a strong/new marking or the number of matches.';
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

  // Quick impossibility checks, named in plain words.
  for (let i = 0; i < n; i++) {
    const partners = [...Array(n).keys()].filter((j) => j !== i && !norm.neverPairs.has(pairKey(i, j)));
    if (partners.length === 0) {
      throw new DrawError(`${players[i].name} is barred from pairing with everyone else, so ${players[i].name} can never play. Remove one of those rules.`);
    }
  }
  const names = new Set(players.map((p) => p.name.trim().toLowerCase()));
  if (names.size !== n) throw new DrawError('Two players have the same name. Give each player a different name so the draw is unambiguous.');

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

  // ---- built-in rule (Anne's own words): a strong pair never plays a new pair ----
  // "We can't have John and Mark partnering to play against Harsh and Rashmi,
  // because that would be an unfair draw." Hard rule, always on. The organiser
  // types nothing for it. Strong players may still partner each other.
  norm.preferBreaks = options.preferBreaks === true;
  const strongLevel = options.strongLevel ?? 6;
  const newLevel = options.newLevel ?? 4;
  norm.strong = players.map((p) => p.level >= strongLevel);
  norm.fresh = players.map((p) => p.level <= newLevel);
  const strongCount = norm.strong.filter(Boolean).length;
  const newCount = norm.fresh.filter(Boolean).length;

  const budgetMs = options.timeMs ?? 1200;
  const restarts = options.restarts ?? 250;
  const baseSeed = options.seed ?? Math.floor(Math.random() * 2 ** 31);
  // Every match should be unique (no two matches with the same teams). That is
  // tried first as a hard rule. Some lineups cannot do it (for example 3 strong
  // + 2 new players under the never-strong-vs-new rule has too few distinct
  // matches); then the draw is rebuilt with repeats kept as low as the search
  // can manage, and the page says so.
  let best = null;
  // Phases, in order: (1) unique, extra matches to the newest players (the
  // default); (2) unique, extra matches to the strongest instead, tried only
  // when the lineup splits the extras unevenly (5 players x 12 matches) because
  // some lineups have no unique draw when the new players get the extras (3
  // strong + 2 new: each strong player who sits 3 times needs 3 distinct
  // matches but has only 2 legal ones); (3) repeats kept as low as possible.
  const unevenExtras = (4 * nMatches) % n !== 0;
  const phases = options.skipUnique || !options.uniqueFirst
    ? [{ noRepeats: false, strong: false }]
    : [{ noRepeats: true, strong: false }, ...(unevenExtras ? [{ noRepeats: true, strong: true }] : []), { noRepeats: false, strong: false }];
  let extrasToStrong = false;
  for (const { noRepeats, strong } of phases) {
    norm.noRepeats = noRepeats;
    let lastGain = 0, failures = 0;
    const started = Date.now();
    const phaseBudget = noRepeats ? Math.floor(budgetMs * 0.3) : budgetMs;
    for (let attempt = 0; attempt < restarts; attempt++) {
      const rng = mulberry32(baseSeed + attempt * 7919);
      const got = search(players, nMatches, options.rules || [], norm, rng, noRepeats ? 6000 : 20000, strong);
      if (got) {
        if (!best || got.softScore > best.softScore) { best = got; lastGain = attempt; }
      } else failures++;
      if (best && attempt - lastGain >= 120) break;
      if (Date.now() - started > phaseBudget) break;
      if (!best && failures >= (noRepeats ? 8 : 25)) break;
    }
    if (best) { extrasToStrong = strong; break; }
  }
  norm.noRepeats = false;
  const uniqueFailed = options.uniqueFirst && !options.skipUnique && best && repeatedMatches({ matches: best.rounds.map(({ four, split }) => ({ teamA: [four[split[0][0]], four[split[0][1]]], teamB: [four[split[1][0]], four[split[1][1]]] })) }) > 0;
  if (!best) {
    throw new DrawError(
      options.diagnose === false
        ? 'No draw can satisfy all of these rules together, including the built-in rule that a strong pair never plays a new pair. Try removing or softening one rule.'
        : explainFailure(players, options, norm)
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
  const result = {
    matches, counts, targets: best.targets, players,
    fundamental: { noSteamroll: true, strongCount, newCount },
    uniqueFailed,
    extrasToStrong,
  };
  // Last line of defence: never hand over a draw that fails its own check.
  const problems = validateDraw(result, options.rules || []);
  if (problems.length) throw new DrawError('Internal check failed, no draw shown: ' + problems[0]);
  return result;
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
  {
    const strong = (i) => players[i].level >= 6, fresh = (i) => players[i].level <= 4;
    const kind = (t) => (strong(t[0]) && strong(t[1]) ? 'S' : fresh(t[0]) && fresh(t[1]) ? 'N' : '');
    matches.forEach((m, idx) => {
      const a = kind(m.teamA), b = kind(m.teamB);
      if ((a === 'S' && b === 'N') || (a === 'N' && b === 'S')) problems.push(`Match ${idx + 1} sets a strong pair against a new pair.`);
    });
  }
  const minT = Math.min(...targets), maxT = Math.max(...targets);
  if (maxT - minT > 1) problems.push('Match counts are not balanced across players.');

  matches.forEach((m, idx) => {
    const four = [...m.teamA, ...m.teamB];
    if (new Set(four).size !== 4) problems.push(`Match ${idx + 1} does not have 4 distinct players.`);
    const pA = pairKey(...m.teamA), pB = pairKey(...m.teamB);
    if (norm.neverPairs.has(pA) || norm.neverPairs.has(pB)) {
      problems.push(`Match ${idx + 1} pairs two players who may never pair up.`);
    }
    for (const x of m.teamA) for (const y of m.teamB) {
      if (norm.neverOppose.has(pairKey(x, y))) problems.push(`Match ${idx + 1} has ${players[x].name} facing ${players[y].name}, who may never face each other.`);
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



// ---- plain-language rules ------------------------------------------------
// Turns lines such as
//   Harsh and Rashmi never pair up
//   John and Mark only pair against Paul and Ravi
//   Harsh and Paul never play against each other
//   every player gets a break after 2 matches
// into rule objects. Returns { rules, errors } and never guesses: a line it
// cannot read, or a name it does not know, is reported back.
export function parseRules(text, players) {
  const rules = [], errors = [];
  const clean = (x) => x.trim().replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '');
  const find = (raw) => {
    const q = clean(raw).toLowerCase();
    const exact = players.findIndex((p) => p.name.trim().toLowerCase() === q);
    if (exact >= 0) return exact;
    const pre = players.map((p, i) => [p, i]).filter(([p]) => p.name.trim().toLowerCase().startsWith(q) && q.length >= 2);
    return pre.length === 1 ? pre[0][1] : -1;
  };
  const lines = String(text || '').split(/[\n;]+/).map(clean).filter(Boolean);
  for (const line of lines) {
    const l = line.replace(/\s+/g, ' ');
    let m;
    if ((m = l.match(/(?:break|rest|sit(?:s)? out)\b.*?\b(?:after|every)\s+(?:every\s+)?(\d+)/i)) ||
        (m = l.match(/(?:no more than|at most|max(?:imum)?(?: of)?)\s+(\d+)\s+(?:matches|games)?\s*(?:in a row|straight|back to back)/i)) ||
        (m = l.match(/(\d+)\s+(?:matches|games)\s+(?:in a row|straight)\s+(?:max|at most|then)/i))) {
      const n = parseInt(m[1], 10);
      if (!(n >= 1)) { errors.push(`Could not read the break rule: "${line}"`); continue; }
      rules.push({ type: 'max-consecutive', n });
      continue;
    }
    const NAME = '([^,]+?)';
    const pairAgainst = l.match(new RegExp(`^${NAME} (?:and|&) ${NAME} (?:can |may |should )?(?:only )?(?:pair|partner|team|play)(?: up)?(?: together)?,? (?:only )?(?:against|vs\\.?|versus) ${NAME} (?:and|&) ${NAME}$`, 'i'));
    const neverOpp = l.match(new RegExp(`^${NAME} (?:and|&) ${NAME} (?:should |must |can )?(?:never|not|don't|do not|cannot|can't)(?: ever)? (?:play|face|oppose|be|go)(?: against| opposite| on opposite teams| each other)+(?: each other)?$`, 'i'));
    const neverPair = l.match(new RegExp(`^${NAME} (?:and|&) ${NAME} (?:should |must |can )?(?:never|not|don't|do not|cannot|can't)(?: ever)? (?:pair|partner|team|play)(?: up)?(?: together| with each other)?$`, 'i'));
    const pick = (arr) => arr.map((raw) => ({ raw, i: find(raw) }));
    const group = pairAgainst ? { type: 'only-pair-against', g: pick(pairAgainst.slice(1, 5)) }
      : neverOpp ? { type: 'never-oppose', g: pick(neverOpp.slice(1, 3)) }
      : neverPair ? { type: 'never-pair', g: pick(neverPair.slice(1, 3)) } : null;
    if (!group) {
      errors.push(`Could not read: "${line}". Try "A and B never pair up", "A and B only pair against C and D", "A and B never play against each other" or "break after 2 matches".`);
      continue;
    }
    const bad = group.g.find((x) => x.i < 0);
    if (bad) {
      errors.push(`"${clean(bad.raw)}" in "${line}" is not one of the players (${players.map((p) => p.name).join(', ')}).`);
      continue;
    }
    const ids = group.g.map((x) => x.i);
    if (new Set(ids).size !== ids.length) { errors.push(`"${line}" names the same player twice.`); continue; }
    rules.push(group.type === 'only-pair-against'
      ? { type: group.type, a: ids[0], b: ids[1], c: ids[2], d: ids[3] }
      : { type: group.type, a: ids[0], b: ids[1] });
  }
  return { rules, errors };
}

// Plain-language form of a rule, using current player names.
export function describeRule(r, players) {
  const nm = (i) => players[i]?.name ?? `Player ${i + 1}`;
  if (r.type === 'never-pair') return `${nm(r.a)} and ${nm(r.b)} never pair up`;
  if (r.type === 'never-oppose') return `${nm(r.a)} and ${nm(r.b)} never play against each other`;
  if (r.type === 'only-pair-against') return `${nm(r.a)} and ${nm(r.b)} pair up only against ${nm(r.c)} and ${nm(r.d)}`;
  if (r.type === 'max-consecutive') return `Break after ${r.n} match${r.n > 1 ? 'es' : ''} in a row`;
  return r.type;
}



// Line shown under a finished draw. Reads naturally with no extra rules.
export function checkedMessage(nExtra) {
  return nExtra > 0
    ? `✓ Checked: ${nExtra} extra rule${nExtra === 1 ? '' : 's'} hold, every count is exact and the built-in rules are met.`
    : '✓ Checked: every count is exact and the built-in rules are met.';
}


// ---- breaks and "randomize draw" ----------------------------------------
// Who sits out each match (indexes into draw.players).
export function sittersOf(draw) {
  return draw.matches.map((m) => {
    const playing = new Set([...m.teamA, ...m.teamB]);
    return draw.players.map((_, i) => i).filter((i) => !playing.has(i));
  });
}

// Break quality of a finished draw. A "back-to-back" is a player playing two
// matches in a row. Fewer back-to-backs is better. Beyond the count, Anne's
// paper pattern for 5 players is: everyone gets a break after 2-3 matches for
// the first 6-7 matches, and only later matches go back-to-back. So a draw is
// also measured on:
//   - earlyRunPenalty: every match beyond 3 in a row inside the first 7
//     matches counts against the draw (0 is best). Early long runs are what
//     her pattern avoids; late long runs are where the arithmetic forces the
//     back-to-backs, so matches 8+ are free.
//   - backToBackTiming: back-to-backs weighted by round (an early one costs
//     more than a late one), as a finer tie-break.
//   - firstBreakBy: the latest round by which every player has had a first
//     break (players who never sit count as the last round).
export function breakStats(draw) {
  const n = draw.players.length;
  const m = draw.matches.length;
  const earlyWindow = Math.min(7, m);
  const perPlayer = draw.players.map((p) => ({ name: p.name, longestRun: 0, backToBack: 0, sitOuts: 0 }));
  const run = new Array(n).fill(0);
  const everSat = new Array(n).fill(false);
  let earlyRunPenalty = 0, backToBackTiming = 0;
  for (let r = 0; r < m; r++) {
    const playing = new Set([...draw.matches[r].teamA, ...draw.matches[r].teamB]);
    for (let i = 0; i < n; i++) {
      const st = perPlayer[i];
      if (playing.has(i)) {
        if (run[i] > 0) {
          st.backToBack++;
          backToBackTiming += m - r; // a back-to-back at round r+1: early ones weigh more
        }
        run[i]++;
        if (run[i] > st.longestRun) st.longestRun = run[i];
        if (r < earlyWindow && run[i] > 3) earlyRunPenalty++;
      } else {
        run[i] = 0;
        st.sitOuts++;
        everSat[i] = true;
      }
    }
  }
  const longestRun = Math.max(...perPlayer.map((x) => x.longestRun));
  const backToBack = perPlayer.reduce((a, x) => a + x.backToBack, 0);
  let firstBreakBy = 0;
  const sits = sittersOf(draw);
  for (let i = 0; i < n; i++) {
    if (perPlayer[i].sitOuts === 0) { firstBreakBy = m; continue; }
    const first = sits.findIndex((s) => s.includes(i));
    if (first + 1 > firstBreakBy) firstBreakBy = first + 1;
  }
  return { perPlayer, longestRun, backToBack, earlyRunPenalty, backToBackTiming, firstBreakBy };
}

// Number of matches that repeat an earlier match exactly (same two teams).
export function repeatedMatches(draw) {
  const seen = new Set();
  let n = 0;
  for (const m of draw.matches) {
    const k = [m.teamA.slice().sort().join('-'), m.teamB.slice().sort().join('-')].sort().join('v');
    if (seen.has(k)) n++; else seen.add(k);
  }
  return n;
}

// Fewest repeats any 5-player draw must have under the built-in rule (a strong
// pair never plays a new pair). With 5 players every match has exactly one
// sitter, and the match is that sitter plus one of the 3 ways to split the
// other four. So a player who sits s times needs s distinct splits; if only
// a of the 3 are legal (the other two sides being SS vs NN), at least s - a of
// that sitter's matches repeat. Summed over sitters this is a proved lower
// bound (more rules only raise it). Returns null for other lineup sizes.
export function minRepeatsFiveBound(draw) {
  const n = draw.players.length, m = draw.matches.length;
  if (n !== 5) return null;
  const S = (i) => draw.players[i].level >= 6, N = (i) => draw.players[i].level <= 4;
  let bound = 0;
  for (let s = 0; s < 5; s++) {
    const f = [0, 1, 2, 3, 4].filter((i) => i !== s);
    let legal = 0;
    for (const [[a, b], [c, d]] of SPLITS) {
      const k = (x, y) => (S(f[x]) && S(f[y]) ? 'S' : N(f[x]) && N(f[y]) ? 'N' : '');
      const k1 = k(a, b), k2 = k(c, d);
      if (!((k1 === 'S' && k2 === 'N') || (k1 === 'N' && k2 === 'S'))) legal++;
    }
    bound += Math.max(0, (m - draw.counts[s]) - legal);
  }
  return bound;
}

// Notes shown under a finished draw; '' when there is nothing to say.
export function repeatNote(draw) {
  const r = repeatedMatches(draw);
  if (!r) {
    return draw.extrasToStrong
      ? 'Every match is different. To make that possible with these players, the strong players got the extra match each, not the new players.'
      : '';
  }
  const bound = minRepeatsFiveBound(draw);
  const plural = `${r} match${r === 1 ? '' : 'es'} repeat an earlier one`;
  if (bound != null && r === bound) {
    return `${plural}. With this mix of strong and new players, that is the fewest possible: a strong pair never plays a new pair, so some players have fewer different matches than they sit out.`;
  }
  return `${plural}. All ${draw.matches.length} unique was not possible with these players and rules; this is the fewest repeats the search found.`;
}

const drawSignature = (d) => d.matches.map((m) => [m.teamA.slice().sort().join('-'), m.teamB.slice().sort().join('-')].sort().join('v')).join('|');

// Rank two candidate draws. The organiser's own pattern (Anne, 5 players):
// fewest back-to-backs first, then nobody playing 4+ in a row inside the
// first 7 matches, then back-to-backs pushed to later matches, then a shorter
// longest run and everyone's first break coming early. Returns negative when
// x is the better draw. (With one sitter per round, as with 5 players,
// backToBackTiming is the same constant for every draw and never decides
// anything; it earns its place for 6+ players, where overlaps make it vary.)
function compareDraws(x, y) {
  const rx = repeatedMatches(x.draw), ry = repeatedMatches(y.draw);
  if (rx !== ry) return rx - ry; // unique matches come before any break tuning
  const a = x.stats, b = y.stats;
  return (
    a.backToBack - b.backToBack ||
    a.earlyRunPenalty - b.earlyRunPenalty ||
    a.backToBackTiming - b.backToBackTiming ||
    a.longestRun - b.longestRun ||
    a.firstBreakBy - b.firstBreakBy
  );
}

// "Randomize draw": builds several different, fully valid draws for the same
// players and rules and ranks them with compareDraws (see above). Every draw
// returned has passed validateDraw, so the organiser can pick any of them.
// Refuses exactly like generateDraw when no draw exists: the DrawError from
// the first attempt is passed through.
// options: generateDraw options plus { count = 8, seed }
export function generateOptions(players, options = {}) {
  const count = Math.max(1, Math.min(20, options.count ?? 8));
  const baseSeed = options.seed ?? Math.floor(Math.random() * 2 ** 31);
  const deadline = Date.now() + (options.totalMs ?? 3000);
  const rules = options.rules || [];
  const seen = new Set();
  const out = [];
  let firstError = null, attempts = 0;
  // Build a wider pool than we show, then keep the best few: more chances at
  // tighter, better-timed breaks.
  const pool = count * 6;
  const maxAttempts = pool * 2;
  while (out.length < pool && attempts < maxAttempts && (attempts === 0 || Date.now() < deadline)) {
    const seed = (baseSeed + attempts * 104729) >>> 0;
    const preferBreaks = attempts % 3 !== 2; // mostly break-aware, with some plain draws for variety
    attempts++;
    let d;
    try {
      d = generateDraw(players, { ...options, uniqueFirst: true, seed, preferBreaks, restarts: options.restarts ?? 60, timeMs: options.timeMs ?? 500 });
    } catch (e) {
      if (!(e instanceof DrawError)) throw e;
      if (out.length === 0 && attempts === 1) throw e; // a refusal is final, with its own plain reason
      firstError = firstError || e;
      continue;
    }
    if (validateDraw(d, rules).length) continue;
    // A lineup that cannot have all-unique matches: stop paying for the
    // unique-only search on every further attempt.
    if (d.uniqueFailed) options = { ...options, skipUnique: true };
    const sig = drawSignature(d);
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ draw: d, stats: breakStats(d), seed });
  }
  if (!out.length) throw firstError || new DrawError('No draw could be built. Check the players and rules.');
  out.sort(compareDraws);
  return out.slice(0, count);
}

// One short line about a draw's breaks, for the page. `floor` is the
// arithmetic minimum from backToBackFloor; when the draw reaches it, say so
// plainly, because then no draw with fewer back-to-backs exists.
export function breakSummary(stats, nPlayers, nMatches, floor) {
  if (nPlayers <= 4) return 'Everyone plays every match.';
  let s = `Longest run: ${stats.longestRun} in a row · Back-to-back matches: ${stats.backToBack}`;
  if (floor != null) {
    s += stats.backToBack === floor
      ? ` · the fewest possible for this lineup`
      : ` · arithmetic floor: ${floor}`;
  }
  if (stats.firstBreakBy > 0) {
    s += ` · everyone's first break by match ${stats.firstBreakBy}`;
  }
  return s;
}

// Fewest back-to-back matches any draw could possibly have for these counts.
// Two proved lower bounds, and the answer is the larger one:
//   (a) Per player: a player who plays p matches and sits s = m - p has at
//       most s + 1 separate runs, so at least p - (s + 1) back-to-backs.
//   (b) Boundary sits: every round, including the first and the last, has
//       n - 4 sitters. A player's runs number at most (interior sits) + 1,
//       so a sit in the first or last round breaks one fewer run: it adds 1
//       to that player's back-to-backs beyond bound (a). Summed over the two
//       boundary rounds that is + 2(n - 4) for m >= 2.
// (b) only beats (a) when players mostly play more than half the matches
// (n up to 7); for larger squads it goes quiet on its own and (a) stands.
// This is a floor from arithmetic, not a promise: real draws can sit above
// it. 5 players x 12 matches: 33. 6 players x 12: 22.
export function backToBackFloor(draw) {
  const m = draw.matches.length;
  const n = draw.players.length;
  const perPlayer = draw.counts.reduce((a, p) => a + Math.max(0, 2 * p - m - 1), 0);
  const withBoundary = m >= 2
    ? draw.counts.reduce((a, p) => a + (2 * p - m - 1), 0) + 2 * (n - 4)
    : perPlayer;
  return Math.max(perPlayer, withBoundary);
}

// Per-player list of the matches they sit out (1-based), for the page.
export function sitOutMatches(draw) {
  const sits = sittersOf(draw);
  return draw.players.map((p, i) => ({
    name: p.name,
    matches: sits.map((s, idx) => (s.includes(i) ? idx + 1 : null)).filter((x) => x != null),
  }));
}
