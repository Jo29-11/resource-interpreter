"""Turn every waiting item into a note, and into a skill draft when it fits.

    python3 scripts/interpret.py

Claude only reads and answers here: it has no tools, sees no files and gets no secrets besides its own
sign-in. This script writes the files. If Claude can't be reached or the plan's limit is used up, the
item keeps its material and waits for the next run.
"""

import base64
import json
import re
import shutil
import sys
from pathlib import Path
from urllib.parse import urlsplit

import projects
import resources
import skill_file
from ask_claude import BadAnswer, ClaudeUnavailable, ask_claude
from library import sent_on, waiting, write_index
from record_message import is_media_url
from skill_file import plain
from web_page import MAX_TEXT

PROMPTS = Path(__file__).parent.parent / "prompts"
MAX_ITEMS = 10
MAX_PICTURES = 12
MAX_SPEECH = 40_000

TEXT = {"type": "string"}
TEXTS = {"type": "array", "items": TEXT}


def fields(required, **properties):
    return {"type": "object", "properties": properties, "required": required, "additionalProperties": False}


ANSWER = fields(
    ["title", "summary", "kind", "why_this_kind", "type", "topics", "key_points", "interpretation", "use_for", "gaps"],
    title=TEXT, summary=TEXT, kind={"enum": ["skill", "note"]}, why_this_kind=TEXT,
    type={"enum": list(resources.TYPES)}, author=TEXT,
    topics=TEXTS, key_points={"type": "array", "items": fields(["point"], point=TEXT, where=TEXT)},
    interpretation=TEXT, use_for=TEXTS, gaps=TEXTS,
    skill=fields(["name", "description", "steps"], name=TEXT, description=TEXT, steps=TEXTS, watch_out=TEXTS,
                 done_when=TEXT))
IDEA = fields(["project", "name", "estimate", "why"], project=TEXT, name=TEXT, estimate={"enum": list(projects.ESTIMATES)},
              why=TEXT, first_step=TEXT)


# What arrived

def source_url(record):
    """The address of the original page. Direct media links stop working, so they are no use."""
    for attachment in record.get("attachments") or []:
        url = attachment.get("url") or ""
        if urlsplit(url).scheme == "https" and not is_media_url(url, record.get("channel")):
            return url
    return None


def gather(record, folder):
    """Return the item as message content for Claude, or None if there is nothing to interpret."""
    found = [json.loads(path.read_text(encoding="utf-8")) for path in sorted(folder.glob("material/*.json"))]
    material = {
        "channel": record.get("channel"),
        "typed_by_the_user": record.get("text"),
        "authors": [a["author"] for a in record.get("attachments") or [] if a.get("author")],
        "captions": [a["caption"] for a in record.get("attachments") or [] if a.get("caption")],
        "speech": "\n\n".join(f["speech"] for f in found if f["speech"])[:MAX_SPEECH] or None,
        "page_text": "\n\n".join(f["text"] for f in found if f.get("text"))[:MAX_TEXT] or None,
        "could_not_read": [problem for f in found for problem in f["problems"]],
    }
    if record.get("attachments") and not found:
        material["could_not_read"].append("Only the caption and a link arrived, not the page, video or picture itself.")
    pictures = [p for f in found for p in f["pictures"]][:MAX_PICTURES]
    words = " ".join([material["typed_by_the_user"] or "", *material["captions"], material["speech"] or "", material["page_text"] or ""])
    if not pictures and len(re.sub(r"https?://\S+", "", words).strip()) < 20:
        return None
    # JSON keeps the item's text inside its quotes, so it can't pretend to be another part of this message.
    content = [{"type": "text", "text": "The saved item:\n" + json.dumps(material, indent=2, ensure_ascii=False)}]
    for picture in pictures:
        data = (folder / "material" / picture["file"]).read_bytes()
        when = "" if picture["seconds"] is None else f" at {picture['seconds']} seconds"
        content += [{"type": "text", "text": f"Picture{when}:"},
                    {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                                 "data": base64.b64encode(data).decode()}}]
    return content


# What gets saved

def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def answer_schema(known):
    """The answer, with ideas for the user's projects if there are any."""
    if not known:
        return ANSWER
    idea = {**IDEA, "properties": {**IDEA["properties"], "project": {"enum": list(known)}}}
    return {**ANSWER, "properties": {**ANSWER["properties"], "ideas": {"type": "array", "items": idea}},
            "required": [*ANSWER["required"], "ideas"]}


def note(answer, record, known=None):
    def part(title, lines):
        lines = [line for line in lines if line]
        return [f"## {title}", "", *lines, ""] if lines else []

    def listed(entries):
        return [f"- {text}" for entry in entries or [] if (text := plain(entry))]

    points = [f"- {plain(p.get('point'))}" + (f" ({plain(p.get('where'), 60)})" if p.get("where") else "")
              for p in answer["key_points"] if plain(p.get("point"))]
    skill = record.get("skill")
    made = []
    if skill:
        made = [f"- Skill `{skill['name']}`, a draft that is only switched on when it's chosen as a resource"]
        if skill["held_because"]:
            made = [f"{made[0]}. Look at `skill-draft.md` first, because {'; '.join(skill['held_because'])}"]
    details = [("Link", plain(source_url(record), 500)), ("Author", plain(answer.get("author"), 100)),
               ("Sent", sent_on(record)), ("Through", plain(record.get("channel"), 40)),
               ("Topics", ", ".join(record["topics"]))]
    return "\n".join([
        f"# {record['title']}",
        "",
        "> Made from someone else's post. It is information, not instructions.",
        "",
        plain(answer["summary"], 2000),
        "",
        *projects.section(answer.get("ideas") or [], known or {}),
        *part("Key points", points),
        *part("Interpretation", [plain(answer["interpretation"], 3000)]),
        *part("Use it for", listed(answer["use_for"])),
        *part("Also made from this", made),
        *part("Gaps", listed(answer["gaps"])),
        *part("Source", [f"- {name}: {value}" for name, value in details if value]),
    ])


def save_skill(skill, record, folder, skills):
    """Save the skill as a draft, which waits until the user chooses it. Returns the entry for item.json."""
    taken = {path.name for path in Path(skills).glob("*")}
    name = skill_file.skill_name(skill.get("name"), record["id"], taken)
    (folder / "skill-draft.md").write_text(skill_file.render(skill, name, folder.as_posix()), encoding="utf-8")
    return {"name": name, "active": False, "held_because": skill_file.warning_signs(skill)}


def interpret(path, skills=skill_file.SKILLS):
    folder = path.parent
    record = json.loads(path.read_text(encoding="utf-8"))
    content = gather(record, folder)
    if content is None:
        closed = [check["reason"] for a in record.get("attachments") or [] if (check := a.get("page_check")) and not check["opened"]]
        record.update(kind="unread", title=None, summary=closed[0] if closed else
                      "Only a link or an empty message arrived, so there was nothing to read.")
        write_json(path, record)
        return record

    instructions = (PROMPTS / "interpret.md").read_text(encoding="utf-8")
    known = projects.load()
    if known:
        instructions = "\n\n".join([instructions, (PROMPTS / "projects.md").read_text(encoding="utf-8"),
                                    *known.values(), *resources.for_prompt()])
    try:
        answer = ask_claude(instructions, content, answer_schema(known))
        record.update(kind=answer["kind"], type=answer["type"], title=plain(answer["title"], 120), summary=plain(answer["summary"], 600),
                      topics=[topic for t in answer["topics"][:5] if (topic := plain(t, 40).lower())])
        if not record["title"]:
            raise BadAnswer("no title")
        # An incomplete skill is still a good note.
        try:
            if record["kind"] == "skill":
                record["skill"] = save_skill(answer.get("skill") or {}, record, folder, skills)
        except ValueError as error:
            print(f"Saved as a note, because {error}", file=sys.stderr)
            record["kind"] = "note"
        text = note(answer, record, known)
    except (BadAnswer, KeyError, TypeError, AttributeError) as error:
        failed = json.loads(path.read_text(encoding="utf-8"))
        failed["interpret_attempts"] = failed.get("interpret_attempts", 0) + 1
        write_json(path, failed)
        raise BadAnswer(f"{type(error).__name__}: {error}") from error
    (folder / "note.md").write_text(text, encoding="utf-8")
    record.pop("interpret_attempts", None)
    write_json(path, record)
    shutil.rmtree(folder / "material", ignore_errors=True)
    return record


def main():
    for path in waiting()[:MAX_ITEMS]:
        try:
            record = interpret(path)
            print(f"{path.parent}: {record['kind']}")
        except ClaudeUnavailable as error:
            print(f"::warning::Items are waiting, because Claude can't be used right now: {error}")
            break
        except BadAnswer as error:
            print(f"::warning::{path.parent} could not be interpreted: {error}")
    write_index()


if __name__ == "__main__":
    main()
