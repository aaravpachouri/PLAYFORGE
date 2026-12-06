# PLAYFORGE Doubles Draw Maker

A small, dependency-free tool for session organisers (built for Bangalore
Pickleball Community's requirements) that creates custom doubles draws which
are **correct every time**: exact per-player match counts and every organiser
rule enforced, or a plain-language explanation of why no draw is possible.

## Why

Organisers currently hand draws to AI chat apps, which get per-player match
counts wrong and need repeated corrections. This tool never guesses counts:
they fall out of the construction, and the finished draw is re-checked against
every rule before it is shown.

## What it does

- 5–6 players per court (works with 4–10), partners rotating, up to 12 matches
- With 6 players, everyone plays exactly 8 of 12; with 5 players, 9–10 each
- Organiser rules enforced as hard constraints:
  - "X and Y never pair up"
  - "X and Y pair up only against Z and W"
  - "X and Y never play against each other"
  - "every player gets a break after N matches"
  - Rules are typed in plain words, one per line, and read back as a checklist.
    A line the tool cannot read, or a name it does not know, stops the draw
    instead of being skipped.
- Built-in rules, nothing to type: exact counts, new players get the extra
  matches, two strong players are never paired (a hard rule whenever a draw with
  exact counts allows it; otherwise held to the proven minimum and the page says
  so, e.g. 4 strong + 2 new players cannot avoid 8 strong pairings). The
  organiser only types rules special to the session.
- Teams balanced by seeding (strong/new), so strong pairs never steamroll new
  pairs, and new players get most of their matches alongside strong partners
- Output is a numbered list plus per-player counts, one tap to copy into
  WhatsApp for hosts and players
- Honest refusals: if rules conflict or are mathematically impossible (for
  example "break after 2 matches" with 5 players, where everyone plays 9–10 of
  12), it says so and names the tightest rule that does work

## Files

- `index.html` — the whole app. Open it in any browser; no build, no server,
  no account. Works offline on a phone.
- `draw.mjs` — the generator and validator (ES module, no dependencies).
- `draw.test.mjs` — the requirement tests.

## Run the tests

```sh
node --test
```

28 tests cover the organiser's stated requirements: exact counts for 5 and 6
players, never-pair, only-pair-against, break rules, team balance, new players
paired with strong partners, refusal on conflicting or impossible rules, and
the WhatsApp output format, the plain-language rule reader, and fast refusal
when a player has no legal partner.

## Later

This is designed to drop into the PLAYFORGE app as an organiser tab; the core
(`draw.mjs`) is plain JS with no browser or framework ties.


