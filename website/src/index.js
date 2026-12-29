// A small private website over the saved items. Each login belongs to one sender username and
// only ever reads that sender's folder. The username always comes from the signed session,
// never from the address or a form field.

import { checkLogin, endSession, readSession, startSession } from "./accounts.js";
import { errorPage, itemsPage, loginPage } from "./pages.js";
import { listItems } from "./storage.js";

const PAGE_SIZE = 30;

export default {
  async fetch(request, env) {
    let response;
    try {
      response = await route(request, env);
    } catch (error) {
      console.error(error.message);
      response = html(errorPage("Your items can't be loaded right now. Try again in a few minutes."), 502);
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

  if (where === "GET /") {
    const items = await listItems(username, env);
    const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    const page = Math.min(pages, Math.max(1, Number.parseInt(url.searchParams.get("page"), 10) || 1));
    const shown = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    return html(itemsPage({ username, items: shown, total: items.length, page, pages }));
  }

  return html(errorPage("There's nothing at this address."), 404);
}

async function logIn(request, env) {
  const form = await request.formData();
  const username = String(form.get("username") ?? "").trim().replace(/^@/, "").toLowerCase();
  const password = String(form.get("password") ?? "");

  if (env.LOGIN_LIMIT && !(await env.LOGIN_LIMIT.limit({ key: username })).success) {
    return html(loginPage("Too many attempts. Wait a minute, then try again."), 429);
  }
  if (!(await checkLogin(username, password, env))) {
    return html(loginPage("That username and password don't match."), 401);
  }
  return redirect("/", await startSession(username, env));
}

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
