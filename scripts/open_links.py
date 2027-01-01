"""Open the links in the message that just arrived, without a login: Instagram pages, articles and arXiv papers.

    python3 scripts/open_links.py <media folder>

record_message.py saved only the address. This adds the caption to item.json and keeps the videos and pictures
in the media folder as <id>-<number>, where read_media.py finds them. The text of an article or a paper goes
into the item's material/ folder. Pages that need a login can't be opened.
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import web_page
from record_message import LINK_KINDS, MAX_BYTES, item_id

PAGE = re.compile(r"https://www\.instagram\.com/(?:reel|p|tv)/[A-Za-z0-9_-]{5,60}/?")
MAX_FILES = 10
NOT_OPENED = "Instagram didn't show this page without a login. It may be private, age-restricted or deleted."


def read_page(url, folder):
    """Download one page. Returns its caption, its author and its files."""
    subprocess.run(
        ["yt-dlp", "--ignore-config", "--no-cache-dir", "--quiet", "--no-progress", "--no-warnings",
         "--playlist-items", f"1:{MAX_FILES}", "--max-filesize", str(MAX_BYTES), "--socket-timeout", "30",
         "--ignore-no-formats-error", "--write-info-json", "--no-write-playlist-metafiles", "--write-thumbnail",
         "--format", "b/bv*+ba", "--output", "%(playlist_index|1)s.%(ext)s", "--", url],
        cwd=folder, timeout=600)
    caption, author, files = None, None, []
    for path in sorted(Path(folder).glob("*.info.json"), key=lambda p: int(p.name.split(".")[0])):
        info = json.loads(path.read_text(encoding="utf-8"))
        caption, author = caption or info.get("description"), author or info.get("channel")
        found = [p for p in Path(folder).glob(f"{path.name.split('.')[0]}.*") if p != path and p.suffix != ".part"]
        # Every video also has a preview picture, which is only needed when there is no video.
        found.sort(key=lambda p: p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp", ".heic", ".image"))
        files += found[:1]
    return caption, author, files


def read_text(attachment, folder):
    """Save the text of an article or a paper for interpret.py, and its title and author in the attachment."""
    try:
        caption, author, text = web_page.read(attachment["url"])
    except web_page.NotReadable as error:
        attachment["page_check"] = {"opened": False, "reason": str(error)}
        print(f"::warning::A link was not opened. {error}")
        return
    attachment.update(caption=caption, page_check={"opened": True, "characters": len(text)}, **({"author": author} if author else {}))
    cut = len(text) > web_page.MAX_TEXT
    problems = [f"Only the first {web_page.MAX_TEXT} of {len(text)} characters of the text were read."] if cut else []
    folder.mkdir(exist_ok=True)
    (folder / f"text-{len(list(folder.glob('text-*')))}.json").write_text(json.dumps(
        {"speech": "", "pictures": [], "problems": problems, "text": text[:web_page.MAX_TEXT]}, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Opened a link with {len(text)} characters")


def open_links(message, media, items="items"):
    path = Path(items) / message["sender"] / item_id(message) / "item.json"
    if not path.exists():  # The same page was saved before.
        return
    record = json.loads(path.read_text(encoding="utf-8"))
    attachments = record.get("attachments") or []
    Path(media).mkdir(parents=True, exist_ok=True)
    number = len(attachments)  # record_message.py uses the numbers below this one.
    for attachment in attachments:
        if attachment.get("kind") in LINK_KINDS:
            read_text(attachment, path.parent / "material")
            continue
        if not PAGE.fullmatch(attachment.get("url") or ""):
            continue
        with tempfile.TemporaryDirectory() as folder:
            try:
                caption, author, files = read_page(attachment["url"], folder)
            except (OSError, ValueError, subprocess.TimeoutExpired) as error:
                print(f"{type(error).__name__} while opening a link", file=sys.stderr)
                caption, author, files = None, None, []
            for file in files:
                shutil.copyfile(file, Path(media) / f"{record['id']}-{number}")
                number += 1
        opened = bool(caption or files)
        attachment["caption"] = attachment.get("caption") or caption
        if author:
            attachment["author"] = author
        attachment["page_check"] = {"opened": True, "files": len(files)} if opened else {"opened": False, "reason": NOT_OPENED}
        print(f"Opened a link with {len(files)} files" if opened else f"::warning::A link was not opened. {NOT_OPENED}")
    path.write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
    open_links(event["client_payload"]["message"], sys.argv[1])
