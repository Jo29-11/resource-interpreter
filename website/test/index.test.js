import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const SITE = "https://site.example";
const env = {
  LOGIN_1: "@Sample.Maker first-sample-password",
  LOGIN_2: "sample_reader second-sample-password",
  LOGIN_3: "sample_third third-sample-password",
  LOGIN_4: "too_short secret",
  LOGIN_5: "../sample_reader fifth-sample-password",
  GITHUB_REPO: "someone/my-resources",
  GITHUB_TOKEN: "gh-token",
};
const VIDEO = "aaaaaaaaaaaaaaaa";
const ARTICLE = "bbbbbbbbbbbbbbbb";
const item = (caption, more = {}) =>
  JSON.stringify({ sent_at: 1767000000000, attachments: [{ kind: "reel", caption, url: "https://www.instagram.com/reel/x/" }], ...more });
const REPO = {
  "items/sample.maker": {
    [VIDEO]: { "item.json": item("Sample garden") },
  },
  "items/sample_reader": {
    [ARTICLE]: { "item.json": item(`<script>alert("x")</script>`, { sent_at: 1767100000000 }) },
    cccccccccccccccc: { "item.json": "not json" },
    dddddddddddddddd: { "item.json": item('A "quoted" caption') },
  },
};

const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));

function mockGitHub({ status = 200 } = {}) {
  const asked = [];
  globalThis.fetch = async (url, { body, headers }) => {
    assert.equal(headers.authorization, "Bearer gh-token");
    if (status !== 200) return new Response("{}", { status });
    if (url === "https://api.github.com/graphql") {
      const folder = JSON.parse(body).variables.folder.replace("HEAD:", "");
      asked.push(folder);
      const tree = (files, object) => ({ entries: Object.entries(files).map(([name, file]) => ({ name, object: object(file) })) });
      const object = REPO[folder] ? tree(REPO[folder], (files) => tree(files, (text) => ({ text }))) : null;
      return Response.json({ data: { repository: { object } } });
    }
    throw new Error(`Unexpected request to ${url}`);
  };
  return asked;
}

const get = (path, cookie, using = env) =>
  worker.fetch(new Request(SITE + path, { headers: cookie ? { cookie } : {} }), using);
const logIn = (username, password, { using = env, origin = SITE } = {}) =>
  worker.fetch(
    new Request(`${SITE}/login`, { method: "POST", headers: { origin }, body: new URLSearchParams({ username, password }) }),
    using,
  );
const session = async (...login) => (await logIn(...login)).headers.get("set-cookie").split(";")[0];

test("shows nothing without logging in", async () => {
  const asked = mockGitHub();
  for (const path of ["/", `/items/${VIDEO}`, "/anything"]) {
    const response = await get(path);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "/login");
  }
  assert.equal(asked.length, 0);
});

test("each login sees only its own items", async () => {
  const asked = mockGitHub();
  const maker = await (await get("/", await session("sample.maker", "first-sample-password"))).text();
  assert.match(maker, /Sample garden/);
  assert.doesNotMatch(maker, /quoted/);
  const reader = await (await get("/?username=sample.maker", await session("@Sample_Reader", "second-sample-password"))).text();
  assert.match(reader, /quoted/);
  assert.doesNotMatch(reader, /Sample garden/);
  assert.match(await (await get("/", await session("sample_third", "third-sample-password"))).text(), /Nothing saved yet/);
  assert.deepEqual(asked, ["items/sample.maker", "items/sample_reader", "items/sample_third"]);
});

test("refuses wrong, mixed up, short and malformed logins", async () => {
  for (const [username, password] of [
    ["sample.maker", "second-sample-password"],
    ["sample.maker", ""],
    ["nobody", "-"],
    ["nobody", ""],
    ["too_short", "secret"],
    ["../sample_reader", "fifth-sample-password"],
  ]) {
    const response = await logIn(username, password);
    assert.equal(response.status, 401, username);
    assert.equal(response.headers.get("set-cookie"), null);
  }
});

test("refuses edited, expired and outdated sessions", async (t) => {
  mockGitHub();
  const cookie = await session("sample.maker", "first-sample-password");
  const refused = async (value, using) => assert.equal((await get("/", value, using)).status, 303);
  await refused(cookie.replace("sample.maker", "sample_reader"));
  await refused(cookie.replace(/~(\d+)~/, (_, expires) => `~${Number(expires) + 1}~`));
  await refused(cookie, { ...env, LOGIN_1: "sample.maker changed-sample-password" });
  assert.equal((await get("/", cookie)).status, 200);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 31 * 24 * 60 * 60 * 1000 });
  await refused(cookie);
});

test("refuses forms from other websites and too many attempts", async () => {
  assert.equal((await logIn("sample.maker", "first-sample-password", { origin: "https://evil.example" })).status, 403);
  const using = { ...env, LOGIN_LIMIT: { limit: async () => ({ success: false }) } };
  assert.equal((await logIn("sample.maker", "first-sample-password", { using })).status, 429);
});

test("escapes text from messages, puts new items first and skips broken files", async () => {
  mockGitHub();
  const page = await (await get("/", await session("sample_reader", "second-sample-password"))).text();
  assert.doesNotMatch(page, /<script>/);
  assert.match(page, /A &#34;quoted&#34; caption/);
  assert.ok(page.indexOf("&#60;script&#62;") < page.indexOf("quoted"));
  assert.match(page, /2 saved items/);
});

test("says so when GitHub can't be reached", async () => {
  const cookie = await session("sample.maker", "first-sample-password");
  mockGitHub({ status: 401 });
  const response = await get("/", cookie);
  assert.equal(response.status, 502);
  assert.match(await response.text(), /can&#39;t be loaded/);
});
