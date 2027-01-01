"""Delete one saved item: its folder and its line in the index.

    python3 scripts/delete_item.py <sender> <item id>

The website asks for this. A resource chosen from the item stays, also if it is a skill. Older commits
still contain the item.
"""

import shutil
import sys
from pathlib import Path

import resources
from library import write_index
from record_message import SENDER
from skill_file import ID


def delete(sender, item_id, items="items"):
    if not SENDER.fullmatch(sender) or not ID.fullmatch(item_id):
        raise ValueError("that isn't a sender and an item id")
    item = Path(items) / sender / item_id
    if not item.is_dir():
        return False
    shutil.rmtree(item)
    # The index is only written when there is something to list.
    (Path(items) / "INDEX.md").unlink(missing_ok=True)
    write_index(items)
    if (chosen := Path(items).parent / resources.FOLDER).is_dir():
        resources.write_index(chosen)
    return True


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    print("Deleted" if delete(sys.argv[1], sys.argv[2]) else "This item was already gone")
