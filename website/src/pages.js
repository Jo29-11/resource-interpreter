// The website's pages. Everything that came from a message goes through escape().

const escape = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const KINDS = { reel: "Reel", post: "Post", video: "Video", image: "Image" };

export function loginPage(problem) {
  return page(
    "Log in",
    `<main class="login">
      <h1>Saved items</h1>
      <form method="post" action="/login">
        ${problem ? `<p class="problem" role="alert">${escape(problem)}</p>` : ""}
        <label>Instagram username
          <input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus>
        </label>
        <label>Password for this site
          <input name="password" type="password" autocomplete="current-password" required>
        </label>
        <button>Log in</button>
      </form>
    </main>`,
  );
}

export function itemsPage({ username, items, total, page: number, pages }) {
  const list = items.length
    ? `<ol>${items.map(itemCard).join("")}</ol>`
    : `<p class="empty">Nothing saved yet. Share a reel from @${escape(username)} to your inbox account and it will show up here.</p>`;
  const links = [
    number > 1 ? `<a href="/?page=${number - 1}">Newer</a>` : "",
    number < pages ? `<a href="/?page=${number + 1}">Older</a>` : "",
  ].join("");
  return page(
    `@${username}`,
    `<header>
      <div><h1>@${escape(username)}</h1><p>${total} saved ${total === 1 ? "item" : "items"}</p></div>
      <form method="post" action="/logout"><button class="quiet">Log out</button></form>
    </header>
    <main>${list}${links ? `<nav aria-label="Pages">${links}</nav>` : ""}</main>`,
  );
}

export function errorPage(message) {
  return page("Something went wrong", `<main class="login"><p>${escape(message)}</p><p><a href="/">Back to your items</a></p></main>`);
}

function itemCard(item) {
  const attachments = Array.isArray(item.attachments) ? item.attachments : [];
  const caption = attachments.find((attachment) => attachment?.caption)?.caption ?? item.text ?? "";
  const [firstLine, ...rest] = String(caption).trim().split("\n");
  const title = firstLine || "Untitled";
  const body = rest.join("\n").trim();
  const kind = KINDS[attachments[0]?.kind] ?? "Message";
  const actions = [];
  const original = attachments.find(isLasting)?.url;
  if (original) actions.push(`<a href="${escape(original)}" rel="noreferrer">Open original</a>`);

  return `<li>
    <p class="meta">${[kind, day(item.sent_at)].filter(Boolean).join(" · ")}</p>
    <h2>${escape(title)}</h2>
    ${body ? `<details><summary>Caption</summary><p class="caption">${escape(body)}</p></details>` : ""}
    ${actions.length ? `<p class="actions">${actions.join("")}</p>` : ""}
  </li>`;
}

// Direct links to a video file stop working soon after the message arrives.
function isLasting(attachment) {
  return /^https:\/\//i.test(attachment?.url ?? "") && !attachment.media_check?.downloaded;
}

function day(sentAt) {
  const date = new Date(Number(sentAt) || Number.NaN);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function page(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>${STYLE}</style>
</head>
<body>${body}</body>
</html>`;
}

const STYLE = `
:root { color-scheme: light dark; --page: #f4f6f3; --card: #fff; --text: #1d2620; --soft: #5b685f; --line: #d8dfd9; --accent: #1f6b45; --on-accent: #fff; --problem: #a3281c; }
@media (prefers-color-scheme: dark) { :root { --page: #141a16; --card: #1d2520; --text: #e8eee9; --soft: #a0aea4; --line: #334038; --accent: #7fd0a3; --on-accent: #10251a; --problem: #ffa99e; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--page); color: var(--text); font: 1rem/1.5 system-ui, sans-serif; }
header, main { max-width: 42rem; margin: 0 auto; padding: 1.25rem 1rem; }
header { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding-bottom: 0; }
header p { margin: 0; color: var(--soft); }
h1 { margin: 0; font-size: 1.5rem; line-height: 1.25; overflow-wrap: anywhere; }
h2 { margin: .15rem 0 .5rem; font-size: 1.125rem; line-height: 1.35; overflow-wrap: anywhere; }
ol { list-style: none; margin: 0; padding: 0; display: grid; gap: .75rem; }
li { min-width: 0; padding: 1rem; background: var(--card); border: 1px solid var(--line); border-radius: .625rem; }
.meta { margin: 0; color: var(--soft); font-size: .875rem; }
.caption { margin: .5rem 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
summary { cursor: pointer; color: var(--soft); padding: .25rem 0; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1.25rem; margin: .75rem 0 0; }
.actions a { padding: .5rem 0; }
a { color: var(--accent); }
button { display: inline-block; padding: .5rem 1rem; border: 1px solid var(--accent); border-radius: .5rem; background: var(--accent); color: var(--on-accent); font: inherit; font-weight: 600; text-decoration: none; white-space: nowrap; cursor: pointer; }
.quiet { background: none; border-color: var(--line); color: var(--text); font-weight: 400; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
nav { display: flex; gap: 1.5rem; padding: 1.25rem 0; }
.empty { color: var(--soft); }
.login { max-width: 24rem; padding-top: 15vh; }
.login form { display: grid; gap: 1rem; margin-top: 1.25rem; }
label { display: grid; gap: .25rem; }
input { width: 100%; padding: .625rem .75rem; border: 1px solid var(--soft); border-radius: .5rem; background: var(--card); color: var(--text); font: inherit; }
.problem { margin: 0; color: var(--problem); }
`;
