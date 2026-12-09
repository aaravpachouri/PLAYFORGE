// Organiser draw maker: the same tool as tools/pickleball-draw/index.html,
// mounted inside a shadow root so its styles and the app's styles never mix.
import { generateOptions, backToBackFloor, breakStats, breakSummary, sittersOf, validateDraw, formatForWhatsApp, parseRules, describeRule, DrawError, checkedMessage } from '../../tools/pickleball-draw/draw.mjs';

export const DRAW_MAKER_CSS = `
  :host {
    --bg: #0b0b14;
    --card: #15152a;
    --card2: #1c1c38;
    --ink: #eceaff;
    --dim: #9b96c4;
    --violet: #8b5cf6;
    --cyan: #22d3ee;
    --good: #34d399;
    --bad: #fb7185;
    --line: #2c2c52;
  }
  * { box-sizing: border-box; }
  :host { display: block; }
  .pf-org {
    margin: 0;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    background: radial-gradient(1200px 600px at 50% -10%, #221a4d 0%, var(--bg) 55%);
    color: var(--ink);
    min-height: 100vh;
    border-radius: 18px;
  }
  .wrap { max-width: 560px; margin: 0 auto; padding: 20px 16px 60px; }
  header { text-align: center; margin: 10px 0 22px; }
  .logo { font-size: 13px; letter-spacing: 3px; color: var(--cyan); font-weight: 700; }
  h1 { font-size: 26px; margin: 6px 0 4px; }
  .sub { color: var(--dim); font-size: 14px; margin: 0; }
  .card {
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 16px;
    margin-bottom: 14px;
  }
  .card h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 1.5px; color: var(--dim); margin: 0 0 12px; }
  .row { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
  input[type=text], input[type=number], select {
    background: var(--card2);
    border: 1px solid var(--line);
    color: var(--ink);
    border-radius: 10px;
    padding: 10px 12px;
    font-size: 15px;
    width: 100%;
    outline: none;
  }
  input:focus, select:focus { border-color: var(--violet); }
  .seg { display: flex; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; flex-shrink: 0; }
  .seg button {
    background: var(--card2); color: var(--dim); border: 0; padding: 10px 14px;
    font-size: 13px; cursor: pointer; font-weight: 600;
  }
  .seg button.on-strong { background: var(--violet); color: #fff; }
  .seg button.on-new { background: var(--cyan); color: #06202a; }
  .icon-btn {
    background: var(--card2); border: 1px solid var(--line); color: var(--dim);
    border-radius: 10px; width: 40px; height: 42px; font-size: 18px; cursor: pointer; flex-shrink: 0;
  }
  .icon-btn:hover { color: var(--bad); }
  .add-btn {
    background: transparent; border: 1px dashed var(--line); color: var(--dim);
    border-radius: 10px; padding: 10px; width: 100%; font-size: 14px; cursor: pointer;
  }
  .add-btn:hover { color: var(--cyan); border-color: var(--cyan); }
  .rule {
    background: var(--card2); border: 1px solid var(--line); border-radius: 10px;
    padding: 10px 12px; margin-bottom: 8px; display: flex; justify-content: space-between;
    align-items: center; gap: 8px; font-size: 14px;
  }
  .rule span { flex: 1; }
  .rule button { background: none; border: none; color: var(--dim); font-size: 16px; cursor: pointer; }
  .rule button:hover { color: var(--bad); }
  .rule-form { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
  .rule-form .full { grid-column: 1 / -1; }
  .cta {
    background: linear-gradient(90deg, var(--violet), var(--cyan));
    color: #fff; border: 0; border-radius: 12px; padding: 14px;
    font-size: 16px; font-weight: 700; width: 100%; cursor: pointer;
    box-shadow: 0 6px 24px rgba(139, 92, 246, 0.35);
  }
  .cta:active { transform: translateY(1px); }
  .ghost {
    background: var(--card2); border: 1px solid var(--line); color: var(--ink);
    border-radius: 12px; padding: 12px; font-size: 15px; font-weight: 600;
    width: 100%; cursor: pointer;
  }
  .match {
    display: flex; align-items: baseline; gap: 10px; padding: 9px 4px;
    border-bottom: 1px solid var(--line); font-size: 15px;
  }
  .match:last-child { border-bottom: 0; }
  .match .num { color: var(--dim); width: 22px; flex-shrink: 0; }
  .match .vs { color: var(--violet); font-weight: 700; padding: 0 4px; }
  .counts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
  .chip {
    background: var(--card2); border: 1px solid var(--line); border-radius: 999px;
    padding: 4px 12px; font-size: 13px; color: var(--dim);
  }
  .chip b { color: var(--ink); }
  .ok { color: var(--good); font-size: 14px; margin-top: 12px; }
  .err {
    background: rgba(251, 113, 133, 0.1); border: 1px solid var(--bad);
    color: var(--bad); border-radius: 10px; padding: 12px; font-size: 14px; margin-top: 12px;
  }
  .btnrow { display: flex; gap: 8px; margin-top: 12px; }
  .foot { text-align: center; color: var(--dim); font-size: 12px; margin-top: 24px; }
  .hint { color: var(--dim); font-size: 13px; margin: 4px 0 0; }
  .copied { color: var(--good); }
  textarea {
    background: var(--card2); border: 1px solid var(--line); color: var(--ink);
    border-radius: 10px; padding: 10px 12px; font-size: 15px; width: 100%; outline: none;
    font-family: inherit; resize: vertical; line-height: 1.5;
  }
  textarea:focus { border-color: var(--violet); }
  .u-ok, .u-bad { font-size: 13px; margin-top: 6px; }
  .u-ok { color: var(--good); }
  .u-bad { color: var(--bad); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .chips button {
    background: var(--card2); border: 1px dashed var(--line); color: var(--dim);
    border-radius: 999px; padding: 5px 12px; font-size: 12px; cursor: pointer;
  }
  .chips button:hover { color: var(--cyan); border-color: var(--cyan); }
  .summary { color: var(--dim); font-size: 13px; margin: 4px 0 10px; }
`;

export const DRAW_MAKER_HTML = `<div class="pf-org"><div class="wrap">
  <header>
    <div class="logo">PLAYFORGE</div>
    <h1>Doubles Draw Maker</h1>
    <p class="sub">Set your players and rules. Get a correct draw every time.</p>
  </header>

  <div class="card">
    <h2>Players on the court</h2>
    <div id="players"></div>
    <button class="add-btn" id="addPlayer">+ Add player</button>
    <p class="hint">Mark strong and new players so teams stay balanced and new players get matches alongside strong partners.</p>
  </div>

  <div class="card">
    <h2>Session</h2>
    <div class="row">
      <input type="text" id="title" value="BPC Doubles" aria-label="Session title" />
      <input type="number" id="matchCount" value="12" min="1" max="12" style="width:90px; flex-shrink:0" aria-label="Matches" />
    </div>
    <p class="hint" id="planline">Matches on the court (max 12).</p>
  </div>

  <div class="card">
    <h2>Always enforced (nothing to type)</h2>
    <div class="u-ok">✓ Every player gets an exact, fair number of matches</div>
    <div class="u-ok">✓ New players get the extra matches, and play alongside strong partners</div>
    <div class="u-ok">✓ A strong pair never plays a new pair (no unfair draws)</div>
    <div class="u-ok">✓ Teams are otherwise balanced, and partners rotate</div>
    <p class="hint">These are built in. Only add rules below that are special to this session.</p>
  </div>

  <div class="card">
    <h2>Extra rules for this session</h2>
    <textarea id="rulesText" rows="5" spellcheck="false" aria-label="Rules, one per line" placeholder="Only if you have any. One per line, e.g. Harsh and Rashmi never pair up"></textarea>
    <div id="understood"></div>
    <p class="hint">Type rules in plain words, one per line. Every rule is checked back to you below, and a rule the tool can't read stops the draw instead of being skipped.</p>
    <div class="chips" id="examples"></div>
  </div>

  <button class="cta" id="generate">Generate draw</button>

  <div id="output"></div>

  <p class="foot">Built by PLAYFORGE for organisers like BPC · counts and rules are checked, not guessed</p>
</div>

</div>`;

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
