// One-off: convert the school's webp posters to JPG and upload them to the
// bot's picture library with topic keywords.
//
//   node scripts/load-photos.mjs
//
// Needs: ffmpeg on the PATH, ADMIN_TOKEN in the env, and the source files in
// .cloud-attachments/ at the repo root.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.BOT_URL || "http://mm-bot.posmart-bot.workers.dev";
const TOKEN = process.env.ADMIN_TOKEN;
if (!TOKEN) throw new Error("set ADMIN_TOKEN");

const SRC = "../../.cloud-attachments/";
const OUT = mkdtempSync(join(tmpdir(), "pics-"));

const PICTS = [
  {
    file: "2794ce8e1c8183bf2cd0c2ad721961e87303099419aa88434741e99b5408e58c.webp",
    title: "Old student 15,000 off",
    keys: "old student,ကျောင်းသားဟောင်း,အရင်ကျောင်းသား,ကျောင်းသားဟောင်း လျှော့",
  },
  {
    file: "e271692b49aab099bc00b2b1319d0b9c1e3620697efbc535c2b9068fdf2533ad.webp",
    title: "Promotion dates",
    keys: "promotion,ပရိုမိုးရှင်း,off,လျှော့စျေး,အထူးလျှော့,ပရိုမိုး",
  },
  {
    file: "dfe6c24a80cbd98b45c0bf12e0680706576c866507260dc7e0eece0e43cdca3a.webp",
    title: "Class information",
    keys: "class information,အတန်းအချက်အလက်,စတင်မည့်ရက်,start date,အတန်းအကြောင်း",
  },
  {
    file: "a4e5b9054ec714405f1a038e297c11d6c0091647b56872cf1791ba7fd6d6e0ff.webp",
    title: "Class timetable",
    keys: "timetable,time table,အချိန်စာရင်း,အတန်းချိန်,ချိန်ဇယား,ဘယ်နေ့ ဘာသင်လဲ",
  },
  {
    file: "f3abd212b4df86ddecae8df7b0a93cffc7ab02e705412b78f103a259bdcc4cdf.webp",
    title: "Pre-GED subjects",
    keys: "pre-ged ဘာသင်လဲ,pre ged subjects,pre-ged ဘာတွေသင်မလဲ,pre ged ဘာသာရပ်",
  },
  {
    file: "ddabf94aec6dcbd67ec229f392ee47042b751fb1ecf8cd7ae9b603c185bcf039.webp",
    title: "Pre-GED class card",
    keys: "pre-ged ဈေးနှုန်း,pre-ged fee,pre ged price,pre-ged သင်တန်းကြေး,150000,၁၅၀,၀၀၀",
  },
  {
    file: "de36faeb1c5390ce5121873a97544778614ee468a127afa5200cd95792198aee.webp",
    title: "GED subjects",
    keys: "ged ဘာသင်လဲ,ged subjects,ged ဘာတွေသင်မလဲ,ged ဘာသာရပ်",
  },
  {
    file: "798750a3ba1baab1610dd0e2bf750c829b5359c8d4a9405a4f55dce5ca20b3a4.webp",
    title: "GED class card",
    keys: "ged ဈေးနှုန်း,ged fee,ged price,ged သင်တန်းကြေး,185000,၁၈၅,၀၀၀,ဈေးနှုန်း,ကျသင့်",
  },
];

for (const [i, p] of PICTS.entries()) {
  const out = join(OUT, `pic-${i + 1}.jpg`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", SRC + p.file, "-q:v", "3", out]);
  const data = readFileSync(out).toString("base64");
  const res = await fetch(`${BASE}/api/images`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-admin-token": TOKEN },
    body: JSON.stringify({ title: p.title, keys: p.keys, mime: "image/jpeg", data }),
  });
  const body = await res.json().catch(() => ({}));
  console.log(p.title, "->", res.status, body.url || JSON.stringify(body), Math.round(data.length / 1024) + "KB");
}
