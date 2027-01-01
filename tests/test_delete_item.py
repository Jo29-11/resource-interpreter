import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
import delete_item as di
import library

FIRST, SECOND = "a" * 16, "b" * 16


class DeleteItemTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.items = Path(folder.name) / "items"

    def save(self, item_id, title):
        item = self.items / "sample" / item_id
        item.mkdir(parents=True)
        record = {"id": item_id, "title": title, "kind": "note", "sent_at": 1}
        (item / "item.json").write_text(json.dumps(record))
        (item / "note.md").write_text(title)
        library.write_index(self.items)

    def delete(self, item_id, sender="sample"):
        return di.delete(sender, item_id, self.items)

    def test_removes_the_item_and_its_index_line_only(self):
        self.save(FIRST, "First")
        self.save(SECOND, "Second")
        self.assertTrue(self.delete(FIRST))
        self.assertFalse((self.items / "sample" / FIRST).exists())
        self.assertTrue((self.items / "sample" / SECOND / "note.md").exists())
        index = (self.items / "INDEX.md").read_text()
        self.assertNotIn("First", index)
        self.assertIn("Second", index)
        self.assertFalse(self.delete(FIRST))

    def test_the_last_item_takes_the_index_with_it(self):
        self.save(FIRST, "First")
        self.delete(FIRST)
        self.assertFalse((self.items / "INDEX.md").exists())
        self.assertTrue(self.items.exists())

    def test_refuses_anything_that_is_not_an_item(self):
        self.save(FIRST, "First")
        for sender, item_id in (("..", FIRST), ("sample/..", FIRST), ("sample", ".."), ("sample", ""), ("", FIRST)):
            with self.assertRaises(ValueError):
                self.delete(item_id, sender)


if __name__ == "__main__":
    unittest.main()
