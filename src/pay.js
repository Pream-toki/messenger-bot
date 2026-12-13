// Public payment page. No gateway account needed: the customer pays by
// KBZPay / Wave / bank QR, then tells us here, and the owner confirms in /admin.

const CSS = `
  body{margin:0;background:#f6f5f2;color:#1d1d1b;font:16px/1.6 system-ui,"Segoe UI",Padauk,sans-serif}
  main{max-width:520px;margin:0 auto;padding:28px 18px 70px}
  h1{font-size:23px;margin:0 0 4px}h2{font-size:16px;margin:24px 0 8px}
  .card{background:#fff;border:1px solid #e2ded4;border-radius:14px;padding:16px;margin:14px 0}
  .muted{color:#6b6b66;font-size:13px}
  label{display:block;font-size:13px;margin:10px 0 4px;color:#4a4a45}
  input,select{width:100%;padding:11px;border:1px solid #ddd8ce;border-radius:10px;font:inherit;background:#fff}
  button{margin-top:14px;width:100%;padding:13px;border:0;border-radius:11px;background:#0b6b4f;color:#fff;font:inherit;font-weight:600}
  .qr{display:block;max-width:230px;margin:10px auto;border-radius:12px}
  .ok{background:#e7f6ee;border:1px solid #b8e0c9;color:#0b6b4f;padding:12px;border-radius:10px;margin-top:12px}
  .err{background:#fdeaea;border:1px solid #f0c0c0;color:#8a1f1f;padding:12px;border-radius:10px;margin-top:12px}
`;

const esc = (v) =>
  String(v == null ? "" : v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function payPage(info = {}) {
  const number = info.number || "—";
  const name = info.name || "PO Smart Education";
  const qr = info.qr ? `<img class="qr" src="${esc(info.qr)}" alt="payment QR">` : "";
  const wave = info.wave ? `<p class="muted">Wave Money: <b>${esc(info.wave)}</b></p>` : "";

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pay class fee — PO Smart Education</title><style>${CSS}</style></head>
<body><main>
  <h1>Class fee payment</h1>
  <p class="muted">PO SMART EDUCATION · GED and Pre-GED</p>

  <div class="card">
    <h2 style="margin-top:0">1. Pay by KBZPay or bank QR</h2>
    <p>KBZPay / MMQR number: <b>${esc(number)}</b><br>Account name: <b>${esc(name)}</b></p>
    ${wave}
    ${qr}
    <p class="muted">Open your wallet, scan the QR or send to the number, then fill the form below.</p>
  </div>

  <div class="card">
    <h2 style="margin-top:0">2. Tell us about the payment</h2>
    <form id="f">
      <label>Full name</label>
      <input name="name" required autocomplete="name">
      <label>Phone number used to pay</label>
      <input name="phone" required inputmode="tel" placeholder="09xxxxxxxxx">
      <label>Class</label>
      <select name="course">
        <option value="GED">GED (5 months)</option>
        <option value="Pre-GED">Pre-GED (3 months)</option>
      </select>
      <label>Amount you paid (kyat)</label>
      <input name="amount" inputmode="numeric" value="185000" required>
      <label>Paid with</label>
      <select name="method">
        <option>KBZPay</option><option>Wave Money</option><option>Bank transfer</option><option>AyaPay</option><option>Cash</option>
      </select>
      <label>Payment reference / last 4 digits (if any)</label>
      <input name="note" placeholder="optional">
      <button type="submit">Send to the school</button>
      <div id="msg"></div>
    </form>
    <p class="muted">We check and confirm within a day. You will get a message on Messenger.</p>
  </div>
</main>
<script>
document.getElementById("f").addEventListener("submit", async function (e) {
  e.preventDefault();
  const box = document.getElementById("msg");
  box.className = ""; box.textContent = "Sending…";
  const body = {};
  new FormData(e.target).forEach(function (v, k) { body[k] = v; });
  try {
    const r = await fetch("/api/pay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || "failed");
    box.className = "ok";
    box.textContent = "Thank you. We received your payment note. The school will confirm it soon.";
    e.target.reset();
  } catch (err) {
    box.className = "err";
    box.textContent = "Could not send: " + err.message;
  }
});
</script></body></html>`;
}
