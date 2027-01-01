import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const env = {
  TELEGRAM_WEBHOOK_SECRET: "hook-secret",
  TELEGRAM_ALLOWED_SENDERS: "222=other, 111=Sample_User",
  GITHUB_REPO: "someone/my-resources",
  GITHUB_TOKEN: "gh-token",
};
const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));

function mockGitHub(status = 204) {
  const dispatched = [];
  globalThis.fetch = async (url, { body }) => {
    assert.equal(String(url), "https://api.github.com/repos/someone/my-resources/dispatches");
    dispatched.push(JSON.parse(body).client_payload.message);
    return new Response(null, { status });
  };
  return dispatched;
}

// A message with every web address marked, as Telegram does it.
function message(text, more = {}) {
  const entities = [...text.matchAll(/\S*instagram\.com\S*|https?:\S+/g)].map((m) => ({ type: "url", offset: m.index, length: m[0].length }));
  return { message_id: 7, date: 1767000000, from: { id: 111 }, chat: { id: 111, type: "private" }, text, entities, ...more };
}

const post = (content, { secret = "hook-secret", settings = env } = {}) =>
  worker.fetch(
    new Request("https://r.example/telegram", {
      method: "POST",
      body: JSON.stringify({ update_id: 1, message: content }),
      headers: secret ? { "x-telegram-bot-api-secret-token": secret } : {},
    }),
    settings,
  );

test("passes a shared reel to GitHub and confirms it in the chat", async () => {
  const dispatched = mockGitHub();
  const response = await post(message("👀 https://www.instagram.com/reel/AbC_12-x/?igsh=tracking"));
  assert.deepEqual(dispatched, [
    {
      channel: "telegram",
      id: "111:7",
      sender: "sample_user",
      sent_at: 1767000000000,
      text: "👀",
      attachments: [
        { kind: "reel", url: "https://www.instagram.com/reel/AbC_12-x/", caption: null, original: { type: "link", fields: ["url"] } },
      ],
    },
  ]);
  const { method, chat_id, text } = await response.json();
  assert.deepEqual([method, chat_id], ["sendMessage", 111]);
  assert.match(text, /^Got it/);
});

test("knows the ways Instagram writes an address, and nothing that only looks like it", async () => {
  const addressOf = async (link) => {
    const dispatched = mockGitHub();
    await post(message(`${link}`));
    const [page] = dispatched[0]?.attachments ?? [];
    return page?.kind === "article" ? "article" : page?.url;
  };
  for (const link of ["instagram.com/reels/AbC_12-x", "https://www.instagram.com/some.one/reel/AbC_12-x/", "http://m.instagram.com/reel/AbC_12-x?a=1"]) {
    assert.equal(await addressOf(link), "https://www.instagram.com/reel/AbC_12-x/", link);
  }
  assert.equal(await addressOf("https://www.instagram.com/p/AbC_12-x/"), "https://www.instagram.com/p/AbC_12-x/");
  for (const link of ["https://instagram.com.evil.example/reel/AbC_12-x/", "https://evil.example/instagram.com/reel/AbC_12-x/"]) {
    assert.equal(await addressOf(link), "article", link);
  }
  for (const link of ["https://www.instagram.com/some.one/", "https://www.instagram.com/share/reel/AbC_12-x/"]) {
    assert.equal(await addressOf(link), undefined, link);
  }
});

test("passes on articles and papers, always with the same address", async () => {
  const pageAt = async (link) => {
    const dispatched = mockGitHub();
    await post(message(link));
    return dispatched[0]?.attachments.map(({ kind, url }) => `${kind} ${url}`)[0];
  };
  for (const link of ["https://arxiv.org/abs/2401.01234", "https://www.arxiv.org/pdf/2401.01234v2.pdf", "https://arxiv.org/html/2401.01234v1#S2"]) {
    assert.equal(await pageAt(link), "paper https://arxiv.org/abs/2401.01234", link);
  }
  assert.equal(await pageAt("https://arxiv.org/pdf/hep-th/9901001"), "paper https://arxiv.org/abs/hep-th/9901001");
  assert.equal(await pageAt("http://blog.example.com/post?id=7&utm_source=x#top"), "article https://blog.example.com/post?id=7");
  for (const link of ["https://m.youtube.com/watch?v=a", "http://127.0.0.1/a", "http://localhost/a", "https://[::1]/a", "https://a.example:8080/", "https://u:p@a.example/"]) {
    assert.equal(await pageAt(link), undefined, link);
  }
});

test("a file name that Telegram marks as a link stays in the text", async () => {
  const dispatched = mockGitHub();
  await post(message("Look at setup.py before the release", { entities: [{ type: "url", offset: 8, length: 8 }] }));
  assert.equal(dispatched[0].text, "Look at setup.py before the release");
  assert.deepEqual(dispatched[0].attachments, []);
});

test("links behind words count, and the same page counts once", async () => {
  const dispatched = mockGitHub();
  const url = "https://www.instagram.com/reel/AbC_12-x/";
  await post(message(`this ${url}`, { entities: [{ type: "text_link", offset: 0, length: 4, url }, { type: "url", offset: 5, length: url.length }] }));
  assert.equal(dispatched[0].attachments.length, 1);
  assert.equal(dispatched[0].text, "this");
});

test("says what it can't open, but saves a written note", async () => {
  const dispatched = mockGitHub();
  assert.match((await (await post(message("https://youtu.be/abc"))).json()).text, /can't open this yet/);
  assert.match((await (await post(message("/start abc"))).json()).text, /^Ready/);
  assert.equal(dispatched.length, 0);
  await post(message("Use checklists before every release"));
  assert.equal(dispatched[0].text, "Use checklists before every release");
});

test("accepts only Telegram itself and only people on the list", async () => {
  const dispatched = mockGitHub();
  const reel = "https://www.instagram.com/reel/AbC_12-x/";
  assert.equal((await post(message(reel), { secret: "wrong" })).status, 401);
  assert.equal((await post(message(reel), { secret: null })).status, 401);
  assert.equal((await post(message(reel), { settings: { ...env, TELEGRAM_WEBHOOK_SECRET: undefined } })).status, 401);
  for (const more of [{ from: { id: 333, username: "sample_user" } }, { from: { id: 11 } }, { chat: { id: -5, type: "group" } }]) {
    const response = await post(message(reel, more));
    assert.deepEqual([response.status, await response.text()], [200, "OK"]);
  }
  assert.equal(dispatched.length, 0);
});

test("asks Telegram to retry when GitHub fails", async () => {
  mockGitHub(500);
  assert.equal((await post(message("https://www.instagram.com/reel/AbC_12-x/"))).status, 500);
});
