// What the lists need to know about items and resources: their types, topics and filters, and the ideas in a note.

import { cells } from "./markdown.js";

export const TYPES = {
  skill: { one: "Skill", many: "Skills" },
  software: { one: "App or software", many: "Apps & software" },
  project: { one: "Project", many: "Projects" },
};
const MAX_NAME = 80;

// "other" has no filter of its own. It shows under All.
export const typeOf = (entry) => (Object.hasOwn(TYPES, entry.type ?? "") ? entry.type : "other");

// The name of a resource's folder, as scripts/resources.py makes it.
export const slugOf = (name) => (name.normalize("NFC").toLowerCase().match(/[a-z0-9]+/g) ?? []).join("-");

export function captionOf(item) {
  const attachments = Array.isArray(item.attachments) ? item.attachments : [];
  return String(attachments.find((attachment) => attachment?.caption)?.caption ?? item.text ?? "").trim();
}

export const titleOf = (item) => item.title || captionOf(item).split("\n")[0] || "Untitled";

// Brings both lists into the same shape, and adds what is still on its way to GitHub.
export function combine({ items, resources }, { deleted, chosen }) {
  const known = new Set(resources.map((resource) => resource.slug));
  const waiting = chosen.filter((resource) => !known.has(resource.slug)).map((resource) => ({ ...resource, pending: true }));
  const all = [...waiting, ...resources];
  const byId = new Map(items.filter((item) => !deleted.has(item.id)).map((item) => [item.id, item]));
  return {
    items: [...byId.values()].map((item) => ({
      ...item,
      title: titleOf(item),
      topics: Array.isArray(item.topics) ? item.topics.map(String) : [],
      usedAs: all.filter((resource) => resource.item === item.id),
    })),
    resources: all.map((resource) => ({
      ...resource,
      title: resource.name,
      summary: resource.about,
      source: byId.get(resource.item),
      topics: byId.get(resource.item)?.topics ?? [],
    })),
  };
}

// Each filter's numbers count what you would see after clicking it.
export function filtered(entries, { type, topic, search }) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = entries.filter((entry) => {
    const text = [entry.title, entry.summary, entry.project, ...entry.topics, captionOf(entry)].join("\n").toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const onTopic = (entry) => !topic || entry.topics.includes(topic);
  const ofType = (entry) => !type || typeOf(entry) === type;
  const topics = new Map();
  for (const name of found.filter(ofType).flatMap((entry) => [...new Set(entry.topics)])) {
    topics.set(name, (topics.get(name) ?? 0) + 1);
  }
  const counts = { all: found.filter(onTopic).length };
  for (const name of Object.keys(TYPES)) counts[name] = found.filter((entry) => onTopic(entry) && typeOf(entry) === name).length;
  return {
    shown: found.filter((entry) => onTopic(entry) && ofType(entry)),
    counts,
    topics: [...topics].sort(([a, m], [b, n]) => n - m || a.localeCompare(b)),
  };
}

// The tools and methods that a note names for the user's projects, from its "Useful for ...?" tables.
export function ideasIn(note) {
  const ideas = [];
  let project = null;
  for (const line of String(note ?? "").split("\n")) {
    if (line.startsWith("#")) project = /^## Useful for (.+)\?$/.exec(line)?.[1] ?? null;
    if (!project || !line.startsWith("| [[")) continue;
    const [link, estimate, why] = cells(line);
    const name = /^\[\[(.+)\]\]$/.exec(link)?.[1];
    if (name && !ideas.some((idea) => slugOf(idea.name) === slugOf(name))) {
      ideas.push({ name, project, why, estimate: String(estimate ?? "").replaceAll("*", "") });
    }
  }
  return ideas;
}

// Turns the "Use this" form into a resource, or says what is missing.
export function readChoice(form, item, { projects, resources, draft }) {
  const text = (name) => String(form.get(name) ?? "").replace(/\s+/g, " ").trim();
  const skill = text("pick") === "skill:" && Boolean(draft);
  const name = [...(text("other") || (skill ? skillName(item) : (/^idea:(.*)$/.exec(text("pick"))?.[1] ?? "")))].slice(0, MAX_NAME).join("").trim();
  const slug = slugOf(name);
  if (!slug) return { problem: "Pick one, or type a name." };
  if (resources.some((resource) => resource.slug === slug)) return { problem: `${name} is already one of your resources.` };
  const usesDraft = skill && !text("other");
  const choice = {
    item: item.id,
    name,
    project: projects.includes(text("project")) ? text("project") : "",
    type: usesDraft ? "skill" : Object.hasOwn(TYPES, text("type")) ? text("type") : "other",
    skill: usesDraft,
    approved: usesDraft && text("approved") === "yes",
  };
  return { choice, resource: { slug, name, project: choice.project, type: choice.type, item: item.id, about: item.summary ?? "", status: "to set up" } };
}

export const skillName = (item) => String(item.skill?.name ?? "").replace(/^saved-/, "").replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase());
