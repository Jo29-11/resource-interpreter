// Logins come from the secrets LOGIN_1, LOGIN_2 and so on, each holding "username password".
// A session is a signed cookie, so nothing has to be stored. It is signed with that login's
// password, so changing the password also ends its open sessions.
// Only the login named in OWNER works. The others can stay saved for later.

const COOKIE = "__Host-session";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const MIN_PASSWORD = 16;
// Instagram's and Telegram's own rules. It also keeps a username from pointing at another folder.
const USERNAME = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;

const encoder = new TextEncoder();

function passwords(env) {
  const found = new Map();
  for (const name of Object.keys(env).filter((key) => /^LOGIN_\d+$/.test(key)).sort()) {
    const [, rawUsername, password] = /^\s*@?(\S+)\s+(.*\S)\s*$/s.exec(env[name]) ?? [];
    const username = rawUsername?.toLowerCase();
    if (!username || !USERNAME.test(username)) {
      console.error(`${name} should be a username, a space, then a password`);
    } else if (password.length < MIN_PASSWORD) {
      console.error(`${name} is off because its password is shorter than ${MIN_PASSWORD} characters`);
    } else if (found.has(username)) {
      console.error(`${name} is off because an earlier login has the same username`);
    } else {
      found.set(username, password);
    }
  }
  return found;
}

export const owner = (env) => String(env.OWNER ?? "").trim().replace(/^@/, "").toLowerCase();

export async function checkLogin(password, env) {
  const expected = passwords(env).get(owner(env));
  // Comparing signatures takes the same time however much of the password is right.
  const signature = await sign(password || "-", "login");
  return (await verify(expected ?? "-", "login", signature)) && expected !== undefined;
}

export async function startSession(env) {
  const username = owner(env);
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const signature = await sign(passwords(env).get(username), `session ${username} ${expires}`);
  const hex = [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return cookie(`${username}~${expires}~${hex}`, SESSION_SECONDS);
}

export function endSession() {
  return cookie("", 0);
}

export async function readSession(request, env) {
  const match = /(?:^|;\s*)__Host-session=([a-z0-9_.]+)~(\d{1,12})~([0-9a-f]{64})(?:;|$)/.exec(
    request.headers.get("cookie") ?? "",
  );
  if (!match) return null;
  const [, username, expires, hex] = match;
  const password = username === owner(env) && passwords(env).get(username);
  if (!password || Number(expires) < Date.now() / 1000) return null;
  const signature = Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));
  return (await verify(password, `session ${username} ${expires}`, signature)) ? username : null;
}

function cookie(value, maxAge) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

function key(secret, use) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [use]);
}

async function sign(secret, text) {
  return crypto.subtle.sign("HMAC", await key(secret, "sign"), encoder.encode(text));
}

async function verify(secret, text, signature) {
  return crypto.subtle.verify("HMAC", await key(secret, "verify"), signature, encoder.encode(text));
}
