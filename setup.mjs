// Sets up a private copy of this repo with Telegram: node setup.mjs
// It asks for three keys, puts each one where it is needed, and connects everything. It is safe to run again.
// With --name <name>, your messages go into items/<name>, such as a folder you already have from Instagram.

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const WRANGLER = ["--yes", "wrangler@4"];
const SECRETS_FILE = ".wrangler/setup-secrets.json"; // Inside receiver/ or website/, ignored by git, and deleted after use.
const OUTPUT_FILE = ".wrangler/setup-output.ndjson";
const PAIRING_MINUTES = 10;

export class Stop extends Error {}

// `ask`, `say`, `run`, `fetch` and `wait` are passed in, so that the tests don't touch any real account.
export async function setup({ ask, say, run, fetch, wait, name }) {
  if (name && !/^[a-z0-9_]+(\.[a-z0-9_]+)*$/.test(name)) throw new Stop("The name may only have lower-case letters, digits, dots and underscores.");

  const json = async (url, options) => {
    const response = await fetch(url, options);
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };

  async function askUntil(question, check) {
    for (;;) {
      const answer = (await ask(question)).trim();
      const problem = await check(answer);
      if (!problem) return answer;
      say(problem);
    }
  }

  function findRepo() {
    if (run("gh", ["auth", "status"], { quiet: true }).status !== 0) {
      throw new Stop("Install the GitHub command line tool from https://cli.github.com, run `gh auth login`, then start again.");
    }
    const result = run("gh", ["repo", "view", "--json", "nameWithOwner,isPrivate"], { quiet: true });
    if (result.status !== 0) throw new Stop("Run this inside your private copy of the repo.");
    const { nameWithOwner, isPrivate } = JSON.parse(result.stdout);
    if (!isPrivate) throw new Stop(`${nameWithOwner} is public, so your notes would be too. Make a private copy first, as the README says.`);
    return nameWithOwner;
  }

  const saveInGitHub = (repo, name, value) => {
    if (run("gh", ["secret", "set", name, "--repo", repo], { quiet: true, input: value }).status !== 0) {
      throw new Stop(`GitHub didn't accept the secret ${name}. Check that you may change the settings of ${repo}.`);
    }
  };

  function askForGitHubToken(repo, access, purpose) {
    const [owner, name] = repo.split("/");
    const link = new URL("https://github.com/settings/personal-access-tokens/new");
    link.search = new URLSearchParams({ name: `${purpose} ${name}`.slice(0, 40), target_name: owner, expires_in: "366", contents: access });
    say(`\nOpen ${link}\nUnder "Repository access", choose "Only select repositories" and pick ${name}. Then generate the token.`);
    return askUntil("Paste the token: ", async (token) => {
      if (!/^github_pat_\w+$/.test(token)) return "That isn't a fine-grained token. It starts with github_pat_.";
      const headers = { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "resource-interpreter" };
      if ((await json(`https://api.github.com/repos/${repo}`, { headers })).status !== 200) return `That token can't open ${repo}. Pick the repo under "Only select repositories".`;
      if (access !== "write") return null;
      // No workflow listens for this event, so it only shows whether the token may send events.
      const event = { method: "POST", headers, body: JSON.stringify({ event_type: "setup_check" }) };
      const { status } = await json(`https://api.github.com/repos/${repo}/dispatches`, event);
      return status === 204 ? null : `That token can read ${repo} but not write to it. Set Contents to "Read and write".`;
    });
  }

  // Returns the Worker's address.
  function deploy(folder, secrets) {
    mkdirSync(`${folder}/.wrangler`, { recursive: true });
    rmSync(`${folder}/${OUTPUT_FILE}`, { force: true });
    try {
      writeFileSync(`${folder}/${SECRETS_FILE}`, JSON.stringify(secrets), { mode: 0o600 });
      const { status } = run("npx", [...WRANGLER, "deploy", "--secrets-file", SECRETS_FILE], {
        cwd: folder,
        env: { WRANGLER_OUTPUT_FILE_PATH: OUTPUT_FILE },
      });
      if (status !== 0) throw new Stop("Cloudflare didn't accept the Worker. The reason is above. Fix it, then start again.");
      const lines = readFileSync(`${folder}/${OUTPUT_FILE}`, "utf8").trim().split("\n").map((line) => JSON.parse(line));
      const address = lines.find((line) => line.type === "deploy")?.targets?.find((target) => target.includes(".workers.dev"));
      if (!address) throw new Stop("Cloudflare didn't say at which workers.dev address the Worker is.");
      return address.startsWith("https://") ? address : `https://${address}`;
    } finally {
      rmSync(`${folder}/${SECRETS_FILE}`, { force: true });
      rmSync(`${folder}/${OUTPUT_FILE}`, { force: true });
    }
  }

  const telegram = async (token, method, body = {}) => {
    const { body: answer } = await json(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return answer;
  };

  // The code in the link makes sure that it's you who pressed Start, and not someone who found the bot.
  async function pair(token, bot) {
    await telegram(token, "deleteWebhook");
    const code = randomBytes(12).toString("hex");
    say(`\nOpen https://t.me/${bot}?start=${code} on your phone or computer and press Start. Waiting for you...`);
    let offset = 0;
    for (const end = Date.now() + PAIRING_MINUTES * 60_000; Date.now() < end; ) {
      const { ok, result = [] } = await telegram(token, "getUpdates", { offset, timeout: 25, allowed_updates: ["message"] });
      if (!ok) await wait(3);
      for (const { update_id, message } of result) {
        offset = update_id + 1;
        if (message?.text === `/start ${code}` && message.chat.type === "private") {
          await telegram(token, "getUpdates", { offset, timeout: 0 }); // Tells Telegram that this message is dealt with.
          return message.from;
        }
      }
    }
    throw new Stop("Nobody pressed Start in time. Start again when you're ready.");
  }

  async function connect(token, address, secret) {
    let answer;
    // A new workers.dev address can take a minute or two until everyone can find it.
    for (let attempt = 0; attempt < 12; attempt++) {
      if (attempt) await wait(10);
      answer = await telegram(token, "setWebhook", { url: `${address}/telegram`, secret_token: secret, allowed_updates: ["message"] });
      if (answer.ok) return;
    }
    throw new Stop(`Telegram couldn't be connected: ${answer.description ?? "no reason given"}. Start again in a few minutes.`);
  }

  async function addWebsite(repo, owner) {
    const token = await askForGitHubToken(repo, "read", "Website");
    const password = randomBytes(18).toString("base64url");
    say("\nPutting the website online...");
    const address = deploy("website", { OWNER: owner, LOGIN_1: `${owner} ${password}`, GITHUB_REPO: repo, GITHUB_TOKEN: token });
    say(`\nYour website: ${address}\nYour password, shown only now: ${password}\nSave it in your password manager.`);
  }

  const repo = findRepo();
  say(`Setting up ${repo}.`);

  const hasClaude = /^CLAUDE_CODE_OAUTH_TOKEN\b/m.test(run("gh", ["secret", "list", "--repo", repo], { quiet: true }).stdout ?? "");
  say("\n1 of 3: your Claude plan\nRun `npx @anthropic-ai/claude-code setup-token` in a second terminal and approve it in the browser.");
  if (hasClaude) say("Your repo already has this token. Press Enter to keep it.");
  const claude = await askUntil("Paste the token it shows: ", (token) =>
    /^sk-ant-oat\S+$/.test(token) || (hasClaude && !token) ? null : "That isn't the token. It starts with sk-ant-oat and is one long line.");

  say("\n2 of 3: your Telegram bot\nOpen https://t.me/BotFather, send /newbot and choose any name.");
  let bot;
  const botToken = await askUntil("Paste the token BotFather gives you: ", async (token) => {
    if (!/^\d+:[\w-]+$/.test(token)) return "That isn't a bot token. It looks like 123456:ABC...";
    bot = (await telegram(token, "getMe")).result?.username;
    return bot ? null : "Telegram doesn't know that token. Copy it again.";
  });
  const you = await pair(botToken, bot);
  const owner = name || (/^\w+$/.test(you.username ?? "") ? you.username.toLowerCase() : `telegram_${you.id}`);
  say("Found you.");

  say("\n3 of 3: a GitHub token, so that messages can reach your repo");
  const gitHubToken = await askForGitHubToken(repo, "write", "Receiver");

  say("\nThat's all. Saving the keys and putting the receiver online...");
  if (claude) saveInGitHub(repo, "CLAUDE_CODE_OAUTH_TOKEN", claude);
  saveInGitHub(repo, "TELEGRAM_BOT_TOKEN", botToken);
  if (run("npx", [...WRANGLER, "whoami", "--json"], { quiet: true }).status !== 0) {
    say("Cloudflare asks you to log in. A free account is enough.");
    if (run("npx", [...WRANGLER, "login"]).status !== 0) throw new Stop("The Cloudflare login didn't work. Start again.");
  }
  const secret = randomBytes(32).toString("hex");
  const address = deploy("receiver", {
    TELEGRAM_WEBHOOK_SECRET: secret,
    TELEGRAM_ALLOWED_SENDERS: `${you.id}=${owner}`,
    GITHUB_REPO: repo,
    GITHUB_TOKEN: gitHubToken,
  });
  await connect(botToken, address, secret);
  await telegram(botToken, "sendMessage", { chat_id: you.id, text: "Connected. Share a reel to this chat and it will be saved in your repo." });
  say(`\nDone. Share a reel to https://t.me/${bot} and the note appears in ${repo} after a few minutes.`);

  if (/^y/i.test(await ask("\nAlso set up the website, where you browse what you saved? It needs one more GitHub token. [y/N] "))) {
    await addWebsite(repo, owner);
  }
}

// Open only while a question waits, because Cloudflare's own tool also asks questions in this terminal.
async function askInTerminal(question) {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  lines.on("SIGINT", () => process.exit(130));
  try {
    return await lines.question(question);
  } finally {
    lines.close();
  }
}

function runCommand(command, args, { quiet = false, input, cwd, env } = {}) {
  return spawnSync(command, args, {
    cwd,
    input,
    env: { ...process.env, ...env },
    encoding: "utf8",
    stdio: quiet ? ["pipe", "pipe", "pipe"] : "inherit",
    shell: process.platform === "win32" && command === "npx", // npx is a script there.
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Ctrl+C must not leave the keys behind.
  process.on("exit", () => ["receiver", "website"].forEach((folder) => rmSync(`${folder}/${SECRETS_FILE}`, { force: true })));
  process.on("SIGINT", () => process.exit(130));
  process.chdir(import.meta.dirname);
  try {
    await setup({
      ask: askInTerminal,
      say: console.log,
      run: runCommand,
      fetch: globalThis.fetch,
      name: parseArgs({ options: { name: { type: "string" } } }).values.name,
      wait: (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000)),
    });
  } catch (error) {
    // Other errors could contain an address with a token in it, so only their kind is shown.
    console.error(`\n${error instanceof Stop ? error.message : `Something went wrong: ${error.cause?.code ?? error.name}. Start again.`}`);
    process.exitCode = 1;
  }
}
