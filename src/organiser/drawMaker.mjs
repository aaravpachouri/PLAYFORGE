// Organiser draw maker: the same tool as tools/pickleball-draw/index.html,
// mounted inside a shadow root so its styles and the app's styles never mix.
import { generateOptions, backToBackFloor, breakStats, breakSummary, sittersOf, validateDraw, formatForWhatsApp, parseRules, describeRule, DrawError, checkedMessage, repeatNote } from '../../tools/pickleball-draw/draw.mjs';

export const DRAW_MAKER_CSS = `
  :host {
    --bg: #0b0b14; --card: rgba(21,21,42,.72); --card2: rgba(255,255,255,.045);
    --ink: #eceaff; --dim: #9b96c4; --violet: #8b5cf6; --cyan: #22d3ee;
    --good: #34d399; --bad: #fb7185; --line: rgba(255,255,255,.09);
    display: block;
  }
  * { box-sizing: border-box; }
  .pf-org { font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--ink); }
  .wrap { max-width: 1040px; margin: 0 auto; padding: 8px 4px 48px; }
  header { margin: 4px 0 22px; }
  .logo { font-size: 11px; letter-spacing: .22em; color: var(--cyan); font-weight: 800; }
  h1 { font-size: 30px; margin: 8px 0 6px; letter-spacing: -.01em; }
  .sub { color: var(--dim); font-size: 14px; margin: 0; }
  .grid { display: grid; gap: 18px; grid-template-columns: minmax(0, 1fr); align-items: start; }
  @media (min-width: 880px) { .grid { grid-template-columns: 380px minmax(0, 1fr); } .col-setup { position: sticky; top: 12px; } }
  .card {
    background: var(--card); border: 1px solid var(--line); border-radius: 18px;
    padding: 18px; margin-bottom: 14px; backdrop-filter: blur(6px);
  }
  .card h2 { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .14em; color: var(--dim); margin: 0 0 14px; }
  .col-setup, .col-out { min-width: 0; }
  .row { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
  input[type=text], input[type=number], select {
    background: var(--card2); border: 1px solid var(--line); color: var(--ink);
    border-radius: 12px; padding: 11px 13px; font-size: 15px; width: 100%; outline: none;
  }
  input:focus, select:focus, textarea:focus { border-color: var(--violet); box-shadow: 0 0 0 3px rgba(139,92,246,.18); }
  .seg { display: flex; background: var(--card2); border: 1px solid var(--line); border-radius: 12px; padding: 3px; flex-shrink: 0; gap: 2px; }
  .seg button { background: transparent; color: var(--dim); border: 0; padding: 8px 12px; font-size: 13px; cursor: pointer; font-weight: 600; border-radius: 9px; }
  .seg button.on-strong { background: var(--violet); color: #fff; }
  .seg button.on-new { background: var(--cyan); color: #06202a; }
  .icon-btn { background: transparent; border: 0; color: var(--dim); width: 32px; height: 40px; font-size: 20px; cursor: pointer; flex-shrink: 0; border-radius: 10px; }
  .icon-btn:hover { color: var(--bad); }
  .add-btn { background: transparent; border: 1px dashed rgba(255,255,255,.16); color: var(--dim); border-radius: 12px; padding: 10px; width: 100%; font-size: 14px; cursor: pointer; }
  .add-btn:hover { color: var(--cyan); border-color: var(--cyan); }
  .cta {
    background: linear-gradient(90deg, var(--violet), var(--cyan)); color: #fff; border: 0; border-radius: 14px;
    padding: 15px; font-size: 16px; font-weight: 700; width: 100%; cursor: pointer; box-shadow: 0 8px 28px rgba(139,92,246,.32);
  }
  .cta:active { transform: translateY(1px); }
  .ghost { background: var(--card2); border: 1px solid var(--line); color: var(--ink); border-radius: 14px; padding: 13px 16px; font-size: 14px; font-weight: 600; width: 100%; cursor: pointer; }
  .ghost:hover { border-color: var(--violet); }
  .hint { color: var(--dim); font-size: 12.5px; margin: 6px 0 0; line-height: 1.5; }
  textarea { background: var(--card2); border: 1px solid var(--line); color: var(--ink); border-radius: 12px; padding: 10px 13px; font-size: 14px; width: 100%; outline: none; font-family: inherit; resize: vertical; line-height: 1.5; }
  .u-ok, .u-bad { font-size: 13px; margin-top: 6px; }
  .u-ok { color: var(--good); } .u-bad { color: var(--bad); }
  .chips { display: flex; gap: 6px; margin-top: 10px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: none; }
  .chips::-webkit-scrollbar { display: none; }
  .chips button { flex-shrink: 0; background: var(--card2); border: 1px solid var(--line); color: var(--dim); border-radius: 999px; padding: 6px 12px; font-size: 12px; cursor: pointer; white-space: nowrap; }
  .chips button:hover { color: var(--cyan); border-color: var(--cyan); }
  .fair { margin-bottom: 14px; padding: 0 4px; }
  .fair summary { cursor: pointer; color: var(--good); font-size: 13px; font-weight: 600; padding: 4px 0; list-style: none; }
  .fair summary::-webkit-details-marker { display: none; }
  .fair summary::after { content: ' ▾'; color: var(--dim); }
  .fair[open] summary::after { content: ' ▴'; }
  .fair .u-ok { color: var(--dim); font-size: 12.5px; }
  .col-out .card { padding: 20px; }
  .col-out h2 { font-size: 15px; letter-spacing: 0; text-transform: none; color: var(--ink); font-weight: 700; margin-bottom: 10px; }
  .summary { color: var(--dim); font-size: 12.5px; margin: 2px 0 12px; line-height: 1.5; }
  .match { display: flex; align-items: flex-start; gap: 12px; padding: 11px 2px; border-bottom: 1px solid var(--line); font-size: 15px; line-height: 1.4; }
  .match:last-child { border-bottom: 0; }
  .match .num { color: var(--violet); font-weight: 700; width: 22px; flex-shrink: 0; font-size: 13px; padding-top: 2px; }
  .match .vs { color: var(--dim); font-size: 12px; padding: 0 6px; }
  .match .hint { display: block; margin: 1px 0 0; font-size: 12px; opacity: .8; }
  .counts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 14px; }
  .chip { background: var(--card2); border: 1px solid var(--line); border-radius: 999px; padding: 4px 12px; font-size: 13px; color: var(--dim); }
  .chip b { color: var(--ink); }
  .ok { color: var(--good); font-size: 13px; margin-top: 14px; }
  .err { background: rgba(251,113,133,.1); border: 1px solid var(--bad); color: var(--bad); border-radius: 12px; padding: 12px; font-size: 14px; margin-top: 12px; }
  .btnrow { display: grid; grid-template-columns: 1fr auto; gap: 8px; margin-top: 16px; }
  .btnrow .ghost { width: auto; }
  .foot { text-align: center; color: var(--dim); font-size: 12px; margin-top: 18px; opacity: .7; }
`;

export const DRAW_MAKER_HTML = `<div class="pf-org"><div class="wrap">
  <header>
    <div class="logo">ORGANISER</div>
    <h1>Doubles draw</h1>
    <p class="sub">Add your players, pick strong or new, and generate. Counts and rules are checked, not guessed.</p>
  </header>

  <div class="grid">
    <div class="col-setup">
      <div class="card">
        <h2>Players</h2>
        <div id="players"></div>
        <button class="add-btn" id="addPlayer">+ Add player</button>
        <p class="hint">Strong and new players are balanced, and new players play alongside strong partners.</p>
      </div>

      <div class="card">
        <h2>Session</h2>
        <div class="row">
          <input type="text" id="title" value="BPC Doubles" aria-label="Session title" />
          <input type="number" id="matchCount" value="12" min="1" max="12" style="width:84px; flex-shrink:0" aria-label="Matches" />
        </div>
        <p class="hint" id="planline">Matches on the court (max 12).</p>
      </div>

      <div class="card">
        <h2>Extra rules <span style="text-transform:none;letter-spacing:0;font-weight:500">(only if you have any)</span></h2>
        <textarea id="rulesText" rows="3" spellcheck="false" aria-label="Rules, one per line" placeholder="One per line, e.g. Harsh and Rashmi never pair up"></textarea>
        <div id="understood"></div>
        <div class="chips" id="examples"></div>
      </div>

      <details class="fair">
        <summary>Fairness is built in</summary>
        <div class="u-ok">Every player gets an exact, fair number of matches</div>
        <div class="u-ok">New players get the extra matches where it keeps every match different, alongside strong partners</div>
        <div class="u-ok">A strong pair never plays a new pair</div>
        <div class="u-ok">Teams are otherwise balanced, and partners rotate</div>
      </details>

      <button class="cta" id="generate">Generate draw</button>
    </div>

    <div class="col-out">
      <div id="output"></div>
    </div>
  </div>
</div></div>`;

export function mountDrawMaker(root) {

  const STRONG = 8, NEW = 3;
  const KEY = 'playforge-draw-maker-v3';
  const DEFAULT = {
    players: [
      { name: 'John', level: STRONG }, { name: 'Mark', level: STRONG },
      { name: 'Paul', level: STRONG }, { name: 'Ravi', level: STRONG },
      { name: 'Harsh', level: NEW }, { name: 'Rashmi', level: NEW },
    ],
    rulesText: '',
    title: 'BPC Doubles', matches: 12,
  };
  let state;
  try { state = JSON.parse(localStorage.getItem(KEY)) || DEFAULT; } catch { state = DEFAULT; }
  if (!Array.isArray(state.players) || state.players.length < 1) state = DEFAULT;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };

  const $ = (id) => root.getElementById(id);
  const EXAMPLES = [
    ['X and Y never pair up', (p) => `${p[0]} and ${p[1]} never pair up`],
    ['X and Y only pair against Z and W', (p) => `${p[0]} and ${p[1]} only pair against ${p[2]} and ${p[3]}`],
    ['X and Y never play against each other', (p) => `${p[0]} and ${p[1]} never play against each other`],
    ['Break after 2 matches', () => 'Every player gets a break after 2 matches'],
  ];

  function playerNames() { return state.players.map((p, i) => p.name.trim() || `Player ${i + 1}`); }

  function renderPlayers(focusLast) {
    const el = $('players');
    el.innerHTML = '';
    state.players.forEach((p, i) => {
      const row = document.createElement('div');
      row.className = 'row';
      const input = document.createElement('input');
      input.type = 'text'; input.value = p.name; input.placeholder = `Player ${i + 1}`;
      input.setAttribute('aria-label', `Player ${i + 1} name`);
      input.oninput = () => { p.name = input.value; save(); refresh(); };
      input.onkeydown = (e) => {
        if (e.key === 'Enter') { e.preventDefault(); addPlayer(); }
      };
      const seg = document.createElement('div');
      seg.className = 'seg';
      for (const [label, lvl, cls] of [['Strong', STRONG, 'on-strong'], ['New', NEW, 'on-new']]) {
        const b = document.createElement('button');
        b.textContent = label;
        if (p.level === lvl) b.className = cls;
        b.onclick = () => { p.level = lvl; save(); renderPlayers(); refresh(); };
        seg.appendChild(b);
      }
      const del = document.createElement('button');
      del.className = 'icon-btn'; del.textContent = '×'; del.title = 'Remove player';
      del.onclick = () => { state.players.splice(i, 1); save(); renderPlayers(); refresh(); };
      row.append(input, seg, del);
      el.appendChild(row);
    });
    $('addPlayer').style.display = state.players.length >= 10 ? 'none' : '';
    if (focusLast) { const ins = el.querySelectorAll('input'); ins[ins.length - 1]?.focus(); }
  }

  function addPlayer() {
    if (state.players.length >= 10) return;
    state.players.push({ name: '', level: NEW });
    save(); renderPlayers(true); refresh();
  }

  function currentPlayers() { return state.players.map((p, i) => ({ name: playerNames()[i], level: p.level })); }

  // Parse what is typed; rules are by name so removing or renaming a player can
  // never silently re-aim a rule at somebody else.
  function readRules() { return parseRules($('rulesText').value, currentPlayers()); }

  function refresh() {
    const n = state.players.length;
    const m = Math.max(1, Math.min(12, +$('matchCount').value || 12));
    const total = 4 * m, base = Math.floor(total / Math.max(n, 1));
    $('planline').textContent = n < 4 ? 'Need at least 4 players for doubles.'
      : `${n} players, ${m} matches: each plays ${total % n ? `${base}-${base + 1}` : `exactly ${base}`}.`;
    const u = $('understood');
    u.innerHTML = '';
    const { rules, errors } = readRules();
    for (const r of rules) { const d = document.createElement('div'); d.className = 'u-ok'; d.textContent = '✓ ' + describeRule(r, currentPlayers()); u.appendChild(d); }
    for (const e of errors) { const d = document.createElement('div'); d.className = 'u-bad'; d.textContent = '✗ ' + e; u.appendChild(d); }
  }

  let lastDraw = null, lastErr = null, lastRules = [], lastOptions = [], selIdx = 0;

  function renderOutput() {
    const out = $('output');
    out.innerHTML = '';
    if (lastErr) {
      const card = document.createElement('div');
      card.className = 'card';
      const err = document.createElement('div');
      err.className = 'err';
      err.textContent = lastErr;
      card.appendChild(err);
      out.appendChild(card);
      return;
    }
    if (!lastDraw) return;
    const card = document.createElement('div');
    card.className = 'card';
    const title = $('title').value || 'Doubles';
    const h = document.createElement('h2');
    h.textContent = `${title} — ${lastDraw.matches.length} matches`;
    card.appendChild(h);
    const name = (i) => lastDraw.players[i].name;
    const sits = sittersOf(lastDraw);
    const stats = breakStats(lastDraw);
    if (lastOptions.length > 1) {
      const pick = document.createElement('div');
      pick.className = 'chips';
      lastOptions.forEach((o, k) => {
        const b = document.createElement('button');
        b.textContent = `Draw ${k + 1}${k === 0 ? ' (best breaks)' : ''} · ${o.stats.backToBack} back-to-back`;
        if (k === selIdx) { b.style.color = 'var(--cyan)'; b.style.borderColor = 'var(--cyan)'; }
        b.onclick = () => { selIdx = k; lastDraw = lastOptions[k].draw; renderOutput(); };
        pick.appendChild(b);
      });
      card.appendChild(pick);
    }
    const bs = document.createElement('div');
    bs.className = 'summary';
    bs.textContent = breakSummary(stats, lastDraw.players.length, lastDraw.matches.length, backToBackFloor(lastDraw));
    { const rn = repeatNote(lastDraw); if (rn) bs.textContent += ' · ' + rn; }
    card.appendChild(bs);
    for (const m of lastDraw.matches) {
      const div = document.createElement('div');
      div.className = 'match';
      const num = document.createElement('span'); num.className = 'num'; num.textContent = m.n;
      const body = document.createElement('span');
      const vs = document.createElement('span'); vs.className = 'vs'; vs.textContent = 'vs';
      body.append(`${name(m.teamA[0])} & ${name(m.teamA[1])}`, vs, `${name(m.teamB[0])} & ${name(m.teamB[1])}`);
      if (sits[m.n - 1].length) {
        const sit = document.createElement('span'); sit.className = 'hint';
        sit.textContent = '  (sits: ' + sits[m.n - 1].map(name).join(', ') + ')';
        body.append(sit);
      }
      div.append(num, body);
      card.appendChild(div);
    }
    const counts = document.createElement('div');
    counts.className = 'counts';
    lastDraw.players.forEach((p, i) => {
      const c = document.createElement('span');
      c.className = 'chip';
      c.append(`${p.name} `);
      const b = document.createElement('b'); b.textContent = lastDraw.counts[i]; c.appendChild(b);
      counts.appendChild(c);
    });
    card.appendChild(counts);
    const problems = validateDraw(lastDraw, lastRules);
    const ok = document.createElement('div');
    ok.className = problems.length === 0 ? 'ok' : 'err';
    ok.textContent = problems.length === 0
      ? checkedMessage(lastRules.length)
      : '⚠ ' + problems.join(' ');
    card.appendChild(ok);
    {
      let nm = 0, nw = 0;
      lastDraw.matches.forEach((m) => {
        for (const t of [m.teamA, m.teamB]) {
          for (const [x, y] of [[t[0], t[1]], [t[1], t[0]]]) {
            if (lastDraw.players[x].level <= 4) { nm++; if (lastDraw.players[y].level >= 6) nw++; }
          }
        }
      });
      if (nm) {
        const note = document.createElement('div');
        note.className = 'hint';
        note.textContent = `New players partnered a strong player in ${nw} of their ${nm} matches. No strong pair plays a new pair.`;
        card.appendChild(note);
      }
    }
    const btns = document.createElement('div');
    btns.className = 'btnrow';
    const copy = document.createElement('button');
    copy.className = 'cta';
    copy.textContent = 'Copy for WhatsApp';
    copy.onclick = async () => {
      const text = formatForWhatsApp(lastDraw, title);
      try { await navigator.clipboard.writeText(text); }
      catch {
        const ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); ta.remove();
      }
      copy.textContent = 'Copied ✓';
      setTimeout(() => { copy.textContent = 'Copy for WhatsApp'; }, 1800);
    };
    const again = document.createElement('button');
    again.className = 'ghost';
    again.textContent = 'Randomize draw';
    again.onclick = run;
    btns.append(copy, again);
    card.appendChild(btns);
    out.appendChild(card);
  }

  function run(ev) {
    lastErr = null; lastDraw = null; lastOptions = []; selIdx = 0;
    const { rules, errors } = readRules();
    if (errors.length) {
      lastErr = 'Fix the rule(s) marked ✗ first, so no rule is skipped: ' + errors[0];
    } else {
      try {
        lastRules = rules;
        lastOptions = generateOptions(currentPlayers(), {
          matches: Math.max(1, Math.min(12, +$('matchCount').value || 12)),
          rules,
        });
        lastDraw = lastOptions[0].draw;
      } catch (e) {
        lastErr = e instanceof DrawError ? e.message : 'Something went wrong. Check the players and rules.';
      }
    }
    renderOutput();
    if (ev) $('output').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  $('title').value = state.title || 'BPC Doubles';
  $('matchCount').value = state.matches || 12;
  $('rulesText').value = state.rulesText ?? '';
  $('title').oninput = () => { state.title = $('title').value; save(); };
  $('matchCount').oninput = () => { state.matches = +$('matchCount').value || 12; save(); refresh(); };
  $('rulesText').oninput = () => { state.rulesText = $('rulesText').value; save(); refresh(); };
  $('addPlayer').onclick = addPlayer;
  $('generate').onclick = run;
  for (const [label, make] of EXAMPLES) {
    const b = document.createElement('button');
    b.textContent = '+ ' + label;
    b.onclick = () => {
      const nm = playerNames();
      const t = $('rulesText');
      t.value = (t.value.trim() ? t.value.replace(/\s*$/, '\n') : '') + make(nm);
      t.oninput(); t.focus();
    };
    $('examples').appendChild(b);
  }
  renderPlayers(); refresh(); run();
}
