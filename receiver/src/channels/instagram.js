// Instagram direct messages, delivered by Meta's webhook.

// Address for apps set up with "Unified login", which is what Meta offers new apps.
const GRAPH = "https://graph.facebook.com/v26.0";
const KINDS = { ig_reel: "reel", reel: "reel", ig_post: "post", share: "post", video: "video", image: "image" };

export default {
  // Meta sends this once, when the address is entered in its webhook form. The owner opens the same
  // address with ?connect=<verify token> to switch on messages for the inbox account.
  confirmSetup(request, env) {
    const params = new URL(request.url).searchParams;
    if (env.INSTAGRAM_VERIFY_TOKEN && params.get("connect") === env.INSTAGRAM_VERIFY_TOKEN) return connect(env);
    const ok =
      env.INSTAGRAM_VERIFY_TOKEN &&
      params.get("hub.mode") === "subscribe" &&
      params.get("hub.verify_token") === env.INSTAGRAM_VERIFY_TOKEN;
    return ok
      ? new Response(params.get("hub.challenge") ?? "", { headers: { "content-type": "text/plain" } })
      : new Response("Forbidden", { status: 403 });
  },

  isGenuine(raw, request, env) {
    return signatureIsValid(raw, request.headers.get("x-hub-signature-256"), env.INSTAGRAM_APP_SECRET);
  },

  // Meta uses entry[].messaging[] or entry[].changes[] depending on how the app is set up.
  readMessages(raw) {
    const body = JSON.parse(new TextDecoder().decode(raw));
    const events = (body?.entry ?? []).flatMap((entry) => [
      ...(entry.messaging ?? []),
      ...(entry.changes ?? []).filter((c) => c.field === "messages").map((c) => c.value),
    ]);
    return events
      .filter((e) => e?.sender?.id && e.message?.mid && !e.message.is_echo && !e.message.is_deleted)
      .map((e) => ({
        id: e.message.mid,
        sender: e.sender.id,
        sent_at: e.timestamp ?? null,
        text: e.message.text ?? null,
        attachments: (e.message.attachments ?? []).map(({ type, payload = {} }) => ({
          kind: KINDS[type] ?? "other",
          url: payload.url ?? null,
          caption: payload.title ?? null,
          original: { type, fields: Object.keys(payload) },
        })),
      }));
  },

  // Returns the sender's username in lower case if it is on the list, otherwise null.
  async allowedSender(senderId, env) {
    const allowed = (env.INSTAGRAM_ALLOWED_USERNAMES ?? "")
      .split(",")
      .map((name) => name.trim().replace(/^@/, "").toLowerCase())
      .filter(Boolean);
    if (allowed.length === 0) return null;

    const username = (await graph(`${encodeURIComponent(senderId)}?fields=username`, env)).username?.toLowerCase();
    return allowed.includes(username) ? username : null;
  },
};

async function graph(path, env, method = "GET") {
  const response = await fetch(`${GRAPH}/${path}`, {
    method,
    headers: { authorization: `Bearer ${env.INSTAGRAM_ACCESS_TOKEN}` },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Instagram answered ${response.status}: ${body.error?.message ?? "no reason given"}`);
  return body;
}

async function connect(env) {
  try {
    const accounts = (await graph("me/assigned_instagram_accounts?fields=id,username", env)).data ?? [];
    // Subscribing an account hands over all its messages, so never do it for a personal one by accident.
    if (accounts.length !== 1) {
      const names = accounts.map((account) => account.username).join(", ") || "none";
      return new Response(`Not connected. The token must reach only the inbox account, but it reaches: ${names}\n`, { status: 409 });
    }
    const [{ id, username }] = accounts;
    const { success } = await graph(`${encodeURIComponent(id)}/subscribed_apps?subscribed_fields=messages`, env, "POST");
    if (!success) throw new Error("Instagram did not confirm the subscription");
    return new Response(`Connected. Messages sent to ${username} now come here.\n`);
  } catch (error) {
    return new Response(`Not connected. ${error.message}\n`, { status: 502 });
  }
}

async function signatureIsValid(raw, header, secret) {
  const hex = /^sha256=([0-9a-f]{64})$/i.exec(header ?? "")?.[1];
  if (!hex || !secret) return false;
  const signature = Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify("HMAC", key, signature, raw);
}
