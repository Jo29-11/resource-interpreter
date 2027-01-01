import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setup, Stop } from "../setup.mjs";

const before = process.cwd();
let folder;
beforeEach(() => process.chdir((folder = mkdtempSync(join(tmpdir(), "setup-")))));
afterEach(() => {
  process.chdir(before);
  rmSync(folder, { recursive: true });
});

const REPO = "someone/my-resources";
const USER = { id: 111, username: "Sample_User" };
const reply = (body, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });

// A made-up GitHub, Telegram and Cloudflare that remember what they were given.
function world({ answers, isPrivate = true, canWrite = true, webhookFailures = 0 }) {
  const seen = { said: [], secrets: {}, deployed: {}, webhook: null, sent: [], waited: 0 };
  let start;
  const intruder = { update_id: 1, message: { text: "/start guess", from: { id: 666 }, chat: { type: "private" } } };
  return {
    seen,
    ask: async () => answers.shift() ?? assert.fail("asked too much"),
    say(text) {
      seen.said.push(text);
      start = /\?start=(\w+)/.exec(text)?.[1] ?? start;
    },
    wait: async (seconds) => (seen.waited += seconds),
    run(command, args, { input, cwd, env } = {}) {
      const ok = { status: 0, stdout: "" };
      if (args[0] === "repo") return { ...ok, stdout: JSON.stringify({ nameWithOwner: REPO, isPrivate }) };
      if (args[1] === "set") seen.secrets[args[2]] = input;
      if (args.includes("deploy")) {
        seen.deployed[cwd] = JSON.parse(readFileSync(join(cwd, args.at(-1)), "utf8"));
        writeFileSync(join(cwd, env.WRANGLER_OUTPUT_FILE_PATH),
          `{"type":"wrangler-session"}\n{"type":"deploy","targets":["https://resource-${cwd}.someone.workers.dev"]}\n`);
      }
      return ok;
    },
    async fetch(url, { body, headers } = {}) {
      url = String(url);
      const sent = body ? JSON.parse(body) : null;
      if (url === `https://api.github.com/repos/${REPO}`) return reply({}, headers.authorization.endsWith("_wrong") ? 404 : 200);
      if (url === `https://api.github.com/repos/${REPO}/dispatches`) return reply({}, canWrite ? 204 : 403);
      const method = /^https:\/\/api\.telegram\.org\/bot1:good\/(\w+)$/.exec(url)?.[1];
      if (!method) return reply({ ok: false }, 401);
      if (method === "getMe") return reply({ ok: true, result: { username: "sample_bot" } });
      if (method === "getUpdates") {
        const mine = { update_id: 2, message: { text: `/start ${start}`, from: USER, chat: { type: "private" } } };
        return reply({ ok: true, result: [intruder, mine].filter((update) => update.update_id >= sent.offset) });
      }
      if (method === "setWebhook") {
        if (webhookFailures-- > 0) return reply({ ok: false, description: "Bad Request: Failed to resolve host" }, 400);
        seen.webhook = sent;
      }
      if (method === "sendMessage") seen.sent.push(sent);
      return reply({ ok: true, result: true });
    },
  };
}

test("connects everything from three keys, and only for the person with the link", async () => {
  const w = world({ answers: ["nonsense", "sk-ant-oat01-x", "2:bad", "1:good", "github_pat_wrong", "github_pat_a", "n"], webhookFailures: 2 });
  await setup(w);
  const { seen } = w;
  assert.deepEqual(seen.secrets, { CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-x", TELEGRAM_BOT_TOKEN: "1:good" });
  const { TELEGRAM_WEBHOOK_SECRET: secret, ...rest } = seen.deployed.receiver;
  assert.deepEqual(rest, { TELEGRAM_ALLOWED_SENDERS: "111=sample_user", GITHUB_REPO: REPO, GITHUB_TOKEN: "github_pat_a" });
  assert.match(secret, /^[0-9a-f]{64}$/);
  assert.deepEqual(seen.webhook, { url: "https://resource-receiver.someone.workers.dev/telegram", secret_token: secret, allowed_updates: ["message"] });
  assert.equal(seen.waited, 20);
  assert.equal(seen.sent[0].chat_id, 111);
  assert.equal(seen.deployed.website, undefined);
  assert.equal(existsSync("receiver/.wrangler/setup-secrets.json"), false);
});

test("sets up the website for the same person", async () => {
  const w = world({ answers: ["sk-ant-oat01-x", "1:good", "github_pat_a", "y", "github_pat_b"] });
  await setup(w);
  const { LOGIN_1: login, ...rest } = w.seen.deployed.website;
  assert.deepEqual(rest, { OWNER: "sample_user", GITHUB_REPO: REPO, GITHUB_TOKEN: "github_pat_b" });
  assert.match(login, /^sample_user \S{24}$/);
  assert.ok(w.seen.said.some((text) => text.includes(login.split(" ")[1])));
});

test("an existing copy keeps its folder and its Claude token", async () => {
  const w = { ...world({ answers: ["", "1:good", "github_pat_a", "n"] }), name: "sample.name" };
  const { run } = w;
  w.run = (command, args, options) => (args[1] === "list" ? { status: 0, stdout: "CLAUDE_CODE_OAUTH_TOKEN\t2026-12-01\n" } : run(command, args, options));
  await setup(w);
  assert.deepEqual(w.seen.secrets, { TELEGRAM_BOT_TOKEN: "1:good" });
  assert.equal(w.seen.deployed.receiver.TELEGRAM_ALLOWED_SENDERS, "111=sample.name");
  await assert.rejects(setup({ ...w, name: "../x" }), /The name may only/);
});

test("refuses a public repo before it asks for any key", async () => {
  await assert.rejects(setup(world({ answers: [], isPrivate: false })), Stop);
});

test("a token that can't write is asked for again", async () => {
  const w = world({ answers: ["sk-ant-oat01-x", "1:good", "github_pat_a"], canWrite: false });
  await assert.rejects(setup(w), /asked too much/);
  assert.ok(w.seen.said.some((text) => text.includes("but not write to it")));
  assert.deepEqual(w.seen.deployed, {});
});

test("the keys are deleted even when Cloudflare refuses", async () => {
  const w = world({ answers: ["sk-ant-oat01-x", "1:good", "github_pat_a"] });
  const { run } = w;
  w.run = (command, args, options) => ({ ...run(command, args, options), status: args.includes("deploy") ? 1 : 0 });
  await assert.rejects(setup(w), /didn't accept the Worker/);
  assert.equal(existsSync("receiver/.wrangler/setup-secrets.json"), false);
});
