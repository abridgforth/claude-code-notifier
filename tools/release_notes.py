"""Print a release's notes: its CHANGELOG.md entry, then how to install.

    python tools/release_notes.py 1.2.5 > notes.md

Fails if CHANGELOG.md has no dated entry for that version, so a release can't
go out with "Unreleased" notes or none.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent

INSTALL = """
## Install

- **From the Marketplace:** search for "Notifier for Claude Code" in VS Code's Extensions view, or run `code --install-extension abridgforth.notifier-for-claude-code`.
- **From this release:** download `notifier-for-claude-code-{version}.vsix` below. In the Extensions view, click **…**, choose **Install from VSIX…** and pick the file. It works on Windows, macOS and Linux.

After updating, reload every open VS Code window (**Developer: Reload Window**). New install: run **Notifier for Claude Code: Set Up Claude Code Hooks** from the Command Palette.
"""


def notes(version, changelog):
    entry = re.search(
        r"^## \[" + re.escape(version) + r"\] - \d{4}-\d{2}-\d{2}\n(.*?)(?=^## \[|\Z)",
        changelog,
        re.S | re.M,
    )
    if not entry or not entry.group(1).strip():
        sys.exit(f"CHANGELOG.md has no dated entry for {version}")
    return entry.group(1).strip() + "\n" + INSTALL.format(version=version)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    print(notes(sys.argv[1], (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")), end="")
