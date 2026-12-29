// Reads saved items from the private GitHub repo. This is the only file that knows the layout:
//   items/<username>/<id>/item.json    what was sent

const ID = /^[0-9a-f]{16}$/;
const folder = (username) => `items/${username}`;

// One request for every item, because a free Worker may only make 50 per visit.
const QUERY = `query ($owner: String!, $name: String!, $folder: String!) {
  repository(owner: $owner, name: $name) {
    object(expression: $folder) {
      ... on Tree { entries { name object {
        ... on Tree { entries { name object { ... on Blob { text } } } }
      } } }
    }
  }
}`;

export async function listItems(username, env) {
  const [owner, name] = env.GITHUB_REPO.split("/");
  const response = await github("graphql", env, {
    method: "POST",
    body: JSON.stringify({ query: QUERY, variables: { owner, name, folder: `HEAD:${folder(username)}` } }),
  });
  const { data, errors } = response.ok ? await response.json() : {};
  if (!data?.repository) {
    throw new Error(`GitHub did not return the items, status ${response.status} ${errors?.[0]?.message ?? ""}`);
  }

  const items = [];
  for (const { name: id, object } of data.repository.object?.entries ?? []) {
    const files = new Map((object?.entries ?? []).map((file) => [file.name, file.object?.text]));
    if (!ID.test(id) || !files.has("item.json")) continue;
    try {
      items.push({ ...JSON.parse(files.get("item.json")), id });
    } catch {
      console.error(`Skipped ${id} because it isn't readable`);
    }
  }
  return items.sort((a, b) => (Number(b.sent_at) || 0) - (Number(a.sent_at) || 0));
}

function github(path, env, { headers, ...options } = {}) {
  return fetch(`https://api.github.com/${path}`, {
    ...options,
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, "user-agent": "resource-interpreter", ...headers },
  });
}
