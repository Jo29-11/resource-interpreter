// Resource Manager: a small private website over the private repo, for one login. It shows what was chosen
// (Resources) and everything that was sent in (Preliminary), and asks the receiver to change the repo.

import { checkLogin, endSession, owner, readSession, startSession } from "./accounts.js";
import { combine, filtered, readChoice, TYPES } from "./library.js";
import { errorPage, itemPage, listAddress, listPage, loginPage, resourcePage } from "./pages.js";
import { Pending, readPending, rememberChosen, rememberDeleted } from "./pending.js";
import { chooseResource, deleteItem, readItemTexts, readLibrary } from "./storage.js";

// Cloudflare finds the storage for pending changes through this export.
export { Pending };

const PAGE_SIZE = 30;

export default {
  async fetch(request, env) {
    let response;
    try {
      response = await route(request, env);
    } catch (error) {
      console.error(error.message);
      response = html(errorPage("That didn't work right now. Try again in a few minutes."), 502);
    }
    return secured(response);
  },
};

async function route(request, env) {
  const url = new URL(request.url);
  const where = `${request.method} ${url.pathname}`;

  // Forms on other websites must not be able to log anyone in or out.
  if (request.method === "POST" && request.headers.get("origin") !== url.origin) {
    return html(errorPage("That request didn't come from this website."), 403);
  }
  if (where === "GET /login") return html(loginPage());
  if (where === "POST /login") return logIn(request, env);
  if (where === "POST /logout") return redirect("/login", endSession());

  const username = await readSession(request, env);
  if (!username) return redirect("/login");

  if (where === "GET /") return showList("resources", username, url, env);
  if (where === "GET /preliminary") return showList("preliminary", username, url, env);
  if (where === "POST /use" && env.RECEIVER) return useItem(username, request, env);
  if (where === "POST /delete" && env.RECEIVER) return removeItem(username, request, env);

  const item = /^\/item\/([0-9a-f]{16})$/.exec(url.pathname);
  if (request.method === "GET" && item) return showItem(username, item[1], env);
  const resource = /^\/resource\/([a-z0-9-]{1,100})$/.exec(url.pathname);
  if (request.method === "GET" && resource) return showResource(username, resource[1], env);
  return notFound();
}

async function library(username, env) {
  const [saved, pending] = await Promise.all([readLibrary(username, env), readPending(username, env)]);
  const both = combine(saved, pending);
  return { ...both, counts: { resources: both.resources.length, items: both.items.length } };
}

async function showList(view, username, url, env) {
  const { items, resources, counts } = await library(username, env);
  const asked = (name) => (url.searchParams.get(name) ?? "").trim();
  const filters = {
    type: Object.hasOwn(TYPES, asked("type")) ? asked("type") : "",
    topic: asked("topic").toLowerCase(),
    q: asked("q").slice(0, 100),
  };
  const facets = filtered(view === "preliminary" ? items : resources, { type: filters.type, topic: filters.topic, search: filters.q });
  const pages = Math.max(1, Math.ceil(facets.shown.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(asked("page"), 10) || 1));
  const entries = facets.shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return html(listPage({ view, counts, entries, filters, facets: { ...facets, shown: facets.shown.length }, page, pages }));
}

async function showItem(username, id, env, problem) {
  const { items, resources, counts } = await library(username, env);
  const item = items.find((entry) => entry.id === id);
  if (!item) return notFound();
  const texts = await readItemTexts(username, id, env);
  const page = itemPage({ item, ...texts, resources, counts, canChange: Boolean(env.RECEIVER), problem });
  return html(page, problem ? 400 : 200);
}

async function showResource(username, slug, env) {
  const { resources, counts } = await library(username, env);
  const resource = resources.find((entry) => entry.slug === slug && !entry.pending);
  return resource ? html(resourcePage({ resource, counts })) : notFound();
}

async function useItem(username, request, env) {
  const form = await request.formData();
  const id = itemId(form);
  const { items, resources } = id ? await library(username, env) : {};
  const item = items?.find((entry) => entry.id === id);
  if (!item) return html(errorPage("That item doesn't exist."), 400);
  const { projects, draft } = await readItemTexts(username, id, env);
  const { choice, resource, problem } = readChoice(form, item, { projects, resources, draft });
  if (problem) return showItem(username, id, env, problem);
  await chooseResource(choice, env);
  await rememberChosen(username, resource, env);
  return redirect("/");
}

async function removeItem(username, request, env) {
  const form = await request.formData();
  const id = itemId(form);
  if (!id) return html(errorPage("That item doesn't exist."), 400);
  await deleteItem(username, id, env);
  await rememberDeleted(username, id, env);
  return redirect(listAddress("preliminary"));
}

function itemId(form) {
  return /^[0-9a-f]{16}$/.exec(String(form.get("id") ?? ""))?.[0] ?? null;
}

async function logIn(request, env) {
  const form = await request.formData();
  const password = String(form.get("password") ?? "");

  if (env.LOGIN_LIMIT && !(await env.LOGIN_LIMIT.limit({ key: "owner" })).success) {
    return html(loginPage("Too many attempts. Wait a minute, then try again."), 429);
  }
  if (!owner(env) || !(await checkLogin(password, env))) {
    return html(loginPage("That password isn't right."), 401);
  }
  return redirect("/", await startSession(env));
}

const notFound = () => html(errorPage("There's nothing at this address."), 404);

function html(body, status = 200) {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

function redirect(location, cookie) {
  const headers = new Headers({ location });
  if (cookie) headers.set("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}

function secured(response) {
  const { headers } = response;
  headers.set("cache-control", "private, no-store");
  headers.set(
    "content-security-policy",
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  );
  headers.set("referrer-policy", "same-origin");
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-robots-tag", "noindex");
  return response;
}
