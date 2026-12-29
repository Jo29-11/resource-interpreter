"""Turn the downloaded videos and pictures of an item into speech as text and still frames.

    python3 scripts/read_media.py <media folder> [items folder]

Reads the files that record_message.py kept, named <id>-<number>, and writes
items/<sender>/<id>/material/. interpret.py deletes that folder once the item is interpreted.
"""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image as Picture

from video import VIDEO_FORMATS, grab_frame, look_alike, video_seconds

STILLS = 8
WIDTH = 720
WHISPER_MODEL = "small"


def has_sound(video):
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-protocol_whitelist", "file", "-format_whitelist", VIDEO_FORMATS,
         "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", str(video)],
        capture_output=True, text=True, timeout=60, check=True)
    return bool(result.stdout.strip())


def transcribe(video):
    """Return the speech as lines that start with their time, or an empty string."""
    if not has_sound(video):
        return ""
    from faster_whisper import WhisperModel  # Slow to load, so only when there is a video.

    model = WhisperModel(WHISPER_MODEL, device="cpu", compute_type="int8")
    segments, _ = model.transcribe(str(video), vad_filter=True)
    return "\n".join(f"[{int(s.start) // 60}:{int(s.start) % 60:02}] {s.text.strip()}" for s in segments)


def stills(video, count=STILLS):
    """Evenly spread frames, without ones that look the same as the frame before."""
    length = video_seconds(video)
    kept = []
    with tempfile.TemporaryDirectory() as folder:
        for number in range(count):
            seconds = round(length * (number + 0.5) / count, 1)
            picture = grab_frame(video, seconds, folder)
            if picture and not (kept and look_alike(picture, kept[-1][1])):
                kept.append((seconds, picture))
    return kept


def open_picture(path):
    try:
        with Picture.open(path, formats=["JPEG", "PNG", "WEBP"]) as picture:
            picture = picture.convert("RGB")
    except (OSError, Picture.DecompressionBombError):
        return None
    picture.thumbnail((WIDTH, WIDTH * 2))
    return picture


def read_file(path, folder):
    """Return what one file contains, and save its pictures in the folder."""
    found = {"speech": "", "pictures": [], "problems": []}
    if picture := open_picture(path):
        frames = [(None, picture)]
    else:
        frames = []
        for problem, step in (("The pictures in the video could not be read.", lambda: frames.extend(stills(path))),
                              ("The speech could not be read.", lambda: found.update(speech=transcribe(path)))):
            try:
                step()
            except Exception as error:  # Any failure here should still leave the caption usable.
                print(f"{problem} {type(error).__name__}", file=sys.stderr)
                found["problems"].append(problem)
    for seconds, picture in frames:
        name = f"{path.name}-{len(found['pictures'])}.jpg"
        picture.save(folder / name, quality=80)
        found["pictures"].append({"file": name, "seconds": seconds})
    return found


def main(media, items="items"):
    for path in sorted(Path(media).glob("*-*")):
        item = next(Path(items).glob(f"*/{path.name.split('-')[0]}/item.json"), None)
        if not item:
            continue
        folder = item.parent / "material"
        folder.mkdir(exist_ok=True)
        (folder / f"{path.name}.json").write_text(
            json.dumps(read_file(path, folder), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"Read {path.name}")


if __name__ == "__main__":
    main(*sys.argv[1:])
