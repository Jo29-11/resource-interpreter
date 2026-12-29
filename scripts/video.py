"""Read frames from a downloaded video. The files come from strangers, so only plain video formats are opened."""

import subprocess
from pathlib import Path

from PIL import Image as Picture
from PIL import ImageChops, ImageStat

VIDEO_FORMATS = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm"


def video_seconds(video):
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-protocol_whitelist", "file", "-format_whitelist", VIDEO_FORMATS,
         "-show_entries", "format=duration", "-of", "csv=p=0", str(video)],
        capture_output=True, text=True, timeout=60, check=True)
    return float(result.stdout)


def grab_frame(video, seconds, folder):
    """Return the frame at this time, or None if there isn't one."""
    target = Path(folder) / f"{seconds:.3f}.jpg"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-protocol_whitelist", "file", "-format_whitelist", VIDEO_FORMATS,
         "-ss", f"{seconds:.3f}", "-i", str(video), "-frames:v", "1",
         "-vf", "scale='min(720,iw)':-2", "-q:v", "3", str(target)],
        capture_output=True, timeout=60)
    if not target.exists():
        return None
    with Picture.open(target) as picture:
        return picture.convert("RGB")


def look_alike(a, b):
    small = [p.resize((16, 16)) for p in (a, b)]
    return sum(ImageStat.Stat(ImageChops.difference(*small)).mean) / 3 < 12
