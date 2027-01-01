// The website's pages. Everything that came from the repo goes through escape() or renderNote().

import { captionOf, ideasIn, skillName, slugOf, TYPES, typeOf } from "./library.js";
import { escape, renderNote } from "./markdown.js";

export const TITLE = "Resource Manager";
const KINDS = { reel: "Reel", post: "Post", video: "Video", image: "Image", article: "Article", paper: "Paper" };
const SHOWN_TOPICS = 8;
const STATUS = { "to set up": "attention", ready: "success" };

// Icons from GitHub's Octicons, MIT License, Copyright (c) GitHub Inc. See website/OCTICONS-LICENSE.
const ICONS = {
  logo: '<path d="M7.122.392a1.75 1.75 0 0 1 1.756 0l5.003 2.902c.83.481.83 1.68 0 2.162L8.878 8.358a1.75 1.75 0 0 1-1.756 0L2.119 5.456a1.251 1.251 0 0 1 0-2.162ZM8.125 1.69a.248.248 0 0 0-.25 0l-4.63 2.685 4.63 2.685a.248.248 0 0 0 .25 0l4.63-2.685ZM1.601 7.789a.75.75 0 0 1 1.025-.273l5.249 3.044a.248.248 0 0 0 .25 0l5.249-3.044a.75.75 0 0 1 .752 1.298l-5.248 3.044a1.75 1.75 0 0 1-1.756 0L1.874 8.814A.75.75 0 0 1 1.6 7.789Zm0 3.5a.75.75 0 0 1 1.025-.273l5.249 3.044a.248.248 0 0 0 .25 0l5.249-3.044a.75.75 0 0 1 .752 1.298l-5.248 3.044a1.75 1.75 0 0 1-1.756 0l-5.248-3.044a.75.75 0 0 1-.273-1.025Z"/>',
  skill: '<path d="M9.504.43a1.516 1.516 0 0 1 2.437 1.713L10.415 5.5h2.123c1.57 0 2.346 1.909 1.22 3.004l-7.34 7.142a1.249 1.249 0 0 1-.871.354h-.302a1.25 1.25 0 0 1-1.157-1.723L5.633 10.5H3.462c-1.57 0-2.346-1.909-1.22-3.004L9.503.429Zm1.047 1.074L3.286 8.571A.25.25 0 0 0 3.462 9H6.75a.75.75 0 0 1 .694 1.034l-1.713 4.188 6.982-6.793A.25.25 0 0 0 12.538 7H9.25a.75.75 0 0 1-.683-1.06l2.008-4.418.003-.006a.036.036 0 0 0-.004-.009l-.006-.006-.008-.001c-.003 0-.006.002-.009.004Z"/>',
  software: '<path d="M1.5 3.25c0-.966.784-1.75 1.75-1.75h2.5c.966 0 1.75.784 1.75 1.75v2.5A1.75 1.75 0 0 1 5.75 7.5h-2.5A1.75 1.75 0 0 1 1.5 5.75Zm7 0c0-.966.784-1.75 1.75-1.75h2.5c.966 0 1.75.784 1.75 1.75v2.5a1.75 1.75 0 0 1-1.75 1.75h-2.5A1.75 1.75 0 0 1 8.5 5.75Zm-7 7c0-.966.784-1.75 1.75-1.75h2.5c.966 0 1.75.784 1.75 1.75v2.5a1.75 1.75 0 0 1-1.75 1.75h-2.5a1.75 1.75 0 0 1-1.75-1.75Zm7 0c0-.966.784-1.75 1.75-1.75h2.5c.966 0 1.75.784 1.75 1.75v2.5a1.75 1.75 0 0 1-1.75 1.75h-2.5a1.75 1.75 0 0 1-1.75-1.75ZM3.25 3a.25.25 0 0 0-.25.25v2.5c0 .138.112.25.25.25h2.5A.25.25 0 0 0 6 5.75v-2.5A.25.25 0 0 0 5.75 3Zm7 0a.25.25 0 0 0-.25.25v2.5c0 .138.112.25.25.25h2.5a.25.25 0 0 0 .25-.25v-2.5a.25.25 0 0 0-.25-.25Zm-7 7a.25.25 0 0 0-.25.25v2.5c0 .138.112.25.25.25h2.5a.25.25 0 0 0 .25-.25v-2.5a.25.25 0 0 0-.25-.25Zm7 0a.25.25 0 0 0-.25.25v2.5c0 .138.112.25.25.25h2.5a.25.25 0 0 0 .25-.25v-2.5a.25.25 0 0 0-.25-.25Z"/>',
  project: '<path d="M4.75 7a.75.75 0 0 0 0 1.5h4.5a.75.75 0 0 0 0-1.5h-4.5ZM5 4.75A.75.75 0 0 1 5.75 4h5.5a.75.75 0 0 1 0 1.5h-5.5A.75.75 0 0 1 5 4.75ZM6.75 10a.75.75 0 0 0 0 1.5h4.5a.75.75 0 0 0 0-1.5h-4.5Z"/><path d="M0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v12.5A1.75 1.75 0 0 1 14.25 16H1.75A1.75 1.75 0 0 1 0 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v12.5c0 .138.112.25.25.25h12.5a.25.25 0 0 0 .25-.25V1.75a.25.25 0 0 0-.25-.25Z"/>',
  other: '<path d="m8.878.392 5.25 3.045c.54.314.872.89.872 1.514v6.098a1.75 1.75 0 0 1-.872 1.514l-5.25 3.045a1.75 1.75 0 0 1-1.756 0l-5.25-3.045A1.75 1.75 0 0 1 1 11.049V4.951c0-.624.332-1.201.872-1.514L7.122.392a1.75 1.75 0 0 1 1.756 0ZM7.875 1.69l-4.63 2.685L8 7.133l4.755-2.758-4.63-2.685a.248.248 0 0 0-.25 0ZM2.5 5.677v5.372c0 .09.047.171.125.216l4.625 2.683V8.432Zm6.25 8.271 4.625-2.683a.25.25 0 0 0 .125-.216V5.677L8.75 8.432Z"/>',
  search: '<path d="M10.68 11.74a6 6 0 0 1-7.922-8.982 6 6 0 0 1 8.982 7.922l3.04 3.04a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215ZM11.5 7a4.499 4.499 0 1 0-8.997 0A4.499 4.499 0 0 0 11.5 7Z"/>',
  more: '<path d="M8 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM1.5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm13 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z"/>',
  external: '<path d="M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z"/>',
  check: '<path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"/>',
};
const icon = (name, label) =>
  `<svg class="icon" viewBox="0 0 16 16" width="16" height="16"${label ? ` role="img" aria-label="${escape(label)}"` : ' aria-hidden="true"'}>${ICONS[name]}</svg>`;
const typeIcon = (entry) => {
  const type = typeOf(entry);
  return `<span class="type type-${type}">${icon(type, TYPES[type]?.one ?? "Other")}</span>`;
};

export function loginPage(problem) {
  return page(
    "Log in",
    `<main class="login">
      <div class="login-mark">${icon("logo")}</div>
      <h1>Sign in to ${TITLE}</h1>
      ${problem ? `<p class="flash flash-danger" role="alert">${escape(problem)}</p>` : ""}
      <form class="box login-box" method="post" action="/login">
        <label>Password
          <input name="password" type="password" autocomplete="current-password" required autofocus>
        </label>
        <button class="btn btn-primary btn-block">Sign in</button>
      </form>
    </main>`,
  );
}

// The address of a list with its filters. Empty values are left out.
export function listAddress(view, filters = {}) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value && value !== 1));
  const path = view === "preliminary" ? "/preliminary" : "/";
  return params.size ? `${path}?${params}` : path;
}

// One list, Resources or Preliminary, with its filters on the side.
export function listPage({ view, counts, entries, filters, facets, page: number, pages }) {
  const { type, topic, q } = filters;
  const keep = { type, topic, q };
  const link = (changes) => escape(listAddress(view, { ...keep, ...changes }));
  const typeLinks = [["", "All", icon("logo")], ...Object.entries(TYPES).map(([name, { many }]) => [name, many, icon(name)])]
    .map(([name, text, symbol]) => `<a class="menu-item" href="${link({ type: name })}"${(type ?? "") === name ? ' aria-current="page"' : ""}>
        ${symbol}<span>${escape(text)}</span><span class="counter">${facets.counts[name || "all"]}</span></a>`)
    .join("");
  const chip = ([name, count]) =>
    `<a class="topic" href="${link({ topic: topic === name ? "" : name })}"${topic === name ? ' aria-current="true"' : ""}>${escape(name)} <span>${count}</span></a>`;
  // The most used topics, and the chosen one, are always in view. The rest fold away.
  const inView = facets.topics.filter(([name], index) => index < SHOWN_TOPICS || name === topic);
  const rest = facets.topics.filter((entry) => !inView.includes(entry));
  const topicLinks = inView.map(chip).join("") +
    (rest.length ? `<details class="more-topics"><summary>${rest.length} more</summary><div class="topics">${rest.map(chip).join("")}</div></details>` : "");
  const empty = view === "preliminary"
    ? "Nothing saved yet. Share a reel to your bot or inbox account and it shows up here."
    : "No resources yet. Open something under Preliminary and press Use this.";
  const filteredOut = q || type || topic;
  const rows = entries.map((entry) => (view === "preliminary" ? itemRow(entry) : resourceRow(entry))).join("");
  const links = [
    number > 1 ? `<a class="btn" href="${link({ page: number - 1 })}">Newer</a>` : "",
    number < pages ? `<a class="btn" href="${link({ page: number + 1 })}">Older</a>` : "",
  ].join("");

  return page(
    view === "preliminary" ? "Preliminary" : "Resources",
    `${header()}
    ${tabs(view, counts)}
    <div class="layout">
      <aside class="sidebar">
        <nav class="menu" aria-label="Filter by type">${typeLinks}</nav>
        ${topicLinks ? `<h2 class="sidebar-heading">Topics</h2><nav class="topics" aria-label="Filter by topic">${topicLinks}</nav>` : ""}
      </aside>
      <main class="content">
        <form class="search" method="get" action="${view === "preliminary" ? "/preliminary" : "/"}" role="search">
          ${type ? `<input type="hidden" name="type" value="${escape(type)}">` : ""}
          ${topic ? `<input type="hidden" name="topic" value="${escape(topic)}">` : ""}
          <label class="search-field">${icon("search")}<span class="sr-only">Search</span>
            <input type="search" name="q" value="${escape(q)}" placeholder="Search ${view === "preliminary" ? "saved items" : "resources"}" autocomplete="off">
          </label>
        </form>
        ${filteredOut ? `<p class="filters-note">${facets.shown} ${facets.shown === 1 ? "result" : "results"}${topic ? ` in <strong>${escape(topic)}</strong>` : ""}${q ? ` for <strong>${escape(q)}</strong>` : ""} · <a href="${escape(listAddress(view))}">Clear filters</a></p>` : ""}
        ${rows ? `<ul class="box list">${rows}</ul>` : `<div class="box blank"><p>${filteredOut ? "Nothing matches these filters." : empty}</p></div>`}
        ${links ? `<nav class="pages" aria-label="Pages">${links}</nav>` : ""}
      </main>
    </div>`,
  );
}

function header() {
  return `<header class="topbar">
      <a class="brand" href="/">${icon("logo")}<span>${TITLE}</span></a>
      <form method="post" action="/logout"><button class="btn btn-invisible">Sign out</button></form>
    </header>`;
}

function tabs(view, counts) {
  const tab = (name, href, text, count) =>
    `<a href="${href}"${view === name ? ' aria-current="page"' : ""}>${text}<span class="counter">${count}</span></a>`;
  return `<nav class="tabs" aria-label="Areas"><div class="tabs-inner">
      ${tab("resources", "/", "Resources", counts.resources)}
      ${tab("preliminary", "/preliminary", "Preliminary", counts.items)}
    </div></nav>`;
}

function resourceRow(resource) {
  const address = resource.pending ? null : `/resource/${resource.slug}`;
  const details = [resource.project, resource.source ? `from “${resource.source.title}”` : ""].filter(Boolean);
  return `<li class="row">
      ${typeIcon(resource)}
      <div class="row-main">
        <h3 class="row-title">${address ? `<a href="${address}">${escape(resource.name)}</a>` : escape(resource.name)} ${statusLabel(resource)}</h3>
        ${resource.summary ? `<p class="row-summary">${escape(resource.summary)}</p>` : ""}
        ${details.length ? `<p class="row-meta">${details.map(escape).join(" · ")}</p>` : ""}
      </div>
      <div class="row-actions">${address ? `<a class="btn btn-primary" href="${address}">Open</a>` : ""}</div>
    </li>`;
}

function statusLabel(resource) {
  if (resource.pending) return '<span class="label">Saving to GitHub…</span>';
  return `<span class="label label-${STATUS[resource.status] ?? "neutral"}">${escape(resource.status)}</span>`;
}

function itemRow(item) {
  const address = `/item/${item.id}`;
  const menu = [
    `<a href="${address}#use">Use this…</a>`,
    original(item) ? `<a href="${escape(original(item))}" rel="noreferrer">Open original ${icon("external")}</a>` : "",
  ].filter(Boolean);
  const used = item.usedAs.map((resource) => `<span class="label label-success">${icon("check")} ${escape(resource.name)}</span>`);
  return `<li class="row" id="item-${item.id}">
      ${typeIcon(item)}
      <div class="row-main">
        <h3 class="row-title"><a href="${address}">${escape(item.title)}</a> ${used.join(" ")}</h3>
        ${item.summary ? `<p class="row-summary">${escape(item.summary)}</p>` : ""}
        <p class="row-meta">${escape(meta(item))}${item.topics.length ? " · " : ""}${item.topics.map((name) => `<span class="topic-plain">${escape(name)}</span>`).join(" ")}</p>
      </div>
      <div class="row-actions">
        <a class="btn btn-primary" href="${address}">Open</a>
        <details class="dropdown">
          <summary class="btn btn-icon">${icon("more", "More")}</summary>
          <div class="dropdown-menu">${menu.join("")}</div>
        </details>
      </div>
    </li>`;
}

function meta(item) {
  const attachments = Array.isArray(item.attachments) ? item.attachments : [];
  const kind = KINDS[attachments[0]?.kind] ?? "Message";
  return [kind, day(item.sent_at)].filter(Boolean).join(" · ");
}

// One saved item: its note, what was made from it, and the Use this and Delete forms.
export function itemPage({ item, note, draft, projects, resources, counts, canChange, problem }) {
  const actions = [
    original(item) ? `<a class="btn" href="${escape(original(item))}" rel="noreferrer">Open original ${icon("external")}</a>` : "",
  ].filter(Boolean);
  const caption = captionOf(item);
  const chosen = item.usedAs.map(
    (resource) => `<li>${resource.pending ? escape(resource.name) : `<a href="/resource/${resource.slug}">${escape(resource.name)}</a>`} ${statusLabel(resource)}</li>`,
  );
  return page(
    item.title,
    `${header()}
    ${tabs("preliminary", counts)}
    <div class="detail">
      <p class="crumbs"><a href="/preliminary">Preliminary</a> / ${escape(TYPES[typeOf(item)]?.one ?? "Other")}</p>
      <div class="detail-head">
        <h1>${typeIcon(item)} ${escape(item.title)}</h1>
        <div class="detail-actions">${actions.join("")}${canChange ? '<a class="btn btn-primary" href="#use">Use this</a>' : ""}</div>
      </div>
      <p class="row-meta">${escape(meta(item))}${item.topics.length ? " · " : ""}${item.topics.map(escape).join(", ")}</p>
      ${chosen.length ? `<div class="flash">Already a resource: <ul class="inline-list">${chosen.join("")}</ul></div>` : ""}
      <article class="box markdown">${note ? renderNote(note, mentionable(resources)) : `<p>${escape(item.summary ?? "There is no note for this item.")}</p>`}</article>
      ${draft ? `<details class="box fold"><summary>Skill draft <span class="label">off until you use it</span></summary><div class="markdown">${renderNote(draft)}</div></details>` : ""}
      ${caption ? `<details class="box fold"><summary>Original caption</summary><p class="caption">${escape(caption)}</p></details>` : ""}
      ${canChange ? useForm({ item, note, draft, projects, resources, problem }) : ""}
      ${canChange ? deleteForm(item) : ""}
    </div>`,
  );
}

const mentionable = (resources) =>
  new Map(resources.filter((resource) => !resource.pending).map((resource) => [resource.name, `/resource/${resource.slug}`]));

function useForm({ item, note, draft, projects, resources, problem }) {
  const taken = new Set(resources.map((resource) => resource.slug));
  const options = ideasIn(note).map((idea) => {
    const done = taken.has(slugOf(idea.name));
    return `<label class="choice${done ? " choice-done" : ""}">
        <input type="radio" name="pick" value="idea:${escape(idea.name)}"${done ? " disabled" : ""}>
        <span><strong>${escape(idea.name)}</strong> <span class="label label-${idea.estimate === "Use now" ? "success" : "neutral"}">${escape(idea.estimate)}</span>
        <span class="choice-why">${done ? "Already one of your resources." : `${escape(idea.project)}: ${escape(idea.why)}`}</span></span>
      </label>`;
  });
  if (draft) {
    const concerns = item.skill?.held_because ?? [];
    options.unshift(`<label class="choice">
        <input type="radio" name="pick" value="skill:">
        <span><strong>${escape(skillName(item))}</strong> <span class="label label-accent">Skill draft</span>
        <span class="choice-why">Switches on the skill above, so Claude Code uses it in this repo. A second Claude checks it first, and if it finds a concern and the box below is not ticked, nothing is added${concerns.length ? `. Concerns found: ${escape(concerns.join("; "))}` : ""}.</span></span>
      </label>
      <label class="tick"><input type="checkbox" name="approved" value="yes"> I have read the draft and want it even if the check finds a concern</label>`);
  }
  const projectOptions = ["", ...projects].map((name) => `<option value="${escape(name)}">${name ? escape(name) : "No project"}</option>`);
  const typeOptions = [...Object.entries(TYPES).map(([name, { one }]) => [name, one]), ["other", "Other"]]
    .map(([name, text]) => `<option value="${name}"${typeOf(item) === name ? " selected" : ""}>${text}</option>`);
  return `<section class="box panel" id="use">
      <h2 class="panel-title">Use this</h2>
      <form method="post" action="/use" class="stack">
        <input type="hidden" name="id" value="${escape(item.id)}">
        ${problem ? `<p class="flash flash-danger" role="alert">${escape(problem)}</p>` : ""}
        ${options.length ? `<fieldset><legend>What do you want to use?</legend>${options.join("")}</fieldset>` : ""}
        <label>${options.length ? "Or something else from it" : "What do you want to use from it?"}
          <input name="other" maxlength="80" placeholder="For example: Playwright" autocomplete="off">
        </label>
        <div class="split">
          <label>For project <select name="project">${projectOptions.join("")}</select></label>
          <label>Type <select name="type">${typeOptions.join("")}</select></label>
        </div>
        <p class="hint">It is added to Resources as “to set up”. Tell Claude in a Claude Code session to set it up.</p>
        <div><button class="btn btn-primary">Add to Resources</button></div>
      </form>
    </section>`;
}

function deleteForm(item) {
  return `<details class="box fold danger-zone">
      <summary>Delete this item</summary>
      <form method="post" action="/delete" class="stack">
        <input type="hidden" name="id" value="${escape(item.id)}">
        <p>This removes the item, its note and its skill draft from this site and from your GitHub repo. Resources you chose from it stay.</p>
        <div><button class="btn btn-danger">Delete this item</button></div>
      </form>
    </details>`;
}

export function resourcePage({ resource, counts }) {
  return page(
    resource.name,
    `${header()}
    ${tabs("resources", counts)}
    <div class="detail">
      <p class="crumbs"><a href="/">Resources</a> / ${escape(TYPES[typeOf(resource)]?.one ?? "Other")}</p>
      <div class="detail-head">
        <h1>${typeIcon(resource)} ${escape(resource.name)} ${statusLabel(resource)}</h1>
        <div class="detail-actions">
          ${resource.link ? `<a class="btn" href="${escape(resource.link)}" rel="noreferrer">Open original ${icon("external")}</a>` : ""}
          ${resource.source ? `<a class="btn btn-primary" href="/item/${resource.source.id}">Open saved item</a>` : ""}
        </div>
      </div>
      <p class="row-meta">${[resource.project, resource.added ? `added ${resource.added}` : ""].filter(Boolean).map(escape).join(" · ")}</p>
      <article class="box markdown">${renderNote(resource.body.replace(/^# .*\n+/, "")) || `<p>${escape(resource.about)}</p>`}</article>
    </div>`,
  );
}

export function errorPage(message) {
  return page("Something went wrong", `${header()}<main class="detail"><div class="flash flash-danger">${escape(message)}</div><p><a href="/">Back to Resources</a></p></main>`);
}

// Direct links to a file stop working soon after the message arrives, so only a post's own page is offered.
function original(item) {
  const attachments = Array.isArray(item.attachments) ? item.attachments : [];
  return attachments.find(
    (attachment) => /^https:\/\//i.test(attachment?.url ?? "") && !attachment.media_check?.downloaded,
  )?.url;
}

function day(sentAt) {
  const date = new Date(Number(sentAt) || Number.NaN);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function page(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title === TITLE ? title : `${title} · ${TITLE}`)}</title>
<style>${STYLE}</style>
</head>
<body>${body}</body>
</html>`;
}

// Colours and sizes follow GitHub's Primer design system.
const STYLE = `
:root { color-scheme: light dark; --bg: #fff; --inset: #f6f8fa; --muted-bg: #eff2f5; --fg: #1f2328; --muted: #59636e; --border: #d1d9e0; --border-muted: #d1d9e0b3;
  --accent: #0969da; --accent-bg: #ddf4ff; --success: #1a7f37; --success-bg: #dafbe1; --primary: #1f883d; --primary-hover: #1c8139; --attention: #9a6700; --attention-bg: #fff8c5;
  --danger: #d1242f; --danger-bg: #ffebe9; --header: #f6f8fa; --shadow: 0 1px 3px #1f232826, 0 8px 24px #4247501f;
  --mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace; }
@media (prefers-color-scheme: dark) { :root { --bg: #0d1117; --inset: #151b23; --muted-bg: #212830; --fg: #f0f6fc; --muted: #9198a1; --border: #3d444d; --border-muted: #3d444db3;
  --accent: #4493f8; --accent-bg: #388bfd1a; --success: #3fb950; --success-bg: #2ea04326; --primary: #238636; --primary-hover: #29903b; --attention: #d29922; --attention-bg: #bb800926;
  --danger: #f85149; --danger-bg: #f851491a; --header: #010409; --shadow: 0 0 0 1px #3d444d, 0 8px 24px #010409; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.icon { width: 16px; height: 16px; fill: currentColor; vertical-align: text-bottom; flex: none; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }

.topbar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 12px 24px; background: var(--header); }
.brand { display: flex; align-items: center; gap: 10px; color: var(--fg); font-weight: 600; font-size: 16px; }
.brand .icon { width: 24px; height: 24px; }
.brand:hover { text-decoration: none; }
.tabs { background: var(--header); border-bottom: 1px solid var(--border); padding: 0 24px; }
.tabs-inner { display: flex; gap: 8px; max-width: 1280px; margin: 0 auto; }
.tabs a { position: relative; display: flex; align-items: center; gap: 8px; padding: 8px 8px 12px; color: var(--fg); }
.tabs a:hover { text-decoration: none; }
.tabs a:hover::before { content: ""; position: absolute; inset: 4px 0 8px; border-radius: 6px; background: var(--muted-bg); z-index: -1; }
.tabs a[aria-current]::after { content: ""; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; border-radius: 6px; background: #fd8c73; }
.tabs a[aria-current] { font-weight: 600; }
.counter { display: inline-block; min-width: 20px; padding: 0 6px; border-radius: 2em; background: var(--muted-bg); color: var(--fg); font-size: 12px; font-weight: 500; line-height: 18px; text-align: center; }

.layout { display: grid; grid-template-columns: 256px minmax(0, 1fr); gap: 24px; max-width: 1280px; margin: 0 auto; padding: 24px; }
.menu { display: grid; gap: 2px; }
.menu-item { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 6px; color: var(--fg); }
.menu-item span:first-of-type { flex: 1; }
.menu-item:hover { background: var(--muted-bg); text-decoration: none; }
.menu-item[aria-current] { position: relative; background: var(--muted-bg); font-weight: 600; }
.menu-item[aria-current]::before { content: ""; position: absolute; left: -8px; top: 6px; bottom: 6px; width: 4px; border-radius: 6px; background: var(--accent); }
.menu-item .icon { color: var(--muted); }
.sidebar-heading { margin: 20px 8px 8px; font-size: 12px; font-weight: 600; color: var(--muted); }
.topics { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 8px; }
.topic { padding: 0 10px; border-radius: 2em; background: var(--accent-bg); color: var(--accent); font-size: 12px; font-weight: 500; line-height: 22px; }
.topic span { opacity: .7; }
.topic:hover { background: var(--accent); color: #fff; text-decoration: none; }
.topic[aria-current] { background: var(--accent); color: #fff; }

.more-topics { flex-basis: 100%; }
.more-topics > summary { color: var(--muted); font-size: 12px; padding: 4px 0; }
.more-topics > .topics { padding: 4px 0 0; }

.search { margin-bottom: 16px; }
.search-field { position: relative; display: block; }
.search-field .icon { position: absolute; left: 10px; top: 9px; color: var(--muted); }
.search-field input { padding-left: 32px; }
input, select { width: 100%; min-height: 32px; padding: 5px 12px; border: 1px solid var(--border); border-radius: 6px; background: var(--bg); color: var(--fg); font: inherit; }
input:focus, select:focus { border-color: var(--accent); outline: 2px solid var(--accent); outline-offset: -1px; }
label { display: grid; gap: 6px; font-weight: 600; }
.filters-note { margin: -4px 0 12px; color: var(--muted); }

.box { border: 1px solid var(--border); border-radius: 6px; background: var(--bg); }
.list { list-style: none; margin: 0; padding: 0; }
.row { display: flex; gap: 12px; align-items: flex-start; padding: 12px 16px; border-top: 1px solid var(--border-muted); }
.row:first-child { border-top: 0; }
.row:hover { background: var(--inset); }
.type { display: flex; padding-top: 3px; color: var(--muted); }
.type-skill { color: var(--attention); }
.type-software { color: var(--accent); }
.type-project { color: var(--success); }
.row-main { flex: 1; min-width: 0; }
.row-title { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.5; overflow-wrap: anywhere; }
.row-title a { color: var(--fg); }
.row-title a:hover { color: var(--accent); }
.row-summary { margin: 2px 0 0; color: var(--muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.row-meta { margin: 6px 0 0; color: var(--muted); font-size: 12px; }
.topic-plain { display: inline-block; padding: 0 7px; border: 1px solid var(--border); border-radius: 2em; line-height: 18px; }
.row-actions { display: flex; gap: 8px; align-items: center; }
.blank { padding: 32px; text-align: center; color: var(--muted); }
.pages { display: flex; justify-content: center; gap: 8px; padding: 16px 0; }

.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 0 12px; border: 1px solid var(--border); border-radius: 6px;
  background: var(--inset); color: var(--fg); font: inherit; font-weight: 500; white-space: nowrap; cursor: pointer; }
.btn:hover { background: var(--muted-bg); text-decoration: none; }
.btn-primary { border-color: #1f232826; background: var(--primary); color: #fff; font-weight: 600; }
.btn-primary:hover { background: var(--primary-hover); }
.btn-danger { color: var(--danger); }
.btn-danger:hover { border-color: var(--danger); background: var(--danger); color: #fff; }
.btn-invisible { border-color: transparent; background: none; color: var(--accent); }
.btn-icon { width: 32px; padding: 0; color: var(--muted); }
.btn-block { width: 100%; }
.label { display: inline-flex; align-items: center; gap: 4px; padding: 0 7px; border: 1px solid var(--border); border-radius: 2em; color: var(--muted); font-size: 12px; font-weight: 500; line-height: 18px; vertical-align: middle; white-space: nowrap; }
.label .icon { width: 12px; height: 12px; }
.label-success { border-color: var(--success); color: var(--success); }
.label-attention { border-color: var(--attention); color: var(--attention); }
.label-accent { border-color: var(--accent); color: var(--accent); }

details > summary { list-style: none; cursor: pointer; }
details > summary::-webkit-details-marker { display: none; }
.dropdown { position: relative; }
.dropdown-menu { position: absolute; right: 0; top: calc(100% + 4px); z-index: 10; min-width: 180px; padding: 4px 0; border: 1px solid var(--border); border-radius: 12px; background: var(--bg); box-shadow: var(--shadow); }
.dropdown-menu a { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 8px; padding: 6px 8px; border-radius: 6px; color: var(--fg); }
.dropdown-menu a:hover { background: var(--muted-bg); text-decoration: none; }

.detail { max-width: 960px; margin: 0 auto; padding: 24px; }
.crumbs { margin: 0 0 8px; color: var(--muted); }
.detail-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 12px; }
.detail-head h1 { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; font-size: 24px; font-weight: 400; line-height: 1.3; overflow-wrap: anywhere; }
.detail-head h1 .type { padding: 0; }
.detail-head h1 .type .icon { width: 20px; height: 20px; }
.detail-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.detail > .row-meta { margin: 8px 0 16px; padding-bottom: 16px; border-bottom: 1px solid var(--border-muted); font-size: 14px; }
.detail > .box { margin-bottom: 16px; }
.flash { margin: 0 0 16px; padding: 12px 16px; border: 1px solid var(--accent); border-radius: 6px; background: var(--accent-bg); }
.flash-danger { border-color: var(--danger); background: var(--danger-bg); }
.inline-list { display: inline; margin: 0; padding: 0; list-style: none; }
.inline-list li { display: inline; margin-right: 12px; }

.markdown { padding: 16px 32px 24px; font-size: 16px; overflow-wrap: anywhere; }
.markdown h1 { margin: 16px 0; padding-bottom: .3em; border-bottom: 1px solid var(--border-muted); font-size: 2em; font-weight: 600; line-height: 1.25; }
.markdown h2 { margin: 24px 0 16px; padding-bottom: .3em; border-bottom: 1px solid var(--border-muted); font-size: 1.5em; font-weight: 600; line-height: 1.25; }
.markdown p, .markdown ul, .markdown ol, .markdown blockquote { margin: 0 0 16px; }
.markdown ul, .markdown ol { padding-left: 2em; }
.markdown li + li { margin-top: .25em; }
.markdown blockquote { padding: 0 1em; border-left: .25em solid var(--border); color: var(--muted); }
.markdown code { padding: .2em .4em; border-radius: 6px; background: var(--muted-bg); font: 85% var(--mono); }
.markdown .row { display: block; margin: 0 0 12px; padding: 12px 16px; border: 1px solid var(--border); border-radius: 6px; background: var(--inset); }
.markdown .row h3 { margin: 0 0 8px; font-size: 16px; }
.markdown dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0; font-size: 14px; }
.markdown dt { color: var(--muted); }
.markdown dd { margin: 0; }
.fold > summary { padding: 12px 16px; font-weight: 600; }
.fold > summary::before { content: "▸ "; color: var(--muted); }
.fold[open] > summary { border-bottom: 1px solid var(--border-muted); }
.fold[open] > summary::before { content: "▾ "; }
.fold .markdown { font-size: 14px; }
.fold > form { padding: 16px; }
.caption { margin: 0; padding: 16px; white-space: pre-wrap; overflow-wrap: anywhere; }
.danger-zone { border-color: var(--danger); }
.danger-zone > summary { color: var(--danger); }
.danger-zone p { margin: 0; }

.panel { padding: 0; }
.panel-title { margin: 0; padding: 12px 16px; border-bottom: 1px solid var(--border); background: var(--inset); border-radius: 6px 6px 0 0; font-size: 14px; }
.stack { display: grid; gap: 16px; padding: 16px; }
fieldset { display: grid; gap: 8px; margin: 0; padding: 0; border: 0; }
legend { margin-bottom: 8px; font-weight: 600; }
.choice { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border: 1px solid var(--border); border-radius: 6px; font-weight: 400; cursor: pointer; }
.choice:has(input:checked) { border-color: var(--accent); background: var(--accent-bg); }
.choice input, .tick input { width: auto; min-height: 0; margin: 3px 0 0; accent-color: var(--accent); }
.choice-done { opacity: .6; cursor: default; }
.choice-why { display: block; margin-top: 2px; color: var(--muted); font-size: 12px; }
.tick { display: flex; gap: 8px; font-weight: 400; }
.split { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.hint { margin: 0; color: var(--muted); font-size: 12px; }

.login { max-width: 340px; margin: 0 auto; padding: 48px 16px; text-align: center; }
.login-mark .icon { width: 48px; height: 48px; }
.login h1 { margin: 16px 0; font-size: 24px; font-weight: 300; }
.login-box { display: grid; gap: 16px; padding: 16px; background: var(--inset); text-align: left; }

@media (max-width: 767px) {
  .topbar, .tabs { padding-left: 16px; padding-right: 16px; }
  .layout { grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 16px; }
  .menu { display: flex; overflow-x: auto; gap: 4px; }
  .menu-item { flex: none; border: 1px solid var(--border); }
  .menu-item[aria-current]::before { display: none; }
  .menu-item[aria-current] { border-color: var(--accent); }
  .sidebar-heading { margin: 12px 0 6px; }
  .topics { padding: 0; }
  .row { flex-wrap: wrap; padding: 12px; }
  .row-main { flex-basis: calc(100% - 28px); }
  .row-actions { width: 100%; padding-left: 28px; }
  .detail { padding: 16px; }
  .markdown { padding: 8px 16px 16px; }
  .split { grid-template-columns: 1fr; }
}
`;
