// Database helpers. Cloudflare D1 (SQLite). Everything here is best effort:
// if the DB is missing or slow, the bot still replies.

// ---------------------------------------------------------------- students

/**
 * Read a paste from Excel (TSV) or a CSV file.
 * First line may be a header. Columns: name, phone, course, fee, discount, start_date, note
 */
export function parseStudents(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const split = (line) => (line.includes("\t") ? line.split("\t") : line.split(",")).map((c) => c.trim().replace(/^"|"$/g, ""));

  const first = split(lines[0]).map((c) => c.toLowerCase());
  const looksLikeHeader = first.some((c) => ["name", "phone", "course", "fee", "နာမည်"].includes(c));
  const rows = looksLikeHeader ? lines.slice(1) : lines;

  const toInt = (v) => {
    const n = Number(String(v || "").replace(/[^\d.-]/g, ""));
    return Number.isFinite(n) ? Math.round(n) : 0;
  };

  return rows
    .map((line) => {
      const c = split(line);
      return {
        name: c[0] || "",
        phone: c[1] || "",
        course: c[2] || "",
        fee: toInt(c[3]),
        discount: toInt(c[4]),
        start_date: c[5] || "",
        note: c[6] || "",
      };
    })
    .filter((s) => s.name);
}

export async function listStudents(db, query = "") {
  const q = String(query || "").trim();
  if (!q) {
    const { results } = await db.prepare("SELECT * FROM students ORDER BY id DESC LIMIT 300").all();
    return results || [];
  }
  const like = `%${q}%`;
  const { results } = await db
    .prepare("SELECT * FROM students WHERE name LIKE ?1 OR phone LIKE ?1 OR course LIKE ?1 ORDER BY id DESC LIMIT 300")
    .bind(like)
    .all();
  return results || [];
}

export async function addStudents(db, students) {
  let added = 0;
  for (const s of students) {
    await db
      .prepare(
        "INSERT INTO students (name, phone, course, fee, discount, start_date, note) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(s.name, s.phone, s.course, s.fee, s.discount, s.start_date, s.note)
      .run();
    added += 1;
  }
  return added;
}

export async function updateStudent(db, id, patch) {
  const allowed = ["name", "phone", "course", "fee", "discount", "start_date", "note", "stage", "status"];
  const sets = [];
  const args = [];
  for (const key of allowed) {
    if (patch[key] !== undefined) {
      sets.push(`${key} = ?`);
      args.push(patch[key]);
    }
  }
  if (!sets.length) return false;
  args.push(id);
  await db
    .prepare(`UPDATE students SET ${sets.join(", ")}, updated_at = datetime('now') WHERE id = ?`)
    .bind(...args)
    .run();
  return true;
}

export const STATUSES = ["new", "registered", "paid", "cancelled"];

/** Turn a Messenger lead into a student row, so the paid list stays in one place. */
export async function studentFromLead(db, psid) {
  const lead = await db.prepare("SELECT psid, phone FROM leads WHERE psid = ?").bind(psid).first();
  if (!lead) return null;
  const res = await db
    .prepare("INSERT INTO students (name, phone, note, status) VALUES (?, ?, ?, 'registered')")
    .bind("", lead.phone || "", "from Messenger " + String(psid).slice(-6))
    .run();
  await db.prepare("UPDATE leads SET stage = 'signed' WHERE psid = ?").bind(psid).run();
  return { id: res.meta && res.meta.last_row_id, phone: lead.phone || "" };
}

export async function deleteStudent(db, id) {
  await db.prepare("DELETE FROM students WHERE id = ?").bind(id).run();
}

// ------------------------------------------------------------------- leads

// Cheap rules, no model call: guess what the customer wants.
export function guessStage(text, current = "new") {
  const t = String(text || "");
  if (/(လူနဲ့|လူကို|ဖုန်းနံပါတ်|ဆက်သွယ်|ဖုန်းဆက်|human|call back|phone number)/i.test(t)) return "wants_human";
  if (/(အပ်မယ်|အပ်ချင်တယ်|enrol|enroll|sign up|register|စာရင်းသွင်း)/i.test(t)) return "signed";
  if (/(ဈေး|ကျပ်|fee|price|cost|ကျသင့်)/i.test(t)) return "asked_price";
  if (/(အချိန်|ရက်နေ့|ဘယ်ရက်|time|schedule|date)/i.test(t)) return "asked_time";
  return current;
}

export function phoneOf(text) {
  const m = String(text || "").match(/(?:\+?95|0)9[\s-]?\d{3}[\s-]?\d{3}[\s-]?\d{3}/);
  return m ? m[0].replace(/[\s-]/g, "") : "";
}

export async function touchLead(db, psid, text) {
  const stage = guessStage(text);
  const phone = phoneOf(text);
  await db
    .prepare(
      `INSERT INTO leads (psid, phone, last_text, last_at, count, stage)
       VALUES (?1, ?2, ?3, datetime('now'), 1, ?4)
       ON CONFLICT(psid) DO UPDATE SET
         count = count + 1,
         last_text = ?3,
         last_at = datetime('now'),
         stage = CASE WHEN ?4 = 'new' THEN leads.stage ELSE ?4 END,
         phone = CASE WHEN ?2 = '' THEN leads.phone ELSE ?2 END`,
    )
    .bind(psid, phone, String(text).slice(0, 300), stage)
    .run();
}

export async function logConvo(db, psid, role, text) {
  await db
    .prepare("INSERT INTO convos (psid, role, text) VALUES (?, ?, ?)")
    .bind(psid, role, String(text).slice(0, 1000))
    .run();
}

export async function listLeads(db, limit = 50) {
  const { results } = await db
    .prepare("SELECT psid, phone, last_text, last_at, count, stage FROM leads ORDER BY last_at DESC LIMIT ?")
    .bind(limit)
    .all();
  return results || [];
}

export async function followUps(db) {
  // People who asked something and went quiet for 1-7 days, not yet signed or followed up.
  const { results } = await db
    .prepare(
      `SELECT psid, phone, last_text, last_at, stage FROM leads
       WHERE stage NOT IN ('signed', 'followed_up')
         AND last_at < datetime('now', '-1 day')
         AND last_at > datetime('now', '-7 day')
       ORDER BY (phone != '') DESC, (stage IN ('wants_human', 'asked_price')) DESC, last_at DESC LIMIT 50`,
    )
    .all();
  return results || [];
}

export async function markLeadDone(db, psid) {
  const res = await db
    .prepare("UPDATE leads SET stage = 'followed_up' WHERE psid = ?")
    .bind(String(psid || ""))
    .run();
  return (res && res.meta && res.meta.changes) || 0;
}

// ------------------------------------------------------- cheap counters

/** True when this message id was already answered. */
export async function seenHas(db, mid) {
  const row = await db.prepare("SELECT 1 AS x FROM seen WHERE mid = ?").bind(mid).first();
  return Boolean(row);
}

export async function markSeen(db, mid) {
  const res = await db.prepare("INSERT OR IGNORE INTO seen (mid) VALUES (?)").bind(mid).run();
  return (res && res.meta && res.meta.changes) || 0;
}

/** How many messages this person sent in the last N minutes. */
export async function recentFrom(db, psid, minutes = 10) {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM convos WHERE psid = ? AND role = 'user' AND created_at >= datetime('now', ?)")
    .bind(psid, "-" + minutes + " minute")
    .first();
  return (row && row.n) || 0;
}

/** Replies the bot sent today. Used as the daily cap. */
export async function botToday(db) {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM convos WHERE role = 'bot' AND created_at >= date('now')")
    .first();
  return (row && row.n) || 0;
}

export async function logEvent(db, q, a) {
  await db.prepare("INSERT INTO events (q, a) VALUES (?, ?)").bind(String(q).slice(0, 200), String(a).slice(0, 300)).run();
  await db.prepare("DELETE FROM events WHERE id < (SELECT MAX(id) - 60 FROM events)").run();
}

export async function listEvents(db, limit = 40) {
  const { results } = await db.prepare("SELECT q, a, at FROM events ORDER BY id DESC LIMIT ?").bind(limit).all();
  return results || [];
}

// ---------------------------------------------------------------- payments

export async function addPayment(db, p) {
  const res = await db
    .prepare("INSERT INTO payments (name, phone, course, amount, method, note, psid) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(p.name, p.phone, p.course || "", p.amount || 0, p.method || "", String(p.note || "").slice(0, 200), p.psid || "")
    .run();
  return res.meta && res.meta.last_row_id;
}

export async function listPayments(db, status = "pending") {
  const rows = await db
    .prepare("SELECT * FROM payments WHERE status = ? ORDER BY id DESC LIMIT 100")
    .bind(status)
    .all();
  return rows.results || [];
}

/** Mark a payment paid, and put the student on the paid list. */
export async function confirmPayment(db, id) {
  const pay = await db.prepare("SELECT * FROM payments WHERE id = ?").bind(id).first();
  if (!pay) return null;

  const existing = await db.prepare("SELECT id FROM students WHERE phone = ? ORDER BY id DESC").bind(pay.phone).first();
  if (existing) {
    await db
      .prepare("UPDATE students SET status = 'paid', paid_amount = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(pay.amount || 0, existing.id)
      .run();
  } else {
    await db
      .prepare("INSERT INTO students (name, phone, course, fee, status, paid_amount, note) VALUES (?, ?, ?, ?, 'paid', ?, 'from /pay')")
      .bind(pay.name || "", pay.phone, pay.course || "", pay.amount || 0, pay.amount || 0)
      .run();
  }
  await db.prepare("UPDATE payments SET status = 'confirmed', confirmed_at = datetime('now') WHERE id = ?").bind(id).run();
  if (pay.psid) await db.prepare("UPDATE leads SET stage = 'signed' WHERE psid = ?").bind(pay.psid).run();
  return pay;
}

export async function rejectPayment(db, id) {
  await db.prepare("UPDATE payments SET status = 'rejected' WHERE id = ?").bind(id).run();
}

// ------------------------------------------------------------------ images

const MAX_IMAGE_CHARS = 3_000_000; // about 2 MB of picture, base64 encoded

export async function addImage(db, img) {
  if (!img.data || img.data.length > MAX_IMAGE_CHARS) return null;
  const res = await db
    .prepare("INSERT INTO images (title, keys, mime, data) VALUES (?, ?, ?, ?)")
    .bind(String(img.title).slice(0, 80), String(img.keys).slice(0, 300), img.mime || "image/jpeg", img.data)
    .run();
  return res.meta && res.meta.last_row_id;
}

export async function listImages(db) {
  const { results } = await db
    .prepare("SELECT id, title, keys, mime, created_at, length(data) AS size FROM images ORDER BY id DESC LIMIT 50")
    .all();
  return results || [];
}

export async function getImage(db, id) {
  return db.prepare("SELECT mime, data FROM images WHERE id = ?").bind(id).first();
}

export async function deleteImage(db, id) {
  await db.prepare("DELETE FROM images WHERE id = ?").bind(id).run();
}

/**
 * Pick the picture that fits the message. Longest keyword wins, so "ဈေးနှုန်း"
 * beats "ဈေး". Pure function, easy to test.
 */
/** All student rows, for CSV backup. */
export async function listAllStudents(db) {
  const { results } = await db.prepare("SELECT * FROM students ORDER BY id ASC").all();
  return results || [];
}

/** All payment rows, for CSV backup. */
export async function listAllPayments(db) {
  const { results } = await db.prepare("SELECT * FROM payments ORDER BY id ASC").all();
  return results || [];
}

export function pickImage(images, text) {
  const t = String(text || "").toLowerCase();
  let best = null;
  let bestLen = 0;
  for (const img of images || []) {
    for (const raw of String(img.keys || "").split(/[,\n]/)) {
      const key = raw.trim().toLowerCase();
      if (key.length < 2) continue;
      if (t.includes(key) && key.length > bestLen) {
        best = img;
        bestLen = key.length;
      }
    }
  }
  return best;
}

// ------------------------------------------------------------------ health

/** Small, cheap numbers for the live status panel. One query per line. */
export async function health(db) {
  const one = async (sql, arg) => {
    const st = db.prepare(sql);
    const row = await (arg === undefined ? st : st.bind(arg)).first();
    return row ? Object.values(row)[0] : 0;
  };
  return {
    repliesToday: await one("SELECT COUNT(*) FROM convos WHERE role = 'bot' AND created_at >= date('now')"),
    messagesToday: await one("SELECT COUNT(*) FROM convos WHERE role = 'user' AND created_at >= date('now')"),
    activeNow: await one("SELECT COUNT(*) FROM convos WHERE role = 'user' AND created_at >= datetime('now','-10 minute')"),
    lastMessageAt: await one("SELECT COALESCE(MAX(created_at),'') FROM convos"),
    leads: await one("SELECT COUNT(*) FROM leads"),
    students: await one("SELECT COUNT(*) FROM students"),
    paid: await one("SELECT COUNT(*) FROM students WHERE status = 'paid'"),
    pending: await one("SELECT COUNT(*) FROM payments WHERE status = 'pending'"),
    money: await one("SELECT COALESCE(SUM(amount),0) FROM payments WHERE status = 'confirmed'"),
    failures: await one("SELECT COUNT(*) FROM events WHERE q LIKE '[SEND FAILED%'"),
  };
}

// ------------------------------------------------------------------- stats

export async function stats(db) {
  const one = async (sql) => {
    const row = await db.prepare(sql).first();
    return row ? Object.values(row)[0] || 0 : 0;
  };
  return {
    students: await one("SELECT COUNT(*) FROM students"),
    registered: await one("SELECT COUNT(*) FROM students WHERE status = 'registered'"),
    paid: await one("SELECT COUNT(*) FROM students WHERE status = 'paid'"),
    cancelled: await one("SELECT COUNT(*) FROM students WHERE status = 'cancelled'"),
    pendingPayments: await one("SELECT COUNT(*) FROM payments WHERE status = 'pending'"),
    paidTotal: await one("SELECT COALESCE(SUM(amount),0) FROM payments WHERE status = 'confirmed'"),
    leads: await one("SELECT COUNT(*) FROM leads"),
    convos: await one("SELECT COUNT(*) FROM convos"),
    today: await one("SELECT COUNT(*) FROM convos WHERE created_at >= date('now')"),
  };
}
