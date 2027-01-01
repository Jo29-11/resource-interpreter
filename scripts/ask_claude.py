"""Ask Claude one question from a workflow. It has no tools, sees no files and gets no secrets besides its own sign-in."""

import json
import os
import subprocess
import tempfile
from pathlib import Path

from skill_file import plain

PROMPTS = Path(__file__).parent.parent / "prompts"
MODEL = "sonnet"
VERDICT = {"type": "object", "properties": {"safe": {"type": "boolean"}, "reason": {"type": "string"}},
           "required": ["safe", "reason"], "additionalProperties": False}


class ClaudeUnavailable(Exception):
    """Not signed in, limit reached or offline. Trying another item now won't help."""


class BadAnswer(Exception):
    """Claude ran, but its answer can't be used."""


def ask_claude(instructions, content, schema):
    """One answer in the given shape. Claude has no tools and starts in an empty folder."""
    token = os.environ.get("CLAUDE_CODE_OAUTH_TOKEN")
    if not token:
        raise ClaudeUnavailable("the secret CLAUDE_CODE_OAUTH_TOKEN is not set")
    message = {"type": "user", "message": {"role": "user", "content": content}}
    with tempfile.TemporaryDirectory() as folder:
        try:
            result = subprocess.run(
                ["claude", "-p", "--model", MODEL, "--tools", "", "--safe-mode", "--strict-mcp-config",
                 "--no-session-persistence", "--system-prompt", instructions,
                 "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
                 "--json-schema", json.dumps(schema)],
                input=json.dumps(message) + "\n", capture_output=True, text=True, timeout=600, cwd=folder,
                env={"PATH": os.environ["PATH"], "HOME": folder, "CLAUDE_CODE_OAUTH_TOKEN": token})
        except (OSError, subprocess.TimeoutExpired) as error:
            raise ClaudeUnavailable(type(error).__name__) from error
    return read_answer(result.stdout)


def read_answer(output):
    final = None
    for line in output.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if isinstance(event, dict) and event.get("type") == "result":
            final = event
    if final is None:
        raise ClaudeUnavailable("Claude Code stopped without a result")
    if isinstance(final.get("structured_output"), dict) and not final.get("is_error"):
        print(f"Used {tokens_used(final)}")
        return final["structured_output"]
    if final.get("is_error") and final.get("subtype") == "success":  # How Claude Code reports a failed request.
        raise ClaudeUnavailable(plain(final.get("result"), 200))
    raise BadAnswer(plain(final.get("subtype"), 100))


def tokens_used(final):
    """For the run's log, to see how much of the plan's allowance one item takes."""
    usage = final.get("usage") or {}
    read = sum(usage.get(key) or 0 for key in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
    return f"{read} tokens to read and {usage.get('output_tokens') or 0} to write"


def skill_concern(draft):
    """Let Claude judge a skill draft. Returns why it isn't safe, or None."""
    verdict = ask_claude((PROMPTS / "check_skill.md").read_text(encoding="utf-8"),
                         [{"type": "text", "text": "The draft:\n" + json.dumps(draft, ensure_ascii=False)}], VERDICT)
    if verdict.get("safe") is True:
        return None
    return plain(verdict.get("reason"), 300) or "the safety check didn't pass it"
