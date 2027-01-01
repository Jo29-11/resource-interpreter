# Resource Interpreter

Send a reel, an article or a paper to your own inbox and get a skill or a structured note that Claude can use. You share it
to your own Telegram bot, or send it as an Instagram message. Other ways can be added as separate channels.

![Resource Manager, the website, filled with made-up items](docs/website.png)

**Status:** early. The interpreter reads captions, speech, pictures, articles and papers. Opening links was
tried with real public reels, but nobody has done a complete fresh setup yet. YouTube videos come next.

## Use it privately

Press **Use this template** and choose **Private**. Do not fork: a fork of a public repo is always
public, and so are any notes saved in it. Processing is skipped if the repo is public.

## Set it up

You need a GitHub account, a Claude subscription, a free Cloudflare account and Telegram. On your computer, install
[Git](https://git-scm.com), [Node.js](https://nodejs.org) 22 or later and the [GitHub command line tool](https://cli.github.com).
Then run:

```
gh auth login
gh repo create my-resources --private --clone --template Jo29-11/resource-interpreter
cd my-resources
node setup.mjs
```

The script asks for three keys, tells you where to get each one, and does the rest: it saves the keys, puts the
receiver online and connects your bot. At the end it offers to set up the [website](#website-optional) too.

Then share a reel to your bot. It answers when the note is ready, and the note is in `items/`. You can run the
script again at any time, for example when a key has expired. If you already have a folder in `items/`, such as from
Instagram, run `node setup.mjs --name <folder>` to keep using it. Both the Claude token and the GitHub token last about
a year.

To send reels as Instagram messages instead, see [Instagram messages](#instagram-messages-optional). That takes longer,
because you need your own Meta developer app.

### What Telegram can open

Instagram reels and posts, articles, and [arXiv](https://arxiv.org) papers, all as links.

**Articles and papers.** The workflow reads the text of a web page or PDF, up to 120,000 characters, but not its
pictures. Pages that need a login or a subscription, or that turn programs away, don't open. The bot tells you when
that happens. An arXiv link opens the paper itself, in its newest version, not only the abstract.

**Instagram.** The workflow opens reels and posts without an Instagram login, using
[yt-dlp](https://github.com/yt-dlp/yt-dlp) with a browser's fingerprint, so:

- Private, age-restricted and deleted posts don't open. The bot tells you when that happens.
- It can stop working when Instagram changes something. A current yt-dlp is installed on every run, which usually
  brings the fix.
- Instagram's terms restrict automated access. Decide for yourself whether that is fine for your use. Instagram
  messages are the official way.

## How it works

1. `receiver/` is a Cloudflare Worker. Each way of sending things in is a **channel** with its own
   address, such as `/telegram`. The channel checks that a message is genuine and comes from a sender
   on your list. The receiver then passes it to your private repo and stores nothing.
2. `.github/workflows/incoming-message.yml` runs in your private repo and saves a record in
   `items/<sender>/<id>/item.json`. Notes and other files made from that item belong in the same folder.
3. If the message holds a link, the workflow opens it and reads the text of an article or paper. A video's speech is turned
   into text and a few still frames are taken, without Claude. The video itself is never saved in the repo.
4. Claude reads the item once, on your own Claude plan, and decides what it becomes.

| The item | What is saved |
| --- | --- |
| Teaches a method Claude can follow itself | `skill-draft.md`, which stays off until you choose it, plus `note.md` |
| Is anything else | `note.md` with the key points, an interpretation, uses and gaps |

If you send the same reel again, it isn't saved twice, unless you add your own text.

`items/INDEX.md` lists every note. `prompts/interpret.md` holds the rules for this decision, so change
that file if too much or too little becomes a skill.

## Connect your Claude plan

`setup.mjs` does this for you. By hand:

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

## Estimates for your projects

Optional. Describe each project in a file in `projects/`: its name as the heading and a short text on where it
stands and what matters. For example, `projects/recipe-box.md`:

```
# Recipe box

A small web app that one person builds in their free time. It has no automatic tests yet, and no budget.
```

Every new note then says which tools and ideas in the item are useful for each project, and the website offers
them under **Use this**. Leave confidential details out, because Claude reads these files for every item.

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
   `confirmSetup` if the service checks the address first, and `cannotSave` and `answer` if it can
   reply. `allowedSender` returns the sender's name as it should be stored, or `null` if they are not on the list. `telegram.js` is the example.
2. List it in `CHANNELS` in `receiver/src/index.js`.
3. If it delivers media, add its servers to `MEDIA_HOSTS` in `scripts/record_message.py`.
4. Start its setting names with the channel name, such as `WHATSAPP_...`.

A channel that can't call the receiver can send the same message straight to the private repo as an
`incoming_message` repository dispatch event.

## Receiver settings

`setup.mjs` fills these in. They are secrets in Cloudflare, and must never be committed.

| Name | What it is |
| --- | --- |
| `TELEGRAM_WEBHOOK_SECRET` | A random text that proves a message comes from Telegram |
| `TELEGRAM_ALLOWED_SENDERS` | Who may send, as `number=name`, separated by commas. The name is the folder in `items/` |
| `GITHUB_REPO` | Your private copy, as `owner/name` |
| `GITHUB_TOKEN` | Fine-grained GitHub token for that one repo, with Contents: read and write |

The bot's own token is only in GitHub, as the Actions secret `TELEGRAM_BOT_TOKEN`.

## Instagram messages (optional)

With this, you send reels as direct messages to a second Instagram account, your inbox. You need a Meta developer
app. Run `setup.mjs` first, or deploy the receiver by hand: in Cloudflare, import your private copy as a Worker, name it
`resource-receiver` and set the root directory to `receiver`. Then add these secrets in the Worker's settings:

| Name | What it is |
| --- | --- |
| `INSTAGRAM_VERIFY_TOKEN` | A random phrase you make up and also enter in Meta's webhook form |
| `INSTAGRAM_APP_SECRET` | "App secret" from the Meta app under App settings → Basic |
| `INSTAGRAM_ACCESS_TOKEN` | Token for your inbox account, from "API setup with Unified login" |
| `INSTAGRAM_ALLOWED_USERNAMES` | Instagram accounts allowed to send, separated by commas |

In Meta's webhook form, enter `https://<your receiver>/instagram`. Then open
`https://<your receiver>/instagram?connect=<INSTAGRAM_VERIFY_TOKEN>` once. This switches on messages for the inbox
account and says whether it worked. Meta also requires the app to be published before it delivers messages. For its
privacy policy, use `https://<your receiver>/privacy`.

If you use both, give yourself the same name in `TELEGRAM_ALLOWED_SENDERS` as on Instagram. Then everything lands in
one folder, and the website shows all of it.

## Website (optional)

`website/` is a second Cloudflare Worker: **Resource Manager**, a private site for one person.

- **Resources** lists what you chose. **Preliminary** lists everything you sent in.
- Both can be filtered by type (skills, apps and software, projects) and then by topic, and searched.
- **Open** shows an item's note and skill draft. **Use this** adds something from it to `resources/`.
- **Delete this item** removes an item from the repo, together with its note and skill draft. Anything you chose
  from it stays in `resources/`. Older commits still contain the item.

The site only reads your private repo. For a change, it asks the receiver, which starts
`.github/workflows/choose-resource.yml` or `delete-item.yml`. The two Workers talk to each other inside
Cloudflare, so the receiver must be deployed first and be in the same Cloudflare account.

`setup.mjs` can do all of this. By hand, import your private copy into Cloudflare again, name the project `resource-website` and set the root
directory to `website`. If you named the receiver differently, change `service` in `website/wrangler.jsonc`.
Add these in the project's settings, as secrets:

| Name | What it is |
| --- | --- |
| `OWNER` | Your name from `TELEGRAM_ALLOWED_SENDERS` or `INSTAGRAM_ALLOWED_USERNAMES`. The site shows what you sent |
| `LOGIN_1` | The same name, a space, then a password of at least 16 characters. You only type the password |
| `GITHUB_REPO` | Your private copy, as `owner/name` |
| `GITHUB_TOKEN` | A second fine-grained GitHub token for that one repo, with Contents: read-only |

Changing the password signs you out everywhere.

## Tests

```
(cd receiver && node --test)
(cd website && node --test)
node --test tests/setup.test.mjs
python3 -m unittest discover tests
```

## Contributing

Ideas, bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The website's icons come from GitHub's Octicons, see [their licence](website/OCTICONS-LICENSE).
