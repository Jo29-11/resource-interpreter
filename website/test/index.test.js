import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import worker, { Pending } from "../src/index.js";
import { ideasIn } from "../src/library.js";

const SITE = "https://site.example";
const OWNER = "sample.owner";
const PASSWORD = "first-sample-password";
const env = {
  OWNER,
  LOGIN_1: "@Sample.Owner first-sample-password",
  LOGIN_2: "sample_reader second-sample-password",
  LOGIN_3: "too_short secret",
  GITHUB_REPO: "someone/my-resources",
  GITHUB_TOKEN: "gh-token",
};
const TOOL = "aaaaaaaaaaaaaaaa";
const COURSE = "bbbbbbbbbbbbbbbb";
const NEWS = "cccccccccccccccc";
const SKILL = "eeeeeeeeeeeeeeee";
const item = (title, more = {}) =>
  JSON.stringify({ sent_at: 1767000000000, attachments: [{ kind: "reel", caption: `${title} caption`, url: "https://www.instagram.com/reel/x/" }], title, ...more });
const NOTE = `# Sample tools

> Made from someone else's post.

A summary.

## Useful for Sample App?

| Idea | Estimate | Why | First step |
| --- | --- | --- | --- |
| [[Sample browser]] | **Use now** | It \\| fits. | Try it. |
| [[Sample tracker]] | **Skip** | Too big. | None |

## Key points

- See https://example.com/a. Not javascript:alert(1) <img src=x>
`;
const REPO = {
  [`items/${OWNER}`]: {
    [TOOL]: { "item.json": item("Sample tools", { type: "software", summary: "Two tools.", topics: ["testing", "browsers"] }), "note.md": NOTE },
    [COURSE]: { "item.json": item("<script>alert(1)</script> course", { type: "project", topics: ["learning"], sent_at: 1767100000000 }) },
    [NEWS]: { "item.json": item("Sample news", { type: "other" }) },
    [SKILL]: {
      "item.json": item("Sample method", { type: "skill", topics: ["testing"], skill: { name: "saved-sample-method", active: false, held_because: ["it contains a link"] } }),
      "skill-draft.md": "---\nname: saved-sample-method\n---\n\n## Steps\n\n1. First step.\n2. Second step\ngoes on.\n",
    },
    dddddddddddddddd: { "item.json": "not json" },
  },
  "items/sample_reader": { ffffffffffffffff: { "item.json": item("Reader's own") } },
  resources: {
    "sample-browser": {
      "about.md": `---\nname: Sample browser\nproject: Sample App\nstatus: ready\nabout: Tests pages\ntype: software\nfrom: items/${OWNER}/${TOOL}/note.md\n---\n\n# Sample browser\n\nTests pages\n\n## To set up\n\n1. Install it.\n`,
    },
  },
  projects: { "sample.md": "# Sample App\n\nA made-up project.\n", "notes.txt": "# Not a project" },
};

const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));

function mockGitHub({ status = 200, repo = REPO } = {}) {
  const asked = [];
  const blob = (path) => {
    const parts = path.replace("HEAD:", "").split("/");
    const name = parts.pop();
    const text = repo[parts.slice(0, 2).join("/")]?.[parts[2]]?.[name] ?? repo[parts[0]]?.[parts[1]]?.[name];
    return text === undefined ? null : { text };
  };
  const tree = (files, object) => ({ entries: Object.entries(files).map(([name, file]) => ({ name, object: object(file) })) });
  globalThis.fetch = async (url, { body, headers }) => {
    assert.equal(headers.authorization, "Bearer gh-token");
    if (status !== 200) return new Response("{}", { status });
    if (url === "https://api.github.com/graphql") {
      const { query, variables } = JSON.parse(body);
      if (variables.folder) {
        const folder = variables.folder.replace("HEAD:", "");
        asked.push(folder);
        return Response.json({ data: { repository: {
          items: repo[folder] ? tree(repo[folder], (files) => tree(files, () => ({}))) : null,
          resources: tree(repo.resources, (files) => tree(files, (text) => ({ text }))),
        } } });
      }
      if (variables.note) {
        asked.push(variables.note);
        return Response.json({ data: { repository: {
          note: blob(variables.note), draft: blob(variables.draft), projects: tree(repo.projects, (text) => ({ text })),
        } } });
      }
      const found = [...query.matchAll(/(\w+): object\(expression: "([^"]+)"\)/g)];
      return Response.json({ data: { repository: Object.fromEntries(found.map(([, alias, path]) => [alias, blob(path)])) } });
    }
    const path = url.replace("https://api.github.com/repos/someone/my-resources/contents/", "");
    asked.push(path);
    const file = blob(path);
    return new Response(file?.text ?? "{}", { status: file ? 200 : 404 });
  };
  return asked;
}

// Stands in for Cloudflare's storage, with one store per name.
function pendingStorage() {
  const stores = new Map();
  return {
    idFromName: (name) => name,
    get(name) {
      if (!stores.has(name)) {
        const entries = new Map();
        stores.set(name, new Pending({ storage: { put: async (key, value) => entries.set(key, value), list: async () => entries } }));
      }
      return { fetch: (url, options) => stores.get(name).fetch(new Request(url, options)) };
    },
  };
}

const get = (path, cookie, using = env) => worker.fetch(new Request(SITE + path, { headers: cookie ? { cookie } : {} }), using);
const post = (path, cookie, fields, { using = env, origin = SITE } = {}) =>
  worker.fetch(new Request(SITE + path, { method: "POST", headers: { cookie, origin }, body: new URLSearchParams(fields) }), using);
const logIn = (password, { using = env, origin = SITE } = {}) => post("/login", "", { password }, { using, origin });
const session = async (using = env) => (await logIn(PASSWORD, { using })).headers.get("set-cookie").split(";")[0];
const text = async (...args) => (await get(...args)).text();

test("shows nothing without logging in", async () => {
  const asked = mockGitHub();
  for (const path of ["/", "/preliminary", `/item/${TOOL}`, "/resource/sample-browser", "/anything"]) {
    const response = await get(path);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "/login");
  }
  assert.equal(asked.length, 0);
});

test("only the owner's password works, and the username is never shown", async () => {
  for (const password of ["second-sample-password", "", "secret", "-"]) {
    const response = await logIn(password);
    assert.equal(response.status, 401, password);
    assert.equal(response.headers.get("set-cookie"), null);
  }
  assert.equal((await logIn(PASSWORD, { using: { ...env, OWNER: "" } })).status, 401);
  assert.equal((await logIn(PASSWORD, { origin: "https://evil.example" })).status, 403);
  assert.equal((await logIn(PASSWORD, { using: { ...env, LOGIN_LIMIT: { limit: async () => ({ success: false }) } } })).status, 429);

  mockGitHub();
  const cookie = await session();
  for (const path of ["/", "/preliminary", `/item/${TOOL}`, "/resource/sample-browser"]) {
    const page = await text(path, cookie);
    assert.match(page, /Resource Manager/);
    assert.doesNotMatch(page, /sample\.owner/i, path);
  }
  assert.doesNotMatch(await text("/login"), /username/i);
});

test("a session from another login or an old password is refused", async (t) => {
  mockGitHub();
  const cookie = await session();
  const refused = async (value, using) => assert.equal((await get("/", value, using)).status, 303);
  await refused(cookie, { ...env, OWNER: "sample_reader" });
  await refused(cookie.replace(OWNER, "sample_reader"));
  await refused(cookie.replace(/~(\d+)~/, (_, expires) => `~${Number(expires) + 1}~`));
  await refused(cookie, { ...env, LOGIN_1: "sample.owner changed-sample-password" });
  assert.equal((await get("/", cookie)).status, 200);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 31 * 24 * 60 * 60 * 1000 });
  await refused(cookie);
});

test("Preliminary lists only the owner's items, newest first, escaped and with an Open button each", async () => {
  const asked = mockGitHub();
  const page = await text("/preliminary", await session());
  assert.deepEqual(asked, [`items/${OWNER}`]);
  assert.doesNotMatch(page, /Reader&#39;s own/);
  assert.doesNotMatch(page, /<script>/);
  const titles = [...page.matchAll(/<h3 class="row-title"><a href="\/item\/(\w+)">/g)].map(([, id]) => id);
  assert.deepEqual(titles, [COURSE, TOOL, NEWS, SKILL]);
  assert.equal((page.match(/class="btn btn-primary" href="\/item\//g) ?? []).length, 4);
  assert.match(page, /Preliminary<span class="counter">4<\/span>/);
  assert.match(page, /Resources<span class="counter">1<\/span>/);
  assert.match(page, /label-success">.*Sample browser<\/span>/);
});

test("filters by type, then by topic, and searches", async () => {
  mockGitHub();
  const cookie = await session();
  const ids = async (path) => [...(await text(path, cookie)).matchAll(/id="item-(\w+)"/g)].map(([, id]) => id);
  assert.deepEqual(await ids("/preliminary?type=software"), [TOOL]);
  assert.deepEqual(await ids("/preliminary?type=project"), [COURSE]);
  assert.deepEqual(await ids("/preliminary?topic=testing"), [TOOL, SKILL]);
  assert.deepEqual(await ids("/preliminary?topic=testing&type=skill"), [SKILL]);
  assert.deepEqual(await ids("/preliminary?q=two+TOOLS"), [TOOL]);
  assert.deepEqual(await ids("/preliminary?type=nonsense"), [COURSE, TOOL, NEWS, SKILL]);
  const page = await text("/preliminary?topic=testing", cookie);
  assert.match(page, /Skills<\/span><span class="counter">1</);
  assert.match(page, /Projects<\/span><span class="counter">0</);
  assert.match(page, /href="\/preliminary\?type=software&#38;topic=testing"/);
  assert.match(page, /2 results in <strong>testing<\/strong>/);
});

test("Resources shows what was chosen, with its status, and opens it", async () => {
  mockGitHub();
  const cookie = await session();
  const list = await text("/", cookie);
  assert.match(list, /href="\/resource\/sample-browser">Sample browser<\/a> <span class="label label-success">ready/);
  assert.match(list, /Sample App · from “Sample tools”/);
  assert.match(list, /testing <span>1<\/span>/);
  const page = await text("/resource/sample-browser", cookie);
  assert.match(page, /<ol><li>Install it.<\/li><\/ol>/);
  assert.match(page, new RegExp(`href="/item/${TOOL}"`));
  assert.equal((await get("/resource/nothing-here", cookie)).status, 404);
});

test("an item page shows its note safely, its skill draft and the ideas to choose from", async () => {
  mockGitHub();
  const cookie = await session();
  const page = await text(`/item/${TOOL}`, cookie);
  assert.match(page, /<a href="https:\/\/example.com\/a" rel="noreferrer">https:\/\/example.com\/a<\/a>\. Not javascript/);
  assert.doesNotMatch(page, /<img/);
  assert.doesNotMatch(page, /action="\/use"/);
  const using = { ...env, RECEIVER: { fetch: async () => new Response("") } };
  const withForm = await text(`/item/${TOOL}`, cookie, using);
  assert.match(withForm, /value="idea:Sample browser" disabled/);
  assert.match(withForm, /value="idea:Sample tracker">/);
  assert.match(withForm, /<option value="Sample App">Sample App<\/option>/);
  assert.doesNotMatch(withForm, /Not a project/);
  assert.match(withForm, /<option value="software" selected>/);
  const skill = await text(`/item/${SKILL}`, cookie, using);
  assert.match(skill, /<ol><li>First step.<\/li><li>Second step goes on.<\/li><\/ol>/);
  assert.match(skill, /value="skill:"/);
  assert.match(skill, /Concerns found: it contains a link/);
  assert.equal((await get("/item/ffffffffffffffff", cookie)).status, 404);
});

test("a note links the names of resources, and nothing else changes", async () => {
  const note = "# Sample\n\nThe **sample browser**, not SampleBrowsers or `Sample browser`. See https://example.com/Sample.\n";
  mockGitHub({ repo: { ...REPO, [`items/${OWNER}`]: { [COURSE]: { "item.json": item("Course"), "note.md": note } } } });
  const page = await text(`/item/${COURSE}`, await session());
  assert.equal((page.match(/href="\/resource\/sample-browser"/g) ?? []).length, 1);
  assert.match(page, /<strong><a href="\/resource\/sample-browser">sample browser<\/a><\/strong>/);
  assert.match(page, /<code>Sample browser<\/code>/);
});

test("Use this asks GitHub to add the resource and shows it at once", async (t) => {
  mockGitHub();
  const asked = [];
  let status = 200;
  const RECEIVER = { fetch: async (url, { body }) => (asked.push([url, JSON.parse(body)]), new Response("", { status })) };
  const using = { ...env, PENDING: pendingStorage(), RECEIVER };
  const cookie = await session(using);
  const use = (fields, options) => post("/use", cookie, { id: TOOL, ...fields }, { using, ...options });

  assert.equal((await use({ pick: "idea:Sample tracker" }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await use({ id: "../x" })).status, 400);
  assert.equal((await use({ id: "ffffffffffffffff", pick: "idea:X" })).status, 400);
  const missing = await use({ pick: "" });
  assert.equal(missing.status, 400);
  assert.match(await missing.text(), /Pick one, or type a name/);
  assert.match(await (await use({ other: "sample  BROWSER" })).text(), /already one of your resources/);
  assert.match(await (await use({ pick: "skill:" })).text(), /Pick one/);
  assert.equal(asked.length, 0);

  status = 502;
  assert.equal((await use({ pick: "idea:Sample tracker" })).status, 502);
  status = 200;
  const done = await use({ pick: "idea:Sample tracker", project: "Sample App", type: "software" });
  assert.equal(done.headers.get("location"), "/");
  assert.deepEqual(asked.at(-1), [
    "https://receiver/choose",
    { item: TOOL, name: "Sample tracker", project: "Sample App", type: "software", skill: false, approved: false },
  ]);
  await use({ id: SKILL, pick: "skill:", approved: "yes", project: "Made up", type: "project" });
  assert.deepEqual(asked.at(-1)[1], { item: SKILL, name: "Sample method", project: "", type: "skill", skill: true, approved: true });

  const list = await text("/", cookie, using);
  assert.match(list, /Sample tracker <span class="label">Saving to GitHub…/);
  assert.match(list, /Resources<span class="counter">3</);
  assert.match(await text(`/item/${TOOL}`, cookie, using), /value="idea:Sample tracker" disabled/);

  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 3 * 60 * 60 * 1000 });
  assert.doesNotMatch(await text("/", cookie, using), /Sample tracker/);
});

test("an item can be deleted, and disappears at once", async (t) => {
  mockGitHub();
  const asked = [];
  let status = 200;
  const RECEIVER = { fetch: async (url, { body }) => (asked.push([url, JSON.parse(body)]), new Response("", { status })) };
  const using = { ...env, PENDING: pendingStorage(), RECEIVER };
  const cookie = await session(using);
  const remove = (id, options) => post("/delete", cookie, { id, sender: "sample_reader" }, { using, ...options });
  const shown = async () => (await text("/preliminary", cookie, using)).includes(`id="item-${COURSE}"`);

  assert.equal((await remove(COURSE, { origin: "https://evil.example" })).status, 403);
  assert.equal((await remove("../x")).status, 400);
  status = 502;
  assert.equal((await remove(COURSE)).status, 502);
  assert.equal(await shown(), true);
  status = 200;
  assert.equal((await remove(COURSE)).headers.get("location"), "/preliminary");
  assert.deepEqual(asked.at(-1), ["https://receiver/", { sender: OWNER, id: COURSE }]);
  assert.equal(await shown(), false);

  // If GitHub never removed it, it comes back instead of staying hidden for good.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 3 * 60 * 60 * 1000 });
  assert.equal(await shown(), true);
});

test("reads the ideas in a note", () => {
  assert.deepEqual(ideasIn(NOTE), [
    { name: "Sample browser", project: "Sample App", why: "It | fits.", estimate: "Use now" },
    { name: "Sample tracker", project: "Sample App", why: "Too big.", estimate: "Skip" },
  ]);
  assert.deepEqual(ideasIn("| [[Outside]] | **Now** | x |"), []);
});

test("says so when GitHub can't be reached", async () => {
  mockGitHub();
  const cookie = await session();
  mockGitHub({ status: 401 });
  const response = await get("/", cookie);
  assert.equal(response.status, 502);
  assert.match(await response.text(), /didn&#39;t work right now/);
});
