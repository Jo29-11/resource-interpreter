// Reads the private GitHub repo, and asks the receiver to change it. This is the only file that knows the layout:
//   items/<username>/<id>/item.json                  what was sent
//   items/<username>/<id>/note.md                    Claude's note
//   items/<username>/<id>/skill-draft.md             only if it teaches a method, until it is switched on
//   resources/<slug>/about.md                        what the user chose to use
//   projects/<name>.md                               the user's projects

const ID = /^[0-9a-f]{16}$/;
const folder = (username) => `items/${username}`;

// Two requests however many items there are, because a free Worker may only make 50 per visit:
// first the file names and the short resources, then only the files the list needs, since the notes are long.
const NAMES = `query ($owner: String!, $name: String!, $folder: String!) {
  repository(owner: $owner, name: $name) {
    items: object(expression: $folder) {
      ... on Tree { entries { name object { ... on Tree { entries { name } } } } }
    }
    resources: object(expression: "HEAD:resources") {
      ... on Tree { entries { name object { ... on Tree { entries { name object { ... on Blob { text } } } } } } }
    }
  }
}`;

// Everything on the two lists: the items that were sent, newest first, and the resources by name.
export async function readLibrary(username, env) {
  const { items, resources } = await query(NAMES, { folder: `HEAD:${folder(username)}` }, env);
  return { items: await readItems(items, username, env), resources: readResources(resources) };
}

async function readItems(tree, username, env) {
  const saved = (tree?.entries ?? [])
    .map(({ name: id, object }) => ({ id, files: new Set((object?.entries ?? []).map((file) => file.name)) }))
    .filter(({ id, files }) => ID.test(id) && files.has("item.json"));
  if (!saved.length) return [];

  // The ids are checked above and the username is checked at login, so they are safe inside the query.
  const wanted = saved.map(({ id }) => `item_${id}: object(expression: "HEAD:${folder(username)}/${id}/item.json") { ...file }`);
  const texts = await query(
    `query ($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${wanted.join("\n")} } }
    fragment file on Blob { text }`,
    {},
    env,
  );

  const items = [];
  for (const { id } of saved) {
    const record = parsed(texts[`item_${id}`]?.text);
    if (!record) {
      console.error(`Skipped ${id} because it isn't readable`);
      continue;
    }
    items.push({ ...record, id });
  }
  return items.sort((a, b) => (Number(b.sent_at) || 0) - (Number(a.sent_at) || 0));
}

function readResources(tree) {
  return (tree?.entries ?? [])
    .map(({ name: slug, object }) => ({ slug, text: object?.entries?.find((file) => file.name === "about.md")?.object?.text }))
    .filter(({ text }) => text)
    .map(({ slug, text }) => {
      const { fields, body } = splitHeader(text);
      const item = /^items\/[^/]+\/([0-9a-f]{16})\/note\.md$/.exec(fields.from ?? "")?.[1];
      return { name: slug, status: "to set up", ...fields, slug, item, body };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// The fields between the two lines of dashes at the top of about.md, as scripts/resources.py writes them.
function splitHeader(text) {
  const [whole, header] = /^---\n([\s\S]*?)\n---\n/.exec(text) ?? ["", ""];
  const pairs = header.split("\n").map((line) => /^(\w+): (.*)$/.exec(line)).filter(Boolean);
  return { fields: Object.fromEntries(pairs.map(([, key, value]) => [key, value])), body: text.slice(whole.length) };
}

const ONE_ITEM = `query ($owner: String!, $name: String!, $note: String!, $draft: String!) {
  repository(owner: $owner, name: $name) {
    note: object(expression: $note) { ... on Blob { text } }
    draft: object(expression: $draft) { ... on Blob { text } }
    projects: object(expression: "HEAD:projects") {
      ... on Tree { entries { name object { ... on Blob { text } } } }
    }
  }
}`;

// The long texts of one item, and the names of the user's projects.
export async function readItemTexts(username, id, env) {
  const path = `HEAD:${folder(username)}/${id}`;
  const { note, draft, projects } = await query(ONE_ITEM, { note: `${path}/note.md`, draft: `${path}/skill-draft.md` }, env);
  return {
    note: note?.text ?? null,
    draft: draft?.text ?? null,
    projects: (projects?.entries ?? [])
      .filter((file) => file.name.endsWith(".md"))
      .map((file) => /^# (.+)$/m.exec(file.object?.text ?? "")?.[1].trim())
      .filter(Boolean),
  };
}

// GitHub makes both changes a little later, in the workflows "Delete an item" and "Choose a resource".
export const deleteItem = (username, id, env) => ask("/", { sender: username, id }, env);
export const chooseResource = (choice, env) => ask("/choose", choice, env);

async function ask(path, body, env) {
  const response = await env.RECEIVER.fetch(`https://receiver${path}`, { method: "POST", body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`The receiver did not accept the change, status ${response.status}`);
}

async function query(text, variables, env) {
  const [owner, name] = env.GITHUB_REPO.split("/");
  const response = await github("graphql", env, {
    method: "POST",
    body: JSON.stringify({ query: text, variables: { owner, name, ...variables } }),
  });
  const { data, errors } = response.ok ? await response.json() : {};
  if (!data?.repository) {
    throw new Error(`GitHub did not return the items, status ${response.status} ${errors?.[0]?.message ?? ""}`);
  }
  return data.repository;
}

function parsed(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function github(path, env, { headers, ...options } = {}) {
  return fetch(`https://api.github.com/${path}`, {
    ...options,
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, "user-agent": "resource-interpreter", ...headers },
  });
}
