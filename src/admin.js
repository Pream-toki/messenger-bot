// The private admin page. Served by the same Worker at /admin.
// It needs the ADMIN_TOKEN secret. Without that secret the page is closed.

export function adminPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>mm-bot admin</title>
<style>
  :root {
    --canvas: #faf8f5;
    --surface: #ffffff;
    --surface-2: #f4f1ec;
    --border: #e6e1d8;
    --border-strong: #d1ccc2;
    --text: #1c1917;
    --text-2: #44403c;
    --muted: #78716c;
    --accent: #9a3412;
    --accent-2: #b45309;
    --accent-soft: #fef3e7;
    --ok: #15803d;
    --warn: #b45309;
    --bad: #b91c1c;
    --radius-sm: 6px;
    --radius-md: 10px;
    --radius-lg: 14px;
    --space-1: 4px;
    --space-2: 8px;
    --space-3: 12px;
    --space-4: 16px;
    --space-5: 24px;
    --space-6: 32px;
    --font-sans: system-ui, "Segoe UI", "Myanmar Text", sans-serif;
    --font-mono: ui-monospace, Consolas, "Myanmar Text", monospace;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --canvas: #09090b;
      --surface: #121215;
      --surface-2: #18181c;
      --border: rgba(255, 255, 255, 0.08);
      --border-strong: rgba(255, 255, 255, 0.16);
      --text: #f4f4f5;
      --text-2: #d4d4d8;
      --muted: #71717a;
      --accent: #f59e0b;
      --accent-2: #fbbf24;
      --accent-soft: rgba(245, 158, 11, 0.12);
      --ok: #4ade80;
      --warn: #fbbf24;
      --bad: #f87171;
    }
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body {
    font: 14px/1.55 var(--font-sans);
    color: var(--text);
    background: var(--canvas);
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
  }
  .num { font-variant-numeric: tabular-nums; font-family: var(--font-mono); }

  header {
    padding: var(--space-3) var(--space-5);
    border-bottom: 1px solid var(--border);
    display: flex;
    gap: var(--space-3);
    align-items: center;
    background: var(--surface);
    position: sticky;
    top: 0;
    z-index: 10;
  }
  header b { font-size: 16px; font-weight: 700; letter-spacing: -0.01em; }
  header .muted { color: var(--muted); font-size: 13px; }

  main { max-width: 960px; margin: 0 auto; padding: var(--space-5) var(--space-4); }

  nav {
    display: flex;
    gap: var(--space-1);
    flex-wrap: wrap;
    margin-bottom: var(--space-5);
    border-bottom: 1px solid var(--border);
    padding-bottom: var(--space-2);
  }
  nav button {
    border: 0;
    background: transparent;
    padding: 8px 12px;
    border-radius: var(--radius-sm);
    cursor: pointer;
    font: inherit;
    color: var(--text-2);
    transition: background-color 120ms ease-out, color 120ms ease-out;
  }
  nav button:hover { background: var(--surface-2); color: var(--text); }
  nav button.on { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
  nav button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

  textarea {
    width: 100%;
    min-height: 320px;
    padding: var(--space-3);
    font: 13px/1.6 var(--font-mono);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
    resize: vertical;
  }
  input[type=text], input[type=password], input[type=file] {
    width: 100%;
    padding: 10px var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    font: inherit;
    background: var(--surface);
    color: var(--text);
    transition: border-color 120ms ease-out, box-shadow 120ms ease-out;
  }
  input:focus, textarea:focus {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }

  .row { display: flex; gap: var(--space-2); align-items: center; margin: var(--space-3) 0; flex-wrap: wrap; }

  button.primary, button.plain {
    font: inherit;
    cursor: pointer;
    border-radius: var(--radius-md);
    padding: 9px 14px;
    transition: background-color 120ms ease-out, transform 80ms ease-out, border-color 120ms ease-out, filter 120ms ease-out;
    user-select: none;
  }
  button.primary {
    background: var(--accent);
    color: #fff;
    border: 1px solid var(--accent);
    font-weight: 600;
  }
  button.primary:hover { filter: brightness(1.08); }
  button.primary:active { transform: scale(0.97); }
  button.primary:disabled { opacity: 0.5; cursor: not-allowed; pointer-events: none; }
  button.primary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

  button.plain {
    background: transparent;
    border: 1px solid var(--border);
    color: var(--text-2);
  }
  button.plain:hover { background: var(--surface-2); border-color: var(--border-strong); color: var(--text); }
  button.plain:active { transform: scale(0.97); }
  button.plain:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

  .muted { color: var(--muted); font-size: 13px; line-height: 1.5; }
  .hide { display: none !important; }

  #chat {
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    padding: var(--space-3);
    height: 320px;
    overflow: auto;
    background: var(--surface);
  }
  .msg { margin: 8px 0; padding: 8px 12px; border-radius: 12px; max-width: 85%; white-space: pre-wrap; }
  .me { background: var(--accent-soft); margin-left: auto; color: var(--text); }
  .bot { background: var(--surface-2); }

  .logitem { border-bottom: 1px solid var(--border); padding: var(--space-2) 0; font-size: 13px; }
  .logitem:last-child { border-bottom: 0; }

  .card {
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    padding: var(--space-3);
    background: var(--surface);
  }
  .card .label { color: var(--muted); font-size: 12px; }
  .card .value { font-size: 22px; font-weight: 700; margin: 2px 0; letter-spacing: -0.02em; }
  .card .sub { color: var(--muted); font-size: 12px; }

  .progress {
    height: 8px;
    border-radius: 999px;
    background: var(--surface-2);
    overflow: hidden;
    border: 1px solid var(--border);
  }
  .progress > div { height: 100%; transition: width 200ms ease-out; }

  .panel {
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    padding: var(--space-4);
    background: var(--surface);
    margin-bottom: var(--space-4);
  }
  .panel b { font-size: 14px; }
  .panel-head { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-2); margin-bottom: var(--space-3); flex-wrap: wrap; }
  .panel-head h2, .panel-head h3 { margin: 0; }

  .login-card {
    max-width: 420px;
    margin: 64px auto 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    padding: var(--space-5);
    background: var(--surface);
  }

  .ctrl-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
    flex-wrap: wrap;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    padding: var(--space-3) var(--space-4);
    background: var(--surface);
    margin-bottom: var(--space-4);
  }
  .ctrl-actions { display: flex; gap: var(--space-2); align-items: center; }

  .grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
  }
  .field { display: flex; flex-direction: column; gap: 6px; margin-bottom: var(--space-3); }
  .field label { font-size: 12px; font-weight: 600; color: var(--text-2); }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    border: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--text-2);
  }
  .pill .dot { width: 7px; height: 7px; border-radius: 999px; background: var(--muted); }
  .pill.on .dot { background: var(--ok); }
  .pill.paused .dot { background: var(--warn); }

  .iconbtn { padding: 5px 11px; font-size: 12px; }
  h3 { font-size: 14px; font-weight: 600; margin: var(--space-4) 0 var(--space-2); color: var(--text); }
  h2 { font-size: 17px; font-weight: 700; margin: 0 0 var(--space-2); letter-spacing: -0.01em; }

  @media (max-width: 640px) {
    main { padding: var(--space-4) var(--space-3); }
    nav button { padding: 6px 10px; font-size: 13px; }
    .grid-2 { grid-template-columns: 1fr; }
    .login-card { margin-top: 24px; padding: var(--space-4); }
  }
</style>
</head>
<body>
<header>
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="color:var(--accent);flex-shrink:0"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
  <b>PO Smart</b>
  <span class="muted">mm-bot admin</span>
  <span style="margin-left:auto;display:flex;align-items:center;gap:8px">
    <span id="botpill" class="pill hide"><span class="dot"></span><span id="botpilltext"></span></span>
    <button class="plain iconbtn hide" id="signoutbtn">Sign out</button>
  </span>
</header>
<main>
  <section id="login" class="login-card">
    <h2>Sign in</h2>
    <p class="muted" style="margin-top:0">Paste the admin token. Stored in this browser only.</p>
    <div class="field">
      <label for="token">Admin token</label>
      <input id="token" type="password" placeholder="Enter ADMIN_TOKEN" autocomplete="off" aria-label="Admin token">
    </div>
    <div class="row" style="margin-bottom:0">
      <button class="primary" id="signin">Open admin</button>
      <span id="loginmsg" class="muted"></span>
    </div>
  </section>

  <section id="app" class="hide">
    <div class="ctrl-bar">
      <b id="botstate" class="num">Bot: checking…</b>
      <div class="ctrl-actions">
        <button class="plain iconbtn" id="pausebtn" title="Stops or resumes all automatic replies immediately">Pause bot</button>
        <button class="plain iconbtn" id="restartbtn" title="Clears reply cache and failure counter without redeploying">Restart bot</button>
      </div>
    </div>

    <nav aria-label="Admin sections">
      <button data-tab="home" class="on">Home</button>
      <button data-tab="people">People</button>
      <button data-tab="money">Money</button>
      <button data-tab="content">Content</button>
      <button data-tab="tools">Tools</button>
      <button data-tab="logs">Logs</button>
    </nav>

    <div id="tab-status">
      <div class="panel">
        <div class="panel-head">
          <h2>Overview</h2>
          <div class="row" style="margin:0">
            <span class="muted" id="statusat"></span>
            <button class="plain iconbtn" id="refreshstatus">Refresh</button>
          </div>
        </div>
        <div id="cards" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:var(--space-2)"></div>
        <h3>Daily reply limit</h3>
        <div class="progress"><div id="bar"></div></div>
        <p class="muted num" id="bartext" style="margin-bottom:0"></p>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>System notes</h3></div>
        <div id="notes" class="muted"></div>
      </div>
    </div>

    <div id="tab-facts" class="hide">
      <div class="panel">
        <div class="panel-head">
          <h2>Teach the bot</h2>
          <span class="muted">Quick-add a fact in plain Burmese</span>
        </div>
        <div id="teachlog" style="max-height:180px;overflow:auto;font-size:13px"></div>
        <div class="row" style="margin:8px 0 0">
          <input type="text" id="teachin" placeholder="ဥပမာ - Pre-GED ကို ဖေဖော်ဝါရီ ၁ ရက် စမယ်" style="flex:1;min-width:200px">
          <button class="primary" id="teachbtn">Add fact</button>
        </div>
      </div>
      <div class="panel">
        <div class="panel-head">
          <h2>Knowledge base</h2>
          <span class="muted">Saved live to KV — no redeploy needed</span>
        </div>
        <textarea id="facts"></textarea>
        <div class="row" style="margin-bottom:0">
          <button class="primary" id="savefacts">Save facts</button>
          <button class="plain" id="undofacts">Undo last</button>
          <button class="plain" id="restore">Restore default</button>
          <button class="plain" id="export">Download backup</button>
          <span id="factsmsg" class="muted"></span>
        </div>
      </div>
    </div>

    <div id="tab-students" class="hide">
      <div class="panel">
        <div class="panel-head">
          <h2>Students</h2>
          <span class="muted" id="statsline">Loading…</span>
        </div>
        <p class="muted" style="margin-top:0">Paste Excel/TSV rows (name, phone, course, fee, discount, start date, note).</p>
        <textarea id="importtext" style="min-height:110px" placeholder="Aung Aung\t09970000000\tGED\t185000\t10000\t2027-01-05"></textarea>
        <div class="row">
          <button class="primary" id="importbtn">Add students</button>
          <span id="importmsg" class="muted"></span>
        </div>
        <div class="row">
          <input id="search" type="text" placeholder="Search name, phone or course" style="flex:1;min-width:180px">
          <button class="plain" id="searchbtn">Search</button>
          <button class="plain" id="exportstudents">Export CSV</button>
        </div>
        <div id="students"></div>
      </div>
    </div>

    <div id="tab-leads" class="hide">
      <div class="panel">
        <div class="panel-head">
          <h2>Leads</h2>
          <button class="plain iconbtn" id="reloadleads">Reload</button>
        </div>
        <div id="leads"></div>
        <h3>Follow up (quiet 1+ day)</h3>
        <div id="followups"></div>
      </div>
    </div>

    <div id="tab-money" class="hide">
      <div class="panel">
        <div class="panel-head">
          <h2>Payment &amp; schedule settings</h2>
          <span class="muted">Public payment page: <b>/pay</b></span>
        </div>
        <div class="grid-2">
          <div class="field">
            <label for="paynumber">KBZPay / MMQR number</label>
            <input type="text" id="paynumber" placeholder="09...">
          </div>
          <div class="field">
            <label for="payname">Account name</label>
            <input type="text" id="payname" placeholder="Account holder name">
          </div>
          <div class="field">
            <label for="paywave">Wave number (optional)</label>
            <input type="text" id="paywave" placeholder="09...">
          </div>
          <div class="field">
            <label for="payowner">Owner Messenger PSID (9pm report)</label>
            <input type="text" id="payowner" placeholder="PSID">
          </div>
          <div class="field">
            <label for="paydate">Class start date</label>
            <input type="text" id="paydate" placeholder="2027-01-05">
          </div>
          <div class="field">
            <label for="payjoin">Zoom / class link</label>
            <input type="text" id="payjoin" placeholder="https://zoom.us/...">
          </div>
          <div class="field">
            <label for="quietfrom">Quiet hours from (MMT)</label>
            <input type="text" id="quietfrom" placeholder="22:00">
          </div>
          <div class="field">
            <label for="quietto">Quiet hours to (MMT)</label>
            <input type="text" id="quietto" placeholder="07:00">
          </div>
        </div>
        <div class="field">
          <label for="payqr">QR image link (or upload below)</label>
          <input type="text" id="payqr" placeholder="/api/images/...">
        </div>
        <div class="row" style="margin-top:0">
          <input type="file" id="qrFile" accept="image/jpeg,image/png,image/webp" style="flex:1;min-width:200px">
          <button class="plain iconbtn" id="qrUpload">Upload QR</button>
          <span class="muted" id="qrMsg"></span>
        </div>
        <div class="field">
          <label for="paynext">Post-payment instructions</label>
          <textarea id="paynext" style="min-height:100px" placeholder="Zoom link, start date, what to send next..."></textarea>
        </div>
        <div class="row" style="margin-bottom:0">
          <button class="primary" id="savepay">Save payment info</button>
          <span id="paymsg" class="muted"></span>
        </div>
      </div>
      <div class="panel">
        <div class="panel-head">
          <h2>Waiting to confirm</h2>
          <div class="row" style="margin:0">
            <button class="plain iconbtn" id="reloadpay">Reload</button>
            <button class="plain iconbtn" id="exportpayments">Export CSV</button>
          </div>
        </div>
        <div id="paylist"></div>
      </div>
    </div>

    <div id="tab-photos" class="hide">
      <div class="panel">
        <div class="panel-head">
          <h2>Auto-send pictures</h2>
          <span class="muted">Sent when a message matches any keyword</span>
        </div>
        <div class="grid-2">
          <div class="field">
            <label for="picTitle">Title</label>
            <input type="text" id="picTitle" placeholder="Price list GED">
          </div>
          <div class="field">
            <label for="picKeys">Keywords (comma separated)</label>
            <input type="text" id="picKeys" placeholder="ဈေးနှုန်း, price, fee">
          </div>
        </div>
        <div class="row">
          <input type="file" id="picFile" accept="image/jpeg,image/png,image/webp" style="flex:1;min-width:200px">
          <button class="primary" id="picUpload">Upload picture</button>
          <span class="muted" id="picMsg"></span>
        </div>
        <div id="picList"></div>
      </div>
    </div>

    <div id="tab-persona" class="hide">
      <div class="panel">
        <div class="panel-head">
          <h2>Tone &amp; persona</h2>
          <span class="muted">Secret &amp; price rules stay enforced</span>
        </div>
        <textarea id="persona" style="min-height:220px"></textarea>
        <div class="row" style="margin-bottom:0">
          <button class="primary" id="savepersona">Save tone</button>
          <span id="personamsg" class="muted"></span>
        </div>
      </div>
    </div>

    <div id="tab-chat" class="hide">
      <div class="panel">
        <div class="panel-head">
          <h2>Test chat</h2>
          <span class="muted">Local sandbox — never sends to Messenger</span>
        </div>
        <div id="chat"></div>
        <div class="row" style="margin-bottom:0">
          <input id="ask" type="text" placeholder="Ask as a customer, e.g. ဈေးနှုန်း ဘယ်လောက်လဲ" style="flex:1;min-width:200px">
          <button class="primary" id="send">Send</button>
        </div>
      </div>
    </div>

    <div id="tab-log" class="hide">
      <div class="panel">
        <div class="panel-head">
          <h2>Recent messages</h2>
          <div class="row" style="margin:0">
            <span class="muted">Last 40 · no names or IDs</span>
            <button class="plain iconbtn" id="reload">Reload</button>
          </div>
        </div>
        <div id="log"></div>
      </div>
    </div>
  </section>
</main>
<script>
const $ = (id) => document.getElementById(id);
let token = localStorage.getItem("mmbot_admin") || "";

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { "content-type": "application/json", "x-admin-token": token, ...(opts.headers || {}) },
  });
  if (!res.ok) throw new Error((await res.text()).slice(0, 200) || res.status);
  return res.json();
}

function msg(el, text) { el.textContent = text; }

async function downloadCsv(path, filename) {
  const res = await fetch(path, { headers: { "x-admin-token": token } });
  if (!res.ok) throw new Error((await res.text()).slice(0, 200) || res.status);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

async function withBusy(btn, fn) {
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  try { await fn(); } finally { btn.disabled = false; }
}

async function load() {
  const s = await api("/api/state");
  $("facts").value = s.facts;
  $("persona").value = s.persona;
  $("login").classList.add("hide");
  $("app").classList.remove("hide");
  $("botpill").classList.remove("hide");
  $("signoutbtn").classList.remove("hide");
  showBotState(s.settings);
  loadStatus();
}

function showBotState(s) {
  if (!s) return;
  $("botstate").textContent = (s.paused ? "Bot: PAUSED" : "Bot: ON") +
    " · " + (s.usedToday || 0) + " / " + (s.dailyCap || 50) + " replies today";
  $("pausebtn").textContent = s.paused ? "Start bot" : "Pause bot";
  const pill = $("botpill");
  pill.classList.toggle("on", !s.paused);
  pill.classList.toggle("paused", !!s.paused);
  $("botpilltext").textContent = s.paused ? "Paused" : "Live";
}

$("signoutbtn").onclick = () => {
  localStorage.removeItem("mmbot_admin");
  token = "";
  $("token").value = "";
  $("app").classList.add("hide");
  $("botpill").classList.add("hide");
  $("signoutbtn").classList.add("hide");
  $("login").classList.remove("hide");
  msg($("loginmsg"), "");
};

$("pausebtn").onclick = () => withBusy($("pausebtn"), async () => {
  const s = await api("/api/state");
  const r = await api("/api/pause", { method: "POST", body: JSON.stringify({ paused: !s.settings.paused }) });
  showBotState({ paused: r.paused, usedToday: s.settings.usedToday, dailyCap: s.settings.dailyCap });
});

$("restartbtn").onclick = () => withBusy($("restartbtn"), async () => {
  if (!confirm("Soft restart? Clears cache, failure counter, and unpauses the bot.")) return;
  try {
    await api("/api/restart", { method: "POST" });
    const s = await api("/api/state");
    showBotState(s.settings);
    msg($("statusat"), "Restarted.");
  } catch (e) { msg($("statusat"), "Failed: " + e.message); }
});

$("signin").onclick = () => withBusy($("signin"), async () => {
  token = $("token").value.trim();
  try { await load(); localStorage.setItem("mmbot_admin", token); }
  catch (e) { msg($("loginmsg"), "Wrong token: " + e.message); }
});
$("token").addEventListener("keydown", (e) => { if (e.key === "Enter") $("signin").click(); });

if (token) load().catch(() => msg($("loginmsg"), "Token expired. Paste it again."));

const TABS = ["status", "facts", "students", "leads", "money", "photos", "persona", "chat", "log"];
const GROUPS = {
  home: ["status"],
  people: ["students", "leads"],
  money: ["money"],
  content: ["facts", "photos", "persona"],
  tools: ["chat"],
  logs: ["log"],
};
document.querySelectorAll("nav button").forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll("nav button").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    const show = GROUPS[b.dataset.tab] || [];
    TABS.forEach((t) => $("tab-" + t).classList.toggle("hide", !show.includes(t)));
    if (show.includes("status")) loadStatus();
    if (show.includes("students")) { loadStudents($("search").value); loadStats(); }
    if (show.includes("leads")) loadLeads();
    if (show.includes("money")) loadMoney();
    if (show.includes("photos")) loadPhotos();
    if (show.includes("log")) loadLog();
  };
});

$("savefacts").onclick = async () => {
  try { await api("/api/facts", { method: "PUT", body: JSON.stringify({ facts: $("facts").value }) }); msg($("factsmsg"), "Saved."); }
  catch (e) { msg($("factsmsg"), "Failed: " + e.message); }
};

$("undofacts").onclick = async () => {
  try { const r = await api("/api/undo", { method: "POST" }); if (r.facts) $("facts").value = r.facts; msg($("factsmsg"), r.say || "Undone."); }
  catch (e) { msg($("factsmsg"), "Failed: " + e.message); }
};

$("restore").onclick = async () => {
  if (!confirm("Replace the live facts with the file version?")) return;
  try { await api("/api/facts", { method: "DELETE" }); await load(); msg($("factsmsg"), "Restored from file."); }
  catch (e) { msg($("factsmsg"), "Failed: " + e.message); }
};

$("export").onclick = () => {
  const blob = new Blob([$("facts").value], { type: "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "facts-backup.txt";
  a.click();
};

$("savepersona").onclick = async () => {
  try { await api("/api/persona", { method: "PUT", body: JSON.stringify({ persona: $("persona").value }) }); msg($("personamsg"), "Saved."); }
  catch (e) { msg($("personamsg"), "Failed: " + e.message); }
};

// ---------------------------------------------------------------- students

function esc(v) {
  return String(v == null ? "" : v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// ------------------------------------------------------------------ status

function card(label, value, sub) {
  return '<div class="card">' +
    '<div class="label">' + label + '</div>' +
    '<div class="value num">' + value + '</div>' +
    '<div class="sub">' + (sub || "") + '</div></div>';
}

async function loadStatus() {
  let s;
  try { s = await api("/api/health"); } catch (e) { $("notes").textContent = "Cannot read status: " + e.message; return; }

  const busy = (s.activeNow || 0) >= 5;
  const state = s.paused ? "PAUSED" : s.quiet ? "night quiet" : "ON";
  $("cards").innerHTML =
    card("Bot", state, s.model || "") +
    card("Replies today", (s.usedToday || 0) + " / " + (s.dailyCap || 280), "limit is the cap") +
    card("People writing now", s.activeNow || 0, busy ? "busy" : "calm") +
    card("Messages today", s.messagesToday || 0, "questions received") +
    card("Leads", s.leads || 0, "all time") +
    card("Students", s.students || 0, (s.paid || 0) + " paid") +
    card("To check", s.pending || 0, "payments waiting") +
    card("Money in", Number(s.money || 0).toLocaleString() + " K", "confirmed") +
    card("Send errors", s.failures || 0, (s.failures ? "check the log" : "none"));

  const pct = Math.min(100, Math.round(((s.usedToday || 0) / (s.dailyCap || 280)) * 100));
  $("bar").style.width = pct + "%";
  $("bar").style.background = pct > 85 ? "var(--bad)" : pct > 60 ? "var(--warn)" : "var(--ok)";
  $("bartext").textContent = pct + "% of today's free replies used. " + (s.lastMessageAt ? "Last message: " + s.lastMessageAt + " UTC." : "");

  $("statusat").textContent = "Checked at " + new Date().toLocaleTimeString();
  $("notes").textContent = s.db
    ? "Free plan: about 280 replies a day (Groq, 2 models, ~1.4k tokens each). KV allows ~500/day. Gemini is backup only."
    : "No database yet. The panel shows what it can.";
}
$("refreshstatus").onclick = loadStatus;
setInterval(function () { if (!$("tab-status").classList.contains("hide")) loadStatus(); }, 10000);

async function loadStudents(q = "") {
  const r = await api("/api/students?q=" + encodeURIComponent(q));
  const box = $("students");
  if (!r.db) { box.textContent = "No database yet. Run the migration command in the terminal."; return; }
  if (!r.students.length) { box.textContent = "No students yet. Paste rows above."; return; }
  function cell(field, value, width) {
    return '<td><input data-f="' + field + '" value="' + esc(value) + '" style="width:' + width + '"></td>';
  }
  const STATUS = [
    ["new", "new"],
    ["registered", "registered"],
    ["paid", "paid ✓"],
    ["cancelled", "cancelled"],
  ];
  function statusCell(s) {
    const now = s.status || "new";
    return '<td><select data-f="status" style="width:110px">' +
      STATUS.map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === now ? " selected" : "") + '>' + o[1] + "</option>";
      }).join("") + "</select></td>";
  }
  box.innerHTML = '<table style="width:100%;border-collapse:collapse;font-size:13px">' +
    '<tr><th align="left">Name</th><th>Phone</th><th>Course</th><th>Fee</th><th>Discount</th><th>Start</th><th>Status</th><th></th></tr>' +
    r.students.map(function (s) {
      return '<tr data-id="' + s.id + '">' +
        cell("name", s.name, "100%") + cell("phone", s.phone, "100%") + cell("course", s.course, "100%") +
        cell("fee", s.fee, "80px") + cell("discount", s.discount, "70px") + cell("start_date", s.start_date, "100px") +
        statusCell(s) +
        '<td><button class="plain iconbtn" data-save="' + s.id + '">Save</button> ' +
        '<button class="plain iconbtn" data-del="' + s.id + '" aria-label="Delete student">×</button></td></tr>';
    }).join("") + "</table>";

  box.querySelectorAll("[data-save]").forEach((b) => {
    b.onclick = async () => {
      const tr = b.closest("tr");
      const patch = {};
      tr.querySelectorAll("input, select").forEach((i) => (patch[i.dataset.f] = i.value));
      patch.fee = Number(patch.fee || 0);
      patch.discount = Number(patch.discount || 0);
      try { await api("/api/students/" + b.dataset.save, { method: "PUT", body: JSON.stringify(patch) }); b.textContent = "Saved"; }
      catch (e) { b.textContent = "Error"; }
    };
  });
  box.querySelectorAll("[data-del]").forEach((b) => {
    b.onclick = async () => {
      if (!confirm("Delete this student?")) return;
      await api("/api/students/" + b.dataset.del, { method: "DELETE" });
      loadStudents($("search").value);
    };
  });
}

async function loadStats() {
  try {
    const s = await api("/api/stats");
    $("statsline").textContent = s.db
      ? s.students + " students · paid " + (s.paid || 0) + " · registered " + (s.registered || 0) +
        " · cancelled " + (s.cancelled || 0) + " · " + s.leads + " people wrote · " + s.today + " messages today"
      : "No database yet.";
  } catch { $("statsline").textContent = "Stats not available."; }
}

$("importbtn").onclick = async () => {
  try {
    const r = await api("/api/students/import", { method: "POST", body: JSON.stringify({ text: $("importtext").value }) });
    msg($("importmsg"), "Added " + r.added + " students.");
    $("importtext").value = "";
    loadStudents(); loadStats();
  } catch (e) { msg($("importmsg"), "Failed: " + e.message); }
};
$("searchbtn").onclick = () => loadStudents($("search").value);
$("search").addEventListener("keydown", (e) => { if (e.key === "Enter") loadStudents($("search").value); });
$("exportstudents").onclick = async () => {
  try { await downloadCsv("/api/students/export", "students.csv"); }
  catch (e) { msg($("importmsg"), "Failed: " + e.message); }
};

// ------------------------------------------------------------------- leads

async function loadLeads() {
  const r = await api("/api/leads");
  const box = $("leads");
  const fu = $("followups");
  if (!r.db) { box.textContent = "No database yet."; fu.textContent = ""; return; }
  const line = function (l) {
    return '<div class="logitem"><b>' + esc(l.stage) + '</b> · ' + esc(l.last_text || "") +
      '<br><span class="muted">' + esc(l.phone || "no phone") + " · asked " + l.count +
      " time(s) · " + esc(l.last_at) + "</span> " +
      '<button class="plain iconbtn" data-add="' + esc(l.psid) + '">Add as student</button></div>';
  };
  box.innerHTML = r.leads.length ? r.leads.map(line).join("") : "Nobody yet.";
  box.querySelectorAll("[data-add]").forEach(function (b) {
    b.onclick = async function () {
      try {
        const made = await api("/api/students/from-lead", { method: "POST", body: JSON.stringify({ psid: b.dataset.add }) });
        b.textContent = made.phone ? "Added " + made.phone : "Added";
        loadStats();
      } catch (e) { b.textContent = "Failed"; }
    };
  });
  fu.innerHTML = r.followUps.length
    ? r.followUps.map(function (l) {
        return '<div class="logitem"><b>' + esc(l.stage) + '</b> · ' + esc(l.last_text || "") +
          '<br><span class="muted">' + esc(l.phone || "no phone") + " · " + esc(l.last_at) + "</span> " +
          '<button class="plain iconbtn" data-done="' + esc(l.psid) + '">Mark done</button></div>';
      }).join("")
    : "Nothing to chase today.";
  fu.querySelectorAll("[data-done]").forEach(function (b) {
    b.onclick = async function () {
      try {
        await api("/api/leads/done", { method: "POST", body: JSON.stringify({ psid: b.dataset.done }) });
        b.closest(".logitem").remove();
      } catch (e) { b.textContent = "Failed"; }
    };
  });
}
$("reloadleads").onclick = loadLeads;

// ------------------------------------------------------------------ photos

async function loadPhotos() {
  const box = $("picList");
  try {
    const r = await api("/api/images");
    if (!r.db) { box.textContent = "No database yet."; return; }
    if (!r.images.length) { box.textContent = "No pictures yet."; return; }
    box.innerHTML = r.images.map(function (p) {
      return '<div class="logitem" style="display:flex;gap:var(--space-3);align-items:center">' +
        '<img src="' + r.base + '/img/' + p.id + '" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:var(--radius-sm);border:1px solid var(--border)">' +
        '<div style="flex:1"><b>' + esc(p.title) + '</b><br><span class="muted">' + esc(p.keys) +
        " · " + Math.round((p.size || 0) / 1024) + " KB</span></div>" +
        '<button class="plain iconbtn" data-delpic="' + p.id + '" aria-label="Delete picture">×</button></div>';
    }).join("");
    box.querySelectorAll("[data-delpic]").forEach(function (b) {
      b.onclick = async function () {
        if (!confirm("Delete this picture?")) return;
        await api("/api/images/" + b.dataset.delpic, { method: "DELETE" });
        loadPhotos();
      };
    });
  } catch (e) { box.textContent = "Could not load pictures."; }
}

$("picUpload").onclick = function () {
  const f = $("picFile").files[0];
  if (!f) { msg($("picMsg"), "Choose a picture first."); return; }
  if (!($("picTitle").value.trim()) || !($("picKeys").value.trim())) { msg($("picMsg"), "Title and keywords are required."); return; }
  if (f.size > 2000000) { msg($("picMsg"), "Picture is bigger than 2 MB."); return; }
  const reader = new FileReader();
  msg($("picMsg"), "Uploading…");
  reader.onload = async function () {
    const data = String(reader.result).split(",")[1] || "";
    try {
      await api("/api/images", {
        method: "POST",
        body: JSON.stringify({ title: $("picTitle").value, keys: $("picKeys").value, mime: f.type, data: data }),
      });
      msg($("picMsg"), "Uploaded.");
      $("picTitle").value = ""; $("picKeys").value = ""; $("picFile").value = "";
      loadPhotos();
    } catch (e) { msg($("picMsg"), "Failed: " + e.message); }
  };
  reader.readAsDataURL(f);
};

// ------------------------------------------------------------------- money

async function loadMoney() {
  try {
    const info = await api("/api/payinfo");
    $("paynumber").value = info.number || "";
    $("payname").value = info.name || "";
    $("paywave").value = info.wave || "";
    $("payqr").value = info.qr || "";
    $("paynext").value = info.next || "";
    $("payowner").value = info.owner || "";
    $("quietfrom").value = info.quietFrom || "";
    $("quietto").value = info.quietTo || "";
    $("paydate").value = info.classDate || "";
    $("payjoin").value = info.join || "";
  } catch (e) { /* ignore */ }

  const box = $("paylist");
  try {
    const r = await api("/api/payments");
    if (!r.db) { box.textContent = "No database yet."; return; }
    if (!r.pending.length) { box.textContent = "Nothing waiting."; return; }
    box.innerHTML = r.pending.map(function (p) {
      return '<div class="logitem"><b>' + esc(p.name || "?") + " · " + p.amount + ' kyat</b> · ' + esc(p.method || "") +
        '<br><span class="muted">' + esc(p.phone) + " · " + esc(p.course || "") + " · " + esc(p.note || "no ref") +
        " · " + esc(p.created_at) + "</span> " +
        '<button class="plain iconbtn" data-ok="' + p.id + '">Confirm paid</button> ' +
        '<button class="plain iconbtn" data-no="' + p.id + '">Not paid</button></div>';
    }).join("");

    box.querySelectorAll("[data-ok]").forEach(function (b) {
      b.onclick = async function () {
        await api("/api/payments/" + b.dataset.ok, { method: "PUT", body: JSON.stringify({ status: "confirmed" }) });
        loadMoney(); loadStats();
      };
    });
    box.querySelectorAll("[data-no]").forEach(function (b) {
      b.onclick = async function () {
        await api("/api/payments/" + b.dataset.no, { method: "PUT", body: JSON.stringify({ status: "rejected" }) });
        loadMoney();
      };
    });
  } catch (e) { box.textContent = "Could not load payments."; }
}

$("savepay").onclick = async () => {
  try {
    await api("/api/payinfo", {
      method: "PUT",
      body: JSON.stringify({
        number: $("paynumber").value, name: $("payname").value,
        wave: $("paywave").value, qr: $("payqr").value,
        next: $("paynext").value,
        owner: $("payowner").value, classDate: $("paydate").value, join: $("payjoin").value,
        quietFrom: $("quietfrom").value, quietTo: $("quietto").value,
      }),
    });
    msg($("paymsg"), "Saved. Open /pay to check.");
  } catch (e) { msg($("paymsg"), "Failed: " + e.message); }
};
$("reloadpay").onclick = loadMoney;
$("exportpayments").onclick = async () => {
  try { await downloadCsv("/api/payments/export", "payments.csv"); }
  catch (e) { msg($("paymsg"), "Failed: " + e.message); }
};

$("qrUpload").onclick = function () {
  const f = $("qrFile").files[0];
  if (!f) { msg($("qrMsg"), "Choose a picture first."); return; }
  if (f.size > 2000000) { msg($("qrMsg"), "Picture is bigger than 2 MB."); return; }
  const reader = new FileReader();
  msg($("qrMsg"), "Uploading…");
  reader.onload = async function () {
    const data = String(reader.result).split(",")[1] || "";
    try {
      const r = await api("/api/images", {
        method: "POST",
        body: JSON.stringify({ title: "Payment QR", keys: "qr, payment, pay", mime: f.type, data: data }),
      });
      $("payqr").value = r.url;
      msg($("qrMsg"), "Uploaded. Now click Save payment info.");
      $("qrFile").value = "";
    } catch (e) { msg($("qrMsg"), "Failed: " + e.message); }
  };
  reader.readAsDataURL(f);
};

// ------------------------------------------------------------ teach chat

function teachLine(who, text) {
  const d = document.createElement("div");
  d.style.margin = "4px 0";
  const b = document.createElement("b");
  b.style.opacity = ".6";
  b.textContent = (who === "me" ? "You" : "Bot") + ": ";
  d.appendChild(b);
  d.appendChild(document.createTextNode(text));
  $("teachlog").appendChild(d);
  $("teachlog").scrollTop = 1e9;
}

async function teach() {
  const said = $("teachin").value.trim();
  if (!said) return;
  $("teachin").value = "";
  teachLine("me", said);
  try {
    const r = await api("/api/teach", { method: "POST", body: JSON.stringify({ message: said }) });
    if (r.error) { teachLine("bot", "⚠ " + r.error); return; }
    teachLine("bot", r.say);
    if (r.facts) $("facts").value = r.facts;
  } catch (e) { teachLine("bot", "⚠ " + e.message); }
}
$("teachbtn").onclick = teach;
$("teachin").addEventListener("keydown", function (e) { if (e.key === "Enter") teach(); });

function add(role, text) {
  const d = document.createElement("div");
  d.className = "msg " + role;
  d.textContent = text;
  $("chat").appendChild(d);
  $("chat").scrollTop = 1e9;
}

async function send() {
  const text = $("ask").value.trim();
  if (!text) return;
  $("ask").value = "";
  add("me", text);
  add("bot", "…");
  const last = $("chat").lastChild;
  try {
    const r = await api("/api/test", { method: "POST", body: JSON.stringify({ message: text }) });
    last.textContent = r.reply;
  } catch (e) { last.textContent = "Error: " + e.message; }
}
$("send").onclick = send;
$("ask").addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });

async function loadLog() {
  const r = await api("/api/log");
  $("log").innerHTML = "";
  if (!r.items.length) { $("log").textContent = "No messages yet."; return; }
  for (const it of r.items) {
    const d = document.createElement("div");
    d.className = "logitem";
    d.textContent = (it.at || "") + "  ·  " + it.q + "  →  " + it.a;
    $("log").appendChild(d);
  }
}
$("reload").onclick = loadLog;
document.querySelector('[data-tab="logs"]').addEventListener("click", loadLog);
</script>
</body>
</html>`;
}
