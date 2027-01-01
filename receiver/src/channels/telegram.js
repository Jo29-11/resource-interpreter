// Messages to your own Telegram bot, delivered by Telegram's webhook. Reels, articles and papers arrive as
// links, which the workflow opens later. Answers go back in the response itself, so the receiver never needs the bot's token.

const READY = "Ready. Share a reel, an article or an arXiv paper to this chat and it will be saved in your repo.";
const CANNOT_OPEN =
  "I can open Instagram reels and posts, articles and arXiv papers. I can't open this yet. If it is from Instagram, tap " +
  "Share there, then Copy link, and paste it here. You can also write down what is worth saving, and I'll save your text.";
const MIN_TEXT = 20;
const MAX_LINKS = 5;
// These show videos or posts only to their own apps, so reading them as an article would save nonsense.
const NOT_ARTICLES = /(^|\.)(instagram\.com|youtube\.com|youtu\.be|tiktok\.com|x\.com|twitter\.com|facebook\.com|fb\.watch|threads\.(com|net)|t\.me)$/;
const TRACKING = /^(utm_\w+|fbclid|gclid|igsh|mc_[ce]id|ref_src)$/i;

export default {
  isGenuine(raw, request, env) {
    return sameSecret(request.headers.get("x-telegram-bot-api-secret-token"), env.TELEGRAM_WEBHOOK_SECRET);
  },

  readMessages(raw) {
    const message = JSON.parse(new TextDecoder().decode(raw))?.message;
    // Only what a person writes to the bot directly, never groups.
    if (!message?.from?.id || message.from.is_bot || message.chat?.type !== "private") return [];
    const { text, links } = splitLinks(message.text ?? message.caption ?? "", message.entities ?? message.caption_entities ?? []);
    const pages = new Map(links.map(pageOf).filter(Boolean).map((page) => [page.url, page]));
    return [
      {
        id: `${message.chat.id}:${message.message_id}`,
        sender: String(message.from.id),
        sent_at: message.date ? message.date * 1000 : null,
        text: text || null,
        attachments: [...pages.values()].slice(0, MAX_LINKS).map(({ kind, url }) => ({
          kind,
          url,
          caption: null,
          original: { type: "link", fields: ["url"] },
        })),
      },
    ];
  },

  // Each entry in the list is "number=name", because a Telegram username can change hands but the number can't.
  allowedSender(senderId, env) {
    for (const entry of (env.TELEGRAM_ALLOWED_SENDERS ?? "").split(",")) {
      const [id, name] = entry.split("=").map((part) => part.trim());
      if (id && name && id === senderId) return name.toLowerCase();
    }
    return null;
  },

  // What to answer instead of saving the message, or null if it can be saved.
  cannotSave({ text, attachments }) {
    if (/^\/start\b/.test(text ?? "")) return READY;
    return attachments.length || (text ?? "").length >= MIN_TEXT ? null : CANNOT_OPEN;
  },

  answer({ id }, problem) {
    const [chat, message] = id.split(":").map(Number);
    return Response.json({
      method: "sendMessage",
      chat_id: chat,
      text: problem ?? "Got it. I'll tell you here when it's done, usually in a few minutes.",
      reply_parameters: { message_id: message, allow_sending_without_reply: true },
    });
  },
};

// Telegram says where the links in a text are, counted the same way as JavaScript counts.
function splitLinks(text, entities) {
  const links = [];
  let rest = text;
  for (const { type, offset, length, url } of [...entities].sort((a, b) => b.offset - a.offset)) {
    if (type === "text_link") links.unshift(url);
    // Telegram also marks names such as setup.py as links.
    if (type !== "url" || !/^https?:\/\/|\//i.test(text.slice(offset, offset + length))) continue;
    links.unshift(text.slice(offset, offset + length));
    rest = rest.slice(0, offset) + rest.slice(offset + length);
  }
  return { text: rest.replace(/[ \t]{2,}/g, " ").trim(), links };
}

// What is behind a link, or null if it can't be opened. The address loses its tracking, so that the same page
// always has the same address.
function pageOf(link) {
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`);
  } catch {
    return null;
  }
  if (/^(www\.|m\.)?instagram\.com$/.test(url.hostname)) return instagramPage(url);
  // Only names of public websites, no bare numbers. The workflow checks again where a name leads.
  if (!/^https?:$/.test(url.protocol) || url.port || url.username || !/\.[a-z][a-z0-9-]+$/.test(url.hostname)) return null;
  if (NOT_ARTICLES.test(url.hostname)) return null;
  return paper(url) ?? article(url);
}

function instagramPage(url) {
  const [, type, code] = /^(?:\/(?!share\/)[\w.]+)?\/(reels?|p|tv)\/([\w-]{5,60})\/?$/.exec(url.pathname) ?? [];
  if (!code) return null;
  const path = type === "p" || type === "tv" ? type : "reel";
  return { kind: path === "p" ? "post" : "reel", url: `https://www.instagram.com/${path}/${code}/` };
}

function paper({ hostname, pathname }) {
  if (!/^(www\.|export\.)?arxiv\.org$/.test(hostname)) return null;
  const [, number] = /^\/(?:abs|pdf|html)\/((?:[a-z-]+(?:\.[A-Z]{2})?\/\d{7})|\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?\/?$/.exec(pathname) ?? [];
  return number ? { kind: "paper", url: `https://arxiv.org/abs/${number}` } : null;
}

function article(url) {
  url.protocol = "https:";
  url.hash = "";
  for (const name of [...url.searchParams.keys()]) if (TRACKING.test(name)) url.searchParams.delete(name);
  return { kind: "article", url: url.href };
}

async function sameSecret(given, expected) {
  if (!given || !expected) return false;
  // Comparing hashes takes the same time however much of the secret is right.
  const [a, b] = await Promise.all(
    [given, expected].map(async (text) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))),
  );
  return a.reduce((difference, byte, i) => difference | (byte ^ b[i]), 0) === 0;
}
