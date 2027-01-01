// Remembers what was just deleted or chosen, because it takes GitHub a moment to change the repo.
// It lives in Cloudflare's own storage, in one separate store per username.

const DELETED = "deleted:";
const CHOSEN = "chosen:";
// If the repo still hasn't changed after this time, the change didn't work, so the site shows the repo again.
const PENDING_MS = 2 * 60 * 60 * 1000;

// Runs inside Cloudflare, one instance per username.
export class Pending {
  constructor(state) {
    this.storage = state.storage;
  }

  async fetch(request) {
    if (request.method === "PUT") {
      const { key, value } = await request.json();
      await this.storage.put(key, value);
    }
    return Response.json(Object.fromEntries(await this.storage.list()));
  }
}

// Returns the ids of deleted items, and the chosen resources.
export async function readPending(username, env) {
  const deleted = new Set();
  const chosen = [];
  if (!env.PENDING) return { deleted, chosen };
  const response = await store(username, env).fetch("https://pending/");
  if (!response.ok) throw new Error(`The pending changes could not be read, status ${response.status}`);
  const recent = (time) => Date.now() - time < PENDING_MS;
  for (const [key, value] of Object.entries(await response.json())) {
    if (key.startsWith(DELETED) && recent(value)) deleted.add(key.slice(DELETED.length));
    if (key.startsWith(CHOSEN) && recent(value.at)) chosen.push(value);
  }
  return { deleted, chosen };
}

export const rememberDeleted = (username, id, env) => write(username, DELETED + id, Date.now(), env);

export const rememberChosen = (username, resource, env) =>
  write(username, CHOSEN + resource.slug, { ...resource, at: Date.now() }, env);

async function write(username, key, value, env) {
  if (!env.PENDING) return;
  const response = await store(username, env).fetch("https://pending/", {
    method: "PUT",
    body: JSON.stringify({ key, value }),
  });
  if (!response.ok) throw new Error(`The pending change could not be saved, status ${response.status}`);
}

function store(username, env) {
  return env.PENDING.get(env.PENDING.idFromName(username));
}
