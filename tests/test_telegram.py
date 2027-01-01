import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
import interpret
import open_links
import tell_sender
import web_page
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

    def test_keeps_the_text_of_an_article_for_claude(self):
        self.save(attachments=[{"kind": "article", "url": "https://blog.example.com/post?id=7", "caption": None}])
        text = "word " * 30_000
        with mock.patch.object(open_links.web_page, "read", return_value=("A title", "An author", text)):
            self.open({}).assert_not_called()
        record = json.loads(self.path.read_text())
        self.assertEqual((record["attachments"][0]["caption"], record["attachments"][0]["author"]), ("A title", "An author"))
        sent = json.loads(interpret.gather(record, self.path.parent)[0]["text"].split("\n", 1)[1])
        self.assertEqual(len(sent["page_text"]), 120_000)
        self.assertEqual(sent["could_not_read"], ["Only the first 120000 of 150000 characters of the text were read."])

    def test_says_why_an_article_was_not_read(self):
        self.save(attachments=[{"kind": "article", "url": "https://blog.example.com/"}])
        with mock.patch.object(web_page, "fetch", return_value=b"<html><body><p>Log in</p></body></html>"), \
                mock.patch.object(web_page, "article", return_value=("Log in", None, "Log in")):
            self.open({})
        self.assertIn("subscription", json.loads(self.path.read_text())["attachments"][0]["page_check"]["reason"])

    def test_reads_a_paper_with_its_abstract(self):
        feed = b"""<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>A made-up
            paper</title><summary>Abstract.</summary><author><name>A</name></author></entry></feed>"""
        with mock.patch.object(web_page, "fetch", side_effect=[feed, b"%PDF-1.7"]) as fetch, \
                mock.patch.object(web_page, "pdf_text", return_value="text " * 100):
            self.assertEqual(web_page.read("https://arxiv.org/abs/2401.01234")[:2], ("A made-up paper\n\nAbstract.", "A"))
        self.assertEqual(fetch.call_args[0][0], "https://arxiv.org/pdf/2401.01234")

    def test_never_connects_to_private_addresses(self):
        for ip in ("127.0.0.1", "10.0.0.1", "169.254.169.254", "::1", "::ffff:127.0.0.1"):
            with mock.patch.object(web_page.socket, "getaddrinfo", return_value=[(0, 0, 0, "", (ip, 443))]), \
                    mock.patch.object(web_page.socket, "create_connection") as connect:
                with self.assertRaises(web_page.NotReadable):
                    web_page.read("https://looks-public.example/")
                connect.assert_not_called()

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
