import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
import open_links
import tell_sender
from record_message import item_id

URL = "https://www.instagram.com/reel/AbC_12-x/"
MESSAGE = {"channel": "telegram", "id": "111:7", "sender": "sample_user"}


class TelegramTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.items, self.media = Path(folder.name) / "items", Path(folder.name) / "media"
        self.id = item_id(MESSAGE)
        self.path = self.items / "sample_user" / self.id / "item.json"

    def save(self, **more):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps({"id": self.id, "attachments": [{"kind": "reel", "url": URL, "caption": None}], **more}))

    def open(self, files):
        """Run open_links with a made-up yt-dlp that writes these files."""
        def download(command, cwd, **_):
            self.assertEqual(command[-2:], ["--", URL])
            for name, content in files.items():
                (Path(cwd) / name).write_text(content)

        with mock.patch.object(open_links.subprocess, "run", side_effect=download) as run, contextlib.redirect_stdout(io.StringIO()):
            open_links.open_links(MESSAGE, self.media, self.items)
        return run

    def test_keeps_videos_and_the_pictures_of_slides_without_one(self):
        self.save()
        info = json.dumps({"description": "A made-up caption", "channel": "sample_author"})
        self.open({"1.info.json": info, "1.mp4": "video", "1.jpg": "preview", "2.info.json": info, "2.jpg": "slide"})
        attachment = json.loads(self.path.read_text())["attachments"][0]
        self.assertEqual((attachment["caption"], attachment["author"]), ("A made-up caption", "sample_author"))
        self.assertEqual(attachment["page_check"], {"opened": True, "files": 2})
        self.assertEqual([p.read_text() for p in sorted(self.media.iterdir())], ["video", "slide"])
        self.assertTrue(all(p.name.startswith(f"{self.id}-") for p in self.media.iterdir()))

    def test_a_page_that_does_not_open_is_noted(self):
        self.save()
        self.open({})
        self.assertFalse(json.loads(self.path.read_text())["attachments"][0]["page_check"]["opened"])

    def test_opens_nothing_else(self):
        for url in ("https://example.com/", "https://www.instagram.com/some.one/", f"{URL}?next=https://example.com", None):
            self.save(attachments=[{"url": url}])
            self.open({}).assert_not_called()

    def test_tells_what_became_of_the_message(self):
        say = lambda: tell_sender.outcome(MESSAGE, self.items)
        self.assertIn("sent this before", say())
        self.save()
        self.assertIn("every six hours", say())
        self.save(kind="unread", summary=open_links.NOT_OPENED)
        self.assertIn("private", say())
        self.save(kind="skill", title="Sample title", summary="A made-up summary.")
        self.assertEqual(say(), "A skill draft and a note: Sample title\n\nA made-up summary.")

    def test_answers_the_message_itself(self):
        with mock.patch.object(tell_sender.urllib.request, "urlopen") as send:
            tell_sender.tell(MESSAGE, "1:x", self.items)
        request = send.call_args[0][0]
        self.assertEqual(request.full_url, "https://api.telegram.org/bot1:x/sendMessage")
        body = json.loads(request.data)
        self.assertEqual((body["chat_id"], body["reply_parameters"]["message_id"]), (111, 7))


if __name__ == "__main__":
    unittest.main()
