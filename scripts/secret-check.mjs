// Zero-dependency secret scanner for CI and pre-push checks.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const IGNORE_DIRS = new Set(["node_modules", ".wrangler", ".git"]);
const IGNORE_FILES = new Set(["package-lock.json", ".dev.vars"]);

// Patterns that must never appear in committed files (outside known test/redaction lines).
const PATTERNS = [
  { name: "Meta Page/User Token", re: /EAA[A-Za-z0-9+/=_-]{20,}/g },
  { name: "Google/Gemini API Key", re: /AIza[0-9A-Za-z_-]{20,}/g },
  { name: "Groq API Key", re: /\bgsk_[A-Za-z0-9]{20,}/g },
  { name: "OpenAI-style Key", re: /\bsk-[A-Za-z0-9]{20,}/g },
  { name: "Long Hex Secret (48+)", re: /\b[0-9a-f]{48,64}\b/gi },
];

const ALLOW_LINE = /SECRET_SHAPES|redact\(|placeholder|example|\.webp/i;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (IGNORE_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (!IGNORE_FILES.has(name)) out.push(full);
  }
  return out;
}

const hits = [];
for (const file of walk(ROOT)) {
  const rel = relative(ROOT, file).replace(/\\/g, "/");
  if (rel === "scripts/secret-check.mjs") continue;
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, i) => {
    if (ALLOW_LINE.test(line)) return;
    for (const p of PATTERNS) {
      p.re.lastIndex = 0;
      if (p.re.test(line)) {
        hits.push(`${rel}:${i + 1} [${p.name}]`);
      }
    }
  });
}

if (hits.length) {
  console.error("Secret scan failed:\n" + hits.map((h) => "  - " + h).join("\n"));
  process.exit(1);
}
console.log("Secret scan passed: 0 findings.");
