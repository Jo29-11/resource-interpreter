import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
import read_media

ID = "0123456789abcdef"


class ReadMediaTest(unittest.TestCase):
    def read(self, *source, format="mp4", transcribe=None):
        with tempfile.TemporaryDirectory() as folder:
            media, items = Path(folder) / "media", Path(folder) / "items"
            (items / "sample_user" / ID).mkdir(parents=True)
            (items / "sample_user" / ID / "item.json").write_text("{}")
            media.mkdir()
            subprocess.run(["ffmpeg", "-v", "error", *source, "-f", format, str(media / f"{ID}-0")], check=True)
            with mock.patch.object(read_media, "transcribe", transcribe or read_media.transcribe):
                read_media.main(media, items)
            material = items / "sample_user" / ID / "material"
            found = json.loads((material / f"{ID}-0.json").read_text())
            for picture in found["pictures"]:
                self.assertTrue((material / picture["file"]).exists())
            return found

    def test_silent_video_has_pictures_but_no_problem(self):
        found = self.read("-f", "lavfi", "-i", "testsrc2=s=180x320:d=2", "-pix_fmt", "yuv420p")
        self.assertEqual((found["speech"], found["problems"]), ("", []))
        self.assertGreater(len(found["pictures"]), 0)

    def test_pictures_survive_when_speech_fails(self):
        found = self.read("-f", "lavfi", "-i", "testsrc2=s=180x320:d=2", "-pix_fmt", "yuv420p",
                          transcribe=mock.Mock(side_effect=OSError))
        self.assertEqual(found["problems"], ["The speech could not be read."])
        self.assertGreater(len(found["pictures"]), 0)

    def test_picture(self):
        found = self.read("-f", "lavfi", "-i", "testsrc2=s=1600x900", "-frames:v", "1", "-c:v", "png", format="image2")
        self.assertEqual([p["seconds"] for p in found["pictures"]], [None])


if __name__ == "__main__":
    unittest.main()
