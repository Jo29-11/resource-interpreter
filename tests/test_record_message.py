import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
import record_message as rm


class RecordMessageTest(unittest.TestCase):
    def test_only_the_channels_own_media_hosts_are_fetched(self):
        self.assertTrue(rm.is_media_url("https://lookaside.fbsbx.com/a?x=1", "instagram"))
        for url in ("http://lookaside.fbsbx.com/a", "https://evilfbsbx.com/a",
                    "https://www.instagram.com/reel/abc/", "https://169.254.169.254/"):
            self.assertFalse(rm.is_media_url(url, "instagram"), url)
        self.assertFalse(rm.is_media_url("https://lookaside.fbsbx.com/a", "mail"))

    def test_page_link_is_recorded_without_download(self):
        record = rm.build_record({"channel": "instagram", "id": "m", "sender": "sample_user", "attachments": [
            {"kind": "reel", "caption": "Caption", "url": "https://www.instagram.com/reel/abc/?s=1"}]})
        self.assertEqual(record["sender"], "sample_user")
        self.assertFalse(record["attachments"][0]["media_check"]["downloaded"])
        self.assertEqual(record["attachments"][0]["url"], "https://www.instagram.com/reel/abc/")

    def test_saves_once_and_drops_the_link_signature(self):
        event = {"client_payload": {"message": {"channel": "instagram", "id": "m1", "sender": "sample_user", "attachments": [
            {"kind": "reel", "url": "https://lookaside.fbsbx.com/v?signature=secret"}]}}}
        with tempfile.TemporaryDirectory() as folder, \
                mock.patch.object(rm, "check_media", return_value={"downloaded": True}) as check:
            path = Path(folder) / "event.json"
            path.write_text(json.dumps(event))
            items = Path(folder) / "items"
            rm.main(path, items)
            rm.main(path, items)
            files = list(items.glob("sample_user/*/item.json"))
            self.assertEqual(len(files), 1)
            self.assertNotIn("signature", files[0].read_text())
            self.assertEqual(json.loads(files[0].read_text())["id"], files[0].parent.name)
            check.assert_called_once()

    def test_an_article_keeps_its_whole_address(self):
        url = "https://blog.example.com/post?id=7"
        record = rm.build_record({"channel": "telegram", "id": "m", "sender": "a", "attachments": [{"kind": "article", "url": url}]})
        self.assertEqual(record["attachments"][0]["url"], url)
        self.assertNotEqual(rm.pages([{"kind": "article", "url": url}], "telegram"),
                            rm.pages([{"kind": "article", "url": url[:-1] + "8"}], "telegram"))

    def test_the_same_page_is_saved_once(self):
        def message(**more):
            return {"channel": "instagram", "sender": "sample_user", "attachments": [
                {"url": "https://www.instagram.com/reel/abc/?igsh=2"}], **more}

        def saved(**more):
            (folder / "1" / "item.json").write_text(json.dumps({"channel": "instagram", "attachments": [
                {"url": "https://www.instagram.com/reel/abc/"}], "kind": "note", **more}))

        with tempfile.TemporaryDirectory() as name:
            folder = Path(name)
            (folder / "1").mkdir()
            saved()
            self.assertTrue(rm.already_saved(message(), folder))
            self.assertFalse(rm.already_saved(message(text="Look at the ending"), folder))
            self.assertFalse(rm.already_saved(message(attachments=[{"url": "https://www.instagram.com/reel/x/"}]), folder))
            self.assertFalse(rm.already_saved(message(attachments=[]), folder))
            saved(kind="unread")
            self.assertFalse(rm.already_saved(message(), folder))
            # Direct media links look the same for every post once their signature is gone.
            post = [{"url": "https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1"}]
            saved(attachments=post)
            self.assertFalse(rm.already_saved(message(attachments=post), folder))

    def test_sender_cannot_escape_the_items_folder(self):
        for name in ("..", "../x", "a/b", ".git", ""):
            self.assertIsNone(rm.SENDER.fullmatch(name), name)
        for name in ("sample.user_1", "me+x@example.com"):
            self.assertIsNotNone(rm.SENDER.fullmatch(name), name)


if __name__ == "__main__":
    unittest.main()
