// One-command setup for her own laptop.
//
//   npm install
//   node scripts/install.mjs --check     # look, change nothing
//   node scripts/install.mjs             # do the setup
//
// It logs in to Cloudflare, makes the KV store, uploads the 4-5 secrets from
// .dev.vars, and deploys. Then it prints the webhook URL to paste into Meta.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const checkOnly = process.argv.includes("--check");

const REQUIRED = ["VERIFY_TOKEN", "APP_SECRET", "PAGE_TOKEN", "GEMINI_API_KEY", "ADMIN_TOKEN"];
const TOML = join(root, "wrangler.toml");
const ENV_FILE = join(root, ".dev.vars");

function sh(args, opts = {}) {
  return spawnSync("npx", args, { cwd: root, encoding: "utf8", shell: true, ...opts });
}

function say(ok, text) {
  console.log(`${ok ? "OK  " : "TODO"} ${text}`);
}

// 1. Node and wrangler
say(Number(process.versions.node.split(".")[0]) >= 20, `Node ${process.versions.node} (need 20 or newer)`);
const haveWrangler = existsSync(join(root, "node_modules", "wrangler"));
say(haveWrangler, "wrangler installed (run: npm install)");
if (!haveWrangler) {
  console.log("\nRun `npm install` first, then run this again.");
  process.exit(checkOnly ? 0 : 1);
}

// 2. Cloudflare login
const who = sh(["wrangler", "whoami"]);
const loggedIn = who.status === 0 && /You are logged in/i.test(who.stdout + who.stderr);
say(loggedIn, "Cloudflare login");
if (!loggedIn && !checkOnly) {
  console.log("\nOpening Cloudflare login. Finish it in the browser, then come back.");
  sh(["wrangler", "login"], { stdio: "inherit" });
}

// 3. Secrets file
let env = {};
if (existsSync(ENV_FILE)) {
  env = Object.fromEntries(
    readFileSync(ENV_FILE, "utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.trim().startsWith("#") && l.includes("="))
      .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
  );
}
const missing = REQUIRED.filter((k) => !env[k]);
say(missing.length === 0, missing.length ? `secrets in .dev.vars — missing: ${missing.join(", ")}` : "all 5 secrets in .dev.vars");
if (missing.length && !checkOnly) {
  console.log(
    missing.includes("ADMIN_TOKEN")
      ? "\nADMIN_TOKEN can be any long random word. The others come from Meta and Google."
      : "\nFill .dev.vars first. Copy .dev.vars.example and read the comments.",
  );
}

// 4. KV store for this account
const toml = readFileSync(TOML, "utf8");
const currentId = (toml.match(/id\s*=\s*"([a-f0-9]{32})"/) || [])[1];
let kvOk = false;
let kvId = currentId;

if (loggedIn) {
  const list = sh(["wrangler", "kv", "namespace", "list"]);
  const ids = ((list.stdout || "") + (list.stderr || "")).match(/[a-f0-9]{32}/g) || [];
  kvOk = Boolean(currentId) && ids.includes(currentId);
  say(kvOk, `KV store CHAT_KV (${currentId || "none"})`);

  if (!kvOk && !checkOnly) {
    const made = sh(["wrangler", "kv", "namespace", "create", "CHAT_KV"]);
    const id = (made.stdout.match(/"?id"?\s*=\s*"([a-f0-9]{32})"/) || [])[1];
    if (id) {
      kvId = id;
      writeFileSync(TOML, toml.replace(/id\s*=\s*"[a-f0-9]{32}"/, `id = "${id}"`));
      kvOk = true;
      say(true, `KV store created and wired (${id})`);
    } else {
      say(false, "KV store could not be created — run: npx wrangler kv namespace create CHAT_KV");
    }
  }
}

// 5. Do the work
if (!checkOnly && missing.length === 0 && kvOk) {
  console.log("\nUploading secrets ...");
  const bulk = sh(["wrangler", "secret", "bulk", ".dev.vars"], { stdio: "inherit" });
  const deploy = sh(["wrangler", "deploy"], { stdio: "inherit" });
  const url = (deploy.stdout || "") + (deploy.stderr || "");
  const site = (url.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i) || [])[0];
  console.log(`\nWebhook URL: ${site ? site + "/webhook" : "check the deploy output above"}`);
  console.log("Admin page:  " + (site ? site + "/admin" : "…"));
  console.log("\nNow in Meta: Messenger → API settings → Callback URL + Verify token → Verify and save,");
  console.log("and subscribe the messages field. Then connect the page.");
}

if (checkOnly) {
  console.log("\nCheck done. Nothing was changed. Run without --check to do it.");
}
