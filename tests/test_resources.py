import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
import ask_claude
import delete_item
import resources
import skill_file

ID = "0123456789abcdef"
ITEM = Path("items/sample_user") / ID
SKILL = Path(".claude/skills/saved-openers/SKILL.md")
DRAFT = {"description": "Write openers.", "steps": ["Name one thing.", "Say why it matters."]}


class ResourcesTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(folder.name)
        ITEM.mkdir(parents=True)
        (ITEM / "note.md").write_text("# Sample\n")
        (ITEM / "skill-draft.md").write_text(skill_file.render(DRAFT, "saved-openers", ITEM.as_posix()))
        resources.save_record(ITEM / "item.json", {
            "id": ID, "channel": "instagram", "title": "Sample", "summary": "Seven tools.", "kind": "skill", "type": "skill",
            "sent_at": 1,
            "attachments": [{"url": "https://www.instagram.com/reel/abc/"}],
            "skill": {"name": "saved-openers", "active": False, "held_because": []}})

    def record(self):
        return json.loads((ITEM / "item.json").read_text())

    def checked(self, concern=None, **more):
        with mock.patch.object(ask_claude, "skill_concern", side_effect=[concern]):
            return resources.add("Openers", ID, skill=True, **more)

    def test_from_chosen_to_dropped(self):
        resources.add("Play | wright", ID, "Sample App", "Tests\npages", "software")
        about = Path("resources/play-wright/about.md")
        self.assertIn("about: Tests pages\n", about.read_text())
        self.assertIn("link: https://www.instagram.com/reel/abc/\n", about.read_text())
        self.assertIn(f"| Sample App | to set up | Tests pages | [item](../{ITEM}/note.md) |", Path("resources/INDEX.md").read_text())
        self.assertIn("wright (to set up) |", Path("items/INDEX.md").read_text())
        self.assertIn("type: software\n", about.read_text())
        with self.assertRaises(ValueError):
            resources.add("play wright")

        resources.ready("Play wright")
        self.assertEqual(resources.load()[0]["status"], "ready")

        resources.remove("Play wright", "Too slow")
        self.assertFalse(about.parent.exists())
        self.assertIn("(tried, dropped: Too slow)", Path("items/INDEX.md").read_text())
        self.assertTrue((ITEM / "skill-draft.md").exists())

    def test_works_without_an_item(self):
        resources.add("My own tool", about="Found it myself")
        self.assertIn("| [My own tool](my-own-tool/about.md) |", Path("resources/INDEX.md").read_text())
        resources.remove("My own tool")
        self.assertEqual(resources.load(), [])

    def test_a_skill_is_checked_switched_on_and_can_go_back(self):
        self.assertEqual(self.checked()["type"], "skill")
        self.assertTrue(SKILL.exists())
        self.assertFalse((ITEM / "skill-draft.md").exists())
        self.assertTrue(self.record()["skill"]["active"])
        resources.remove("Openers")
        self.assertFalse(SKILL.parent.exists())
        self.assertTrue((ITEM / "skill-draft.md").exists())
        self.assertFalse(self.record()["skill"]["active"])

    def test_a_concern_keeps_the_skill_off_until_the_user_approves(self):
        with self.assertRaisesRegex(ValueError, "Pushes a brand"):
            self.checked("Pushes a brand")
        with mock.patch.dict(os.environ):
            os.environ.pop("CLAUDE_CODE_OAUTH_TOKEN", None)
            with self.assertRaisesRegex(ValueError, "couldn't run"):
                resources.add("Openers", ID, skill=True)
        self.assertFalse(SKILL.exists())
        self.assertFalse(Path("resources").exists())
        resources.add("Openers", ID, skill=True, approved=True)
        self.assertTrue(SKILL.exists())

    def test_never_replaces_another_skill(self):
        SKILL.parent.mkdir(parents=True)
        SKILL.write_text("Mine")
        self.assertEqual(self.checked()["skill"], "saved-openers-012345")
        self.assertEqual(SKILL.read_text(), "Mine")
        self.assertIn("name: saved-openers-012345\n", Path(".claude/skills/saved-openers-012345/SKILL.md").read_text())

    def test_stays_when_its_item_is_deleted(self):
        self.checked()
        delete_item.delete("sample_user", ID)
        self.assertTrue(SKILL.exists())
        self.assertNotIn("[item]", Path("resources/INDEX.md").read_text())
        self.assertIn("Openers", Path("resources/INDEX.md").read_text())
        resources.remove("Openers")
        self.assertFalse(SKILL.parent.exists())


if __name__ == "__main__":
    unittest.main()
