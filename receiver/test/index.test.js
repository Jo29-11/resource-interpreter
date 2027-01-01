import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import worker from "../src/index.js";

const env = {
  INSTAGRAM_VERIFY_TOKEN: "verify-me",
  INSTAGRAM_APP_SECRET: "app-secret",
  INSTAGRAM_ACCESS_TOKEN: "ig-token",
  INSTAGRAM_ALLOWED_USERNAMES: "@Sample_User, other",
  GITHUB_REPO: "someone/my-resources",
  GITHUB_TOKEN: "gh-token",
};
const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));

const reel = {
  sender: { id: "111" },
  timestamp: 1,
  message: {
    mid: "m1",
    attachments: [{ type: "ig_reel", payload: { reel_video_id: "9", title: "Caption", url: "https://example.com/v" } }],
  },
};

function mockNetwork({ username = "Sample_User", github = 204, instagram = 200 } = {}) {
  const dispatched = [];
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith("https://graph.facebook.com/v26.0/")) {
      return new Response(JSON.stringify({ username }), { status: instagram });
    }
    assert.equal(String(url), "https://api.github.com/repos/someone/my-resources/dispatches");
    dispatched.push(JSON.parse(options.body));
    return new Response(null, { status: github });
  };
  return dispatched;
}

function post(body, { secret = "app-secret" } = {}) {
  const raw = JSON.stringify(body);
  const signature = createHmac("sha256", secret).update(raw).digest("hex");
  return worker.fetch(
    new Request("https://r.example/instagram", {
      method: "POST",
      body: raw,
      headers: { "x-hub-signature-256": `sha256=${signature}` },
    }),
    env,
  );
}

test("answers Meta's setup check only with the right token", async () => {
  const check = (token) =>
    worker.fetch(
      new Request(`https://r.example/instagram?hub.mode=subscribe&hub.challenge=42&hub.verify_token=${token}`),
      env,
    );
  assert.equal(await (await check("verify-me")).text(), "42");
  assert.equal((await check("wrong")).status, 403);
});

test("passes a shared reel to GitHub, in both of Meta's formats", async () => {
  for (const entry of [{ messaging: [reel] }, { changes: [{ field: "messages", value: reel }] }]) {
    const dispatched = mockNetwork();
    assert.equal((await post({ entry: [entry] })).status, 200);
    assert.equal(dispatched.length, 1);
    assert.equal(dispatched[0].event_type, "incoming_message");
    assert.deepEqual(dispatched[0].client_payload.message, {
      channel: "instagram",
      id: "m1",
      sender: "sample_user",
      sent_at: 1,
      text: null,
      attachments: [
        {
          kind: "reel",
          url: "https://example.com/v",
          caption: "Caption",
          original: { type: "ig_reel", fields: ["reel_video_id", "title", "url"] },
        },
      ],
    });
  }
});

test("rejects a wrong or missing signature", async () => {
  const dispatched = mockNetwork();
  assert.equal((await post({ entry: [{ messaging: [reel] }] }, { secret: "wrong" })).status, 401);
  const unsigned = new Request("https://r.example/instagram", { method: "POST", body: "{}" });
  assert.equal((await worker.fetch(unsigned, env)).status, 401);
  assert.equal(dispatched.length, 0);
});

test("ignores strangers and its own replies", async () => {
  let dispatched = mockNetwork({ username: "stranger" });
  assert.equal((await post({ entry: [{ messaging: [reel] }] })).status, 200);
  assert.equal(dispatched.length, 0);
  dispatched = mockNetwork();
  const echo = { ...reel, message: { ...reel.message, is_echo: true } };
  assert.equal((await post({ entry: [{ messaging: [echo] }] })).status, 200);
  assert.equal(dispatched.length, 0);
});

test("asks Meta to retry when Instagram or GitHub fails", async () => {
  mockNetwork({ github: 500 });
  assert.equal((await post({ entry: [{ messaging: [reel] }] })).status, 500);
  mockNetwork({ instagram: 401 });
  assert.equal((await post({ entry: [{ messaging: [reel] }] })).status, 500);
});

test("knows only the channels that exist", async () => {
  for (const path of ["whatsapp", "constructor", ""]) {
    const response = await worker.fetch(new Request(`https://r.example/${path}`, { method: "POST" }), env);
    assert.equal(response.status, 404);
  }
});

test("connects the inbox account, but only that one and only for the owner", async () => {
  const open = async (token, accounts) => {
    const calls = [];
    globalThis.fetch = async (url, { method }) => {
      calls.push(`${method} ${String(url).replace("https://graph.facebook.com/v26.0/", "")}`);
      return Response.json(method === "POST" ? { success: true } : { data: accounts });
    };
    const response = await worker.fetch(new Request(`https://r.example/instagram?connect=${token}`), env);
    return { status: response.status, calls };
  };
  const inbox = { id: "5", username: "inbox" };
  assert.deepEqual(await open("verify-me", [inbox]), {
    status: 200,
    calls: ["GET me/assigned_instagram_accounts?fields=id,username", "POST 5/subscribed_apps?subscribed_fields=messages"],
  });
  for (const accounts of [[], [inbox, { id: "6", username: "personal" }]]) {
    const { status, calls } = await open("verify-me", accounts);
    assert.equal(status, 409);
    assert.equal(calls.length, 1);
  }
  assert.deepEqual(await open("wrong", [inbox]), { status: 403, calls: [] });
});

test("passes on a delete only from the website's own connection", async () => {
  const dispatched = mockNetwork();
  const ask = (body, ctx) =>
    worker.fetch(new Request("https://receiver/", { method: "POST", body: JSON.stringify(body) }), env, ctx);
  const item = { sender: "sample.user", id: "0123456789abcdef" };
  const website = { props: { from: "website" } };

  assert.equal((await ask(item, { props: {} })).status, 404);
  assert.equal((await ask(item)).status, 404);
  assert.equal((await ask({ ...item, sender: "../x" }, website)).status, 400);
  assert.equal((await ask({ ...item, id: "x" }, website)).status, 400);
  assert.equal(dispatched.length, 0);

  assert.equal((await ask(item, website)).status, 200);
  assert.deepEqual(dispatched, [{ event_type: "delete_item", client_payload: item }]);
  mockNetwork({ github: 500 });
  assert.equal((await ask(item, website)).status, 502);
});

test("passes on a chosen resource only from the website, and never mixes it up with a delete", async () => {
  const dispatched = mockNetwork();
  const ask = (path, body, props = { from: "website" }) =>
    worker.fetch(new Request(`https://receiver${path}`, { method: "POST", body: JSON.stringify(body) }), env, { props });
  const choice = { item: "0123456789abcdef", name: "Sample tool", project: "Sample App", type: "software", skill: false, approved: false };

  assert.equal((await ask("/choose", choice, {})).status, 404);
  for (const wrong of [{ item: "x" }, { name: "--" }, { name: "a".repeat(81) }, { project: null }, { type: "x" }]) {
    assert.equal((await ask("/choose", { ...choice, ...wrong })).status, 400);
  }
  assert.equal((await ask("/", { ...choice, sender: "sample.user" })).status, 400);
  assert.equal((await ask("/choose", { sender: "sample.user", id: choice.item })).status, 400);
  assert.equal(dispatched.length, 0);

  assert.equal((await ask("/choose", { ...choice, extra: 1 })).status, 200);
  assert.deepEqual(dispatched, [{ event_type: "choose_resource", client_payload: choice }]);
});
