// Receives messages from every connected channel and hands them to the private GitHub repo.
// Each channel lives in channels/ and answers at its own address, such as /telegram.
// It stores nothing. If GitHub can't be reached it answers 500, so the sender retries later.

import instagram from "./channels/instagram.js";
import telegram from "./channels/telegram.js";

const CHANNELS = { telegram, instagram };
const TYPES = ["skill", "software", "project", "other"];

export default {
  async fetch(request, env, ctx) {
    // Only the website's direct connection in Cloudflare can set this. Requests from the internet can't.
    if (ctx?.props?.from === "website") {
      return new URL(request.url).pathname === "/choose" ? chooseResource(request, env) : deleteItem(request, env);
    }

    const name = new URL(request.url).pathname.slice(1);

    if (request.method === "GET" && name === "privacy") {
      return new Response(PRIVACY, { headers: { "content-type": "text/plain; charset=utf-8" } });
    }

    const channel = Object.hasOwn(CHANNELS, name) ? CHANNELS[name] : null;
    if (!channel) return new Response("Not found", { status: 404 });
    if (request.method === "GET" && channel.confirmSetup) return channel.confirmSetup(request, env);
    if (request.method === "POST") return receive(name, channel, request, env);
    return new Response("Method not allowed", { status: 405 });
  },
};

async function receive(name, channel, request, env) {
  const raw = await request.arrayBuffer();
  if (!(await channel.isGenuine(raw, request, env))) {
    console.warn(`Rejected a ${name} request: its signature doesn't match the saved secret, or it has none`);
    return new Response("Not accepted", { status: 401 });
  }

  let messages;
  try {
    messages = channel.readMessages(raw);
  } catch {
    console.warn(`Could not read a ${name} request`);
    return new Response("Could not read the message", { status: 400 });
  }
  if (messages.length === 0) console.log(`A genuine ${name} request had no new message in it, such as a read receipt`);

  let answer;
  try {
    for (const message of messages) {
      const sender = await channel.allowedSender(message.sender, env);
      if (!sender) {
        console.log(`Ignored a ${name} message from a sender who is not on the list`);
        continue;
      }
      const problem = channel.cannotSave?.(message) ?? null;
      if (!problem) await sendToGitHub("incoming_message", { message: { channel: name, ...message, sender } }, env);
      answer = channel.answer?.(message, problem);
    }
  } catch (error) {
    console.error(error.message);
    return new Response("Try again later", { status: 500 });
  }
  return answer ?? new Response("OK");
}

// The website knows who is logged in and sends that username. It can't change the repo itself.
async function deleteItem(request, env) {
  const { sender, id } = await request.json();
  if (!/^[a-z0-9_]+(\.[a-z0-9_]+)*$/.test(sender) || !/^[0-9a-f]{16}$/.test(id)) {
    return new Response("Not an item", { status: 400 });
  }
  return passOn("delete_item", { sender, id }, env);
}

// The item's id is called "item" here and "id" in a delete, so that neither can be taken for the other.
async function chooseResource(request, env) {
  const { item, name, project, type, skill, approved } = await request.json();
  const short = (text) => typeof text === "string" && text.length <= 80;
  if (!/^[0-9a-f]{16}$/.test(item) || !short(name) || !/[a-z0-9]/i.test(name) || !short(project) || !TYPES.includes(type)) {
    return new Response("Not a resource", { status: 400 });
  }
  return passOn("choose_resource", { item, name, project, type, skill: skill === true, approved: approved === true }, env);
}

async function passOn(eventType, payload, env) {
  try {
    await sendToGitHub(eventType, payload, env);
  } catch (error) {
    console.error(error.message);
    return new Response("Try again later", { status: 502 });
  }
  return new Response("OK");
}

async function sendToGitHub(eventType, payload, env) {
  const response = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/dispatches`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
      "user-agent": "resource-interpreter",
    },
    body: JSON.stringify({ event_type: eventType, client_payload: payload }),
  });
  if (!response.ok) throw new Error(`GitHub did not accept the event, status ${response.status}`);
}

const PRIVACY = `Privacy policy

This is a private tool run by one person for their own use. It receives messages sent to
their own accounts, ignores every sender who is not on their personal list, and passes
the rest to their private GitHub repository. This service itself stores no messages.
The saved material is not sold or published. To have a message you sent deleted, reply in the same
conversation and ask.
`;
