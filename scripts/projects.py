"""The user's own projects, so that a note can say what is useful for each of them.

Each file in projects/ describes one: its name as the heading and a short text. Only the user writes
these files, so unlike the items they can be trusted.
"""

import re
from pathlib import Path

from skill_file import plain

FOLDER = Path("projects")
ESTIMATES = {"now": "**Use now**", "later": "**Later**", "skip": "**Skip**", "in_use": "**Already in use**"}
MAX_IDEAS = 12


def load(folder=FOLDER):
    """The projects' descriptions by name."""
    projects = {}
    for path in sorted(Path(folder).glob("*.md")):
        text = path.read_text(encoding="utf-8")
        if name := re.search(r"^# (.+)$", text, re.M):
            projects[name[1].strip()] = text
    return projects


def note_link(name):
    """An Obsidian link to the idea's own note, which doesn't have to exist yet. Empty if no name is left."""
    name = " ".join(re.sub(r'[\[\]#^|\\/:*?"<>]', " ", plain(name, 80)).split()).strip(". ")
    return f"[[{name}]]" if name else ""


def section(ideas, projects):
    """The part of a note with one table per project."""
    def cell(value):
        return plain(value, 400).replace("|", "\\|")

    lines = []
    for project in projects:
        rows = [f"| {link} | {label} | {cell(idea['why'])} | {cell(idea.get('first_step')) or 'None'} |"
                for estimate, label in ESTIMATES.items() for idea in ideas
                if idea["project"] == project and idea["estimate"] == estimate and (link := note_link(idea["name"]))]
        if rows:
            lines += [f"## Useful for {project}?", "",
                      "Claude's quick estimate. Each link leads to the idea's own note, which is written when work on it starts.", "",
                      "| Idea | Estimate | Why | First step |", "| --- | --- | --- | --- |", *rows[:MAX_IDEAS], ""]
    return lines
