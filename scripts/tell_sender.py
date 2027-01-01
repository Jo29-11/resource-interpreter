"""Tell the sender in Telegram what became of their message. Other channels get no answer.

    python3 scripts/tell_sender.py

Needs the secret TELEGRAM_BOT_TOKEN. Without it, the item is saved all the same.
"""

import json
import os
import sys
import urllib.request
from pathlib import Path

from record_message import item_id


def outcome(message, items="items"):
    path = Path(items) / message["sender"] / item_id(message) / "item.json"
    if not path.exists():
        return "You sent this before, so it wasn't saved twice. Add a few words of your own to have it read again."
    record = json.loads(path.read_text(encoding="utf-8"))
    kind = record.get("kind")
    if kind is None:
        return "Saved, but Claude couldn't read it yet. It is tried again every six hours."
    if kind == "unread":
        return f"Not saved as a note. {record['summary']}"
    made = "A skill draft and a note" if kind == "skill" else "A note"
    return f"{made}: {record['title']}\n\n{record['summary']}"


def tell(message, token, items="items"):
    chat, number = (int(part) for part in message["id"].split(":"))
    body = {"chat_id": chat, "text": outcome(message, items), "link_preview_options": {"is_disabled": True},
            "reply_parameters": {"message_id": number, "allow_sending_without_reply": True}}
    request = urllib.request.Request(f"https://api.telegram.org/bot{token}/sendMessage", json.dumps(body).encode(),
                                     {"content-type": "application/json"})
    urllib.request.urlopen(request, timeout=30).close()


def main():
    message = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))["client_payload"]["message"]
    token = os.environ.get("TELEGRAM_BOT_TOKEN")
    if message["channel"] != "telegram" or not token:
        return
    try:
        tell(message, token)
    except OSError as error:  # The error's text could contain the address, and so the token.
        print(f"::warning::The sender could not be told: {type(error).__name__}", file=sys.stderr)


if __name__ == "__main__":
    main()
