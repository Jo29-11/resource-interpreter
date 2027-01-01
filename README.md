# Resource Interpreter

Send a reel to your own inbox and get a skill or a structured note that Claude can use. Instagram is
the first way to send things in; others can be added as separate channels.

**Status:** early. The interpreter reads captions, speech and pictures. It hasn't handled a real reel
yet. Pages behind links, such as articles, YouTube videos and arXiv papers, come next.

## Use it privately

Press **Use this template** and choose **Private**. Do not fork: a fork of a public repo is always
public, and so are any notes saved in it. Processing is skipped if the repo is public.

## How it works

1. `receiver/` is a Cloudflare Worker. Each way of sending things in is a **channel** with its own
   address, such as `/instagram`. The channel checks that a message is genuine and comes from a sender
   on your list. The receiver then passes it to your private repo and stores nothing.
2. `.github/workflows/incoming-message.yml` runs in your private repo and saves a record in
   `items/<sender>/<id>/item.json`. Notes and other files made from that item belong in the same folder.
3. If the video arrived, its speech is turned into text and a few still frames are taken, without
   Claude. The video itself is never saved in the repo.
4. Claude reads the item once, on your own Claude plan, and decides what it becomes.

| The item | What is saved |
| --- | --- |
| Teaches a method Claude can follow itself | `skill-draft.md`, which stays off until you choose it, plus `note.md` |
| Is anything else | `note.md` with the key points, an interpretation, uses and gaps |

If you send the same reel again, it isn't saved twice, unless you add your own text.

`items/INDEX.md` lists every note. `prompts/interpret.md` holds the rules for this decision, so change
that file if too much or too little becomes a skill.

## Connect your Claude plan

1. Run `claude setup-token` on your computer and approve it in the browser. The token uses your Claude
   subscription and lasts one year.
2. In your private repo, open Settings → Secrets and variables → Actions, and save it as
   `CLAUDE_CODE_OAUTH_TOKEN`.

Interpreting counts towards your plan's normal limits. Without the token, or when the limit is used up,
items wait and are tried again every six hours. A waiting item keeps its speech text and still frames
in `items/<sender>/<id>/material/` until then, so those stay in the repo's history.

## Choose what you use

Everything in `items/` is preliminary. What you decide to use goes into `resources/`, one folder each, with
`resources/INDEX.md` as the overview. Open your private repo in Claude Code and say, for example, "use
Playwright for my app". Claude then runs:

```
python3 scripts/resources.py add "Playwright" --item <item id> --project "My app"
python3 scripts/resources.py ready "Playwright"
python3 scripts/resources.py remove "Playwright" --reason "Too slow"
```

The item itself doesn't move, because one item can hold several things. It shows which resources came from
it and what you tried and dropped. You can also add a resource on GitHub, under Actions → **Choose a resource**.

Claude Code finds the skills you switched on by itself, and `CLAUDE.md` tells it how to look up the rest.
Chats on claude.ai don't load skills from a repo.

## Why skills wait for you

A post could try to smuggle instructions to your Claude into a skill. So Claude reads items without any
tools, the scripts write the files, and every skill says that it is advice and gives no permissions.
Every skill is saved as `skill-draft.md` and stays off until you choose it with `--skill`. It is then
checked for links, commands and other warning signs, and by a second Claude run. If something is found, or
the check can't run, the skill stays off and you see why. Read the draft, and add `--approved` if you still
want it.

These checks lower the risk but can't rule it out, so read a skill before you choose it.

## Add a channel

Every channel turns its messages into the same shape, so nothing after the receiver needs to know
where a message came from:

```json
{
  "channel": "instagram",
  "id": "unique per channel, so repeats are ignored",
  "sender": "who sent it: the username in lower case, or an address",
  "sent_at": 1767000000000,
  "text": "what was typed, or null",
  "attachments": [{ "kind": "reel", "url": "...", "caption": "...", "original": {} }]
}
```

1. Add `receiver/src/channels/<name>.js` with `isGenuine`, `readMessages` and `allowedSender`, plus
   `confirmSetup` if the service checks the address first. `allowedSender` returns the sender's name
   as it should be stored, or `null` if they are not on the list. `instagram.js` is the example.
2. List it in `CHANNELS` in `receiver/src/index.js`.
3. If it delivers media, add its servers to `MEDIA_HOSTS` in `scripts/record_message.py`.
4. Start its setting names with the channel name, such as `WHATSAPP_...`.

A channel that can't call the receiver can send the same message straight to the private repo as an
`incoming_message` repository dispatch event.

## Receiver settings

| Name | What it is |
| --- | --- |
| `INSTAGRAM_VERIFY_TOKEN` | A random phrase you make up and also enter in Meta's webhook form |
| `INSTAGRAM_APP_SECRET` | "App secret" from the Meta app under App settings → Basic |
| `INSTAGRAM_ACCESS_TOKEN` | Token for your inbox account, from "API setup with Unified login" |
| `INSTAGRAM_ALLOWED_USERNAMES` | Instagram accounts allowed to send, separated by commas |
| `GITHUB_REPO` | Your private copy, as `owner/name` |
| `GITHUB_TOKEN` | Fine-grained GitHub token for that one repo, with Contents: read and write |

Store all of them as secrets in Cloudflare, and never commit them.

When they are set, open `https://<your receiver>/instagram?connect=<INSTAGRAM_VERIFY_TOKEN>` once. This
switches on messages for the inbox account and says whether it worked. Meta also requires the app to be
published before it delivers messages. For its privacy policy, use `https://<your receiver>/privacy`.

## Website (optional)

`website/` is a second Cloudflare Worker: a private site where each login sees only what one
username sent. It reads your private repo and stores nothing.

Import your private copy into Cloudflare again, name the project `resource-website` and set the root
directory to `website`. Then add these as secrets:

| Name | What it is |
| --- | --- |
| `LOGIN_1`, `LOGIN_2`, `LOGIN_3` | One login each: the username, a space, then a password of at least 16 characters |
| `GITHUB_REPO` | Your private copy, as `owner/name` |
| `GITHUB_TOKEN` | A second fine-grained GitHub token for that one repo, with Contents: read-only |

Add or remove `LOGIN_` numbers to change how many logins there are. Changing a password logs that
login out everywhere. A username must also be in `INSTAGRAM_ALLOWED_USERNAMES` before its messages are saved.

## Tests

```
(cd receiver && node --test)
(cd website && node --test)
python3 -m unittest discover tests
```
