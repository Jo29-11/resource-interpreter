"""Record what a channel delivered for one message, without saving any video in the repo.

Reads the GitHub event file and writes items/<sender>/<id>/item.json. If MEDIA_DIR is set, videos and
pictures are kept there as <id>-<number>, so later steps of the same run can read them.
"""

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

# Servers each channel is allowed to deliver media from.
MEDIA_HOSTS = {
    "instagram": ("fbsbx.com", "cdninstagram.com", "fbcdn.net"),
}
# Sender names become folder names, so they can't contain slashes or start with a dot.
SENDER = re.compile(r"[a-z0-9_+][a-z0-9_+@.-]*")
# Links whose text is read. Their address can need its query, such as ?id=7, so it is kept.
LINK_KINDS = ("article", "paper")
MAX_BYTES = 300 * 1024 * 1024


def is_media_url(url, channel):
    parts = urlsplit(url)
    host = parts.hostname or ""
    return parts.scheme == "https" and any(host == h or host.endswith("." + h) for h in MEDIA_HOSTS.get(channel, ()))


class MediaRedirects(urllib.request.HTTPRedirectHandler):
    """Follow redirects only to the channel's own media servers."""

    def __init__(self, channel):
        self.channel = channel

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not is_media_url(newurl, self.channel):
            raise ValueError("redirected away from the channel's media servers")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def lasting_url(attachment):
    url = attachment.get("url") or ""
    return url if attachment.get("kind") in LINK_KINDS else without_query(url)


def without_query(url):
    """Media links carry a temporary signature in the query, so drop it."""
    return urlsplit(url)._replace(query="", fragment="").geturl()


def video_details(path):
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", str(path)],
        capture_output=True, text=True, timeout=60,
    )
    if result.returncode != 0:
        return None
    info = json.loads(result.stdout)
    return {
        "seconds": round(float(info.get("format", {}).get("duration", 0)), 1),
        "streams": sorted({s["codec_type"] for s in info.get("streams", [])}),
    }


def check_media(url, channel, keep=None):
    """Download the file, describe it, and keep it if `keep` is a path."""
    if not is_media_url(url, channel):
        return {"downloaded": False, "reason": "not a direct media link"}
    opener = urllib.request.build_opener(MediaRedirects(channel))
    try:
        with opener.open(url, timeout=60) as response, tempfile.NamedTemporaryFile() as file:
            size = 0
            while chunk := response.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_BYTES:
                    return {"downloaded": False, "reason": "file is too large"}
                file.write(chunk)
            file.flush()
            if keep:
                shutil.copyfile(file.name, keep)
            return {
                "downloaded": True,
                "content_type": response.headers.get_content_type(),
                "bytes": size,
                "video": video_details(file.name),
            }
    except (OSError, ValueError) as error:
        return {"downloaded": False, "reason": f"{type(error).__name__}: {error}"}


def item_id(message):
    return hashlib.sha256(f"{message['channel']}:{message['id']}".encode()).hexdigest()[:16]


def build_record(message, media=None):
    attachments = []
    for number, attachment in enumerate(message.get("attachments", [])):
        entry = dict(attachment)
        if url := entry.get("url"):
            entry["media_check"] = check_media(
                url, message["channel"], Path(media) / f"{item_id(message)}-{number}" if media else None)
            entry["url"] = lasting_url(attachment)
        attachments.append(entry)
    return {
        "id": item_id(message),
        "channel": message["channel"],
        "sender": message["sender"],
        "sent_at": message.get("sent_at"),
        "text": message.get("text"),
        "attachments": attachments,
    }


def pages(attachments, channel):
    """The attachments' page addresses, or None if one has no address that stays the same."""
    found = [lasting_url(a).rstrip("/") for a in attachments]
    return set(found) if found and all(url and not is_media_url(url, channel) for url in found) else None


def already_saved(message, folder):
    """Whether this sender sent the same pages before. Typed text is a reason to read them again."""
    wanted = pages(message.get("attachments") or [], message["channel"])
    if not wanted or message.get("text"):
        return False
    for path in Path(folder).glob("*/item.json"):
        record = json.loads(path.read_text(encoding="utf-8"))
        attachments = record.get("attachments") or []
        still_waiting = "kind" not in record and record.get("interpret_attempts", 0) < 3
        was_read = record.get("kind") not in (None, "unread")
        if (still_waiting or was_read) and wanted <= (pages(attachments, record.get("channel")) or set()):
            return True
    return False


def main(event_path, items="items", media=None):
    message = json.loads(Path(event_path).read_text())["client_payload"]["message"]
    if not SENDER.fullmatch(message["sender"]):
        raise ValueError("the sender's name can't be used as a folder name")
    target = Path(items) / message["sender"] / item_id(message) / "item.json"
    if target.exists():
        print("This message was already recorded.")
        return
    if already_saved(message, target.parent.parent):
        print("The same page was already saved.")
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    if media:
        Path(media).mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(build_record(message, media), indent=2, ensure_ascii=False) + "\n")
    print(f"Saved {target}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.environ["GITHUB_EVENT_PATH"],
         media=os.environ.get("MEDIA_DIR"))
