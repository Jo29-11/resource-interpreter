"""The resources area: the tools, skills and methods the user chose, one folder each.

    python3 scripts/resources.py add <name> [--item <item id>] [--project <name>] [--about <one line>]
                                        [--type <type>] [--skill [--approved]]
    python3 scripts/resources.py ready <name>
    python3 scripts/resources.py remove <name> [--reason <one line>]

Everything that is sent in stays in items/, and a resource links back to it. If the item has a skill draft,
add --skill to switch that skill on. It is checked first, and --approved means that the user has read
the concerns and wants it anyway.
"""

import argparse
import json
import re
import shutil
import sys
from datetime import date
from pathlib import Path

from record_message import is_media_url
from skill_file import ID, PREFIX, SKILLS, plain, switch_on

FOLDER = Path("resources")
TO_SET_UP, READY = "to set up", "ready"
# What the website sorts by. "project" is something the user would do themselves.
TYPES = ("skill", "software", "project", "other")


def slug(name):
    words = "-".join(re.findall(r"[a-z0-9]+", plain(name, 80).lower()))
    if not words:
        raise ValueError("the name needs letters or numbers")
    return words


def read(path):
    """The fields between the two lines of dashes at the top of about.md."""
    text = path.read_text(encoding="utf-8")
    header = re.match(r"---\n(.*?)\n---\n", text, re.S)
    fields = dict(line.split(": ", 1) for line in header[1].splitlines() if ": " in line) if header else {}
    return {"name": path.parent.name, "status": TO_SET_UP, **fields}


def load(folder=FOLDER):
    return [read(path) for path in sorted(Path(folder).glob("*/about.md"))]


def for_prompt(folder=FOLDER):
    """What to tell Claude when it estimates new ideas. Empty if nothing was chosen yet."""
    lines = [f"- {plain(r['name'], 80)}, for {plain(r.get('project') or 'no project', 80)}, {r['status']}"
             for r in load(folder)]
    return ["\n".join(["# Already chosen by the user", "", *lines])] if lines else []


def write_index(folder=FOLDER):
    folder = Path(folder)

    def cell(value):
        return plain(value, 300).replace("|", "\\|")

    def row(r):
        source = r.get("from", "")
        linked = f"[item]({Path('..', source).as_posix()})" if source and (folder.parent / source).exists() else ""
        return (f"| [{cell(r['name'])}]({slug(r['name'])}/about.md) | {cell(r.get('project'))} | {cell(r['status'])} | "
                f"{cell(r.get('about'))} | {linked} |")

    folder.mkdir(exist_ok=True)
    (folder / "INDEX.md").write_text("\n".join([
        "# Resources", "", "What the user chose to use. Everything else that was sent in is in `items/INDEX.md`.", "",
        "| Name | Project | Status | About | From |", "| --- | --- | --- | --- | --- |", *map(row, load(folder)), ""]),
        encoding="utf-8")


def find_item(item_id, items):
    if not ID.fullmatch(item_id):
        raise ValueError("an item id has 16 characters, 0-9 and a-f")
    path = next(Path(items).glob(f"*/{item_id}/item.json"), None)
    if not path:
        raise ValueError("there is no item with this id")
    return path, json.loads(path.read_text(encoding="utf-8"))


def save_record(path, record):
    path.write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def concerns(draft, record):
    """Why the user should read this skill before it is switched on."""
    import ask_claude
    found = list(record["skill"].get("held_because") or [])
    try:
        found += filter(None, [ask_claude.skill_concern(draft.read_text(encoding="utf-8"))])
    except (ask_claude.ClaudeUnavailable, ask_claude.BadAnswer) as error:
        found.append(f"the safety check couldn't run ({error})")
    return found


def add(name, item=None, project="", about="", type="", skill=False, approved=False, root="."):
    root = Path(root)
    name = plain(name, 80)
    target = root / FOLDER / slug(name) / "about.md"
    if target.exists():
        raise ValueError(f"{name} is already a resource")
    fields = {"name": name, "project": plain(project, 80), "status": TO_SET_UP, "about": plain(about, 300)}
    if skill and not item:
        raise ValueError("a skill needs the id of its item")
    if item:
        path, record = find_item(item, root / "items")
        fields["from"] = path.with_name("note.md").relative_to(root).as_posix()
        # Kept here too, because the item can be deleted.
        fields["link"] = next((a["url"] for a in record.get("attachments") or []
                               if a.get("url") and not is_media_url(a["url"], record.get("channel"))), "")
        fields["about"] = fields["about"] or plain(record.get("summary"), 300)
        type = type or record.get("type")
    fields["type"] = type if type in TYPES else "other"
    if skill:
        draft = path.with_name("skill-draft.md")
        if not draft.exists():
            raise ValueError("this item has no skill draft")
        if not approved and (found := concerns(draft, record)):
            raise ValueError(f"read {draft.relative_to(root)} first, because " + "; ".join(found))
        fields["skill"] = switch_on(draft, record["skill"]["name"], item, root / SKILLS)
        fields["status"] = READY
        record["skill"] = {**record["skill"], "name": fields["skill"], "active": True}
        save_record(path, record)
    fields["added"] = date.today().isoformat()
    target.parent.mkdir(parents=True)
    target.write_text("\n".join([
        "---", *[f"{key}: {value}" for key, value in fields.items() if value], "---", "",
        f"# {name}", "", fields["about"], ""]), encoding="utf-8")
    write_indexes(root)
    return fields


def find(name, root):
    path = Path(root) / FOLDER / slug(name) / "about.md"
    if not path.exists():
        raise ValueError(f"{name} is not a resource")
    return path


def ready(name, root="."):
    path = find(name, root)
    text = path.read_text(encoding="utf-8")
    path.write_text(re.sub(r"^status: .*$", f"status: {READY}", text, count=1, flags=re.M), encoding="utf-8")
    write_indexes(root)


def remove(name, reason="", root="."):
    """Take a resource out again. Its item remembers why, and a skill becomes a draft again."""
    root = Path(root)
    about = find(name, root)
    fields = read(about)
    skill = root / SKILLS / Path(fields["skill"]).name if fields.get("skill", "").startswith(PREFIX) else None
    path = (root / fields["from"]).with_name("item.json") if fields.get("from") else None
    if path and path.exists():
        record = json.loads(path.read_text(encoding="utf-8"))
        if skill and (skill / "SKILL.md").exists():
            shutil.copyfile(skill / "SKILL.md", path.with_name("skill-draft.md"))
            record["skill"]["active"] = False
        record.setdefault("tried", []).append({
            "name": fields["name"], "project": fields.get("project"), "added": fields.get("added"),
            "removed": date.today().isoformat(), "reason": plain(reason, 300)})
        save_record(path, record)
    if skill:
        shutil.rmtree(skill, ignore_errors=True)
    shutil.rmtree(about.parent)
    write_indexes(root)


def write_indexes(root):
    import library  # Imported here because library.py uses this file.
    write_index(Path(root) / FOLDER)
    if (Path(root) / "items").is_dir():
        library.write_index(Path(root) / "items")


def main(arguments=None):
    parser = argparse.ArgumentParser(description="Choose what becomes a resource.")
    commands = parser.add_subparsers(dest="command", required=True)
    for command in ("add", "ready", "remove"):
        commands.add_parser(command).add_argument("name")
    adding = commands.choices["add"]
    adding.add_argument("--item", help="id of the item it comes from")
    adding.add_argument("--project", default="")
    adding.add_argument("--about", default="", help="what it is, in one line")
    adding.add_argument("--type", default="", choices=["", *TYPES], help="left out, it is the item's type")
    adding.add_argument("--skill", action="store_true", help="switch on the item's skill draft")
    adding.add_argument("--approved", action="store_true", help="the user read the concerns and wants the skill anyway")
    commands.choices["remove"].add_argument("--reason", default="")
    options = vars(parser.parse_args(arguments))
    try:
        {"add": add, "ready": ready, "remove": remove}[options.pop("command")](**options)
    except ValueError as error:
        sys.exit(f"Nothing changed: {error}")
    print("Done")


if __name__ == "__main__":
    main()
