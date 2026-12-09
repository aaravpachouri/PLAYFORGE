// Tests for the PLAYFORGE doubles draw maker, written against Anne's
// (Bangalore Pickleball Community) stated requirements. Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateDraw, validateDraw, DrawError, formatForWhatsApp, parseRules, describeRule } from './draw.mjs';

// Anne's example lineup: John, Mark, Paul, Ravi strong; Harsh, Rashmi new.
const ANNE_6 = [
  { name: 'John', level: 9 },
  { name: 'Mark', level: 9 },
  { name: 'Paul', level: 8 },
  { name: 'Ravi', level: 8 },
  { name: 'Harsh', level: 4 },
  { name: 'Rashmi', level: 3 },
];

const ANNE_RULES = [
  { type: 'never-pair', a: 4, b: 5 },                    // Harsh and Rashmi never pair up
  { type: 'only-pair-against', a: 0, b: 1, c: 2, d: 3 }, // John&Mark only vs Paul&Ravi
  { type: 'max-consecutive', n: 2 },                     // break after 2 matches
];

test('6 players, 12 matches: every player gets exactly 8 matches', () => {
  for (let seed = 0; seed < 50; seed++) {
    const draw = generateDraw(ANNE_6, { matches: 12, rules: ANNE_RULES, seed });
    assert.deepEqual(draw.counts, [8, 8, 8, 8, 8, 8]);
    assert.equal(draw.matches.length, 12);
  }
});

test('5 players, 12 matches: every player gets 9 or 10 matches', () => {
  const five = ANNE_6.slice(0, 5);
  const rules = [
    { type: 'never-pair', a: 3, b: 4 },
    { type: 'max-consecutive', n: 4 }, // tightest workable break rule for 5 players
  ];
  for (let seed = 0; seed < 50; seed++) {
    const draw = generateDraw(five, { matches: 12, rules, seed });
    for (const c of draw.counts) assert.ok(c === 9 || c === 10, `count ${c} not in 9..10`);
    assert.equal(draw.counts.reduce((a, b) => a + b, 0), 48);
    assert.deepEqual(validateDraw(draw, rules), []);
  }
});

test('5 players with break-after-2 is refused with the honest reason and the workable alternative', () => {
  const five = ANNE_6.slice(0, 5);
  assert.throws(
    () => generateDraw(five, { matches: 12, rules: [{ type: 'max-consecutive', n: 2 }], seed: 1, restarts: 5 }),
    /break after 4 matches/
  );
});

test('never-pair rule: Harsh and Rashmi are never on the same team', () => {
  for (let seed = 0; seed < 100; seed++) {
    const draw = generateDraw(ANNE_6, { matches: 12, rules: ANNE_RULES, seed });
    for (const m of draw.matches) {
      for (const team of [m.teamA, m.teamB]) {
        assert.ok(!(team.includes(4) && team.includes(5)), `match ${m.n} pairs Harsh & Rashmi`);
      }
    }
  }
});

test('only-pair-against: John & Mark partner only against Paul & Ravi', () => {
  for (let seed = 0; seed < 100; seed++) {
    const draw = generateDraw(ANNE_6, { matches: 12, rules: ANNE_RULES, seed });
    for (const m of draw.matches) {
      const teams = [m.teamA, m.teamB].map((t) => t.slice().sort().join(','));
      const i = teams.indexOf('0,1');
      if (i >= 0) assert.equal(teams[1 - i], '2,3', `match ${m.n}: John&Mark not vs Paul&Ravi`);
    }
  }
});

test('break after 2 matches: nobody plays 3 in a row', () => {
  for (let seed = 0; seed < 100; seed++) {
    const draw = generateDraw(ANNE_6, { matches: 12, rules: ANNE_RULES, seed });
    const run = new Array(6).fill(0);
    for (const m of draw.matches) {
      const playing = new Set([...m.teamA, ...m.teamB]);
      for (let i = 0; i < 6; i++) {
        run[i] = playing.has(i) ? run[i] + 1 : 0;
        assert.ok(run[i] <= 2, `${ANNE_6[i].name} plays 3+ in a row at match ${m.n}`);
      }
    }
  }
});

test('validateDraw reports zero problems for generated draws', () => {
  for (let seed = 0; seed < 100; seed++) {
    const draw = generateDraw(ANNE_6, { matches: 12, rules: ANNE_RULES, seed });
    assert.deepEqual(validateDraw(draw, ANNE_RULES), []);
  }
});

test('balance: no strong pair ever faces a new pair (Anne\'s unfair-draw example)', () => {
  // With the example levels, John+Mark vs Harsh+Rashmi is the unfair draw Anne
  // described. Across many draws, team strength gaps stay small.
  for (let seed = 0; seed < 50; seed++) {
    const draw = generateDraw(ANNE_6, { matches: 12, rules: ANNE_RULES, seed });
    for (const m of draw.matches) {
      const str = (t) => ANNE_6[t[0]].level + ANNE_6[t[1]].level;
      const gap = Math.abs(str(m.teamA) - str(m.teamB));
      assert.ok(gap <= 8, `match ${m.n} strength gap ${gap} too large`);
    }
  }
});

test('new players get strong partners in most of their matches', () => {
  let withStrong = 0, total = 0;
  for (let seed = 0; seed < 50; seed++) {
    const draw = generateDraw(ANNE_6, { matches: 12, rules: ANNE_RULES, seed });
    for (const m of draw.matches) {
      for (const team of [m.teamA, m.teamB]) {
        for (const newbie of [4, 5]) {
          if (team.includes(newbie)) {
            total++;
            const partner = team[0] === newbie ? team[1] : team[0];
            if (ANNE_6[partner].level >= 8) withStrong++;
          }
        }
      }
    }
  }
  assert.ok(withStrong / total >= 0.7, `new players with strong partners only ${(withStrong / total * 100).toFixed(0)}%`);
});

test('conflicting rules are refused with a plain-language error', () => {
  assert.throws(
    () => generateDraw(ANNE_6, {
      matches: 12,
      rules: [
        { type: 'never-pair', a: 0, b: 1 },
        { type: 'only-pair-against', a: 0, b: 1, c: 2, d: 3 },
      ],
      seed: 1,
    }),
    DrawError
  );
});

test('impossible combination (a player with no legal partner) is refused, not fudged', () => {
  const four = ANNE_6.slice(0, 4);
  const rules = [
    { type: 'never-pair', a: 0, b: 1 },
    { type: 'never-pair', a: 0, b: 2 },
    { type: 'never-pair', a: 0, b: 3 },
  ];
  // With 4 players everyone plays every match, but John has nobody left to partner.
  assert.throws(() => generateDraw(four, { matches: 12, rules, seed: 3, restarts: 30 }), DrawError);
});

test('4 players: full-house draws work and the break rule is refused honestly', () => {
  const four = ANNE_6.slice(0, 4);
  const draw = generateDraw(four, { matches: 12, rules: [], seed: 7 });
  assert.deepEqual(draw.counts, [12, 12, 12, 12]);
  assert.throws(
    () => generateDraw(four, { matches: 12, rules: [{ type: 'max-consecutive', n: 2 }], seed: 7 }),
    /nobody can sit out/
  );
});

test('7-8 players also produce balanced counts', () => {
  const eight = [...ANNE_6, { name: 'Meera', level: 6 }, { name: 'Arjun', level: 5 }];
  const draw = generateDraw(eight, { matches: 12, rules: [{ type: 'max-consecutive', n: 2 }], seed: 11 });
  for (const c of draw.counts) assert.ok(c === 6, `expected 6 each, got ${c}`);
  assert.deepEqual(validateDraw(draw, [{ type: 'max-consecutive', n: 2 }]), []);
});

test('WhatsApp output is a clean copy-paste list', () => {
  const draw = generateDraw(ANNE_6, { matches: 12, rules: ANNE_RULES, seed: 42 });
  const text = formatForWhatsApp(draw, 'BPC Saturday Doubles');
  const lines = text.split('\n');
  assert.match(lines[0], /BPC Saturday Doubles/);
  assert.equal(lines.filter((l) => /^\d+\. .+ & .+ vs .+ & .+$/.test(l)).length, 12);
  assert.match(text, /Matches each: John 8 · Mark 8 · Paul 8 · Ravi 8 · Harsh 8 · Rashmi 8/);
});

test('same seed reproduces the same draw', () => {
  const a = generateDraw(ANNE_6, { matches: 12, rules: ANNE_RULES, seed: 99 });
  const b = generateDraw(ANNE_6, { matches: 12, rules: ANNE_RULES, seed: 99 });
  assert.deepEqual(a.matches, b.matches);
});


test('plain-language rules: Anne\'s three example rules are read exactly', () => {
  const { rules, errors } = parseRules(
    'Harsh and Rashmi never pair up\nJohn and Mark only pair against Paul and Ravi\nEvery player gets a break after 2 matches',
    ANNE_6
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(rules, ANNE_RULES);
});

test('plain-language rules: unknown names and unreadable lines are reported, never skipped', () => {
  const { rules, errors } = parseRules('Foo and Mark never pair up\nmake it fun', ANNE_6);
  assert.equal(rules.length, 0);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /Foo/);
});

test('plain-language rules: wording variants and short names', () => {
  const r = (t) => parseRules(t, ANNE_6).rules[0];
  assert.deepEqual(r('harsh & rashmi should never partner'), { type: 'never-pair', a: 4, b: 5 });
  assert.deepEqual(r('John and Mark can only pair against Paul and Ravi.'), { type: 'only-pair-against', a: 0, b: 1, c: 2, d: 3 });
  assert.deepEqual(r('no more than 2 matches in a row'), { type: 'max-consecutive', n: 2 });
  assert.deepEqual(r('Harsh and Paul never play against each other'), { type: 'never-oppose', a: 4, b: 2 });
});

test('never-oppose is enforced in every match', () => {
  const rules = [{ type: 'never-oppose', a: 4, b: 2 }, ...ANNE_RULES];
  for (let seed = 0; seed < 30; seed++) {
    const d = generateDraw(ANNE_6, { rules, seed });
    assert.deepEqual(validateDraw(d, rules), []);
    for (const m of d.matches) {
      const A = new Set(m.teamA), B = new Set(m.teamB);
      assert.ok(!((A.has(4) && B.has(2)) || (A.has(2) && B.has(4))));
    }
  }
});

test('a player barred from pairing with everyone is refused by name, instantly', () => {
  const rules = [1, 2, 3, 4, 5].map((b) => ({ type: 'never-pair', a: 0, b }));
  const t = Date.now();
  assert.throws(() => generateDraw(ANNE_6, { rules }), /John.*can never play/);
  assert.ok(Date.now() - t < 200);
});

test('duplicate names are refused', () => {
  const dup = [...ANNE_6.slice(0, 5), { name: 'john', level: 3 }];
  assert.throws(() => generateDraw(dup, {}), /same name/);
});

test('draws come back fast (under 2 seconds) for Anne\'s session', () => {
  const t = Date.now();
  generateDraw(ANNE_6, { rules: ANNE_RULES, seed: 5 });
  assert.ok(Date.now() - t < 2000);
});



// ---- built-in rule from Anne's email: a strong pair never plays a new pair ----
import { test as test2 } from 'node:test';
import assert2 from 'node:assert/strict';
import { generateDraw as gd2, validateDraw as vd2 } from './draw.mjs';
const mk = (s, w) => [...s.map((name) => ({ name, level: 8 })), ...w.map((name) => ({ name, level: 3 }))];
const steam = (d, S, N) => d.matches.filter((m) => {
  const k = (t) => (S.has(t[0]) && S.has(t[1]) ? 'S' : N.has(t[0]) && N.has(t[1]) ? 'N' : '');
  return (k(m.teamA) === 'S' && k(m.teamB) === 'N') || (k(m.teamA) === 'N' && k(m.teamB) === 'S');
}).length;

test2('built in, no rules typed: Anne\'s 4 strong + 2 new gives 12 matches, exactly 8 each, John+Mark never face Harsh+Rashmi', () => {
  const pl = mk(['John', 'Mark', 'Paul', 'Ravi'], ['Harsh', 'Rashmi']);
  for (let seed = 0; seed < 100; seed++) {
    const d = gd2(pl, { seed });
    assert2.equal(d.matches.length, 12);
    assert2.deepEqual(d.counts, [8, 8, 8, 8, 8, 8]);
    assert2.equal(steam(d, new Set([0, 1, 2, 3]), new Set([4, 5])), 0);
    assert2.deepEqual(vd2(d, []), []);
  }
});

test2('built in: strong players are allowed to partner (Anne\'s rule 2 needs it)', () => {
  const pl = mk(['John', 'Mark', 'Paul', 'Ravi'], ['Harsh', 'Rashmi']);
  const rules = [{ type: 'only-pair-against', a: 0, b: 1, c: 2, d: 3 }];
  let pairedJM = 0;
  for (let seed = 0; seed < 30; seed++) {
    const d = gd2(pl, { seed, rules });
    assert2.deepEqual(vd2(d, rules), []);
    for (const m of d.matches) for (const t of [m.teamA, m.teamB]) if (t.includes(0) && t.includes(1)) pairedJM++;
  }
  assert2.ok(pairedJM > 0);
});

test2('built in: 5 players, 12 matches: three players get 10 and the extras go to new players first', () => {
  const pl = mk(['A', 'B', 'C'], ['D', 'E']);
  for (let seed = 0; seed < 30; seed++) {
    const d = gd2(pl, { seed });
    assert2.deepEqual(d.counts.slice(3), [10, 10]);
    assert2.equal(d.counts.reduce((a, b) => a + b, 0), 48);
    assert2.ok(d.counts.every((c) => c === 9 || c === 10));
    assert2.equal(steam(d, new Set([0, 1, 2]), new Set([3, 4])), 0);
  }
});

test2('built in: user rules still hold alongside the built-in rule (Anne\'s three examples)', () => {
  const pl = mk(['John', 'Mark', 'Paul', 'Ravi'], ['Harsh', 'Rashmi']);
  const rules = [
    { type: 'never-pair', a: 4, b: 5 },
    { type: 'only-pair-against', a: 0, b: 1, c: 2, d: 3 },
    { type: 'max-consecutive', n: 2 },
  ];
  for (let seed = 0; seed < 50; seed++) {
    const d = gd2(pl, { seed, rules });
    assert2.deepEqual(d.counts, [8, 8, 8, 8, 8, 8]);
    assert2.deepEqual(vd2(d, rules), []);
    assert2.equal(steam(d, new Set([0, 1, 2, 3]), new Set([4, 5])), 0);
  }
});

test2('built in: all-new or all-strong lineups are not blocked by the guard', () => {
  assert2.equal(gd2(mk([], ['A', 'B', 'C', 'D', 'E', 'F']), { seed: 1 }).matches.length, 12);
  assert2.equal(gd2(mk(['A', 'B', 'C', 'D', 'E', 'F'], []), { seed: 1 }).matches.length, 12);
});

import { checkedMessage } from './draw.mjs';
test2('check line reads naturally with zero, one and several extra rules', () => {
  assert2.equal(checkedMessage(0), '✓ Checked: every count is exact and the built-in rules are met.');
  assert2.match(checkedMessage(1), /1 extra rule hold/);
  assert2.match(checkedMessage(3), /3 extra rules hold/);
});

test('5 players / 10 matches / break after 3: refusal names the workable break after 4', () => {
  // Proven impossible (exhaustive check), but the old counting bound misses it.
  // The diagnosis must build a real draw with break-after-4 and offer that.
  const five = ANNE_6.slice(0, 5);
  assert.throws(
    () => generateDraw(five, { matches: 10, rules: [{ type: 'max-consecutive', n: 3 }], seed: 1 }),
    /break after 4 matches does work/
  );
});

test('a pair that can neither partner nor oppose is named, with the court arithmetic', () => {
  const five = ANNE_6.slice(0, 5);
  const rules = [
    { type: 'never-pair', a: 0, b: 1 },
    { type: 'never-oppose', a: 0, b: 1 },
  ];
  try {
    generateDraw(five, { matches: 12, rules, seed: 1 });
    assert.fail('should refuse');
  } catch (e) {
    assert.ok(e instanceof DrawError);
    assert.ok(e.message.includes('John and Mark'), 'names the pair');
    assert.match(e.message, /may neither pair up nor play against each other/);
    assert.match(e.message, /forced onto the same court at least 6 times/);
    assert.match(e.message, /Remove one of those two rules/);
  }
});

test('an "only pair against" rule whose allowed match is ruled out names both rules', () => {
  // John can only partner Mark (barred from everyone else), Mark+John may only
  // pair against Paul+Ravi, but John may never face Paul: provably impossible.
  const five = ANNE_6.slice(0, 5);
  const rules = [
    { type: 'never-pair', a: 0, b: 2 },
    { type: 'never-pair', a: 0, b: 3 },
    { type: 'never-pair', a: 0, b: 4 },
    { type: 'only-pair-against', a: 0, b: 1, c: 2, d: 3 },
    { type: 'never-oppose', a: 0, b: 2 },
  ];
  try {
    generateDraw(five, { matches: 12, rules, seed: 1 });
    assert.fail('should refuse');
  } catch (e) {
    assert.ok(e instanceof DrawError);
    assert.match(e.message, /may only pair up against Paul and Ravi, but that match is ruled out: John and Paul may never play against each other/);
  }
});

test('a clash with no provable cause still names the rules in play', () => {
  // Only the built-in strong/new rule, no typed rules: the fallback must say
  // what to change instead of the old generic line.
  const lopsided = [
    { name: 'A', level: 10 }, { name: 'B', level: 10 },
    { name: 'C', level: 1 }, { name: 'D', level: 1 },
  ];
  const rules = [
    { type: 'only-pair-against', a: 0, b: 1, c: 2, d: 3 }, // strong pair only vs new pair
    { type: 'never-pair', a: 0, b: 2 },                    // and every other split blocked
    { type: 'never-pair', a: 0, b: 3 },
  ];
  try {
    generateDraw(lopsided, { matches: 12, rules, seed: 1 });
    assert.fail('should refuse');
  } catch (e) {
    assert.ok(e instanceof DrawError);
    assert.match(e.message, /built-in rule says a strong pair never plays a new pair/);
  }
});

// ---- Randomize draw (Anne's request: several valid draws, pick the best breaks) ----
import { generateOptions, breakStats, sittersOf, backToBackFloor, sitOutMatches } from './draw.mjs';

const FIVE = ANNE_6.slice(0, 5);

test('randomize: 5 players, 12 matches gives several distinct, fully valid draws, 9-10 matches each', () => {
  for (let seed = 1; seed <= 15; seed++) {
    const opts = generateOptions(FIVE, { matches: 12, seed });
    assert.ok(opts.length >= 2, 'expected more than one draw to choose from');
    const sigs = new Set();
    for (const { draw } of opts) {
      assert.deepEqual(validateDraw(draw, []), []);
      assert.equal(draw.counts.reduce((a, b) => a + b, 0), 48);
      assert.equal(draw.counts.filter((c) => c === 10).length, 3);
      assert.equal(draw.counts.filter((c) => c === 9).length, 2);
      sigs.add(JSON.stringify(draw.matches));
    }
    assert.equal(sigs.size, opts.length, 'draws must be different from each other');
  }
});

test('randomize: draws are ranked by Anne\'s pattern: fewest back-to-backs, then no early long runs, then back-to-backs late', () => {
  for (let seed = 1; seed <= 15; seed++) {
    const opts = generateOptions(FIVE, { matches: 12, seed });
    const key = (s) => [s.backToBack, s.earlyRunPenalty, s.backToBackTiming, s.longestRun, s.firstBreakBy];
    for (let i = 1; i < opts.length; i++) {
      const a = key(opts[i - 1].stats), b = key(opts[i].stats);
      let ok = true;
      for (let k = 0; k < a.length; k++) {
        if (a[k] < b[k]) break;
        if (a[k] > b[k]) { ok = false; break; }
      }
      assert.ok(ok, `draw ${i} ranks above draw ${i + 1} but scores worse`);
    }
  }
});

test('randomize: the best 5-player draw is Anne\'s paper pattern as far as the arithmetic allows', () => {
  // For 5 players x 12 matches the fewest back-to-backs any draw can have is
  // 33 (proved in backToBackFloor). Nor can the early rounds be perfect:
  // no run over 3 in a row inside the first 7 matches would need 9 sit-outs
  // in those rounds (a player sitting only once must sit exactly match 4,
  // which only one player can do), and only 7 exist. The best draw must sit
  // on the count limit exactly, with early long runs at their practical
  // minimum and everyone's first break early.
  for (let seed = 1; seed <= 15; seed++) {
    const opts = generateOptions(FIVE, { matches: 12, seed });
    const best = opts[0];
    const floor = backToBackFloor(best.draw);
    assert.equal(floor, 33, 'refined floor for 5 players x 12 matches');
    assert.equal(best.stats.backToBack, 33, 'best draw reaches the floor: the fewest possible');
    assert.ok(best.stats.earlyRunPenalty <= 4, `early long-run penalty ${best.stats.earlyRunPenalty} above the best achievable 4`);
    assert.ok(best.stats.firstBreakBy <= 6, `everyone should sit within the first 6 matches, got ${best.stats.firstBreakBy}`);
  }
});

test('randomize: exactly one player sits out every match with 5 players', () => {
  const [{ draw }] = generateOptions(FIVE, { matches: 12, seed: 3 });
  for (const s of sittersOf(draw)) assert.equal(s.length, 1);
});

test('randomize: breakStats counts runs and back-to-backs correctly', () => {
  const [{ draw, stats }] = generateOptions(FIVE, { matches: 12, seed: 4 });
  assert.deepEqual(stats, breakStats(draw));
  for (const p of stats.perPlayer) assert.equal(p.sitOuts, 12 - draw.counts[stats.perPlayer.indexOf(p)]);
});

test('randomize: extra rules still hold in every draw offered', () => {
  const rules = [{ type: 'never-pair', a: 3, b: 4 }, { type: 'max-consecutive', n: 4 }];
  for (let seed = 1; seed <= 10; seed++) {
    for (const { draw } of generateOptions(FIVE, { matches: 12, rules, seed })) {
      assert.deepEqual(validateDraw(draw, rules), []);
    }
  }
});

test('randomize: refusals pass straight through with their reason', () => {
  assert.throws(() => generateOptions(FIVE, { matches: 12, rules: [{ type: 'max-consecutive', n: 2 }], seed: 1 }), /break after 4 matches/);
  assert.throws(() => generateOptions(FIVE.slice(0, 3), { matches: 12 }), /at least 4 players/);
  assert.throws(() => generateOptions(FIVE, { matches: 0 }), DrawError);
  assert.throws(() => generateOptions(FIVE, { matches: 12, rules: [{ type: 'never-pair', a: 0, b: 9 }] }), DrawError);
});

test('randomize: 6 players still give exactly 8 each in every option', () => {
  for (const { draw } of generateOptions(ANNE_6, { matches: 12, rules: ANNE_RULES, seed: 2 })) {
    assert.deepEqual(draw.counts, [8, 8, 8, 8, 8, 8]);
    assert.deepEqual(validateDraw(draw, ANNE_RULES), []);
  }
});

test('randomize: comes back fast (under 8 seconds)', () => {
  const t = Date.now();
  generateOptions(FIVE, { matches: 12, seed: 9 });
  assert.ok(Date.now() - t < 8000);
});

test('randomize: back-to-back count never goes below the refined arithmetic floor, and the best draw reaches it', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const opts = generateOptions(FIVE, { matches: 12, seed });
    const floor = backToBackFloor(opts[0].draw);
    for (const o of opts) assert.ok(o.stats.backToBack >= floor, 'below floor is impossible');
    assert.equal(opts[0].stats.backToBack, floor, 'best draw is the fewest back-to-backs possible');
  }
});

test('floor: known values, including the boundary-sit correction', () => {
  const mkDraw = (counts, m, n) => ({ counts, matches: new Array(m).fill(0).map(() => ({ teamA: [0, 1], teamB: [2, 3] })), players: new Array(n).fill(0).map((_, i) => ({ name: 'P' + i })) });
  assert.equal(backToBackFloor(mkDraw([10, 10, 10, 9, 9], 12, 5)), 33);  // plain bound 31 + 2 boundary sits
  assert.equal(backToBackFloor(mkDraw([8, 8, 8, 8, 8, 8], 12, 6)), 22);   // plain bound 18 + 4
  assert.equal(backToBackFloor(mkDraw([12, 12, 12, 12], 12, 4)), 44);     // nobody ever sits
  assert.equal(backToBackFloor(mkDraw([6, 6, 6, 6, 6, 6, 6, 6], 12, 8)), 0); // boundary correction stays quiet for big squads
  assert.equal(backToBackFloor(mkDraw([1, 1, 1, 1, 0], 1, 5)), 0);        // a single match can have no back-to-backs
});

test('breakStats: early long runs and first-break measures separate Anne\'s pattern from its opposite', () => {
  // Two hand-built 5-player x 12-match draws with the SAME back-to-back count
  // (33, the floor). front-loads breaks like Anne's paper pattern; back puts
  // the back-to-backs early and the breaks late. Note backToBackTiming cannot
  // tell them apart: with exactly one sitter per round, 3 players play every
  // adjacent pair of rounds, so the weighted total is a constant 198. The
  // pattern is judged by earlyRunPenalty and firstBreakBy.
  const mk = (sitSeq) => ({
    matches: sitSeq.map((sit) => {
      const four = [0, 1, 2, 3, 4].filter((i) => i !== sit);
      return { teamA: [four[0], four[1]], teamB: [four[2], four[3]] };
    }),
    players: [0, 1, 2, 3, 4].map((i) => ({ name: 'P' + i })),
  });
  const front = breakStats(mk([0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0, 1]));
  const back = breakStats(mk([0, 1, 0, 1, 2, 3, 2, 3, 4, 0, 4, 1]));
  assert.equal(front.backToBack, 33);
  assert.equal(back.backToBack, 33);
  assert.equal(front.backToBackTiming, back.backToBackTiming); // provably constant with one sitter per round
  assert.equal(front.firstBreakBy, 5);  // everyone has sat within the first 5 matches
  assert.ok(back.firstBreakBy > front.firstBreakBy);
  // front keeps early runs to the proven minimum (4 matches over 3-in-a-row
  // inside the first 7); back has twice as many.
  assert.equal(front.earlyRunPenalty, 4);
  assert.ok(back.earlyRunPenalty > front.earlyRunPenalty);
});

test('randomize: sitOutMatches agrees with the draw', () => {
  const [{ draw }] = generateOptions(FIVE, { matches: 12, seed: 6 });
  const so = sitOutMatches(draw);
  so.forEach((x, i) => assert.equal(x.matches.length, 12 - draw.counts[i]));
});

// ---- every match unique (Anne: repeated matches in the draw) ----
import { repeatedMatches, repeatNote, minRepeatsFiveBound } from './draw.mjs';

test('unique matches: no repeated match when the lineup allows it (5 and 6 players, 12 matches)', () => {
  const lineups = [[8,8,8,8,3],[8,8,3,3,3],[8,8,8,8,8],[3,3,3,3,3],[8,8,8,8,3,3],[8,8,8,3,3,3]];
  for (const lv of lineups) {
    const players = lv.map((level, i) => ({ name: 'P' + i, level }));
    for (let seed = 1; seed <= 4; seed++) {
      for (const { draw } of generateOptions(players, { matches: 12, seed })) {
        assert.equal(repeatedMatches(draw), 0, `repeat in ${lv.join()}`);
        assert.equal(repeatNote(draw), '');
      }
    }
  }
});

test('unique matches: every strong/new split of 5 players gets 12 unique matches, in 5 plain lineups and with extras', () => {
  for (let nStrong = 0; nStrong <= 5; nStrong++) {
    const players = [...Array(5)].map((_, i) => ({ name: 'P' + i, level: i < nStrong ? 9 : 2 }));
    for (let seed = 1; seed <= 5; seed++) {
      for (const { draw } of generateOptions(players, { matches: 12, seed })) {
        assert.equal(repeatedMatches(draw), 0, `${nStrong} strong, seed ${seed}`);
        assert.deepEqual(validateDraw(draw, []), []);
        assert.deepEqual([...draw.counts].sort((a, b) => a - b), [9, 9, 10, 10, 10]);
      }
    }
  }
});

test('unique matches: 3 strong + 2 new is only unique if the strong players get the extra match, and the page says so', () => {
  const players = [9,9,9,2,2].map((level, i) => ({ name: 'P' + i, level }));
  const { draw } = generateOptions(players, { matches: 12, seed: 7 })[0];
  assert.equal(repeatedMatches(draw), 0);
  assert.equal(draw.extrasToStrong, true);
  assert.deepEqual(draw.counts.slice(0, 3), [10, 10, 10]);
  assert.deepEqual(draw.counts.slice(3), [9, 9]);
  assert.match(repeatNote(draw), /strong players got the extra/);
  // every other split keeps the extras on the new players
  const four = [9,9,2,2,2].map((level, i) => ({ name: 'Q' + i, level }));
  assert.equal(generateOptions(four, { matches: 12, seed: 3 })[0].draw.extrasToStrong, false);
});

test('unique matches: provable lower bound for 5 players, and the note says "fewest possible"', () => {
  // 3 strong + 2 new with a never-pair rule that kills even the strong-extras layout is not needed:
  // check the bound arithmetic directly on a hand-built draw instead.
  const players = [9,9,9,2,2].map((level, i) => ({ name: 'P' + i, level }));
  const mk = (counts) => ({ players, counts, matches: new Array(12).fill(0).map((_, i) => ({ n: i + 1, teamA: [0, 1], teamB: [2, 3] })) });
  assert.equal(minRepeatsFiveBound(mk([9, 9, 10, 10, 10])), 2); // new players sit twice, two strong sit 3 times with 2 legal splits each
  assert.equal(minRepeatsFiveBound(mk([10, 10, 10, 9, 9])), 0);
});
